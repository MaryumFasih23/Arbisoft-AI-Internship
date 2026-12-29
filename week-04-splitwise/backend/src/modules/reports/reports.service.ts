import { Prisma } from '../../generated/prisma/client';
import { toCsvRow } from '../../lib/csv';
import type { DateRange } from '../../lib/date-range';
import { minorDigits } from '../../lib/currency';
import { toDay, toDecimal } from '../../lib/money';
import { prisma } from '../../lib/prisma';
import { getMemberBalances } from '../balances/balances.service';
import { requireMember } from '../groups/group-access';

const EXPORT_BATCH = 500;

interface CategoryRow {
  category: string;
  total: string;
  count: number;
}

interface MemberRow {
  id: string;
  paid: string;
  share: string;
}

function activeExpenses(groupId: string, { from, to }: DateRange) {
  const conditions = [Prisma.sql`e.group_id = ${groupId}::uuid AND e.voided_at IS NULL`];
  if (from) conditions.push(Prisma.sql`e.expense_date >= ${from}::date`);
  if (to) conditions.push(Prisma.sql`e.expense_date <= ${to}::date`);
  return Prisma.join(conditions, ' AND ');
}

export async function getReport(groupId: string, userId: string, range: DateRange) {
  await requireMember(groupId, userId);
  const where = activeExpenses(groupId, range);

  // All queries read the same snapshot, so the totals always agree with each other.
  const [categories, members, balances] = await prisma.$transaction(
    async (tx) =>
      [
        await tx.$queryRaw<CategoryRow[]>`
        SELECT e.category, SUM(e.amount_minor)::text AS total, COUNT(*)::int AS count
        FROM expenses e WHERE ${where}
        GROUP BY e.category ORDER BY SUM(e.amount_minor) DESC, e.category`,
        await tx.$queryRaw<MemberRow[]>`
        SELECT id, SUM(paid)::text AS paid, SUM(share)::text AS share
        FROM (
          SELECT e.payer_id AS id, e.amount_minor AS paid, 0 AS share
          FROM expenses e WHERE ${where}
          UNION ALL
          SELECT s.member_id, 0, s.amount_minor
          FROM expense_splits s JOIN expenses e ON e.id = s.expense_id WHERE ${where}
        ) amounts
        GROUP BY id`,
        await getMemberBalances(tx, groupId),
      ] as const,
    { isolationLevel: 'RepeatableRead' },
  );

  const spending = new Map(members.map((member) => [member.id, member]));
  const sum = (values: string[]) => values.reduce((total, value) => total + BigInt(value), 0n);
  return {
    totalMinor: sum(categories.map(({ total }) => total)).toString(),
    expenseCount: categories.reduce((total, { count }) => total + count, 0),
    categories: categories.map(({ category, total, count }) => ({
      category,
      amountMinor: total,
      count,
    })),
    // Former members appear only when they took part in the selected period.
    members: balances
      .filter(({ memberId, isActive }) => isActive || spending.has(memberId))
      .map(({ memberId, displayName, isActive, userId: memberUserId, net }) => ({
        id: memberId,
        displayName,
        isActive,
        isYou: memberUserId === userId,
        paidMinor: spending.get(memberId)?.paid ?? '0',
        shareMinor: spending.get(memberId)?.share ?? '0',
        // The balance of today, which does not depend on the selected period.
        netMinor: net.toString(),
      })),
  };
}

const splitLabels = { EQUAL: 'Equal', EXACT: 'Exact amounts', PERCENTAGE: 'Percentages' };

const exportColumns = [
  'Date',
  'Description',
  'Category',
  'Paid by',
  'Amount',
  'Currency',
  'Split',
  'Shares',
  'Note',
];

// Reads the expenses in batches, so an export needs little memory whatever its size.
async function* exportRows(groupId: string, currency: string, { from, to }: DateRange) {
  const digits = minorDigits(currency);
  // Excel needs the byte order mark to recognise UTF-8.
  yield '\uFEFF' + toCsvRow(exportColumns);

  let last: { expenseDate: Date; id: string } | undefined;
  for (;;) {
    const expenses = await prisma.expense.findMany({
      where: {
        groupId,
        voidedAt: null,
        expenseDate: {
          gte: last?.expenseDate ?? (from && new Date(from)),
          lte: to && new Date(to),
        },
        ...(last && {
          OR: [{ expenseDate: { gt: last.expenseDate } }, { id: { gt: last.id } }],
        }),
      },
      include: {
        payer: { select: { user: { select: { displayName: true } } } },
        splits: {
          select: {
            amountMinor: true,
            member: { select: { user: { select: { displayName: true } } } },
          },
          orderBy: { memberId: 'asc' },
        },
      },
      orderBy: [{ expenseDate: 'asc' }, { id: 'asc' }],
      take: EXPORT_BATCH,
    });

    for (const expense of expenses) {
      yield toCsvRow([
        toDay(expense.expenseDate),
        expense.description,
        expense.category,
        expense.payer.user.displayName,
        toDecimal(expense.amountMinor, digits),
        currency,
        splitLabels[expense.splitType],
        expense.splits
          .map(({ member, amountMinor }) => {
            return `${member.user.displayName}: ${toDecimal(amountMinor, digits)}`;
          })
          .join('; '),
        expense.note ?? '',
      ]);
    }
    if (expenses.length < EXPORT_BATCH) return;
    last = expenses.at(-1);
  }
}

export async function exportExpenses(groupId: string, userId: string, range: DateRange) {
  const { group } = await requireMember(groupId, userId);
  return exportRows(groupId, group.currency, range);
}
