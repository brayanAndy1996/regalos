import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { PgBoss } from 'pg-boss';
import { cargarConfigOSalir, crearLogger, esquemaMigraciones, instalarManejadoresProceso } from '@regalos/config';

const log = crearLogger({ servicio: 'migraciones' });
instalarManejadoresProceso(log);
const config = cargarConfigOSalir(esquemaMigraciones, log);

const carpeta = fileURLToPath(new URL('../migraciones', import.meta.url));
const carpetaCola = fileURLToPath(new URL('../migraciones/cola', import.meta.url));

// 1. Drizzle como regalos_migrador: roles, tablas, políticas y vistas.
const pool = new pg.Pool({ connectionString: config.baseDatosUrl, max: 1 });
try {
  await migrate(drizzle({ client: pool }), { migrationsFolder: carpeta });
} finally {
  await pool.end();
}

// 2. pg-boss como regalos_cola, dueño del esquema `pgboss` (lo crea infra/): instala o actualiza sus tablas.
const boss = new PgBoss({ connectionString: config.colaUrl, createSchema: false, supervise: false, schedule: false });
let errorCola: unknown;
boss.on('error', (e: unknown) => {
  errorCola ??= e;
});
await boss.start();
await boss.stop({ graceful: false });
if (errorCola !== undefined) throw errorCola;

// 3. Permisos mínimos sobre las tablas de pg-boss (migraciones/cola/*.sql), como su dueño. Idempotentes.
const cola = new pg.Client({ connectionString: config.colaUrl });
await cola.connect();
try {
  const archivos = readdirSync(carpetaCola)
    .filter((a) => a.endsWith('.sql'))
    .sort();
  for (const archivo of archivos) await cola.query(readFileSync(`${carpetaCola}/${archivo}`, 'utf8'));
} finally {
  await cola.end();
}
log.info('migraciones.aplicadas');
