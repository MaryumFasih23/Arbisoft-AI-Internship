import { loggedIn, type Api } from './render-app';

const joinedAt = '2026-01-05T10:00:00.000Z';

export const group = {
  id: 'g1',
  name: 'Flat',
  currency: 'PKR',
  minorDigits: 2,
  archivedAt: null,
  createdAt: joinedAt,
  isOwner: true,
  memberCount: 2,
};
export const you = { id: 'm1', displayName: 'Amna', isOwner: true, isYou: true, joinedAt };
export const sara = { id: 'm2', displayName: 'Sara', isOwner: false, isYou: false, joinedAt };

export const page = (...items: object[]) => ({ body: { items, nextCursor: null } });

// Everything the pages of one group load.
export const groupApi: Api = {
  ...loggedIn,
  'GET /groups?archived=false': page(group),
  'GET /activity?limit=10': page(),
  'GET /balances': { body: { items: [], groups: {} } },
  'GET /groups/g1': { body: group },
  'GET /groups/g1/members': page(you, sara),
  'GET /groups/g1/members?limit=50': page(you, sara),
  'GET /groups/g1/activity': page(),
  'GET /groups/g1/invites': page(),
  'GET /groups/g1/expenses': page(),
  'GET /groups/g1/reports': {
    body: { totalMinor: '0', expenseCount: 0, categories: [], members: [] },
  },
  'GET /groups/g1/settlements': page(),
  'GET /groups/g1/balances': { body: { members: [], repayments: [] } },
};
