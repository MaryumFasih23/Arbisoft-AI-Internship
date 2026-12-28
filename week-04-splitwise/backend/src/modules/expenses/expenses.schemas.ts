import { z } from 'zod';
import {
  noteSchema,
  minorAmountSchema,
  pastDaySchema,
  positiveAmountSchema,
} from '../../lib/money';
import { pageSchema } from '../../lib/pagination';

export const categories = [
  'Food',
  'Groceries',
  'Housing',
  'Utilities',
  'Transport',
  'Travel',
  'Shopping',
  'Entertainment',
  'Health',
  'Other',
] as const;

const memberId = z.uuid('Choose a member.');

// Sorted by ID, so that the same participants always produce the same shares.
const participants = <Item extends { memberId: string }>(item: z.ZodType<Item>) =>
  z
    .array(item)
    .min(1, 'Choose at least one participant.')
    .max(500, 'An expense can have at most 500 participants.')
    .refine(
      (list) => new Set(list.map(({ memberId }) => memberId)).size === list.length,
      'Each participant can be listed only once.',
    )
    .transform((list) => list.toSorted((a, b) => (a.memberId < b.memberId ? -1 : 1)));

const splitSchema = z.discriminatedUnion('splitType', [
  z.object({ splitType: z.literal('EQUAL'), participants: participants(z.object({ memberId })) }),
  z.object({
    splitType: z.literal('EXACT'),
    participants: participants(z.object({ memberId, amountMinor: minorAmountSchema })),
  }),
  z.object({
    splitType: z.literal('PERCENTAGE'),
    participants: participants(z.object({ memberId, basisPoints: z.int().min(0).max(10_000) })),
  }),
]);

const detailsSchema = z.object({
  description: z
    .string('Enter a description.')
    .trim()
    .min(1, 'Enter a description.')
    .max(255, 'Use at most 255 characters.'),
  amountMinor: positiveAmountSchema,
  category: z.enum(categories, 'Choose a category.'),
  expenseDate: pastDaySchema,
  note: noteSchema,
  payerId: memberId,
});

export const expenseSchema = detailsSchema.and(splitSchema);

// The version the user was looking at. Changes to a newer version are refused.
export const versionSchema = z.object({ version: z.coerce.number().int().min(1) });

export const expenseParams = z.object({ expenseId: z.uuid() });

export const listExpensesSchema = pageSchema
  .extend({
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    category: z.enum(categories).optional(),
  })
  .refine(({ from, to }) => !from || !to || from <= to, {
    path: ['to'],
    message: 'The end date must not be before the start date.',
  });

export type SplitInput = z.infer<typeof splitSchema>;
export type ExpenseInput = z.infer<typeof expenseSchema>;
export type ListExpensesQuery = z.infer<typeof listExpensesSchema>;
