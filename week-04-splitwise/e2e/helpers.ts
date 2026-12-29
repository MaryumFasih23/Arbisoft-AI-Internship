import { expect, type APIResponse, type Browser, type Locator, type Page } from '@playwright/test';
import { APP_URL, MAIL_URL } from './urls';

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

// A logged-in browser session, which can also call the API directly.
export interface Session {
  page: Page;
  account: Account;
  api: (method: string, path: string, data?: object) => Promise<APIResponse>;
}

const tokenIn = (link: string) => new URL(link).hash.replace('#token=', '');

// Prepares an account through the API, for tests about what happens after logging in.
export async function signIn(browser: Browser, name: string): Promise<Session> {
  const account = newAccount(name);
  const page = await (await browser.newContext()).newPage();
  const auth = async (path: string, data: object) => {
    const response = await page.request.post(`/api/auth/${path}`, {
      data,
      headers: { Origin: APP_URL },
    });
    expect(response.ok()).toBe(true);
    return response;
  };
  await auth('register', { ...account, displayName: name, password: PASSWORD });
  await auth('verify', { token: tokenIn(await linkFromEmail(account.email, 'Confirm')) });
  const login = await auth('login', { email: account.email, password: PASSWORD });
  const { accessToken } = (await login.json()) as { accessToken: string };

  return {
    page,
    account,
    api: (method, path, data) =>
      page.request.fetch(`/api${path}`, {
        method,
        data,
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Idempotency-Key': crypto.randomUUID(),
        },
      }),
  };
}

interface Member {
  id: string;
  displayName: string;
}

// Creates a group whose first person is the owner, and opens it for everyone.
export async function shareGroup(name: string, [owner, ...others]: [Session, ...Session[]]) {
  const created = await owner.api('POST', '/groups', { name, currency: 'PKR' });
  const path = `/groups/${((await created.json()) as { id: string }).id}`;
  for (const { account, api } of others) {
    await owner.api('POST', `${path}/invites`, { email: account.email });
    const token = tokenIn(await linkFromEmail(account.email, 'Invitation'));
    expect((await api('POST', `/invites/${token}/accept`)).ok()).toBe(true);
  }
  await Promise.all([owner, ...others].map(({ page }) => page.goto(path)));

  const { items } = (await (await owner.api('GET', `${path}/members`)).json()) as {
    items: Member[];
  };
  const idOf = (displayName: string) => items.find((item) => item.displayName === displayName)!.id;
  return { path, idOf };
}

export type SharedGroup = Awaited<ReturnType<typeof shareGroup>>;

// Adds an expense that is split equally between the named people. The first one paid it.
export async function addExpense(
  { api }: Session,
  { path, idOf }: SharedGroup,
  description: string,
  amountMinor: string,
  names: string[],
  changes: object = {},
) {
  const response = await api('POST', `${path}/expenses`, {
    description,
    amountMinor,
    category: 'Food',
    expenseDate: '2026-01-15',
    payerId: idOf(names[0]!),
    splitType: 'EQUAL',
    participants: names.map((name) => ({ memberId: idOf(name) })),
    ...changes,
  });
  expect(response.status()).toBe(201);
  return (await response.json()) as { id: string };
}

export const row = (page: Page, list: string, text: string) =>
  page.getByRole('list', { name: list }).getByRole('listitem').filter({ hasText: text });

// Follows a link and waits for its page. React Router keeps the old page on the screen for a
// moment, so typing right after a click could reach a field of the old page.
export async function openLink(link: Locator, heading: string) {
  await link.click();
  await expect(link.page().getByRole('heading', { name: heading, exact: true })).toBeVisible();
}
