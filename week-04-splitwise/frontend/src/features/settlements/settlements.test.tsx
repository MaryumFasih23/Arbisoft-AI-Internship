import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { group, groupApi, page } from '../../test/fixtures';
import { failure, renderApp } from '../../test/render-app';

const user = userEvent.setup();

const none = { paidMinor: '0', shareMinor: '0', sentMinor: '0', receivedMinor: '0' };
const balances = {
  members: [
    { ...none, id: 'm1', displayName: 'Amna', isYou: true, netMinor: '-100000' },
    { ...none, id: 'm2', displayName: 'Sara', isYou: false, netMinor: '60000' },
    { ...none, id: 'm3', displayName: 'Ali', isYou: false, netMinor: '40000' },
  ],
  repayments: [
    { fromId: 'm1', toId: 'm2', amountMinor: '60000' },
    { fromId: 'm1', toId: 'm3', amountMinor: '40000' },
  ],
};
const settlement = {
  id: 's1',
  from: { id: 'm1', displayName: 'Amna' },
  to: { id: 'm3', displayName: 'Ali' },
  amountMinor: '40000',
  paidAt: '2026-01-16',
  note: 'Cash',
  creatorName: 'Amna',
  voidedAt: null,
  canVoid: true,
};
const api = { ...groupApi, 'GET /groups/g1/balances': { body: balances } };

describe('recording a repayment', () => {
  it('starts with the chosen suggestion and allows a smaller amount', async () => {
    const created = jest.fn<object, [unknown]>(() => ({ status: 201, body: settlement }));
    const { router } = renderApp('/groups/g1/balances', {
      ...api,
      'POST /groups/g1/settlements': created,
    });

    await user.click(await screen.findByRole('link', { name: 'Record: Amna pays Ali' }));
    const amount = await screen.findByLabelText('Amount (PKR)');
    expect(screen.getByLabelText('Who received it')).toHaveDisplayValue('Ali');
    expect(amount).toHaveValue('400.00');

    await user.clear(amount);
    await user.type(amount, '400.01');
    await user.click(screen.getByRole('button', { name: 'Record repayment' }));
    expect(screen.getByText(/Enter at most PKR.400\.00/)).toBeInTheDocument();
    expect(created).not.toHaveBeenCalled();

    await user.clear(amount);
    await user.type(amount, '150');
    await user.click(screen.getByRole('button', { name: 'Record repayment' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/groups/g1/balances'));
    expect(created).toHaveBeenCalledWith(
      expect.objectContaining({ fromId: 'm1', toId: 'm3', amountMinor: '15000' }),
    );
  });

  it('shows why the server refused it', async () => {
    renderApp('/groups/g1/settle', {
      ...api,
      'POST /groups/g1/settlements': failure(409, 'SETTLEMENT_TOO_LARGE', 'Check the balances.'),
    });

    await user.click(await screen.findByRole('button', { name: 'Record repayment' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Check the balances.');
  });

  it('has nothing to offer when everyone is settled', async () => {
    renderApp('/groups/g1/settle', groupApi);

    expect(
      await screen.findByRole('heading', { name: 'Everyone is settled up' }),
    ).toBeInTheDocument();
  });

  it('is not available in archived groups', async () => {
    const { router } = renderApp('/groups/g1/settle', {
      ...api,
      'GET /groups/g1': { body: { ...group, archivedAt: '2026-02-01T10:00:00.000Z' } },
    });

    await waitFor(() => expect(router.state.location.pathname).toBe('/groups/g1/balances'));
    expect(await screen.findByText(/Amna pays Ali/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Record/ })).not.toBeInTheDocument();
  });
});

describe('repayment history', () => {
  it('voids a repayment after a confirmation', async () => {
    let current = settlement as object;
    renderApp('/groups/g1/balances', {
      ...api,
      'GET /groups/g1/settlements': () => page(current),
      'DELETE /settlements/s1': () => {
        current = { ...settlement, canVoid: false, voidedAt: '2026-01-17T10:00:00.000Z' };
        return { body: current };
      },
    });

    const list = await screen.findByRole('list', { name: 'repayments' });
    expect(list).toHaveTextContent(/Amna paid Ali PKR.400\.00Jan 16, 2026, recorded by AmnaCash/);
    await user.click(within(list).getByRole('button', { name: /^Void: Amna paid Ali/ }));
    const dialog = screen.getByRole('dialog', { name: 'Void this repayment?' });
    await user.click(within(dialog).getByRole('button', { name: 'Void' }));
    expect(await screen.findByText('Voided')).toBeInTheDocument();
  });
});
