import { expect } from "chai";
import sinon from "sinon";
import {
  ReleaseLockUseCase,
  ReleaseLockError,
} from "../../../src/application/use-cases/ReleaseLockUseCase";
import { Lock } from "../../../src/domain/entities/Lock";
import { ILockRepository } from "../../../src/domain/repositories/ILockRepository";
import { LockDomainService } from "../../../src/domain/services/LockDomainService";
import { AgentId } from "../../../src/domain/value-objects/AgentId";
import { LockToken } from "../../../src/domain/value-objects/LockToken";
import { ResourceId } from "../../../src/domain/value-objects/ResourceId";

const VALID_TOKEN = "550e8400-e29b-41d4-a716-446655440000";

function makeLock(token = VALID_TOKEN): Lock {
  return new Lock({
    id: "123e4567-e89b-12d3-a456-426614174000",
    resourceId: new ResourceId("story.md"),
    agentId: new AgentId("agent-1"),
    lockToken: new LockToken(token),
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

describe("ReleaseLockUseCase", () => {
  it("returns the released lock on success", async () => {
    const repo = makeRepo();
    const lock = makeLock();
    repo.releaseByToken.resolves(lock);

    const useCase = new ReleaseLockUseCase(repo, new LockDomainService());
    const result = await useCase.execute({ lockToken: VALID_TOKEN });
    expect(result).to.equal(lock);
  });

  it("throws ReleaseLockError with NOT_FOUND when no lock matches", async () => {
    const repo = makeRepo();
    repo.releaseByToken.resolves(null);

    const useCase = new ReleaseLockUseCase(repo, new LockDomainService());
    try {
      await useCase.execute({ lockToken: VALID_TOKEN });
      expect.fail("Should have thrown");
    } catch (err) {
      expect(err).to.be.instanceOf(ReleaseLockError);
      expect((err as ReleaseLockError).code).to.equal("NOT_FOUND");
    }
  });

  it("throws for an invalid (non-UUID) token without calling the repository", async () => {
    const repo = makeRepo();
    const useCase = new ReleaseLockUseCase(repo, new LockDomainService());
    await expect(useCase.execute({ lockToken: "bad-token" })).to.be.rejectedWith("valid UUID");
    expect(repo.releaseByToken.called).to.be.false;
  });
});
