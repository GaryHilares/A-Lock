import { NextFunction, Request, Response } from "express";
import { ReleaseLockError } from "../../../application/use-cases/ReleaseLockUseCase";

/**
 * Centralized Express error-handling middleware.
 *
 * Translates domain and application errors into appropriate HTTP responses.
 * Must be registered after all route handlers.
 *
 * @param err - The error thrown by a route handler or middleware.
 * @param _req - The incoming request (unused).
 * @param res - The outgoing response.
 * @param _next - The next middleware (unused but required by Express signature).
 */
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof ReleaseLockError) {
    const status = err.code === "NOT_FOUND" ? 404 : 401;
    res.status(status).json({ error: err.message });
    return;
  }

  if (err instanceof Error) {
    if (err.message.includes("must not be empty") || err.message.includes("must be a valid UUID")) {
      res.status(400).json({ error: err.message });
      return;
    }

    // eslint-disable-next-line no-console
    console.error("Unhandled error:", err);
    res.status(500).json({ error: "Internal server error" });
    return;
  }

  res.status(500).json({ error: "Internal server error" });
}
