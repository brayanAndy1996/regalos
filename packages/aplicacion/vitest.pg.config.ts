import { defineConfig } from 'vitest/config';

// Pruebas contra Postgres real: archivos en serie para no pisar el estado compartido.
export default defineConfig({
  test: {
    include: ['test/**/*.pg.test.ts'],
    fileParallelism: false,
    maxWorkers: 1,
    coverage: {
      provider: 'v8',
      include: ['src/acceso/**/*.ts'],
      exclude: ['src/acceso/index.ts', 'src/acceso/tipos.ts'],
      thresholds: { perFile: true, lines: 90, branches: 90 },
    },
  },
});
