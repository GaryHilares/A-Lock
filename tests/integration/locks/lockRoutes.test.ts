/**
 * Integration tests for the lock HTTP routes.
 *
 * These tests run against a real PostgreSQL instance. Start the staging
 * database before running:
 *
 *   docker compose -f docker-compose.staging.yml up -d
 *
 * Set the following environment variables (or use a .env.staging file):
 *   DB_HOST=localhost  DB_PORT=5433  DB_NAME=alock_staging
 *   DB_USER=alock_staging_user  DB_PASSWORD=staging_password
 */

import "dotenv/config";
import { expect } from "chai";
import http from "http";
import { Pool } from "pg";
import { PostgresLockRepository } from "../../../src/infrastructure/database/PostgresLockRepository";
import { createApp } from "../../../src/interfaces/http/app";

const STAGING_POOL = new Pool({
  host: process.env["DB_HOST"] ?? "localhost",
  port: parseInt(process.env["DB_PORT"] ?? "5433", 10),
  database: process.env["DB_NAME"] ?? "alock_staging",
  user: process.env["DB_USER"] ?? "alock_staging_user",
  password: process.env["DB_PASSWORD"] ?? "staging_password",
});

let server: http.Server;
let baseUrl: string;

/**
 * Sends a JSON request to the integration test server.
 *
 * @param method - HTTP method.
 * @param path - Request path.
 * @param body - Optional JSON body.
 * @returns Parsed response body and status code.
 */
function request(
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; body: unknown }> {
  return new Promise((resolve, reject) => {
    const url = new URL(baseUrl + path);
    const payload = body !== undefined ? JSON.stringify(body) : undefined;

    const req = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname,
        method,
        headers: {
          "Content-Type": "application/json",
          ...(payload ? { "Content-Length": Buffer.byteLength(payload) } : {}),
        },
      },
      (res) => {
        let data = "";
        res.on("data", (chunk: string) => (data += chunk));
        res.on("end", () => {
          resolve({ status: res.statusCode ?? 0, body: JSON.parse(data) });
        });
      },
    );

    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

before(async function () {
  this.timeout(15_000);
  const repo = new PostgresLockRepository(STAGING_POOL);
  const app = createApp(repo);

  await new Promise<void>((resolve) => {
    server = app.listen(0, () => resolve());
  });

  const address = server.address() as { port: number };
  baseUrl = `http://localhost:${address.port}`;
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
  await STAGING_POOL.end();
});

beforeEach(async () => {
  await STAGING_POOL.query("DELETE FROM locks");
});

describe("GET /health", () => {
  it("returns 200 with status ok", async () => {
    const res = await request("GET", "/health");
    expect(res.status).to.equal(200);
    expect((res.body as { status: string }).status).to.equal("ok");
  });
});

describe("POST /locks", () => {
  it("returns 201 with lock data when resource is free", async () => {
    const res = await request("POST", "/locks", {
      resourceId: "story.md",
      agentId: "agent-1",
    });

    expect(res.status).to.equal(201);
    const body = res.body as Record<string, unknown>;
    expect(body.resourceId).to.equal("story.md");
    expect(body.agentId).to.equal("agent-1");
    expect(body.lockToken).to.be.a("string");
    expect(body.acquiredAt).to.be.a("string");
  });

  it("returns 423 when the resource is already locked", async () => {
    await request("POST", "/locks", { resourceId: "story.md", agentId: "agent-1" });
    const res = await request("POST", "/locks", { resourceId: "story.md", agentId: "agent-2" });

    expect(res.status).to.equal(423);
    const body = res.body as Record<string, unknown>;
    expect(body.error).to.include("locked");
  });

  it("returns 400 when resourceId is missing", async () => {
    const res = await request("POST", "/locks", { agentId: "agent-1" });
    expect(res.status).to.equal(400);
  });

  it("returns 400 when agentId is missing", async () => {
    const res = await request("POST", "/locks", { resourceId: "story.md" });
    expect(res.status).to.equal(400);
  });
});

describe("DELETE /locks/:lockToken", () => {
  it("returns 200 and releases the lock", async () => {
    const acquireRes = await request("POST", "/locks", {
      resourceId: "story.md",
      agentId: "agent-1",
    });
    const { lockToken } = acquireRes.body as { lockToken: string };

    const releaseRes = await request("DELETE", `/locks/${lockToken}`);
    expect(releaseRes.status).to.equal(200);

    const statusRes = await request("GET", "/locks/story.md/status");
    expect((statusRes.body as { locked: boolean }).locked).to.be.false;
  });

  it("returns 404 when the token does not match any lock", async () => {
    const res = await request("DELETE", "/locks/550e8400-e29b-41d4-a716-446655440000");
    expect(res.status).to.equal(404);
  });

  it("returns 400 for a non-UUID token", async () => {
    const res = await request("DELETE", "/locks/not-a-valid-uuid-string");
    expect(res.status).to.equal(400);
  });
});

describe("GET /locks/:resourceId/status", () => {
  it("returns locked=false when the resource has no active lock", async () => {
    const res = await request("GET", "/locks/story.md/status");
    expect(res.status).to.equal(200);
    expect((res.body as { locked: boolean }).locked).to.be.false;
  });

  it("returns locked=true with agentId after a lock is acquired", async () => {
    await request("POST", "/locks", { resourceId: "story.md", agentId: "agent-1" });
    const res = await request("GET", "/locks/story.md/status");
    expect(res.status).to.equal(200);
    const body = res.body as { locked: boolean; agentId: string };
    expect(body.locked).to.be.true;
    expect(body.agentId).to.equal("agent-1");
  });

  it("returns locked=false after the lock is released", async () => {
    const acquireRes = await request("POST", "/locks", {
      resourceId: "story.md",
      agentId: "agent-1",
    });
    const { lockToken } = acquireRes.body as { lockToken: string };

    await request("DELETE", `/locks/${lockToken}`);

    const res = await request("GET", "/locks/story.md/status");
    expect((res.body as { locked: boolean }).locked).to.be.false;
  });
});
