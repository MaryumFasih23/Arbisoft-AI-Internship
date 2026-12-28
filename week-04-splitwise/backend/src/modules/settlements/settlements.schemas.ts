import { z } from 'zod';
import { noteSchema, pastDaySchema, positiveAmountSchema } from '../../lib/money';

export const settlementSchema = z
  .object({
    fromId: z.uuid('Choose who paid.'),
    toId: z.uuid('Choose who received the money.'),
    amountMinor: positiveAmountSchema,
    paidAt: pastDaySchema,
    note: noteSchema,
  })
  .refine(({ fromId, toId }) => fromId !== toId, {
    path: ['toId'],
    message: 'The sender and the receiver must be different people.',
  });

export const settlementParams = z.object({ settlementId: z.uuid() });

export type SettlementInput = z.infer<typeof settlementSchema>;
