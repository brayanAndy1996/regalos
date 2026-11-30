// Spec 004 · T13 · Ronda adversarial 1: `enPlataforma` y `crearContextoTienda` fuera de las carpetas autorizadas
// (CA-7, Alcance «Lint») por caminos que la regla `aislamiento-db` no sigue. Datos inventados (Ley 29733).
import regla from '../eslint-plugin-regalos/reglas/aislamiento-db.mjs';
import { nuevoProbador } from './ayuda-eslint.mjs';

const FUERA = 'apps/api/src/pedidos/pedidos.service.ts';

// Hallazgo A-11 (baja): la regla sigue `import * as db` y `(await import('@regalos/db')).x`, pero no el módulo
// dinámico guardado en una variable (`const m = await import(...)`, `.then((m) => m.x)`), un alias del espacio de
// nombres ni la clave con plantilla (`db[\`enPlataforma\`]`): así se usa `enPlataforma` (ve todas las tiendas)
// fuera de la lista cerrada sin que falle el lint. Causa raíz: `espacios` solo se llena con
// `ImportNamespaceSpecifier` y `propiedadDe` solo acepta literales de texto (aislamiento-db.mjs).
nuevoProbador().run('T13 · aislamiento-db · evasiones', regla, {
  valid: [],
  invalid: [
    {
      code: "const m = await import('@regalos/db'); await m.enPlataforma(ctx, async () => 1);",
      filename: FUERA,
      errors: [{ messageId: 'plataforma' }],
    },
    {
      code: "import('@regalos/db').then((m) => m.enPlataforma(ctx, async () => 1));",
      filename: FUERA,
      errors: [{ messageId: 'plataforma' }],
    },
    {
      code: "import * as db from '@regalos/db'; const otro = db; otro.enPlataforma(ctx, async () => 1);",
      filename: FUERA,
      errors: [{ messageId: 'plataforma' }],
    },
    {
      code: "import * as db from '@regalos/db'; db[`enPlataforma`](ctx, async () => 1);",
      filename: FUERA,
      errors: [{ messageId: 'plataforma' }],
    },
    {
      code: "const m = await import('@regalos/db'); m.crearContextoTienda('0192f0a0-0000-7000-8000-000000000001');",
      filename: 'packages/aplicacion/src/pedidos/crear.ts',
      errors: [{ messageId: 'contextoTienda' }],
    },
  ],
});
