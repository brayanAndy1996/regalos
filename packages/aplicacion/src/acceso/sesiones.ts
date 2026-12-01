import { sql } from 'drizzle-orm';
import { errorConNombre } from '@regalos/contracts';
import { exigirContrasenaFuerte, hashearContrasena, verificarContrasena } from './contrasenas.js';
import { bloquearUsuario, enGlobal, filas, marca } from './datos.js';
import { LIMITE_POR_CELULAR, claveDeCelular, reiniciarConteo, reservarIntento } from './intentos.js';
import type { ActorAcceso, DepsAcceso } from './tipos.js';

/** Cierra la sesión actual (solo la del propio actor). */
export async function salir(deps: DepsAcceso, actor: ActorAcceso): Promise<void> {
  void deps;
  await enGlobal(async (tx) => {
    await bloquearUsuario(tx, actor.usuario.id);
    await tx.execute(sql`DELETE FROM sesiones WHERE id = ${actor.sesionId} AND usuario_id = ${actor.usuario.id}`);
  });
}

/** Cierra todas las sesiones del usuario menos la actual. */
export async function cerrarOtrasSesiones(deps: DepsAcceso, actor: ActorAcceso): Promise<void> {
  void deps;
  await enGlobal(async (tx) => {
    await bloquearUsuario(tx, actor.usuario.id);
    await tx.execute(sql`DELETE FROM sesiones WHERE usuario_id = ${actor.usuario.id} AND id <> ${actor.sesionId}`);
  });
}

type FilaPropia = { celular: string; hash_contrasena: string | null };

/** Cambia la contraseña (exige la actual; cuenta como intento) y cierra las demás sesiones. */
export async function cambiarContrasena(
  deps: DepsAcceso,
  actor: ActorAcceso,
  entrada: { readonly actual: string; readonly nueva: string },
): Promise<void> {
  exigirContrasenaFuerte(entrada.nueva);
  const ahora = deps.reloj.ahora();
  const { id, rol } = actor.usuario;

  // El intento se reserva antes de argon2, con el mismo conteo del celular que el ingreso.
  const propia = await enGlobal(async (tx) => {
    const [fila] = await filas<FilaPropia>(
      tx,
      sql`SELECT celular, hash_contrasena FROM usuarios WHERE id = ${id} AND estado <> 'eliminado'`,
    );
    if (!fila) throw errorConNombre('NO_AUTENTICADO');
    const bloqueado = await reservarIntento(tx, claveDeCelular(fila.celular), LIMITE_POR_CELULAR, ahora);
    return { ...fila, bloqueado };
  });
  if (propia.bloqueado) {
    deps.log.warn('acceso.bloqueo', { motivo: 'celular', usuarioId: id, rol });
    throw errorConNombre('DEMASIADOS_INTENTOS');
  }
  if (!(await verificarContrasena(propia.hash_contrasena, entrada.actual))) {
    deps.log.warn('acceso.fallo', { motivo: 'contrasena_actual', usuarioId: id, rol });
    throw errorConNombre('CREDENCIALES_INVALIDAS');
  }

  const nuevoHash = await hashearContrasena(entrada.nueva);
  await enGlobal(async (tx) => {
    // La actual se verificó fuera de esta transacción: con la fila bloqueada se comprueba que el hash sigue siendo el
    // verificado y el usuario sigue activo, o un `restablecer` que terminó antes quedaría pisado por una clave vieja (H-42).
    const [vigente] = await filas<{ hash_contrasena: string | null; estado: string }>(
      tx,
      sql`SELECT hash_contrasena, estado FROM usuarios WHERE id = ${id} FOR UPDATE`,
    );
    if (vigente?.estado !== 'activo') throw errorConNombre('NO_AUTENTICADO');
    if (vigente.hash_contrasena !== propia.hash_contrasena) {
      deps.log.warn('acceso.fallo', { motivo: 'contrasena_actual', usuarioId: id, rol });
      throw errorConNombre('CREDENCIALES_INVALIDAS');
    }
    await tx.execute(
      sql`UPDATE usuarios SET hash_contrasena = ${nuevoHash}, actualizado_en = ${marca(ahora)} WHERE id = ${id}`,
    );
    await tx.execute(sql`DELETE FROM sesiones WHERE usuario_id = ${id} AND id <> ${actor.sesionId}`);
    await reiniciarConteo(tx, claveDeCelular(propia.celular));
  });
}
