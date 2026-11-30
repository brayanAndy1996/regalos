// Spec 004 · Arnés · Conexiones crudas por usuario. Solo para preparar la base y para las pruebas
// que exigen ir sin envoltorio (CA-3, CA-4, CA-10): el código de la aplicación nunca las usa.
import pg from 'pg';
import { urlDe, type Usuario } from './urls.js';

const LIMITE_CONEXION_MS = 2_000;

export async function conectar(url: string): Promise<pg.Client> {
  const cliente = new pg.Client({ connectionString: url, connectionTimeoutMillis: LIMITE_CONEXION_MS });
  try {
    await cliente.connect();
  } catch (e) {
    await cliente.end().catch(() => undefined);
    throw e;
  }
  return cliente;
}

export function conectarComo(usuario: Usuario): Promise<pg.Client> {
  return conectar(urlDe(usuario));
}

/** Abre un cliente del usuario, corre `fn` y lo cierra siempre (con éxito o con error). */
export async function conCliente<T>(usuario: Usuario | { url: string }, fn: (cliente: pg.Client) => Promise<T>): Promise<T> {
  const cliente = await (typeof usuario === 'string' ? conectarComo(usuario) : conectar(usuario.url));
  try {
    return await fn(cliente);
  } finally {
    await cliente.end();
  }
}

/** La misma base con otro nombre de base de datos (para la base vacía de la autoprueba). */
export function conBaseDeDatos(url: string, nombre: string): string {
  const u = new URL(url);
  u.pathname = `/${nombre}`;
  return u.toString();
}
