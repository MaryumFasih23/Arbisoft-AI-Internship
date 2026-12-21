import { expect, test } from "@playwright/test";
import { accessToken, API, createAccount, PASSWORD, signIn, signInAsAdmin } from "./actions";
import { ageSessions, attendanceCount } from "./database";

test("attendance is recorded once after 30 continuous minutes", async ({
  page,
  browser,
  request,
}) => {
  const account = await createAccount(request, "staff");
  await signIn(page, account.email);
  await expect(page.getByText("0 of 30 minutes")).toBeVisible();

  await ageSessions(account.email, 29);
  await page.reload();
  await expect(page.getByText("29 of 30 minutes")).toBeVisible();
  expect(await attendanceCount(account.email)).toBe(0);

  await ageSessions(account.email, 1);
  await page.reload();
  await expect(page.getByText(/^Recorded for/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/^Recorded for/)).toBeVisible();
  expect(await attendanceCount(account.email)).toBe(1);

  const context = await browser.newContext();
  const adminPage = await context.newPage();
  await signInAsAdmin(adminPage);
  await adminPage.getByRole("tab", { name: "Attendance" }).click();
  await adminPage.getByLabel("Search employees").fill(account.name);
  await expect(adminPage.getByRole("row", { name: account.name })).toHaveCount(1);
  await adminPage.getByLabel("To").fill("2020-01-01");
  await expect(adminPage.getByText("No attendance matches these filters.")).toBeVisible();
  await context.close();
});

test("an interrupted session starts again from zero", async ({ page, request }) => {
  const account = await createAccount(request, "staff");
  await signIn(page, account.email);
  await ageSessions(account.email, 29);
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();

  await signIn(page, account.email);
  await expect(page.getByText("0 of 30 minutes")).toBeVisible();
  await ageSessions(account.email, 29);
  await page.reload();

  // 58 minutes in total, but never 30 without interruption.
  await expect(page.getByText("29 of 30 minutes")).toBeVisible();
  expect(await attendanceCount(account.email)).toBe(0);
});

for (const role of ["staff", "customer"] as const) {
  test(`the API refuses administration to ${role} users`, async ({ request }) => {
    const { email } = await createAccount(request, role);
    const token = await accessToken(request, { email, password: PASSWORD });
    const options = { headers: { Authorization: `Bearer ${token}` } };

    for (const path of ["/users", "/attendance", "/analytics/customers", "/analytics/attendance"]) {
      expect((await request.get(`${API}${path}`, options)).status(), path).toBe(403);
    }
    const promotion = await request.put(`${API}/users/${crypto.randomUUID()}/role`, {
      ...options,
      data: { role: "admin" },
    });
    expect(promotion.status()).toBe(403);
    const ownAttendance = await request.get(`${API}/attendance/me`, options);
    expect(ownAttendance.status()).toBe(role === "staff" ? 200 : 403);
  });
}
