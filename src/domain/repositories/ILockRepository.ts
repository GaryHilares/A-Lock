import { Lock } from "../entities/Lock";
import { AgentId } from "../value-objects/AgentId";
import { LockToken } from "../value-objects/LockToken";
import { ResourceId } from "../value-objects/ResourceId";

/**
 * Repository interface for persisting and querying locks.
 *
 * Implementations must guarantee that {@link acquireOrFail} is atomic —
 * concurrent calls for the same resource must result in exactly one success.
 */
export interface ILockRepository {
  /**
   * Atomically acquires a lock for the given resource.
   *
   * If the resource is already locked, returns `null` instead of creating a
   * duplicate lock. The atomicity guarantee must be upheld at the persistence
   * layer (e.g. via a unique constraint + INSERT ... ON CONFLICT DO NOTHING).
   *
   * @param resourceId - The resource to lock.
   * @param agentId - The agent requesting the lock.
   * @returns The newly created Lock, or null if the resource is already locked.
   */
  acquireOrFail(resourceId: ResourceId, agentId: AgentId): Promise<Lock | null>;

  /**
   * Releases the lock identified by the given token.
   *
   * @param lockToken - The token that was issued when the lock was acquired.
   * @returns The released Lock, or null if no matching lock was found.
   */
  releaseByToken(lockToken: LockToken): Promise<Lock | null>;

  /**
   * Retrieves the active lock for a resource, if one exists.
   *
   * @param resourceId - The resource to query.
   * @returns The active Lock, or null if the resource is not currently locked.
   */
  findByResourceId(resourceId: ResourceId): Promise<Lock | null>;
}
