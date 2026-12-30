import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { addExpense, openLink, row, shareGroup, signIn } from './helpers';

async function fillExpense(page: Page, description: string, amount: string) {
  await openLink(page.getByRole('link', { name: 'Add expense' }), 'Add expense');
  await page.getByLabel('Description').fill(description);
  await page.getByLabel('Amount (PKR)').fill(amount);
  await page.getByLabel('Category').selectOption('Food');
}

async function submitExpense(page: Page) {
  await page.getByRole('button', { name: 'Add expense' }).click();
  await expect(page.getByRole('heading', { name: 'Expenses', exact: true })).toBeVisible();
}

test('splits expenses equally, by exact amounts and by percentages', async ({ browser }) => {
  const [amna, sara] = await Promise.all([signIn(browser, 'Amna'), signIn(browser, 'Sara')]);
  await shareGroup('Road trip', [amna, sara]);
  const { page } = amna;
  const share = (name: string) => page.getByRole('listitem').filter({ hasText: name });

  await fillExpense(page, 'Dinner', '100.01');
  await expect(share('Amna')).toContainText(/50\.0[01]/);
  await submitExpense(page);

  await fillExpense(page, 'Fuel', '60');
  await page.getByLabel('Exact amounts').check();
  await page.getByLabel('Amna (you), amount').fill('20');
  await page.getByRole('button', { name: 'Add expense' }).click();
  await expect(page.getByRole('alert')).toContainText('40.00 left to assign');
  await page.getByLabel('Sara, amount').fill('40');
  await submitExpense(page);
  await expect(row(page, 'expenses', 'Fuel')).toContainText(/60\.00.*20\.00/);

  await fillExpense(page, 'Tickets', '80');
  await page.getByLabel('Percentages').check();
  await page.getByLabel('Amna (you), percentage').fill('75');
  await page.getByLabel('Sara, percentage').fill('25');
  await expect(share('Sara')).toContainText('20.00');
  await submitExpense(page);
  await expect(row(page, 'expenses', 'Tickets')).toContainText(/80\.00.*60\.00/);
});

test('shows personal and group balances and suggests repayments', async ({ browser }) => {
  const [amna, sara, ali] = await Promise.all(
    ['Amna', 'Sara', 'Ali'].map((name) => signIn(browser, name)),
  );
  const group = await shareGroup('Trek', [amna!, sara!, ali!]);
  // Amna: 90 paid, 50 used. Sara: 40 paid, 50 used. Ali: nothing paid, 30 used.
  await addExpense(amna!, group, 'Tents', '9000', ['Amna', 'Sara', 'Ali']);
  await addExpense(sara!, group, 'Food', '4000', ['Sara', 'Amna']);
  const { page } = amna!;

  await page.goto(`${group.path}/balances`);
  await expect(page.getByText(/You are owed PKR.40\.00/)).toBeVisible();
  await expect(row(page, 'balances', 'Sara')).toContainText(/Owes PKR.10\.00/);
  await expect(row(page, 'balances', 'Ali')).toContainText(/Owes PKR.30\.00/);
  await expect(row(page, 'suggested repayments', 'Sara pays Amna')).toContainText('10.00');
  await expect(row(page, 'suggested repayments', 'Ali pays Amna')).toContainText('30.00');

  await page.goto('/');
  await expect(row(page, 'your balances', 'PKR')).toContainText(/You are owed PKR.40\.00/);
  await expect(row(page, 'groups', 'Trek')).toContainText(/You are owed PKR.40\.00/);
});

test('edits and voids an expense, keeps its history and refuses outdated edits', async ({
  browser,
}) => {
  const [amna, sara] = await Promise.all([signIn(browser, 'Amna'), signIn(browser, 'Sara')]);
  const group = await shareGroup('Flat', [amna, sara]);
  const { id } = await addExpense(sara, group, 'Rent', '8000', ['Sara', 'Amna']);
  const expensePath = `${group.path}/expenses/${id}`;

  // Two people open the same expense, and the second one to save is told about it.
  await Promise.all([amna, sara].map(({ page }) => page.goto(`${expensePath}/edit`)));
  await sara.page.getByLabel('Amount (PKR)').fill('90');
  await sara.page.getByRole('button', { name: 'Save changes' }).click();
  await expect(sara.page.getByRole('list', { name: 'shares' })).toContainText('45.00');
  await amna.page.getByLabel('Amount (PKR)').fill('10');
  await amna.page.getByRole('button', { name: 'Save changes' }).click();
  await expect(amna.page.getByRole('alert')).toContainText('Someone else changed this expense');

  await amna.page.goto(expensePath);
  await amna.page.getByRole('button', { name: 'Void this expense' }).click();
  await amna.page.getByRole('dialog').getByRole('button', { name: 'Void' }).click();
  await expect(amna.page.getByText('Voided on')).toBeVisible();
  await expect(amna.page.getByRole('link', { name: 'Edit' })).toBeHidden();

  await amna.page.goto(`${group.path}/activity`);
  await expect(row(amna.page, 'activity', 'changed “Rent”')).toContainText(/80\.00.*90\.00/);
  await expect(row(amna.page, 'activity', 'voided “Rent”')).toBeVisible();
  await expect(amna.page.getByText('You are settled up')).toBeVisible();
});

test('members cannot change the expenses of others', async ({ browser }) => {
  const [amna, sara, eve] = await Promise.all(
    ['Amna', 'Sara', 'Eve'].map((name) => signIn(browser, name)),
  );
  const group = await shareGroup('Office', [amna!, sara!]);
  const { id } = await addExpense(amna!, group, 'Coffee', '500', ['Amna', 'Sara']);

  await sara!.page.goto(`${group.path}/expenses/${id}`);
  await expect(sara!.page.getByRole('heading', { name: 'Coffee' })).toBeVisible();
  await expect(sara!.page.getByRole('link', { name: 'Edit' })).toBeHidden();
  expect((await sara!.api('DELETE', `/expenses/${id}?version=1`)).status()).toBe(403);

  // People outside the group do not even learn that it exists.
  for (const path of [group.path, `${group.path}/reports`, `/expenses/${id}`]) {
    expect((await eve!.api('GET', path)).status()).toBe(404);
  }
});

test('repays a debt in two steps, but never more than is owed', async ({ browser }) => {
  const [amna, sara] = await Promise.all([signIn(browser, 'Amna'), signIn(browser, 'Sara')]);
  const group = await shareGroup('Dinner club', [amna, sara]);
  await addExpense(amna, group, 'Dinner', '18000', ['Amna', 'Sara']);
  const { page } = sara;
  const openRepayment = () =>
    openLink(page.getByRole('link', { name: 'Record: Sara pays Amna' }), 'Record a repayment');

  await page.goto(`${group.path}/balances`);
  await openRepayment();
  await page.getByLabel('Amount (PKR)').fill('90.01');
  await page.getByRole('button', { name: 'Record repayment' }).click();
  await expect(page.getByText(/Enter at most PKR.90\.00/)).toBeVisible();
  await page.getByLabel('Amount (PKR)').fill('40');
  await page.getByRole('button', { name: 'Record repayment' }).click();
  await expect(page.getByText(/You owe PKR.50\.00/)).toBeVisible();

  await openRepayment();
  await expect(page.getByLabel('Amount (PKR)')).toHaveValue('50.00');
  await page.getByRole('button', { name: 'Record repayment' }).click();
  await expect(page.getByText('You are settled up')).toBeVisible();
  await expect(page.getByText('Everyone is settled up.')).toBeVisible();
  await expect(row(page, 'repayments', 'Sara paid Amna')).toHaveCount(2);

  await amna.page.goto(`${group.path}/activity`);
  await expect(row(amna.page, 'activity', 'recorded a repayment of')).toHaveCount(2);
});

test('simultaneous and repeated requests never pay a debt twice', async ({ browser }) => {
  const [amna, sara] = await Promise.all([signIn(browser, 'Amna'), signIn(browser, 'Sara')]);
  const group = await shareGroup('Race', [amna, sara]);
  await addExpense(amna, group, 'Dinner', '2000', ['Amna', 'Sara']);

  const repayment = {
    fromId: group.idOf('Sara'),
    toId: group.idOf('Amna'),
    amountMinor: '1000',
    paidAt: '2026-01-20',
  };
  const responses = await Promise.all(
    [amna, sara, amna, sara].map(({ api }) => api('POST', `${group.path}/settlements`, repayment)),
  );
  expect(responses.map((response) => response.status()).sort()).toEqual([201, 409, 409, 409]);

  // A double click sends the form once.
  await fillExpense(sara.page, 'Snacks', '10');
  await sara.page.getByRole('button', { name: 'Add expense' }).dblclick();
  await expect(row(sara.page, 'expenses', 'Snacks')).toHaveCount(1);
  await sara.page.reload();
  await expect(row(sara.page, 'expenses', 'Snacks')).toHaveCount(1);
});

test('reports spending for a period and exports it', async ({ browser }) => {
  const [amna, sara] = await Promise.all([signIn(browser, 'Amna'), signIn(browser, 'Sara')]);
  const group = await shareGroup('Studio', [amna, sara]);
  await addExpense(amna, group, 'Lunch', '3000', ['Amna', 'Sara']);
  await addExpense(sara, group, '=1+1', '7000', ['Sara', 'Amna'], {
    category: 'Travel',
    expenseDate: '2026-02-10',
  });
  const voided = await addExpense(amna, group, 'Mistake', '9900', ['Amna']);
  await amna.api('DELETE', `/expenses/${voided.id}?version=1`);
  const { page } = amna;

  await openLink(page.getByRole('link', { name: 'Reports' }), 'Spending report');
  await expect(page.getByText(/^PKR.100\.00$/).first()).toBeVisible();
  await expect(row(page, 'spending by category', 'Travel')).toContainText(/70\.00.*70%/);
  await expect(row(page, 'spending by member', 'Sara')).toContainText(/70\.00.*50\.00/);

  await page.goto(`${group.path}/reports?from=2026-02-01&to=2026-02-28`);
  await expect(row(page, 'spending by category', 'Food')).toHaveCount(0);
  await expect(row(page, 'spending by category', 'Travel')).toContainText('100%');

  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const file = await downloading;
  // Safari on Linux replaces the spaces.
  expect(file.suggestedFilename()).toMatch(/^Studio[ _]expenses[ _]\d{4}-\d\d-\d\d\.csv$/);
  const lines = (await readFile(await file.path(), 'utf8')).trim().split('\r\n');
  expect(lines).toHaveLength(2);
  // The apostrophe keeps spreadsheets from running the text as a formula.
  expect(lines[1]).toContain(`"2026-02-10","'=1+1","Travel","Sara","70.00","PKR","Equal"`);
});
