// Spec 005 · T5 · Restricciones de las tablas del acceso (CA-14 cupo, CA-18 CHECK, plan «Contratos: Tablas»): CHECK de
// rol y tienda (23514), cupo de RF-002 e índice de celular (23505), claves únicas y foráneas, y altas simultáneas por
// `enAcceso`. Las restricciones se prueban como admin (sin RLS) para aislar el SQL de la migración; la concurrencia, por
// el envoltorio real. Datos inventados (Ley 29733). Sin servidor en `desarrollo` queda omitida.
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { contextoAccesoDeTienda, crearContextoAccesoGlobal, crearContextoTienda, enAcceso } from '../src/index.js';
import { T1, T2, hayBase } from './arnes/index.js';
import {
  AHORA,
  ANA,
  BETO,
  CARLA,
  CELULAR_LIBRE,
  DANTE,
  contar,
  ejecutarComoAdmin,
  filasComoAdmin,
  sha256Hex,
  sqlstateDe,
  tokenDeEnlace,
  usarBaseAcceso,
} from './acceso-ayuda.js';
import { filas } from './ayuda.js';

const conBase = await hayBase();

const global = () => crearContextoAccesoGlobal();
const ahora = AHORA.toISOString();

/** Inserta un usuario como admin con los valores dados; el SQLSTATE si falla. */
function insertarUsuario(v: { tienda: string | null; rol: string; celular?: string; estado?: string; id?: string }): Promise<string> {
  return sqlstateDe(
    ejecutarComoAdmin(
      `INSERT INTO public.usuarios (id, tienda_id, rol, nombre, celular, estado, creado_en, actualizado_en)
       VALUES (coalesce($1::uuid, uuidv7()), $2, $3, 'Gus Inventado', $4, $5, $6, $6)`,
      [v.id ?? null, v.tienda, v.rol, v.celular ?? CELULAR_LIBRE, v.estado ?? 'activo', AHORA],
    ),
  );
}

describe.skipIf(!conBase)('tablas del acceso: restricciones (Postgres real)', () => {
  usarBaseAcceso();

  describe('CHECK que ata el rol con la tienda (CA-18)', () => {
    it.each([
      ['dueno', null],
      ['vendedor', null],
      ['administrador', T1.id],
      ['operador', T1.id],
      ['repartidor', T2.id],
      ['gerente', T1.id],
      ['gerente', null],
      ['', null],
    ])('rol %j con tienda %j → 23514', async (rol, tienda) => {
      expect(await insertarUsuario({ tienda, rol })).toBe('23514');
      expect(await contar('usuarios')).toBe(6);
    });

    it('un dueño con tienda y un administrador sin tienda quedan (control: el CHECK no rechaza todo)', async () => {
      await ejecutarComoAdmin("UPDATE public.usuarios SET estado = 'eliminado' WHERE id = $1", [ANA.id]);
      expect(await insertarUsuario({ tienda: T1.id, rol: 'dueno' })).toBe('sin error');
      expect(await insertarUsuario({ tienda: null, rol: 'administrador', celular: '+51987654393' })).toBe('sin error');
    });

    it('UPDATE que deja a un dueño sin tienda o a un administrador con tienda → 23514', async () => {
      expect(await sqlstateDe(ejecutarComoAdmin('UPDATE public.usuarios SET tienda_id = NULL WHERE id = $1', [ANA.id]))).toBe('23514');
      expect(await sqlstateDe(ejecutarComoAdmin('UPDATE public.usuarios SET tienda_id = $2 WHERE id = $1', [DANTE.id, T1.id]))).toBe('23514');
    });

    it.each(['activo', 'suspendido', 'eliminado'])('estado %s es válido', async (estado) => {
      expect(await insertarUsuario({ tienda: null, rol: 'operador', estado, celular: '+51987654390' })).toBe('sin error');
    });

    it.each(['', 'ACTIVO', 'bloqueado', 'borrado'])('estado %j → 23514', async (estado) => {
      expect(await insertarUsuario({ tienda: null, rol: 'operador', estado })).toBe('23514');
    });

    it('el estado y el rol no pueden ser nulos → 23502', async () => {
      expect(await sqlstateDe(ejecutarComoAdmin(
        `INSERT INTO public.usuarios (tienda_id, rol, nombre, celular, estado, creado_en, actualizado_en) VALUES (NULL, 'operador', 'Gus', $1, NULL, $2, $2)`,
        [CELULAR_LIBRE, AHORA],
      ))).toBe('23502');
      expect(await sqlstateDe(ejecutarComoAdmin(
        `INSERT INTO public.usuarios (tienda_id, rol, nombre, celular, estado, creado_en, actualizado_en) VALUES (NULL, NULL, 'Gus', $1, 'activo', $2, $2)`,
        [CELULAR_LIBRE, AHORA],
      ))).toBe('23502');
    });
  });

  describe('cupo de RF-002 (índice único parcial por tienda y rol)', () => {
    it('un segundo dueño o un segundo vendedor en la misma tienda → 23505', async () => {
      expect(await insertarUsuario({ tienda: T1.id, rol: 'dueno' })).toBe('23505');
      expect(await insertarUsuario({ tienda: T1.id, rol: 'vendedor' })).toBe('23505');
    });

    it('un suspendido ocupa cupo', async () => {
      await ejecutarComoAdmin("UPDATE public.usuarios SET estado = 'suspendido' WHERE id = $1", [BETO.id]);
      expect(await insertarUsuario({ tienda: T1.id, rol: 'vendedor' })).toBe('23505');
    });

    it('un eliminado libera el cupo, y puede haber varios eliminados del mismo rol', async () => {
      await ejecutarComoAdmin("UPDATE public.usuarios SET estado = 'eliminado' WHERE id = $1", [BETO.id]);
      expect(await insertarUsuario({ tienda: T1.id, rol: 'vendedor', celular: '+51987654391' })).toBe('sin error');
      await ejecutarComoAdmin("UPDATE public.usuarios SET estado = 'eliminado' WHERE tienda_id = $1 AND rol = 'vendedor'", [T1.id]);
      expect(await insertarUsuario({ tienda: T1.id, rol: 'vendedor', celular: '+51987654392' })).toBe('sin error');
      expect(await contar('usuarios', `tienda_id = '${T1.id}' AND rol = 'vendedor' AND estado = 'eliminado'`)).toBe(2);
    });

    it('el cupo es por tienda: un vendedor en T2 no choca con el de T1', async () => {
      expect(await insertarUsuario({ tienda: T2.id, rol: 'vendedor' })).toBe('sin error');
    });

    it('los roles de plataforma no tienen cupo: varios administradores, operadores y repartidores', async () => {
      for (const [i, rol] of (['administrador', 'administrador', 'operador', 'repartidor'] as const).entries()) {
        expect(await insertarUsuario({ tienda: null, rol, celular: `+5198765440${i}` }), `${rol} ${i}`).toBe('sin error');
      }
    });
  });

  describe('celular único entre los no eliminados', () => {
    it.each([
      ['otra tienda', T2.id, 'vendedor'],
      ['la plataforma', null, 'operador'],
    ])('el celular de Ana en %s → 23505', async (_nombre, tienda, rol) => {
      expect(await insertarUsuario({ tienda, rol, celular: ANA.celular })).toBe('23505');
    });

    it('un suspendido conserva su celular', async () => {
      await ejecutarComoAdmin("UPDATE public.usuarios SET estado = 'suspendido' WHERE id = $1", [DANTE.id]);
      expect(await insertarUsuario({ tienda: null, rol: 'operador', celular: DANTE.celular })).toBe('23505');
    });

    it('un eliminado libera su celular', async () => {
      await ejecutarComoAdmin("UPDATE public.usuarios SET estado = 'eliminado' WHERE id = $1", [DANTE.id]);
      expect(await insertarUsuario({ tienda: null, rol: 'operador', celular: DANTE.celular })).toBe('sin error');
    });
  });

  describe('sesiones y enlaces', () => {
    const insertarSesion = (usuarioId: string, token: string, extra: { inactividad?: Date; vence?: Date } = {}) =>
      sqlstateDe(
        ejecutarComoAdmin(
          `INSERT INTO public.sesiones (usuario_id, token_hash, creada_en, ultimo_uso_en, vence_inactividad_en, vence_en)
           VALUES ($1, decode($2, 'hex'), $3, $3, $4, $5)`,
          [usuarioId, sha256Hex(token), AHORA, extra.inactividad ?? new Date(AHORA.getTime() + 3_600_000), extra.vence ?? new Date(AHORA.getTime() + 86_400_000)],
        ),
      );

    it('dos sesiones con el mismo hash de token → 23505', async () => {
      expect(await insertarSesion(ANA.id, 'token-repetido')).toBe('sin error');
      expect(await insertarSesion(BETO.id, 'token-repetido')).toBe('23505');
    });

    it('un usuario puede tener varias sesiones (dos ingresos dan dos sesiones)', async () => {
      expect(await insertarSesion(ANA.id, 'primero')).toBe('sin error');
      expect(await insertarSesion(ANA.id, 'segundo')).toBe('sin error');
    });

    it('sesión de un usuario que no existe → 23503', async () => {
      expect(await insertarSesion('0192f0a0-0000-7000-8000-0000000000ff', 'huerfana')).toBe('23503');
    });

    it('vence_inactividad_en posterior a vence_en → 23514', async () => {
      const codigo = await insertarSesion(ANA.id, 'inactividad-larga', {
        inactividad: new Date(AHORA.getTime() + 2 * 86_400_000),
        vence: new Date(AHORA.getTime() + 86_400_000),
      });
      expect(codigo).toBe('23514');
    });

    it('vence_inactividad_en igual a vence_en es válido (el tope de 90 días corta la inactividad)', async () => {
      const mismo = new Date(AHORA.getTime() + 86_400_000);
      expect(await insertarSesion(ANA.id, 'igual', { inactividad: mismo, vence: mismo })).toBe('sin error');
    });

    it('UPDATE que empuja vence_inactividad_en más allá de vence_en → 23514', async () => {
      expect(
        await sqlstateDe(
          ejecutarComoAdmin("UPDATE public.sesiones SET vence_inactividad_en = vence_en + interval '1 second' WHERE usuario_id = $1", [ANA.id]),
        ),
      ).toBe('23514');
    });

    it('enlace con el mismo hash → 23505; tipo desconocido → 23514; usuario inexistente → 23503', async () => {
      const insertar = (usuarioId: string, token: string, tipo: string) =>
        sqlstateDe(
          ejecutarComoAdmin(
            `INSERT INTO public.enlaces_acceso (usuario_id, token_hash, tipo, creado_en, vence_en) VALUES ($1, decode($2, 'hex'), $3, $4, $5)`,
            [usuarioId, sha256Hex(token), tipo, AHORA, new Date(AHORA.getTime() + 86_400_000)],
          ),
        );
      expect(await insertar(ANA.id, tokenDeEnlace(BETO), 'restablecimiento')).toBe('23505');
      expect(await insertar(ANA.id, 'otro-enlace', 'invitacion')).toBe('23514');
      expect(await insertar('0192f0a0-0000-7000-8000-0000000000ff', 'otro-enlace', 'activacion')).toBe('23503');
      expect(await insertar(ANA.id, 'enlace-de-ana', 'activacion')).toBe('sin error');
    });

    it('intentos_ingreso: la clave es única y es la clave primaria', async () => {
      const [f] = await filasComoAdmin<{ n: number }>(
        `SELECT count(*)::int AS n FROM pg_constraint WHERE conrelid = 'public.intentos_ingreso'::regclass AND contype = 'p'`,
      );
      expect(f?.n).toBe(1);
      expect(
        await sqlstateDe(
          ejecutarComoAdmin(`INSERT INTO public.intentos_ingreso (clave, fallos, ventana_desde) SELECT clave, 1, $1 FROM public.intentos_ingreso`, [AHORA]),
        ),
      ).toBe('23505');
    });
  });

  describe('altas simultáneas por enAcceso (CA-14: cupo e índice de celular los garantiza la base)', () => {
    /** Inserta un usuario dentro de un envoltorio y retiene la transacción un momento para que las demás se solapen. */
    const alta = (tienda: string | null, rol: string, nombre: string, celular: string) =>
      enAcceso(global(), async (tx) => {
        await tx.execute(
          sql`INSERT INTO public.usuarios (tienda_id, rol, nombre, celular) VALUES (${tienda}, ${rol}, ${nombre}, ${celular})`,
        );
        await tx.execute(sql`SELECT pg_sleep(0.15)`);
      });

    const celulares = (n: number) => Array.from({ length: n }, (_, i) => `+5198765450${i}`);

    it('dos altas simultáneas de vendedor en T2 → una entra y la otra falla con 23505', async () => {
      const r = await Promise.allSettled(celulares(2).map((c, i) => alta(T2.id, 'vendedor', `Gus ${i}`, c)));
      expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
      const falla = r.find((x): x is PromiseRejectedResult => x.status === 'rejected');
      expect(await sqlstateDe(Promise.reject(falla?.reason))).toBe('23505');
      expect(await contar('usuarios', `tienda_id = '${T2.id}' AND rol = 'vendedor'`)).toBe(1);
    });

    it('seis altas simultáneas de vendedor en T2 → exactamente una', async () => {
      const r = await Promise.allSettled(celulares(6).map((c, i) => alta(T2.id, 'vendedor', `Gus ${i}`, c)));
      expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
      for (const x of r) {
        if (x.status === 'rejected') expect(await sqlstateDe(Promise.reject(x.reason))).toBe('23505');
      }
      expect(await contar('usuarios', `tienda_id = '${T2.id}' AND rol = 'vendedor'`)).toBe(1);
    });

    it('altas simultáneas de vendedor en tiendas distintas y celulares distintos → todas entran', async () => {
      await ejecutarComoAdmin("UPDATE public.usuarios SET estado = 'eliminado' WHERE id = $1", [BETO.id]);
      const r = await Promise.allSettled([
        alta(T1.id, 'vendedor', 'Gus 1', celulares(2)[0] as string),
        alta(T2.id, 'vendedor', 'Gus 2', celulares(2)[1] as string),
      ]);
      expect(r.map((x) => x.status)).toEqual(['fulfilled', 'fulfilled']);
    });

    it('el mismo celular en altas simultáneas de roles de plataforma → una sola entra', async () => {
      const r = await Promise.allSettled(['administrador', 'operador', 'repartidor', 'administrador'].map((rol, i) => alta(null, rol, `Gus ${i}`, CELULAR_LIBRE)));
      expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
      expect(await contar('usuarios', `celular = '${CELULAR_LIBRE}'`)).toBe(1);
    });

    it('el dueño elimina a su vendedor y crea otro a la vez: el alta espera la confirmación y el cupo queda en uno', async () => {
      const dueno = contextoAccesoDeTienda(crearContextoTienda(T1.id));
      const eliminar = enAcceso(dueno, async (tx) => {
        await tx.execute(sql`UPDATE public.usuarios SET estado = 'eliminado' WHERE id = ${BETO.id}`);
        await tx.execute(sql`SELECT pg_sleep(0.15)`);
      });
      await new Promise((resolver) => setTimeout(resolver, 50));
      const crear = enAcceso(dueno, (tx) =>
        tx.execute(sql`INSERT INTO public.usuarios (tienda_id, rol, nombre, celular) VALUES (${T1.id}, 'vendedor', 'Gus Nuevo', ${CELULAR_LIBRE})`),
      );
      await Promise.all([eliminar, crear]);
      expect(await contar('usuarios', `tienda_id = '${T1.id}' AND rol = 'vendedor' AND estado <> 'eliminado'`)).toBe(1);
    });
  });

  describe('enlace de un solo uso (DELETE … RETURNING): dos usos simultáneos → exactamente uno', () => {
    it('cinco usos a la vez del mismo enlace vigente: una sola recibe la fila', async () => {
      const hash = sha256Hex(tokenDeEnlace(BETO));
      const usos = await Promise.all(
        Array.from({ length: 5 }, () =>
          enAcceso(global(), async (tx) => {
            const f = await filas<{ usuario_id: string }>(
              tx,
              sql`DELETE FROM public.enlaces_acceso WHERE token_hash = decode(${hash}, 'hex') AND ${ahora}::timestamptz < vence_en RETURNING usuario_id::text`,
            );
            await tx.execute(sql`SELECT pg_sleep(0.1)`);
            return f;
          }),
        ),
      );
      expect(usos.filter((f) => f.length === 1)).toHaveLength(1);
      expect(usos.flat()).toEqual([{ usuario_id: BETO.id }]);
      expect(await contar('enlaces_acceso', `usuario_id = '${BETO.id}'`)).toBe(0);
    });

    it('un enlace vencido (24 h exactas) no se entrega: [creado, vence) es semiabierto', async () => {
      const hash = sha256Hex(tokenDeEnlace(CARLA));
      const venceEn = new Date(AHORA.getTime() + 24 * 3_600_000).toISOString();
      const f = await enAcceso(global(), (tx) =>
        filas(tx, sql`DELETE FROM public.enlaces_acceso WHERE token_hash = decode(${hash}, 'hex') AND ${venceEn}::timestamptz < vence_en RETURNING usuario_id`),
      );
      expect(f).toEqual([]);
      expect(await contar('enlaces_acceso', `usuario_id = '${CARLA.id}'`)).toBe(1);
    });
  });
});
