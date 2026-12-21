import { resetDatabase } from "./database";

/** Runs once the servers are up, so the tables and the primary admin exist. */
export default async function globalSetup(): Promise<void> {
  await resetDatabase();
}
