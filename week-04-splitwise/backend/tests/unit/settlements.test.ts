import type { MemberBalance } from '../../src/modules/balances/balances.service';
import { settlementSchema } from '../../src/modules/settlements/settlements.schemas';
import { requireOutstanding } from '../../src/modules/settlements/settlements.service';

const member = (memberId: string, net: bigint, isActive = true) =>
  ({ memberId, net, isActive }) as MemberBalance;

const balances = [
  member('debtor', -1_000n),
  member('small', -100n),
  member('creditor', 900n),
  member('receiver', 200n),
  member('settled', 0n),
  member('left', 0n, false),
];

const check = (fromId: string, toId: string, amountMinor: bigint) => () =>
  requireOutstanding(balances, { fromId, toId, amountMinor, paidAt: new Date(), note: null });

describe('requireOutstanding', () => {
  it.each([
    ['a partial repayment', 'debtor', 'creditor', 1n],
    ['everything the receiver is owed', 'debtor', 'creditor', 900n],
    ['everything the sender owes', 'small', 'creditor', 100n],
  ])('allows %s', (_name, from, to, amount) => {
    expect(check(from, to, amount)).not.toThrow();
  });

  it.each([
    ['more than the receiver is owed', 'debtor', 'creditor', 901n, 'larger'],
    ['more than the sender owes', 'small', 'creditor', 101n, 'larger'],
    ['a sender who owes nothing', 'receiver', 'creditor', 1n, 'must owe money'],
    ['a receiver who is owed nothing', 'debtor', 'settled', 1n, 'must be owed money'],
    ['a former member', 'left', 'creditor', 1n, 'members of this group'],
    ['an unknown member', 'debtor', 'other', 1n, 'members of this group'],
  ])('refuses %s', (_name, from, to, amount, message) => {
    expect(check(from, to, amount)).toThrow(message);
  });
});

describe('settlement validation', () => {
  const a = '019b0000-0000-7000-8000-00000000000a';
  const b = '019b0000-0000-7000-8000-00000000000b';
  const valid = { fromId: a, toId: b, amountMinor: '500', paidAt: '2026-01-15' };

  it('accepts a repayment without a note', () => {
    expect(settlementSchema.parse(valid)).toMatchObject({ amountMinor: 500n, note: null });
  });

  it.each([
    [{ toId: a }, 'toId'],
    [{ amountMinor: '0' }, 'amountMinor'],
    [{ amountMinor: '-500' }, 'amountMinor'],
    [{ amountMinor: '9'.repeat(20) }, 'amountMinor'],
    [{ paidAt: '2999-01-01' }, 'paidAt'],
    [{ note: 'x'.repeat(1_001) }, 'note'],
  ])('rejects %j', (change, field) => {
    const { error } = settlementSchema.safeParse({ ...valid, ...change });
    expect(error?.issues.map(({ path }) => path.join('.'))).toContain(field);
  });
});
