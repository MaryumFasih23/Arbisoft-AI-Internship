import { toCsvRow } from '../../src/lib/csv';
import { dateRangeSchema } from '../../src/lib/date-range';
import { toDecimal } from '../../src/lib/money';

describe('CSV rows', () => {
  it('quotes every value', () => {
    expect(toCsvRow(['Dinner, "late"', 'two\nlines', ''])).toBe(
      '"Dinner, ""late""","two\nlines",""\r\n',
    );
  });

  it.each(['=1+1', '+1', '-1', '@SUM(A1)', '\t=1', '\r=1', ' =HYPERLINK("http://x")'])(
    'turns the formula %j into text',
    (text) => {
      expect(toCsvRow([text]).startsWith(`"'`)).toBe(true);
    },
  );

  it('leaves other text and amounts unchanged', () => {
    expect(toCsvRow(['a=b', '10.50', '2026-01-15'])).toBe('"a=b","10.50","2026-01-15"\r\n');
  });
});

describe('report input and amounts', () => {
  it.each([
    [5n, 2, '0.05'],
    [123_456n, 2, '1234.56'],
    [1_234n, 3, '1.234'],
    [500n, 0, '500'],
    [9_007_199_254_740_993n, 2, '90071992547409.93'],
  ])('writes %s with %s decimals', (minor, digits, text) => {
    expect(toDecimal(minor, digits)).toBe(text);
  });

  it('accepts open and single-day ranges, but not reversed ones', () => {
    const isValid = (range: object) => dateRangeSchema.safeParse(range).success;

    expect(
      [{}, { from: '2026-01-01' }, { from: '2026-01-01', to: '2026-01-01' }].map(isValid),
    ).toEqual([true, true, true]);
    expect(isValid({ from: '2026-01-02', to: '2026-01-01' })).toBe(false);
    expect(isValid({ from: '2026-02-30' })).toBe(false);
  });
});
