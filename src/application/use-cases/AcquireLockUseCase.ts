import { Lock } from "../../domain/entities/Lock";
import { ILockRepository } from "../../domain/repositories/ILockRepository";
import { AgentId } from "../../domain/value-objects/AgentId";
import { ResourceId } from "../../domain/value-objects/ResourceId";

/**
 * Input data transfer object for acquiring a lock.
 */
export interface AcquireLockInput {
  /** The identifier of the resource to lock. */
  resourceId: string;
  /** The identifier of the agent requesting the lock. */
  agentId: string;
}

/**
 * Result of a lock acquisition attempt.
 */
export type AcquireLockResult =
  | { acquired: true; lock: Lock }
  | { acquired: false; existingLock: Lock };

/**
 * Use case: Acquire an exclusive lock on a resource.
 *
 * Orchestrates the atomic acquisition of a resource lock. If the resource
 * is already locked by another agent, returns the existing lock so that
 * the caller can surface a conflict response.
 */
export class AcquireLockUseCase {
  /**
   * Creates an AcquireLockUseCase.
   *
   * @param lockRepository - Repository used to persist and query locks.
   */
  constructor(private readonly lockRepository: ILockRepository) {}

  /**
   * Attempts to acquire a lock on the specified resource for the given agent.
   *
   * @param input - The resource and agent identifiers.
   * @returns A result indicating whether acquisition succeeded, along with the
   *   new lock or the conflicting existing lock.
   */
  async execute(input: AcquireLockInput): Promise<AcquireLockResult> {
    const resourceId = new ResourceId(input.resourceId);
    const agentId = new AgentId(input.agentId);

    const newLock = await this.lockRepository.acquireOrFail(resourceId, agentId);

    if (newLock !== null) {
      return { acquired: true, lock: newLock };
    }

    const existingLock = await this.lockRepository.findByResourceId(resourceId);
    if (existingLock === null) {
      // Transient race: lock disappeared between acquireOrFail and findByResourceId.
      // Retry from the caller or treat as a conflict.
      throw new Error(
        "Lock state inconsistency: resource appeared unlocked after failed acquisition",
      );
    }

    return { acquired: false, existingLock };
  }
}
