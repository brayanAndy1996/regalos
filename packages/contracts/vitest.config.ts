import { defineConfig } from 'vitest/config';

// Una sola zona: lo usan `cobertura` y `mutantes` (Stryker impone su propio `pool`).
// La prueba de la zona termina en `.zona.test.ts` y solo corre con `vitest.zonas.config.ts`.
export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    exclude: ['**/*.zona.test.ts', '**/node_modules/**', '**/dist/**'],
    coverage: {
      provider: 'v8',
      include: ['src/errores-valor.ts', 'src/dinero.ts', 'src/tiempo.ts', 'src/textos.ts'],
      thresholds: { perFile: true, lines: 90, branches: 90 },
    },
  },
});
