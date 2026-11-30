import { defineConfig } from 'vitest/config';

// Spec 004 · Aislamiento entre tiendas contra Postgres real (`test:pg`), con el arnés de
// packages/db/test/arnes. Archivos en serie: comparten T1, T2 y la misma base.
export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    fileParallelism: false,
    maxWorkers: 1,
  },
});
