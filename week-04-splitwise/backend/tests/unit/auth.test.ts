import jwt from 'jsonwebtoken';
import { env } from '../../src/config/env';
import { createAccessToken, verifyAccessToken } from '../../src/modules/auth/access-token';
import { loginSchema, registerSchema } from '../../src/modules/auth/auth.schemas';
import { hashPassword, verifyPassword } from '../../src/modules/auth/password';

const userId = '018f4e6a-7c1b-7000-8000-000000000001';
const sessionId = '018f4e6a-7c1b-7000-8000-000000000002';

describe('passwords', () => {
  it('are hashed with Argon2id and can be verified', async () => {
    const hash = await hashPassword('correct horse battery');

    expect(hash).toMatch(/^\$argon2id\$/);
    await expect(verifyPassword(hash, 'correct horse battery')).resolves.toBe(true);
    await expect(verifyPassword(hash, 'wrong horse battery')).resolves.toBe(false);
  });

  it('never match for unknown users', async () => {
    await expect(verifyPassword(undefined, 'password of nobody')).resolves.toBe(false);
  });
});

describe('access tokens', () => {
  afterEach(() => jest.useRealTimers());

  it('identify the user and session', () => {
    expect(verifyAccessToken(createAccessToken(userId, sessionId))).toEqual({ userId, sessionId });
  });

  it('expire after ten minutes', () => {
    jest.useFakeTimers();
    const token = createAccessToken(userId, sessionId);

    jest.advanceTimersByTime(9 * 60_000);
    expect(verifyAccessToken(token)).toBeDefined();
    jest.advanceTimersByTime(2 * 60_000);
    expect(verifyAccessToken(token)).toBeUndefined();
  });

  it('are rejected with another secret, audience or algorithm', () => {
    const claims = { sub: userId, sid: sessionId, iss: 'shared-expenses' };
    const valid = { ...claims, aud: 'shared-expenses-api' };

    expect(verifyAccessToken(jwt.sign(valid, 'x'.repeat(32)))).toBeUndefined();
    expect(verifyAccessToken(jwt.sign({ ...claims, aud: 'x' }, env.JWT_SECRET))).toBeUndefined();
    expect(verifyAccessToken(jwt.sign(valid, null, { algorithm: 'none' }))).toBeUndefined();
    expect(verifyAccessToken('not a token')).toBeUndefined();
  });
});

describe('auth validation', () => {
  const input = {
    email: 'amna@example.com',
    displayName: 'Amna',
    password: 'long enough password',
  };

  it('normalizes emails and names', () => {
    expect(
      registerSchema.parse({ ...input, email: ' Amna@Example.com ', displayName: ' Amna ' }),
    ).toEqual(input);
  });

  it.each([
    ['email', 'not-an-email'],
    ['displayName', '   '],
    ['displayName', 'x'.repeat(81)],
    ['password', 'short'],
    ['password', 'x'.repeat(129)],
  ])('rejects an invalid %s', (field, value) => {
    const result = registerSchema.safeParse({ ...input, [field]: value });

    expect(result.error?.issues[0]?.path).toEqual([field]);
  });

  it('does not reveal the password rules at login', () => {
    expect(loginSchema.safeParse({ email: input.email, password: 'short' }).success).toBe(true);
  });
});
