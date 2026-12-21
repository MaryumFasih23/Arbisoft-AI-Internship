import { type APIRequestContext, expect, type Page } from "@playwright/test";
import type { Role, TokenResponse } from "../src/types/api";
import { ADMIN, API_PORT } from "./environment";

export const API = `http://localhost:${API_PORT}/api/v1`;
export const PASSWORD = "E2e-User-Password-1";

export interface Account {
  email: string;
  name: string;
}

let created = 0;

export async function submitCredentials(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

export async function signIn(page: Page, email: string, password = PASSWORD): Promise<void> {
  await page.goto("/");
  await submitCredentials(page, email, password);
  await expect(page.getByRole("button", { name: "Log out" })).toBeVisible();
}

export const signInAsAdmin = (page: Page) => signIn(page, ADMIN.email, ADMIN.password);

/** An access token of its own session, for calls that bypass the user interface. */
export async function accessToken(
  request: APIRequestContext,
  credentials: { email: string; password: string },
): Promise<string> {
  const response = await request.post(`${API}/auth/login`, { data: credentials });
  expect(response.status()).toBe(200);
  return ((await response.json()) as TokenResponse).access_token;
}

/** Create an account through the API when creating it is not what the scenario is about. */
export async function createAccount(request: APIRequestContext, role: Role): Promise<Account> {
  created += 1;
  const id = `${Date.now()}${created}`;
  const account = { email: `${role}-${id}@example.com`, name: `Test ${role} ${id}` };
  const response = await request.post(`${API}/users`, {
    headers: { Authorization: `Bearer ${await accessToken(request, ADMIN)}` },
    data: { email: account.email, full_name: account.name, password: PASSWORD, role },
  });
  expect(response.status()).toBe(201);
  return account;
}
