import { expect, type Browser, type Locator, type Page } from '@playwright/test';
import { MAIL_URL } from './urls';

export const PASSWORD = 'correct horse battery';

export interface Account {
  name: string;
  email: string;
}

export const newAccount = (name: string): Account => ({
  name,
  email: `${name.toLowerCase()}-${crypto.randomUUID()}@example.com`,
});

interface Message {
  to: string;
  subject: string;
  text: string;
}

// Waits for an email and returns the link in it.
export async function linkFromEmail(to: string, subject: string) {
  let link: string | undefined;
  await expect
    .poll(async () => {
      const response = await fetch(`${MAIL_URL}/messages`);
      const messages = (await response.json()) as Message[];
      const message = messages.find((item) => item.to === to && item.subject.includes(subject));
      link = /http\S+/.exec(message?.text ?? '')?.[0];
      return link;
    })
    .toBeDefined();
  return link!;
}

export async function register(page: Page, { name, email }: Account) {
  await page.goto('/register');
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();

  await page.goto(await linkFromEmail(email, 'Confirm'));
  await page.getByRole('button', { name: 'Confirm email' }).click();
  await expect(page.getByRole('heading', { name: 'Email confirmed' })).toBeVisible();
}

export async function logIn(page: Page, email: string, password = PASSWORD) {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
}

// Opens a separate browser session with a new, logged-in account.
export async function openAs(browser: Browser, account: Account) {
  const page = await (await browser.newContext()).newPage();
  await register(page, account);
  await page.goto('/login');
  await logIn(page, account.email);
  await expect(page.getByRole('heading', { name: 'Groups', exact: true })).toBeVisible();
  return page;
}

// Follows a link and waits for its page. React Router keeps the old page on the screen for a
// moment, so typing right after a click could reach a field of the old page.
export async function openLink(link: Locator, heading: string) {
  await link.click();
  await expect(link.page().getByRole('heading', { name: heading, exact: true })).toBeVisible();
}
