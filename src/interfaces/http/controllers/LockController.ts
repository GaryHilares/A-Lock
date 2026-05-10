import { NextFunction, Request, Response } from "express";
import { AcquireLockUseCase } from "../../../application/use-cases/AcquireLockUseCase";
import { GetLockStatusUseCase } from "../../../application/use-cases/GetLockStatusUseCase";
import { ReleaseLockUseCase } from "../../../application/use-cases/ReleaseLockUseCase";

/**
 * HTTP controller handling all lock-related endpoints.
 *
 * Delegates to application-layer use cases and maps results to HTTP status
 * codes and JSON response bodies.
 */
export class LockController {
  /**
   * Creates a LockController.
   *
   * @param acquireLockUseCase - Use case for acquiring locks.
   * @param releaseLockUseCase - Use case for releasing locks.
   * @param getLockStatusUseCase - Use case for querying lock status.
   */
  constructor(
    private readonly acquireLockUseCase: AcquireLockUseCase,
    private readonly releaseLockUseCase: ReleaseLockUseCase,
    private readonly getLockStatusUseCase: GetLockStatusUseCase,
  ) {}

  /**
   * POST /locks
   *
   * Attempts to acquire an exclusive lock on a resource.
   *
   * - 201 Created: lock successfully acquired.
   * - 423 Locked: resource is already locked by another agent.
   *
   * @param req - Express request with body `{ resourceId, agentId }`.
   * @param res - Express response.
   * @param next - Express next function for error propagation.
   */
  acquire = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { resourceId, agentId } = req.body as { resourceId?: string; agentId?: string };

      if (!resourceId || !agentId) {
        res.status(400).json({ error: "resourceId and agentId are required" });
        return;
      }

      const result = await this.acquireLockUseCase.execute({ resourceId, agentId });

      if (result.acquired) {
        res.status(201).json(result.lock.toJSON());
        return;
      }

      res.status(423).json({
        error: "Resource is already locked",
        existingLock: {
          agentId: result.existingLock.agentId.toString(),
          acquiredAt: result.existingLock.acquiredAt.toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  };

  /**
   * DELETE /locks/:lockToken
   *
   * Releases the lock identified by its token.
   *
   * - 200 OK: lock successfully released.
   * - 400 Bad Request: token is not a valid UUID.
   * - 404 Not Found: no active lock matches the token.
   *
   * @param req - Express request with param `lockToken`.
   * @param res - Express response.
   * @param next - Express next function for error propagation.
   */
  release = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const lockToken = req.params["lockToken"] as string;
      const lock = await this.releaseLockUseCase.execute({ lockToken });
      res.status(200).json(lock.toJSON());
    } catch (err) {
      next(err);
    }
  };

  /**
   * GET /locks/:resourceId/status
   *
   * Returns the current lock status for a resource.
   *
   * - 200 OK: always returned; body contains `locked` boolean and optionally
   *   partial lock details (agentId, acquiredAt) if locked.
   *
   * @param req - Express request with param `resourceId`.
   * @param res - Express response.
   * @param next - Express next function for error propagation.
   */
  getStatus = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const resourceId = req.params["resourceId"] as string;
      const result = await this.getLockStatusUseCase.execute({ resourceId });

      if (result.locked) {
        res.status(200).json({
          locked: true,
          agentId: result.lock.agentId.toString(),
          acquiredAt: result.lock.acquiredAt.toISOString(),
        });
        return;
      }

      res.status(200).json({ locked: false });
    } catch (err) {
      next(err);
    }
  };
}
