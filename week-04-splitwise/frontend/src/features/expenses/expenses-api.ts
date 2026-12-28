import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { usePages } from '../../lib/use-pages';
import { groupKey } from '../groups/groups-api';
import type { SplitType } from './split';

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
];

interface Person {
  id: string;
  displayName: string;
}

export interface ExpenseSummary {
  id: string;
  description: string;
  amountMinor: string;
  category: string;
  expenseDate: string;
  voidedAt: string | null;
  payer: Person;
  yourShareMinor: string;
}

export interface Expense extends Omit<ExpenseSummary, 'yourShareMinor'> {
  note: string | null;
  splitType: SplitType;
  version: number;
  createdAt: string;
  creatorName: string;
  shares: { member: Person; amountMinor: string; basisPoints: number | null }[];
  canChange: boolean;
}

export const useExpenses = (groupId: string, filters: Record<string, string>) => {
  const query = new URLSearchParams(filters).toString();
  return usePages<ExpenseSummary>(
    [...groupKey(groupId), 'expenses', filters],
    `/groups/${groupId}/expenses${query && `?${query}`}`,
  );
};

export const useExpense = (groupId: string, expenseId: string) =>
  useQuery({
    queryKey: [...groupKey(groupId), 'expense', expenseId],
    queryFn: ({ signal }) => api<Expense>(`/expenses/${expenseId}`, { signal }),
  });
