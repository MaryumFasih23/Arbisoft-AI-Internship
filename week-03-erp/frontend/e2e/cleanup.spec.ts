import { execSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { createAccount, PASSWORD, signIn, signInAsAdmin, submitCredentials } from "./actions";
import { ageActivity, ageSessions } from "./database";
import { serverEnvironment } from "./environment";

function runCleanup(): void {
  execSync(`${serverEnvironment.PYTHON} -m app.jobs.cleanup run`, {
    cwd: "..",
    env: { ...process.env, ...serverEnvironment },
  });
}

test("the cleanup removes inactive users and keeps their history", async ({
  page,
  browser,
  request,
}) => {
  const inactive = await createAccount(request, "staff");
  const active = await createAccount(request, "staff");
  await signIn(page, inactive.email);
  await ageSessions(inactive.email, 30);
  await page.reload();
  await expect(page.getByText(/^Recorded for/)).toBeVisible();
  await ageActivity(inactive.email, 7);
  await ageActivity(active.email, 6);

  runCleanup();
  runCleanup();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await submitCredentials(page, inactive.email, PASSWORD);
  await expect(page.getByRole("alert")).toHaveText("Incorrect email or password");

  const context = await browser.newContext();
  const adminPage = await context.newPage();
  await signInAsAdmin(adminPage);
  await adminPage.getByRole("tab", { name: "Users" }).click();
  await adminPage.getByLabel("Search users").fill(active.email);
  await expect(adminPage.getByRole("row", { name: active.name })).toBeVisible();
  await adminPage.getByLabel("Search users").fill(inactive.email);
  await expect(adminPage.getByText("No users match these filters.")).toBeVisible();
  await adminPage.getByRole("tab", { name: "Attendance" }).click();
  await adminPage.getByLabel("Search employees").fill(inactive.email);
  await expect(adminPage.getByRole("row", { name: inactive.name })).toHaveCount(1);
  await context.close();
});
