import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['**/__tests__/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,tsx,jsx}'],
    exclude: ['**/node_modules/**', '**/dist/**', '**/.next/**', '**/.git/**'],
    passWithNoTests: true,
    environment: 'node',
    globals: true,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov']
    }
  }
});
