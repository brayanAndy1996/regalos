import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { fileURLToPath } from 'node:url';
import { cerrarDb, obtenerDb } from './conexion.js';

const carpeta = fileURLToPath(new URL('../migraciones', import.meta.url));
await migrate(obtenerDb(), { migrationsFolder: carpeta });
await cerrarDb();
console.log(JSON.stringify({ evento: 'migraciones.aplicadas' }));
