import { AppError } from '../../lib/errors';
import type { SplitInput } from './expenses.schemas';

export interface Share {
  memberId: string;
  amountMinor: bigint;
  percentageBasisPoints: number | null;
}

const FULL_PERCENTAGE = 10_000;

const invalidSplit = (message: string) =>
  new AppError(400, 'INVALID_SPLIT', message, { participants: message });

// Divides a total in proportion to the weights. The units lost by rounding down go to the largest
// fractions first and then by position, so the parts always add up and never depend on chance.
export function divide(total: bigint, weights: number[]) {
  const totalWeight = BigInt(weights.reduce((sum, weight) => sum + weight, 0));
  const parts = weights.map((weight, index) => {
    const product = total * BigInt(weight);
    return { index, amount: product / totalWeight, fraction: product % totalWeight };
  });

  const missing = total - parts.reduce((sum, { amount }) => sum + amount, 0n);
  const byFraction = [...parts].sort(
    (a, b) => Number(b.fraction - a.fraction) || a.index - b.index,
  );
  for (const part of byFraction.slice(0, Number(missing))) part.amount += 1n;
  return parts.map(({ amount }) => amount);
}

// Expects participants in a fixed order, which decides who gets the remaining units.
export function calculateShares(total: bigint, split: SplitInput): Share[] {
  switch (split.splitType) {
    case 'EQUAL': {
      const amounts = divide(
        total,
        split.participants.map(() => 1),
      );
      return split.participants.map(({ memberId }, index) => ({
        memberId,
        amountMinor: amounts[index]!,
        percentageBasisPoints: null,
      }));
    }
    case 'EXACT': {
      const sum = split.participants.reduce((acc, { amountMinor }) => acc + amountMinor, 0n);
      if (sum !== total) throw invalidSplit('The shares must add up to the amount.');
      return split.participants.map((share) => ({ ...share, percentageBasisPoints: null }));
    }
    case 'PERCENTAGE': {
      const weights = split.participants.map(({ basisPoints }) => basisPoints);
      if (weights.reduce((sum, weight) => sum + weight, 0) !== FULL_PERCENTAGE) {
        throw invalidSplit('The percentages must add up to 100%.');
      }
      const amounts = divide(total, weights);
      return split.participants.map(({ memberId, basisPoints }, index) => ({
        memberId,
        amountMinor: amounts[index]!,
        percentageBasisPoints: basisPoints,
      }));
    }
  }
}
