import { defineConfig } from 'vitest/config';

// Las `*.spec.ts` son de Playwright (`test:e2e`): vitest no las corre.
export default defineConfig({
  test: { exclude: ['**/*.spec.ts', '**/node_modules/**'] },
});
