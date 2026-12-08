import { defineConfig } from '@playwright/test';
import dotenv from 'dotenv';

dotenv.config();

const testDbUrl = process.env.TEST_DATABASE_URL;
if (!testDbUrl) {
  throw new Error('TEST_DATABASE_URL must be set (e.g. in .env) before running Playwright E2E tests.');
}

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45_000,
  expect: {
    timeout: 10_000
  },
  use: {
    baseURL: 'http://127.0.0.1:5173',
    headless: true,
    trace: 'retain-on-failure'
  },
  webServer: [
    {
      command: `DATABASE_URL="${testDbUrl}" PORT=4000 CORS_ORIGIN="http://127.0.0.1:5173" NODE_ENV=test node dist/src/server.js`,
      port: 4000,
      reuseExistingServer: false,
      timeout: 30_000
    },
    {
      command: 'cd frontend && npx vite --host 127.0.0.1 --port 5173 --strictPort',
      port: 5173,
      reuseExistingServer: false,
      timeout: 30_000
    }
  ]
});
