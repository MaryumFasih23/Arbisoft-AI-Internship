import { vi } from "vitest";
import type { CurrentUser, Page, Role, User } from "../types/api";

export interface ApiCall {
  route: string;
  query: Record<string, string>;
  body: unknown;
  authorization: string | null;
}

type Handler = (call: ApiCall) => Response | Promise<Response>;

/** Replace fetch with handlers keyed by "METHOD /path"; returns the calls as they are made. */
export function mockApi(handlers: Record<string, Handler>): ApiCall[] {
  const calls: ApiCall[] = [];
  vi.stubGlobal("fetch", async (input: string, init: RequestInit) => {
    const url = new URL(input, "http://localhost");
    const call: ApiCall = {
      route: `${init.method ?? "GET"} ${url.pathname.replace("/api/v1", "")}`,
      query: Object.fromEntries(url.searchParams),
      body: typeof init.body === "string" ? JSON.parse(init.body) : undefined,
      authorization: new Headers(init.headers).get("Authorization"),
    };
    calls.push(call);
    const handler = handlers[call.route];
    if (!handler) throw new TypeError(`Unexpected request: ${call.route}`);
    return handler(call);
  });
  return calls;
}

export const json = (body: unknown, status = 200) => Response.json(body, { status });

export const apiError = (status: number, code: string, message = code) =>
  json({ error: { code, message } }, status);

export const noContent = () => new Response(null, { status: 204 });

export const tokens = (accessToken = "access-1") =>
  json({ access_token: accessToken, expires_in: 300, refresh_expires_in: 600 });

export const page = <Item>(items: Item[], total = items.length): Page<Item> => ({
  items,
  total,
  limit: 10,
  offset: 0,
});

export const currentUser = (role: Role): CurrentUser => ({
  id: "me",
  email: `${role}@example.com`,
  full_name: `Test ${role}`,
  role,
});

export const user = (overrides: Partial<User> = {}): User => ({
  id: "u1",
  email: "sara@example.com",
  full_name: "Sara Khan",
  role: "staff",
  is_active: true,
  is_primary_admin: false,
  last_login_at: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  ...overrides,
});

const DAY = { date: "2026-01-02" };

/** Handlers for a dashboard without data; tests override what they are about. */
export const emptyDashboard = (role: Role): Record<string, Handler> => ({
  "POST /auth/login": () => tokens(),
  "POST /auth/refresh": () => tokens("renewed"),
  "POST /auth/logout": noContent,
  "GET /auth/me": () => json(currentUser(role)),
  "GET /auth/session": () =>
    json({
      started_at: "2026-01-02T09:00:00Z",
      last_refreshed_at: "2026-01-02T09:00:00Z",
      expires_at: "2026-01-02T09:10:00Z",
      absolute_expires_at: "2026-01-02T21:00:00Z",
    }),
  "GET /attendance/me": () =>
    json({
      status: "in_progress",
      timezone: "UTC",
      today: "2026-01-02",
      recorded_at: null,
      session_started_at: new Date().toISOString(),
      eligible_at: new Date(Date.now() + 30 * 60_000).toISOString(),
      counts_for: "2026-01-02",
    }),
  "GET /users": () => json(page([])),
  "GET /attendance": () => json(page([])),
  "GET /analytics/customers": () =>
    json({
      timezone: "Asia/Karachi",
      date_from: DAY.date,
      date_to: DAY.date,
      summary: { total_logins: 7, unique_customers: 5, new_customers: 3 },
      days: [{ ...DAY, total_logins: 7, unique_customers: 5, new_customers: 3 }],
    }),
  "GET /analytics/attendance": () =>
    json({
      timezone: "Asia/Karachi",
      date_from: DAY.date,
      date_to: DAY.date,
      summary: { attendance_records: 4, unique_employees: 2 },
      days: [{ ...DAY, attendance_records: 4, unique_employees: 2 }],
    }),
});
