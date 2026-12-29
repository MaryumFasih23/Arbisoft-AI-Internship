import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { group, groupApi, page } from '../../test/fixtures';
import { failure, renderApp } from '../../test/render-app';

const user = userEvent.setup();

const summary = {
  id: 'e1',
  description: 'Dinner',
  amountMinor: '100000',
  category: 'Food',
  expenseDate: '2026-01-15',
  voidedAt: null,
  payer: { id: 'm1', displayName: 'Amna' },
  yourShareMinor: '50000',
};
const expense = {
  ...summary,
  note: 'With dessert',
  splitType: 'EXACT',
  version: 3,
  createdAt: '2026-01-15T10:00:00.000Z',
  creatorName: 'Amna',
  shares: [
    { member: { id: 'm1', displayName: 'Amna' }, amountMinor: '60000', basisPoints: null },
    { member: { id: 'm9', displayName: 'Ali' }, amountMinor: '40000', basisPoints: null },
  ],
  canChange: true,
};

const fillIn = async (amount: string) => {
  await user.type(await screen.findByLabelText('Description'), 'Dinner');
  if (amount) await user.type(screen.getByLabelText('Amount (PKR)'), amount);
  await user.selectOptions(screen.getByLabelText('Category'), 'Food');
};

describe('expense history', () => {
  it('lists expenses and marks voided ones', async () => {
    renderApp('/groups/g1', {
      ...groupApi,
      'GET /groups/g1/expenses': page(summary, {
        ...summary,
        id: 'e2',
        description: 'Taxi',
        voidedAt: '2026-01-16T10:00:00.000Z',
      }),
    });

    const list = await screen.findByRole('list', { name: 'expenses' });
    const [dinner, taxi] = within(list).getAllByRole('listitem');
    expect(dinner).toHaveTextContent(/Jan 15, 2026, Food, paid by Amna/);
    expect(dinner).toHaveTextContent(/PKR.1,000\.00.*Your share PKR.500\.00/);
    expect(taxi).toHaveTextContent('Voided');
  });

  it('keeps the filters in the address and explains an empty result', async () => {
    const { router } = renderApp('/groups/g1', {
      ...groupApi,
      'GET /groups/g1/expenses?category=Food': page(),
    });

    const toggle = await screen.findByRole('button', { name: 'Filter' });
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await user.selectOptions(screen.getByLabelText('Category'), 'Food');
    expect(await screen.findByText('No expenses match these filters.')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?category=Food');
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByText(/No expenses yet/)).toBeInTheDocument();
  });

  it('offers no new expenses in archived groups', async () => {
    renderApp('/groups/g1', {
      ...groupApi,
      'GET /groups/g1': { body: { ...group, archivedAt: '2026-02-01T10:00:00.000Z' } },
    });

    expect(await screen.findByText('Archived, read-only')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Add expense' })).not.toBeInTheDocument();
  });
});

describe('adding an expense', () => {
  it('validates, previews the shares and sends them with a key', async () => {
    const created = jest.fn<object, [unknown]>(() => ({ status: 201, body: expense }));
    const { fetchMock, router } = renderApp('/groups/g1/expenses/new', {
      ...groupApi,
      'POST /groups/g1/expenses': created,
    });

    await user.click(await screen.findByRole('button', { name: 'Add expense' }));
    expect(screen.getByText('Enter a description.')).toBeInTheDocument();
    expect(screen.getByText('Choose a category.')).toBeInTheDocument();
    expect(screen.getByLabelText('Description')).toHaveFocus();

    await fillIn('10.01');
    const [amna, sara] = screen.getAllByRole('listitem');
    expect(amna).toHaveTextContent(/Amna \(you\)PKR.5\.01/);
    expect(sara).toHaveTextContent(/SaraPKR.5\.00/);

    await user.click(screen.getByRole('button', { name: 'Add expense' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/groups/g1'));
    expect(screen.getByRole('status', { name: 'Notice' })).toHaveTextContent('Expense added.');
    expect(created).toHaveBeenCalledWith(
      expect.objectContaining({
        description: 'Dinner',
        amountMinor: '1001',
        payerId: 'm1',
        splitType: 'EQUAL',
        participants: [{ memberId: 'm1' }, { memberId: 'm2' }],
      }),
    );
    const request = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST' && init.body);
    const headers = request?.[1]?.headers as Headers;
    expect(headers.get('Idempotency-Key')).toMatch(/^[\da-f-]{36}$/);
  });

  it('does not submit exact amounts that do not add up', async () => {
    const created = jest.fn<object, [unknown]>(() => ({ status: 201, body: expense }));
    renderApp('/groups/g1/expenses/new', { ...groupApi, 'POST /groups/g1/expenses': created });

    await fillIn('10');
    await user.click(screen.getByLabelText('Exact amounts'));
    await user.type(screen.getByLabelText('Amna (you), amount'), '4');
    await user.click(screen.getByRole('button', { name: 'Add expense' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/PKR.6\.00 left to assign/);
    expect(created).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Sara, amount'), '6');
    await user.click(screen.getByRole('button', { name: 'Add expense' }));
    await waitFor(() =>
      expect(created).toHaveBeenCalledWith(
        expect.objectContaining({
          participants: [
            { memberId: 'm1', amountMinor: '400' },
            { memberId: 'm2', amountMinor: '600' },
          ],
        }),
      ),
    );
  });

  it('keeps the same key when it is submitted again after a failure', async () => {
    let online = false;
    const { fetchMock } = renderApp('/groups/g1/expenses/new', {
      ...groupApi,
      'POST /groups/g1/expenses': () =>
        online ? { status: 201, body: expense } : failure(500, 'INTERNAL_ERROR', 'Try again.'),
    });

    await fillIn('10');
    await user.click(screen.getByRole('button', { name: 'Add expense' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Try again.');
    online = true;
    await user.click(screen.getByRole('button', { name: 'Add expense' }));

    const keys = () =>
      fetchMock.mock.calls
        .filter(([url]) => url === '/api/groups/g1/expenses')
        .map(([, init]) => (init?.headers as Headers).get('Idempotency-Key'))
        .filter(Boolean);
    await waitFor(() => expect(keys()).toHaveLength(2));
    expect(new Set(keys()).size).toBe(1);
  });
});

describe('expense details', () => {
  const api = { ...groupApi, 'GET /expenses/e1': { body: expense } };

  it('shows the shares and voids the version on the screen', async () => {
    let current: object = expense;
    renderApp('/groups/g1/expenses/e1', {
      ...api,
      'GET /expenses/e1': () => ({ body: current }),
      'DELETE /expenses/e1?version=3': () => {
        current = { ...expense, canChange: false, voidedAt: '2026-01-16T10:00:00.000Z' };
        return { body: current };
      },
    });

    const shares = await screen.findByRole('list', { name: 'shares' });
    expect(shares).toHaveTextContent(/AmnaPKR.600\.00AliPKR.400\.00/);
    await user.click(screen.getByRole('button', { name: 'Void this expense' }));
    const dialog = screen.getByRole('dialog', { name: 'Void Dinner?' });
    await user.click(within(dialog).getByRole('button', { name: 'Void' }));
    expect(await screen.findByText(/Voided on/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Edit' })).not.toBeInTheDocument();
  });

  it('fills the form when editing and reports a conflict', async () => {
    const save = jest.fn<object, [unknown]>(() =>
      failure(409, 'VERSION_CONFLICT', 'Someone else changed this expense.'),
    );
    renderApp('/groups/g1/expenses/e1/edit', { ...api, 'PATCH /expenses/e1': save });

    expect(await screen.findByLabelText('Amount (PKR)')).toHaveValue('1000.00');
    expect(screen.getByLabelText('Ali (left), amount')).toHaveValue('400.00');
    expect(screen.getByRole('checkbox', { name: 'Sara' })).not.toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Someone else changed');
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ version: 3 }));
  });

  it('does not open the form without permission', async () => {
    const { router } = renderApp('/groups/g1/expenses/e1/edit', {
      ...api,
      'GET /expenses/e1': { body: { ...expense, canChange: false } },
    });

    await waitFor(() => expect(router.state.location.pathname).toBe('/groups/g1/expenses/e1'));
  });

  it('shows an error for a missing expense', async () => {
    renderApp('/groups/g1/expenses/e1', {
      ...groupApi,
      'GET /expenses/e1': failure(404, 'NOT_FOUND', 'This expense was not found.'),
    });

    expect(await screen.findByRole('alert')).toHaveTextContent('This expense was not found.');
  });
});
