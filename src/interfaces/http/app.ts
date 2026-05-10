import cors from "cors";
import express, { Application } from "express";
import helmet from "helmet";
import { AcquireLockUseCase } from "../../application/use-cases/AcquireLockUseCase";
import { GetLockStatusUseCase } from "../../application/use-cases/GetLockStatusUseCase";
import { ReleaseLockUseCase } from "../../application/use-cases/ReleaseLockUseCase";
import { LockDomainService } from "../../domain/services/LockDomainService";
import { ILockRepository } from "../../domain/repositories/ILockRepository";
import { errorHandler } from "./middleware/errorHandler";
import { LockController } from "./controllers/LockController";
import { createLockRouter } from "./routes/lockRoutes";
import { createMcpHandler } from "../mcp/mcpHandler";

/**
 * Composes and returns the configured Express application.
 *
 * Dependencies are wired here to keep the composition root explicit and
 * to allow tests to inject a different repository (e.g. an in-memory stub).
 *
 * @param lockRepository - The lock repository implementation to use.
 * @returns A fully configured Express Application.
 */
export function createApp(lockRepository: ILockRepository): Application {
  const app = express();

  app.use(helmet());
  app.use(cors());
  app.use(express.json());

  const lockDomainService = new LockDomainService();
  const acquireLockUseCase = new AcquireLockUseCase(lockRepository);
  const releaseLockUseCase = new ReleaseLockUseCase(lockRepository, lockDomainService);
  const getLockStatusUseCase = new GetLockStatusUseCase(lockRepository);

  const lockController = new LockController(
    acquireLockUseCase,
    releaseLockUseCase,
    getLockStatusUseCase,
  );

  app.use("/locks", createLockRouter(lockController));

  app.post("/mcp", createMcpHandler(acquireLockUseCase, releaseLockUseCase, getLockStatusUseCase));

  app.get("/health", (_req, res) => {
    res.status(200).json({ status: "ok" });
  });

  app.use(errorHandler);

  return app;
}
