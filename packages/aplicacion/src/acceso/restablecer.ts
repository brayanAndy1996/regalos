import { sql } from 'drizzle-orm';
import { errorConNombre, type Rol } from '@regalos/contracts';
import { exigirContrasenaFuerte, hashearContrasena } from './contrasenas.js';
import { bloquearUsuario, enGlobal, filas, marca } from './datos.js';
import { claveDeCelular, reiniciarConteo } from './intentos.js';
import { hashDeToken, tieneFormaDeToken } from './tokens.js';
import type { DepsAcceso } from './tipos.js';

type FilaEnlace = { usuario_id: string };
type FilaUsuarioCambiado = { id: string; rol: Rol; celular: string };

/** Usa un enlace de un solo uso: fija la contraseña, cierra todas las sesiones y reinicia el conteo; `ENLACE_INVALIDO` si no vale. */
export async function restablecer(
  deps: DepsAcceso,
  entrada: { readonly token: string; readonly nueva: string },
): Promise<void> {
  exigirContrasenaFuerte(entrada.nueva);
  if (!tieneFormaDeToken(entrada.token)) throw errorConNombre('ENLACE_INVALIDO');
  const ahora = deps.reloj.ahora();
  const hashDelEnlace = hashDeToken(entrada.token);

  // 1. Ubicar el enlace sin gastarlo ni bloquearlo: así argon2 corre sin sostener nada y solo si el enlace vale.
  const [ubicado] = await enGlobal((tx) =>
    filas<FilaEnlace>(
      tx,
      sql`SELECT usuario_id FROM enlaces_acceso WHERE token_hash = ${hashDelEnlace} AND ${marca(ahora)} < vence_en`,
    ),
  );
  if (!ubicado) throw errorConNombre('ENLACE_INVALIDO');
  const nuevoHash = await hashearContrasena(entrada.nueva);

  // 2. Una sola transacción, con el usuario primero (orden único de `bloquearUsuario`, en `datos.ts`): gastar el enlace,
  // fijar la contraseña, cerrar sesiones. De dos usos simultáneos, el `DELETE … RETURNING` entrega la fila a uno solo;
  // si algo falla, el enlace no se gasta.
  const cambiado = await enGlobal(async (tx) => {
    await bloquearUsuario(tx, ubicado.usuario_id);
    const [enlace] = await filas<FilaEnlace>(
      tx,
      sql`DELETE FROM enlaces_acceso
           WHERE token_hash = ${hashDelEnlace} AND usuario_id = ${ubicado.usuario_id} AND ${marca(ahora)} < vence_en
          RETURNING usuario_id`,
    );
    if (!enlace) throw errorConNombre('ENLACE_INVALIDO');
    const [usuario] = await filas<FilaUsuarioCambiado>(
      tx,
      sql`UPDATE usuarios SET hash_contrasena = ${nuevoHash}, actualizado_en = ${marca(ahora)}
           WHERE id = ${enlace.usuario_id} AND estado <> 'eliminado'
          RETURNING id, rol, celular`,
    );
    if (!usuario) throw errorConNombre('ENLACE_INVALIDO');
    await tx.execute(sql`DELETE FROM sesiones WHERE usuario_id = ${usuario.id}`);
    await reiniciarConteo(tx, claveDeCelular(usuario.celular));
    return usuario;
  });
  deps.log.info('acceso.restablecimiento', { usuarioId: cambiado.id, rol: cambiado.rol });
}
