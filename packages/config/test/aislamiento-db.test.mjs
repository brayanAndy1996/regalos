import regla from '../eslint-plugin-regalos/reglas/aislamiento-db.mjs';
import { nuevoProbador } from './ayuda-eslint.mjs';

nuevoProbador().run('aislamiento-db', regla, {
  valid: [
    // Corregido: se usa el envoltorio, no la conexión.
    { code: "import { enTienda } from '@regalos/db';", filename: 'packages/aplicacion/src/pedidos/crear.ts' },
    { code: "import { comprobarConexion } from '@regalos/db';", filename: 'apps/api/src/salud/salud.controller.ts' },
    // Dentro de packages/db todo se permite.
    { code: "import pg from 'pg'; import { pgTable } from 'drizzle-orm/pg-core'; import { obtenerDb } from './conexion.js';", filename: 'packages/db/src/conexion.ts' },
    { code: "import { enPlataforma } from '@regalos/db';", filename: 'packages/aplicacion/src/plataforma/tiendas.ts' },
    { code: "import { tablaDeTienda } from '@regalos/db';", filename: 'packages/aplicacion/src/x.ts' },
    {
      code: "import { enPlataforma } from '@regalos/db';",
      filename: 'packages/aplicacion/src/pedidos/crear.ts',
      options: [{ carpetasEnPlataforma: ['packages/aplicacion/src/pedidos'] }]
    },
  ],
  invalid: [
    { code: "import pg from 'pg';", filename: 'packages/aplicacion/src/x.ts', errors: [{ messageId: 'cliente' }] },
    { code: "import { drizzle } from 'drizzle-orm/node-postgres';", filename: 'apps/api/src/x.ts', errors: [{ messageId: 'cliente' }] },
    { code: "import { obtenerDb } from '@regalos/db';", filename: 'apps/api/src/x.ts', errors: [{ messageId: 'conexion' }] },
    { code: "import { obtenerPool } from '@regalos/db';", filename: 'packages/aplicacion/src/x.ts', errors: [{ messageId: 'conexion' }] },
    { code: "import { pgTable } from 'drizzle-orm/pg-core'; const t = pgTable('t', {});", filename: 'packages/aplicacion/src/x.ts', errors: [{ messageId: 'cliente' }, { messageId: 'pgTable' }] },
    { code: "import { enPlataforma } from '@regalos/db';", filename: 'packages/aplicacion/src/pedidos/crear.ts', errors: [{ messageId: 'plataforma' }] },
  ],
});
