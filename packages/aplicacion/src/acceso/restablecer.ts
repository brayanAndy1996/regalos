import { sql } from 'drizzle-orm';
import { errorConNombre, type Rol } from '@regalos/contracts';
import { exigirContrasenaFuerte, hashearContrasena } from './contrasenas.js';
import { enGlobal, filas, marca } from './datos.js';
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

  // Todo en una transacción: gastar el enlace, fijar la contraseña, cerrar sesiones. De dos usos simultáneos, el
  // `DELETE … RETURNING` entrega la fila a uno solo; si algo falla, el enlace no se gasta.
  const cambiado = await enGlobal(async (tx) => {
    const [enlace] = await filas<FilaEnlace>(
      tx,
      sql`DELETE FROM enlaces_acceso
           WHERE token_hash = ${hashDeToken(entrada.token)} AND ${marca(ahora)} < vence_en
          RETURNING usuario_id`,
    );
    if (!enlace) throw errorConNombre('ENLACE_INVALIDO');
    const nuevoHash = await hashearContrasena(entrada.nueva);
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
