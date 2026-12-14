import { defineConfig } from '@playwright/test';
import dotenv from 'dotenv';

dotenv.config();

const testDbUrl = process.env.TEST_DATABASE_URL;
if (!testDbUrl) {
  throw new Error('TEST_DATABASE_URL must be set (e.g. in .env) before running Playwright E2E tests.');
}

// Uses its own ports, so it can run while the development servers (4000 and 5173) are up.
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
    baseURL: 'http://127.0.0.1:5183',
    headless: true,
    trace: 'retain-on-failure'
  },
  webServer: [
    {
      command: `DATABASE_URL="${testDbUrl}" PORT=4010 CORS_ORIGIN="http://127.0.0.1:5183" NODE_ENV=test node dist/src/server.js`,
      port: 4010,
      reuseExistingServer: false,
      timeout: 30_000
    },
    {
      command: 'cd frontend && VITE_PROXY_TARGET=http://localhost:4010 npx vite --host 127.0.0.1 --port 5183 --strictPort',
      port: 5183,
      reuseExistingServer: false,
      timeout: 30_000
    }
  ]
});
