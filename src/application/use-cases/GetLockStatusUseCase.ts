import { Lock } from "../../domain/entities/Lock";
import { ILockRepository } from "../../domain/repositories/ILockRepository";
import { ResourceId } from "../../domain/value-objects/ResourceId";

/**
 * Input data transfer object for querying the lock status of a resource.
 */
export interface GetLockStatusInput {
  /** The identifier of the resource to query. */
  resourceId: string;
}

/**
 * Result describing the lock status of a resource.
 */
export type GetLockStatusResult = { locked: true; lock: Lock } | { locked: false };

/**
 * Use case: Query whether a resource is currently locked.
 *
 * Returns the active lock if one exists, allowing agents to inspect
 * who holds the lock before deciding whether to poll and retry.
 */
export class GetLockStatusUseCase {
  /**
   * Creates a GetLockStatusUseCase.
   *
   * @param lockRepository - Repository used to query lock state.
   */
  constructor(private readonly lockRepository: ILockRepository) {}

  /**
   * Retrieves the current lock status for the specified resource.
   *
   * @param input - The resource identifier to query.
   * @returns A result indicating whether the resource is locked, along with
   *   the lock details if applicable.
   */
  async execute(input: GetLockStatusInput): Promise<GetLockStatusResult> {
    const resourceId = new ResourceId(input.resourceId);
    const lock = await this.lockRepository.findByResourceId(resourceId);

    if (lock !== null) {
      return { locked: true, lock };
    }

    return { locked: false };
  }
}
