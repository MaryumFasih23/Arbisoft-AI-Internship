import { expect, type Page, test } from "@playwright/test";
import { createAccount, signIn, signInAsAdmin } from "./actions";

async function readStatistics(page: Page) {
  await page.reload();
  const value = async (label: string) =>
    Number(await page.locator(".stat", { hasText: label }).locator("dd").textContent());
  return {
    logins: await value("Customer logins"),
    unique: await value("Unique customers"),
    new: await value("New customers"),
  };
}

test("customer logins are counted as total, unique and new", async ({ page, browser, request }) => {
  const account = await createAccount(request, "customer");
  const context = await browser.newContext();
  const adminPage = await context.newPage();
  await signInAsAdmin(adminPage);
  const before = await readStatistics(adminPage);

  await signIn(page, account.email);
  await expect(page.getByRole("heading", { name: `Welcome, ${account.name}` })).toBeVisible();
  const afterFirstLogin = await readStatistics(adminPage);
  expect(afterFirstLogin).toEqual({
    logins: before.logins + 1,
    unique: before.unique + 1,
    new: before.new + 1,
  });

  // Reloading refreshes the session, which is not a login.
  const refreshed = page.waitForResponse("**/auth/refresh");
  await page.reload();
  expect((await refreshed).status()).toBe(200);
  expect(await readStatistics(adminPage)).toEqual(afterFirstLogin);

  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await signIn(page, account.email);
  expect(await readStatistics(adminPage)).toEqual({
    ...afterFirstLogin,
    logins: afterFirstLogin.logins + 1,
  });
  await context.close();
});
