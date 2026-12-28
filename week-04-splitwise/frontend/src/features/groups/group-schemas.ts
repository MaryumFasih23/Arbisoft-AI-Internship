import { z } from 'zod';

const nameSchema = z
  .string()
  .trim()
  .min(1, 'Enter a group name.')
  .max(100, 'Use at most 100 characters.');

export const createGroupSchema = z.object({
  name: nameSchema,
  currency: z.string().length(3, 'Choose a currency.'),
});

export const renameGroupSchema = z.object({ name: nameSchema });
