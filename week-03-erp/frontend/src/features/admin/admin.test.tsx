import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { apiError, json, page, user } from "../../test/mockApi";
import { endSession, renderDashboard } from "../../test/renderDashboard";

afterEach(endSession);

async function openTab(name: string, handlers: Parameters<typeof renderDashboard>[1] = {}) {
  const rendered = await renderDashboard("admin", handlers);
  await rendered.pointer.click(await screen.findByRole("tab", { name }));
  return rendered;
}

const history = () =>
  json(
    page([
      {
        id: 1,
        role: "staff",
        previous_role: null,
        assigned_by_email: "admin@example.com",
        assigned_at: "2026-01-01T00:00:00Z",
        deactivated_at: null,
      },
    ]),
  );

describe("users", () => {
  const handlers = {
    "GET /users": () => json(page([user()], 25)),
    "GET /users/u1/role-history": history,
  };

  it("searches once typing pauses, starting from the first page", async () => {
    const { calls, pointer } = await openTab("Users", handlers);
    await pointer.click(await screen.findByRole("button", { name: "Next" }));
    await waitFor(() => expect(calls.at(-1)?.query).toEqual({ limit: "10", offset: "10" }));
    const before = calls.length;

    await pointer.type(screen.getByLabelText("Search users"), "sara");

    await waitFor(() => expect(calls).toHaveLength(before + 1));
    expect(calls.at(-1)?.query).toEqual({ search: "sara", limit: "10", offset: "0" });
  });

  it("validates a new user and shows the API's refusal", async () => {
    const { calls, pointer } = await openTab("Users", {
      ...handlers,
      "POST /users": () => apiError(409, "email_already_registered", "Email already registered"),
    });
    await pointer.click(screen.getByRole("button", { name: "Create user" }));
    const dialog = within(screen.getByRole("dialog"));
    await pointer.type(dialog.getByLabelText("Full name"), "New Person");
    await pointer.type(dialog.getByLabelText("Email"), "new@example.com");
    await pointer.type(dialog.getByLabelText("Password"), "short");
    await pointer.click(dialog.getByRole("button", { name: "Create user" }));

    expect(dialog.getByText("Use at least 12 characters.")).toBeVisible();
    expect(dialog.getByText("Choose a role.")).toBeVisible();
    expect(calls.some((call) => call.route === "POST /users")).toBe(false);

    await pointer.type(dialog.getByLabelText("Password"), "-but-now-longer");
    await pointer.selectOptions(dialog.getByLabelText("Role"), "customer");
    await pointer.click(dialog.getByRole("button", { name: "Create user" }));

    expect(await dialog.findByRole("alert")).toHaveTextContent("Email already registered");
    expect(calls.find((call) => call.route === "POST /users")?.body).toEqual({
      full_name: "New Person",
      email: "new@example.com",
      password: "short-but-now-longer",
      role: "customer",
    });
  });

  it("changes a role only after confirmation, then reloads the history", async () => {
    const { calls, pointer } = await openTab("Users", {
      ...handlers,
      "PUT /users/u1/role": () => json(user({ role: "customer" })),
    });
    await pointer.click(await screen.findByRole("button", { name: "Manage Sara Khan" }));
    await pointer.selectOptions(screen.getByLabelText("Assigned role"), "customer");
    await pointer.click(screen.getByRole("button", { name: "Change role" }));
    expect(calls.some((call) => call.route.startsWith("PUT"))).toBe(false);

    await pointer.click(screen.getByRole("button", { name: "Confirm change" }));

    expect(await screen.findByText("Role changed to Customer.")).toBeVisible();
    expect(calls.find((call) => call.route.startsWith("PUT"))?.body).toEqual({ role: "customer" });
    await waitFor(() =>
      expect(calls.filter((call) => call.route.endsWith("/role-history"))).toHaveLength(2),
    );
  });

  it("does not deactivate when the confirmation is cancelled", async () => {
    const { calls, pointer } = await openTab("Users", handlers);
    await pointer.click(await screen.findByRole("button", { name: "Manage Sara Khan" }));
    await pointer.click(screen.getByRole("button", { name: "Deactivate account" }));
    await pointer.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("button", { name: "Deactivate" })).not.toBeInTheDocument();
    expect(calls.some((call) => call.route.startsWith("PUT"))).toBe(false);
  });

  it("offers no role or status change for the primary admin", async () => {
    const { pointer } = await openTab("Users", {
      ...handlers,
      "GET /users": () => json(page([user({ is_primary_admin: true, role: "admin" })])),
    });
    await pointer.click(await screen.findByRole("button", { name: "Manage Sara Khan" }));

    expect(screen.getByText(/primary admin/)).toBeVisible();
    expect(screen.queryByLabelText("Assigned role")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /activate/i })).not.toBeInTheDocument();
  });
});

describe("statistics", () => {
  it("shows totals and gives every chart a table with the same values", async () => {
    await renderDashboard("admin");

    const totals = (await screen.findByText("Customer logins")).closest("dl");
    expect(totals).toHaveTextContent("Customer logins7Unique customers5New customers3");
    const table = screen.getByRole("region", { name: "New customers per day", hidden: true });
    expect(table).toHaveTextContent("2 Jan 20263");
  });

  it("does not request an impossible date range", async () => {
    const { calls } = await renderDashboard("admin");
    const from = await screen.findByLabelText("From");
    await waitFor(() => expect(from).toHaveValue("2026-01-02"));
    const before = calls.length;

    fireEvent.change(from, { target: { value: "2026-02-01" } });

    expect(from).toHaveAccessibleDescription("The start date must not be after the end date.");
    expect(calls).toHaveLength(before);
  });

  it("recovers from a failure when the admin tries again", async () => {
    let isDown = true;
    const { pointer } = await renderDashboard("admin", {
      "GET /analytics/attendance": () =>
        isDown
          ? apiError(503, "service_unavailable", "Temporarily unavailable")
          : json({ days: [], summary: { attendance_records: 0, unique_employees: 9 } }),
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("Temporarily unavailable");

    isDown = false;
    await pointer.click(screen.getByRole("button", { name: "Try again" }));

    expect((await screen.findByText("Employees present")).nextSibling).toHaveTextContent("9");
  });
});

it("filters attendance by employee and says when nothing matches", async () => {
  const { calls, pointer } = await openTab("Attendance");
  expect(await screen.findByText("No attendance matches these filters.")).toBeVisible();

  await pointer.type(screen.getByLabelText("Search employees"), "omar");
  fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-01-05" } });

  await waitFor(() =>
    expect(calls.at(-1)?.query).toEqual({
      search: "omar",
      date_from: "2026-01-05",
      limit: "10",
      offset: "0",
    }),
  );
});
