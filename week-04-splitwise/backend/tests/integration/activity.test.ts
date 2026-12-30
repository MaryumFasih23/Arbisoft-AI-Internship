import { randomUUID } from 'node:crypto';
import { createApp } from '../../src/app';
import { actAs, captureEmails, tokenFrom, type Client } from '../client';
import { addMember, createUser } from '../factories';
import { addExpense, expenseOf } from '../finance';
import { createTeam, type Team } from '../team';

interface Activity {
  id: string;
  actorName: string;
  entityType: string;
  entityId: string;
  action: string;
  createdAt: string;
  beforeData: object | null;
  afterData: object | null;
}

const app = createApp();
let team: Team;
let emailsTo: ReturnType<typeof captureEmails>;
beforeEach(async () => {
  emailsTo = captureEmails();
  team = await createTeam(app);
});

async function readActivity(as: Client, path = `${team.path}/activity`, query = '?limit=50') {
  const response = await as('get', `${path}${query}`);
  expect(response.status).toBe(200);
  return response.body as { items: Activity[]; nextCursor: string | null };
}

const actions = ({ items }: { items: Activity[] }) =>
  items.map(({ entityType, action }) => `${entityType}.${action}`);

describe('activity history', () => {
  it('records the life of a group with actor, record and time, but no secrets', async () => {
    const { asOwner, asMember, path, membership, ownerMember } = team;
    const invited = await createUser({ displayName: 'Invited' });
    const asInvited = await actAs(app, invited.id);

    await asOwner('patch', path, { name: 'House' });
    await asOwner('post', `${path}/invites`, { email: invited.email });
    const token = tokenFrom((await emailsTo(invited.email)).at(-1));
    await asInvited('post', `/invites/${token}/accept`);
    const expense = await addExpense(team, { participants: [{ memberId: membership.id }] });
    await asMember('patch', `/expenses/${expense.id}`, {
      ...expenseOf(team, { amountMinor: '500', participants: [{ memberId: membership.id }] }),
      version: 1,
    });
    const repay = () =>
      asMember(
        'post',
        `${path}/settlements`,
        {
          fromId: membership.id,
          toId: ownerMember.id,
          amountMinor: '500',
          paidAt: '2026-01-20',
        },
        { 'Idempotency-Key': randomUUID() },
      );
    const { id: settlementId } = (await repay()).body as { id: string };
    await asOwner('delete', `/settlements/${settlementId}`);
    await asOwner('delete', `/expenses/${expense.id}?version=2`);
    await asMember('delete', `${path}/members/${membership.id}`);
    const { items: members } = (await asOwner('get', `${path}/members`)).body as {
      items: { id: string; displayName: string }[];
    };
    const invitedMember = members.find(({ displayName }) => displayName === 'Invited')!;
    await asOwner('post', `${path}/transfer-owner`, { memberId: invitedMember.id });
    await asInvited('post', `${path}/archive`);

    const history = await readActivity(asOwner);
    expect(actions(history)).toEqual([
      'group.archived',
      'group.owner_changed',
      'member.left',
      'expense.voided',
      'settlement.voided',
      'settlement.created',
      'expense.updated',
      'expense.created',
      'member.joined',
      'invitation.sent',
      'group.renamed',
    ]);
    for (const { actorName, entityId, createdAt } of history.items) {
      expect(['Owner', 'Member', 'Invited']).toContain(actorName);
      expect(entityId).toMatch(/^[\da-f-]{36}$/);
      expect(Date.parse(createdAt)).toBeGreaterThan(Date.now() - 60_000);
    }

    const text = JSON.stringify(history);
    expect(text).not.toContain(token);
    expect(text).not.toContain('@');
    expect(text).not.toMatch(/password|token|hash|idempotency/i);
  });

  it('describes a change of an expense with the values before and after', async () => {
    const expense = await addExpense(team);
    await team.asMember('patch', `/expenses/${expense.id}`, {
      ...expenseOf(team, { amountMinor: '500', category: 'Travel' }),
      version: 1,
    });
    const { items } = await readActivity(team.asOwner);

    expect(items[0]).toMatchObject({
      actorName: 'Member',
      entityId: expense.id,
      currency: 'PKR',
      minorDigits: 2,
      beforeData: { amountMinor: '1001', category: 'Food', payer: 'Owner' },
      afterData: { amountMinor: '500', category: 'Travel', payer: 'Owner' },
    });
  });

  it('does not record refused changes or edits that change nothing', async () => {
    const expense = await addExpense(team);
    const edit = (version: number) =>
      team.asMember('patch', `/expenses/${expense.id}`, { ...expenseOf(team), version });
    expect((await edit(1)).status).toBe(200);
    expect((await edit(1)).status).toBe(409);
    await team.asOutsider('delete', `/expenses/${expense.id}?version=2`);

    expect(actions(await readActivity(team.asOwner))).toEqual(['expense.created']);
  });

  it('is read page by page, newest first', async () => {
    for (const name of ['One', 'Two', 'Three']) await team.asOwner('patch', team.path, { name });
    const first = await readActivity(team.asMember, undefined, '?limit=2');
    const second = await readActivity(
      team.asMember,
      undefined,
      `?limit=2&cursor=${first.nextCursor}`,
    );

    expect([...first.items, ...second.items].map(({ afterData }) => afterData)).toEqual([
      { name: 'Three' },
      { name: 'Two' },
      { name: 'One' },
    ]);
    expect(second.nextCursor).toBeNull();
  });

  it('combines the groups of a person in one list with pages', async () => {
    const other = await createTeam(app);
    await addMember(other.groupId, team.member.id);
    for (const name of ['One', 'Two']) {
      await team.asOwner('patch', team.path, { name });
      await other.asOwner('patch', other.path, { name: `Other ${name}` });
    }
    const names: unknown[] = [];
    let cursor: string | null = null;
    do {
      const query: string = `?limit=3${cursor ? `&cursor=${cursor}` : ''}`;
      const page = await readActivity(team.asMember, '/activity', query);
      names.push(...page.items.map(({ afterData }) => afterData));
      cursor = page.nextCursor;
    } while (cursor);

    expect(names).toEqual([
      { name: 'Other Two' },
      { name: 'Two' },
      { name: 'Other One' },
      { name: 'One' },
    ]);
  });

  it('shows each person only the activity of their own groups', async () => {
    await addExpense(team);
    const other = await createTeam(app);
    await addExpense(other);

    expect((await readActivity(team.asMember, '/activity')).items).toHaveLength(1);
    expect((await readActivity(team.asOutsider, '/activity')).items).toEqual([]);
    expect((await team.asOutsider('get', `${team.path}/activity`)).status).toBe(404);

    await voidAndLeave(team);
    expect((await readActivity(team.asMember, '/activity')).items).toEqual([]);
  });
});

// Voids the only expense, so that the member may leave.
async function voidAndLeave({ asOwner, asMember, path, membership }: Team) {
  const { items } = (await asOwner('get', `${path}/expenses`)).body as { items: { id: string }[] };
  await asOwner('delete', `/expenses/${items[0]!.id}?version=1`);
  expect((await asMember('delete', `${path}/members/${membership.id}`)).status).toBe(204);
}
