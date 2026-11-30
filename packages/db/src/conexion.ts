import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { cargarConfig, esquemaDb } from '@regalos/config';

export type Tx = Parameters<Parameters<NodePgDatabase['transaction']>[0]>[0];

let pool: pg.Pool | undefined;

function ignorar(): void {
  /* un error de un cliente inactivo no debe tumbar el proceso */
}

/**
 * Pool único del proceso, privado del paquete: solo lo usan los envoltorios y `comprobarConexion`.
 * Perezoso: no lee la configuración ni conecta hasta el primer uso.
 */
export function poolPrivado(): pg.Pool {
  if (!pool) {
    const { baseDatosUrl } = cargarConfig(esquemaDb);
    pool = new pg.Pool({ connectionString: baseDatosUrl, max: 10, connectionTimeoutMillis: 2000, query_timeout: 2000 });
    pool.on('error', ignorar);
  }
  return pool;
}

export async function cerrarDb(): Promise<void> {
  const p = pool;
  pool = undefined;
  await p?.end();
}

/** Función de plataforma (sin tienda ni RLS): comprueba que la base responde. */
export async function comprobarConexion(): Promise<boolean> {
  try {
    const cliente = await poolPrivado().connect();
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
