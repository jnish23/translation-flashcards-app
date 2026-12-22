import { defineConfig } from '@playwright/test';

const url = 'http://localhost:4175';
export default defineConfig({
  testDir: './tests',
  testMatch: '*.spec.ts',
  use: { baseURL: url, launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } },
  webServer: {
    command: 'npm run dev -- --port 4175 --strictPort',
    url,
    // Blank keys override .env.local, so a test can never spend credit or reach the real database.
    env: { APP_PASSCODE: 'only-for-browser-tests', ANTHROPIC_API_KEY: '', DATABASE_URL: '' },
  },
});
