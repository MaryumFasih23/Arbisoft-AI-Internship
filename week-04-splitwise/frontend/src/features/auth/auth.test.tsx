import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { failure, loggedIn, loggedOut, renderApp, session } from '../../test/render-app';

const user = userEvent.setup();
const type = async (label: string, text: string) =>
  user.type(await screen.findByLabelText(label), text);
const click = async (name: string) => user.click(await screen.findByRole('button', { name }));

const lastBody = (fetchMock: jest.Mock) =>
  JSON.parse((fetchMock.mock.lastCall as [string, { body: string }])[1].body) as unknown;

describe('registration', () => {
  it('explains invalid fields without calling the server', async () => {
    const { fetchMock } = renderApp('/register', loggedOut);
    await type('Email', 'not-an-email');
    await type('Password', 'short');
    await click('Create account');

    expect(screen.getByText('Enter your name.')).toBeInTheDocument();
    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByText('Use at least 10 characters.')).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveFocus();
    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription(
      'Enter a valid email address.',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('asks the user to check their email and can send the link again', async () => {
    renderApp('/register', {
      ...loggedOut,
      'POST /auth/register': { status: 202, body: { message: 'ok' } },
      'POST /auth/resend-verification': { status: 202, body: { message: 'A link is coming.' } },
    });
    await type('Name', 'Amna');
    await type('Email', 'amna@example.com');
    await type('Password', 'long enough password');
    await click('Create account');

    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeInTheDocument();
    await click('Send the link again');
    expect(await screen.findByText('A link is coming.')).toBeInTheDocument();
  });

  it('shows field errors from the server', async () => {
    renderApp('/register', {
      ...loggedOut,
      'POST /auth/register': failure(400, 'VALIDATION_ERROR', 'Check the form', {
        email: 'This address cannot be used.',
      }),
    });
    await type('Name', 'Amna');
    await type('Email', 'amna@example.com');
    await type('Password', 'long enough password');
    await click('Create account');

    expect(await screen.findByText('This address cannot be used.')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveFocus();
  });
});

describe('login', () => {
  const logIn = async () => {
    await type('Email', 'amna@example.com');
    await type('Password', 'a password');
    await click('Log in');
  };

  it('returns to the page the user asked for', async () => {
    const { router } = renderApp('/profile', {
      ...loggedOut,
      'POST /auth/login': { body: session },
    });
    await logIn();

    expect(await screen.findByRole('heading', { name: 'Profile' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/profile');
  });

  it('shows why the login failed', async () => {
    renderApp('/login', {
      ...loggedOut,
      'POST /auth/login': failure(
        401,
        'INVALID_CREDENTIALS',
        'The email or password is incorrect.',
      ),
    });
    await logIn();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The email or password is incorrect.',
    );
    expect(screen.getByRole('button', { name: 'Log in' })).toBeEnabled();
  });

  it('offers a new link when the email is not confirmed', async () => {
    renderApp('/login', {
      ...loggedOut,
      'POST /auth/login': failure(403, 'EMAIL_NOT_VERIFIED', 'Confirm your email address first.'),
    });
    await logIn();

    expect(await screen.findByRole('button', { name: 'Send the link again' })).toBeInTheDocument();
  });
});

describe('emailed links', () => {
  it('confirms the email only after a click', async () => {
    const { fetchMock } = renderApp('/verify-email#token=abc', {
      ...loggedOut,
      'POST /auth/verify': { status: 204 },
    });
    const confirm = await screen.findByRole('button', { name: 'Confirm email' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await user.click(confirm);

    expect(await screen.findByRole('heading', { name: 'Email confirmed' })).toBeInTheDocument();
    expect(lastBody(fetchMock)).toEqual({ token: 'abc' });
  });

  it.each(['/verify-email', '/reset-password'])(
    'explains an incomplete link to %s',
    async (path) => {
      renderApp(path, loggedOut);

      expect(
        await screen.findByRole('heading', { name: 'This link is incomplete' }),
      ).toBeInTheDocument();
    },
  );

  it('changes the password when both entries match', async () => {
    const { fetchMock } = renderApp('/reset-password#token=abc', {
      ...loggedOut,
      'POST /auth/reset-password': { status: 204 },
    });
    await type('New password', 'a new password');
    await type('Repeat the new password', 'another password');
    await click('Change password');
    expect(screen.getByText('The passwords do not match.')).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Repeat the new password'));
    await type('Repeat the new password', 'a new password');
    await click('Change password');
    expect(await screen.findByRole('heading', { name: 'Password changed' })).toBeInTheDocument();
    expect(lastBody(fetchMock)).toEqual({ token: 'abc', password: 'a new password' });
  });

  it('requests a reset link', async () => {
    renderApp('/forgot-password', {
      ...loggedOut,
      'POST /auth/forgot-password': { status: 202, body: { message: 'A link is coming.' } },
    });
    await type('Email', 'amna@example.com');
    await click('Send link');

    expect(await screen.findByRole('status')).toHaveTextContent('A link is coming.');
  });
});

describe('profile', () => {
  it('updates the name', async () => {
    renderApp('/profile', {
      ...loggedIn,
      'PATCH /me': (body) => ({ body: { ...session.user, ...(body as object) } }),
    });
    await user.clear(await screen.findByLabelText('Name'));
    await type('Name', 'Amna Khan');
    await click('Save changes');

    expect(await screen.findByRole('status')).toHaveTextContent('Your profile has been updated.');
    expect(screen.getByText('Amna Khan')).toBeInTheDocument();
  });

  it('logs out', async () => {
    const { router } = renderApp('/profile', { ...loggedIn, 'POST /auth/logout': { status: 204 } });
    await click('Log out');

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
  });
});
