import { z } from 'zod';
import { MAX_AMOUNT, parseDecimal } from '../../lib/money';

// Checks an amount as typed and returns its minor units.
export const amountSchema = (minorDigits: number) =>
  z.string().transform((text, context) => {
    const amount = parseDecimal(text, minorDigits);
    const message =
      amount === undefined
        ? minorDigits === 0
          ? 'Enter a whole amount, for example 1200.'
          : `Enter an amount with at most ${minorDigits} decimals, for example 1200.50.`
        : amount === 0n
          ? 'Enter an amount above zero.'
          : amount > MAX_AMOUNT
            ? 'This amount is too large.'
            : undefined;
    if (amount === undefined || message) {
      context.addIssue({ code: 'custom', message });
      return z.NEVER;
    }
    return amount.toString();
  });

export const noteSchema = z.string().trim().max(1000, 'Use at most 1000 characters.');

export const expenseDetailsSchema = (minorDigits: number) =>
  z.object({
    description: z
      .string()
      .trim()
      .min(1, 'Enter a description.')
      .max(255, 'Use at most 255 characters.'),
    amountMinor: amountSchema(minorDigits),
    payerId: z.string().min(1, 'Choose who paid.'),
    category: z.string().min(1, 'Choose a category.'),
    expenseDate: z.string().min(1, 'Enter a date.'),
    note: noteSchema,
  });
