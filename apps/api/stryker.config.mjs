/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
export default {
  testRunner: 'vitest',
  plugins: ['@stryker-mutator/vitest-runner'],
  vitest: { configFile: 'vitest.pg.config.ts' },
  mutate: ['src/acceso/**/*.ts'],
  reporters: ['clear-text', 'progress'],
  thresholds: { high: 90, low: 80, break: 80 },
  coverageAnalysis: 'perTest',
  concurrency: 1,
  // El sandbox por defecto cambia la profundidad y apps/api/test/apoyo.ts importa el arnés de db por ruta relativa (H-T19-1).
  tempDirName: '../../.stryker-tmp',
};
