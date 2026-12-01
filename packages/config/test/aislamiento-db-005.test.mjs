// Spec 005 · T8 · Lint de `enAcceso` y sus constructores (ADR 0020, «Envoltorio: ESLint»; plan, Checklist).
// `enAcceso`, `crearContextoAccesoGlobal` y `contextoAccesoDeTienda` solo en `packages/aplicacion/src/acceso`,
// `packages/db` y pruebas (`tests/**` y `**/test/**`). Los tipos (`ContextoAcceso`) se usan en cualquier carpeta.
// El punto de entrada es la configuración real del monorepo (`eslint.config.mjs`), con los mismos accesos
// indirectos que ya revisa la regla (B-6 de 004): espacio de nombres, desestructuración, `import()` y alias.
// No fija el `messageId` (lo elige T13): basta que la regla `aislamiento-db` avise. Datos inventados.
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const RAIZ = fileURLToPath(new URL('../../../', import.meta.url));
const eslint = new ESLint({ cwd: RAIZ });

async function avisosDeAislamiento(codigo, archivo) {
  const [resultado] = await eslint.lintText(codigo, { filePath: `${RAIZ}${archivo}` });
  const fatales = resultado.messages.filter((m) => m.fatal);
  expect(fatales, `el lint no pudo leer ${archivo}`).toEqual([]);
  return resultado.messages.filter((m) => m.ruleId?.endsWith('aislamiento-db'));
}

const NOMBRES = ['enAcceso', 'crearContextoAccesoGlobal', 'contextoAccesoDeTienda'];

/** Cada nombre por cada camino de importación que revisa la regla. */
const CAMINOS = NOMBRES.flatMap((nombre) => [
  [`import { ${nombre} } from '@regalos/db';`],
  [`import { ${nombre} as otro } from '@regalos/db'; otro();`],
  [`export { ${nombre} } from '@regalos/db';`],
  [`import * as db from '@regalos/db'; db.${nombre}();`],
  [`import * as db from '@regalos/db'; db['${nombre}']();`],
  [`const { ${nombre} } = await import('@regalos/db');`],
  [`const m = await import('@regalos/db'); m.${nombre}();`],
  [`import * as db from '@regalos/db'; const otro = db; otro.${nombre}();`],
]);

describe('eslint.config.mjs · enAcceso y sus constructores (ADR 0020)', () => {
  describe.each([
    'packages/aplicacion/src/acceso/ingresar.ts',
    'packages/aplicacion/src/acceso/usuarios/crear.ts',
    'packages/db/src/envoltorios.ts',
    'packages/db/src/index.ts',
    'packages/db/test/acceso.pg.test.ts',
    'packages/aplicacion/test/acceso/ingresar.pg.test.ts',
    'apps/api/test/acceso.pg.test.ts',
    'tests/aislamiento/test/http-co09.pg.test.ts',
  ])('permitido en %s', (archivo) => {
    it.each(CAMINOS)('%s', async (codigo) => {
      expect(await avisosDeAislamiento(codigo, archivo)).toEqual([]);
    });
  });

  describe.each([
    'apps/api/src/acceso/acceso.guard.ts',
    'apps/api/src/acceso/acceso.controller.ts',
    'apps/api/src/pedidos/pedidos.controller.ts',
    'apps/api/src/main.ts',
    'apps/worker/src/main.ts',
    'packages/aplicacion/src/pedidos/crear.ts',
    'packages/aplicacion/src/plataforma/eco.ts',
    'packages/aplicacion/src/index.ts',
    // Prefijos y homónimos: solo vale `packages/aplicacion/src/acceso/`.
    'packages/aplicacion/src/accesorios/x.ts',
    'packages/aplicacion/src/acceso-extra/x.ts',
    'packages/aplicacion/src/pedidos/acceso/x.ts',
    'packages/dominio/src/acceso/x.ts',
    'apps/api/src/accesorios/x.ts',
  ])('prohibido en %s', (archivo) => {
    it.each(CAMINOS)('%s', async (codigo) => {
      const avisos = await avisosDeAislamiento(codigo, archivo);
      expect(avisos.length, `${archivo} debía avisar: ${codigo}`).toBeGreaterThan(0);
    });
  });

  it('el tipo ContextoAcceso se importa en cualquier carpeta', async () => {
    const codigo = "import type { ContextoAcceso } from '@regalos/db'; import { type ContextoAcceso as C } from '@regalos/db';";
    expect(await avisosDeAislamiento(codigo, 'packages/aplicacion/src/pedidos/crear.ts')).toEqual([]);
    expect(await avisosDeAislamiento(codigo, 'apps/api/src/acceso/acceso.guard.ts')).toEqual([]);
  });

  it('el guard sigue pudiendo construir ContextoTienda (004) y sin tocar enAcceso', async () => {
    const codigo = "import { crearContextoTienda, crearContextoPlataforma } from '@regalos/db';";
    expect(await avisosDeAislamiento(codigo, 'apps/api/src/acceso/acceso.guard.ts')).toEqual([]);
  });
});
