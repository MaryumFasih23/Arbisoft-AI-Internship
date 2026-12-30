import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

// The same tests in the other browsers. They need: npx playwright install firefox webkit msedge
const [api, ...servers] = base.webServer as { env: Record<string, string> }[];

export default defineConfig({
  ...base,
  projects: [
    { name: 'firefox', use: devices['Desktop Firefox'] },
    { name: 'safari', use: devices['iPhone 14'] },
    { name: 'edge', use: { ...devices['Desktop Edge'], channel: 'msedge' } },
  ],
  // Safari refuses secure cookies on http://localhost. Real installations use HTTPS.
  webServer: [{ ...api, env: { ...api!.env, COOKIE_SECURE: 'false' } }, ...servers] as never,
});
