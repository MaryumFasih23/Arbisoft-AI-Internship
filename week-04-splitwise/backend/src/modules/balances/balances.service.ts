import type { Prisma } from '../../generated/prisma/client';
import { minorDigits } from '../../lib/currency';
import { conflict } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { requireMember } from '../groups/group-access';
import { simplifyDebts } from './simplify';

type Database = Prisma.TransactionClient;

export interface MemberBalance {
  memberId: string;
  userId: string;
  displayName: string;
  isActive: boolean;
  paid: bigint;
  share: bigint;
  sent: bigint;
  received: bigint;
  net: bigint;
}

type BalanceRow = Omit<MemberBalance, 'paid' | 'share' | 'sent' | 'received' | 'net'> &
  Record<'paid' | 'share' | 'sent' | 'received', string>;

export const calculateNet = ({
  paid,
  share,
  sent,
  received,
}: Pick<MemberBalance, 'paid' | 'share' | 'sent' | 'received'>) => paid - share + sent - received;

// Adds up the records of a group in one query, so all four sums describe the same moment.
// Sums are read as text, because they can be too large for a JavaScript number.
export async function getMemberBalances(db: Database, groupId: string): Promise<MemberBalance[]> {
  const rows = await db.$queryRaw<BalanceRow[]>`
    SELECT m.id AS "memberId", m.user_id AS "userId", u.display_name AS "displayName",
      m.status = 'active' AS "isActive",
      COALESCE(paid.total, 0)::text AS paid,
      COALESCE(shares.total, 0)::text AS share,
      COALESCE(sent.total, 0)::text AS sent,
      COALESCE(received.total, 0)::text AS received
    FROM group_members m
    JOIN users u ON u.id = m.user_id
    LEFT JOIN (
      SELECT payer_id, SUM(amount_minor) AS total FROM expenses
      WHERE group_id = ${groupId}::uuid AND voided_at IS NULL
      GROUP BY payer_id
    ) paid ON paid.payer_id = m.id
    LEFT JOIN (
      SELECT s.member_id, SUM(s.amount_minor) AS total
      FROM expense_splits s JOIN expenses e ON e.id = s.expense_id
      WHERE e.group_id = ${groupId}::uuid AND e.voided_at IS NULL
      GROUP BY s.member_id
    ) shares ON shares.member_id = m.id
    LEFT JOIN (
      SELECT from_id, SUM(amount_minor) AS total FROM settlements
      WHERE group_id = ${groupId}::uuid AND voided_at IS NULL
      GROUP BY from_id
    ) sent ON sent.from_id = m.id
    LEFT JOIN (
      SELECT to_id, SUM(amount_minor) AS total FROM settlements
      WHERE group_id = ${groupId}::uuid AND voided_at IS NULL
      GROUP BY to_id
    ) received ON received.to_id = m.id
    WHERE m.group_id = ${groupId}::uuid
    ORDER BY m.id`;

  return rows.map((row) => {
    const sums = {
      paid: BigInt(row.paid),
      share: BigInt(row.share),
      sent: BigInt(row.sent),
      received: BigInt(row.received),
    };
    return { ...row, ...sums, net: calculateNet(sums) };
  });
}

export async function getGroupBalances(groupId: string, userId: string) {
  await requireMember(groupId, userId);
  const balances = await getMemberBalances(prisma, groupId);

  return {
    // Former members always have a balance of zero.
    members: balances
      .filter(({ isActive }) => isActive)
      .map((member) => ({
        id: member.memberId,
        displayName: member.displayName,
        isYou: member.userId === userId,
        paidMinor: member.paid.toString(),
        shareMinor: member.share.toString(),
        sentMinor: member.sent.toString(),
        receivedMinor: member.received.toString(),
        netMinor: member.net.toString(),
      })),
    repayments: simplifyDebts(balances).map(({ amountMinor, ...repayment }) => ({
      ...repayment,
      amountMinor: amountMinor.toString(),
    })),
  };
}

// What the user owes and is owed in every group, and in total for each currency.
export async function getUserBalances(userId: string) {
  const rows = await prisma.$queryRaw<{ groupId: string; currency: string; net: string }[]>`
    SELECT g.id AS "groupId", g.currency,
      (COALESCE((SELECT SUM(amount_minor) FROM expenses
        WHERE payer_id = m.id AND voided_at IS NULL), 0)
      - COALESCE((SELECT SUM(s.amount_minor) FROM expense_splits s
        JOIN expenses e ON e.id = s.expense_id
        WHERE s.member_id = m.id AND e.voided_at IS NULL), 0)
      + COALESCE((SELECT SUM(amount_minor) FROM settlements
        WHERE from_id = m.id AND voided_at IS NULL), 0)
      - COALESCE((SELECT SUM(amount_minor) FROM settlements
        WHERE to_id = m.id AND voided_at IS NULL), 0))::text AS net
    FROM group_members m JOIN groups g ON g.id = m.group_id
    WHERE m.user_id = ${userId}::uuid AND m.status = 'active'
    ORDER BY g.currency`;

  const totals = new Map<string, { owed: bigint; owes: bigint }>();
  for (const { currency, net } of rows) {
    const total = totals.get(currency) ?? { owed: 0n, owes: 0n };
    const amount = BigInt(net);
    if (amount > 0n) total.owed += amount;
    else total.owes -= amount;
    totals.set(currency, total);
  }

  return {
    items: Array.from(totals, ([currency, { owed, owes }]) => ({
      currency,
      minorDigits: minorDigits(currency),
      owedMinor: owed.toString(),
      owesMinor: owes.toString(),
      netMinor: (owed - owes).toString(),
    })),
    // The net balance by group ID.
    groups: Object.fromEntries(rows.map(({ groupId, net }) => [groupId, net])),
  };
}

// Runs after every financial change, inside its transaction. An error undoes the change.
export async function requireValidBalances(tx: Database, groupId: string) {
  const balances = await getMemberBalances(tx, groupId);
  if (balances.reduce((sum, { net }) => sum + net, 0n) !== 0n) {
    throw new Error(`The balances of group ${groupId} do not add up to zero.`);
  }
  if (balances.some(({ isActive, net }) => !isActive && net !== 0n)) {
    throw conflict(
      'FORMER_MEMBER_BALANCE',
      'This would change the balance of a person who has left the group.',
    );
  }
}

export async function requireSettledMember(tx: Database, groupId: string, memberId: string) {
  const balances = await getMemberBalances(tx, groupId);
  if (balances.some((balance) => balance.memberId === memberId && balance.net !== 0n)) {
    throw conflict('BALANCE_NOT_ZERO', 'The balance of this member must be zero first.');
  }
}

export async function requireSettledGroup(tx: Database, groupId: string) {
  const balances = await getMemberBalances(tx, groupId);
  if (balances.some(({ net }) => net !== 0n)) {
    throw conflict('BALANCE_NOT_ZERO', 'All balances must be zero before archiving the group.');
  }
}
