import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { linkFromEmail, newAccount, openAs, openLink } from './helpers';

const row = (page: Page, list: string, text: string) =>
  page.getByRole('list', { name: list }).getByRole('listitem').filter({ hasText: text });

async function startExpense(page: Page, description: string, amount: string) {
  await openLink(page.getByRole('link', { name: 'Add expense' }), 'Add expense');
  await page.getByLabel('Description').fill(description);
  await page.getByLabel('Amount (PKR)').fill(amount);
  await page.getByLabel('Category').selectOption('Food');
}

async function submitExpense(page: Page) {
  await page.getByRole('button', { name: 'Add expense' }).click();
  await expect(page.getByRole('heading', { name: 'Expenses', exact: true })).toBeVisible();
}

test('two members share expenses, repay them in two steps and see the history', async ({
  browser,
}) => {
  const sara = newAccount('Sara');
  const owner = await openAs(browser, newAccount('Amna'));
  const member = await openAs(browser, sara);

  await openLink(owner.getByRole('link', { name: 'New group' }), 'New group');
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
  await openLink(member.getByRole('link', { name: 'Balances' }), 'Suggested repayments');
  await expect(row(member, 'balances', 'Sara')).toContainText(/Owes PKR.(30\.01|30\.00)/);
  await expect(row(member, 'suggested repayments', 'Sara pays Amna')).toBeVisible();
  await openLink(member.getByRole('link', { name: 'Expenses', exact: true }), 'Expenses');

  // Members cannot change the expenses of others, but the owner can.
  await openLink(row(member, 'expenses', 'Fuel').getByRole('link'), 'Fuel');
  await expect(member.getByRole('link', { name: 'Edit' })).toBeHidden();

  await owner.goto(groupUrl);
  await openLink(row(owner, 'expenses', 'Tickets').getByRole('link'), 'Tickets');
  await openLink(owner.getByRole('link', { name: 'Edit' }), 'Edit expense');
  await owner.getByLabel('Amount (PKR)').fill('90');
  await owner.getByRole('button', { name: 'Save changes' }).click();
  await expect(owner.getByRole('list', { name: 'shares' })).toContainText('67.50');

  await owner.getByRole('button', { name: 'Void this expense' }).click();
  await owner.getByRole('dialog').getByRole('button', { name: 'Void' }).click();
  await expect(owner.getByText('Voided on')).toBeVisible();

  // Without the voided expense, Sara owes half of the dinner and 40.00 for the fuel.
  await member.goto(`${groupUrl}/balances`);
  await expect(member.getByText(/You owe PKR.90\.0[01]/)).toBeVisible();
  await openLink(
    member.getByRole('link', { name: 'Record: Sara pays Amna' }),
    'Record a repayment',
  );
  await member.getByLabel('Amount (PKR)').fill('90.02');
  await member.getByRole('button', { name: 'Record repayment' }).click();
  await expect(member.getByText(/Enter at most PKR.90\.0[01]/)).toBeVisible();
  await member.getByLabel('Amount (PKR)').fill('40');
  await member.getByRole('button', { name: 'Record repayment' }).click();
  await expect(member.getByText(/You owe PKR.50\.0[01]/)).toBeVisible();

  await openLink(
    member.getByRole('link', { name: 'Record: Sara pays Amna' }),
    'Record a repayment',
  );
  await expect(member.getByLabel('Amount (PKR)')).toHaveValue(/50\.0[01]/);
  await member.getByRole('button', { name: 'Record repayment' }).click();
  await expect(member.getByText('You are settled up')).toBeVisible();
  await expect(member.getByText('Everyone is settled up.')).toBeVisible();
  await expect(member.getByRole('list', { name: 'repayments' }).getByRole('listitem')).toHaveCount(
    2,
  );

  await owner.goto('/');
  await expect(owner.getByRole('list', { name: 'your balances' })).toContainText('settled up');
  await owner.goto(`${groupUrl}/activity`);
  await expect(row(owner, 'activity', 'recorded a repayment of')).toHaveCount(2);
  await expect(row(owner, 'activity', 'voided “Tickets”')).toBeVisible();
  await expect(row(owner, 'activity', 'changed “Tickets”')).toContainText(/80\.00.*90\.00/);
  await owner.goto(groupUrl);
  await expect(row(owner, 'expenses', 'Tickets')).toContainText('Voided');

  // The voided expense and the repayments are not part of the spending.
  await openLink(owner.getByRole('link', { name: 'Reports' }), 'Spending report');
  await expect(row(owner, 'spending by category', 'Food')).toContainText(/160\.01.*100%/);
  await expect(row(owner, 'spending by member', 'Amna')).toContainText('Settled up');
  const downloading = owner.waitForEvent('download');
  await owner.getByRole('button', { name: 'Export CSV' }).click();
  const file = await downloading;
  expect(file.suggestedFilename()).toMatch(/^Road trip expenses .*\.csv$/);
  const lines = (await readFile(await file.path(), 'utf8')).trim().split('\r\n');
  expect(lines).toHaveLength(3);
  expect(lines.join()).toContain('"Dinner","Food","Amna","100.01","PKR","Equal"');
  expect(lines.join()).not.toContain('Tickets');
});
