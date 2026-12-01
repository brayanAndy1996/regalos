import { sql } from 'drizzle-orm';
import { errorConNombre, type Rol } from '@regalos/contracts';
import { enGlobal, filas, marca } from './datos.js';
import { hashDeToken, tieneFormaDeToken } from './tokens.js';
import type { DepsAcceso, SesionValida } from './tipos.js';

type FilaSesion = {
  sesion_id: string;
  vence_ms: string;
  usuario_id: string;
  nombre: string;
  rol: Rol;
  tienda_id: string | null;
};

/** Valida la cookie en una sola consulta (sesión vigente, usuario activo, tienda activa) y renueva el uso; `NO_AUTENTICADO` si no. */
export async function validarSesion(deps: DepsAcceso, token: string | undefined): Promise<SesionValida> {
  if (token === undefined || !tieneFormaDeToken(token)) throw errorConNombre('NO_AUTENTICADO');
  const ahora = marca(deps.reloj.ahora());
  // La inactividad de cada sesión es la que guardó su rol al crearse (`vence_inactividad_en - ultimo_uso_en`, PA-2);
  // nunca pasa del tope de la sesión.
  const [fila] = await enGlobal((tx) =>
    filas<FilaSesion>(
      tx,
      sql`UPDATE sesiones s
             SET ultimo_uso_en = ${ahora},
                 vence_inactividad_en = LEAST(${ahora} + (s.vence_inactividad_en - s.ultimo_uso_en), s.vence_en)
            FROM usuarios u LEFT JOIN tiendas t ON t.id = u.tienda_id
           WHERE s.token_hash = ${hashDeToken(token)}
             AND s.usuario_id = u.id
             AND ${ahora} < s.vence_inactividad_en
             AND ${ahora} < s.vence_en
             AND u.estado = 'activo'
             AND (u.tienda_id IS NULL OR t.estado = 'activa')
          RETURNING s.id AS sesion_id, (extract(epoch FROM s.vence_en) * 1000)::bigint::text AS vence_ms,
                    u.id AS usuario_id, u.nombre, u.rol, u.tienda_id`,
    ),
  );
  if (!fila) throw errorConNombre('NO_AUTENTICADO');
  return {
    usuario: { id: fila.usuario_id, nombre: fila.nombre, rol: fila.rol, tiendaId: fila.tienda_id },
    sesionId: fila.sesion_id,
    venceEn: new Date(Number(fila.vence_ms)),
  };
}
