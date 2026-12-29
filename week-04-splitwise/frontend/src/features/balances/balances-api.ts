import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { Currency } from '../../lib/money';
import { balancesKey, groupKey } from '../groups/groups-api';

export interface MemberBalance {
  id: string;
  displayName: string;
  isYou: boolean;
  paidMinor: string;
  shareMinor: string;
  sentMinor: string;
  receivedMinor: string;
  netMinor: string;
}

export interface Repayment {
  fromId: string;
  toId: string;
  amountMinor: string;
}

export interface GroupBalances {
  members: MemberBalance[];
  repayments: Repayment[];
}

export interface CurrencyBalance extends Currency {
  owedMinor: string;
  owesMinor: string;
  netMinor: string;
}

export const useGroupBalances = (groupId: string) =>
  useQuery({
    queryKey: [...groupKey(groupId), 'balances'],
    queryFn: ({ signal }) => api<GroupBalances>(`/groups/${groupId}/balances`, { signal }),
  });

interface UserBalances {
  items: CurrencyBalance[];
  // The net balance by group ID.
  groups: Record<string, string>;
}

export const useUserBalances = () =>
  useQuery({
    queryKey: balancesKey,
    queryFn: ({ signal }) => api<UserBalances>('/balances', { signal }),
  });
