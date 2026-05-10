import { AgentId } from "../value-objects/AgentId";
import { LockToken } from "../value-objects/LockToken";
import { ResourceId } from "../value-objects/ResourceId";

/**
 * Properties required to reconstitute a Lock entity from persistence.
 */
export interface LockProps {
  id: string;
  resourceId: ResourceId;
  agentId: AgentId;
  lockToken: LockToken;
  acquiredAt: Date;
}

/**
 * Aggregate root representing an exclusive lock on a resource.
 *
 * A Lock is acquired by exactly one agent for a specific resource.
 * Only the holder of the matching {@link LockToken} may release it.
 * The lock prevents other agents from acquiring the same resource
 * until it is released.
 */
export class Lock {
  readonly id: string;
  readonly resourceId: ResourceId;
  readonly agentId: AgentId;
  readonly lockToken: LockToken;
  readonly acquiredAt: Date;

  /**
   * Creates a Lock entity from its properties.
   *
   * Use {@link Lock.create} for new locks or this constructor directly when
   * reconstituting from the database.
   *
   * @param props - The properties of the lock.
   */
  constructor(props: LockProps) {
    this.id = props.id;
    this.resourceId = props.resourceId;
    this.agentId = props.agentId;
    this.lockToken = props.lockToken;
    this.acquiredAt = props.acquiredAt;
  }

  /**
   * Determines whether the provided token authorizes release of this lock.
   *
   * @param token - The token presented by the agent attempting to release.
   * @returns True if the token matches this lock's token.
   */
  isAuthorizedBy(token: LockToken): boolean {
    return this.lockToken.equals(token);
  }

  /**
   * Serializes the lock to a plain object suitable for API responses.
   *
   * @returns A plain object representation of the lock.
   */
  toJSON(): Record<string, unknown> {
    return {
      id: this.id,
      resourceId: this.resourceId.toString(),
      agentId: this.agentId.toString(),
      lockToken: this.lockToken.toString(),
      acquiredAt: this.acquiredAt.toISOString(),
    };
  }
}
