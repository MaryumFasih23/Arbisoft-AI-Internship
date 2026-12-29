import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { api, download } from '../../lib/api';
import { today } from '../../lib/format';
import { groupKey, type Group } from '../groups/groups-api';

export interface Report {
  totalMinor: string;
  expenseCount: number;
  categories: { category: string; amountMinor: string; count: number }[];
  members: {
    id: string;
    displayName: string;
    isActive: boolean;
    isYou: boolean;
    paidMinor: string;
    shareMinor: string;
    netMinor: string;
  }[];
}

const withFilters = (path: string, filters: Record<string, string>) => {
  const query = new URLSearchParams(filters).toString();
  return query ? `${path}?${query}` : path;
};

export const useReport = (groupId: string, filters: Record<string, string>) =>
  useQuery({
    queryKey: [...groupKey(groupId), 'report', filters],
    queryFn: ({ signal }) =>
      api<Report>(withFilters(`/groups/${groupId}/reports`, filters), { signal }),
    placeholderData: keepPreviousData,
  });

export const useExport = (group: Group, filters: Record<string, string>) =>
  useMutation({
    mutationFn: () =>
      download(
        withFilters(`/groups/${group.id}/export.csv`, filters),
        `${group.name} expenses ${today()}.csv`,
      ),
  });
