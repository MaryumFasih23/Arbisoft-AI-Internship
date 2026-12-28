import { formatMoney, parseDecimal, toDecimal } from './money';

describe('money', () => {
  it.each([
    ['12', 2, 1200n],
    ['12.5', 2, 1250n],
    [' 0.05 ', 2, 5n],
    ['1200', 0, 1200n],
    ['1.234', 3, 1234n],
    ['90071992547409.93', 2, 9007199254740993n],
  ])('reads "%s" with %s decimals', (text, digits, minor) => {
    expect(parseDecimal(text, digits)).toBe(minor);
  });

  it.each(['', '.5', '1.', '1.005', '-1', '1,000', '1e3', 'abc', '9'.repeat(16)])(
    'does not accept "%s"',
    (text) => {
      expect(parseDecimal(text, 2)).toBeUndefined();
    },
  );

  it('does not accept decimals in currencies without them', () => {
    expect(parseDecimal('1.5', 0)).toBeUndefined();
  });

  it('writes decimals', () => {
    expect(toDecimal(5n, 2)).toBe('0.05');
    expect(toDecimal(-1_250n, 2)).toBe('-12.50');
    expect(toDecimal(12n, 0)).toBe('12');
  });

  it('formats amounts exactly, even beyond the precision of numbers', () => {
    const format = (minor: string, currency: string, minorDigits: number) =>
      formatMoney(minor, { currency, minorDigits }).replace(/\s/g, ' ');

    expect(format('9007199254740993', 'PKR', 2)).toBe('PKR 90,071,992,547,409.93');
    expect(format('-1050', 'USD', 2)).toBe('-$10.50');
    expect(format('1500', 'KWD', 3)).toBe('KWD 1.500');
  });
});
