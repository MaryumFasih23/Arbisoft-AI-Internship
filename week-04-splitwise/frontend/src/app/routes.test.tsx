import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { groupApi } from '../test/fixtures';
import { failure, loggedIn, loggedOut, renderApp } from '../test/render-app';

describe('routes', () => {
  it('shows the not found page for unknown addresses', async () => {
    renderApp('/missing', loggedOut);

    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });

  it('sends visitors to the login page', async () => {
    const { router } = renderApp('/profile', loggedOut);

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('restores the session and keeps logged-in users out of the login page', async () => {
    const { router } = renderApp('/login', loggedIn);

    expect(screen.getByRole('status')).toHaveTextContent('Loading');
    expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });

  it('names every page in the browser tab and moves the focus with it', async () => {
    renderApp('/groups/g1', groupApi);

    await userEvent.click(await screen.findByRole('link', { name: 'Balances' }));
    expect(document.title).toBe('Balances, Flat | Shared Expenses');
    expect(screen.getByRole('link', { name: 'Balances' })).toHaveFocus();

    // This link disappears with its page, so the focus goes to the new content.
    await userEvent.click(screen.getByRole('link', { name: 'Settings' }));
    expect(document.title).toBe('Flat settings | Shared Expenses');
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('offers a retry when the server is not available', async () => {
    let online = false;
    renderApp('/login', {
      'POST /auth/refresh': () =>
        online ? failure(401, 'UNAUTHORIZED', 'Please log in.') : { status: 503 },
    });

    const retry = await screen.findByRole('button', { name: 'Try again' });
    online = true;
    await userEvent.click(retry);
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
  });
});
