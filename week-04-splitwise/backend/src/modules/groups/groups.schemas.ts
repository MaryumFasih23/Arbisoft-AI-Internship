import { z } from 'zod';
import { pageSchema } from '../../lib/pagination';

const currencies = new Set(Intl.supportedValuesOf('currency'));

const nameSchema = z
  .string('Enter a group name.')
  .trim()
  .min(1, 'Enter a group name.')
  .max(100, 'Use at most 100 characters.');

export const createGroupSchema = z.object({
  name: nameSchema,
  currency: z
    .string('Choose a currency.')
    .refine((code) => currencies.has(code), 'Choose a currency from the list.'),
});

// Strict, so that trying to change the currency fails instead of being ignored.
export const renameGroupSchema = z.strictObject({ name: nameSchema });

export const transferOwnerSchema = z.object({ memberId: z.uuid('Choose a member.') });

export const groupParams = z.object({ groupId: z.uuid() });
export const memberParams = z.object({ groupId: z.uuid(), memberId: z.uuid() });

export const listGroupsSchema = pageSchema.extend({
  archived: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});

export type CreateGroupInput = z.infer<typeof createGroupSchema>;
export type ListGroupsQuery = z.infer<typeof listGroupsSchema>;
