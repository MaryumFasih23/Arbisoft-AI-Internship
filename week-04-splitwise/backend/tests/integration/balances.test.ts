import { createApp } from '../../src/app';
import { prisma } from '../../src/lib/prisma';
import { requireValidBalances } from '../../src/modules/balances/balances.service';
import { actAs, type Client } from '../client';
import { addMember, createUser } from '../factories';
import { addExpense, expenseOf } from '../finance';
import { createTeam, type Team } from '../team';

interface Balances {
  members: { id: string; displayName: string; isYou: boolean; netMinor: string }[];
  repayments: { fromId: string; toId: string; amountMinor: string }[];
}

const app = createApp();
let team: Team;
beforeEach(async () => {
  team = await createTeam(app);
});

async function readBalances(as: Client, path = team.path) {
  const response = await as('get', `${path}/balances`);
  expect(response.status).toBe(200);
  const balances = response.body as Balances;
  // Holds after every change, so every test checks it.
  expect(balances.members.reduce((sum, { netMinor }) => sum + BigInt(netMinor), 0n)).toBe(0n);
  return balances;
}

const netByName = ({ members }: Balances) =>
  Object.fromEntries(members.map(({ displayName, netMinor }) => [displayName, netMinor]));

const onlyMember = () => ({ participants: [{ memberId: team.membership.id }] });

const currencies = async (as: Client) =>
  ((await as('get', '/balances')).body as { items: object[] }).items;

describe('group balances', () => {
  it('starts at zero without suggestions', async () => {
    const balances = await readBalances(team.asOwner);

    expect(netByName(balances)).toEqual({ Owner: '0', Member: '0' });
    expect(balances.repayments).toEqual([]);
  });

  it('shows what was paid and shared, and suggests repayments', async () => {
    const third = await addMember(team.groupId, (await createUser({ displayName: 'Third' })).id);
    const everyone = [team.ownerMember, team.membership, third].map(({ id }) => ({ memberId: id }));
    await addExpense(team, { amountMinor: '3000', participants: everyone });
    const balances = await readBalances(team.asMember);

    expect(balances.members).toEqual([
      expect.objectContaining({ paidMinor: '3000', shareMinor: '1000', netMinor: '2000' }),
      expect.objectContaining({ shareMinor: '1000', netMinor: '-1000', isYou: true }),
      expect.objectContaining({ shareMinor: '1000', netMinor: '-1000', isYou: false }),
    ]);
    expect(balances.repayments).toEqual(
      [team.membership, third].map(({ id }) => ({
        fromId: id,
        toId: team.ownerMember.id,
        amountMinor: '1000',
      })),
    );
  });

  it('follows edits and voids', async () => {
    const expense = await addExpense(team, { amountMinor: '1000', ...onlyMember() });
    expect(netByName(await readBalances(team.asOwner))).toEqual({ Owner: '1000', Member: '-1000' });

    await team.asOwner('patch', `/expenses/${expense.id}`, {
      ...expenseOf(team, { amountMinor: '400', ...onlyMember() }),
      version: 1,
    });
    expect(netByName(await readBalances(team.asOwner))).toEqual({ Owner: '400', Member: '-400' });

    await team.asOwner('delete', `/expenses/${expense.id}?version=2`);
    expect(netByName(await readBalances(team.asOwner))).toEqual({ Owner: '0', Member: '0' });
  });

  it('does not store the suggestions', async () => {
    await addExpense(team, onlyMember());
    await readBalances(team.asOwner);

    await expect(prisma.settlement.count({ where: { groupId: team.groupId } })).resolves.toBe(0);
  });

  it('stays exact beyond the range of JavaScript numbers', async () => {
    const amount = 5_000_000_000_000_000_001n;
    await prisma.expense.createMany({
      data: ['a', 'b'].map((key) => ({
        groupId: team.groupId,
        payerId: team.ownerMember.id,
        createdBy: team.owner.id,
        amountMinor: amount,
        category: 'Other',
        expenseDate: new Date('2026-01-15'),
        description: key,
        splitType: 'EXACT' as const,
        idempotencyKey: crypto.randomUUID(),
        requestHash: 'x'.repeat(64),
      })),
    });
    const expenses = await prisma.expense.findMany({ where: { groupId: team.groupId } });
    await prisma.expenseSplit.createMany({
      data: expenses.map(({ id }) => ({
        expenseId: id,
        memberId: team.membership.id,
        amountMinor: amount,
      })),
    });

    expect(netByName(await readBalances(team.asOwner))).toEqual({
      Owner: '10000000000000000002',
      Member: '-10000000000000000002',
    });
  });

  it('is hidden from people outside the group', async () => {
    expect((await team.asOutsider('get', `${team.path}/balances`)).status).toBe(404);
  });

  it('refuses a change that leaves the group out of balance', async () => {
    const { id } = await addExpense(team);
    const change = prisma.$transaction(async (tx) => {
      await tx.expenseSplit.deleteMany({ where: { expenseId: id, memberId: team.membership.id } });
      await requireValidBalances(tx, team.groupId);
    });

    await expect(change).rejects.toThrow('do not add up to zero');
    await expect(prisma.expenseSplit.count({ where: { expenseId: id } })).resolves.toBe(2);
  });
});

describe('dashboard balances', () => {
  it('adds up groups of the same currency only', async () => {
    const as = await actAs(app, team.owner.id);
    const others = await Promise.all([createTeam(app), createTeam(app)]);
    // The owner of the first team also owes money in two other groups.
    for (const [other, currency] of [
      [others[0], 'PKR'],
      [others[1], 'JPY'],
    ] as const) {
      await prisma.group.update({ where: { id: other.groupId }, data: { currency } });
      const { id } = await addMember(other.groupId, team.owner.id);
      await addExpense(other, { amountMinor: '300', participants: [{ memberId: id }] });
    }
    await addExpense(team, { amountMinor: '1000', ...onlyMember() });

    expect(await currencies(as)).toEqual([
      { currency: 'JPY', minorDigits: 0, owedMinor: '0', owesMinor: '300', netMinor: '-300' },
      { currency: 'PKR', minorDigits: 2, owedMinor: '1000', owesMinor: '300', netMinor: '700' },
    ]);
    expect((await as('get', '/balances')).body).toMatchObject({
      groups: { [team.groupId]: '1000', [others[0].groupId]: '-300', [others[1].groupId]: '-300' },
    });
  });

  it('ignores voided expenses and is empty without groups', async () => {
    const { id } = await addExpense(team, onlyMember());
    await team.asOwner('delete', `/expenses/${id}?version=1`);

    expect(await currencies(team.asMember)).toEqual([
      expect.objectContaining({ owedMinor: '0', owesMinor: '0' }),
    ]);
    expect(await currencies(team.asOutsider)).toEqual([]);
  });
});

describe('leaving and archiving', () => {
  const leave = () => team.asMember('delete', `${team.path}/members/${team.membership.id}`);

  it('requires a balance of zero', async () => {
    const { id } = await addExpense(team, onlyMember());
    const requests = [
      await leave(),
      await team.asOwner('delete', `${team.path}/members/${team.membership.id}`),
      await team.asOwner('post', `${team.path}/archive`),
    ];
    for (const { status, body } of requests) {
      expect(status).toBe(409);
      expect(body).toMatchObject({ error: { code: 'BALANCE_NOT_ZERO' } });
    }

    await team.asOwner('delete', `/expenses/${id}?version=1`);
    expect((await leave()).status).toBe(204);
    expect((await team.asOwner('post', `${team.path}/archive`)).status).toBe(200);
  });

  it('is possible with expenses that cancel each other out', async () => {
    await addExpense(team, onlyMember());
    await addExpense(team, {
      payerId: team.membership.id,
      participants: [{ memberId: team.ownerMember.id }],
    });

    expect((await leave()).status).toBe(204);
  });

  it('protects the balance of members who have left', async () => {
    const own = { payerId: team.membership.id, ...onlyMember() };
    const { id } = await addExpense(team, own);
    expect((await leave()).status).toBe(204);
    const edit = (version: number, changes: object) =>
      team.asOwner('patch', `/expenses/${id}`, { ...expenseOf(team, changes), version });

    // The former member may stay in the expense as long as their balance is still zero.
    expect((await edit(1, { ...own, description: 'Lunch' })).status).toBe(200);
    const refused = await edit(2, { ...own, payerId: team.ownerMember.id });
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ error: { code: 'FORMER_MEMBER_BALANCE' } });
    expect((await team.asOwner('get', `/expenses/${id}`)).body).toMatchObject({
      version: 2,
      payer: { id: team.membership.id },
    });
    expect((await team.asOwner('delete', `/expenses/${id}?version=2`)).status).toBe(200);
  });

  it('never lets a member leave while an expense is being added', async () => {
    await Promise.all([leave(), team.asOwner('get', team.path), addExpenseMaybe()]);

    const membership = await prisma.groupMember.findUniqueOrThrow({
      where: { id: team.membership.id },
    });
    const expenses = await prisma.expense.count({ where: { groupId: team.groupId } });
    expect([membership.status, expenses]).toEqual(expenses === 0 ? ['LEFT', 0] : ['ACTIVE', 1]);
  });

  const addExpenseMaybe = () =>
    team.asOwner('post', `${team.path}/expenses`, expenseOf(team, onlyMember()), {
      'Idempotency-Key': crypto.randomUUID(),
    });
});
