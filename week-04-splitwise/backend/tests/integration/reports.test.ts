import { randomUUID } from 'node:crypto';
import { createApp } from '../../src/app';
import { prisma } from '../../src/lib/prisma';
import type { Client } from '../client';
import { addExpense, expenseOf } from '../finance';
import { createTeam, type Team } from '../team';

interface Report {
  totalMinor: string;
  expenseCount: number;
  categories: { category: string; amountMinor: string; count: number }[];
  members: { displayName: string; paidMinor: string; shareMinor: string; netMinor: string }[];
}

const app = createApp();
let team: Team;
beforeEach(async () => {
  team = await createTeam(app);
});

const sum = (values: string[]) => values.reduce((total, value) => total + BigInt(value), 0n);

async function readReport(query = '', as: Client = team.asMember) {
  const response = await as('get', `${team.path}/reports${query}`);
  expect(response.status).toBe(200);
  const report = response.body as Report;
  // Every way of adding up the expenses must give the same total.
  const total = BigInt(report.totalMinor);
  expect(sum(report.categories.map(({ amountMinor }) => amountMinor))).toBe(total);
  expect(sum(report.members.map(({ paidMinor }) => paidMinor))).toBe(total);
  expect(sum(report.members.map(({ shareMinor }) => shareMinor))).toBe(total);
  return report;
}

const readCsv = async (query = '', as: Client = team.asMember) =>
  as('get', `${team.path}/export.csv${query}`);

async function addExamples() {
  const onlyMember = { participants: [{ memberId: team.membership.id }] };
  await addExpense(team, { amountMinor: '1001', expenseDate: '2026-01-31' });
  await addExpense(team, { amountMinor: '500', expenseDate: '2026-02-01', ...onlyMember });
  await addExpense(team, {
    amountMinor: '3000',
    category: 'Travel',
    expenseDate: '2026-02-28',
    payerId: team.membership.id,
  });
  const voided = await addExpense(team, { amountMinor: '99999', expenseDate: '2026-02-10' });
  await team.asMember('delete', `/expenses/${voided.id}?version=1`);
}

describe('spending report', () => {
  it('is empty without expenses', async () => {
    expect(await readReport()).toMatchObject({
      totalMinor: '0',
      expenseCount: 0,
      categories: [],
      members: [{ paidMinor: '0' }, { paidMinor: '0' }],
    });
  });

  it('adds up active expenses by category and member', async () => {
    await addExamples();
    const report = await readReport();

    expect(report).toMatchObject({
      totalMinor: '4501',
      expenseCount: 3,
      categories: [
        { category: 'Travel', amountMinor: '3000', count: 1 },
        { category: 'Food', amountMinor: '1501', count: 2 },
      ],
      members: [
        { displayName: 'Owner', paidMinor: '1501' },
        { displayName: 'Member', paidMinor: '3000' },
      ],
    });
  });

  it('includes both ends of the date range and keeps the balance of today', async () => {
    await addExamples();
    const all = await readReport();
    const february = await readReport('?from=2026-02-01&to=2026-02-28');

    expect(february).toMatchObject({ totalMinor: '3500', expenseCount: 2 });
    expect(february.members.map(({ netMinor }) => netMinor)).toEqual(
      all.members.map(({ netMinor }) => netMinor),
    );
    expect((await readReport('?to=2026-01-31')).totalMinor).toBe('1001');
    expect((await readReport('?from=2026-03-01')).expenseCount).toBe(0);
  });

  it('is not changed by settlements', async () => {
    await addExpense(team, { participants: [{ memberId: team.membership.id }] });
    await team.asMember(
      'post',
      `${team.path}/settlements`,
      {
        fromId: team.membership.id,
        toId: team.ownerMember.id,
        amountMinor: '1001',
        paidAt: '2026-01-20',
      },
      { 'Idempotency-Key': randomUUID() },
    );

    expect(await readReport()).toMatchObject({
      totalMinor: '1001',
      members: [{ netMinor: '0' }, { netMinor: '0' }],
    });
  });

  it('keeps former members in the periods they took part in', async () => {
    const own = { payerId: team.membership.id, participants: [{ memberId: team.membership.id }] };
    await addExpense(team, own);
    await team.asMember('delete', `${team.path}/members/${team.membership.id}`);

    const { members } = await readReport('', team.asOwner);
    expect(members.map(({ displayName }) => displayName)).toEqual(['Owner', 'Member']);
    const later = await readReport('?from=2026-02-01', team.asOwner);
    expect(later.members.map(({ displayName }) => displayName)).toEqual(['Owner']);
  });

  it('refuses outsiders and invalid dates', async () => {
    for (const path of ['reports', 'export.csv']) {
      expect((await team.asOutsider('get', `${team.path}/${path}`)).status).toBe(404);
      const reversed = await team.asMember(
        'get',
        `${team.path}/${path}?from=2026-02-01&to=2026-01-01`,
      );
      expect(reversed.body).toMatchObject({ error: { code: 'VALIDATION_ERROR' } });
    }
  });
});

describe('CSV export', () => {
  it('contains the active expenses in order of their dates', async () => {
    await addExamples();
    const response = await readCsv('?from=2026-02-01');
    const lines = response.text.trim().split('\r\n');

    expect(response.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(response.headers['content-disposition']).toMatch(
      /^attachment; filename=expenses-[\d-]+\.csv$/,
    );
    expect(response.text.startsWith('\uFEFF')).toBe(true);
    expect(lines[0]).toBe(
      '"Date","Description","Category","Paid by","Amount","Currency","Split","Shares","Note"',
    );
    expect(lines.slice(1)).toEqual([
      '"2026-02-01","Dinner","Food","Owner","5.00","PKR","Equal","Member: 5.00",""',
      '"2026-02-28","Dinner","Travel","Member","30.00","PKR","Equal","Owner: 15.00; Member: 15.00",""',
    ]);
  });

  it('does not let a description or name run as a formula', async () => {
    await prisma.user.update({ where: { id: team.owner.id }, data: { displayName: '@evil' } });
    await addExpense(team, { description: '=HYPERLINK("http://evil.example")', note: '+1' });
    const { text } = await readCsv();

    expect(text).toContain(`"'=HYPERLINK(""http://evil.example"")"`);
    expect(text).toContain(`"'@evil"`);
    expect(text).toContain(`"'+1"`);
  });

  it('exports every expense once when there are several batches', async () => {
    const base = expenseOf(team);
    await prisma.expense.createMany({
      data: Array.from({ length: 1_203 }, (_, index) => ({
        groupId: team.groupId,
        payerId: base.payerId,
        createdBy: team.owner.id,
        amountMinor: BigInt(index + 1),
        category: 'Other',
        // Many expenses share a day, so batches end in the middle of one.
        expenseDate: new Date(Date.UTC(2026, 0, 1 + (index % 3))),
        description: `Expense ${index}`,
        splitType: 'EXACT' as const,
        idempotencyKey: randomUUID(),
        requestHash: 'x'.repeat(64),
      })),
    });
    const lines = (await readCsv()).text.trim().split('\r\n').slice(1);

    expect(lines).toHaveLength(1_203);
    expect(new Set(lines).size).toBe(1_203);
    const days = lines.map((line) => line.slice(1, 11));
    expect(days).toEqual(days.toSorted());
  });
});
