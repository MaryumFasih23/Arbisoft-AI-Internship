import { expect, test } from "@playwright/test";
import { API, createAccount, PASSWORD, signIn, submitCredentials } from "./actions";
import { expireSessions } from "./database";

const SIGN_IN = { name: "Sign in" };
const REFRESH_URL = `${API}/auth/refresh`;

test("wrong credentials are explained and invalid input is not sent", async ({ page }) => {
  await page.goto("/");
  await submitCredentials(page, "not-an-email", "");
  await expect(page.getByText("Enter a valid email address")).toBeVisible();
  await expect(page.getByText("Enter your password.")).toBeVisible();

  await submitCredentials(page, "nobody@example.com", PASSWORD);
  await expect(page.getByRole("alert")).toHaveText("Incorrect email or password");
});

test("tokens are out of reach of scripts", async ({ page, context, request }) => {
  const { email } = await createAccount(request, "customer");
  await signIn(page, email);

  const cookies = await context.cookies(REFRESH_URL);
  expect(cookies.find(({ name }) => name === "erp_refresh")).toMatchObject({
    httpOnly: true,
    secure: true,
    sameSite: "Strict",
    path: "/api/v1/auth",
  });
  const readable = await page.evaluate(() => [
    document.cookie,
    JSON.stringify(localStorage),
    JSON.stringify(sessionStorage),
  ]);
  expect(readable).toEqual(["", "{}", "{}"]);
});

test("logging out revokes the session on the server", async ({ page, context, request }) => {
  const { email } = await createAccount(request, "customer");
  await signIn(page, email);
  const [stolen] = await context.cookies(REFRESH_URL);

  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByRole("heading", SIGN_IN)).toBeVisible();

  expect(await context.cookies(REFRESH_URL)).toEqual([]);
  const replay = await request.post(REFRESH_URL, {
    data: { refresh_token: stolen?.value },
  });
  expect(replay.status()).toBe(401);
});

test("an unattended page never refreshes and signs out after 10 minutes", async ({
  page,
  request,
}) => {
  const { email } = await createAccount(request, "staff");
  await page.clock.install();
  await signIn(page, email);
  await expect(page.getByText("0 of 30 minutes")).toBeVisible();
  const refreshes: string[] = [];
  page.on("request", (sent) => {
    if (sent.url().endsWith("/auth/refresh")) refreshes.push(sent.url());
  });

  await page.clock.runFor("09:30");
  await expect(page.getByText("You have been inactive.")).toBeVisible();
  await page.clock.runFor("00:40");

  await expect(page.getByText("Your session has ended.")).toBeVisible();
  expect(refreshes).toEqual([]);
});

test("activity keeps the session alive", async ({ page, request }) => {
  const { email } = await createAccount(request, "customer");
  await page.clock.install();
  await signIn(page, email);

  await page.clock.runFor("09:30");
  const refreshed = page.waitForResponse("**/auth/refresh");
  await page.getByRole("button", { name: "Stay signed in" }).click();
  expect((await refreshed).status()).toBe(200);
  await expect(page.getByText("You have been inactive.")).toHaveCount(0);
  await page.clock.runFor("05:00");

  await expect(page.getByRole("button", { name: "Log out" })).toBeVisible();
});

test("a session that expired on the server cannot be resumed", async ({ page, request }) => {
  const { email } = await createAccount(request, "customer");
  await signIn(page, email);
  await expireSessions(email);

  await page.reload();

  await expect(page.getByRole("heading", SIGN_IN)).toBeVisible();
});

test("reloading repeatedly does not lose the session", async ({ page, request }) => {
  const { email } = await createAccount(request, "customer");
  await signIn(page, email);

  // Each reload interrupts the page while it is refreshing the session.
  for (let count = 0; count < 5; count += 1) {
    const refreshing = page.waitForRequest("**/auth/refresh");
    await page.reload({ waitUntil: "commit" });
    await refreshing;
  }

  await expect(page.getByRole("heading", { name: /^Welcome/ })).toBeVisible();
});

test("tabs refresh together and sign out together", async ({ context, request }) => {
  const { email } = await createAccount(request, "customer");
  const first = await context.newPage();
  await signIn(first, email);
  const others = await Promise.all([1, 2, 3].map(() => context.newPage()));
  await Promise.all(others.map((tab) => tab.goto("/")));
  const tabs = [first, ...others];

  // Every tab rotates the shared cookie at the same moment.
  await Promise.all(tabs.map((tab) => tab.reload()));
  for (const tab of tabs) {
    await expect(tab.getByRole("heading", { name: /^Welcome/ })).toBeVisible();
  }

  await first.getByRole("button", { name: "Log out" }).click();
  for (const tab of tabs) {
    await expect(tab.getByRole("heading", SIGN_IN)).toBeVisible();
  }
});

test("a failed logout is reported and can be repeated", async ({ page, request }) => {
  const { email } = await createAccount(request, "customer");
  await signIn(page, email);
  await page.route("**/auth/logout", (route) => route.abort());
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByRole("alert")).toContainText("could not be reached");

  await page.unroute("**/auth/logout");
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByRole("heading", SIGN_IN)).toBeVisible();
});
