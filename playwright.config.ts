import { defineConfig } from '@playwright/test';

const url = 'http://127.0.0.1:3398';
export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  use: { baseURL: url, launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined } },
  webServer: {
    command: 'node e2e/start.mjs', url: `${url}/api/health`, reuseExistingServer: false, timeout: 60_000,
    env: { DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://portal:portal@127.0.0.1/portal_test', PORT: '3398' },
  },
});
