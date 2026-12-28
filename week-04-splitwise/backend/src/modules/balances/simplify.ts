import { MaxHeap } from '../../lib/max-heap';

export interface NetBalance {
  memberId: string;
  net: bigint;
}

export interface Repayment {
  fromId: string;
  toId: string;
  amountMinor: bigint;
}

interface Open {
  memberId: string;
  amount: bigint;
}

// Larger amounts first. The ID makes the result the same every time when amounts are equal.
const isBefore = (a: Open, b: Open) =>
  a.amount === b.amount ? a.memberId < b.memberId : a.amount > b.amount;

// Greedy: the largest debt is always matched with the largest credit. Every step settles at least
// one member, so n members need at most n - 1 repayments, found in O(n log n). This keeps every
// net balance, but it is not guaranteed to be the smallest possible number of repayments.
export function simplifyDebts(balances: NetBalance[]): Repayment[] {
  const debtors = new MaxHeap(isBefore);
  const creditors = new MaxHeap(isBefore);
  for (const { memberId, net } of balances) {
    if (net < 0n) debtors.push({ memberId, amount: -net });
    if (net > 0n) creditors.push({ memberId, amount: net });
  }

  const repayments: Repayment[] = [];
  let debtor = debtors.pop();
  let creditor = creditors.pop();
  while (debtor && creditor) {
    const amount = debtor.amount < creditor.amount ? debtor.amount : creditor.amount;
    repayments.push({ fromId: debtor.memberId, toId: creditor.memberId, amountMinor: amount });

    debtor.amount -= amount;
    creditor.amount -= amount;
    if (debtor.amount > 0n) debtors.push(debtor);
    if (creditor.amount > 0n) creditors.push(creditor);
    debtor = debtors.pop();
    creditor = creditors.pop();
  }
  return repayments;
}
