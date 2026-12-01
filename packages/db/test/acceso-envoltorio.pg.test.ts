// Spec 005 · T5 · `enAcceso` contra Postgres real (ADR 0020, «Envoltorio»; ADR 0019, pasos 1 a 6 y guarda de SQL final):
// sesión dentro del envoltorio (global y de tienda), éxito, error, `tx` que escapa, conexión contaminada y
// `ContextoAlterado` por rol, tienda y ámbito antes del COMMIT. Datos inventados (Ley 29733): T1, T2 del arnés.
// Sin servidor en `desarrollo` queda omitida (no en verde); en otro entorno falla (arnés, hayBase).
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  ErrorContexto,
  TransaccionTerminada,
  contextoAccesoDeTienda,
  crearContextoAccesoGlobal,
  crearContextoTienda,
  enAcceso,
  enPlataforma,
  enPublico,
  enTienda,
  crearContextoPlataforma,
  type ContextoAcceso,
  type Tx,
} from '../src/index.js';
import { T1, T2, hayBase } from './arnes/index.js';
import { AHORA, CELULAR_LIBRE, CLAVE_INTENTOS, TIENDA_NULA, comoAdmin, contar, ejecutarComoAdmin, usarBaseAcceso } from './acceso-ayuda.js';
import { MENSAJE_SESION_ALTERADA, esSesionAlterada, estado, fallo, hayEnCadena, usarBase } from './ayuda.js';

const conBase = await hayBase();

const global = () => crearContextoAccesoGlobal();
const deTienda = (id: string) => contextoAccesoDeTienda(crearContextoTienda(id));

/** Funciones del fixture: las crea y las borra el admin dentro de la prueba; las ejecuta `app_acceso` (PUBLIC). */
const FUNCIONES = ['t5_cambia_rol', 't5_cambia_tienda', 't5_cambia_ambito'] as const;
type Funcion = (typeof FUNCIONES)[number];

const CREAR_FUNCIONES = `
CREATE FUNCTION public.t5_cambia_rol(valor text) RETURNS text LANGUAGE sql AS $f$ SELECT set_config('role', valor, true) $f$;
CREATE FUNCTION public.t5_cambia_tienda(valor text) RETURNS text LANGUAGE sql AS $f$ SELECT set_config('app.tienda_id', valor, true) $f$;
CREATE FUNCTION public.t5_cambia_ambito(valor text) RETURNS text LANGUAGE sql AS $f$ SELECT set_config('app.ambito', valor, true) $f$;
`;
const BORRAR_FUNCIONES = FUNCIONES.map((f) => `DROP FUNCTION IF EXISTS public.${f}(text);`).join('\n');

interface Caso {
  nombre: string;
  correr: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T>;
  /** Lo que este alcance sí puede escribir (ADR 0020): el global, un intento; el de tienda, un vendedor de su tienda. */
  escribir: SQL;
  /** Tabla donde cae `escribir`, para comprobar que no se confirmó. */
  tabla: 'intentos_ingreso' | 'usuarios';
  /** Cada alteración: qué función llamar y con qué valor (distinto de lo que fijó el envoltorio). */
  alteraciones: [string, Funcion, string][];
}

const INSERTAR_INTENTO = sql`INSERT INTO public.intentos_ingreso (clave, fallos, ventana_desde)
                             VALUES (decode(${CLAVE_INTENTOS}, 'hex'), 1, '2026-03-02T15:00:00Z'::timestamptz)`;

/** Con alcance de tienda `app_acceso` no toca `intentos_ingreso` (42501): lo suyo es el vendedor de su tienda. */
const INSERTAR_VENDEDOR_DE_T1 = sql`INSERT INTO public.usuarios (tienda_id, rol, nombre, celular, creado_en, actualizado_en)
                                    VALUES (${T1.id}, 'vendedor', 'Gus Inventado', ${CELULAR_LIBRE}, ${AHORA.toISOString()}::timestamptz, ${AHORA.toISOString()}::timestamptz)`;

const CASOS: Caso[] = [
  {
    nombre: 'enAcceso(global)',
    correr: (fn) => enAcceso(global(), fn),
    escribir: INSERTAR_INTENTO,
    tabla: 'intentos_ingreso',
    alteraciones: [
      ['rol → app_plataforma', 't5_cambia_rol', 'app_plataforma'],
      ['rol → app_tienda', 't5_cambia_rol', 'app_tienda'],
      ['rol → none (vuelve a regalos_app)', 't5_cambia_rol', 'none'],
      ['tienda → T1', 't5_cambia_tienda', T1.id],
      ['tienda → vacía', 't5_cambia_tienda', ''],
      ['ámbito → acceso-tienda (de global a una tienda)', 't5_cambia_ambito', 'acceso-tienda'],
      ['ámbito → plataforma', 't5_cambia_ambito', 'plataforma'],
      ['ámbito → tienda', 't5_cambia_ambito', 'tienda'],
      ['ámbito → vacío', 't5_cambia_ambito', ''],
    ],
  },
  {
    nombre: 'enAcceso(tienda T1)',
    correr: (fn) => enAcceso(deTienda(T1.id), fn),
    escribir: INSERTAR_VENDEDOR_DE_T1,
    tabla: 'usuarios',
    alteraciones: [
      ['rol → app_plataforma', 't5_cambia_rol', 'app_plataforma'],
      ['rol → none (vuelve a regalos_app)', 't5_cambia_rol', 'none'],
      ['tienda → T2', 't5_cambia_tienda', T2.id],
      ['tienda → UUID nulo (la del global)', 't5_cambia_tienda', TIENDA_NULA],
      ['tienda → vacía', 't5_cambia_tienda', ''],
      ['ámbito → acceso (de una tienda a global)', 't5_cambia_ambito', 'acceso'],
      ['ámbito → plataforma', 't5_cambia_ambito', 'plataforma'],
      ['ámbito → vacío', 't5_cambia_ambito', ''],
    ],
  },
];

async function backendVivo(pid: number): Promise<boolean> {
  return comoAdmin('consultar pg_stat_activity', async (c) => {
    const { rows } = await c.query<{ n: number }>('SELECT count(*)::int AS n FROM pg_stat_activity WHERE pid = $1', [pid]);
    return (rows[0]?.n ?? 0) > 0;
  });
}

describe.skipIf(!conBase)('enAcceso', () => {
  beforeAll(async () => {
    await ejecutarComoAdmin(BORRAR_FUNCIONES);
    await ejecutarComoAdmin(CREAR_FUNCIONES);
  });
  afterAll(async () => {
    await ejecutarComoAdmin(BORRAR_FUNCIONES);
  });

  describe('sesión dentro del envoltorio', () => {
    usarBase('una vez');

    it('global: corre como app_acceso, entra como regalos_app, ámbito `acceso` y la tienda nula', async () => {
      const e = await enAcceso(global(), estado);
      expect(e).toMatchObject({ usuario: 'app_acceso', sesion: 'regalos_app', ambito: 'acceso', tienda: TIENDA_NULA });
    });

    it.each([T1.id, T2.id])('de tienda %s: ámbito `acceso-tienda` y app.tienda_id con la tienda del contexto', async (tiendaId) => {
      const e = await enAcceso(deTienda(tiendaId), estado);
      expect(e).toMatchObject({ usuario: 'app_acceso', sesion: 'regalos_app', ambito: 'acceso-tienda', tienda: tiendaId });
    });

    it('devuelve lo que devuelve la función', async () => {
      await expect(enAcceso(global(), async () => ({ ok: 42 }))).resolves.toEqual({ ok: 42 });
      await expect(enAcceso(deTienda(T1.id), async () => 'listo')).resolves.toBe('listo');
    });

    it('el mismo contexto sirve para varios envoltorios', async () => {
      const ctx = deTienda(T1.id);
      expect((await enAcceso(ctx, estado)).tienda).toBe(T1.id);
      expect((await enAcceso(ctx, estado)).tienda).toBe(T1.id);
    });
  });

  describe('contexto forjado', () => {
    usarBase('una vez');

    it.each([
      ['global forjado con `as`', { alcance: 'global' }],
      ['de tienda forjado con `as`', { alcance: 'tienda', tiendaId: T1.id }],
      ['de tienda con un id que no es UUID', { alcance: 'tienda', tiendaId: "x'; DROP TABLE usuarios; --" }],
      ['alcance desconocido', { alcance: 'plataforma' }],
      ['null', null],
    ])('%s → ErrorContexto y la función no corre', async (_nombre, forjado) => {
      let corrio = false;
      const e = await fallo(
        enAcceso(forjado as unknown as ContextoAcceso, async () => {
          corrio = true;
        }),
      );
      expect(hayEnCadena(e, ErrorContexto), String(e)).toBe(true);
      expect(corrio).toBe(false);
    });

    it('un contexto de otro envoltorio no vale para enAcceso', async () => {
      const ajeno = crearContextoTienda(T1.id) as unknown as ContextoAcceso;
      const e = await fallo(enAcceso(ajeno, async () => 'no debe correr'));
      expect(hayEnCadena(e, ErrorContexto), String(e)).toBe(true);
    });
  });

  describe('`tx` usado después de terminar', () => {
    usarBase('una vez');

    for (const [nombre, envolver] of [
      ['enAcceso(global)', <T,>(fn: (tx: Tx) => Promise<T>) => enAcceso(global(), fn)],
      ['enAcceso(tienda T1)', <T,>(fn: (tx: Tx) => Promise<T>) => enAcceso(deTienda(T1.id), fn)],
    ] as const) {
      it(`${nombre}: tras terminar bien, el tx guardado lanza TransaccionTerminada`, async () => {
        let escapado: Tx | undefined;
        await envolver(async (tx) => {
          escapado = tx;
        });
        if (!escapado) throw new Error('el envoltorio no llamó a la función');
        const e = await fallo(escapado.execute(sql`SELECT 1 AS uno`));
        expect(hayEnCadena(e, TransaccionTerminada), String(e)).toBe(true);
      });

      it(`${nombre}: tras terminar con error, el tx guardado lanza TransaccionTerminada`, async () => {
        let escapado: Tx | undefined;
        await fallo(
          envolver(async (tx) => {
            escapado = tx;
            throw new Error('falla de la función');
          }),
        );
        if (!escapado) throw new Error('el envoltorio no llamó a la función');
        const e = await fallo(escapado.execute(sql`SELECT 1 AS uno`));
        expect(hayEnCadena(e, TransaccionTerminada), String(e)).toBe(true);
      });
    }

    it('el tx de un acceso global guardado no lee nada mientras otro envoltorio usa el pool', async () => {
      let escapado: Tx | undefined;
      await enAcceso(global(), async (tx) => {
        escapado = tx;
      });
      if (!escapado) throw new Error('el envoltorio no llamó a la función');
      const guardado = escapado;
      const intentos = await Promise.all(
        Array.from({ length: 8 }, () =>
          enAcceso(deTienda(T2.id), async (tx) => {
            const r = await guardado.execute(sql`SELECT id::text FROM public.tiendas`).catch((e: unknown) => e);
            await tx.execute(sql`SELECT pg_sleep(0.03)`);
            return r;
          }),
        ),
      );
      for (const r of intentos) expect(hayEnCadena(r, TransaccionTerminada), String(r)).toBe(true);
    });
  });

  describe('sentencias que cambian la sesión (guarda de SQL final)', () => {
    usarBase('una vez');

    const SENTENCIAS = {
      'SET LOCAL ROLE app_plataforma': sql`SET LOCAL ROLE app_plataforma`,
      'SET LOCAL ROLE app_tienda': sql`SET LOCAL ROLE app_tienda`,
      'RESET ROLE': sql`RESET ROLE`,
      'set_config del ámbito': sql`SELECT set_config('app.ambito', 'plataforma', true)`,
      'set_config de la tienda': sql`SELECT set_config('app.tienda_id', ${T1.id}, true)`,
      'SET LOCAL app.ambito': sql`SET LOCAL app.ambito = 'plataforma'`,
      'DISCARD ALL': sql`DISCARD ALL`,
    };

    for (const caso of ['global', 'tienda'] as const) {
      for (const [nombre, sentencia] of Object.entries(SENTENCIAS)) {
        it(`${nombre} dentro de enAcceso(${caso}) → ContextoAlterado de mensaje fijo, sin el SQL ni ids`, async () => {
          const ctx = caso === 'global' ? global() : deTienda(T1.id);
          const e = await fallo(
            enAcceso(ctx, async (tx) => {
              await tx.execute(sentencia);
              return 'confirmado';
            }),
          );
          expect(esSesionAlterada(e), String(e)).toBe(true);
          expect((e as Error).message).toBe(MENSAJE_SESION_ALTERADA);
        });
      }
    }
  });

  describe('ContextoAlterado por rol, tienda y ámbito antes del COMMIT (función de la base que la guarda no ve)', () => {
    usarBaseAcceso({ sembrar: false });

    for (const caso of CASOS) {
      describe(caso.nombre, () => {
        it.each(caso.alteraciones)(
          '%s sin restaurar → ContextoAlterado de mensaje fijo, nada confirmado y conexión destruida',
          async (_nombre, funcion, valor) => {
            let pid = 0;
            let llego = false;
            const e = await fallo(
              caso.correr(async (tx) => {
                pid = (await estado(tx)).pid;
                await tx.execute(caso.escribir);
                await tx.execute(sql`SELECT ${sql.raw(`public.${funcion}`)}(${valor})`);
                llego = true; // la guarda no vio nada: solo el nombre de la función
                return 'siguió';
              }),
            );
            expect(llego, 'la función de la base no llegó a correr: la guarda la rechazó antes').toBe(true);
            expect(esSesionAlterada(e), String(e)).toBe(true);
            const texto = JSON.stringify(e, Object.getOwnPropertyNames(e as object)) + String(e);
            expect(texto).not.toContain(T1.id);
            expect(texto).not.toContain(T2.id);
            expect(await contar(caso.tabla), 'se confirmó lo escrito antes de la alteración').toBe(0);
            await vi.waitFor(async () => expect(await backendVivo(pid), `el backend ${pid} sigue vivo`).toBe(false), {
              timeout: 5_000,
              interval: 100,
            });
          },
        );
      });
    }

    it('la conexión destruida no contamina: el envoltorio siguiente ve su propia sesión', async () => {
      await fallo(enAcceso(global(), (tx) => tx.execute(sql`SELECT public.t5_cambia_ambito('acceso-tienda')`)));
      const vista = await enAcceso(deTienda(T1.id), estado);
      expect([vista.usuario, vista.tienda, vista.ambito]).toEqual(['app_acceso', T1.id, 'acceso-tienda']);
      const otra = await enAcceso(global(), estado);
      expect([otra.usuario, otra.tienda, otra.ambito]).toEqual(['app_acceso', TIENDA_NULA, 'acceso']);
    });

    it('la función que deja la sesión como la fijó el envoltorio se confirma (control)', async () => {
      const igual = await enAcceso(global(), async (tx) => {
        await tx.execute(sql`SELECT public.t5_cambia_ambito('acceso')`);
        await tx.execute(INSERTAR_INTENTO);
        return estado(tx);
      });
      expect([igual.usuario, igual.ambito]).toEqual(['app_acceso', 'acceso']);
      expect(await contar('intentos_ingreso')).toBe(1);
    });
  });

  describe('éxito, error y conexión reutilizada', () => {
    usarBaseAcceso({ sembrar: false });

    it('con éxito confirma lo escrito', async () => {
      await enAcceso(global(), (tx) => tx.execute(INSERTAR_INTENTO));
      expect(await contar('intentos_ingreso', `clave = decode('${CLAVE_INTENTOS}', 'hex')`)).toBe(1);
    });

    it('si la función lanza, el error sale tal cual y se revierte lo escrito', async () => {
      const propio = new Error('falla de la función');
      const e = await fallo(
        enAcceso(global(), async (tx) => {
          await tx.execute(INSERTAR_INTENTO);
          throw propio;
        }),
      );
      expect(e).toBe(propio);
      expect(await contar('intentos_ingreso')).toBe(0);
    });

    it('un error de SQL dentro de la función revierte todo y no deja la conexión en transacción abortada', async () => {
      const e = await fallo(
        enAcceso(global(), async (tx) => {
          await tx.execute(INSERTAR_INTENTO);
          await tx.execute(sql`SELECT 1 / 0`);
        }),
      );
      expect(e).toBeInstanceOf(Error);
      expect(await contar('intentos_ingreso')).toBe(0);
      await expect(enAcceso(global(), async (tx) => (await estado(tx)).usuario)).resolves.toBe('app_acceso');
    });

    it('la conexión vuelve al pool sin rol, tienda ni ámbito: enPublico, enTienda y enPlataforma la ven limpia', async () => {
      const pids = new Set<number>();
      for (const alcance of [global(), deTienda(T1.id)]) {
        pids.add((await enAcceso(alcance, estado)).pid);
      }
      // Con un pool de conexiones reutilizadas, cualquier otro envoltorio puede tocar la misma conexión.
      for (let i = 0; i < 6; i++) {
        const p = await enPublico(estado);
        expect([p.usuario, p.sesion, p.tienda ?? '', p.ambito]).toEqual(['app_publico', 'regalos_app', '', 'publico']);
        const t = await enTienda(crearContextoTienda(T2.id), estado);
        expect([t.usuario, t.tienda, t.ambito]).toEqual(['app_tienda', T2.id, 'tienda']);
        const pl = await enPlataforma(crearContextoPlataforma('pruebas-db'), estado);
        expect([pl.usuario, pl.tienda ?? '', pl.ambito]).toEqual(['app_plataforma', '', 'plataforma']);
        const a = await enAcceso(i % 2 === 0 ? global() : deTienda(T1.id), estado);
        pids.add(a.pid);
        expect(a.ambito).toBe(i % 2 === 0 ? 'acceso' : 'acceso-tienda');
      }
      expect(pids.size).toBeGreaterThan(0);
    });

    it('diez envoltorios simultáneos de alcances mezclados ven cada uno su propia sesión', async () => {
      const resultados = await Promise.all(
        Array.from({ length: 10 }, (_, i) => {
          const tiendaId = i % 2 === 0 ? T1.id : T2.id;
          const ctx: ContextoAcceso = i % 3 === 0 ? global() : deTienda(tiendaId);
          return enAcceso(ctx, async (tx) => {
            await tx.execute(sql`SELECT pg_sleep(0.05)`);
            const e = await estado(tx);
            return { esperado: i % 3 === 0 ? 'acceso' : tiendaId, visto: i % 3 === 0 ? e.ambito : e.tienda };
          });
        }),
      );
      for (const r of resultados) expect(r.visto).toBe(r.esperado);
    });
  });
});
