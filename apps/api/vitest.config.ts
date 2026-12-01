import { defineConfig } from 'vitest/config';

// `test`: pruebas sin base de datos. Las que necesitan Postgres terminan en `.pg.test.ts` y van por `test:pg`.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    exclude: ['**/*.pg.test.ts', '**/node_modules/**', '**/dist/**'],
  },
});
