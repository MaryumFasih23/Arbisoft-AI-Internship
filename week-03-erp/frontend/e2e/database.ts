import { Client } from "pg";
import { databaseUrl } from "./environment";

/**
 * Direct database access, used for two things only: checking what was stored, and moving
 * timestamps into the past, which stands in for minutes and days going by on the server.
 */
async function query<Row extends object>(sql: string, values?: unknown[]): Promise<Row[]> {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    return (await client.query<Row>(sql, values)).rows;
  } finally {
    await client.end();
  }
}

export async function resetDatabase(): Promise<void> {
  await query(`
    TRUNCATE login_throttles, cleanup_runs, customer_logins, attendance, auth_sessions;
    DELETE FROM role_assignments USING users
      WHERE users.id = role_assignments.user_id AND NOT users.is_primary_admin;
    DELETE FROM users WHERE NOT is_primary_admin;
  `);
}

const SESSIONS_OF_USER =
  "user_id = (SELECT id FROM users WHERE email = $1 AND deleted_at IS NULL)";

/** The user's sessions began earlier. They have been refreshed since, so they are still live. */
export async function ageSessions(email: string, minutes: number): Promise<void> {
  await query(
    `UPDATE auth_sessions SET created_at = created_at - make_interval(mins => $2)
     WHERE ${SESSIONS_OF_USER}`,
    [email, minutes],
  );
}

/** Ten minutes have passed without a refresh. */
export async function expireSessions(email: string): Promise<void> {
  await query(
    `UPDATE auth_sessions SET expires_at = now() - interval '1 second' WHERE ${SESSIONS_OF_USER}`,
    [email],
  );
}

/** Everything the user did happened this many days earlier. */
export async function ageActivity(email: string, days: number): Promise<void> {
  await query(
    `WITH aged AS (
       UPDATE users SET activated_at = activated_at - make_interval(days => $2),
                        last_login_at = last_login_at - make_interval(days => $2)
       WHERE email = $1 AND deleted_at IS NULL RETURNING id
     )
     UPDATE auth_sessions SET last_refreshed_at = last_refreshed_at - make_interval(days => $2)
     FROM aged WHERE auth_sessions.user_id = aged.id`,
    [email, days],
  );
}

export async function attendanceCount(email: string): Promise<number> {
  const [row] = await query<{ count: number }>(
    `SELECT count(*)::int AS count FROM attendance JOIN users ON users.id = user_id
     WHERE email = $1`,
    [email],
  );
  return row?.count ?? 0;
}
