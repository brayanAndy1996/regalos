import { defineConfig } from 'vitest/config';

// Spec 004 · Aislamiento entre tiendas contra Postgres real (`test:pg`), con el arnés de
// packages/db/test/arnes. Archivos en serie: comparten T1, T2 y la misma base.
export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // Los escenarios de regresion-005 montan la API y hacen argon2 real: un archivo tarda varios segundos.
    testTimeout: 180_000,
    hookTimeout: 300_000,
    fileParallelism: false,
    maxWorkers: 1,
  },
});
