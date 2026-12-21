/** Settings shared by the servers under test and the scenarios. None of them is a real secret. */
export const API_PORT = 8100;
export const WEB_PORT = 4273;

export const databaseUrl =
  process.env.E2E_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/erp_e2e";

// The suite deletes data, so it refuses any database that is not clearly meant for it.
if (!new URL(databaseUrl).pathname.endsWith("_e2e")) {
  throw new Error("E2E_DATABASE_URL must name a database that ends in _e2e");
}

export const ADMIN = { email: "e2e-admin@example.com", password: "E2e-Admin-Password-1" };

export const serverEnvironment = {
  PYTHON: process.env.E2E_PYTHON ?? "python",
  ENVIRONMENT: "test",
  LOG_LEVEL: "WARNING",
  DATABASE_URL: databaseUrl.replace(/^postgresql:/, "postgresql+asyncpg:"),
  JWT_SECRET_KEY: "end-to-end-tests-only-secret-key-0123456789",
  ADMIN_EMAIL: ADMIN.email,
  ADMIN_PASSWORD: ADMIN.password,
  BUSINESS_TIMEZONE: "Asia/Karachi",
  // Cheap hashing: the cost of Argon2 is not what these scenarios are about.
  PASSWORD_HASH_TIME_COST: "1",
  PASSWORD_HASH_MEMORY_COST_KIB: "1024",
  PASSWORD_HASH_PARALLELISM: "1",
};
