import 'dotenv/config';

const { TEST_DATABASE_URL } = process.env;

// The tests delete data, so they must never reach a development or production database.
if (!TEST_DATABASE_URL || !new URL(TEST_DATABASE_URL).pathname.includes('test')) {
  throw new Error('Set TEST_DATABASE_URL to a database with "test" in its name.');
}

process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.APP_URL = 'http://localhost:5173';
process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.DATABASE_POOL_SIZE = '5';
