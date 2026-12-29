import { z } from 'zod';

// Large enough for real use. Sums of many such amounts still fit into a BIGINT column.
export const MAX_AMOUNT = 1_000_000_000_000n;

// Amounts travel as strings of minor units, because JSON numbers lose precision when they are large.
export const minorAmountSchema = z
  .string('Enter an amount.')
  .regex(/^\d{1,13}$/, 'Enter a valid amount.')
  .transform(BigInt)
  .refine((amount) => amount <= MAX_AMOUNT, 'This amount is too large.');

export const positiveAmountSchema = minorAmountSchema.refine(
  (amount) => amount > 0n,
  'Enter an amount above zero.',
);

export function toDecimal(minor: bigint, digits: number) {
  const text = minor.toString().padStart(digits + 1, '0');
  return digits === 0 ? text : `${text.slice(0, -digits)}.${text.slice(-digits)}`;
}

const DAY = 24 * 60 * 60 * 1000;

// Allows one day ahead of UTC, because it may already be tomorrow where the user lives.
export const pastDaySchema = z.iso
  .date('Enter a valid date.')
  .refine((day) => day >= '2000-01-01', 'Enter a date after 1999.')
  .refine((day) => Date.parse(day) <= Date.now() + DAY, 'The date cannot be in the future.')
  .transform((day) => new Date(day));

export const toDay = (date: Date) => date.toISOString().slice(0, 10);

export const noteSchema = z
  .string()
  .trim()
  .max(1000, 'Use at most 1000 characters.')
  .transform((note) => note || null)
  .nullable()
  .default(null);
