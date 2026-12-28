import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { failure, loggedIn, renderApp, type Api } from '../../test/render-app';

const user = userEvent.setup();

const group = {
  id: 'g1',
  name: 'Flat',
  currency: 'PKR',
  archivedAt: null,
  createdAt: '2026-01-05T10:00:00.000Z',
  isOwner: true,
  memberCount: 2,
};
const joinedAt = '2026-01-05T10:00:00.000Z';
const you = { id: 'm1', displayName: 'Amna', isOwner: true, isYou: true, joinedAt };
const sara = { id: 'm2', displayName: 'Sara', isOwner: false, isYou: false, joinedAt };
const page = (...items: object[]) => ({ body: { items, nextCursor: null } });

const home: Api = {
  ...loggedIn,
  'GET /groups?archived=false': page(group),
  'GET /activity?limit=10': page(),
};
const groupApi: Api = {
  ...home,
  'GET /groups/g1': { body: group },
  'GET /groups/g1/members': page(you, sara),
  'GET /groups/g1/activity': page(),
  'GET /groups/g1/invites': page(),
};

describe('group list', () => {
  it('shows a loading state and then the groups', async () => {
    renderApp('/', home);

    expect(await screen.findByRole('status', { name: 'Loading groups' })).toBeInTheDocument();
    const list = await screen.findByRole('list', { name: 'groups' });
    expect(within(list).getByRole('link', { name: /Flat/ })).toHaveAttribute('href', '/groups/g1');
    expect(within(list).getByText('2 members, PKR')).toBeInTheDocument();
  });

  it('explains what to do without groups', async () => {
    renderApp('/', { ...home, 'GET /groups?archived=false': page() });

    expect(await screen.findByText(/You are not in a group yet/)).toBeInTheDocument();
  });

  it('shows an error and tries again', async () => {
    let fails = true;
    renderApp('/', {
      ...home,
      'GET /groups?archived=false': () =>
        fails ? failure(400, 'BAD_REQUEST', 'The list could not be loaded.') : page(group),
    });

    expect(await screen.findByRole('alert')).toHaveTextContent('The list could not be loaded.');
    fails = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: /Flat/ })).toBeInTheDocument();
  });

  it('loads more groups on request', async () => {
    renderApp('/', {
      ...home,
      'GET /groups?archived=false': { body: { items: [group], nextCursor: 'g1' } },
      'GET /groups?archived=false&cursor=g1': page({ ...group, id: 'g0', name: 'Trip' }),
    });

    await user.click(await screen.findByRole('button', { name: 'Show more' }));
    expect(await screen.findByRole('link', { name: /Trip/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Flat/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument();
  });
});

describe('creating a group', () => {
  it('validates the name and opens the new group', async () => {
    const created = jest.fn((body: unknown) => ({
      status: 201,
      body: { ...group, ...(body as object) },
    }));
    const { router } = renderApp('/groups/new', { ...groupApi, 'POST /groups': created });

    await user.click(await screen.findByRole('button', { name: 'Create group' }));
    expect(screen.getByText('Enter a group name.')).toBeInTheDocument();
    expect(created).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Group name'), 'Flat');
    await user.selectOptions(screen.getByLabelText('Currency'), 'USD');
    await user.click(screen.getByRole('button', { name: 'Create group' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/groups/g1'));
    expect(created).toHaveBeenCalledWith({ name: 'Flat', currency: 'USD' });
  });
});

describe('group pages', () => {
  it('explains a missing group', async () => {
    renderApp('/groups/g1', {
      ...home,
      'GET /groups/g1': failure(404, 'NOT_FOUND', 'This group was not found.'),
    });

    expect(await screen.findByRole('heading', { name: 'Group not found' })).toBeInTheDocument();
  });

  it('invites a person by email and reports duplicates', async () => {
    let invited = false;
    renderApp('/groups/g1/settings', {
      ...groupApi,
      'POST /groups/g1/invites': () => {
        if (invited) return failure(409, 'ALREADY_INVITED', 'This person was already invited.');
        invited = true;
        return { status: 201, body: {} };
      },
      'GET /groups/g1/invites': () =>
        invited
          ? page({ id: 'i1', email: 'sara@example.com', status: 'pending', expiresAt: joinedAt })
          : page(),
    });
    const send = async () => {
      await user.type(await screen.findByLabelText('Email address'), 'sara@example.com');
      await user.click(screen.getByRole('button', { name: 'Send invitation' }));
    };

    await send();
    expect(await screen.findByText('The invitation is on its way.')).toBeInTheDocument();
    expect(await screen.findByText('sara@example.com')).toBeInTheDocument();
    expect(screen.getByLabelText('Email address')).toHaveValue('');
    await send();
    expect(await screen.findByRole('alert')).toHaveTextContent('This person was already invited.');
  });

  it('asks before removing a member and shows why it failed', async () => {
    const remove = jest.fn(() => failure(409, 'BALANCE_CHECK_UNAVAILABLE', 'Not possible yet.'));
    renderApp('/groups/g1/settings', { ...groupApi, 'DELETE /groups/g1/members/m2': remove });

    await user.click(await screen.findByRole('button', { name: 'Remove Sara' }));
    const dialog = screen.getByRole('dialog', { name: 'Remove Sara?' });
    expect(remove).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Remove' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Not possible yet.');
  });

  it('offers members only the option to leave', async () => {
    const { router } = renderApp('/groups/g1/settings', {
      ...groupApi,
      'GET /groups/g1': { body: { ...group, isOwner: false } },
      'GET /groups/g1/members': page({ ...you, isOwner: false }, { ...sara, isOwner: true }),
      'DELETE /groups/g1/members/m1': { status: 204 },
    });

    await user.click(await screen.findByRole('button', { name: 'Leave group' }));
    expect(screen.queryByLabelText('Group name')).not.toBeInTheDocument();
    const dialog = screen.getByRole('dialog', { name: 'Leave Flat?' });
    await user.click(within(dialog).getByRole('button', { name: 'Leave group' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });
});
