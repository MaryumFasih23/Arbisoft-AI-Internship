import { existsSync } from 'node:fs';
import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import { APP_URL, MAIL_URL } from './urls';

const backend = path.join(__dirname, '../backend');
const frontend = path.join(__dirname, '../frontend');
const envFile = path.join(backend, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const databaseUrl = process.env.E2E_DATABASE_URL;
if (!databaseUrl) throw new Error('Set E2E_DATABASE_URL to a separate database.');

// Uses its own ports, so the tests can run next to the development servers.
export default defineConfig({
  testDir: '.',
  outputDir: 'test-results',
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: APP_URL, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: devices['Desktop Chrome'] },
    { name: 'mobile', use: devices['Pixel 7'] },
  ],
  webServer: [
    {
      command: 'npx prisma migrate deploy && node dist/server.js',
      cwd: backend,
      url: 'http://localhost:4100/api/health',
      env: {
        NODE_ENV: 'production',
        PORT: '4100',
        LOG_LEVEL: 'warn',
        APP_URL,
        DATABASE_URL: databaseUrl,
        JWT_SECRET: 'end-to-end-secret-that-is-only-used-in-tests',
        COOKIE_SECURE: 'true',
        SMTP_URL: 'smtp://localhost:1125',
        MAIL_FROM: 'Shared Expenses <no-reply@example.com>',
        RATE_LIMIT_FACTOR: '100',
      },
    },
    {
      command: 'npm run mail',
      cwd: backend,
      url: `${MAIL_URL}/messages`,
      env: { MAIL_SMTP_PORT: '1125', MAIL_HTTP_PORT: '8125' },
    },
    {
      command: 'npm run preview -- --port 5174',
      cwd: frontend,
      url: APP_URL,
      env: { API_URL: 'http://localhost:4100' },
    },
  ],
});
