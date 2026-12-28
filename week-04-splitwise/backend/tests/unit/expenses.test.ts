import cases from '../../../test-cases/divide.json';
import { minorDigits } from '../../src/lib/currency';
import { MAX_AMOUNT } from '../../src/lib/money';
import { expenseSchema } from '../../src/modules/expenses/expenses.schemas';
import { calculateShares, divide } from '../../src/modules/expenses/split';

const a = '019b0000-0000-7000-8000-00000000000a';
const b = '019b0000-0000-7000-8000-00000000000b';
const c = '019b0000-0000-7000-8000-00000000000c';

const sum = (amounts: bigint[]) => amounts.reduce((total, amount) => total + amount, 0n);

describe('divide', () => {
  // The frontend preview is tested with the same cases.
  it.each(cases)('handles $name', ({ total, weights, parts }) => {
    expect(divide(BigInt(total), weights).map(String)).toEqual(parts);
  });

  it('always adds up to the total', () => {
    for (let people = 1; people <= 40; people += 1) {
      for (let total = 1n; total <= 200n; total += 7n) {
        const weights = Array.from({ length: people }, (_, index) => (index * 37) % 11);
        weights[0]! += 1;
        const parts = divide(total, weights);
        expect(sum(parts)).toBe(total);
        expect(parts.every((part) => part >= 0n)).toBe(true);
      }
    }
  });
});

describe('calculateShares', () => {
  it('splits equally', () => {
    const participants = [a, b, c].map((memberId) => ({ memberId }));

    expect(calculateShares(1_000n, { splitType: 'EQUAL', participants })).toEqual([
      { memberId: a, amountMinor: 334n, percentageBasisPoints: null },
      { memberId: b, amountMinor: 333n, percentageBasisPoints: null },
      { memberId: c, amountMinor: 333n, percentageBasisPoints: null },
    ]);
  });

  it('keeps exact shares, including zero', () => {
    const participants = [
      { memberId: a, amountMinor: 0n },
      { memberId: b, amountMinor: 1_000n },
    ];
    const shares = calculateShares(1_000n, { splitType: 'EXACT', participants });

    expect(shares.map(({ amountMinor }) => amountMinor)).toEqual([0n, 1_000n]);
  });

  it('keeps the percentages next to the calculated amounts', () => {
    const participants = [
      { memberId: a, basisPoints: 3_333 },
      { memberId: b, basisPoints: 6_667 },
    ];

    expect(calculateShares(1_000n, { splitType: 'PERCENTAGE', participants })).toEqual([
      { memberId: a, amountMinor: 333n, percentageBasisPoints: 3_333 },
      { memberId: b, amountMinor: 667n, percentageBasisPoints: 6_667 },
    ]);
  });

  it.each([999n, 1_001n])('rejects exact shares of 1000 for a total of %s', (total) => {
    const participants = [{ memberId: a, amountMinor: 1_000n }];

    expect(() => calculateShares(total, { splitType: 'EXACT', participants })).toThrow('add up');
  });

  it.each([9_999, 0])('rejects percentages that add up to %s basis points', (basisPoints) => {
    const participants = [{ memberId: a, basisPoints }];

    expect(() => calculateShares(100n, { splitType: 'PERCENTAGE', participants })).toThrow('100%');
  });
});

describe('expense validation', () => {
  const valid = {
    description: ' Dinner ',
    amountMinor: '1050',
    category: 'Food',
    expenseDate: '2026-01-15',
    payerId: a,
    splitType: 'EQUAL',
    participants: [{ memberId: b }, { memberId: a }],
  };
  const failingFields = (input: object) =>
    expenseSchema.safeParse(input).error?.issues.map(({ path }) => path.join('.')) ?? [];

  it('normalises the input and sorts the participants', () => {
    expect(expenseSchema.parse(valid)).toMatchObject({
      description: 'Dinner',
      amountMinor: 1_050n,
      note: null,
      expenseDate: new Date('2026-01-15'),
      participants: [{ memberId: a }, { memberId: b }],
    });
  });

  it.each(['0', '-5', '1.5', '1e3', '', 'NaN', ' 1', (MAX_AMOUNT + 1n).toString(), '9'.repeat(40)])(
    'rejects the amount "%s"',
    (amountMinor) => {
      expect(failingFields({ ...valid, amountMinor })).toContain('amountMinor');
    },
  );

  it('rejects JSON numbers, which may already have lost precision', () => {
    expect(failingFields({ ...valid, amountMinor: 1050 })).toEqual(['amountMinor']);
  });

  it('accepts the largest amount', () => {
    expect(failingFields({ ...valid, amountMinor: MAX_AMOUNT.toString() })).toEqual([]);
  });

  it.each([
    ['no participants', []],
    ['duplicate participants', [{ memberId: a }, { memberId: a }]],
  ])('rejects %s', (_name, participants) => {
    expect(failingFields({ ...valid, participants })).toEqual(['participants']);
  });

  it.each(['1999-12-31', '2026-02-30', '2999-01-01', 'today'])('rejects the date %s', (day) => {
    expect(failingFields({ ...valid, expenseDate: day })).toContain('expenseDate');
  });

  it('rejects unknown categories and split types', () => {
    expect(failingFields({ ...valid, category: 'Bribes' })).toEqual(['category']);
    expect(failingFields({ ...valid, splitType: 'RANDOM' })).toEqual(['splitType']);
  });
});

describe('minorDigits', () => {
  it.each([
    ['PKR', 2],
    ['USD', 2],
    ['JPY', 0],
    ['KWD', 3],
  ])('knows the smallest unit of %s', (currency, digits) => {
    expect(minorDigits(currency)).toBe(digits);
  });
});
