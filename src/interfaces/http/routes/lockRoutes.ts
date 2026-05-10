import { Router } from "express";
import { LockController } from "../controllers/LockController";

/**
 * Registers all lock-related routes on a new Express Router.
 *
 * @param controller - The LockController instance handling requests.
 * @returns A configured Express Router.
 */
export function createLockRouter(controller: LockController): Router {
  const router = Router();

  /**
   * @route  POST /locks
   * @desc   Acquire an exclusive lock on a resource
   * @body   { resourceId: string, agentId: string }
   */
  router.post("/", controller.acquire);

  /**
   * @route  DELETE /locks/:lockToken
   * @desc   Release a lock using its token
   * @param  lockToken - The UUID token returned when the lock was acquired
   */
  router.delete("/:lockToken", controller.release);

  /**
   * @route  GET /locks/:resourceId/status
   * @desc   Get the current lock status of a resource
   * @param  resourceId - The resource identifier to query
   */
  router.get("/:resourceId/status", controller.getStatus);

  return router;
}
