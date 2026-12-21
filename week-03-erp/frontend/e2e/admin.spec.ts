import { expect, test } from "@playwright/test";
import { createAccount, PASSWORD, signIn, signInAsAdmin, submitCredentials } from "./actions";
import { ADMIN } from "./environment";

test("an admin creates users who can then sign in", async ({ page, browser }) => {
  await signInAsAdmin(page);
  await page.getByRole("tab", { name: "Users" }).click();

  for (const role of ["Staff", "Customer"]) {
    const name = `New ${role} Member`;
    const email = `new.${role.toLowerCase()}@example.com`;
    await page.getByRole("button", { name: "Create user" }).click();
    const dialog = page.getByRole("dialog", { name: "Create user" });
    await dialog.getByLabel("Full name").fill(name);
    await dialog.getByLabel("Email").fill(email);
    await dialog.getByLabel("Password").fill(PASSWORD);
    await dialog.getByLabel("Role").selectOption(role);
    await dialog.getByRole("button", { name: "Create user" }).click();
    await expect(page.getByText(`Created ${email}.`)).toBeVisible();
    await expect(page.getByRole("row", { name })).toContainText(role);

    const context = await browser.newContext();
    const userPage = await context.newPage();
    await signIn(userPage, email);
    await expect(userPage.getByRole("heading", { level: 1 })).toContainText(name);
    await expect(userPage.getByRole("tab")).toHaveCount(0);
    await context.close();
  }
});

test("a role change ends the user's session and is kept in the history", async ({
  page,
  browser,
  request,
}) => {
  const account = await createAccount(request, "staff");
  const context = await browser.newContext();
  const userPage = await context.newPage();
  await signIn(userPage, account.email);

  await signInAsAdmin(page);
  await page.getByRole("tab", { name: "Users" }).click();
  await page.getByLabel("Search users").fill(account.email);
  await page.getByRole("button", { name: `Manage ${account.name}` }).click();
  await page.getByLabel("Assigned role").selectOption("Customer");
  await page.getByRole("button", { name: "Change role" }).click();
  await expect(page.getByText("will be logged out everywhere")).toBeVisible();
  await page.getByRole("button", { name: "Confirm change" }).click();
  await expect(page.getByText("Role changed to Customer.")).toBeVisible();

  const history = page.getByRole("region", { name: "Role history" }).getByRole("row");
  await expect(history).toHaveCount(3);
  await expect(history.nth(1)).toContainText(`Current${ADMIN.email}`);
  await expect(history.nth(1)).toContainText("Customer");
  await expect(history.nth(2)).toContainText("Staff");
  await expect(history.nth(2)).not.toContainText("Current");

  await userPage.reload();
  await expect(userPage.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await submitCredentials(userPage, account.email, PASSWORD);
  await expect(userPage.getByRole("heading", { name: /^Welcome/ })).toBeVisible();
  await context.close();
});

test("a deactivated user cannot sign in until reactivated", async ({ page, browser, request }) => {
  const account = await createAccount(request, "customer");
  await signInAsAdmin(page);
  await page.getByRole("tab", { name: "Users" }).click();
  await page.getByLabel("Search users").fill(account.email);
  await page.getByRole("button", { name: `Manage ${account.name}` }).click();
  await page.getByRole("button", { name: "Deactivate account" }).click();
  await page.getByRole("button", { name: "Deactivate", exact: true }).click();
  await expect(page.getByText("Inactive: this user cannot sign in.")).toBeVisible();

  const context = await browser.newContext();
  const userPage = await context.newPage();
  await userPage.goto("/");
  await submitCredentials(userPage, account.email, PASSWORD);
  await expect(userPage.getByRole("alert")).toHaveText("Incorrect email or password");

  await page.getByRole("button", { name: "Activate account" }).click();
  await expect(page.getByText("Active: this user can sign in.")).toBeVisible();
  await submitCredentials(userPage, account.email, PASSWORD);
  await expect(userPage.getByRole("button", { name: "Log out" })).toBeVisible();
  await context.close();
});

test("the primary admin cannot be demoted or deactivated", async ({ page }) => {
  await signInAsAdmin(page);
  await page.getByRole("tab", { name: "Users" }).click();
  await page.getByLabel("Search users").fill(ADMIN.email);
  await expect(page.getByRole("button", { name: /^Manage/ })).toHaveCount(1);
  await page.getByRole("button", { name: /^Manage/ }).click();

  await expect(page.getByText("This is the primary admin.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Deactivate account" })).toHaveCount(0);
});
