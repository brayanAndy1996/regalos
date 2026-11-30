// ESLint para todo el monorepo. Reglas compartidas en packages/config (ADR 0016).
import base from './packages/config/eslint-base.mjs';

export default [
  ...base,
  {
    // pg-boss exige `any[]` en `executeSql` (tipo de su interfaz de base propia).
    files: ['packages/db/src/adaptador-boss.ts'],
    rules: { '@typescript-eslint/no-explicit-any': 'off' },
  },
];
