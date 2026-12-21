import { QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createQueryClient } from "../api/queryClient";
import { App } from "../App";
import { session } from "../auth/session";
import type { Role } from "../types/api";
import { emptyDashboard, mockApi } from "./mockApi";

export function renderApp() {
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { ...queryClient.getDefaultOptions().queries, retry: false } });
  render(
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

/** Render the application signed in as `role`, with an API that has no data by default. */
export async function renderDashboard(role: Role, handlers: Parameters<typeof mockApi>[0] = {}) {
  const calls = mockApi({ ...emptyDashboard(role), ...handlers });
  await session.signIn(`${role}@example.com`, "secret");
  return { calls, pointer: renderApp() };
}

/** End the shared session so that the next test starts signed out. */
export async function endSession(): Promise<void> {
  mockApi(emptyDashboard("admin"));
  await session.signOut();
}
