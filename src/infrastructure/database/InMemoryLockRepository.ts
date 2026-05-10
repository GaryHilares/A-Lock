import { v4 as uuidv4 } from "uuid";
import { Lock } from "../../domain/entities/Lock";
import { ILockRepository } from "../../domain/repositories/ILockRepository";
import { AgentId } from "../../domain/value-objects/AgentId";
import { LockToken } from "../../domain/value-objects/LockToken";
import { ResourceId } from "../../domain/value-objects/ResourceId";

/**
 * In-memory implementation of {@link ILockRepository}.
 *
 * Suitable for testing without a running database. Atomicity is preserved by
 * Node.js's single-threaded event loop: the critical section inside
 * {@link acquireOrFail} runs synchronously, so two concurrent callers cannot
 * both receive a non-null result for the same resource.
 */
export class InMemoryLockRepository implements ILockRepository {
  /**
   * Active locks keyed by resource ID string.
   */
  private readonly locks = new Map<string, Lock>();

  /**
   * Atomically inserts a lock for the resource if one does not already exist.
   *
   * @param resourceId - The resource to lock.
   * @param agentId - The agent requesting the lock.
   * @returns The new Lock, or null if the resource was already locked.
   */
  async acquireOrFail(resourceId: ResourceId, agentId: AgentId): Promise<Lock | null> {
    const key = resourceId.toString();

    if (this.locks.has(key)) {
      return null;
    }

    const lock = new Lock({
      id: uuidv4(),
      resourceId,
      agentId,
      lockToken: new LockToken(uuidv4()),
      acquiredAt: new Date(),
    });

    this.locks.set(key, lock);
    return lock;
  }

  /**
   * Removes the lock whose token matches and returns it.
   *
   * @param lockToken - The token identifying the lock to remove.
   * @returns The removed Lock, or null if no match was found.
   */
  async releaseByToken(lockToken: LockToken): Promise<Lock | null> {
    for (const [key, lock] of this.locks) {
      if (lock.lockToken.equals(lockToken)) {
        this.locks.delete(key);
        return lock;
      }
    }
    return null;
  }

  /**
   * Returns the active lock for a resource, if any.
   *
   * @param resourceId - The resource to query.
   * @returns The active Lock, or null if the resource is not locked.
   */
  async findByResourceId(resourceId: ResourceId): Promise<Lock | null> {
    return this.locks.get(resourceId.toString()) ?? null;
  }
}
