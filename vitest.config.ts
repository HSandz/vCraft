import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['apps/api/dist/**/*.spec.js', 'apps/web/src/**/*.test.ts'],
  },
});
