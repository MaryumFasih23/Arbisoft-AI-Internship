import { expect, test } from '@playwright/test';
import { linkFromEmail, logIn, newAccount, openLink, register } from './helpers';

test('registers, confirms the email, stays logged in and recovers the password', async ({
  page,
}) => {
  const account = newAccount('Amna');
  await register(page, account);

  await page.goto('/profile');
  await logIn(page, account.email);
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Name')).toHaveValue('Amna');

  await page.getByRole('button', { name: 'Log out' }).click();
  await openLink(page.getByRole('link', { name: 'Forgot your password?' }), 'Reset your password');
  await page.getByLabel('Email').fill(account.email);
  await page.getByRole('button', { name: 'Send link' }).click();
  await expect(page.getByText('a reset link is on its way')).toBeVisible();

  await page.goto(await linkFromEmail(account.email, 'Reset'));
  await page.getByLabel('New password', { exact: true }).fill('a completely new password');
  await page.getByLabel('Repeat the new password').fill('a completely new password');
  await page.getByRole('button', { name: 'Change password' }).click();
  await openLink(page.getByRole('link', { name: 'Log in' }), 'Log in');

  await logIn(page, account.email);
  await expect(page.getByRole('alert')).toHaveText('The email or password is incorrect.');
  await logIn(page, account.email, 'a completely new password');
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
});
