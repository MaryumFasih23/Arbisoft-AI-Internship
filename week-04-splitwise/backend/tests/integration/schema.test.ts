import { randomUUID } from 'node:crypto';
import { prisma } from '../../src/lib/prisma';
import { addMember, createGroup, createUser, uniqueEmail } from '../factories';

async function setup() {
  const [owner, other] = await Promise.all([createUser(), createUser()]);
  const { group, owner: ownerMember } = await createGroup(owner.id);
  const otherMember = await addMember(group.id, other.id);
  return { owner, group, ownerMember, otherMember };
}

type Setup = Awaited<ReturnType<typeof setup>>;

const expenseData = ({ owner, group, ownerMember }: Setup) => ({
  groupId: group.id,
  payerId: ownerMember.id,
  createdBy: owner.id,
  amountMinor: 1_000n,
  category: 'Food',
  expenseDate: new Date('2026-01-15'),
  description: 'Dinner',
  splitType: 'EQUAL' as const,
  idempotencyKey: randomUUID(),
  requestHash: 'x'.repeat(64),
});

const settlementData = ({ owner, group, ownerMember, otherMember }: Setup) => ({
  groupId: group.id,
  fromId: otherMember.id,
  toId: ownerMember.id,
  createdBy: owner.id,
  amountMinor: 500n,
  paidAt: new Date('2026-01-16'),
  idempotencyKey: randomUUID(),
  requestHash: 'x'.repeat(64),
});

const invitationData = ({ owner, group }: Setup, email: string) => ({
  groupId: group.id,
  invitedBy: owner.id,
  email,
  tokenHash: randomUUID().replaceAll('-', '').repeat(2),
  expiresAt: new Date(Date.now() + 60_000),
});

describe('database constraints', () => {
  let data: Setup;
  beforeAll(async () => {
    data = await setup();
  });

  it('keeps emails unique and lower case', async () => {
    const user = { displayName: 'Copy', passwordHash: 'x' };

    await expect(
      prisma.user.create({ data: { ...user, email: data.owner.email } }),
    ).rejects.toMatchObject({ code: 'P2002' });
    await expect(
      prisma.user.create({ data: { ...user, email: uniqueEmail().replace('example', 'Example') } }),
    ).rejects.toThrow('users_email_lowercase_check');
  });

  it('allows one membership per user and group', async () => {
    await expect(addMember(data.group.id, data.owner.id)).rejects.toMatchObject({ code: 'P2002' });
  });

  it('requires a leaving date for former members only', async () => {
    await expect(
      prisma.groupMember.update({ where: { id: data.otherMember.id }, data: { status: 'LEFT' } }),
    ).rejects.toThrow('group_members_left_at_check');
  });

  it('allows one pending invitation per email and group', async () => {
    const email = uniqueEmail();
    const first = await prisma.invitation.create({ data: invitationData(data, email) });

    await expect(
      prisma.invitation.create({ data: invitationData(data, email) }),
    ).rejects.toMatchObject({ code: 'P2002' });

    await prisma.invitation.update({ where: { id: first.id }, data: { status: 'DECLINED' } });
    await expect(
      prisma.invitation.create({ data: invitationData(data, email) }),
    ).resolves.toMatchObject({ status: 'PENDING' });
  });

  it('stores money as whole minor units beyond the 32-bit range', async () => {
    const amountMinor = 9_000_000_000n;
    const expense = await prisma.expense.create({ data: { ...expenseData(data), amountMinor } });

    expect(expense.amountMinor).toBe(amountMinor);
  });

  it.each([0n, -1n])('rejects an amount of %s', async (amountMinor) => {
    await expect(
      prisma.expense.create({ data: { ...expenseData(data), amountMinor } }),
    ).rejects.toThrow('expenses_amount_check');
    await expect(
      prisma.settlement.create({ data: { ...settlementData(data), amountMinor } }),
    ).rejects.toThrow('settlements_amount_check');
  });

  it('rejects payers and recipients from another group', async () => {
    const other = await setup();

    await expect(
      prisma.expense.create({ data: { ...expenseData(data), payerId: other.ownerMember.id } }),
    ).rejects.toMatchObject({ code: 'P2003' });
    await expect(
      prisma.settlement.create({ data: { ...settlementData(data), toId: other.ownerMember.id } }),
    ).rejects.toMatchObject({ code: 'P2003' });
  });

  it('rejects a settlement with yourself', async () => {
    await expect(
      prisma.settlement.create({ data: { ...settlementData(data), toId: data.otherMember.id } }),
    ).rejects.toThrow('settlements_members_check');
  });

  it('accepts an idempotency key once per group and user', async () => {
    const expense = expenseData(data);
    await prisma.expense.create({ data: expense });

    await expect(prisma.expense.create({ data: expense })).rejects.toMatchObject({ code: 'P2002' });
  });

  it('rolls back an expense when one of its splits is invalid', async () => {
    const expense = expenseData(data);
    const split = { memberId: data.ownerMember.id, amountMinor: 500n };

    await expect(
      prisma.expense.create({ data: { ...expense, splits: { create: [split, split] } } }),
    ).rejects.toMatchObject({ code: 'P2002' });
    await expect(
      prisma.expense.count({ where: { idempotencyKey: expense.idempotencyKey } }),
    ).resolves.toBe(0);
  });

  it('keeps financial history when related records are deleted', async () => {
    await prisma.settlement.create({ data: settlementData(data) });

    await expect(prisma.group.delete({ where: { id: data.group.id } })).rejects.toThrow();
    await expect(prisma.user.delete({ where: { id: data.owner.id } })).rejects.toThrow();
    await expect(
      prisma.groupMember.delete({ where: { id: data.otherMember.id } }),
    ).rejects.toThrow();
  });

  it('deletes sessions together with their user', async () => {
    const user = await createUser();
    await prisma.authSession.create({
      data: {
        userId: user.id,
        refreshTokenHash: randomUUID().replaceAll('-', '').repeat(2),
        expiresAt: new Date(),
      },
    });
    await prisma.user.delete({ where: { id: user.id } });

    await expect(prisma.authSession.count({ where: { userId: user.id } })).resolves.toBe(0);
  });
});
