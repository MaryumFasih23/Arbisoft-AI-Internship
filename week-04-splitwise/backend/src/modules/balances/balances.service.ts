import type { Prisma } from '../../generated/prisma/client';
import { conflict } from '../../lib/errors';

const unavailable = (subject: string) =>
  conflict(
    'BALANCE_CHECK_UNAVAILABLE',
    `This ${subject} has expenses or settlements, and balances cannot be checked yet.`,
  );

// Balances are not calculated yet. Without financial records a balance is certainly zero, so only
// that case is allowed. Replace both checks with real balances when expenses are added.
export async function requireSettledMember(tx: Prisma.TransactionClient, memberId: string) {
  const record =
    (await tx.expense.findFirst({
      where: { voidedAt: null, OR: [{ payerId: memberId }, { splits: { some: { memberId } } }] },
      select: { id: true },
    })) ??
    (await tx.settlement.findFirst({
      where: { voidedAt: null, OR: [{ fromId: memberId }, { toId: memberId }] },
      select: { id: true },
    }));
  if (record) throw unavailable('member');
}

export async function requireSettledGroup(tx: Prisma.TransactionClient, groupId: string) {
  const where = { groupId, voidedAt: null };
  const record =
    (await tx.expense.findFirst({ where, select: { id: true } })) ??
    (await tx.settlement.findFirst({ where, select: { id: true } }));
  if (record) throw unavailable('group');
}
