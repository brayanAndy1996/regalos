// Límite de intentos de ingreso (PA-3): 5 por celular o 30 por IP en 15 min → espera de 15 min. El intento se reserva
// con una fila bloqueada antes de calcular argon2, así los intentos simultáneos no se cuelan.
import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { Tx } from '@regalos/db';
import { filas, marca } from './datos.js';

const VENTANA_MS = 15 * 60_000;
export const LIMITE_POR_CELULAR = 5;
export const LIMITE_POR_IP = 30;
/** Grupos de una dirección IPv6 que identifican a una red /64. */
const GRUPOS_DE_RED = 4;

const sha256 = (texto: string): Buffer => createHash('sha256').update(texto).digest();

/** Clave del conteo de un celular ya normalizado (`+519XXXXXXXX`): solo su SHA-256 llega a la base. */
export function claveDeCelular(celular: string): Buffer {
  return sha256(`celular:${celular}`);
}

/** Expande una dirección IPv6 a sus 8 grupos (sin comprimir); `null` si no tiene esa forma. */
function gruposIpv6(ip: string): string[] | null {
  const sinZona = ip.split('%')[0] ?? ip;
  const partes = sinZona.split('::');
  if (partes.length > 2) return null;
  const aGrupos = (texto: string | undefined): string[] => (texto ? texto.split(':') : []);
  const cabeza = aGrupos(partes[0]);
  const cola = aGrupos(partes[1]);
  if (partes.length === 1) return cabeza.length === 8 ? cabeza : null;
  const relleno = 8 - cabeza.length - cola.length;
  return relleno < 0 ? null : [...cabeza, ...Array.from({ length: relleno }, () => '0'), ...cola];
}

/** IPv4 tal cual; IPv6 por red /64 (las direcciones de una misma red cuentan juntas). */
export function identificarIp(ip: string): string {
  const mapeada = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip);
  if (mapeada?.[1]) return mapeada[1];
  if (!ip.includes(':')) return ip;
  const grupos = gruposIpv6(ip);
  if (grupos === null) return ip;
  return grupos
    .slice(0, GRUPOS_DE_RED)
    .map((g) => Number.parseInt(g, 16).toString(16))
    .join(':');
}

/** Clave del conteo de una IP (`req.ip` con el proxy de confianza). */
export function claveDeIp(ip: string): Buffer {
  return sha256(`ip:${identificarIp(ip)}`);
}

type FilaConteo = { fallos: number; ventana_ms: string; bloqueo_ms: string | null };

/**
 * Cuenta un intento de la clave. `true` si la clave está bloqueada (el intento no cuenta ni se atiende); si no, suma
 * uno (la ventana corre desde el primer intento) y, al llegar al límite, bloquea 15 min. Un intento más allá de la
 * ventana la reinicia. Vigencias `[inicio, fin)`.
 *
 * Orden de bloqueo (H-43): quien reserva o libera la IP y el celular toma primero la fila de la IP y después la del
 * celular, en `ingresar` al reservar y al crear la sesión; nadie toma la del celular y luego la de la IP.
 */
export async function reservarIntento(tx: Tx, clave: Buffer, limite: number, ahora: Date): Promise<boolean> {
  // Un solo `INSERT … ON CONFLICT DO UPDATE` crea la fila o toma el bloqueo de la que existe, y si otro ingreso correcto
  // la borró mientras tanto, la vuelve a crear: nunca devuelve una fila que ya no existe (H-43).
  const [fila] = await filas<FilaConteo>(
    tx,
    sql`INSERT INTO intentos_ingreso AS i (clave, fallos, ventana_desde) VALUES (${clave}, 0, ${marca(ahora)})
          ON CONFLICT (clave) DO UPDATE SET fallos = i.fallos
        RETURNING i.fallos,
                  (extract(epoch FROM i.ventana_desde) * 1000)::bigint::text AS ventana_ms,
                  (extract(epoch FROM i.bloqueado_hasta) * 1000)::bigint::text AS bloqueo_ms`,
  );
  if (!fila) return true;
  const ahoraMs = ahora.getTime();
  if (fila.bloqueo_ms !== null && ahoraMs < Number(fila.bloqueo_ms)) return true;
  const vencida = ahoraMs >= Number(fila.ventana_ms) + VENTANA_MS;
  const fallos = (vencida ? 0 : fila.fallos) + 1;
  const ventana = vencida ? ahora : new Date(Number(fila.ventana_ms));
  const bloqueo = fallos >= limite ? marca(new Date(ahoraMs + VENTANA_MS)) : sql`NULL`;
  await tx.execute(
    sql`UPDATE intentos_ingreso
           SET fallos = ${fallos}, ventana_desde = ${marca(ventana)}, bloqueado_hasta = ${bloqueo}
         WHERE clave = ${clave}`,
  );
  return false;
}

/** Un ingreso correcto (o un restablecimiento) reinicia el conteo del celular. */
export async function reiniciarConteo(tx: Tx, clave: Buffer): Promise<void> {
  await tx.execute(sql`DELETE FROM intentos_ingreso WHERE clave = ${clave}`);
}

/**
 * Un ingreso correcto no es un fallo: devuelve el intento que reservó la clave (la IP cuenta fallos, PA-3). Quien acierta
 * no puede reiniciar el conteo de la IP, pero tampoco gasta de su cupo; si el intento había llegado al límite, el bloqueo
 * que dejó solo por él se levanta.
 */
export async function devolverIntento(tx: Tx, clave: Buffer, limite: number): Promise<void> {
  await tx.execute(
    sql`UPDATE intentos_ingreso
           SET fallos = fallos - 1,
               bloqueado_hasta = CASE WHEN fallos - 1 < ${limite} THEN NULL ELSE bloqueado_hasta END
         WHERE clave = ${clave} AND fallos > 0`,
  );
  await tx.execute(sql`DELETE FROM intentos_ingreso WHERE clave = ${clave} AND fallos <= 0`);
}
