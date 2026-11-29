import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';

export function urlBase(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('Falta la variable de entorno DATABASE_URL');
  return url;
}

let pool: pg.Pool | undefined;
let instancia: ReturnType<typeof crear> | undefined;

function crear(p: pg.Pool) {
  return drizzle({ client: p });
}

/** Pool único del proceso (perezoso: no conecta hasta el primer uso). */
export function obtenerPool(): pg.Pool {
  pool ??= new pg.Pool({ connectionString: urlBase(), max: 10, connectionTimeoutMillis: 2000, query_timeout: 2000 });
  pool.on('error', () => {
    /* un error de cliente inactivo no debe tumbar el proceso */
  });
  return pool;
}

export function obtenerDb() {
  instancia ??= crear(obtenerPool());
  return instancia;
}

export type Db = ReturnType<typeof obtenerDb>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export async function cerrarDb(): Promise<void> {
  const p = pool;
  pool = undefined;
  instancia = undefined;
  await p?.end();
}

/** Función de plataforma (sin tienda ni RLS): comprueba que la base responde. */
export async function comprobarConexion(): Promise<boolean> {
  try {
    const cliente = await obtenerPool().connect();
    try {
      await cliente.query('select 1');
      return true;
    } finally {
      cliente.release();
    }
  } catch {
    return false;
  }
}
