import { sql } from 'drizzle-orm';
import { errorConNombre, normalizarCelular, type EstadoUsuario, type Rol, type UsuarioSesion } from '@regalos/contracts';
import { verificarContrasena } from './contrasenas.js';
import { enGlobal, filas, marca } from './datos.js';
import {
  LIMITE_POR_CELULAR,
  LIMITE_POR_IP,
  claveDeCelular,
  claveDeIp,
  devolverIntento,
  reiniciarConteo,
  reservarIntento,
} from './intentos.js';
import { politicaDeSesion } from './politica-sesion.js';
import { generarToken, hashDeToken } from './tokens.js';
import type { DepsAcceso } from './tipos.js';

export interface EntradaIngresar {
  /** Texto del celular tal como lo escribió la persona (se normaliza aquí). */
  readonly celular: string;
  readonly contrasena: string;
  /** IP del cliente según `req.ip` con el proxy de confianza (nunca `X-Forwarded-For` crudo). */
  readonly ip: string;
}

export interface SalidaIngresar {
  readonly usuario: UsuarioSesion;
  /** Token de la cookie `__Host-sesion`; solo viaja en `Set-Cookie`. */
  readonly token: string;
  readonly venceEn: Date;
}

type FilaIngreso = {
  id: string;
  nombre: string;
  rol: Rol;
  tienda_id: string | null;
  celular: string;
  hash_contrasena: string | null;
  estado: EstadoUsuario;
  tienda_estado: 'activa' | 'suspendida' | null;
};

type Reserva = { bloqueo: 'ip' | 'celular' } | { bloqueo: null; usuario: FilaIngreso | undefined };

/** Ingreso con celular y contraseña: reserva el intento, argon2, estados y sesión nueva. */
export async function ingresar(deps: DepsAcceso, entrada: EntradaIngresar): Promise<SalidaIngresar> {
  const ahora = deps.reloj.ahora();
  const celular = normalizarCelular(entrada.celular);

  // 1. Reservar el intento de la IP y del celular (en su propia transacción, antes de argon2) y buscar al usuario.
  const reserva = await enGlobal<Reserva>(async (tx) => {
    if (await reservarIntento(tx, claveDeIp(entrada.ip), LIMITE_POR_IP, ahora)) return { bloqueo: 'ip' };
    if (celular === null) return { bloqueo: null, usuario: undefined };
    if (await reservarIntento(tx, claveDeCelular(celular), LIMITE_POR_CELULAR, ahora)) return { bloqueo: 'celular' };
    const [usuario] = await filas<FilaIngreso>(
      tx,
      sql`SELECT u.id, u.nombre, u.rol, u.tienda_id, u.celular, u.hash_contrasena, u.estado, t.estado AS tienda_estado
            FROM usuarios u LEFT JOIN tiendas t ON t.id = u.tienda_id
           WHERE u.celular = ${celular} AND u.estado <> 'eliminado'`,
    );
    return { bloqueo: null, usuario };
  });
  if (reserva.bloqueo !== null) {
    deps.log.warn('acceso.bloqueo', { motivo: reserva.bloqueo });
    throw errorConNombre('DEMASIADOS_INTENTOS');
  }

  // 2. argon2 siempre (contra un hash ficticio si no hay usuario o contraseña): ninguna pista de si existe.
  const { usuario } = reserva;
  const correcta = await verificarContrasena(usuario?.hash_contrasena ?? null, entrada.contrasena);
  if (usuario === undefined || !correcta) {
    deps.log.warn('acceso.fallo', {
      motivo: 'credenciales',
      ...(usuario ? { usuarioId: usuario.id, rol: usuario.rol } : {}),
    });
    throw errorConNombre('CREDENCIALES_INVALIDAS');
  }
  if (usuario.estado !== 'activo' || (usuario.tienda_id !== null && usuario.tienda_estado !== 'activa')) {
    deps.log.warn('acceso.fallo', { motivo: 'suspendido', usuarioId: usuario.id, rol: usuario.rol });
    throw errorConNombre('ACCESO_SUSPENDIDO');
  }

  // 3. Éxito: reinicia el conteo del celular, devuelve el intento de la IP (solo cuentan fallos) y crea la sesión.
  const politica = politicaDeSesion(usuario.rol);
  const token = generarToken();
  const venceEn = new Date(ahora.getTime() + politica.duracionMaximaMs);
  const venceInactividad = new Date(ahora.getTime() + politica.inactividadMs);
  await enGlobal(async (tx) => {
    // Argon2 corrió fuera de la transacción: con la fila bloqueada, un cambio de contraseña, una suspensión o una baja en
    // curso termina antes de comprobar, o espera a que esta sesión exista para borrarla (H-38, H-45). Se vuelve a mirar
    // todo lo que justificó el ingreso: el hash y el estado del usuario.
    const [vigente] = await filas<{ hash_contrasena: string | null; estado: EstadoUsuario }>(
      tx,
      sql`SELECT hash_contrasena, estado FROM usuarios WHERE id = ${usuario.id} FOR SHARE`,
    );
    if (vigente?.hash_contrasena !== usuario.hash_contrasena || vigente.estado === 'eliminado') {
      deps.log.warn('acceso.fallo', { motivo: 'credenciales', usuarioId: usuario.id, rol: usuario.rol });
      throw errorConNombre('CREDENCIALES_INVALIDAS');
    }
    if (vigente.estado !== 'activo') {
      deps.log.warn('acceso.fallo', { motivo: 'suspendido', usuarioId: usuario.id, rol: usuario.rol });
      throw errorConNombre('ACCESO_SUSPENDIDO');
    }
    // Orden de bloqueo fijo (H-43): usuario, luego la fila de la IP y después la del celular; es el mismo orden en que el
    // paso 1 las reserva (IP y celular), así dos ingresos simultáneos nunca se esperan en cruz.
    await devolverIntento(tx, claveDeIp(entrada.ip), LIMITE_POR_IP);
    await reiniciarConteo(tx, claveDeCelular(usuario.celular));
    await tx.execute(
      sql`INSERT INTO sesiones (usuario_id, token_hash, creada_en, ultimo_uso_en, vence_inactividad_en, vence_en)
            VALUES (${usuario.id}, ${hashDeToken(token)}, ${marca(ahora)}, ${marca(ahora)},
                    ${marca(venceInactividad)}, ${marca(venceEn)})`,
    );
  });
  deps.log.info('acceso.ingreso', { usuarioId: usuario.id, rol: usuario.rol });
  return { usuario: { id: usuario.id, nombre: usuario.nombre, rol: usuario.rol, tiendaId: usuario.tienda_id }, token, venceEn };
}
