// Spec 004 · T7: lint del aislamiento (Alcance «Lint»; CA-7 y CA-11).
// - El constructor de `ContextoTienda` (`crearContextoTienda`) solo se importa en `packages/db`, en pruebas
//   (`tests/**` y `**/test/**`) y en `apps/api/src/acceso` (guard de 005). El tipo `ContextoTienda` se usa en todas partes.
// - `enPlataforma` fuera de las carpetas autorizadas falla; las pruebas están autorizadas.
// Dos puntos de entrada: la regla sola (RuleTester) y la configuración real del monorepo (`eslint.config.mjs`).
// Datos inventados (Ley 29733).
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';
import regla from '../eslint-plugin-regalos/reglas/aislamiento-db.mjs';
import { nuevoProbador } from './ayuda-eslint.mjs';

const T1 = '0192f0a0-0000-7000-8000-000000000001';

// ── La regla sola ──────────────────────────────────────────────────────────────────────────────────────────────
nuevoProbador().run('aislamiento-db · constructor de ContextoTienda', regla, {
  valid: [
    { code: `import { crearContextoTienda } from '@regalos/db'; crearContextoTienda('${T1}');`, filename: 'packages/db/src/envoltorios.ts' },
    { code: "import { crearContextoTienda } from './contexto.js';", filename: 'packages/db/src/index.ts' },
    // El tipo y los envoltorios no construyen contextos: permitidos fuera.
    { code: "import type { ContextoTienda } from '@regalos/db';", filename: 'packages/aplicacion/src/pedidos/crear.ts' },
    { code: "import { enTienda, type ContextoTienda } from '@regalos/db';", filename: 'apps/api/src/pedidos/pedidos.service.ts' },
  ],
  invalid: [
    { code: "import { crearContextoTienda } from '@regalos/db';", filename: 'packages/aplicacion/src/pedidos/crear.ts', errors: [{ messageId: 'contextoTienda' }] },
    { code: "import { crearContextoTienda as c } from '@regalos/db';", filename: 'apps/api/src/pedidos/pedidos.service.ts', errors: [{ messageId: 'contextoTienda' }] },
    { code: "import { enTienda, crearContextoTienda } from '@regalos/db';", filename: 'apps/worker/src/main.ts', errors: [{ messageId: 'contextoTienda' }] },
    { code: "export { crearContextoTienda } from '@regalos/db';", filename: 'packages/aplicacion/src/index.ts', errors: [{ messageId: 'contextoTienda' }] },
    {
      code: `import * as db from '@regalos/db'; db.crearContextoTienda('${T1}');`,
      filename: 'packages/aplicacion/src/pedidos/crear.ts',
      errors: [{ messageId: 'contextoTienda' }],
    },
  ],
});

// ── La configuración real ──────────────────────────────────────────────────────────────────────────────────────
const RAIZ = fileURLToPath(new URL('../../../', import.meta.url));
const eslint = new ESLint({ cwd: RAIZ });

async function mensajesAislamiento(codigo, archivo) {
  const [resultado] = await eslint.lintText(codigo, { filePath: `${RAIZ}${archivo}` });
  const fatales = resultado.messages.filter((m) => m.fatal);
  expect(fatales, `el lint no pudo leer ${archivo}`).toEqual([]);
  return resultado.messages.filter((m) => m.ruleId?.endsWith('aislamiento-db'));
}

const IMPORTAR_CONSTRUCTOR = [
  ["import { crearContextoTienda } from '@regalos/db';"],
  [`import { crearContextoTienda as c } from '@regalos/db'; c('${T1}');`],
  ["export { crearContextoTienda } from '@regalos/db';"],
  [`import * as db from '@regalos/db'; db.crearContextoTienda('${T1}');`],
];

describe('eslint.config.mjs · constructor de ContextoTienda', () => {
  describe.each([
    'packages/db/src/envoltorios.ts',
    'packages/db/test/contexto.test.ts',
    'tests/aislamiento/co-09.test.ts',
    'packages/aplicacion/test/pedidos.test.ts',
    'apps/api/src/acceso/guard.ts',
    'apps/api/src/acceso/sesion/leer-sesion.ts',
  ])('permitido en %s', (archivo) => {
    it.each(IMPORTAR_CONSTRUCTOR)('%s', async (codigo) => {
      expect(await mensajesAislamiento(codigo, archivo)).toEqual([]);
    });
  });

  describe.each([
    'apps/api/src/pedidos/pedidos.controller.ts',
    'apps/api/src/main.ts',
    // Prefijos y homónimos: solo vale `apps/api/src/acceso/`.
    'apps/api/src/accesorios/x.ts',
    'apps/api/src/pedidos/acceso/x.ts',
    'packages/aplicacion/src/acceso/x.ts',
    'packages/aplicacion/src/pedidos/crear.ts',
    'packages/aplicacion/src/plataforma/eco.ts',
    'apps/worker/src/main.ts',
  ])('prohibido en %s', (archivo) => {
    it.each(IMPORTAR_CONSTRUCTOR)('%s', async (codigo) => {
      const mensajes = await mensajesAislamiento(codigo, archivo);
      expect(mensajes.map((m) => m.messageId)).toContain('contextoTienda');
    });
  });

  it('el tipo ContextoTienda se importa en cualquier carpeta', async () => {
    const codigo = "import { enTienda, type ContextoTienda } from '@regalos/db'; import type { ContextoTienda as C } from '@regalos/db';";
    expect(await mensajesAislamiento(codigo, 'packages/aplicacion/src/pedidos/crear.ts')).toEqual([]);
  });
});

const IMPORTAR_PLATAFORMA = [
  ["import { enPlataforma } from '@regalos/db';"],
  ["import { enPlataforma as p } from '@regalos/db'; await p(ctx, async () => 1);"],
  ["import * as db from '@regalos/db'; await db.enPlataforma(ctx, async () => 1);"],
];

describe('eslint.config.mjs · enPlataforma (CA-7)', () => {
  describe.each([
    'packages/aplicacion/src/plataforma/eco.ts',
    'packages/db/src/envoltorios.ts',
    'packages/db/test/envoltorios.pg.test.ts',
    'tests/aislamiento/plataforma.test.ts',
    'packages/aplicacion/test/plataforma.test.ts',
  ])('permitido en %s', (archivo) => {
    it.each(IMPORTAR_PLATAFORMA)('%s', async (codigo) => {
      expect(await mensajesAislamiento(codigo, archivo)).toEqual([]);
    });
  });

  describe.each([
    'packages/aplicacion/src/pedidos/crear.ts',
    'packages/aplicacion/src/plataformas/x.ts',
    'apps/api/src/pedidos/pedidos.service.ts',
  ])('prohibido en %s', (archivo) => {
    it.each(IMPORTAR_PLATAFORMA)('%s', async (codigo) => {
      const mensajes = await mensajesAislamiento(codigo, archivo);
      expect(mensajes.map((m) => m.messageId)).toContain('plataforma');
    });
  });
});
