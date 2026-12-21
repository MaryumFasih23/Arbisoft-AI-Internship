import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { createAccount, PASSWORD, signIn, signInAsAdmin } from "./actions";

async function expectAccessible(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"])
    .analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.html)])).toEqual([]);
}

async function expectNoSidewaysScrolling(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
}

async function check(page: Page): Promise<void> {
  await expectAccessible(page);
  await expectNoSidewaysScrolling(page);
}

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 360, height: 740 },
]) {
  test(`every view is accessible and fits ${viewport.width} pixels`, async ({ page, request }) => {
    const signInHeading = page.getByRole("heading", { name: "Sign in" });
    await page.setViewportSize(viewport);
    await page.goto("/");
    await page.getByRole("button", { name: "Sign in" }).click();
    await check(page);

    await signInAsAdmin(page);
    await expect(page.locator("figcaption").first()).toBeVisible();
    await check(page);
    await page.getByRole("tab", { name: "Attendance" }).click();
    await expect(page.getByLabel("Search employees")).toBeVisible();
    await check(page);
    await page.getByRole("tab", { name: "Users" }).click();
    await page.getByRole("button", { name: /^Manage/ }).first().click();
    await expect(page.getByRole("region", { name: "Role history" })).toBeVisible();
    await check(page);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Log out" }).click();
    await expect(signInHeading).toBeVisible();

    for (const role of ["staff", "customer"] as const) {
      const account = await createAccount(request, role);
      await signIn(page, account.email);
      await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();
      await check(page);
      await page.getByRole("button", { name: "Log out" }).click();
      await expect(signInHeading).toBeVisible();
    }
  });
}

test("the application can be used with the keyboard alone", async ({ page, request }) => {
  const account = await createAccount(request, "admin");
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await page.keyboard.press("Tab");
  await page.keyboard.type(account.email);
  await page.keyboard.press("Tab");
  await page.keyboard.type(PASSWORD);
  await page.keyboard.press("Enter");

  await page.getByRole("tab", { name: "Statistics" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Users" })).toBeFocused();
  const create = page.getByRole("button", { name: "Create user" });
  await create.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");

  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(create).toBeFocused();
});
