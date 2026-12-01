// Spec 005 · T22a · H-51: `restablecer` y `generarEnlace` frente a `eliminar` del mismo usuario. Hoy toman primero el
// enlace y después la fila del usuario; `eliminar` (`cambiarEstado`) toma al usuario y después borra sus enlaces. Con los
// dos cruzados Postgres corta uno con 40P01 y el cliente ve un 500. El orden único pedido: la fila del usuario primero.
//
// El cruce no se espera al azar: un disparador de prueba (`AFTER DELETE ON enlaces_acceso`, solo en esta base de pruebas)
// duerme 400 ms justo después de que la primera operación borra el enlace; se espera a verla dormida y recién entonces se
// lanza `eliminar`. Así la ventana no depende de lo que dure argon2. Para el caso en que `eliminar` gana se usa
// `duranteCambio`: una transacción abierta ya hizo la baja (sin confirmar) y la operación queda bloqueada hasta que se
// confirma. Cada caso se repite 40 veces. Datos inventados (Ley 29733).
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hayBase } from '../../../db/test/arnes/index.js';
import { eliminarUsuario, generarEnlace, restablecer } from '../../src/acceso/index.js';
import {
  NUEVA,
  U,
  abrirSesion,
  actorConSesion,
  causaContiene,
  cerrarAcceso,
  crearEntorno,
  duranteCambio,
  enlacesDe,
  esperarBloqueo,
  filaDeUsuario,
  prepararAcceso,
  reiniciar,
  sesionesDe,
  sql,
  tokenDeEnlace,
  type Entorno,
} from './ayuda.js';

vi.setConfig({ testTimeout: 300_000, hookTimeout: 60_000 });
const conBase = await hayBase();

const REPETICIONES = 40;
/** Corta la prueba después de tantas repeticiones malas: en rojo cada una espera el `deadlock_timeout` de Postgres (1 s). */
const MAX_MALAS = 5;
const PAUSA_S = 0.4;

const pausa = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

// ── Disparador que abre la ventana ─────────────────────────────────────

async function instalarPausa(): Promise<void> {
  await sql(
    `CREATE OR REPLACE FUNCTION public.t22a_pausa() RETURNS trigger LANGUAGE plpgsql AS $f$
     BEGIN PERFORM pg_sleep(${PAUSA_S}); RETURN NULL; END $f$`,
  );
  await sql('DROP TRIGGER IF EXISTS t22a_pausa ON public.enlaces_acceso');
  await sql(
    'CREATE TRIGGER t22a_pausa AFTER DELETE ON public.enlaces_acceso FOR EACH ROW EXECUTE FUNCTION public.t22a_pausa()',
  );
}

async function quitarPausa(): Promise<void> {
  await sql('DROP TRIGGER IF EXISTS t22a_pausa ON public.enlaces_acceso').catch(() => undefined);
  await sql('DROP FUNCTION IF EXISTS public.t22a_pausa()').catch(() => undefined);
}

/** Espera (hasta 20 s) a que alguna sesión esté dormida dentro del disparador: ya borró el enlace y aún no toca al usuario. */
async function esperarPausa(): Promise<void> {
  for (let i = 0; i < 800; i++) {
    const [fila] = await sql<{ n: string }>(
      "SELECT count(*)::text AS n FROM pg_stat_activity WHERE wait_event = 'PgSleep' AND datname = current_database()",
    );
    if (Number(fila?.n) > 0) return;
    await pausa(25);
  }
  throw new Error('ninguna operación llegó a dormir dentro del disparador de la prueba');
}

// ── Resultados ─────────────────────────────────────────────────────────

type Resultado = { readonly ok: true } | { readonly ok: false; readonly nombre?: string; readonly texto: string };

function liquidar(operacion: Promise<unknown>): Promise<Resultado> {
  return operacion.then(
    (): Resultado => ({ ok: true }),
    (e: unknown): Resultado => {
      const { code, status, message } = (e ?? {}) as { code?: unknown; status?: unknown; message?: unknown };
      if (typeof code === 'string' && typeof status === 'number') return { ok: false, nombre: code, texto: `${code} (${status})` };
      const interbloqueo = causaContiene(e, 'deadlock detected');
      return { ok: false, texto: `${interbloqueo ? '40P01 deadlock detected · ' : 'error sin nombre · '}${String(message).split('\n')[0]}` };
    },
  );
}

const describir = (r: Resultado): string => (r.ok ? 'ok' : r.texto);

/** Lo que debe quedar cuando `eliminar` termina: Beto eliminado, sin sesiones ni enlaces. */
async function estadoFinalDeBeto(): Promise<string[]> {
  const malos: string[] = [];
  const fila = await filaDeUsuario(U.beto.id);
  if (fila?.estado !== 'eliminado') malos.push(`estado de Beto: ${String(fila?.estado)}`);
  const sesiones = await sesionesDe(U.beto.id);
  if (sesiones !== 0) malos.push(`${sesiones} sesión(es) de Beto`);
  const enlaces = await enlacesDe(U.beto.id);
  if (enlaces !== 0) malos.push(`${enlaces} enlace(s) de Beto`);
  return malos;
}

describe.skipIf(!conBase)('H-51 · enlaces frente a `eliminar` del mismo usuario', () => {
  beforeAll(prepararAcceso);
  afterAll(async () => {
    await quitarPausa();
    await cerrarAcceso();
  });

  let e: Entorno;
  beforeEach(async () => {
    e = crearEntorno();
    await reiniciar(e.reloj);
  });

  /** Ana (dueña de T1) deja a Beto con una sesión y un enlace vigente; devuelve el token del enlace. */
  async function prepararBeto() {
    const ana = await actorConSesion(e.reloj, U.ana);
    const dante = await actorConSesion(e.reloj, U.dante);
    await abrirSesion(e.reloj, U.beto);
    const { enlace } = await generarEnlace(e.deps, ana, U.beto.id);
    return { ana, dante, token: tokenDeEnlace(enlace) };
  }

  describe('el cruce forzado (disparador que duerme tras borrar el enlace)', () => {
    beforeAll(instalarPausa);
    afterAll(quitarPausa);

    it(`(a) restablecer del enlace de Beto mientras Ana lo elimina: ni 40P01 ni error sin nombre, ${REPETICIONES} veces`, async () => {
      const malas: string[] = [];
      for (let i = 1; i <= REPETICIONES && malas.length < MAX_MALAS; i++) {
        await reiniciar(e.reloj);
        const { ana, token } = await prepararBeto();

        const restablecimiento = liquidar(restablecer(e.deps, { token, nueva: NUEVA }));
        await esperarPausa();
        const baja = liquidar(eliminarUsuario(e.deps, ana, U.beto.id));
        await esperarBloqueo();
        const [r, b] = await Promise.all([restablecimiento, baja]);

        const problemas: string[] = [];
        if (!b.ok) problemas.push(`eliminar: ${describir(b)}`);
        if (!r.ok && r.nombre !== 'ENLACE_INVALIDO') problemas.push(`restablecer: ${describir(r)}`);
        problemas.push(...(await estadoFinalDeBeto()));
        if (problemas.length > 0) malas.push(`repetición ${i}: ${problemas.join(' | ')}`);
      }
      expect(malas).toEqual([]);
    });

    it(`(b) generarEnlace de Dante sobre Beto, que ya tiene un enlace, mientras Ana lo elimina: ni 40P01 ni error sin nombre, ${REPETICIONES} veces`, async () => {
      const malas: string[] = [];
      for (let i = 1; i <= REPETICIONES && malas.length < MAX_MALAS; i++) {
        await reiniciar(e.reloj);
        const { ana, dante } = await prepararBeto();

        const generacion = liquidar(generarEnlace(e.deps, dante, U.beto.id));
        await esperarPausa();
        const baja = liquidar(eliminarUsuario(e.deps, ana, U.beto.id));
        await esperarBloqueo();
        const [g, b] = await Promise.all([generacion, baja]);

        const problemas: string[] = [];
        if (!b.ok) problemas.push(`eliminar: ${describir(b)}`);
        if (!g.ok && g.nombre !== 'NO_ENCONTRADO') problemas.push(`generarEnlace: ${describir(g)}`);
        problemas.push(...(await estadoFinalDeBeto()));
        if (problemas.length > 0) malas.push(`repetición ${i}: ${problemas.join(' | ')}`);
      }
      expect(malas).toEqual([]);
    });
  });

  describe('si eliminar gana (transacción abierta con la baja hecha y sin confirmar)', () => {
    it(`restablecer da ENLACE_INVALIDO y no queda enlace de Beto, ${REPETICIONES} veces`, async () => {
      const malas: string[] = [];
      for (let i = 1; i <= REPETICIONES && malas.length < MAX_MALAS; i++) {
        await reiniciar(e.reloj);
        const { token } = await prepararBeto();

        // Lo mismo que `eliminar` (usuario, sesiones y enlaces), pero la transacción espera mientras `restablecer` corre.
        const { salida, error } = await duranteCambio(
          `WITH u AS (UPDATE public.usuarios SET estado = 'eliminado' WHERE id = $1),
                s AS (DELETE FROM public.sesiones WHERE usuario_id = $1)
           DELETE FROM public.enlaces_acceso WHERE usuario_id = $1`,
          [U.beto.id],
          () => restablecer(e.deps, { token, nueva: NUEVA }),
        );

        const problemas: string[] = [];
        if (error === undefined) problemas.push(`restablecer terminó bien (${JSON.stringify(salida)})`);
        else {
          const r = await liquidar(Promise.reject(error));
          if (r.ok || r.nombre !== 'ENLACE_INVALIDO') problemas.push(`restablecer: ${describir(r)}`);
        }
        problemas.push(...(await estadoFinalDeBeto()));
        if (problemas.length > 0) malas.push(`repetición ${i}: ${problemas.join(' | ')}`);
      }
      expect(malas).toEqual([]);
    });
  });
});
