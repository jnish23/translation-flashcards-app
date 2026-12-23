import { defineConfig } from '@playwright/test';

const url = 'http://localhost:4175';
export default defineConfig({
  testDir: './tests',
  testMatch: '*.spec.ts',
  fullyParallel: true,
  use: {
    baseURL: url, permissions: ['microphone'], actionTimeout: 5000,
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
  },
  webServer: {
    command: 'npm run dev -- --port 4175 --strictPort',
    url,
    // Blank keys override .env.local, so a test can never spend credit or reach the real database.
    env: { APP_PASSCODE: 'only-for-browser-tests', ANTHROPIC_API_KEY: '', DATABASE_URL: '', GEMINI_API_KEY: '' },
  },
});
