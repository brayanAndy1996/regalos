// Acceso a las tablas del acceso desde los casos de uso: todo corre dentro de `enAcceso` (ADR 0019 y 0020) y toda hora
// llega como parámetro con la hora del `Reloj` (nunca `now()`).
import { sql, type SQL } from 'drizzle-orm';
import { crearContextoAccesoGlobal, enAcceso, type Tx } from '@regalos/db';
import type { EstadoUsuario, Rol, Usuario } from '@regalos/contracts';
import { generarToken, hashDeToken } from './tokens.js';
import type { DepsAcceso } from './tipos.js';

/** Alcance global: ingreso, validación, rutas propias de la sesión y las del administrador. */
export function enGlobal<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return enAcceso(crearContextoAccesoGlobal(), fn);
}

/** Filas de una consulta (las columnas llegan como las devuelve Postgres). */
export async function filas<T extends Record<string, unknown>>(tx: Tx, consulta: SQL): Promise<T[]> {
  // Los tipos de Drizzle fuerzan una fila con índice de texto; aquí la forma la fija cada consulta.
  return (await tx.execute<T>(consulta)).rows as T[];
}

/** Una marca de tiempo como parámetro: la hora la fija el `Reloj`, nunca la base. */
export function marca(fecha: Date): SQL {
  return sql`${fecha.toISOString()}::timestamptz`;
}

export type FilaUsuario = {
  id: string;
  nombre: string;
  rol: Rol;
  tienda_id: string | null;
  celular: string;
  estado: EstadoUsuario;
  tiene_contrasena: boolean;
};

export function aUsuario(fila: FilaUsuario): Usuario {
  return {
    id: fila.id,
    nombre: fila.nombre,
    rol: fila.rol,
    tiendaId: fila.tienda_id,
    celular: fila.celular,
    estado: fila.estado,
    tieneContrasena: fila.tiene_contrasena,
  };
}

/** Un usuario no eliminado por su id (en alcance de tienda, la RLS deja ver solo a los de la tienda). */
export async function buscarUsuario(tx: Tx, id: string): Promise<FilaUsuario | undefined> {
  const [fila] = await filas<FilaUsuario>(
    tx,
    sql`SELECT id, nombre, rol, tienda_id, celular, estado, hash_contrasena IS NOT NULL AS tiene_contrasena
          FROM usuarios WHERE id = ${id} AND estado <> 'eliminado'`,
  );
  return fila;
}

/** Enlace de un solo uso (24 h): borra los anteriores del usuario y guarda solo el hash del nuevo. */
export async function emitirEnlace(
  tx: Tx,
  deps: DepsAcceso,
  usuarioId: string,
  tipo: 'activacion' | 'restablecimiento',
  ahora: Date,
): Promise<string> {
  const token = generarToken();
  const vence = new Date(ahora.getTime() + 24 * 3_600_000);
  await tx.execute(sql`DELETE FROM enlaces_acceso WHERE usuario_id = ${usuarioId}`);
  await tx.execute(
    sql`INSERT INTO enlaces_acceso (usuario_id, token_hash, tipo, creado_en, vence_en)
          VALUES (${usuarioId}, ${hashDeToken(token)}, ${tipo}, ${marca(ahora)}, ${marca(vence)})`,
  );
  return `${deps.panelUrl}/restablecer#${token}`;
}
