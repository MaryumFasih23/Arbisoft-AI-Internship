import { isDeepStrictEqual } from 'node:util';
import type { Group, Prisma } from '../../generated/prisma/client';
import { conflict, forbidden, notFound, AppError } from '../../lib/errors';
import { requireSameRequest, type Attempt } from '../../lib/idempotency';
import { toDay } from '../../lib/money';
import { toPage } from '../../lib/pagination';
import { prisma } from '../../lib/prisma';
import { recordActivity } from '../activity/activity.service';
import { requireValidBalances } from '../balances/balances.service';
import { changeGroup, requireMember } from '../groups/group-access';
import type { ExpenseInput, ListExpensesQuery } from './expenses.schemas';
import { calculateShares } from './split';

type Database = Prisma.TransactionClient;

const memberName = { select: { id: true, user: { select: { displayName: true } } } } as const;

const details = {
  payer: memberName,
  creator: { select: { displayName: true } },
  splits: { include: { member: memberName }, orderBy: { memberId: 'asc' } },
} satisfies Prisma.ExpenseInclude;

type ExpenseDetails = Prisma.ExpenseGetPayload<{ include: typeof details }>;

const toMember = ({ id, user }: ExpenseDetails['payer']) => ({ id, displayName: user.displayName });

function toExpense(expense: ExpenseDetails, group: Group, userId: string) {
  const mayChange = expense.createdBy === userId || group.ownerId === userId;
  return {
    id: expense.id,
    description: expense.description,
    amountMinor: expense.amountMinor.toString(),
    category: expense.category,
    expenseDate: toDay(expense.expenseDate),
    note: expense.note,
    splitType: expense.splitType,
    version: expense.version,
    voidedAt: expense.voidedAt,
    createdAt: expense.createdAt,
    creatorName: expense.creator.displayName,
    payer: toMember(expense.payer),
    shares: expense.splits.map(({ member, amountMinor, percentageBasisPoints }) => ({
      member: toMember(member),
      amountMinor: amountMinor.toString(),
      basisPoints: percentageBasisPoints,
    })),
    canChange: mayChange && !expense.voidedAt && !group.archivedAt,
  };
}

// The values kept in the activity history.
const toSnapshot = (expense: ExpenseDetails) => ({
  description: expense.description,
  amountMinor: expense.amountMinor.toString(),
  category: expense.category,
  expenseDate: toDay(expense.expenseDate),
  note: expense.note,
  payerId: expense.payerId,
  payer: expense.payer.user.displayName,
  splitType: expense.splitType,
  shares: expense.splits.map(({ member, amountMinor, percentageBasisPoints }) => ({
    memberId: member.id,
    name: member.user.displayName,
    amountMinor: amountMinor.toString(),
    basisPoints: percentageBasisPoints,
  })),
});

export async function listExpenses(groupId: string, userId: string, query: ListExpensesQuery) {
  const { from, to, category, cursor, limit } = query;
  const { id: ownMemberId } = await requireMember(groupId, userId);
  const rows = await prisma.expense.findMany({
    where: {
      groupId,
      category,
      expenseDate: { gte: from && new Date(from), lte: to && new Date(to) },
    },
    select: {
      id: true,
      description: true,
      amountMinor: true,
      category: true,
      expenseDate: true,
      voidedAt: true,
      payer: memberName,
      splits: { where: { memberId: ownMemberId }, select: { amountMinor: true } },
    },
    orderBy: [{ expenseDate: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(cursor && { cursor: { id: cursor }, skip: 1 }),
  });

  return toPage(rows, query, ({ splits, payer, amountMinor, expenseDate, ...expense }) => ({
    ...expense,
    amountMinor: amountMinor.toString(),
    expenseDate: toDay(expenseDate),
    payer: toMember(payer),
    yourShareMinor: (splits[0]?.amountMinor ?? 0n).toString(),
  }));
}

const expenseNotFound = () => notFound('This expense was not found.');

async function findGroupId(expenseId: string) {
  const expense = await prisma.expense.findUnique({
    where: { id: expenseId },
    select: { groupId: true },
  });
  if (!expense) throw expenseNotFound();
  return expense.groupId;
}

export async function getExpense(expenseId: string, userId: string) {
  const groupId = await findGroupId(expenseId);
  const { group } = await requireMember(groupId, userId);
  const expense = await prisma.expense.findUniqueOrThrow({
    where: { id: expenseId },
    include: details,
  });
  return toExpense(expense, group, userId);
}

// Everyone named in an expense must be an active member. Former members may only stay in an
// expense that already includes them.
async function requireParticipants(
  tx: Database,
  groupId: string,
  { payerId, participants }: ExpenseInput,
  existing?: ExpenseDetails,
) {
  const memberIds = new Set([payerId, ...participants.map(({ memberId }) => memberId)]);
  const alreadyIncluded = existing
    ? [existing.payerId, ...existing.splits.map(({ memberId }) => memberId)]
    : [];
  const count = await tx.groupMember.count({
    where: {
      groupId,
      id: { in: [...memberIds] },
      OR: [{ status: 'ACTIVE' }, { id: { in: alreadyIncluded } }],
    },
  });
  if (count !== memberIds.size) {
    const message = 'The payer and all participants must be members of this group.';
    throw new AppError(400, 'NOT_A_MEMBER', message, { participants: message });
  }
}

const toRow = ({
  description,
  amountMinor,
  category,
  expenseDate,
  note,
  payerId,
  splitType,
}: ExpenseInput) => ({
  description,
  amountMinor,
  category,
  expenseDate,
  note,
  payerId,
  splitType,
});

export function createExpense(
  groupId: string,
  userId: string,
  input: ExpenseInput,
  attempt: Attempt,
) {
  const shares = calculateShares(input.amountMinor, input);

  return changeGroup(groupId, userId, async (tx, { group }) => {
    const { idempotencyKey } = attempt;
    const saved = await tx.expense.findUnique({
      where: { groupId_createdBy_idempotencyKey: { groupId, createdBy: userId, idempotencyKey } },
      include: details,
    });
    if (saved) {
      requireSameRequest(saved, attempt);
      return { expense: toExpense(saved, group, userId), isNew: false };
    }

    await requireParticipants(tx, groupId, input);
    const expense = await tx.expense.create({
      data: {
        ...toRow(input),
        ...attempt,
        groupId,
        createdBy: userId,
        splits: { createMany: { data: shares } },
      },
      include: details,
    });
    await recordActivity(tx, {
      groupId,
      actorId: userId,
      entityType: 'expense',
      entityId: expense.id,
      action: 'created',
      afterData: toSnapshot(expense),
    });
    await requireValidBalances(tx, groupId);
    return { expense: toExpense(expense, group, userId), isNew: true };
  });
}

// Locks the group, then checks that the user may change the version they were looking at.
async function changeExpense<Result>(
  expenseId: string,
  userId: string,
  version: number,
  change: (tx: Database, expense: ExpenseDetails, group: Group) => Promise<Result>,
) {
  const groupId = await findGroupId(expenseId);
  return changeGroup(groupId, userId, async (tx, { group }) => {
    const expense = await tx.expense.findUniqueOrThrow({
      where: { id: expenseId },
      include: details,
    });
    if (expense.createdBy !== userId && group.ownerId !== userId) {
      throw forbidden('Only its creator or the group owner can change this expense.');
    }
    if (expense.voidedAt) throw conflict('EXPENSE_VOIDED', 'This expense was voided.');
    if (expense.version !== version) {
      throw conflict(
        'VERSION_CONFLICT',
        'Someone else changed this expense. Open it again to see the latest version.',
      );
    }
    return change(tx, expense, group);
  });
}

export function updateExpense(
  expenseId: string,
  userId: string,
  version: number,
  input: ExpenseInput,
) {
  const shares = calculateShares(input.amountMinor, input);

  return changeExpense(expenseId, userId, version, async (tx, before, group) => {
    const groupId = group.id;
    await requireParticipants(tx, groupId, input, before);
    await tx.expenseSplit.deleteMany({ where: { expenseId } });
    const after = await tx.expense.update({
      where: { id: expenseId },
      data: {
        ...toRow(input),
        version: { increment: 1 },
        splits: { createMany: { data: shares } },
      },
      include: details,
    });
    const beforeData = toSnapshot(before);
    const afterData = toSnapshot(after);
    if (!isDeepStrictEqual(beforeData, afterData)) {
      await recordActivity(tx, {
        groupId,
        actorId: userId,
        entityType: 'expense',
        entityId: expenseId,
        action: 'updated',
        beforeData,
        afterData,
      });
    }
    await requireValidBalances(tx, groupId);
    return toExpense(after, group, userId);
  });
}

export function voidExpense(expenseId: string, userId: string, version: number) {
  return changeExpense(expenseId, userId, version, async (tx, before, group) => {
    const expense = await tx.expense.update({
      where: { id: expenseId },
      data: { voidedAt: new Date(), version: { increment: 1 } },
      include: details,
    });
    await recordActivity(tx, {
      groupId: group.id,
      actorId: userId,
      entityType: 'expense',
      entityId: expenseId,
      action: 'voided',
      beforeData: toSnapshot(before),
    });
    await requireValidBalances(tx, group.id);
    return toExpense(expense, group, userId);
  });
}
