import cases from '../../../../test-cases/divide.json';
import { divide, previewSplit, type SplitType } from './split';

const currency = { currency: 'PKR', minorDigits: 2 };

const preview = (splitType: SplitType, entries: Record<string, string>, total?: bigint) => {
  const result = previewSplit({
    total,
    splitType,
    memberIds: ['c', 'a', 'b'],
    entries,
    currency,
  });
  return { ...result, problem: result.problem?.replace(/\s/g, ' ') };
};

describe('divide', () => {
  // The API is tested with the same cases.
  it.each(cases)('handles $name', ({ total, weights, parts }) => {
    expect(divide(BigInt(total), weights).map(String)).toEqual(parts);
  });
});

describe('previewSplit', () => {
  it('splits equally in the order of the member IDs', () => {
    expect(preview('EQUAL', {}, 1_000n)).toEqual({
      participants: [{ memberId: 'a' }, { memberId: 'b' }, { memberId: 'c' }],
      amounts: new Map([
        ['a', 334n],
        ['b', 333n],
        ['c', 333n],
      ]),
      problem: undefined,
    });
  });

  it('shows no shares before there is an amount', () => {
    expect(preview('EQUAL', {}).amounts.size).toBe(0);
  });

  it('requires a participant', () => {
    const result = previewSplit({
      total: 1n,
      splitType: 'EQUAL',
      memberIds: [],
      entries: {},
      currency,
    });
    expect(result.problem).toBe('Choose at least one participant.');
  });

  it.each([
    [{ a: '5', b: '3' }, 'PKR 2.00 left to assign.'],
    [{ a: '5', b: '5.01' }, 'PKR 0.01 too much assigned.'],
    [{ a: 'x' }, 'Enter a valid amount for each participant.'],
    [{ a: '5', b: '3', c: '2' }, undefined],
  ])('checks the exact amounts %j', (entries, problem) => {
    expect(preview('EXACT', entries, 1_000n).problem).toBe(problem);
  });

  it.each([
    [{ a: '50', b: '37.5' }, '12.50% left to assign.'],
    [{ a: '101' }, '1.00% too much assigned.'],
    [{ a: '33.333' }, 'Enter a valid percentage for each participant.'],
  ])('checks the percentages %j', (entries, problem) => {
    expect(preview('PERCENTAGE', entries, 1_000n)).toMatchObject({ problem, amounts: new Map() });
  });

  it('turns percentages into basis points and amounts', () => {
    const { participants, amounts } = preview('PERCENTAGE', { a: '33.33', b: '66.67' }, 100n);

    expect(participants).toEqual([
      { memberId: 'a', basisPoints: 3_333 },
      { memberId: 'b', basisPoints: 6_667 },
      { memberId: 'c', basisPoints: 0 },
    ]);
    expect([...amounts.values()]).toEqual([33n, 67n, 0n]);
  });
});
