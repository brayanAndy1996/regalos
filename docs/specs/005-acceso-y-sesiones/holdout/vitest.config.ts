// Spec 005 · T9 · Escenarios ocultos por HTTP contra Postgres real. Solo los corre y los lee el tester.
// Uso (desde la raíz, con un Postgres de infra/compose.dev.yml arriba, las migraciones aplicadas y, si no es el
// 5432, `POSTGRES_PUERTO=<puerto>`):
//   POSTGRES_PUERTO=55439 pnpm --filter @regalos/api exec vitest run --config ../../docs/specs/005-acceso-y-sesiones/holdout/vitest.config.ts
// Un solo escenario: agrega su prefijo al final (p. ej. `EO-1`). `preparar.mjs` compila la API y sus paquetes
// (`HOLDOUT_SIN_COMPILAR=1` lo omite). Sin `vitest/config`: esta carpeta no es un paquete y no resuelve dependencias.
import { fileURLToPath } from 'node:url';

const aqui = fileURLToPath(new URL('.', import.meta.url));
const modulosApi = fileURLToPath(new URL('../../../../apps/api/node_modules/', import.meta.url));
const puerto = process.env.POSTGRES_PUERTO ?? '5432';
const base = `localhost:${puerto}/regalos`;

export default {
  root: aqui,
  resolve: {
    alias: [{ find: /^vitest$/, replacement: `${modulosApi}vitest/dist/index.js` }],
  },
  test: {
    include: ['EO-*.test.ts'],
    // `HOLDOUT_SIN_COMPILAR=1` omite la compilación: se lee aquí (los archivos de config pueden leer el entorno) y no en `preparar.mjs`.
    globalSetup: process.env.HOLDOUT_SIN_COMPILAR === '1' ? [] : ['./preparar.mjs'],
    env: {
      ENTORNO: 'desarrollo',
      DATABASE_URL: `postgres://regalos_app:regalos_app_dev@${base}`,
      DATABASE_URL_COLA: `postgres://regalos_cola:regalos_cola_dev@${base}`,
      DATABASE_URL_MIGRADOR: `postgres://regalos_migrador:regalos_migrador_dev@${base}`,
      DATABASE_URL_ADMIN: `postgres://regalos:regalos_dev@${base}`,
    },
    // En serie: comparten la misma base y el mismo puerto de IP para los límites de intentos.
    fileParallelism: false,
    maxWorkers: 1,
    testTimeout: 180_000,
    hookTimeout: 300_000,
  },
};
