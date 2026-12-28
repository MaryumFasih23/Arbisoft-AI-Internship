import { parseEnv } from '../../src/config/env';

const required = {
  DATABASE_URL: 'postgresql://user@localhost:5432/app',
  JWT_SECRET: 'x'.repeat(32),
  SMTP_URL: 'smtp://localhost:1025',
  MAIL_FROM: 'app@example.com',
};

describe('parseEnv', () => {
  it('applies defaults and converts numbers', () => {
    const env = parseEnv({ ...required, APP_URL: 'http://localhost:5173/', PORT: '5000' });

    expect(env).toMatchObject({
      NODE_ENV: 'development',
      PORT: 5000,
      APP_URL: 'http://localhost:5173',
    });
  });

  it('keeps cookies secure unless told otherwise and rejects short secrets', () => {
    const source = { ...required, APP_URL: 'http://localhost:5173' };

    expect(parseEnv(source).COOKIE_SECURE).toBe(true);
    expect(() => parseEnv({ ...source, JWT_SECRET: 'short' })).toThrow('JWT_SECRET');
  });

  it('names the invalid variables', () => {
    expect(() => parseEnv({ ...required, APP_URL: 'not a url', PORT: '0' })).toThrow(
      /PORT[\s\S]*APP_URL|APP_URL[\s\S]*PORT/,
    );
  });
});
