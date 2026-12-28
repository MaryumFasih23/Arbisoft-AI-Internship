import { expect, test, type Browser } from '@playwright/test';
import { linkFromEmail, logIn, newAccount, register, type Account } from './helpers';

async function openAs(browser: Browser, account: Account) {
  const page = await (await browser.newContext()).newPage();
  await register(page, account);
  await page.goto('/login');
  await logIn(page, account.email);
  await expect(page.getByRole('heading', { name: 'Groups', exact: true })).toBeVisible();
  return page;
}

test('a group owner invites a second user, who joins with limited permissions', async ({
  browser,
}) => {
  const amna = newAccount('Amna');
  const sara = newAccount('Sara');
  const owner = await openAs(browser, amna);

  await owner.getByRole('link', { name: 'New group' }).click();
  await owner.getByLabel('Group name').fill('Apartment 12');
  await expect(owner.getByLabel('Currency')).toHaveValue('PKR');
  await owner.getByRole('button', { name: 'Create group' }).click();
  await expect(owner.getByRole('heading', { name: 'Apartment 12' })).toBeVisible();
  const groupUrl = owner.url();

  await owner.getByRole('link', { name: 'Settings' }).click();
  await owner.getByLabel('Email address').fill(sara.email);
  await owner.getByRole('button', { name: 'Send invitation' }).click();
  await expect(owner.getByText('The invitation is on its way.')).toBeVisible();

  const member = await openAs(browser, sara);
  await member.goto(groupUrl);
  await expect(member.getByRole('heading', { name: 'Group not found' })).toBeVisible();

  await member.goto(await linkFromEmail(sara.email, 'Invitation'));
  await member.getByRole('button', { name: 'Join group' }).click();
  await expect(member.getByRole('heading', { name: 'Apartment 12' })).toBeVisible();
  await expect(member.getByRole('list', { name: 'members' })).toContainText('Sara (you)');
  await expect(member.getByRole('list', { name: 'activity' })).toContainText('joined the group');

  await member.getByRole('link', { name: 'Settings' }).click();
  await expect(member.getByRole('button', { name: 'Leave group' })).toBeVisible();
  await expect(member.getByLabel('Group name')).toBeHidden();

  // The API refuses the change even when the interface is bypassed.
  const { accessToken } = (await (
    await member.request.post('/api/auth/refresh', {
      headers: { Origin: new URL(groupUrl).origin },
    })
  ).json()) as { accessToken: string };
  const response = await member.request.patch(`/api${new URL(groupUrl).pathname}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    data: { name: 'Taken over' },
  });
  expect(response.status()).toBe(403);

  await owner.reload();
  await owner.getByRole('button', { name: 'Make Sara the owner' }).click();
  await owner.getByRole('dialog').getByRole('button', { name: 'Make owner' }).click();
  await owner.getByRole('button', { name: 'Leave group' }).click();
  await owner.getByRole('dialog').getByRole('button', { name: 'Leave group' }).click();
  await expect(owner.getByText('You are not in a group yet.')).toBeVisible();

  await member.reload();
  await member.getByRole('button', { name: 'Archive group' }).click();
  await member.getByRole('dialog').getByRole('button', { name: 'Archive group' }).click();
  await expect(member.getByText('This group is archived')).toBeVisible();
});
