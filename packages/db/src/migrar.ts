import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { fileURLToPath } from 'node:url';
import { cargarConfigOSalir, crearLogger, esquemaMigraciones, instalarManejadoresProceso } from '@regalos/config';

const log = crearLogger({ servicio: 'migraciones' });
instalarManejadoresProceso(log);
const config = cargarConfigOSalir(esquemaMigraciones, log);

const carpeta = fileURLToPath(new URL('../migraciones', import.meta.url));
const pool = new pg.Pool({ connectionString: config.baseDatosUrl, max: 1 });
try {
  await migrate(drizzle({ client: pool }), { migrationsFolder: carpeta });
} finally {
  await pool.end();
}
log.info('migraciones.aplicadas');
