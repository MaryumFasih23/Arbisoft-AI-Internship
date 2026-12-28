import { formatMoney, parseDecimal, toDecimal, type Currency } from '../../lib/money';

export type SplitType = 'EQUAL' | 'EXACT' | 'PERCENTAGE';

const FULL_PERCENTAGE = 10_000n;

// The same calculation as in the API, which makes the final decision. Both are tested with the
// cases in test-cases/divide.json.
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

interface SplitForm {
  total: bigint | undefined;
  splitType: SplitType;
  memberIds: string[];
  entries: Record<string, string>;
  currency: Currency;
}

interface SplitPreview {
  participants: object[];
  // Empty until the shares can be calculated.
  amounts: Map<string, bigint>;
  problem?: string;
}

const sum = (values: bigint[]) => values.reduce((total, value) => total + value, 0n);

function difference(missing: bigint, format: (value: bigint) => string) {
  if (missing > 0n) return `${format(missing)} left to assign.`;
  if (missing < 0n) return `${format(-missing)} too much assigned.`;
  return undefined;
}

// Turns the form into the participants of the request and a preview of every share.
export function previewSplit(form: SplitForm): SplitPreview {
  const { total, splitType, entries, currency } = form;
  // The API uses this order too when it hands out remaining units.
  const memberIds = form.memberIds.toSorted();
  const none = new Map<string, bigint>();
  const byMember = (amounts: bigint[]) => new Map(memberIds.map((id, i) => [id, amounts[i]!]));

  if (memberIds.length === 0) {
    return { participants: [], amounts: none, problem: 'Choose at least one participant.' };
  }
  if (splitType === 'EQUAL') {
    return {
      participants: memberIds.map((memberId) => ({ memberId })),
      amounts:
        total === undefined
          ? none
          : byMember(
              divide(
                total,
                memberIds.map(() => 1),
              ),
            ),
    };
  }

  const digits = splitType === 'EXACT' ? currency.minorDigits : 2;
  const values = memberIds.map((id) => parseDecimal(entries[id] || '0', digits));
  if (!values.every((value) => value !== undefined)) {
    const problem = `Enter a valid ${splitType === 'EXACT' ? 'amount' : 'percentage'} for each participant.`;
    return { participants: [], amounts: none, problem };
  }

  if (splitType === 'EXACT') {
    return {
      participants: memberIds.map((memberId, i) => ({ memberId, amountMinor: `${values[i]}` })),
      amounts: byMember(values),
      problem:
        total === undefined
          ? undefined
          : difference(total - sum(values), (value) => formatMoney(value, currency)),
    };
  }

  const problem = difference(FULL_PERCENTAGE - sum(values), (value) => `${toDecimal(value, 2)}%`);
  const weights = values.map(Number);
  return {
    participants: memberIds.map((memberId, i) => ({ memberId, basisPoints: weights[i] })),
    amounts: problem || total === undefined ? none : byMember(divide(total, weights)),
    problem,
  };
}
