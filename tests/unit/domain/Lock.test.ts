import { expect } from "chai";
import { Lock } from "../../../src/domain/entities/Lock";
import { AgentId } from "../../../src/domain/value-objects/AgentId";
import { LockToken } from "../../../src/domain/value-objects/LockToken";
import { ResourceId } from "../../../src/domain/value-objects/ResourceId";

const VALID_TOKEN_A = "550e8400-e29b-41d4-a716-446655440000";
const VALID_TOKEN_B = "660e8400-e29b-41d4-a716-446655440001";

function makeLock(overrides: Partial<{ lockToken: string }> = {}): Lock {
  return new Lock({
    id: "123e4567-e89b-12d3-a456-426614174000",
    resourceId: new ResourceId("story.md"),
    agentId: new AgentId("agent-1"),
    lockToken: new LockToken(overrides.lockToken ?? VALID_TOKEN_A),
    acquiredAt: new Date("2024-01-01T00:00:00Z"),
  });
}

describe("Lock entity", () => {
  describe("constructor", () => {
    it("stores all properties correctly", () => {
      const lock = makeLock();
      expect(lock.resourceId.toString()).to.equal("story.md");
      expect(lock.agentId.toString()).to.equal("agent-1");
      expect(lock.lockToken.toString()).to.equal(VALID_TOKEN_A);
    });
  });

  describe("isAuthorizedBy", () => {
    it("returns true when token matches", () => {
      const lock = makeLock({ lockToken: VALID_TOKEN_A });
      expect(lock.isAuthorizedBy(new LockToken(VALID_TOKEN_A))).to.be.true;
    });

    it("returns false when token does not match", () => {
      const lock = makeLock({ lockToken: VALID_TOKEN_A });
      expect(lock.isAuthorizedBy(new LockToken(VALID_TOKEN_B))).to.be.false;
    });
  });

  describe("toJSON", () => {
    it("returns a plain object with ISO date and string IDs", () => {
      const lock = makeLock();
      const json = lock.toJSON();
      expect(json.resourceId).to.equal("story.md");
      expect(json.agentId).to.equal("agent-1");
      expect(json.lockToken).to.equal(VALID_TOKEN_A);
      expect(json.acquiredAt).to.equal("2024-01-01T00:00:00.000Z");
    });
  });
});

describe("ResourceId value object", () => {
  it("trims whitespace from the value", () => {
    const id = new ResourceId("  story.md  ");
    expect(id.toString()).to.equal("story.md");
  });

  it("throws when given an empty string", () => {
    expect(() => new ResourceId("")).to.throw("must not be empty");
  });

  it("throws when given only whitespace", () => {
    expect(() => new ResourceId("   ")).to.throw("must not be empty");
  });

  it("considers two ResourceIds equal when their values match", () => {
    expect(new ResourceId("story.md").equals(new ResourceId("story.md"))).to.be.true;
  });

  it("considers two ResourceIds unequal when their values differ", () => {
    expect(new ResourceId("story.md").equals(new ResourceId("proposal.md"))).to.be.false;
  });
});

describe("AgentId value object", () => {
  it("throws when given an empty string", () => {
    expect(() => new AgentId("")).to.throw("must not be empty");
  });

  it("stores the trimmed value", () => {
    expect(new AgentId("  agent-1  ").toString()).to.equal("agent-1");
  });
});

describe("LockToken value object", () => {
  it("accepts a valid lowercase UUID", () => {
    expect(() => new LockToken(VALID_TOKEN_A)).to.not.throw();
  });

  it("accepts a valid uppercase UUID and normalises it to lowercase", () => {
    const token = new LockToken(VALID_TOKEN_A.toUpperCase());
    expect(token.toString()).to.equal(VALID_TOKEN_A.toLowerCase());
  });

  it("throws for a non-UUID string", () => {
    expect(() => new LockToken("not-a-uuid")).to.throw("valid UUID");
  });

  it("throws for an empty string", () => {
    expect(() => new LockToken("")).to.throw("valid UUID");
  });

  it("considers two equal tokens as equal", () => {
    expect(new LockToken(VALID_TOKEN_A).equals(new LockToken(VALID_TOKEN_A))).to.be.true;
  });

  it("considers two different tokens as unequal", () => {
    expect(new LockToken(VALID_TOKEN_A).equals(new LockToken(VALID_TOKEN_B))).to.be.false;
  });
});
