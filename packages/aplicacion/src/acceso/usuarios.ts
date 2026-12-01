import { sql } from 'drizzle-orm';
import { errorConNombre, esRolDeTienda, type Rol, type Usuario } from '@regalos/contracts';
import { contextoAccesoDeTienda, crearContextoAccesoGlobal, enAcceso, type ContextoAcceso, type Tx } from '@regalos/db';
import { aUsuario, bloquearUsuario, buscarUsuario, emitirEnlace, filas, marca, type FilaUsuario } from './datos.js';
import type { ActorAcceso, DepsAcceso } from './tipos.js';

const COLUMNAS = sql`id, nombre, rol, tienda_id, celular, estado, hash_contrasena IS NOT NULL AS tiene_contrasena`;

/**
 * Alcance del actor (PA-4): el administrador, global; el dueño, el de su tienda (la RLS lo limita a su vendedor).
 * Cualquier otro rol no gestiona usuarios.
 */
function alcanceDe(actor: ActorAcceso): ContextoAcceso {
  const { rol } = actor.usuario;
  if (rol === 'administrador') return crearContextoAccesoGlobal();
  if (rol === 'dueno' && 'tiendaId' in actor.contexto) return contextoAccesoDeTienda(actor.contexto);
  throw errorConNombre('PROHIBIDO');
}

/** Un usuario que el actor puede cambiar: el dueño solo a su vendedor; si no, `NO_ENCONTRADO` (idéntico al inexistente). */
async function buscarGestionable(tx: Tx, actor: ActorAcceso, id: string): Promise<FilaUsuario> {
  const objetivo = await buscarUsuario(tx, id);
  if (!objetivo || (actor.usuario.rol === 'dueno' && objetivo.rol !== 'vendedor')) throw errorConNombre('NO_ENCONTRADO');
  return objetivo;
}

/** Lista los usuarios de la tienda del dueño o, para el administrador, todos (o los de `tiendaId`). */
export async function listarUsuarios(
  deps: DepsAcceso,
  actor: ActorAcceso,
  entrada: { readonly tiendaId?: string },
): Promise<readonly Usuario[]> {
  void deps;
  const alcance = alcanceDe(actor);
  if (actor.usuario.rol === 'dueno' && entrada.tiendaId !== undefined) throw errorConNombre('PROHIBIDO');
  const tienda = entrada.tiendaId ?? null;
  const usuarios = await enAcceso(alcance, (tx) =>
    filas<FilaUsuario>(
      tx,
      sql`SELECT ${COLUMNAS} FROM usuarios
           WHERE estado <> 'eliminado' AND (${tienda}::uuid IS NULL OR tienda_id = ${tienda}::uuid)
           ORDER BY id`,
    ),
  );
  return usuarios.map(aUsuario);
}

/** Un usuario por id; de otra tienda o inexistente: `NO_ENCONTRADO` idéntico. */
export async function obtenerUsuario(deps: DepsAcceso, actor: ActorAcceso, id: string): Promise<Usuario> {
  void deps;
  const objetivo = await enAcceso(alcanceDe(actor), (tx) => buscarUsuario(tx, id));
  if (!objetivo) throw errorConNombre('NO_ENCONTRADO');
  return aUsuario(objetivo);
}

export interface EntradaCrearUsuario {
  readonly nombre: string;
  /** Ya normalizado a `+519XXXXXXXX` por el contrato. */
  readonly celular: string;
  readonly rol: Rol;
  readonly tiendaId?: string;
}

/** El código de error de Postgres y el índice que violó, aunque Drizzle envuelva el error. */
function violacionDeUnicidad(error: unknown): string | undefined {
  for (let actual: unknown = error, i = 0; i < 6 && typeof actual === 'object' && actual !== null; i++) {
    const { code, constraint, cause } = actual as { code?: unknown; constraint?: unknown; cause?: unknown };
    if (code === '23505' && typeof constraint === 'string') return constraint;
    actual = cause;
  }
  return undefined;
}

/** Crea el usuario sin contraseña y su enlace de activación (24 h). */
export async function crearUsuario(
  deps: DepsAcceso,
  actor: ActorAcceso,
  entrada: EntradaCrearUsuario,
): Promise<{ readonly usuario: Usuario; readonly enlace: string }> {
  const alcance = alcanceDe(actor);
  const esAdministrador = actor.usuario.rol === 'administrador';
  // El dueño solo crea a su vendedor y la tienda sale de su sesión: un `tiendaId` en la entrada se rechaza.
  if (!esAdministrador && (entrada.rol !== 'vendedor' || entrada.tiendaId !== undefined)) throw errorConNombre('PROHIBIDO');
  const tiendaId = esAdministrador ? (esRolDeTienda(entrada.rol) ? entrada.tiendaId : null) : actor.usuario.tiendaId;
  if (tiendaId === undefined) throw errorConNombre('NO_ENCONTRADO');
  const ahora = deps.reloj.ahora();

  const creado = await enAcceso(alcance, async (tx) => {
    if (esAdministrador && tiendaId !== null) {
      const existe = await filas(tx, sql`SELECT id FROM tiendas WHERE id = ${tiendaId}`);
      if (existe.length === 0) throw errorConNombre('NO_ENCONTRADO');
    }
    let fila: FilaUsuario | undefined;
    try {
      [fila] = await filas<FilaUsuario>(
        tx,
        sql`INSERT INTO usuarios (tienda_id, rol, nombre, celular, creado_en, actualizado_en)
              VALUES (${tiendaId}, ${entrada.rol}, ${entrada.nombre}, ${entrada.celular}, ${marca(ahora)}, ${marca(ahora)})
            RETURNING ${COLUMNAS}`,
      );
    } catch (error) {
      const indice = violacionDeUnicidad(error);
      if (indice === 'usuarios_celular_uq') throw errorConNombre('CELULAR_EN_USO');
      if (indice === 'usuarios_tienda_rol_uq') throw errorConNombre('CUPO_DE_ROL_LLENO');
      throw error;
    }
    if (!fila) throw errorConNombre('NO_ENCONTRADO');
    const enlace = await emitirEnlace(tx, deps, fila.id, 'activacion', ahora);
    return { usuario: aUsuario(fila), enlace };
  });
  deps.log.info('acceso.alta', { usuarioId: creado.usuario.id, rol: creado.usuario.rol });
  return creado;
}

type Accion = 'suspender' | 'reactivar' | 'eliminar';
const ESTADO_DE: Record<Accion, 'suspendido' | 'activo' | 'eliminado'> = {
  suspender: 'suspendido',
  reactivar: 'activo',
  eliminar: 'eliminado',
};

/**
 * Orden único de candados (H-T19-2): antes de leer nada, toda baja o reactivación toma, en una sola sentencia y por `id`,
 * al objetivo y a todos los administradores no eliminados. El conjunto no depende de `estado`: si dependiera
 * (`estado = 'activo'`), una transacción que ve al objetivo ya suspendido no lo bloquearía con los demás y lo tomaría después
 * con el `UPDATE`, en sentido contrario a otra que ya sostiene a otro administrador y espera a este (40P01). Así, quien
 * sostiene un candado de esa lista solo espera candados mayores, y dos bajas simultáneas se serializan sin ciclo.
 * Con esto, dos bajas simultáneas tampoco dejan la plataforma sin administrador activo.
 * Es el caso particular del orden único de candados del acceso (ver `bloquearUsuario`, en `datos.ts`): el usuario primero.
 */
async function bloquearObjetivoYAdministradores(tx: Tx, id: string): Promise<void> {
  await filas(
    tx,
    sql`SELECT id FROM usuarios
         WHERE estado <> 'eliminado' AND (id = ${id}::uuid OR rol = 'administrador')
         ORDER BY id FOR UPDATE`,
  );
}

/** Corre con los candados de `bloquearObjetivoYAdministradores` ya tomados: la lectura ve el estado vigente. */
async function exigirOtroAdministrador(tx: Tx, id: string): Promise<void> {
  const activos = await filas<{ id: string }>(
    tx,
    sql`SELECT id FROM usuarios WHERE rol = 'administrador' AND estado = 'activo'`,
  );
  if (!activos.some((a) => a.id !== id)) throw errorConNombre('ULTIMO_ADMINISTRADOR');
}

async function cambiarEstado(deps: DepsAcceso, actor: ActorAcceso, idEscrito: string, accion: Accion): Promise<Usuario> {
  // Los UUID se comparan en minúsculas: «ABC…» y «abc…» son el mismo usuario.
  const id = idEscrito.toLowerCase();
  const alcance = alcanceDe(actor);
  const baja = accion !== 'reactivar';
  if (baja && id === actor.usuario.id.toLowerCase()) throw errorConNombre('PROHIBIDO');
  const ahora = deps.reloj.ahora();

  const cambiado = await enAcceso(alcance, async (tx) => {
    await bloquearObjetivoYAdministradores(tx, id);
    const objetivo = await buscarGestionable(tx, actor, id);
    if (baja && objetivo.rol === 'administrador' && objetivo.estado === 'activo') await exigirOtroAdministrador(tx, id);
    const [fila] = await filas<FilaUsuario>(
      tx,
      sql`UPDATE usuarios SET estado = ${ESTADO_DE[accion]}, actualizado_en = ${marca(ahora)}
           WHERE id = ${id} RETURNING ${COLUMNAS}`,
    );
    if (!fila) throw errorConNombre('NO_ENCONTRADO');
    // Sin sesiones en la misma transacción: la siguiente petición del usuario ya no entra (CA-6).
    if (baja) await tx.execute(sql`DELETE FROM sesiones WHERE usuario_id = ${id}`);
    if (accion === 'eliminar') await tx.execute(sql`DELETE FROM enlaces_acceso WHERE usuario_id = ${id}`);
    return fila;
  });
  return aUsuario(cambiado);
}

/** Suspende al usuario y borra sus sesiones en la misma transacción. */
export function suspenderUsuario(deps: DepsAcceso, actor: ActorAcceso, id: string): Promise<Usuario> {
  return cambiarEstado(deps, actor, id, 'suspender');
}

export function reactivarUsuario(deps: DepsAcceso, actor: ActorAcceso, id: string): Promise<Usuario> {
  return cambiarEstado(deps, actor, id, 'reactivar');
}

/** Elimina al usuario: borra sesiones y enlaces, libera el cupo y lo deja invisible. */
export function eliminarUsuario(deps: DepsAcceso, actor: ActorAcceso, id: string): Promise<Usuario> {
  return cambiarEstado(deps, actor, id, 'eliminar');
}

/** Enlace nuevo de restablecimiento; invalida los anteriores del usuario. */
export async function generarEnlace(
  deps: DepsAcceso,
  actor: ActorAcceso,
  id: string,
): Promise<{ readonly enlace: string }> {
  const alcance = alcanceDe(actor);
  const ahora = deps.reloj.ahora();
  const enlace = await enAcceso(alcance, async (tx) => {
    // El objetivo se toma antes de borrar o crear enlaces y se comprueba ya con el candado: si una baja ganó, es `NO_ENCONTRADO`.
    await bloquearUsuario(tx, id);
    const objetivo = await buscarGestionable(tx, actor, id);
    return emitirEnlace(tx, deps, id, objetivo.tiene_contrasena ? 'restablecimiento' : 'activacion', ahora);
  });
  return { enlace };
}

/** Borra todas las sesiones del usuario. */
export async function cerrarSesionesDeUsuario(deps: DepsAcceso, actor: ActorAcceso, id: string): Promise<void> {
  void deps;
  const alcance = alcanceDe(actor);
  await enAcceso(alcance, async (tx) => {
    await bloquearUsuario(tx, id);
    await buscarGestionable(tx, actor, id);
    await tx.execute(sql`DELETE FROM sesiones WHERE usuario_id = ${id}`);
  });
}
