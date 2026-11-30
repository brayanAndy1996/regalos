// Spec 003 · T2: los clientes no importan la raíz de @regalos/config (P6) y las exenciones de CA-12.
// Usa la configuración real del monorepo (eslint.config.mjs), no una copia de sus opciones.
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const RAIZ = fileURLToPath(new URL('../../../', import.meta.url));
const eslint = new ESLint({ cwd: RAIZ });

async function importacionesProhibidas(codigo, archivo) {
  const [resultado] = await eslint.lintText(codigo, { filePath: `${RAIZ}${archivo}` });
  return resultado.messages.filter((m) => m.ruleId === 'no-restricted-imports');
}

const CLIENTES = [
  'apps/panel/src/app/x.ts',
  'apps/marketplace/src/app/x.ts',
  'apps/repartidor/src/x.ts',
  'apps/panel/next.config.ts',
  'apps/marketplace/src/instrumentation.ts',
];

describe('clientes y @regalos/config', () => {
  describe.each(CLIENTES)('%s', (archivo) => {
    it.each([
      ["import { cargarConfig } from '@regalos/config';"],
      ["import { crearLogger as c } from '@regalos/config'; c({ servicio: 'api' });"],
      ["export { esquemaApi } from '@regalos/config';"],
      ["import '@regalos/config';"],
    ])('prohíbe la raíz: %s', async (codigo) => {
      expect(await importacionesProhibidas(codigo, archivo)).toHaveLength(1);
    });

    it('permite la subruta /web', async () => {
      const codigo = "import { cargarConfigWeb, validarConfigWebAlArrancar } from '@regalos/config/web';";
      expect(await importacionesProhibidas(codigo, archivo)).toEqual([]);
    });

    it('sigue prohibiendo db (restricción previa)', async () => {
      expect(await importacionesProhibidas("import { db } from '@regalos/db';", archivo)).toHaveLength(1);
    });
  });

  it.each(['apps/api/src/x.ts', 'apps/worker/src/x.ts', 'packages/db/src/x.ts'])(
    'el servidor (%s) sí puede importar la raíz',
    async (archivo) => {
      expect(await importacionesProhibidas("import { cargarConfig } from '@regalos/config';", archivo)).toEqual([]);
    },
  );
});

/** Severidad efectiva de una regla para un archivo: 0 apagada, 2 error. */
async function severidad(archivo, regla) {
  const config = await eslint.calculateConfigForFile(`${RAIZ}${archivo}`);
  const valor = config?.rules?.[regla];
  const nivel = Array.isArray(valor) ? valor[0] : valor;
  return { off: 0, warn: 1, error: 2 }[nivel] ?? nivel ?? 0;
}

describe('exenciones de eslint.config.mjs (CA-12)', () => {
  const MIGRADOS = [
    'apps/api/src/main.ts',
    'apps/worker/src/main.ts',
    'apps/panel/src/app/page.tsx',
    'apps/marketplace/src/app/page.tsx',
    'packages/db/src/migrar.ts',
  ];

  it.each(MIGRADOS)('%s ya no está exento (sin process.env, sin console, aislamiento)', async (archivo) => {
    expect(await severidad(archivo, 'regalos/sin-process-env')).toBe(2);
    expect(await severidad(archivo, 'no-console')).toBe(2);
    expect(await severidad(archivo, 'regalos/aislamiento-db')).toBe(2);
  });

  it('packages/db/drizzle.config.ts sale de las exenciones (solo queda la de *.config.* en eslint-base)', async () => {
    expect(await severidad('packages/db/drizzle.config.ts', 'regalos/aislamiento-db')).toBe(2);
  });

  // 004 · CA-12: eco.ts (ahora en packages/aplicacion) y conexion.ts dejan de estar exentos de sin-process-env.
  it.each(['packages/aplicacion/src/plataforma/eco.ts', 'packages/db/src/conexion.ts'])(
    '%s ya no está exento de sin-process-env (CA-12 de la 004)',
    async (archivo) => {
      expect(await severidad(archivo, 'regalos/sin-process-env')).toBe(2);
    },
  );

  it('conexion.ts: process.env se reporta como error de sin-process-env', async () => {
    const [resultado] = await eslint.lintText('export const url = process.env.DATABASE_URL;', {
      filePath: `${RAIZ}packages/db/src/conexion.ts`,
    });
    expect(resultado.messages.filter((m) => m.ruleId === 'regalos/sin-process-env')).toHaveLength(1);
  });
});
