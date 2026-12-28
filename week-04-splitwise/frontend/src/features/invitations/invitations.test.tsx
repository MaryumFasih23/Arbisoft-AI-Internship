import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { failure, loggedIn, loggedOut, renderApp, session } from '../../test/render-app';

const user = userEvent.setup();
const page = { body: { items: [], nextCursor: null } };
const invitation = {
  email: session.user.email,
  status: 'pending',
  groupName: 'Flat',
  inviterName: 'Sara',
};
const url = '/invitations#token=abc';
const preview = (changes: object = {}) => ({
  'GET /invites/abc': { body: { ...invitation, ...changes } },
});

describe('invitation page', () => {
  it('returns to the invitation after logging in', async () => {
    const { router } = renderApp(url, {
      ...loggedOut,
      ...preview(),
      'POST /auth/login': { body: session },
    });

    await user.click(await screen.findByRole('link', { name: 'Log in' }));
    await user.type(await screen.findByLabelText('Email'), session.user.email);
    await user.type(screen.getByLabelText('Password'), 'a password');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('button', { name: 'Join group' })).toBeInTheDocument();
    expect(router.state.location.hash).toBe('#token=abc');
  });

  it('opens the group after accepting', async () => {
    const { router } = renderApp(url, {
      ...loggedIn,
      ...preview(),
      'POST /invites/abc/accept': { body: { groupId: 'g1' } },
      'GET /groups/g1': failure(404, 'NOT_FOUND', 'Not part of this test.'),
    });

    await user.click(await screen.findByRole('button', { name: 'Join group' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/groups/g1'));
  });

  it('goes home after declining', async () => {
    const { router } = renderApp(url, {
      ...loggedIn,
      ...preview(),
      'POST /invites/abc/decline': { body: { groupId: 'g1' } },
      'GET /groups?archived=false': page,
      'GET /activity?limit=10': page,
    });

    await user.click(await screen.findByRole('button', { name: 'Decline' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  it('does not offer joining with another account', async () => {
    renderApp(url, { ...loggedIn, ...preview({ email: 'other@example.com' }) });

    expect(await screen.findByRole('alert')).toHaveTextContent('for other@example.com');
    expect(screen.queryByRole('button', { name: 'Join group' })).not.toBeInTheDocument();
  });

  it('explains an expired invitation', async () => {
    renderApp(url, { ...loggedIn, ...preview({ status: 'expired' }) });
    expect(await screen.findByRole('alert')).toHaveTextContent('has expired');
  });

  it('explains an unknown invitation', async () => {
    renderApp(url, { ...loggedOut, 'GET /invites/abc': failure(404, 'NOT_FOUND', 'Not found.') });
    expect(
      await screen.findByRole('heading', { name: 'Invitation not found' }),
    ).toBeInTheDocument();
  });
});
