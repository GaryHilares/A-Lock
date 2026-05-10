import { Lock } from "../entities/Lock";
import { LockToken } from "../value-objects/LockToken";

/**
 * Domain service encapsulating lock-related business rules that do not
 * belong to any single entity.
 */
export class LockDomainService {
  /**
   * Asserts that the provided token authorizes the release of the given lock.
   *
   * This is separated from the use case layer because the authorization rule
   * ("only the token holder may release the lock") is a core business invariant
   * that belongs in the domain, not in application orchestration logic.
   *
   * @param lock - The lock the agent is attempting to release.
   * @param token - The token presented by the agent.
   * @throws {Error} If the token does not match the lock token.
   */
  assertReleaseAuthorized(lock: Lock, token: LockToken): void {
    if (!lock.isAuthorizedBy(token)) {
      throw new Error("Unauthorized: the provided lock token does not match");
    }
  }
}
