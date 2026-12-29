import { z } from 'zod';

export const dateRangeFields = { from: z.iso.date().optional(), to: z.iso.date().optional() };

export interface DateRange {
  from?: string;
  to?: string;
}

export const isValidRange = ({ from, to }: DateRange) => !from || !to || from <= to;

export const invalidRange = {
  path: ['to'],
  message: 'The end date must not be before the start date.',
};

export const dateRangeSchema = z.object(dateRangeFields).refine(isValidRange, invalidRange);
