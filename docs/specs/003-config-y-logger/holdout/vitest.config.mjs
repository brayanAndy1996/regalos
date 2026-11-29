// Escenarios ocultos de la 003. Solo el tester los lee y los corre (T4 los escribe, T14 los ejecuta).
// Correr desde la raíz del repo:
//   pnpm --filter @regalos/config exec vitest run --config ../../docs/specs/003-config-y-logger/holdout/vitest.config.mjs
// Un solo escenario: agrega su prefijo al final (p. ej. `EO-1`).
// Objeto plano (sin `defineConfig`): `vitest/config` no se resuelve desde docs/.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));

export default {
  root: aqui,
  test: {
    include: ['EO-*.test.ts'],
    globalSetup: ['./preparar.mjs'],
    testTimeout: 60_000,
    hookTimeout: 900_000,
    fileParallelism: false,
  },
};
