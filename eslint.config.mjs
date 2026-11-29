// ESLint para todo el monorepo. Reglas compartidas en packages/config (ADR 0016).
import base from './packages/config/eslint-base.mjs';

export default [
  ...base,
  // Deuda transitoria de la spec 001 (eco, arranque del worker y migraciones): leen process.env,
  // usan console y la conexión cruda porque aún no existen config validada, logger ni envoltorios (ADR 0008/0016).
  // Cada archivo sale de esta lista cuando lo migre su spec (acceso/config/logger). No agregar archivos nuevos aquí.
  {
    files: [
      'apps/api/src/eco.ts',
      'apps/api/src/main.ts',
      'apps/worker/src/main.ts',
      'apps/panel/src/app/page.tsx',
      'apps/marketplace/src/app/page.tsx',
      'packages/db/src/migrar.ts',
      'packages/db/src/conexion.ts',
      'packages/db/drizzle.config.ts',
    ],
    rules: {
      'regalos/sin-process-env': 'off',
      'regalos/aislamiento-db': 'off',
      'no-console': 'off',
    },
  },
  {
    // pg-boss exige `any[]` en `executeSql` (tipo de su interfaz de base propia).
    files: ['packages/db/src/adaptador-boss.ts'],
    rules: { '@typescript-eslint/no-explicit-any': 'off' },
  },
];
