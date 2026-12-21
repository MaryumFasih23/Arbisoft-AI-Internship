import { screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { apiError, emptyDashboard, mockApi } from "./test/mockApi";
import { endSession, renderApp, renderDashboard } from "./test/renderDashboard";

afterEach(endSession);

describe("signing in", () => {
  it("explains missing fields without calling the API", async () => {
    const calls = mockApi({ "POST /auth/refresh": () => apiError(401, "invalid_token") });
    const pointer = renderApp();
    await pointer.click(await screen.findByRole("button", { name: "Sign in" }));

    expect(screen.getByLabelText("Email")).toHaveAccessibleDescription("Enter an email address.");
    expect(screen.getByLabelText("Password")).toHaveAccessibleDescription("Enter your password.");
    expect(screen.getByLabelText("Email")).toHaveFocus();
    expect(calls.filter((call) => call.route === "POST /auth/login")).toEqual([]);
  });

  it("shows why the API refused the credentials", async () => {
    mockApi({
      "POST /auth/login": () => apiError(401, "invalid_credentials", "Incorrect email or password"),
    });
    const pointer = renderApp();
    await pointer.type(await screen.findByLabelText("Email"), "a@example.com");
    await pointer.type(screen.getByLabelText("Password"), "wrong{Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect email or password");
  });

  it("opens the dashboard and never puts a token in web storage", async () => {
    const calls = mockApi(emptyDashboard("customer"));
    const pointer = renderApp();
    await pointer.type(await screen.findByLabelText("Email"), " customer@example.com ");
    await pointer.type(screen.getByLabelText("Password"), "secret{Enter}");

    expect(await screen.findByRole("heading", { name: "Welcome, Test customer" })).toBeVisible();
    expect(calls[0]?.body).toEqual({
      email: "customer@example.com",
      password: "secret",
      use_cookie: true,
    });
    expect(localStorage).toHaveLength(0);
    expect(sessionStorage).toHaveLength(0);
  });
});

describe("content per role", () => {
  it("gives admins the administration sections", async () => {
    await renderDashboard("admin");

    const tabs = await screen.findAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Statistics", "Users", "Attendance"]);
  });

  it("gives staff their account, session and attendance only", async () => {
    const { calls } = await renderDashboard("staff");

    expect(await screen.findByRole("heading", { name: "Today's attendance" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Current session" })).toBeVisible();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    await waitFor(() => expect(calls.map((call) => call.route)).toContain("GET /auth/session"));
    expect(calls.some((call) => /users|analytics/.test(call.route))).toBe(false);
  });

  it("gives customers a welcome and their account only", async () => {
    const { calls } = await renderDashboard("customer");

    expect(await screen.findByRole("heading", { name: "Your account" })).toBeVisible();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(screen.queryByText(/attendance/i)).not.toBeInTheDocument();
    expect(calls.map((call) => call.route)).toEqual(["POST /auth/login", "GET /auth/me"]);
  });
});

describe("ending the session", () => {
  it("returns to the sign-in form after logging out", async () => {
    const { calls, pointer } = await renderDashboard("customer");
    await pointer.click(screen.getByRole("button", { name: "Log out" }));

    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
    expect(calls.at(-1)?.route).toBe("POST /auth/logout");
  });

  it("explains when the server ended the session", async () => {
    const refuse = () => apiError(401, "invalid_token");
    await renderDashboard("customer", { "GET /auth/me": refuse, "POST /auth/refresh": refuse });

    expect(await screen.findByText(/Your session has ended/)).toBeVisible();
  });
});
