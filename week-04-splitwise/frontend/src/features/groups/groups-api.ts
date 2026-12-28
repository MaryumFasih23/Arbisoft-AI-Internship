import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { api, type RequestOptions } from '../../lib/api';
import { loadAll, usePages } from '../../lib/use-pages';
import type { Activity } from '../activity/describe-activity';

export interface Group {
  id: string;
  name: string;
  currency: string;
  minorDigits: number;
  archivedAt: string | null;
  createdAt: string;
  isOwner: boolean;
  memberCount: number;
}

export interface Member {
  id: string;
  displayName: string;
  email?: string;
  isOwner: boolean;
  isYou: boolean;
  joinedAt: string;
}

export interface PendingInvitation {
  id: string;
  email: string;
  status: 'pending' | 'expired';
  expiresAt: string;
}

export const groupKey = (groupId: string) => ['groups', groupId];
const listKey = ['groups', 'list'];
const recentActivityKey = ['activity'];
export const balancesKey = ['balances'];

// Everything on the dashboard.
const dashboardKeys = [listKey, recentActivityKey, balancesKey];

const reload = (queryClient: QueryClient, queryKeys: QueryKey[]) =>
  Promise.all(queryKeys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));

export const useGroups = (archived: boolean) =>
  usePages<Group>([...listKey, { archived }], `/groups?archived=${archived}`);

export const useGroup = (groupId: string) =>
  useQuery({
    queryKey: groupKey(groupId),
    queryFn: ({ signal }) => api<Group>(`/groups/${groupId}`, { signal }),
  });

export const useMembers = (groupId: string) =>
  usePages<Member>([...groupKey(groupId), 'members'], `/groups/${groupId}/members`);

export const useAllMembers = (groupId: string) =>
  useQuery({
    queryKey: [...groupKey(groupId), 'all-members'],
    queryFn: ({ signal }) => loadAll<Member>(`/groups/${groupId}/members`, signal),
  });

export const usePendingInvitations = (groupId: string) =>
  usePages<PendingInvitation>([...groupKey(groupId), 'invites'], `/groups/${groupId}/invites`);

export const useGroupActivity = (groupId: string) =>
  usePages<Activity>([...groupKey(groupId), 'activity'], `/groups/${groupId}/activity`);

export const useRecentActivity = () => usePages<Activity>(recentActivityKey, '/activity?limit=10');

export function useCreateGroup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; currency: string }) =>
      api<Group>('/groups', { method: 'POST', body }),
    onSuccess: (group) => {
      queryClient.setQueryData(groupKey(group.id), group);
      void reload(queryClient, dashboardKeys);
    },
  });
}

type Change = RequestOptions & { path: string };

// Sends a change to a group and reloads everything that may show it.
export function useChangeGroup(groupId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ path, ...options }: Change) => api<unknown>(path, options),
    onSuccess: () => reload(queryClient, [groupKey(groupId), ...dashboardKeys]),
  });
}

export function useLeaveGroup(groupId: string) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: (memberId: string) =>
      api(`/groups/${groupId}/members/${memberId}`, { method: 'DELETE' }),
    // The group can no longer be loaded, so its page is left before its data is dropped.
    onSuccess: async () => {
      await navigate('/', { replace: true });
      queryClient.removeQueries({ queryKey: groupKey(groupId) });
      void reload(queryClient, dashboardKeys);
    },
  });
}
