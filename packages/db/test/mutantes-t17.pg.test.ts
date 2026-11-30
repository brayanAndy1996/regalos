// Spec 004 · T17 · Pruebas que matan mutantes sobrevivientes y cubren ramas sin probar de `packages/db/src`:
// cómo el envoltorio reconoce las sentencias que controlan la transacción (separadores, comentarios anidados,
// `ROLLBACK TO`, `PREPARE`), la marca de alterado aunque la función atrape el error, el `tx` usado mientras el
// envoltorio confirma o revierte, la transacción terminada por otra vía, el ámbito de cada envoltorio, contextos
// forjados, la conexión que no vuelve al pool si queda sucia y `comprobarConexion`/`cerrarDb`.
// Varias pruebas interceptan la conexión que el envoltorio pide al pool para simular fallas de Postgres que no se
// pueden provocar desde la función (un ROLLBACK o un DISCARD ALL que fallan, una transacción que termina sola).
// Datos inventados (Ley 29733): T1, T2 y una nota por tienda.
import { sql } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ContextoAlterado,
  ErrorContexto,
  TransaccionTerminada,
  cerrarDb,
  comprobarConexion,
  crearContextoPlataforma,
  crearContextoTienda,
  enPlataforma,
  enPublico,
  enTienda,
  type ContextoPlataforma,
  type ContextoTienda,
  type Tx,
} from '../src/index.js';
import { poolPrivado } from '../src/conexion.js';
import { NOTA_T1, NOTA_T2, T1, T2, hayBase } from './arnes/index.js';
import { NOTA_NUEVA, cadena, codigoPg, fallo, filas, hayEnCadena, notasComoAdmin, usarBase } from './ayuda.js';

const conBase = await hayBase();

type Pool = ReturnType<typeof poolPrivado>;
/** Lo que estas pruebas tocan del cliente de pg que presta el pool (sin importar `pg`). */
interface Cliente {
  query: (...a: unknown[]) => Promise<unknown>;
  release: (destruir?: boolean | Error) => void;
  emit: (evento: string, ...a: unknown[]) => boolean;
  listenerCount: (evento: string) => number;
}

const MENSAJE_CONTROL = 'la función intentó controlar la transacción del envoltorio';
const MENSAJE_SESION = 'el rol o el contexto de la sesión cambiaron dentro del envoltorio';

class FalloInventado extends Error {}

const ctxT1 = (): ContextoTienda => crearContextoTienda(T1.id);

/** Escribe una nota de T1 y luego corre `sentencias` con el `tx` (texto tal cual, sin `sql.raw`). */
function escribirYCorrer(sentencias: readonly string[]): (tx: Tx) => Promise<string> {
  return async (tx) => {
    await tx.execute(
      sql`INSERT INTO public.notas_prueba (id, tienda_id, texto) VALUES (${NOTA_NUEVA}, ${T1.id}, 'nota de prueba t17')`,
    );
    for (const s of sentencias) await tx.execute(s);
    return 'sin error';
  };
}

async function idsDeNotas(): Promise<string[]> {
  return (await notasComoAdmin()).map((n) => n.id);
}

/** `true` si en la cadena del error hay un `ContextoAlterado` con ese mensaje. */
function alteradoCon(e: unknown, mensaje: string): boolean {
  return cadena(e).some((x) => x instanceof ContextoAlterado && x.message === mensaje);
}

/** El texto de una consulta tal como la recibe el cliente de pg (texto u objeto con `text`). */
function textoDe(config: unknown): unknown {
  return typeof config === 'string' ? config : (config as { text?: unknown } | null)?.text;
}

/** El cliente que ve Drizzle dentro del envoltorio (el protegido), como lo alcanza ronda1 (A-3). */
function clienteDe(tx: Tx): { query: (config: unknown) => Promise<unknown> } {
  return (tx as unknown as { session: { client: { query: (config: unknown) => Promise<unknown> } } }).session.client;
}

/** `connect` original de cada pool, para no encadenar espías cuando una prueba intercepta varias conexiones. */
const conectarOriginal = new WeakMap<Pool, () => Promise<Cliente>>();

/**
 * Intercepta la próxima conexión que se pida al pool: registra con qué argumento se libera
 * (`true` = se destruye; `false` = vuelve al pool) y deja ajustar el cliente antes de usarlo.
 */
function espiarProximaConexion(ajustar?: (c: Cliente) => void): { liberadas: unknown[] } {
  const pool = poolPrivado();
  let conectar = conectarOriginal.get(pool);
  if (!conectar) {
    conectar = pool.connect.bind(pool) as unknown as () => Promise<Cliente>;
    conectarOriginal.set(pool, conectar);
  }
  const original = conectar;
  const liberadas: unknown[] = [];
  vi.spyOn(pool, 'connect').mockImplementationOnce((async () => {
    const c = await original();
    const liberar = c.release.bind(c);
    c.release = (destruir?: boolean | Error) => {
      liberadas.push(destruir);
      liberar(destruir);
    };
    ajustar?.(c);
    return c;
  }) as unknown as Pool['connect']);
  return { liberadas };
}

/** Reemplaza `query` del cliente: `antes` corre con la consulta original disponible y decide qué devolver. */
function interceptarConsultas(
  c: Cliente,
  antes: (texto: unknown, consultar: (...a: unknown[]) => Promise<unknown>, a: unknown[]) => Promise<unknown> | undefined,
): void {
  const consultar = c.query.bind(c);
  c.query = (...a: unknown[]) => antes(textoDe(a[0]), consultar, a) ?? consultar(...a);
}

describe.skipIf(!conBase)('T17 · mutantes de packages/db', () => {
  usarBase('cada prueba');
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('sentencias que controlan la transacción dentro de la función', () => {
    // Todas terminan, abren o preparan la transacción: no llegan a Postgres y el envoltorio revierte la nota.
    const BLOQUEADAS: readonly string[] = [
      'COMMIT',
      'commit',
      'Commit and chain',
      'COMMIT TO s',
      'END',
      'end work',
      'ABORT',
      'ROLLBACK',
      'rollback work',
      'ROLLBACK TRANSACTION',
      'ROLLBACK AND CHAIN',
      "ROLLBACK PREPARED 't17'",
      "COMMIT PREPARED 't17'",
      'BEGIN',
      'START TRANSACTION',
      "PREPARE TRANSACTION 't17'",
      "prepare /* a */ Transaction 't17'",
      '   COMMIT',
      '\n\t\r COMMIT',
      ';COMMIT',
      '; ;\nCOMMIT',
      '-- comentario\nCOMMIT',
      '-- comentario\r\nCOMMIT',
      '/* comentario */COMMIT',
      '/* a /* b */ c */ COMMIT',
      '/**/ /* y */ -- z\n ; commit',
      '/* a */ rollback /* b */ work -- c\n',
      'ROLLBACK /* to */ WORK',
    ];
    for (const sentencia of BLOQUEADAS) {
      it(`bloquea ${JSON.stringify(sentencia)} y revierte lo escrito`, async () => {
        const e = await fallo(enTienda(ctxT1(), escribirYCorrer([sentencia])));
        expect(alteradoCon(e, MENSAJE_CONTROL), String(e)).toBe(true);
        expect(await idsDeNotas()).toEqual([NOTA_T1.id, NOTA_T2.id]);
      });

      // Si la sentencia llegara a Postgres (p. ej. un ABORT), lo escrito después correría fuera de la transacción.
      it(`tras ${JSON.stringify(sentencia)} atrapado, lo escrito después tampoco queda`, async () => {
        const e = await fallo(
          enTienda(ctxT1(), async (tx) => {
            await tx.execute(sentencia).catch(() => undefined);
            return escribirYCorrer([])(tx);
          }),
        );
        expect(alteradoCon(e, MENSAJE_CONTROL), String(e)).toBe(true);
        expect(await idsDeNotas()).toEqual([NOTA_T1.id, NOTA_T2.id]);
      });
    }

    // Puntos de guardado, sentencias preparadas sin `TRANSACTION` y comentarios que solo contienen la palabra:
    // llegan a Postgres y la transacción se confirma con la nota.
    const PERMITIDAS: readonly (readonly string[])[] = [
      ['SAVEPOINT s', 'ROLLBACK TO s'],
      ['SAVEPOINT s', 'ROLLBACK TO SAVEPOINT s'],
      ['SAVEPOINT s', 'rollback work to s'],
      ['SAVEPOINT s', 'ROLLBACK TRANSACTION TO SAVEPOINT s'],
      ['SAVEPOINT s', '/* x */ ROLLBACK /* y */ TO s'],
      ['SAVEPOINT s', 'RELEASE SAVEPOINT s'],
      ['PREPARE consulta_t AS SELECT 1'],
      ['/* a /* COMMIT */ b */ SELECT 1'],
      ['/* COMMIT */ SELECT 1'],
      ['-- COMMIT\nSELECT 1'],
      ['SELECT 1 /* COMMIT */'],
      ['select 1 as commit'],
    ];
    for (const sentencias of PERMITIDAS) {
      it(`deja pasar ${JSON.stringify(sentencias)} y confirma`, async () => {
        await expect(enTienda(ctxT1(), escribirYCorrer(sentencias))).resolves.toBe('sin error');
        expect(await idsDeNotas()).toContain(NOTA_NUEVA);
      });
    }

    // No empiezan con una palabra que controle la transacción: llegan a Postgres, que las rechaza por sintaxis.
    // `SELECT 1; COMMIT` muestra que va por el protocolo extendido (una sola sentencia): el COMMIT no corre.
    const DE_POSTGRES: readonly string[] = [
      '/* COMMIT',
      '/* a /* b */ COMMIT',
      'commit_ahora',
      'begin_x',
      'x COMMIT',
      '1 COMMIT',
      'SELECT 1; COMMIT',
    ];
    for (const sentencia of DE_POSTGRES) {
      it(`${JSON.stringify(sentencia)} llega a Postgres, falla con 42601 y no deja nada escrito`, async () => {
        const e = await fallo(enTienda(ctxT1(), escribirYCorrer([sentencia])));
        expect(hayEnCadena(e, ContextoAlterado), String(e)).toBe(false);
        expect(codigoPg(e)).toBe('42601');
        expect(await idsDeNotas()).toEqual([NOTA_T1.id, NOTA_T2.id]);
      });
    }

    it('aunque la función atrape el error del COMMIT y termine bien, el envoltorio revierte con ContextoAlterado', async () => {
      const e = await fallo(
        enTienda(ctxT1(), async (tx) => {
          await escribirYCorrer([])(tx);
          try {
            await tx.execute('COMMIT');
          } catch {
            /* la función lo ignora */
          }
          await tx.execute(sql`SELECT 1`);
          return 'terminó';
        }),
      );
      expect(alteradoCon(e, MENSAJE_CONTROL), String(e)).toBe(true);
      expect(await idsDeNotas()).toEqual([NOTA_T1.id, NOTA_T2.id]);
    });

    it('el COMMIT bloqueado no deja la conexión en el pool', async () => {
      const { liberadas } = espiarProximaConexion();
      await fallo(enTienda(ctxT1(), escribirYCorrer(['COMMIT'])));
      expect(liberadas).toEqual([true]);
    });
  });

  describe('consultas que no son texto simple, hechas con el cliente que ve Drizzle', () => {
    const CONFIGS: Record<string, unknown> = {
      'null': null,
      'objeto con nombre y sin texto': { name: 't17_sin_texto' },
      'objeto que se envía solo (submit)': { text: 'SELECT 1', submit: () => undefined },
    };
    for (const [nombre, config] of Object.entries(CONFIGS)) {
      it(`${nombre}: ContextoAlterado dentro y el envoltorio revierte aunque la función siga`, async () => {
        let adentro: unknown;
        const e = await fallo(
          enTienda(ctxT1(), async (tx) => {
            await escribirYCorrer([])(tx);
            try {
              await clienteDe(tx).query(config);
              adentro = 'sin error';
            } catch (error) {
              adentro = error;
            }
            return 'terminó';
          }),
        );
        expect(adentro).toBeInstanceOf(ContextoAlterado);
        expect((adentro as Error).message).toBe(MENSAJE_CONTROL);
        expect(alteradoCon(e, MENSAJE_CONTROL), String(e)).toBe(true);
        expect(await idsDeNotas()).toEqual([NOTA_T1.id, NOTA_T2.id]);
      });
    }
  });

  describe('comprobación antes del COMMIT', () => {
    it('cambiar solo app.ambito → ContextoAlterado con su mensaje', async () => {
      const e = await fallo(
        enTienda(ctxT1(), async (tx) => {
          await escribirYCorrer([])(tx);
          await tx.execute(sql`SELECT set_config('app.ambito', 'plataforma', true)`);
        }),
      );
      expect(alteradoCon(e, MENSAJE_SESION), String(e)).toBe(true);
      expect(await idsDeNotas()).toEqual([NOTA_T1.id, NOTA_T2.id]);
    });

    it('cambiar solo app.tienda_id → ContextoAlterado con su mensaje', async () => {
      const e = await fallo(
        enTienda(ctxT1(), (tx) => tx.execute(sql`SELECT set_config('app.tienda_id', ${T2.id}, true)`)),
      );
      expect(alteradoCon(e, MENSAJE_SESION), String(e)).toBe(true);
    });

    it('si la transacción termina por otra vía mientras corre la función, se detecta al volver de la consulta', async () => {
      const MARCA = 'SELECT 1 AS t17_termina';
      espiarProximaConexion((c) =>
        interceptarConsultas(c, (texto, consultar, a) =>
          texto === MARCA ? consultar('COMMIT').then(() => consultar(...a)) : undefined,
        ),
      );
      const e = await fallo(enTienda(ctxT1(), async (tx) => tx.execute(MARCA)));
      expect(alteradoCon(e, MENSAJE_CONTROL), String(e)).toBe(true);
    });

    it('una transacción nueva con el mismo rol, tienda y ámbito se detecta por su inicio', async () => {
      const MARCA = 'SELECT 1 AS t17_reabre';
      espiarProximaConexion((c) =>
        interceptarConsultas(c, (texto, consultar, a) =>
          texto === MARCA
            ? (async () => {
                await consultar('COMMIT');
                await consultar('BEGIN');
                await consultar('SET LOCAL ROLE app_tienda');
                await consultar(`SELECT set_config('app.ambito', 'tienda', true), set_config('app.tienda_id', $1, true)`, [
                  T1.id,
                ]);
                return consultar(...a);
              })()
            : undefined,
        ),
      );
      const e = await fallo(enTienda(ctxT1(), async (tx) => tx.execute(MARCA)));
      expect(alteradoCon(e, MENSAJE_SESION), String(e)).toBe(true);
    });
  });

  describe('el tx usado mientras el envoltorio confirma o revierte', () => {
    for (const [nombre, final, fn] of [
      ['confirma', 'commit', async () => 'ok'],
      [
        'revierte',
        'rollback',
        async () => {
          throw new FalloInventado('falla inventada');
        },
      ],
    ] as const) {
      it(`mientras ${nombre}, una consulta con el tx lanza TransaccionTerminada`, async () => {
        let escapado: Tx | undefined;
        let intento: Promise<unknown> | undefined;
        espiarProximaConexion((c) =>
          interceptarConsultas(c, (texto) => {
            if (texto === final && escapado) {
              intento = escapado.execute(sql`SELECT 1`).then(
                () => 'sin error',
                (e: unknown) => e,
              );
            }
            return undefined;
          }),
        );
        await enTienda(ctxT1(), async (tx) => {
          escapado = tx;
          return fn();
        }).catch(() => undefined);
        const r = await intento;
        expect(hayEnCadena(r, TransaccionTerminada), String(r)).toBe(true);
      });
    }

    it('después de terminar, el tx lanza TransaccionTerminada con su mensaje', async () => {
      let escapado: Tx | undefined;
      await enTienda(ctxT1(), async (tx) => {
        escapado = tx;
      });
      const e = await fallo((escapado as Tx).execute(sql`SELECT 1`));
      const terminada = cadena(e).find((x) => x instanceof TransaccionTerminada);
      expect((terminada as Error | undefined)?.message).toBe('la transacción del envoltorio ya terminó');
    });
  });

  describe('fallas al confirmar o revertir', () => {
    it('si el ROLLBACK falla, se relanza el error original de la función y la conexión se destruye', async () => {
      const { liberadas } = espiarProximaConexion((c) =>
        interceptarConsultas(c, (texto) =>
          texto === 'rollback' ? Promise.reject(new Error('rollback que falla (simulado)')) : undefined,
        ),
      );
      const e = await fallo(
        enTienda(ctxT1(), async () => {
          throw new FalloInventado('falla inventada');
        }),
      );
      expect(hayEnCadena(e, FalloInventado), String(e)).toBe(true);
      expect(cadena(e).some((x) => x instanceof Error && x.message.includes('rollback que falla'))).toBe(false);
      expect(liberadas).toEqual([true]);
    });

    it('si el COMMIT falla, el envoltorio falla y la conexión se destruye', async () => {
      const { liberadas } = espiarProximaConexion((c) =>
        interceptarConsultas(c, (texto) =>
          texto === 'commit' ? Promise.reject(new FalloInventado('commit que falla (simulado)')) : undefined,
        ),
      );
      const e = await fallo(enTienda(ctxT1(), escribirYCorrer([])));
      expect(hayEnCadena(e, FalloInventado), String(e)).toBe(true);
      expect(await idsDeNotas()).toEqual([NOTA_T1.id, NOTA_T2.id]);
      expect(liberadas).toEqual([true]);
    });

    it('si la función falla, la conexión se destruye', async () => {
      const { liberadas } = espiarProximaConexion();
      await fallo(
        enTienda(ctxT1(), async () => {
          throw new FalloInventado('falla inventada');
        }),
      );
      expect(liberadas).toEqual([true]);
    });
  });

  describe('ámbito de cada envoltorio', () => {
    const ambito = (tx: Tx) =>
      filas<{ ambito: string }>(tx, sql`SELECT current_setting('app.ambito', true) AS ambito`).then((f) => f[0]?.ambito);

    it('enTienda fija app.ambito = tienda', async () => {
      await expect(enTienda(ctxT1(), ambito)).resolves.toBe('tienda');
    });
    it('enPublico fija app.ambito = publico', async () => {
      await expect(enPublico(ambito)).resolves.toBe('publico');
    });
    it('enPlataforma fija app.ambito = plataforma', async () => {
      await expect(enPlataforma(crearContextoPlataforma('pruebas-db'), ambito)).resolves.toBe('plataforma');
    });
  });

  describe('contextos forjados', () => {
    const FORJADOS: Record<string, unknown> = {
      'literal': { origen: 'pruebas-db', tiendaId: T1.id },
      'congelado': Object.freeze({ origen: 'pruebas-db', tiendaId: T1.id }),
      'null': null,
      'texto': 'pruebas-db',
      'número': 1,
    };
    for (const [nombre, ctx] of Object.entries(FORJADOS)) {
      it(`enPlataforma rechaza ${nombre} con ErrorContexto sin pedir conexión`, async () => {
        const conectar = vi.spyOn(poolPrivado(), 'connect');
        const e = await fallo(enPlataforma(ctx as ContextoPlataforma, async () => 'no debió correr'));
        expect(e).toBeInstanceOf(ErrorContexto);
        expect((e as Error).message).toBe('contexto de plataforma inválido');
        expect(conectar).not.toHaveBeenCalled();
      });

      it(`enTienda rechaza ${nombre} con ErrorContexto sin pedir conexión`, async () => {
        const conectar = vi.spyOn(poolPrivado(), 'connect');
        const e = await fallo(enTienda(ctx as ContextoTienda, async () => 'no debió correr'));
        expect(e).toBeInstanceOf(ErrorContexto);
        expect((e as Error).message).toBe('contexto de tienda inválido');
        expect(conectar).not.toHaveBeenCalled();
      });
    }

    it('un contexto de tienda no vale como de plataforma ni al revés', async () => {
      const deTienda = ctxT1() as unknown as ContextoPlataforma;
      const dePlataforma = crearContextoPlataforma('pruebas-db') as unknown as ContextoTienda;
      expect(await fallo(enPlataforma(deTienda, async () => 1))).toBeInstanceOf(ErrorContexto);
      expect(await fallo(enTienda(dePlataforma, async () => 1))).toBeInstanceOf(ErrorContexto);
    });

    it('los constructores rechazan un arreglo con un valor válido (no convierten la entrada)', () => {
      expect(() => crearContextoTienda([T1.id])).toThrow(new ErrorContexto('contexto de tienda inválido'));
      expect(() => crearContextoPlataforma(['pruebas-db'])).toThrow(new ErrorContexto('contexto de plataforma inválido'));
    });

    it('los mensajes de los constructores no llevan el valor recibido', () => {
      expect(() => crearContextoTienda('no-es-uuid')).toThrow(new ErrorContexto('contexto de tienda inválido'));
      expect(() => crearContextoPlataforma('No Valido')).toThrow(new ErrorContexto('contexto de plataforma inválido'));
    });
  });

  describe('la conexión vuelve al pool solo si quedó limpia', () => {
    it('tras un envoltorio con éxito se devuelve (release sin destruir)', async () => {
      const { liberadas } = espiarProximaConexion();
      await enTienda(ctxT1(), async (tx) => tx.execute(sql`SELECT 1`));
      expect(liberadas).toEqual([false]);
    });

    it('si DISCARD ALL falla después del COMMIT, el resultado se entrega y la conexión se destruye', async () => {
      const { liberadas } = espiarProximaConexion((c) =>
        interceptarConsultas(c, (texto) =>
          texto === 'DISCARD ALL' ? Promise.reject(new Error('falla simulada')) : undefined,
        ),
      );
      await expect(enTienda(ctxT1(), escribirYCorrer([]))).resolves.toBe('sin error');
      expect(liberadas).toEqual([true]);
      expect(await idsDeNotas()).toContain(NOTA_NUEVA);
    });

    // Tras DISCARD ALL la sesión debería quedar como recién abierta; si algo sobrevive, la conexión se destruye.
    const SUCIEDADES: Record<string, string> = {
      'el rol': 'SET ROLE app_tienda',
      'la tienda': `SELECT set_config('app.tienda_id', '${T1.id}', false)`,
      'el ámbito': `SELECT set_config('app.ambito', 'tienda', false)`,
    };
    for (const [nombre, ensuciar] of Object.entries(SUCIEDADES)) {
      it(`si tras DISCARD ALL queda ${nombre}, la conexión se destruye`, async () => {
        const { liberadas } = espiarProximaConexion((c) =>
          interceptarConsultas(c, (texto, consultar) =>
            texto === 'DISCARD ALL' ? consultar('DISCARD ALL').then(() => consultar(ensuciar)) : undefined,
          ),
        );
        await expect(enTienda(ctxT1(), escribirYCorrer([]))).resolves.toBe('sin error');
        expect(liberadas).toEqual([true]);
      });
    }

    it('una consulta con nombre (sentencia preparada de pg) hace que la conexión se destruya', async () => {
      const { liberadas } = espiarProximaConexion();
      await enTienda(ctxT1(), async (tx) => {
        await clienteDe(tx).query({ name: 't17_nombrada', text: 'SELECT 1' });
      });
      expect(liberadas).toEqual([true]);
    });

    it('un error de la conexión prestada no tumba el proceso', async () => {
      let cliente: Cliente | undefined;
      espiarProximaConexion((c) => {
        cliente = c;
      });
      await enTienda(ctxT1(), async () => {
        expect(() => cliente?.emit('error', new Error('falla simulada'))).not.toThrow();
      });
    });

    it('la conexión reutilizada no acumula listeners de error', async () => {
      await cerrarDb();
      const cuentas: number[] = [];
      const clientes: Cliente[] = [];
      for (let i = 0; i < 2; i++) {
        espiarProximaConexion((c) => {
          cuentas.push(c.listenerCount('error'));
          clientes.push(c);
        });
        await enTienda(ctxT1(), async (tx) => tx.execute(sql`SELECT 1`));
      }
      expect(clientes[1]).toBe(clientes[0]);
      expect(cuentas[1]).toBe(cuentas[0]);
    });
  });

  describe('conexión', () => {
    it('comprobarConexion devuelve false si el pool no da conexión', async () => {
      vi.spyOn(poolPrivado(), 'connect').mockImplementationOnce((async () => {
        throw new Error('sin base simulada');
      }) as unknown as Pool['connect']);
      await expect(comprobarConexion()).resolves.toBe(false);
    });

    it('comprobarConexion devuelve false y libera la conexión si la consulta falla', async () => {
      const { liberadas } = espiarProximaConexion((c) => {
        const consultar = c.query;
        // Solo la primera consulta falla: la conexión vuelve al pool y no debe quedar rota para las demás.
        c.query = () => {
          c.query = consultar;
          return Promise.reject(new Error('falla simulada'));
        };
      });
      await expect(comprobarConexion()).resolves.toBe(false);
      expect(liberadas).toHaveLength(1);
    });

    it('comprobarConexion devuelve true y libera la conexión con éxito', async () => {
      const { liberadas } = espiarProximaConexion();
      await expect(comprobarConexion()).resolves.toBe(true);
      expect(liberadas).toHaveLength(1);
    });

    it('un error de un cliente inactivo del pool no tumba el proceso', async () => {
      await cerrarDb(); // pool nuevo: la prueba cubre su creación
      expect(() => poolPrivado().emit('error', new Error('falla simulada'), {})).not.toThrow();
    });

    it('cerrarDb termina el pool y el siguiente uso abre uno nuevo', async () => {
      const antes = poolPrivado();
      await cerrarDb();
      expect(antes.ended).toBe(true);
      const despues = poolPrivado();
      expect(despues).not.toBe(antes);
      await expect(comprobarConexion()).resolves.toBe(true);
    });
  });
});
