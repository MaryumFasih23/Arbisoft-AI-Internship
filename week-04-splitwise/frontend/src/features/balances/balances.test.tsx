import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { groupApi } from '../../test/fixtures';
import { failure, renderApp } from '../../test/render-app';

const none = { paidMinor: '0', shareMinor: '0', sentMinor: '0', receivedMinor: '0' };
const userBalances = { body: { items: [], groups: { g1: '-150000' } } };
const balances = {
  members: [
    {
      ...none,
      id: 'm1',
      displayName: 'Amna',
      isYou: true,
      shareMinor: '150000',
      netMinor: '-150000',
    },
    {
      ...none,
      id: 'm2',
      displayName: 'Sara',
      isYou: false,
      paidMinor: '150000',
      receivedMinor: '100',
      netMinor: '150000',
    },
    { ...none, id: 'm3', displayName: 'Ali', isYou: false, netMinor: '0' },
  ],
  repayments: [{ fromId: 'm1', toId: 'm2', amountMinor: '150000' }],
};

describe('group balances', () => {
  it('shows every balance in words and the suggested repayments', async () => {
    renderApp('/groups/g1/balances', {
      ...groupApi,
      'GET /balances': userBalances,
      'GET /groups/g1/balances': { body: balances },
    });

    expect(await screen.findByText(/You owe PKR.1,500\.00/)).toBeInTheDocument();
    const [amna, sara, ali] = within(screen.getByRole('list', { name: 'balances' })).getAllByRole(
      'listitem',
    );
    expect(amna).toHaveTextContent(/Amna \(you\)Paid PKR.0\.00, share PKR.1,500\.00Owes PKR/);
    expect(sara).toHaveTextContent(/received PKR.1\.00Is owed PKR.1,500\.00/);
    expect(ali).toHaveTextContent('Settled up');
    expect(screen.getByRole('list', { name: 'suggested repayments' })).toHaveTextContent(
      /Amna pays Sara PKR.1,500\.00/,
    );
  });

  it('says when everyone is settled', async () => {
    renderApp('/groups/g1/balances', groupApi);

    expect(await screen.findByText('Everyone is settled up.')).toBeInTheDocument();
  });

  it('offers a retry after an error', async () => {
    let fails = true;
    renderApp('/groups/g1/balances', {
      ...groupApi,
      'GET /balances': userBalances,
      'GET /groups/g1/balances': () =>
        fails ? failure(400, 'BAD_REQUEST', 'Not available.') : { body: balances },
    });

    expect(await screen.findByRole('alert')).toHaveTextContent('Not available.');
    fails = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('list', { name: 'balances' })).toBeInTheDocument();
  });
});

describe('dashboard balances', () => {
  it('keeps currencies apart', async () => {
    renderApp('/', {
      ...groupApi,
      'GET /balances': {
        body: {
          groups: { g1: '700' },
          items: [
            { currency: 'JPY', minorDigits: 0, owedMinor: '0', owesMinor: '300', netMinor: '-300' },
            {
              currency: 'PKR',
              minorDigits: 2,
              owedMinor: '900',
              owesMinor: '200',
              netMinor: '700',
            },
          ],
        },
      },
    });

    const list = await screen.findByRole('list', { name: 'your balances' });
    const [yen, rupees] = within(list).getAllByRole('listitem');
    expect(yen).toHaveTextContent('You owe ¥300');
    expect(await screen.findByRole('link', { name: /Flat/ })).toHaveTextContent(
      /You are owed PKR.7\.00/,
    );
    expect(rupees).toHaveTextContent(
      /You are owed PKR.7\.00Owed to you PKR.9\.00, you owe PKR.2\.00/,
    );
  });
});
