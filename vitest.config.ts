import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['**/__tests__/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,tsx,jsx}'],
    passWithNoTests: true,
    environment: 'node',
    globals: true,
    coverage: {
      provider: 'c8',
      reporter: ['text', 'lcov']
    }
  }
});
