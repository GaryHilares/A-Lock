import { expect } from "chai";
import sinon from "sinon";
import {
  makeAcquireLockHandler,
  makeGetLockStatusHandler,
  makeReleaseLockHandler,
} from "../../../src/interfaces/mcp/mcpHandler";
import { AcquireLockUseCase } from "../../../src/application/use-cases/AcquireLockUseCase";
import {
  ReleaseLockError,
  ReleaseLockUseCase,
} from "../../../src/application/use-cases/ReleaseLockUseCase";
import { GetLockStatusUseCase } from "../../../src/application/use-cases/GetLockStatusUseCase";
import { Lock } from "../../../src/domain/entities/Lock";
import { AgentId } from "../../../src/domain/value-objects/AgentId";
import { LockToken } from "../../../src/domain/value-objects/LockToken";
import { ResourceId } from "../../../src/domain/value-objects/ResourceId";

function makeLock(resourceId = "character:warrior", agentId = "agent-1"): Lock {
  return new Lock({
    id: "123e4567-e89b-12d3-a456-426614174000",
    resourceId: new ResourceId(resourceId),
    agentId: new AgentId(agentId),
    lockToken: new LockToken("550e8400-e29b-41d4-a716-446655440000"),
    acquiredAt: new Date("2026-05-11T10:00:00.000Z"),
  });
}

describe("makeAcquireLockHandler", () => {
  it("returns lock JSON text on successful acquisition", async () => {
    const lock = makeLock();
    const useCase = sinon.createStubInstance(AcquireLockUseCase);
    useCase.execute.resolves({ acquired: true, lock });

    const handler = makeAcquireLockHandler(useCase);
    const result = await handler({ resourceId: "character:warrior", agentId: "agent-1" });

    expect(result.isError).to.be.undefined;
    expect(result.content).to.have.lengthOf(1);
    expect(result.content[0].text).to.include("Lock acquired");
    expect(result.content[0].text).to.include("550e8400-e29b-41d4-a716-446655440000");
  });

  it("returns an informational conflict message (not an error) when resource is locked", async () => {
    const existingLock = makeLock("character:warrior", "agent-2");
    const useCase = sinon.createStubInstance(AcquireLockUseCase);
    useCase.execute.resolves({ acquired: false, existingLock });

    const handler = makeAcquireLockHandler(useCase);
    const result = await handler({ resourceId: "character:warrior", agentId: "agent-1" });

    expect(result.isError).to.be.undefined;
    expect(result.content[0].text).to.include("already locked");
    expect(result.content[0].text).to.include("agent-2");
    expect(result.content[0].text).to.include("retry acquire_lock");
  });
});

describe("makeReleaseLockHandler", () => {
  it("returns released lock JSON text on success", async () => {
    const lock = makeLock();
    const useCase = sinon.createStubInstance(ReleaseLockUseCase);
    useCase.execute.resolves(lock);

    const handler = makeReleaseLockHandler(useCase);
    const result = await handler({ lockToken: "550e8400-e29b-41d4-a716-446655440000" });

    expect(result.isError).to.be.undefined;
    expect(result.content[0].text).to.include("Lock released");
    expect(result.content[0].text).to.include("550e8400-e29b-41d4-a716-446655440000");
  });

  it("returns a tool error when the token is not found", async () => {
    const useCase = sinon.createStubInstance(ReleaseLockUseCase);
    useCase.execute.rejects(
      new ReleaseLockError("NOT_FOUND", "No active lock found for token: bad-token"),
    );

    const handler = makeReleaseLockHandler(useCase);
    const result = await handler({ lockToken: "bad-token" });

    expect(result.isError).to.equal(true);
    expect(result.content[0].text).to.include("No active lock found");
  });
});

describe("makeGetLockStatusHandler", () => {
  it("returns locked=true with agentId and acquiredAt when the resource is locked", async () => {
    const lock = makeLock("character:warrior", "agent-1");
    const useCase = sinon.createStubInstance(GetLockStatusUseCase);
    useCase.execute.resolves({ locked: true, lock });

    const handler = makeGetLockStatusHandler(useCase);
    const result = await handler({ resourceId: "character:warrior" });

    expect(result.isError).to.be.undefined;
    const parsed = JSON.parse(result.content[0].text) as Record<string, unknown>;
    expect(parsed.locked).to.equal(true);
    expect(parsed.agentId).to.equal("agent-1");
    expect(parsed.acquiredAt).to.equal("2026-05-11T10:00:00.000Z");
  });

  it("returns locked=false when the resource is not locked", async () => {
    const useCase = sinon.createStubInstance(GetLockStatusUseCase);
    useCase.execute.resolves({ locked: false });

    const handler = makeGetLockStatusHandler(useCase);
    const result = await handler({ resourceId: "character:warrior" });

    expect(result.isError).to.be.undefined;
    const parsed = JSON.parse(result.content[0].text) as Record<string, unknown>;
    expect(parsed.locked).to.equal(false);
  });
});
