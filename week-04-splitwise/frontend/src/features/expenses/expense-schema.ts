import { z } from 'zod';
import { amountSchema, noteSchema } from '../../lib/form-schemas';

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
