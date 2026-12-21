import { act, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { apiError, json } from "../../test/mockApi";
import { endSession, renderDashboard } from "../../test/renderDashboard";

const MINUTE = 60_000;
const START = Date.parse("2026-01-02T09:00:00Z");

beforeEach(() => {
  vi.useFakeTimers({ now: START, shouldAdvanceTime: true });
});
afterEach(async () => {
  await endSession();
  vi.useRealTimers();
});

const overview = (status: string, eligibleInMinutes: number, extra: object = {}) => ({
  status,
  timezone: "UTC",
  today: "2026-01-02",
  recorded_at: null,
  session_started_at: new Date(START - (30 - eligibleInMinutes) * MINUTE).toISOString(),
  eligible_at: new Date(START + eligibleInMinutes * MINUTE).toISOString(),
  counts_for: "2026-01-02",
  ...extra,
});

const attendanceCalls = (calls: { route: string }[]) =>
  calls.filter((call) => call.route === "GET /attendance/me").length;

it("asks for the result when the required time is reached", async () => {
  let isRecorded = false;
  const { calls } = await renderDashboard("staff", {
    "GET /attendance/me": () =>
      json(
        isRecorded
          ? overview("recorded", 2, { recorded_at: "2026-01-02T09:02:00Z" })
          : overview("in_progress", 2),
      ),
  });
  expect(await screen.findByText(/28 of 30 minutes/)).toBeVisible();

  isRecorded = true;
  await act(() => vi.advanceTimersByTimeAsync(2.5 * MINUTE));

  expect(await screen.findByText(/^Recorded for 2 Jan 2026/)).toBeVisible();
  expect(attendanceCalls(calls)).toBe(2);
});

it("does not extend an unattended session just to ask", async () => {
  const { calls } = await renderDashboard("staff", {
    "GET /attendance/me": () => json(overview("in_progress", 6)),
    "POST /auth/refresh": () => apiError(500, "must_not_be_called"),
  });
  await screen.findByText(/24 of 30 minutes/);

  // The access token expires after 5 minutes; the time is reached after 6.
  await act(() => vi.advanceTimersByTimeAsync(7 * MINUTE));

  expect(screen.getByText(/recorded with your next activity/)).toBeVisible();
  expect(attendanceCalls(calls)).toBe(1);
  expect(calls.map((call) => call.route)).not.toContain("POST /auth/refresh");
});

it("warns shortly before an inactive session ends", async () => {
  await renderDashboard("staff");
  await screen.findByRole("heading", { name: "Current session" });

  await act(() => vi.advanceTimersByTimeAsync(8.9 * MINUTE));
  expect(screen.queryByText(/You have been inactive/)).not.toBeInTheDocument();
  await act(() => vi.advanceTimersByTimeAsync(0.2 * MINUTE));

  expect(screen.getByRole("alert")).toHaveTextContent("You have been inactive");
});

it("explains that a session which ran past midnight cannot earn today", async () => {
  await renderDashboard("staff", {
    "GET /attendance/me": () =>
      json(overview("new_session_required", 0, { counts_for: "2026-01-01" })),
  });

  expect(await screen.findByText(/already counted for 1 Jan 2026/)).toBeVisible();
});
