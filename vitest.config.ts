import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    globals: false,
    setupFiles: ['tests/setup.ts'],
    fileParallelism: false,
    testTimeout: 15000,
    hookTimeout: 20000
  }
});
