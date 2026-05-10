import { NextFunction, Request, RequestHandler, Response } from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { AcquireLockUseCase } from "../../application/use-cases/AcquireLockUseCase";
import {
  ReleaseLockError,
  ReleaseLockUseCase,
} from "../../application/use-cases/ReleaseLockUseCase";
import { GetLockStatusUseCase } from "../../application/use-cases/GetLockStatusUseCase";

/**
 * Result returned by an MCP tool handler — a subset of the SDK's CallToolResult.
 *
 * The index signature satisfies the SDK's `{ [x: string]: unknown }` requirement
 * while named properties remain strongly typed for callers and tests.
 */
export interface ToolResult {
  [key: string]: unknown;
  /** Text content blocks returned to the calling agent. */
  content: Array<{ type: "text"; text: string }>;
  /** When true, the content describes a tool-level error rather than a success. */
  isError?: true;
}

function text(str: string): ToolResult {
  return { content: [{ type: "text", text: str }] };
}

function toolError(str: string): ToolResult {
  return { content: [{ type: "text", text: str }], isError: true };
}

/**
 * Returns an MCP tool callback for the `acquire_lock` tool.
 *
 * Exported for unit testing. Calls {@link AcquireLockUseCase.execute} and
 * formats the result as a text content block. A conflict is returned as
 * informational text (not an MCP error) so the agent can poll and retry.
 *
 * @param useCase - The use case to delegate to.
 */
export function makeAcquireLockHandler(
  useCase: AcquireLockUseCase,
): (args: { resourceId: string; agentId: string }) => Promise<ToolResult> {
  return async ({ resourceId, agentId }) => {
    try {
      const result = await useCase.execute({ resourceId, agentId });
      if (result.acquired) {
        return text(`Lock acquired.\n${JSON.stringify(result.lock.toJSON(), null, 2)}`);
      }
      const { existingLock } = result;
      return text(
        `Resource "${resourceId}" is already locked by "${existingLock.agentId.toString()}" ` +
          `since ${existingLock.acquiredAt.toISOString()}. ` +
          `Poll get_lock_status and retry acquire_lock once it is free.`,
      );
    } catch (err) {
      return toolError(err instanceof Error ? err.message : String(err));
    }
  };
}

/**
 * Returns an MCP tool callback for the `release_lock` tool.
 *
 * Exported for unit testing. Calls {@link ReleaseLockUseCase.execute} and
 * formats the released lock as a text content block. A NOT_FOUND error is
 * surfaced as an MCP tool error so the agent knows the token was invalid.
 *
 * @param useCase - The use case to delegate to.
 */
export function makeReleaseLockHandler(
  useCase: ReleaseLockUseCase,
): (args: { lockToken: string }) => Promise<ToolResult> {
  return async ({ lockToken }) => {
    try {
      const lock = await useCase.execute({ lockToken });
      return text(`Lock released.\n${JSON.stringify(lock.toJSON(), null, 2)}`);
    } catch (err) {
      if (err instanceof ReleaseLockError && err.code === "NOT_FOUND") {
        return toolError(err.message);
      }
      return toolError(err instanceof Error ? err.message : String(err));
    }
  };
}

/**
 * Returns an MCP tool callback for the `get_lock_status` tool.
 *
 * Exported for unit testing. Calls {@link GetLockStatusUseCase.execute} and
 * serialises the result to JSON text.
 *
 * @param useCase - The use case to delegate to.
 */
export function makeGetLockStatusHandler(
  useCase: GetLockStatusUseCase,
): (args: { resourceId: string }) => Promise<ToolResult> {
  return async ({ resourceId }) => {
    try {
      const result = await useCase.execute({ resourceId });
      if (result.locked) {
        return text(
          JSON.stringify(
            {
              locked: true,
              agentId: result.lock.agentId.toString(),
              acquiredAt: result.lock.acquiredAt.toISOString(),
            },
            null,
            2,
          ),
        );
      }
      return text(JSON.stringify({ locked: false }, null, 2));
    } catch (err) {
      return toolError(err instanceof Error ? err.message : String(err));
    }
  };
}

/**
 * Creates a stateless Express {@link RequestHandler} that serves the MCP
 * Streamable HTTP endpoint at `POST /mcp`.
 *
 * A fresh {@link McpServer} + {@link StreamableHTTPServerTransport} pair is
 * created for every request so the endpoint is completely stateless and
 * horizontally scalable without shared session state.
 *
 * @param acquireLockUseCase - Injected use case for lock acquisition.
 * @param releaseLockUseCase - Injected use case for lock release.
 * @param getLockStatusUseCase - Injected use case for lock status queries.
 * @returns An Express middleware function ready to be mounted with `app.post`.
 */
export function createMcpHandler(
  acquireLockUseCase: AcquireLockUseCase,
  releaseLockUseCase: ReleaseLockUseCase,
  getLockStatusUseCase: GetLockStatusUseCase,
): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const server = new McpServer({ name: "a-lock", version: "1.0.0" });

    server.registerTool(
      "acquire_lock",
      {
        description:
          "Atomically acquire an exclusive lock on a resource. " +
          "Returns the lockToken needed to release it. " +
          "If the resource is already locked, returns who holds it — " +
          "poll get_lock_status and retry once it is free.",
        inputSchema: {
          resourceId: z
            .string()
            .min(1)
            .describe("Identifier of the resource to lock (e.g. 'character:warrior')"),
          agentId: z.string().min(1).describe("Identifier of the agent requesting the lock"),
        },
      },
      makeAcquireLockHandler(acquireLockUseCase),
    );

    server.registerTool(
      "release_lock",
      {
        description: "Release a previously acquired lock using the token returned by acquire_lock.",
        inputSchema: {
          lockToken: z
            .string()
            .uuid()
            .describe("The UUID token returned when the lock was acquired"),
        },
      },
      makeReleaseLockHandler(releaseLockUseCase),
    );

    server.registerTool(
      "get_lock_status",
      {
        description: "Query whether a resource is currently locked and, if so, by whom.",
        inputSchema: {
          resourceId: z.string().min(1).describe("Identifier of the resource to query"),
        },
      },
      makeGetLockStatusHandler(getLockStatusUseCase),
    );

    try {
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
      await server.close();
    } catch (err) {
      if (!res.headersSent) {
        next(err);
      }
    }
  };
}
