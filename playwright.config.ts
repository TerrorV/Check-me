import { defineConfig, devices } from '@playwright/test';

// End-to-end tests (CM-037). Run them with scripts/e2e.sh, which starts the API on a temporary
// database and the built client, and sets CHECKME_E2E_BASE_URL to the client's origin.
const baseURL = process.env.CHECKME_E2E_BASE_URL;
if (baseURL === undefined || baseURL === '') {
  throw new Error('CHECKME_E2E_BASE_URL is not set; run the end-to-end tests with scripts/e2e.sh');
}

export default defineConfig({
  testDir: './e2e',
  testMatch: '*.e2e.ts', // not *.spec.ts / *.test.ts, which Vitest would pick up
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: true,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  outputDir: process.env.CHECKME_E2E_OUTPUT_DIR ?? 'test-results',
  use: {
    ...devices['Desktop Chrome'],
    baseURL,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium' }],
});
