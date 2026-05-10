import { env } from "../../infrastructure/config/env";
import { pool } from "../../infrastructure/database/pool";
import { PostgresLockRepository } from "../../infrastructure/database/PostgresLockRepository";
import { createApp } from "./app";

const lockRepository = new PostgresLockRepository(pool);
const app = createApp(lockRepository);

const server = app.listen(env.port, () => {
  // eslint-disable-next-line no-console
  console.log(`A-Lock server listening on port ${env.port} [${env.nodeEnv}]`);
});

process.on("SIGTERM", () => {
  // eslint-disable-next-line no-console
  console.log("SIGTERM received. Shutting down gracefully...");
  server.close(async () => {
    await pool.end();
    // eslint-disable-next-line no-console
    console.log("Server closed.");
    process.exit(0);
  });
});
