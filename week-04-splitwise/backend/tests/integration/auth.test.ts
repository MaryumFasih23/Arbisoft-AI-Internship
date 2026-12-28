import request from 'supertest';
import { prisma } from '../../src/lib/prisma';
import { captureEmails, cookieFrom, createClient, PASSWORD, tokenFrom } from '../client';
import { createUser, uniqueEmail } from '../factories';

const NEW_PASSWORD = 'a completely new password';

let client: ReturnType<typeof createClient>;
let emailsTo: ReturnType<typeof captureEmails>;

// A new app per test starts with fresh rate limits.
beforeEach(() => {
  client = createClient();
  emailsTo = captureEmails();
});

const getProfile = (accessToken: string) =>
  request(client.app).get('/api/me').set('Authorization', `Bearer ${accessToken}`);

async function logIn(email: string, password = PASSWORD) {
  const response = await client.auth('login', { email, password });
  const { accessToken } = response.body as { accessToken: string };
  return { response, accessToken, cookie: cookieFrom(response) };
}

describe('registration and verification', () => {
  const registration = () => ({
    email: uniqueEmail(),
    displayName: 'Amna',
    password: PASSWORD,
  });

  it('creates an account that works after the email is confirmed', async () => {
    const input = registration();
    const registered = await client.auth('register', input);
    expect(registered.status).toBe(202);

    const early = await client.auth('login', input);
    expect(early.status).toBe(403);
    expect(early.body).toMatchObject({ error: { code: 'EMAIL_NOT_VERIFIED' } });

    const token = tokenFrom((await emailsTo(input.email))[0]);
    expect((await client.auth('verify', { token })).status).toBe(204);

    const { response } = await logIn(input.email);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ user: { email: input.email, displayName: 'Amna' } });
    expect(JSON.stringify(response.body)).not.toContain('argon2');
  });

  it('stores only hashes of passwords and tokens', async () => {
    const input = registration();
    await client.auth('register', input);
    const token = tokenFrom((await emailsTo(input.email))[0]);

    const user = await prisma.user.findUniqueOrThrow({
      where: { email: input.email },
      include: { actionTokens: true },
    });
    expect(JSON.stringify(user)).not.toContain(PASSWORD);
    expect(JSON.stringify(user)).not.toContain(token);
  });

  it('answers the same for an existing account and leaves it unchanged', async () => {
    const existing = await createUser();
    const fresh = await client.auth('register', registration());
    const repeated = await client.auth('register', {
      email: existing.email,
      displayName: 'Intruder',
      password: NEW_PASSWORD,
    });

    expect([repeated.status, repeated.body]).toEqual([fresh.status, fresh.body]);
    const [email] = await emailsTo(existing.email);
    expect(email?.subject).toBe('You already have an account');
    await expect(prisma.user.findUnique({ where: { id: existing.id } })).resolves.toEqual(existing);
  });

  it('replaces an unconfirmed registration', async () => {
    const input = registration();
    await client.auth('register', { ...input, password: NEW_PASSWORD });
    const oldToken = tokenFrom((await emailsTo(input.email))[0]);
    await client.auth('register', input);
    const newToken = tokenFrom((await emailsTo(input.email))[1]);

    expect((await client.auth('verify', { token: oldToken })).status).toBe(400);
    expect((await client.auth('verify', { token: newToken })).status).toBe(204);
    expect((await logIn(input.email)).response.status).toBe(200);
  });

  it('accepts a verification link once, even in parallel', async () => {
    const input = registration();
    await client.auth('register', input);
    const token = tokenFrom((await emailsTo(input.email))[0]);

    const responses = await Promise.all([
      client.auth('verify', { token }),
      client.auth('verify', { token }),
    ]);
    expect(responses.map(({ status }) => status).sort()).toEqual([204, 400]);
  });

  it('rejects an expired link and sends a new one', async () => {
    const input = registration();
    await client.auth('register', input);
    const expired = tokenFrom((await emailsTo(input.email))[0]);
    await prisma.actionToken.updateMany({
      where: { user: { email: input.email } },
      data: { expiresAt: new Date(Date.now() - 1) },
    });
    const response = await client.auth('verify', { token: expired });
    expect(response.body).toMatchObject({ error: { code: 'INVALID_TOKEN' } });

    await client.auth('resend-verification', { email: input.email });
    const token = tokenFrom((await emailsTo(input.email))[1]);
    expect((await client.auth('verify', { token })).status).toBe(204);
  });

  it('does not reveal whether an address needs confirming', async () => {
    const verified = await createUser();
    const unknown = uniqueEmail();
    const responses = [
      await client.auth('resend-verification', { email: verified.email }),
      await client.auth('resend-verification', { email: unknown }),
    ];

    expect(responses[0]!.body).toEqual(responses[1]!.body);
    await expect(emailsTo(verified.email)).resolves.toHaveLength(0);
    await expect(emailsTo(unknown)).resolves.toHaveLength(0);
  });

  it('reports invalid fields', async () => {
    const response = await client.auth('register', { email: 'x', password: 'short' });

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({
      error: {
        code: 'VALIDATION_ERROR',
        fields: {
          email: 'Enter a valid email address.',
          displayName: 'Enter your name.',
          password: 'Use at least 10 characters.',
        },
      },
    });
  });
});

describe('login and sessions', () => {
  it('gives the same answer for a wrong password and an unknown email', async () => {
    const user = await createUser();
    const wrong = await client.auth('login', { email: user.email, password: 'wrong password' });
    const unknown = await client.auth('login', { email: uniqueEmail(), password: PASSWORD });

    expect(wrong.status).toBe(401);
    expect([unknown.status, unknown.body]).toEqual([wrong.status, wrong.body]);
  });

  it('does not reveal an unconfirmed account without its password', async () => {
    const user = await createUser({ verifiedAt: null });
    const response = await client.auth('login', { email: user.email, password: 'wrong password' });

    expect(response.body).toMatchObject({ error: { code: 'INVALID_CREDENTIALS' } });
  });

  it('protects the refresh cookie', async () => {
    const { response } = await logIn((await createUser()).email);
    const cookie = response.get('Set-Cookie')?.[0];

    for (const attribute of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/api/auth']) {
      expect(cookie).toContain(attribute);
    }
  });

  it('rotates the refresh token', async () => {
    const { cookie } = await logIn((await createUser()).email);
    const refreshed = await client.auth('refresh', {}, cookie);

    expect(refreshed.status).toBe(200);
    expect(cookieFrom(refreshed)).not.toBe(cookie);
    const { accessToken } = refreshed.body as { accessToken: string };
    expect((await getProfile(accessToken)).status).toBe(200);
  });

  it('allows an immediate retry with the replaced token', async () => {
    const { cookie } = await logIn((await createUser()).email);
    const responses = await Promise.all([
      client.auth('refresh', {}, cookie),
      client.auth('refresh', {}, cookie),
    ]);

    expect(responses.map(({ status }) => status)).toEqual([200, 200]);
  });

  it('ends the session when a replaced token is used later', async () => {
    const user = await createUser();
    const { cookie } = await logIn(user.email);
    const refreshed = await client.auth('refresh', {}, cookie);
    await prisma.authSession.updateMany({
      where: { userId: user.id },
      data: { rotatedAt: new Date(Date.now() - 11_000) },
    });

    expect((await client.auth('refresh', {}, cookie)).status).toBe(401);
    expect((await client.auth('refresh', {}, cookieFrom(refreshed))).status).toBe(401);
    const { accessToken } = refreshed.body as { accessToken: string };
    expect((await getProfile(accessToken)).status).toBe(401);
  });

  it('rejects expired sessions', async () => {
    const user = await createUser();
    const { cookie, accessToken } = await logIn(user.email);
    await prisma.authSession.updateMany({
      where: { userId: user.id },
      data: { expiresAt: new Date(Date.now() - 1) },
    });

    expect((await client.auth('refresh', {}, cookie)).status).toBe(401);
    expect((await getProfile(accessToken)).status).toBe(401);
  });

  it.each(['', 'refresh_token=garbage', `refresh_token=${crypto.randomUUID()}.secret`])(
    'rejects the cookie "%s"',
    async (cookie) => {
      expect((await client.auth('refresh', {}, cookie)).status).toBe(401);
    },
  );

  it('logs out of the current session only', async () => {
    const user = await createUser();
    const first = await logIn(user.email);
    const second = await logIn(user.email);

    const response = await client.auth('logout', {}, first.cookie);
    expect(response.status).toBe(204);
    expect(cookieFrom(response)).toBe('refresh_token=');

    expect((await getProfile(first.accessToken)).status).toBe(401);
    expect((await client.auth('refresh', {}, first.cookie)).status).toBe(401);
    expect((await getProfile(second.accessToken)).status).toBe(200);
  });

  it('rejects requests from other sites', async () => {
    const { cookie } = await logIn((await createUser()).email);
    const post = () => request(client.app).post('/api/auth/refresh').set('Cookie', cookie);

    expect((await post()).status).toBe(403);
    expect((await post().set('Origin', 'https://evil.example')).status).toBe(403);
  });

  it('limits failed logins without blocking other accounts', async () => {
    const [user, other] = await Promise.all([createUser(), createUser()]);
    const attempt = () => client.auth('login', { email: user.email, password: 'wrong password' });
    for (let i = 0; i < 10; i++) expect((await attempt()).status).toBe(401);

    const blocked = await client.auth('login', { email: user.email, password: PASSWORD });
    expect(blocked.status).toBe(429);
    expect(blocked.body).toMatchObject({ error: { code: 'TOO_MANY_REQUESTS' } });
    expect((await logIn(other.email)).response.status).toBe(200);
  });
});

describe('password recovery', () => {
  it('changes the password and ends every session', async () => {
    const user = await createUser();
    const { cookie, accessToken } = await logIn(user.email);
    await client.auth('forgot-password', { email: user.email });
    const token = tokenFrom((await emailsTo(user.email))[0]);

    const reset = { token, password: NEW_PASSWORD };
    expect((await client.auth('reset-password', reset)).status).toBe(204);
    expect((await client.auth('reset-password', reset)).status).toBe(400);

    expect((await getProfile(accessToken)).status).toBe(401);
    expect((await client.auth('refresh', {}, cookie)).status).toBe(401);
    expect((await logIn(user.email)).response.status).toBe(401);
    expect((await logIn(user.email, NEW_PASSWORD)).response.status).toBe(200);
  });

  it('rejects expired links and links of another type', async () => {
    const user = await createUser({ verifiedAt: null });
    await client.auth('resend-verification', { email: user.email });
    await client.auth('forgot-password', { email: user.email });
    const emails = await emailsTo(user.email);
    const tokens = Object.fromEntries(emails.map((email) => [email.subject, tokenFrom(email)]));
    const reset = (token?: string) =>
      client.auth('reset-password', { token, password: NEW_PASSWORD });

    expect((await reset(tokens['Confirm your email address'])).status).toBe(400);
    await prisma.actionToken.updateMany({
      where: { userId: user.id },
      data: { expiresAt: new Date(Date.now() - 1) },
    });
    expect((await reset(tokens['Reset your password'])).status).toBe(400);
  });

  it('answers the same for unknown addresses and limits requests', async () => {
    const user = await createUser();
    const unknown = uniqueEmail();
    const known = await client.auth('forgot-password', { email: user.email });
    const missing = await client.auth('forgot-password', { email: unknown });
    expect([missing.status, missing.body]).toEqual([known.status, known.body]);

    for (let i = 0; i < 4; i++) await client.auth('forgot-password', { email: unknown });
    expect((await client.auth('forgot-password', { email: unknown })).status).toBe(429);
  });
});

describe('profile', () => {
  it('requires a valid access token', async () => {
    expect((await request(client.app).get('/api/me')).status).toBe(401);
    expect((await getProfile('garbage')).status).toBe(401);
  });

  it('updates the display name and nothing else', async () => {
    const user = await createUser();
    const { accessToken } = await logIn(user.email);
    const update = (body: object) =>
      request(client.app).patch('/api/me').set('Authorization', `Bearer ${accessToken}`).send(body);

    const response = await update({ displayName: ' Sara ', email: 'other@example.com' });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ displayName: 'Sara', email: user.email });
    expect((await update({ displayName: ' ' })).status).toBe(400);
  });
});
