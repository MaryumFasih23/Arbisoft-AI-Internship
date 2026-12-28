import { expect, test, type Page } from '@playwright/test';
import { linkFromEmail, newAccount, openAs } from './helpers';

const row = (page: Page, list: string, text: string) =>
  page.getByRole('list', { name: list }).getByRole('listitem').filter({ hasText: text });

async function startExpense(page: Page, description: string, amount: string) {
  await page.getByRole('link', { name: 'Add expense' }).click();
  await page.getByLabel('Description').fill(description);
  await page.getByLabel('Amount (PKR)').fill(amount);
  await page.getByLabel('Category').selectOption('Food');
}

async function submitExpense(page: Page) {
  await page.getByRole('button', { name: 'Add expense' }).click();
  await expect(page.getByRole('heading', { name: 'Expenses', exact: true })).toBeVisible();
}

test('two members share expenses with every way of splitting', async ({ browser }) => {
  const sara = newAccount('Sara');
  const owner = await openAs(browser, newAccount('Amna'));
  const member = await openAs(browser, sara);

  await owner.getByRole('link', { name: 'New group' }).click();
  await owner.getByLabel('Group name').fill('Road trip');
  await owner.getByRole('button', { name: 'Create group' }).click();
  await expect(owner.getByRole('heading', { name: 'Road trip' })).toBeVisible();
  const groupUrl = owner.url();
  await owner.goto(`${groupUrl}/settings`);
  await owner.getByLabel('Email address').fill(sara.email);
  await owner.getByRole('button', { name: 'Send invitation' }).click();
  await member.goto(await linkFromEmail(sara.email, 'Invitation'));
  await member.getByRole('button', { name: 'Join group' }).click();
  await expect(member.getByRole('heading', { name: 'Road trip' })).toBeVisible();

  await owner.goto(groupUrl);
  await startExpense(owner, 'Dinner', '100.01');
  await expect(owner.getByRole('listitem').filter({ hasText: 'Sara' })).toContainText(/50\.0[01]/);
  await submitExpense(owner);

  await startExpense(owner, 'Fuel', '60');
  await owner.getByLabel('Exact amounts').check();
  await owner.getByLabel('Amna (you), amount').fill('20');
  await owner.getByRole('button', { name: 'Add expense' }).click();
  await expect(owner.getByRole('alert')).toContainText('40.00 left to assign');
  await owner.getByLabel('Sara, amount').fill('40');
  await submitExpense(owner);

  await member.reload();
  await startExpense(member, 'Tickets', '80');
  await member.getByLabel('Percentages').check();
  await member.getByLabel('Amna, percentage').fill('75');
  await member.getByLabel('Sara (you), percentage').fill('25');
  await expect(member.getByRole('listitem').filter({ hasText: 'Sara' })).toContainText('20.00');
  await submitExpense(member);
  await expect(row(member, 'expenses', 'Tickets')).toContainText('80.00');

  // Amna paid 160.01 and owes 130.01 or 130.00 of it, depending on who got the last cent.
  await member.getByRole('link', { name: 'Balances' }).click();
  await expect(row(member, 'balances', 'Sara')).toContainText(/Owes PKR.(30\.01|30\.00)/);
  await expect(row(member, 'suggested repayments', 'Sara pays Amna')).toBeVisible();
  await member.getByRole('link', { name: 'Expenses', exact: true }).click();

  // Members cannot change the expenses of others, but the owner can.
  await row(member, 'expenses', 'Fuel').getByRole('link').click();
  await expect(member.getByRole('heading', { name: 'Fuel' })).toBeVisible();
  await expect(member.getByRole('link', { name: 'Edit' })).toBeHidden();

  await owner.goto(groupUrl);
  await row(owner, 'expenses', 'Tickets').getByRole('link').click();
  await owner.getByRole('link', { name: 'Edit' }).click();
  await owner.getByLabel('Amount (PKR)').fill('90');
  await owner.getByRole('button', { name: 'Save changes' }).click();
  await expect(owner.getByRole('list', { name: 'shares' })).toContainText('67.50');

  await owner.getByRole('button', { name: 'Void this expense' }).click();
  await owner.getByRole('dialog').getByRole('button', { name: 'Void' }).click();
  await expect(owner.getByText('Voided on')).toBeVisible();
});
