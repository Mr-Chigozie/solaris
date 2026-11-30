import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    env: { NODE_ENV: 'test' },
    setupFiles: ['dotenv/config'],
    fileParallelism: false,
    // Database-backed tests (billing cycles may briefly wait for the advisory lock held by a running dev API).
    testTimeout: 20_000,
    include: ['tests/**/*.test.ts'],
  },
});
