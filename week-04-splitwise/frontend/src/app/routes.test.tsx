import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
    const { router } = renderApp('/login', { ...loggedIn, 'GET /groups': { body: { items: [] } } });

    expect(screen.getByRole('status')).toHaveTextContent('Loading');
    expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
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
