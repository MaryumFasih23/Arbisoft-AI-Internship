import type { Group, Prisma } from '../../generated/prisma/client';
import { AppError, conflict, forbidden, notFound } from '../../lib/errors';
import { requireSameRequest, type Attempt } from '../../lib/idempotency';
import { toDay } from '../../lib/money';
import { toPage, type Page } from '../../lib/pagination';
import { prisma } from '../../lib/prisma';
import { recordActivity } from '../activity/activity.service';
import {
  getMemberBalances,
  requireValidBalances,
  type MemberBalance,
} from '../balances/balances.service';
import { changeGroup, requireMember } from '../groups/group-access';
import type { SettlementInput } from './settlements.schemas';

const memberName = { select: { id: true, user: { select: { displayName: true } } } } as const;

const details = {
  from: memberName,
  to: memberName,
  creator: { select: { displayName: true } },
} satisfies Prisma.SettlementInclude;

type SettlementDetails = Prisma.SettlementGetPayload<{ include: typeof details }>;

const toMember = ({ id, user }: SettlementDetails['from']) => ({
  id,
  displayName: user.displayName,
});

function toSettlement(settlement: SettlementDetails, group: Group, userId: string) {
  const mayChange = settlement.createdBy === userId || group.ownerId === userId;
  return {
    id: settlement.id,
    from: toMember(settlement.from),
    to: toMember(settlement.to),
    amountMinor: settlement.amountMinor.toString(),
    paidAt: toDay(settlement.paidAt),
    note: settlement.note,
    creatorName: settlement.creator.displayName,
    createdAt: settlement.createdAt,
    voidedAt: settlement.voidedAt,
    canVoid: mayChange && !settlement.voidedAt && !group.archivedAt,
  };
}

// The values kept in the activity history.
const toSnapshot = (settlement: SettlementDetails) => ({
  from: settlement.from.user.displayName,
  to: settlement.to.user.displayName,
  amountMinor: settlement.amountMinor.toString(),
  paidAt: toDay(settlement.paidAt),
  note: settlement.note,
});

export async function listSettlements(groupId: string, userId: string, page: Page) {
  const { group } = await requireMember(groupId, userId);
  const { cursor, limit } = page;
  const rows = await prisma.settlement.findMany({
    where: { groupId },
    include: details,
    orderBy: [{ paidAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(cursor && { cursor: { id: cursor }, skip: 1 }),
  });
  return toPage(rows, page, (settlement) => toSettlement(settlement, group, userId));
}

// A repayment may settle a debt completely or in part, but never more than either side has open.
export function requireOutstanding(
  balances: MemberBalance[],
  { fromId, toId, amountMinor }: SettlementInput,
) {
  const findActive = (id: string) =>
    balances.find(({ memberId, isActive }) => memberId === id && isActive);
  const from = findActive(fromId);
  const to = findActive(toId);
  if (!from || !to) {
    throw new AppError(400, 'NOT_A_MEMBER', 'Both people must be members of this group.');
  }

  const debt = -from.net;
  const credit = to.net;
  if (debt <= 0n || credit <= 0n) {
    throw conflict(
      'NOTHING_TO_SETTLE',
      'The sender must owe money, and the receiver must be owed money.',
    );
  }
  if (amountMinor > (debt < credit ? debt : credit)) {
    throw conflict(
      'SETTLEMENT_TOO_LARGE',
      'The amount is larger than the outstanding balance. Check the current balances.',
    );
  }
}

export function createSettlement(
  groupId: string,
  userId: string,
  input: SettlementInput,
  attempt: Attempt,
) {
  // The group stays locked until the end, so parallel repayments see each other's effect.
  return changeGroup(groupId, userId, async (tx, { group }) => {
    const { idempotencyKey } = attempt;
    const saved = await tx.settlement.findUnique({
      where: { groupId_createdBy_idempotencyKey: { groupId, createdBy: userId, idempotencyKey } },
      include: details,
    });
    if (saved) {
      requireSameRequest(saved, attempt);
      return { settlement: toSettlement(saved, group, userId), isNew: false };
    }

    requireOutstanding(await getMemberBalances(tx, groupId), input);
    const settlement = await tx.settlement.create({
      data: { ...input, ...attempt, groupId, createdBy: userId },
      include: details,
    });
    await recordActivity(tx, {
      groupId,
      actorId: userId,
      entityType: 'settlement',
      entityId: settlement.id,
      action: 'created',
      afterData: toSnapshot(settlement),
    });
    await requireValidBalances(tx, groupId);
    return { settlement: toSettlement(settlement, group, userId), isNew: true };
  });
}

export async function voidSettlement(settlementId: string, userId: string) {
  const found = await prisma.settlement.findUnique({
    where: { id: settlementId },
    select: { groupId: true },
  });
  if (!found) throw notFound('This repayment was not found.');
  const { groupId } = found;

  return changeGroup(groupId, userId, async (tx, { group }) => {
    const settlement = await tx.settlement.findUniqueOrThrow({
      where: { id: settlementId },
      include: details,
    });
    if (settlement.createdBy !== userId && group.ownerId !== userId) {
      throw forbidden('Only its creator or the group owner can void this repayment.');
    }
    if (settlement.voidedAt) throw conflict('SETTLEMENT_VOIDED', 'This repayment was voided.');

    const voided = await tx.settlement.update({
      where: { id: settlementId },
      data: { voidedAt: new Date() },
      include: details,
    });
    await recordActivity(tx, {
      groupId,
      actorId: userId,
      entityType: 'settlement',
      entityId: settlementId,
      action: 'voided',
      beforeData: toSnapshot(settlement),
    });
    await requireValidBalances(tx, groupId);
    return toSettlement(voided, group, userId);
  });
}
