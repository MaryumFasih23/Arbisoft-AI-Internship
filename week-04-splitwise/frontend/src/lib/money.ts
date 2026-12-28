export interface Currency {
  currency: string;
  minorDigits: number;
}

export const MAX_AMOUNT = 1_000_000_000_000n;

// Amounts stay in whole minor units as BigInt. Only their text has a decimal point.
export function toDecimal(minor: bigint, digits: number) {
  const text = (minor < 0n ? -minor : minor).toString().padStart(digits + 1, '0');
  const sign = minor < 0n ? '-' : '';
  if (digits === 0) return sign + text;
  return `${sign}${text.slice(0, -digits)}.${text.slice(-digits)}`;
}

// Returns undefined for anything that is not a plain amount, for example "1.005" in PKR.
export function parseDecimal(text: string, digits: number) {
  const match = /^(\d{1,15})(?:\.(\d+))?$/.exec(text.trim());
  if (!match) return undefined;
  const [, whole = '', fraction = ''] = match;
  if (fraction.length > digits) return undefined;
  return BigInt(whole + fraction.padEnd(digits, '0'));
}

export function formatMoney(minor: string | bigint, { currency, minorDigits }: Currency) {
  const format = new Intl.NumberFormat('en', {
    style: 'currency',
    currency,
    minimumFractionDigits: minorDigits,
    maximumFractionDigits: minorDigits,
  });
  return format.format(toDecimal(BigInt(minor), minorDigits) as Intl.StringNumericLiteral);
}
