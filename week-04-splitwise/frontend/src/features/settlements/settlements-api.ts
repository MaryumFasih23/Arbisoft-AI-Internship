import { usePages } from '../../lib/use-pages';
import { groupKey } from '../groups/groups-api';

interface Person {
  id: string;
  displayName: string;
}

export interface Settlement {
  id: string;
  from: Person;
  to: Person;
  amountMinor: string;
  paidAt: string;
  note: string | null;
  creatorName: string;
  voidedAt: string | null;
  canVoid: boolean;
}

export const useSettlements = (groupId: string) =>
  usePages<Settlement>([...groupKey(groupId), 'settlements'], `/groups/${groupId}/settlements`);
