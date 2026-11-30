/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
export default {
  testRunner: 'vitest',
  plugins: ['@stryker-mutator/vitest-runner'],
  vitest: { configFile: 'vitest.pg.config.ts' },
  mutate: ['src/acceso/**/*.ts', '!src/acceso/index.ts', '!src/acceso/tipos.ts'],
  reporters: ['clear-text', 'progress'],
  thresholds: { high: 90, low: 80, break: 80 },
  coverageAnalysis: 'perTest',
  concurrency: 1,
};
