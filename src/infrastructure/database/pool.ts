import { Pool } from "pg";
import { env } from "../config/env";

/**
 * Shared PostgreSQL connection pool for the application.
 *
 * A single pool instance is exported and reused across all repository
 * operations to maximise connection reuse and minimise latency.
 */
export const pool = new Pool({
  host: env.db.host,
  port: env.db.port,
  database: env.db.name,
  user: env.db.user,
  password: env.db.password,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

pool.on("error", (err) => {
  // eslint-disable-next-line no-console
  console.error("Unexpected error on idle database client", err);
  process.exit(1);
});
