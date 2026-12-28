import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { groupApi, page } from '../../test/fixtures';
import { renderApp } from '../../test/render-app';

const entry = {
  id: 'a2',
  groupId: 'g1',
  groupName: 'Flat',
  currency: 'PKR',
  minorDigits: 2,
  actorName: 'Sara',
  entityType: 'expense',
  entityId: 'e1',
  action: 'updated',
  beforeData: { description: 'Dinner', amountMinor: '1000', category: 'Food' },
  afterData: { description: 'Dinner', amountMinor: '1200', category: 'Food' },
  createdAt: '2026-01-15T10:00:00.000Z',
};
const older = { ...entry, id: 'a1', action: 'created', beforeData: null };

describe('activity history', () => {
  it('shows who changed what and loads older entries', async () => {
    renderApp('/groups/g1/activity', {
      ...groupApi,
      'GET /groups/g1/activity': { body: { items: [entry], nextCursor: 'a2' } },
      'GET /groups/g1/activity?cursor=a2': page(older),
    });

    const list = await screen.findByRole('list', { name: 'activity' });
    expect(list).toHaveTextContent('Sara changed “Dinner”');
    expect(list).toHaveTextContent(/AmountPKR.10\.00 → ?changed to PKR.12\.00/);
    expect(list).not.toHaveTextContent('Category');
    expect(within(list).getByRole('link', { name: 'View expense' })).toHaveAttribute(
      'href',
      '/groups/g1/expenses/e1',
    );

    await userEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(await screen.findByText(/added “Dinner” for PKR.12\.00/)).toBeInTheDocument();
  });

  it('keeps the dashboard short', async () => {
    renderApp('/', { ...groupApi, 'GET /activity?limit=10': page(entry) });

    const list = await screen.findByRole('list', { name: 'activity' });
    expect(list).toHaveTextContent('Sara changed “Dinner”Flat,');
    expect(list).not.toHaveTextContent('Amount');
  });

  it('explains an empty history', async () => {
    renderApp('/groups/g1/activity', groupApi);

    expect(await screen.findByText('Nothing has happened yet.')).toBeInTheDocument();
  });
});
