import { Lock } from "../../domain/entities/Lock";
import { ILockRepository } from "../../domain/repositories/ILockRepository";
import { LockDomainService } from "../../domain/services/LockDomainService";
import { LockToken } from "../../domain/value-objects/LockToken";

/**
 * Input data transfer object for releasing a lock.
 */
export interface ReleaseLockInput {
  /** The lock token returned when the lock was acquired. */
  lockToken: string;
}

/**
 * Known error codes for lock release failures.
 */
export type ReleaseLockErrorCode = "NOT_FOUND" | "UNAUTHORIZED";

/**
 * Error thrown when a lock release operation fails.
 */
export class ReleaseLockError extends Error {
  /**
   * Creates a ReleaseLockError.
   *
   * @param code - A machine-readable error code.
   * @param message - A human-readable description.
   */
  constructor(
    public readonly code: ReleaseLockErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ReleaseLockError";
  }
}

/**
 * Use case: Release a previously acquired lock using its token.
 *
 * Validates the token format, checks that the lock exists, enforces
 * authorization via the domain service, and delegates deletion to the
 * repository.
 */
export class ReleaseLockUseCase {
  /**
   * Creates a ReleaseLockUseCase.
   *
   * @param lockRepository - Repository used to find and delete locks.
   * @param lockDomainService - Domain service enforcing release authorization.
   */
  constructor(
    private readonly lockRepository: ILockRepository,
    private readonly lockDomainService: LockDomainService,
  ) {}

  /**
   * Releases the lock associated with the provided token.
   *
   * @param input - Contains the lock token to use for the release.
   * @returns The lock that was released.
   * @throws {ReleaseLockError} With code NOT_FOUND if no lock matches the token.
   * @throws {ReleaseLockError} With code UNAUTHORIZED if the token is invalid.
   * @throws {Error} If the token string is not a valid UUID.
   */
  async execute(input: ReleaseLockInput): Promise<Lock> {
    const lockToken = new LockToken(input.lockToken);

    const lock = await this.lockRepository.releaseByToken(lockToken);

    if (lock === null) {
      throw new ReleaseLockError("NOT_FOUND", `No active lock found for token: ${input.lockToken}`);
    }

    // The domain service validates authorization; releaseByToken already matched
    // on the token, so this assertion always passes here. It is kept for explicitness
    // and to guard against future repository implementations that may not filter by token.
    this.lockDomainService.assertReleaseAuthorized(lock, lockToken);

    return lock;
  }
}
