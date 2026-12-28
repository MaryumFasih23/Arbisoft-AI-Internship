import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createApp } from '../../src/app';
import { prisma } from '../../src/lib/prisma';
import type { Client } from '../client';
import { createTeam } from '../team';

type Team = Awaited<ReturnType<typeof createTeam>>;

interface ExpenseBody {
  id: string;
  version: number;
  amountMinor: string;
  description: string;
  shares: { member: { id: string }; amountMinor: string }[];
}

const app = createApp();

const expenseOf = ({ ownerMember, membership }: Team, changes: object = {}) => ({
  description: 'Dinner',
  amountMinor: '1001',
  category: 'Food',
  expenseDate: '2026-01-15',
  payerId: ownerMember.id,
  splitType: 'EQUAL',
  participants: [{ memberId: ownerMember.id }, { memberId: membership.id }],
  ...changes,
});

const add = (as: Client, path: string, body: object, key: string = randomUUID()) =>
  as('post', `${path}/expenses`, body, { 'Idempotency-Key': key });

async function addExpense(team: Team, changes: object = {}, as = team.asMember) {
  const response = await add(as, team.path, expenseOf(team, changes));
  expect(response.status).toBe(201);
  return response.body as ExpenseBody;
}

const sumOfShares = ({ shares }: ExpenseBody) =>
  shares.reduce((sum, { amountMinor }) => sum + BigInt(amountMinor), 0n);

// Makes saving the history of one group fail, to see what happens to the rest of the change.
async function withFailingHistory(groupId: string, work: () => Promise<void>) {
  await prisma.$executeRawUnsafe(
    `ALTER TABLE activity_logs ADD CONSTRAINT "fail_${groupId}" CHECK (group_id <> '${groupId}') NOT VALID`,
  );
  try {
    await work();
  } finally {
    await prisma.$executeRawUnsafe(`ALTER TABLE activity_logs DROP CONSTRAINT "fail_${groupId}"`);
  }
}

let team: Team;
beforeEach(async () => {
  team = await createTeam(app);
});

describe('creating expenses', () => {
  it('saves an equal split that adds up', async () => {
    const expense = await addExpense(team, { note: ' With dessert ' });

    expect(expense).toMatchObject({
      amountMinor: '1001',
      expenseDate: '2026-01-15',
      note: 'With dessert',
      version: 1,
      voidedAt: null,
      payer: { displayName: 'Owner' },
      creatorName: 'Member',
      canChange: true,
    });
    expect(expense.shares.map(({ amountMinor }) => amountMinor).sort()).toEqual(['500', '501']);
    expect((await team.asOwner('get', `/expenses/${expense.id}`)).body).toEqual(expense);
  });

  it('saves exact and percentage splits', async () => {
    const { ownerMember, membership } = team;
    const exact = await addExpense(team, {
      splitType: 'EXACT',
      participants: [
        { memberId: ownerMember.id, amountMinor: '1' },
        { memberId: membership.id, amountMinor: '1000' },
      ],
    });
    const percentage = await addExpense(team, {
      splitType: 'PERCENTAGE',
      participants: [
        { memberId: ownerMember.id, basisPoints: 3_333 },
        { memberId: membership.id, basisPoints: 6_667 },
      ],
    });

    expect(sumOfShares(exact)).toBe(1_001n);
    expect(sumOfShares(percentage)).toBe(1_001n);
    expect(percentage).toMatchObject({
      shares: expect.arrayContaining([
        expect.objectContaining({ basisPoints: 3_333, amountMinor: '334' }),
      ]) as unknown,
    });
  });

  it('allows a payer who does not take part', async () => {
    const { membership } = team;
    const expense = await addExpense(team, { participants: [{ memberId: membership.id }] });

    expect(expense.shares).toHaveLength(1);
  });

  it('rejects allocations that do not add up', async () => {
    const participants = [{ memberId: team.membership.id, amountMinor: '1000' }];
    const response = await add(
      team.asMember,
      team.path,
      expenseOf(team, { splitType: 'EXACT', participants }),
    );

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ error: { code: 'INVALID_SPLIT' } });
  });

  it('rejects payers and participants from other groups or who have left', async () => {
    const other = await createTeam(app);
    const outsiders = [{ memberId: other.membership.id }];
    const inputs = [
      expenseOf(team, { payerId: other.ownerMember.id }),
      expenseOf(team, { participants: outsiders }),
    ];
    await team.asOwner('delete', `${team.path}/members/${team.membership.id}`);
    inputs.push(expenseOf(team));

    for (const input of inputs) {
      const response = await add(team.asOwner, team.path, input);
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ error: { code: 'NOT_A_MEMBER' } });
    }
    await expect(prisma.expense.count({ where: { groupId: team.groupId } })).resolves.toBe(0);
  });

  it('rolls back the expense and its shares when the history cannot be saved', async () => {
    await withFailingHistory(team.groupId, async () => {
      expect((await add(team.asMember, team.path, expenseOf(team))).status).toBe(500);
    });

    const where = { groupId: team.groupId };
    await expect(prisma.expense.count({ where })).resolves.toBe(0);
    await expect(prisma.expenseSplit.count({ where: { expense: where } })).resolves.toBe(0);
  });
});

describe('repeated requests', () => {
  it('saves the same request once, even in parallel', async () => {
    const key = randomUUID();
    const send = () => add(team.asMember, team.path, expenseOf(team), key);
    const responses = await Promise.all([send(), send(), send()]);

    expect(responses.map(({ status }) => status).sort()).toEqual([200, 200, 201]);
    expect(new Set(responses.map(({ body }) => (body as ExpenseBody).id)).size).toBe(1);
    const where = { groupId: team.groupId };
    await expect(prisma.expense.count({ where })).resolves.toBe(1);
    await expect(prisma.activityLog.count({ where })).resolves.toBe(1);
  });

  it('still recognises the request after the expense was edited', async () => {
    const key = randomUUID();
    const created = await add(team.asMember, team.path, expenseOf(team), key);
    const { id } = created.body as ExpenseBody;
    await team.asMember('patch', `/expenses/${id}`, {
      ...expenseOf(team, { description: 'Lunch' }),
      version: 1,
    });

    const repeated = await add(team.asMember, team.path, expenseOf(team), key);
    expect(repeated.status).toBe(200);
    expect(repeated.body).toMatchObject({ id, description: 'Lunch' });
  });

  it('refuses a used key for different details', async () => {
    const key = randomUUID();
    await add(team.asMember, team.path, expenseOf(team), key);
    const response = await add(
      team.asMember,
      team.path,
      expenseOf(team, { amountMinor: '5' }),
      key,
    );

    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ error: { code: 'IDEMPOTENCY_KEY_REUSED' } });
    expect((await add(team.asOwner, team.path, expenseOf(team), key)).status).toBe(201);
  });

  it.each(['', 'not-a-uuid'])('requires a valid key instead of "%s"', async (key) => {
    const response = await add(team.asMember, team.path, expenseOf(team), key);

    expect(response.body).toMatchObject({ error: { code: 'IDEMPOTENCY_KEY_REQUIRED' } });
  });
});

describe('editing and voiding', () => {
  const edit = (as: Client, { id, version }: ExpenseBody, changes: object = {}) =>
    as('patch', `/expenses/${id}`, { ...expenseOf(team, changes), version });

  it('replaces the shares and records what changed', async () => {
    const expense = await addExpense(team);
    const response = await edit(team.asMember, expense, {
      amountMinor: '600',
      participants: [{ memberId: team.membership.id }],
    });

    expect(response.body).toMatchObject({ version: 2, shares: [{ amountMinor: '600' }] });
    await expect(prisma.expenseSplit.count({ where: { expenseId: expense.id } })).resolves.toBe(1);
    expect((await team.asOwner('get', `${team.path}/activity`)).body).toMatchObject({
      items: [
        {
          action: 'updated',
          entityType: 'expense',
          actorName: 'Member',
          beforeData: { amountMinor: '1001' },
          afterData: { amountMinor: '600' },
        },
        { action: 'created', entityType: 'expense' },
      ],
    });
  });

  it('accepts only one of two edits of the same version', async () => {
    const expense = await addExpense(team);
    const responses = await Promise.all([
      edit(team.asMember, expense, { description: 'A' }),
      edit(team.asOwner, expense, { description: 'B' }),
    ]);

    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    const conflict = responses.find(({ status }) => status === 409);
    expect(conflict?.body).toMatchObject({ error: { code: 'VERSION_CONFLICT' } });
    await expect(
      prisma.expense.findUnique({ where: { id: expense.id }, include: { splits: true } }),
    ).resolves.toMatchObject({ version: 2, splits: [{}, {}] });
  });

  it('keeps the old shares when an edit fails halfway', async () => {
    const expense = await addExpense(team);
    await withFailingHistory(team.groupId, async () => {
      expect((await edit(team.asMember, expense, { amountMinor: '7' })).status).toBe(500);
    });

    expect((await team.asOwner('get', `/expenses/${expense.id}`)).body).toEqual({
      ...expense,
      canChange: true,
    });
  });

  it('voids an expense, keeps it readable and prevents further changes', async () => {
    const expense = await addExpense(team);
    const path = `/expenses/${expense.id}`;
    expect((await team.asMember('delete', path)).status).toBe(400);
    expect((await team.asMember('delete', `${path}?version=1`)).body).toMatchObject({
      voidedAt: expect.any(String) as unknown,
      canChange: false,
      shares: [{}, {}],
    });

    for (const response of [
      await team.asMember('delete', `${path}?version=2`),
      await edit(team.asMember, { ...expense, version: 2 }),
    ]) {
      expect(response.body).toMatchObject({ error: { code: 'EXPENSE_VOIDED' } });
    }
    expect((await team.asOwner('get', `${team.path}/expenses`)).body).toMatchObject({
      items: [{ id: expense.id, voidedAt: expect.any(String) as unknown }],
    });
    expect((await team.asOwner('get', `${team.path}/activity`)).body).toMatchObject({
      items: [{ action: 'voided', beforeData: { description: 'Dinner' } }, { action: 'created' }],
    });
  });

  it('is limited to the creator and the owner', async () => {
    const ownersExpense = await addExpense(team, {}, team.asOwner);
    const membersExpense = await addExpense(team);
    const path = `/expenses/${ownersExpense.id}`;

    expect((await team.asMember('get', path)).body).toMatchObject({ canChange: false });
    expect((await edit(team.asMember, ownersExpense)).status).toBe(403);
    expect((await team.asMember('delete', `${path}?version=1`)).status).toBe(403);
    expect((await edit(team.asOwner, membersExpense)).status).toBe(200);
  });

  it('hides expenses from people outside the group', async () => {
    const expense = await addExpense(team);
    const { asOutsider, path } = team;
    const responses = [
      await asOutsider('get', `/expenses/${expense.id}`),
      await edit(asOutsider, expense),
      await asOutsider('delete', `/expenses/${expense.id}?version=1`),
      await asOutsider('get', `${path}/expenses`),
      await add(asOutsider, path, expenseOf(team)),
      await asOutsider('get', `/expenses/${randomUUID()}`),
    ];

    for (const { status } of responses) expect(status).toBe(404);
    expect((await request(app).get(`/api/expenses/${expense.id}`)).status).toBe(401);
  });

  it('is not possible in archived groups', async () => {
    const expense = await addExpense(team);
    await prisma.group.update({ where: { id: team.groupId }, data: { archivedAt: new Date() } });
    const responses = [
      await add(team.asOwner, team.path, expenseOf(team)),
      await edit(team.asOwner, expense),
      await team.asOwner('delete', `/expenses/${expense.id}?version=1`),
    ];

    for (const { body } of responses) {
      expect(body).toMatchObject({ error: { code: 'GROUP_ARCHIVED' } });
    }
    expect((await team.asOwner('get', `/expenses/${expense.id}`)).body).toMatchObject({
      canChange: false,
    });
  });
});

describe('expense history', () => {
  const list = async (query = '') => {
    const response = await team.asMember('get', `${team.path}/expenses${query}`);
    return response.body as { items: ExpenseBody[]; nextCursor: string | null };
  };
  const names = ({ items }: { items: ExpenseBody[] }) => items.map((item) => item.description);

  beforeEach(async () => {
    // Added in a different order than their dates, and two on the same day.
    await addExpense(team, { description: 'March', expenseDate: '2026-03-01' });
    await addExpense(team, { description: 'January', expenseDate: '2026-01-01' });
    await addExpense(team, { description: 'Bus', expenseDate: '2026-02-01', category: 'Travel' });
    await addExpense(team, { description: 'Snacks', expenseDate: '2026-02-01' });
  });

  it('shows the latest dates first, page by page', async () => {
    const seen: string[] = [];
    let cursor: string | null = '';
    while (cursor !== null) {
      const page = await list(`?limit=1${cursor && `&cursor=${cursor}`}`);
      seen.push(...names(page));
      cursor = page.nextCursor;
    }

    expect(seen).toEqual(['March', 'Snacks', 'Bus', 'January']);
  });

  it('filters by date and category', async () => {
    expect(names(await list('?from=2026-02-01'))).toEqual(['March', 'Snacks', 'Bus']);
    expect(names(await list('?from=2026-01-01&to=2026-02-01&category=Travel'))).toEqual(['Bus']);
    expect(names(await list('?category=Health'))).toEqual([]);
  });

  it('shows the share of the person who asks', async () => {
    const { items } = await list('?limit=1');

    expect(items[0]).toMatchObject({ payer: { displayName: 'Owner' } });
    expect(['500', '501']).toContain(
      (items[0] as unknown as { yourShareMinor: string }).yourShareMinor,
    );
  });

  it('rejects invalid filters', async () => {
    const queries = ['?from=2026-02-01&to=2026-01-01', '?from=x', '?category=x', '?limit=51'];
    for (const query of queries) {
      expect((await team.asMember('get', `${team.path}/expenses${query}`)).status).toBe(400);
    }
  });
});
