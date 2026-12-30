import { randomUUID } from 'node:crypto';
import { createApp } from '../../src/app';
import { prisma } from '../../src/lib/prisma';
import { actAs, type Client } from '../client';
import { addMember, createUser } from '../factories';
import { addExpense, expenseOf, withFailingHistory } from '../finance';
import { createTeam, type Team } from '../team';

const app = createApp();
let team: Team;

// The member owes the owner 1000.
beforeEach(async () => {
  team = await createTeam(app);
  await addExpense(team, {
    amountMinor: '1000',
    participants: [{ memberId: team.membership.id }],
  });
});

const repay = (
  amountMinor: string,
  changes: object = {},
  key: string = randomUUID(),
  as?: Client,
) =>
  (as ?? team.asMember)(
    'post',
    `${team.path}/settlements`,
    {
      fromId: team.membership.id,
      toId: team.ownerMember.id,
      amountMinor,
      paidAt: '2026-01-16',
      ...changes,
    },
    { 'Idempotency-Key': key },
  );

async function nets() {
  const response = await team.asOwner('get', `${team.path}/balances`);
  const { members } = response.body as { members: { netMinor: string }[] };
  return members.map(({ netMinor }) => netMinor);
}

const codeOf = ({ body }: { body: unknown }) => (body as { error?: { code: string } }).error?.code;
const idOf = ({ body }: { body: unknown }) => (body as { id: string }).id;
const countSettlements = () => prisma.settlement.count({ where: { groupId: team.groupId } });

describe('recording repayments', () => {
  it('settles a debt in part and then completely', async () => {
    const partial = await repay('400', { note: 'Cash' });
    expect(partial.status).toBe(201);
    expect(partial.body).toMatchObject({
      from: { displayName: 'Member' },
      to: { displayName: 'Owner' },
      amountMinor: '400',
      paidAt: '2026-01-16',
      note: 'Cash',
      canVoid: true,
    });
    expect(await nets()).toEqual(['600', '-600']);

    expect((await repay('600')).status).toBe(201);
    expect(await nets()).toEqual(['0', '0']);
    expect(codeOf(await repay('1'))).toBe('NOTHING_TO_SETTLE');

    // The group is settled now, so the member may leave and it can be archived.
    const leave = await team.asMember('delete', `${team.path}/members/${team.membership.id}`);
    expect(leave.status).toBe(204);
    expect((await team.asOwner('post', `${team.path}/archive`)).status).toBe(200);
  });

  it('refuses more than the outstanding balance and the wrong direction', async () => {
    expect(codeOf(await repay('1001'))).toBe('SETTLEMENT_TOO_LARGE');
    const reversed = { fromId: team.ownerMember.id, toId: team.membership.id };
    expect(codeOf(await repay('1', reversed))).toBe('NOTHING_TO_SETTLE');
    expect(codeOf(await repay('1', { toId: team.membership.id }))).toBe('VALIDATION_ERROR');
    expect(await countSettlements()).toBe(0);
  });

  it('refuses people from other groups', async () => {
    const other = await createTeam(app);

    expect(codeOf(await repay('1', { toId: other.ownerMember.id }))).toBe('NOT_A_MEMBER');
    expect(codeOf(await repay('1', { fromId: other.membership.id }))).toBe('NOT_A_MEMBER');
  });

  it('lets any member record a repayment between others', async () => {
    const third = await createUser();
    await addMember(team.groupId, third.id);

    expect((await repay('100', {}, randomUUID(), await actAs(app, third.id))).status).toBe(201);
  });

  it('is refused for outsiders and in archived groups', async () => {
    expect((await team.asOutsider('get', `${team.path}/settlements`)).status).toBe(404);
    expect((await repay('1', {}, randomUUID(), team.asOutsider)).status).toBe(404);

    const id = idOf(await repay('100'));
    await prisma.group.update({ where: { id: team.groupId }, data: { archivedAt: new Date() } });
    expect(codeOf(await repay('1'))).toBe('GROUP_ARCHIVED');
    expect(codeOf(await team.asOwner('delete', `/settlements/${id}`))).toBe('GROUP_ARCHIVED');
  });

  it('saves nothing when the history cannot be saved', async () => {
    await withFailingHistory(team.groupId, async () => {
      expect((await repay('400')).status).toBe(500);
    });

    expect(await countSettlements()).toBe(0);
    expect(await nets()).toEqual(['1000', '-1000']);
  });
});

describe('simultaneous requests', () => {
  it('never pay back more than is owed', async () => {
    const responses = await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        repay('300', {}, randomUUID(), index % 2 ? team.asOwner : team.asMember),
      ),
    );

    const saved = responses.filter(({ status }) => status === 201);
    expect(saved).toHaveLength(3);
    for (const response of responses.filter(({ status }) => status !== 201)) {
      expect(codeOf(response)).toBe('SETTLEMENT_TOO_LARGE');
    }
    expect(await nets()).toEqual(['100', '-100']);
  });

  it('save a repeated request once', async () => {
    const key = randomUUID();
    const responses = await Promise.all([repay('300', {}, key), repay('300', {}, key)]);

    expect(responses.map(({ status }) => status).sort()).toEqual([200, 201]);
    expect(new Set(responses.map(idOf)).size).toBe(1);
    expect(codeOf(await repay('301', {}, key))).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(await countSettlements()).toBe(1);
  });

  it('repeat safely after the debt is fully paid', async () => {
    const key = randomUUID();
    await repay('1000', {}, key);

    expect((await repay('1000', {}, key)).status).toBe(200);
    expect(await nets()).toEqual(['0', '0']);
  });

  it('keep the balances correct when an expense changes at the same time', async () => {
    const { id } = await prisma.expense.findFirstOrThrow({ where: { groupId: team.groupId } });
    const smaller = expenseOf(team, {
      amountMinor: '500',
      participants: [{ memberId: team.membership.id }],
    });
    const [edit, repayment] = await Promise.all([
      team.asOwner('patch', `/expenses/${id}`, { ...smaller, version: 1 }),
      repay('1000'),
    ]);

    // Whichever comes second is checked against the result of the first.
    expect(edit.status).toBe(200);
    expect(await nets()).toEqual(repayment.status === 201 ? ['-500', '500'] : ['500', '-500']);
  });
});

describe('a group that is locked for long', () => {
  it('refuses changes without saving them, and can still be read', async () => {
    await prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM groups WHERE id = ${team.groupId}::uuid FOR UPDATE`;
        const waiting = repay('400');
        expect(await nets()).toEqual(['1000', '-1000']);

        const refused = await waiting;
        expect(refused.status).toBe(503);
        expect(codeOf(refused)).toBe('BUSY');
      },
      { timeout: 10_000 },
    );

    expect(await countSettlements()).toBe(0);
    expect((await repay('400')).status).toBe(201);
  }, 15_000);
});

describe('voiding and history', () => {
  it('restores the debt and keeps the record', async () => {
    const id = idOf(await repay('400'));
    const responses = await Promise.all([
      team.asMember('delete', `/settlements/${id}`),
      team.asOwner('delete', `/settlements/${id}`),
    ]);

    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(await nets()).toEqual(['1000', '-1000']);
    expect((await team.asOwner('get', `${team.path}/settlements`)).body).toMatchObject({
      items: [{ id, canVoid: false, voidedAt: expect.any(String) as unknown }],
    });
    expect((await team.asOwner('get', `${team.path}/activity`)).body).toMatchObject({
      items: [
        { entityType: 'settlement', action: 'voided', beforeData: { amountMinor: '400' } },
        { entityType: 'settlement', action: 'created', afterData: { from: 'Member' } },
        { entityType: 'expense' },
      ],
    });
  });

  it('is limited to the creator and the owner', async () => {
    const id = idOf(await repay('400', {}, randomUUID(), team.asOwner));

    expect((await team.asMember('delete', `/settlements/${id}`)).status).toBe(403);
    expect((await team.asOutsider('delete', `/settlements/${id}`)).status).toBe(404);
    expect((await team.asMember('delete', `/settlements/${randomUUID()}`)).status).toBe(404);
    expect((await team.asOwner('delete', `/settlements/${id}`)).status).toBe(200);
  });

  it('cannot give a former member a new debt', async () => {
    const id = idOf(await repay('1000'));
    await team.asMember('delete', `${team.path}/members/${team.membership.id}`);

    expect(codeOf(await team.asOwner('delete', `/settlements/${id}`))).toBe(
      'FORMER_MEMBER_BALANCE',
    );
  });

  it('lists the latest payments first, page by page', async () => {
    await repay('100', { paidAt: '2026-02-01' });
    await repay('200', { paidAt: '2026-01-01' });
    await repay('300', { paidAt: '2026-03-01' });
    const read = async (query: string) =>
      (await team.asMember('get', `${team.path}/settlements${query}`)).body as {
        items: { amountMinor: string }[];
        nextCursor: string;
      };

    const first = await read('?limit=2');
    const second = await read(`?limit=2&cursor=${first.nextCursor}`);
    expect([...first.items, ...second.items].map(({ amountMinor }) => amountMinor)).toEqual([
      '300',
      '100',
      '200',
    ]);
    expect(second.nextCursor).toBeNull();
  });
});
