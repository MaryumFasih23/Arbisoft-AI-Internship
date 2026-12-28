import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createApp } from '../../src/app';
import { prisma } from '../../src/lib/prisma';
import { actAs, captureEmails, tokenFrom } from '../client';
import { addMember, createGroup, createUser, uniqueEmail } from '../factories';

type Client = Awaited<ReturnType<typeof actAs>>;

let app: ReturnType<typeof createApp>;
let emailsTo: ReturnType<typeof captureEmails>;

beforeEach(() => {
  app = createApp();
  emailsTo = captureEmails();
});

// A group with an owner, one member and somebody outside of it.
async function setup() {
  const [owner, member, outsider] = await Promise.all([
    createUser({ displayName: 'Owner' }),
    createUser({ displayName: 'Member' }),
    createUser({ displayName: 'Outsider' }),
  ]);
  const { group, owner: ownerMember } = await createGroup(owner.id);
  const membership = await addMember(group.id, member.id);
  const [asOwner, asMember, asOutsider] = await Promise.all(
    [owner, member, outsider].map(({ id }) => actAs(app, id)),
  );
  return {
    owner,
    member,
    outsider,
    ownerMember,
    membership,
    path: `/groups/${group.id}`,
    groupId: group.id,
    asOwner: asOwner!,
    asMember: asMember!,
    asOutsider: asOutsider!,
  };
}

async function invite(asOwner: Client, path: string, email: string) {
  const response = await asOwner('post', `${path}/invites`, { email });
  expect(response.status).toBe(201);
  const emails = await emailsTo(email);
  return { id: (response.body as { id: string }).id, token: tokenFrom(emails.at(-1)) };
}

const addExpense = ({
  groupId,
  owner,
  ownerMember,
  membership,
}: Awaited<ReturnType<typeof setup>>) =>
  prisma.expense.create({
    data: {
      groupId,
      payerId: ownerMember.id,
      createdBy: owner.id,
      amountMinor: 1_000n,
      category: 'Food',
      expenseDate: new Date('2026-01-15'),
      description: 'Dinner',
      splitType: 'EQUAL',
      idempotencyKey: randomUUID(),
      splits: { create: { memberId: membership.id, amountMinor: 1_000n } },
    },
  });

describe('groups', () => {
  it('makes the creator the owner and first member', async () => {
    const user = await createUser({ displayName: 'Amna' });
    const as = await actAs(app, user.id);
    const created = await as('post', '/groups', { name: 'Trip', currency: 'USD' });

    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      name: 'Trip',
      currency: 'USD',
      isOwner: true,
      memberCount: 1,
      archivedAt: null,
    });
    const { id } = created.body as { id: string };
    expect((await as('get', `/groups/${id}/members`)).body).toMatchObject({
      items: [{ displayName: 'Amna', isOwner: true, isYou: true }],
    });
    expect((await as('get', `/groups/${id}/activity`)).body).toMatchObject({
      items: [{ action: 'created', actorName: 'Amna', afterData: { name: 'Trip' } }],
    });
  });

  it('lists only accessible groups, newest first and in pages', async () => {
    const { asMember, member } = await setup();
    await setup();
    const { group: newest } = await createGroup(member.id);
    const first = await asMember('get', '/groups?limit=1');
    const { items, nextCursor } = first.body as { items: { id: string }[]; nextCursor: string };

    expect(items.map(({ id }) => id)).toEqual([newest.id]);
    const second = await asMember('get', `/groups?limit=1&cursor=${nextCursor}`);
    expect(second.body).toMatchObject({ items: [{ memberCount: 2 }], nextCursor: null });
  });

  it('requires a login', async () => {
    const { groupId } = await setup();

    expect((await request(app).get(`/api/groups/${groupId}`)).status).toBe(401);
  });

  it('hides the group from outsiders', async () => {
    const { asOutsider, path, membership } = await setup();
    const requests = [
      asOutsider('get', path),
      asOutsider('patch', path, { name: 'Mine' }),
      asOutsider('post', `${path}/archive`),
      asOutsider('get', `${path}/members`),
      asOutsider('get', `${path}/activity`),
      asOutsider('get', `${path}/invites`),
      asOutsider('post', `${path}/invites`, { email: uniqueEmail() }),
      asOutsider('post', `${path}/transfer-owner`, { memberId: membership.id }),
      asOutsider('delete', `${path}/members/${membership.id}`),
    ];

    for (const { status } of await Promise.all(requests)) expect(status).toBe(404);
  });

  it('keeps owner actions away from members', async () => {
    const { asMember, asOwner, path, membership, ownerMember } = await setup();
    const { id } = await invite(asOwner, path, uniqueEmail());
    const requests = [
      asMember('patch', path, { name: 'Mine' }),
      asMember('post', `${path}/archive`),
      asMember('get', `${path}/invites`),
      asMember('post', `${path}/invites`, { email: uniqueEmail() }),
      asMember('post', `/invites/${id}/resend`),
      asMember('delete', `/invites/${id}`),
      asMember('post', `${path}/transfer-owner`, { memberId: membership.id }),
      asMember('delete', `${path}/members/${ownerMember.id}`),
    ];

    for (const { status } of await Promise.all(requests)) expect(status).toBe(403);
  });

  it('shows member emails to the owner only', async () => {
    const { asOwner, asMember, path, member } = await setup();

    expect(JSON.stringify((await asOwner('get', `${path}/members`)).body)).toContain(member.email);
    expect(JSON.stringify((await asMember('get', `${path}/members`)).body)).not.toContain('@');
  });

  it('renames a group but never changes its currency', async () => {
    const { asOwner, path } = await setup();

    expect((await asOwner('patch', path, { name: 'New name' })).body).toMatchObject({
      name: 'New name',
    });
    expect((await asOwner('patch', path, { name: 'x', currency: 'USD' })).status).toBe(400);
    expect((await asOwner('get', path)).body).toMatchObject({ name: 'New name', currency: 'PKR' });
    expect((await asOwner('get', `${path}/activity`)).body).toMatchObject({
      items: [{ action: 'renamed', beforeData: { name: 'Flat' }, afterData: { name: 'New name' } }],
    });
  });

  it('makes archived groups read-only and withdraws their invitations', async () => {
    const { asOwner, asMember, path, membership } = await setup();
    const invited = await createUser();
    const { token } = await invite(asOwner, path, invited.email);
    expect((await asOwner('post', `${path}/archive`)).status).toBe(200);

    const changes = [
      asOwner('patch', path, { name: 'x' }),
      asOwner('post', `${path}/archive`),
      asOwner('post', `${path}/invites`, { email: uniqueEmail() }),
      asOwner('delete', `${path}/members/${membership.id}`),
      asOwner('post', `${path}/transfer-owner`, { memberId: membership.id }),
      asMember('delete', `${path}/members/${membership.id}`),
    ];
    for (const { body } of await Promise.all(changes)) {
      expect(body).toMatchObject({ error: { code: 'GROUP_ARCHIVED' } });
    }
    const asInvited = await actAs(app, invited.id);
    expect((await asInvited('post', `/invites/${token}/accept`)).status).toBe(409);

    expect((await asMember('get', path)).status).toBe(200);
    expect((await asMember('get', '/groups')).body).toMatchObject({ items: [] });
    expect((await asMember('get', '/groups?archived=true')).body).toMatchObject({ items: [{}] });
  });
});

describe('invitations', () => {
  it('lets the invited account join', async () => {
    const { asOwner, path } = await setup();
    const user = await createUser({ displayName: 'Sara' });
    const { token } = await invite(asOwner, path, user.email);
    const as = await actAs(app, user.id);

    expect((await as('get', `/invites/${token}`)).body).toMatchObject({
      groupName: 'Flat',
      inviterName: 'Owner',
      email: user.email,
      status: 'pending',
    });
    expect((await as('get', path)).status).toBe(404);
    expect((await as('post', `/invites/${token}/accept`)).status).toBe(200);
    expect((await as('get', path)).body).toMatchObject({ isOwner: false, memberCount: 3 });
    expect((await asOwner('get', `${path}/invites`)).body).toMatchObject({ items: [] });
    expect((await as('get', '/activity')).body).toMatchObject({
      items: [{ action: 'joined', actorName: 'Sara', groupName: 'Flat' }, { action: 'sent' }],
    });
  });

  it('stores only a hash of the token and never returns it', async () => {
    const { asOwner, path } = await setup();
    const { id, token } = await invite(asOwner, path, uniqueEmail());
    const stored = await prisma.invitation.findUniqueOrThrow({ where: { id } });

    expect(JSON.stringify(stored)).not.toContain(token);
    expect(JSON.stringify((await asOwner('get', `${path}/invites`)).body)).not.toContain(token);
  });

  it('rejects accounts with another email address', async () => {
    const { asOwner, asOutsider, path } = await setup();
    const { token } = await invite(asOwner, path, uniqueEmail());

    for (const answer of ['accept', 'decline']) {
      const response = await asOutsider('post', `/invites/${token}/${answer}`);
      expect(response.status).toBe(403);
      expect(response.body).toMatchObject({ error: { code: 'INVITATION_FOR_OTHER_EMAIL' } });
    }
  });

  it('can be declined and sent again', async () => {
    const { asOwner, asOutsider, outsider, path } = await setup();
    const { token } = await invite(asOwner, path, outsider.email);

    expect((await asOutsider('post', `/invites/${token}/decline`)).status).toBe(200);
    expect((await asOutsider('post', `/invites/${token}/accept`)).status).toBe(409);
    expect((await asOutsider('get', path)).status).toBe(404);
    await invite(asOwner, path, outsider.email);
  });

  it('does not work after being revoked', async () => {
    const { asOwner, asOutsider, outsider, path } = await setup();
    const { id, token } = await invite(asOwner, path, outsider.email);

    expect((await asOwner('delete', `/invites/${id}`)).status).toBe(204);
    expect((await asOwner('delete', `/invites/${id}`)).status).toBe(409);
    expect((await asOutsider('get', `/invites/${token}`)).body).toMatchObject({
      status: 'revoked',
    });
    expect((await asOutsider('post', `/invites/${token}/accept`)).status).toBe(409);
  });

  it('expires, and a resent link replaces the old one', async () => {
    const { asOwner, asOutsider, outsider, path } = await setup();
    const { id, token } = await invite(asOwner, path, outsider.email);
    await prisma.invitation.update({ where: { id }, data: { expiresAt: new Date(0) } });

    const expired = await asOutsider('post', `/invites/${token}/accept`);
    expect(expired.body).toMatchObject({ error: { code: 'INVITATION_EXPIRED' } });

    expect((await asOwner('post', `/invites/${id}/resend`)).body).toMatchObject({
      status: 'pending',
    });
    const newToken = tokenFrom((await emailsTo(outsider.email))[1]);
    expect((await asOutsider('post', `/invites/${token}/accept`)).status).toBe(404);
    expect((await asOutsider('post', `/invites/${newToken}/accept`)).status).toBe(200);
  });

  it('prevents duplicate invitations and memberships', async () => {
    const { asOwner, path, member } = await setup();
    const email = uniqueEmail();
    const responses = await Promise.all([
      asOwner('post', `${path}/invites`, { email }),
      asOwner('post', `${path}/invites`, { email }),
    ]);

    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect((await asOwner('post', `${path}/invites`, { email: member.email })).body).toMatchObject({
      error: { code: 'ALREADY_MEMBER' },
    });
  });

  it('can be accepted once, even in parallel', async () => {
    const { asOwner, asOutsider, outsider, path, groupId } = await setup();
    const { token } = await invite(asOwner, path, outsider.email);
    const responses = await Promise.all([
      asOutsider('post', `/invites/${token}/accept`),
      asOutsider('post', `/invites/${token}/accept`),
    ]);

    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    await expect(
      prisma.groupMember.count({ where: { groupId, userId: outsider.id } }),
    ).resolves.toBe(1);
  });
});

describe('leaving, removing and ownership', () => {
  it('ends access when a member leaves and restores the membership on return', async () => {
    const { asOwner, asMember, member, membership, path } = await setup();

    expect((await asMember('delete', `${path}/members/${membership.id}`)).status).toBe(204);
    expect((await asMember('get', path)).status).toBe(404);

    const { token } = await invite(asOwner, path, member.email);
    expect((await asMember('post', `/invites/${token}/accept`)).status).toBe(200);
    await expect(
      prisma.groupMember.findUnique({ where: { id: membership.id } }),
    ).resolves.toMatchObject({ status: 'ACTIVE', leftAt: null });
  });

  it('lets the owner remove a member', async () => {
    const { asOwner, asMember, membership, path } = await setup();

    expect((await asOwner('delete', `${path}/members/${membership.id}`)).status).toBe(204);
    expect((await asOwner('delete', `${path}/members/${membership.id}`)).status).toBe(404);
    expect((await asMember('get', path)).status).toBe(404);
    expect((await asOwner('get', `${path}/activity`)).body).toMatchObject({
      items: [{ action: 'removed', beforeData: { displayName: 'Member' } }],
    });
  });

  it('requires a transfer before the owner leaves', async () => {
    const { asOwner, asMember, ownerMember, membership, path } = await setup();
    const leave = () => asOwner('delete', `${path}/members/${ownerMember.id}`);
    expect((await leave()).body).toMatchObject({ error: { code: 'OWNER_CANNOT_LEAVE' } });

    const transfer = await asOwner('post', `${path}/transfer-owner`, { memberId: membership.id });
    expect(transfer.status).toBe(204);
    expect((await asOwner('patch', path, { name: 'x' })).status).toBe(403);
    expect((await asMember('patch', path, { name: 'Ours' })).status).toBe(200);
    expect((await leave()).status).toBe(204);
  });

  it('transfers only to active members of the same group', async () => {
    const { asOwner, membership, path } = await setup();
    const other = await setup();
    const transfer = (memberId: string) => asOwner('post', `${path}/transfer-owner`, { memberId });

    expect((await transfer(other.membership.id)).status).toBe(404);
    await asOwner('delete', `${path}/members/${membership.id}`);
    expect((await transfer(membership.id)).status).toBe(404);
  });

  it('never leaves a group with an owner who is not a member', async () => {
    const { asOwner, asMember, membership, path, groupId } = await setup();
    await Promise.all([
      asOwner('post', `${path}/transfer-owner`, { memberId: membership.id }),
      asMember('delete', `${path}/members/${membership.id}`),
    ]);

    const { ownerId } = await prisma.group.findUniqueOrThrow({ where: { id: groupId } });
    await expect(
      prisma.groupMember.findFirst({ where: { groupId, userId: ownerId } }),
    ).resolves.toMatchObject({ status: 'ACTIVE' });
  });

  it('blocks leaving, removing and archiving while balances cannot be checked', async () => {
    const data = await setup();
    const { asOwner, asMember, membership, path } = data;
    const expense = await addExpense(data);
    const requests = () => [
      asMember('delete', `${path}/members/${membership.id}`),
      asOwner('delete', `${path}/members/${membership.id}`),
      asOwner('post', `${path}/archive`),
    ];

    for (const { status, body } of await Promise.all(requests())) {
      expect(status).toBe(409);
      expect(body).toMatchObject({ error: { code: 'BALANCE_CHECK_UNAVAILABLE' } });
    }

    await prisma.expense.update({ where: { id: expense.id }, data: { voidedAt: new Date() } });
    expect((await asOwner('post', `${path}/archive`)).status).toBe(200);
  });

  it('saves nothing when recording the activity fails', async () => {
    const { asOwner, path, groupId } = await setup();
    const longName = 'x'.repeat(100);
    await prisma.$executeRawUnsafe(
      `ALTER TABLE activity_logs ADD CONSTRAINT "fail_${groupId}" CHECK (group_id <> '${groupId}') NOT VALID`,
    );
    try {
      expect((await asOwner('patch', path, { name: longName })).status).toBe(500);
    } finally {
      await prisma.$executeRawUnsafe(`ALTER TABLE activity_logs DROP CONSTRAINT "fail_${groupId}"`);
    }
    expect((await asOwner('get', path)).body).toMatchObject({ name: 'Flat' });
  });
});
