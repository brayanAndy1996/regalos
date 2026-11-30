// Spec 004 · T8 · Escenarios ocultos contra Postgres real. Solo los corre y los lee el tester.
// Uso (desde la raíz, con el Postgres de infra/compose.dev.yml arriba):
//   pnpm --filter @regalos/db exec vitest run --config ../../docs/specs/004-aislamiento-tiendas/holdout/vitest.config.ts
// Sin `vitest/config`: esta carpeta no es un paquete y no resuelve dependencias por sí misma; las que
// usan los escenarios se toman de packages/db (las mismas versiones que el código bajo prueba).
import { fileURLToPath } from 'node:url';

const aqui = fileURLToPath(new URL('.', import.meta.url));
const modulosDb = fileURLToPath(new URL('../../../../packages/db/node_modules/', import.meta.url));

export default {
  root: aqui,
  resolve: {
    alias: [
      { find: /^drizzle-orm$/, replacement: `${modulosDb}drizzle-orm/index.js` },
      { find: /^vitest$/, replacement: `${modulosDb}vitest/dist/index.js` },
    ],
  },
  test: {
    include: ['*.oculto.test.ts'],
    // En serie: comparten T1, T2 y la misma base con el arnés.
    fileParallelism: false,
    maxWorkers: 1,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
};
