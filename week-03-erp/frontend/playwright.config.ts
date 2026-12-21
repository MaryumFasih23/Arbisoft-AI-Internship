import { defineConfig, devices } from "@playwright/test";
import { API_PORT, serverEnvironment, WEB_PORT } from "./e2e/environment";

const python = serverEnvironment.PYTHON;

export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/globalSetup.ts",
  // The scenarios share one database, and the statistics count every login in it.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: "retain-on-failure",
    timezoneId: "Asia/Karachi",
  },
  projects: [{ name: "chromium", use: devices["Desktop Chrome"] }],
  webServer: [
    {
      command: `${python} -m alembic upgrade head && ${python} -m uvicorn app.main:create_app --factory --port ${API_PORT}`,
      cwd: "..",
      env: serverEnvironment,
      url: `http://localhost:${API_PORT}/health/ready`,
    },
    {
      command: `npm run build && npm run preview -- --port ${WEB_PORT} --strictPort`,
      env: { API_PROXY_TARGET: `http://localhost:${API_PORT}` },
      url: `http://localhost:${WEB_PORT}`,
    },
  ],
});
