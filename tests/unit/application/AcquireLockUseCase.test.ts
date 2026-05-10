import { expect } from "chai";
import sinon from "sinon";
import { AcquireLockUseCase } from "../../../src/application/use-cases/AcquireLockUseCase";
import { Lock } from "../../../src/domain/entities/Lock";
import { ILockRepository } from "../../../src/domain/repositories/ILockRepository";
import { AgentId } from "../../../src/domain/value-objects/AgentId";
import { LockToken } from "../../../src/domain/value-objects/LockToken";
import { ResourceId } from "../../../src/domain/value-objects/ResourceId";

function makeLock(resourceId = "story.md", agentId = "agent-1"): Lock {
  return new Lock({
    id: "123e4567-e89b-12d3-a456-426614174000",
    resourceId: new ResourceId(resourceId),
    agentId: new AgentId(agentId),
    lockToken: new LockToken("550e8400-e29b-41d4-a716-446655440000"),
    acquiredAt: new Date(),
  });
}

function makeRepo(): sinon.SinonStubbedInstance<ILockRepository> {
  return {
    acquireOrFail: sinon.stub(),
    releaseByToken: sinon.stub(),
    findByResourceId: sinon.stub(),
  };
}

describe("AcquireLockUseCase", () => {
  it("returns acquired=true with the new lock when acquisition succeeds", async () => {
    const repo = makeRepo();
    const lock = makeLock();
    repo.acquireOrFail.resolves(lock);

    const useCase = new AcquireLockUseCase(repo);
    const result = await useCase.execute({ resourceId: "story.md", agentId: "agent-1" });

    expect(result.acquired).to.be.true;
    if (result.acquired) {
      expect(result.lock).to.equal(lock);
    }
  });

  it("returns acquired=false with existingLock when the resource is already locked", async () => {
    const repo = makeRepo();
    const existingLock = makeLock("story.md", "agent-2");
    repo.acquireOrFail.resolves(null);
    repo.findByResourceId.resolves(existingLock);

    const useCase = new AcquireLockUseCase(repo);
    const result = await useCase.execute({ resourceId: "story.md", agentId: "agent-1" });

    expect(result.acquired).to.be.false;
    if (!result.acquired) {
      expect(result.existingLock).to.equal(existingLock);
    }
  });

  it("throws an error if acquireOrFail returns null but findByResourceId also returns null", async () => {
    const repo = makeRepo();
    repo.acquireOrFail.resolves(null);
    repo.findByResourceId.resolves(null);

    const useCase = new AcquireLockUseCase(repo);
    await expect(
      useCase.execute({ resourceId: "story.md", agentId: "agent-1" }),
    ).to.be.rejectedWith("inconsistency");
  });

  it("throws when resourceId is empty", async () => {
    const repo = makeRepo();
    const useCase = new AcquireLockUseCase(repo);
    await expect(useCase.execute({ resourceId: "", agentId: "agent-1" })).to.be.rejectedWith(
      "must not be empty",
    );
  });

  it("throws when agentId is empty", async () => {
    const repo = makeRepo();
    const useCase = new AcquireLockUseCase(repo);
    await expect(useCase.execute({ resourceId: "story.md", agentId: "" })).to.be.rejectedWith(
      "must not be empty",
    );
  });
});
