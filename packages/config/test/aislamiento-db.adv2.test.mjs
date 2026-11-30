// Spec 004 · T15 · Ronda adversarial 2: `enPlataforma` fuera de las carpetas autorizadas (CA-7) por caminos que la
// regla `aislamiento-db` corregida en T14 sigue sin ver. Datos inventados (Ley 29733).
import regla from '../eslint-plugin-regalos/reglas/aislamiento-db.mjs';
import { nuevoProbador } from './ayuda-eslint.mjs';

const FUERA = 'apps/api/src/pedidos/pedidos.service.ts';

// Hallazgo B-6 (baja): la regla sigue el módulo `@regalos/db` como objeto de un `MemberExpression` o de una
// desestructuración con propiedades nombradas, pero no cuando el módulo entra como argumento (`Reflect.get(db, …)`,
// una función que recibe `await import(…)`) ni en el resto de una desestructuración (`const { ...resto } = db`).
// Así `enPlataforma` (ve todas las tiendas) se usa fuera de la lista cerrada con el lint en verde. Causa raíz:
// `esModuloDb`/`revisarPatron` enumeran formas de acceso en vez de prohibir que el espacio de nombres salga de un
// acceso estático (aislamiento-db.mjs; `revisarPatron` salta todo lo que no es `Property`).
nuevoProbador().run('T15 · aislamiento-db · evasiones de la ronda 2', regla, {
  valid: [],
  invalid: [
    {
      code: "import * as db from '@regalos/db'; await Reflect.get(db, 'enPlataforma')(ctx, async () => 1);",
      filename: FUERA,
      errors: [{ messageId: 'plataforma' }],
    },
    {
      code: "import * as db from '@regalos/db'; const { ...resto } = db; await resto.enPlataforma(ctx, async () => 1);",
      filename: FUERA,
      errors: [{ messageId: 'plataforma' }],
    },
    {
      code: "const usar = (m) => m.enPlataforma(ctx, async () => 1); await usar(await import('@regalos/db'));",
      filename: FUERA,
      errors: [{ messageId: 'plataforma' }],
    },
  ],
});
