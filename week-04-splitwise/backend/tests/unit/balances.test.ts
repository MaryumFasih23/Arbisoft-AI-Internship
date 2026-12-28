import { MaxHeap } from '../../src/lib/max-heap';
import { calculateNet } from '../../src/modules/balances/balances.service';
import { simplifyDebts, type NetBalance } from '../../src/modules/balances/simplify';

const balances = (nets: Record<string, bigint>): NetBalance[] =>
  Object.entries(nets).map(([memberId, net]) => ({ memberId, net }));

// Applies the repayments and returns what is left of every balance.
function settle(before: NetBalance[], repayments = simplifyDebts(before)) {
  const after = new Map(before.map(({ memberId, net }) => [memberId, net]));
  for (const { fromId, toId, amountMinor } of repayments) {
    after.set(fromId, after.get(fromId)! + amountMinor);
    after.set(toId, after.get(toId)! - amountMinor);
  }
  return [...after.values()];
}

describe('calculateNet', () => {
  it.each([
    ['a payer who takes part', { paid: 3_000n, share: 1_000n, sent: 0n, received: 0n }, 2_000n],
    ['a participant', { paid: 0n, share: 1_000n, sent: 0n, received: 0n }, -1_000n],
    ['a partial repayment', { paid: 0n, share: 1_000n, sent: 400n, received: 0n }, -600n],
    ['a full repayment', { paid: 0n, share: 1_000n, sent: 1_000n, received: 0n }, 0n],
    ['a received repayment', { paid: 3_000n, share: 1_000n, sent: 0n, received: 500n }, 1_500n],
    ['no records', { paid: 0n, share: 0n, sent: 0n, received: 0n }, 0n],
    [
      'sums above the range of numbers',
      { paid: 9_007_199_254_740_993n, share: 1n, sent: 0n, received: 0n },
      9_007_199_254_740_992n,
    ],
  ])('handles %s', (_name, sums, net) => {
    expect(calculateNet(sums)).toBe(net);
  });
});

describe('simplifyDebts', () => {
  it('replaces a chain of debts with one repayment', () => {
    // A owes B 500 and B owes C 500.
    expect(simplifyDebts(balances({ a: -500n, b: 0n, c: 500n }))).toEqual([
      { fromId: 'a', toId: 'c', amountMinor: 500n },
    ]);
  });

  it('splits a debt between several creditors, largest first', () => {
    expect(simplifyDebts(balances({ a: -1_000n, b: 300n, c: 700n }))).toEqual([
      { fromId: 'a', toId: 'c', amountMinor: 700n },
      { fromId: 'a', toId: 'b', amountMinor: 300n },
    ]);
  });

  it('suggests nothing when everyone is settled', () => {
    expect(simplifyDebts([])).toEqual([]);
    expect(simplifyDebts(balances({ a: 0n, b: 0n }))).toEqual([]);
  });

  it('gives the same result for any order of members', () => {
    const members = balances({ a: -100n, b: -100n, c: 100n, d: 100n });

    expect(simplifyDebts(members.toReversed())).toEqual(simplifyDebts(members));
  });

  it('does not change the balances it receives', () => {
    const members = balances({ a: -100n, b: 100n });
    simplifyDebts(members);

    expect(members).toEqual(balances({ a: -100n, b: 100n }));
  });

  it('settles everyone with fewer repayments than members', () => {
    for (let size = 2; size <= 60; size += 1) {
      const members = Array.from({ length: size }, (_, index) => ({
        memberId: `m${index}`,
        net: BigInt(((index + size) * 7_919) % 2_003) - 1_000n,
      }));
      members[0]!.net -= members.reduce((sum, { net }) => sum + net, 0n);
      const repayments = simplifyDebts(members);

      expect(repayments.length).toBeLessThan(size);
      expect(repayments.every(({ amountMinor }) => amountMinor > 0n)).toBe(true);
      expect(settle(members, repayments).every((net) => net === 0n)).toBe(true);
    }
  });
});

describe('MaxHeap', () => {
  it('returns items from first to last while others are added', () => {
    const heap = new MaxHeap<number>((a, b) => a > b);
    [5, 1, 9, 9, 3].forEach((item) => heap.push(item));

    expect([heap.pop(), heap.pop()]).toEqual([9, 9]);
    heap.push(4);
    expect([heap.pop(), heap.pop(), heap.pop(), heap.pop(), heap.pop()]).toEqual([
      5,
      4,
      3,
      1,
      undefined,
    ]);
  });
});
