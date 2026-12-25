import { defineConfig, devices } from '@playwright/test';

const isCI = Boolean(process.env.CI);
const port = Number(process.env.PLAYWRIGHT_PORT || 4173);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('Invalid Playwright port');
}

export default defineConfig({
  testDir: './tests/e2e',

  fullyParallel: false,
  workers: 1,
  forbidOnly: true,
  retries: 0,

  reporter: isCI
    ? [['github']]
    : [['list'], ['html', { open: 'never' }]],

  use: {
    baseURL: `http://localhost:${port}`,
    trace: isCI ? 'off' : 'retain-on-failure',
    screenshot: isCI ? 'off' : 'only-on-failure',
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],

  globalSetup: './tests/e2e/start.ts',
});