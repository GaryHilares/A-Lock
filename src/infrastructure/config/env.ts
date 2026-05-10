import "dotenv/config";

/**
 * Typed, validated environment configuration loaded from process.env.
 *
 * All variables must be present at start-up; missing variables cause an
 * immediate process exit to prevent silent misconfiguration.
 */
function requireEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined || value.trim() === "") {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

/**
 * Application environment configuration.
 */
export const env = {
  nodeEnv: process.env["NODE_ENV"] ?? "development",
  port: parseInt(process.env["PORT"] ?? "3000", 10),
  db: {
    host: requireEnv("DB_HOST"),
    port: parseInt(process.env["DB_PORT"] ?? "5432", 10),
    name: requireEnv("DB_NAME"),
    user: requireEnv("DB_USER"),
    password: requireEnv("DB_PASSWORD"),
  },
} as const;
