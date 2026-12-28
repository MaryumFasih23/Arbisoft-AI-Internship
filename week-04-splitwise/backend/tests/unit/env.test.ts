import { parseEnv } from '../../src/config/env';

const database = { DATABASE_URL: 'postgresql://user@localhost:5432/app' };

describe('parseEnv', () => {
  it('applies defaults and converts numbers', () => {
    const env = parseEnv({ ...database, APP_URL: 'http://localhost:5173/', PORT: '5000' });

    expect(env).toMatchObject({
      NODE_ENV: 'development',
      PORT: 5000,
      APP_URL: 'http://localhost:5173',
    });
  });

  it('names the invalid variables', () => {
    expect(() => parseEnv({ ...database, APP_URL: 'not a url', PORT: '0' })).toThrow(
      /PORT[\s\S]*APP_URL|APP_URL[\s\S]*PORT/,
    );
  });
});
