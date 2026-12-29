import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { groupApi } from '../../test/fixtures';
import { failure, renderApp } from '../../test/render-app';

const report = {
  totalMinor: '400000',
  expenseCount: 3,
  categories: [
    { category: 'Travel', amountMinor: '300000', count: 1 },
    { category: 'Food', amountMinor: '100000', count: 2 },
  ],
  members: [
    {
      id: 'm1',
      displayName: 'Amna',
      isActive: true,
      isYou: true,
      paidMinor: '400000',
      shareMinor: '150000',
      netMinor: '250000',
    },
    {
      id: 'm3',
      displayName: 'Ali',
      isActive: false,
      isYou: false,
      paidMinor: '0',
      shareMinor: '250000',
      netMinor: '0',
    },
  ],
};
const api = { ...groupApi, 'GET /groups/g1/reports': { body: report } };

describe('spending report', () => {
  it('shows the total, the categories and the members', async () => {
    renderApp('/groups/g1/reports', api);

    expect((await screen.findByText('Total spent')).nextSibling).toHaveTextContent(
      /^PKR.4,000\.00$/,
    );
    expect(screen.getByText(/3 expenses, your share PKR.1,500\.00/)).toBeInTheDocument();
    const rows = (name: string) =>
      within(screen.getByRole('list', { name })).getAllByRole('listitem');
    const [travel, food] = rows('spending by category');
    expect(travel).toHaveTextContent(/TravelPKR.3,000\.0075% of the total, 1 expense$/);
    expect(food).toHaveTextContent(/FoodPKR.1,000\.0025% of the total, 2 expenses$/);
    const [amna, ali] = rows('spending by member');
    expect(amna).toHaveTextContent(/Amna \(you\)PaidPKR.4,000\.00SharePKR.1,500\.00.*Is owed/);
    expect(ali).toHaveTextContent(/Ali \(left the group\).*Settled up/);
  });

  it('limits the dates and refuses a reversed range', async () => {
    const { fetchMock } = renderApp('/groups/g1/reports?to=2026-01-31', {
      ...api,
      'GET /groups/g1/reports?to=2026-01-31': { body: { ...report, expenseCount: 0 } },
    });
    expect(await screen.findByText('No expenses in this period.')).toBeInTheDocument();

    const calls = fetchMock.mock.calls.length;
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-02-01' } });
    expect(
      await screen.findByText('The end date must not be before the start date.'),
    ).toBeInTheDocument();
    expect(fetchMock.mock.calls).toHaveLength(calls);

    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByText('Total spent')).toBeInTheDocument();
  });

  it('explains an empty report', async () => {
    renderApp('/groups/g1/reports', groupApi);

    expect(await screen.findByText(/nothing to report/)).toBeInTheDocument();
  });
});

describe('CSV export', () => {
  it('saves the file for the chosen dates', async () => {
    URL.createObjectURL = jest.fn(() => 'blob:file');
    let saved: string | undefined;
    const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved = `${this.href} ${this.download}`;
    });
    const path = 'reports?from=2026-01-01';
    renderApp(`/groups/g1/${path}`, {
      ...api,
      [`GET /groups/g1/${path}`]: { body: report },
      'GET /groups/g1/export.csv?from=2026-01-01': { body: 'csv' },
    });

    await userEvent.click(await screen.findByRole('button', { name: 'Export CSV' }));
    await waitFor(() => expect(saved).toMatch(/^blob:file Flat expenses [\d-]+\.csv$/));
    click.mockRestore();
  });

  it('shows why an export failed', async () => {
    renderApp('/groups/g1/reports', {
      ...api,
      'GET /groups/g1/export.csv': failure(429, 'TOO_MANY_REQUESTS', 'Too many attempts.'),
    });

    await userEvent.click(await screen.findByRole('button', { name: 'Export CSV' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many attempts.');
  });
});
