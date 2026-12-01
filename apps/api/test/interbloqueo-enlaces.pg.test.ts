// Spec 005 · T22a · H-51 por HTTP: `POST /acceso/restablecer` frente a `POST /acceso/usuarios/{id}/eliminar` del mismo
// usuario. Hoy `restablecer` toma el enlace y después al usuario, y `eliminar` al revés: Postgres corta uno con 40P01 y la
// API responde 500. El cruce se fuerza (no se espera): un disparador de prueba (`AFTER DELETE ON enlaces_acceso`, solo en
// la base de pruebas) duerme 400 ms después de que `restablecer` borra el enlace; se espera a verlo dormido, y recién
// entonces se pide la baja. Se repite 40 veces. Datos inventados (Ley 29733).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ANA,
  BETO,
  CLAVE_NUEVA,
  Cliente,
  codigoDe,
  consultar,
  contarSesiones,
  estadoDe,
  hayBase,
  limpiarAcceso,
  montarApp,
  prepararBase,
  sembrarAcceso,
  type AppDePrueba,
  type Respuesta,
} from './apoyo.js';

const conBase = await hayBase();

const REPETICIONES = 40;
/** Corta la prueba después de tantas repeticiones malas: en rojo cada una espera el `deadlock_timeout` de Postgres (1 s). */
const MAX_MALAS = 5;
const PAUSA_S = 0.4;

const esperar = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const tokenDelEnlace = (enlace: string): string => enlace.split('#')[1] ?? '';

async function instalarPausa(): Promise<void> {
  await consultar(
    `CREATE OR REPLACE FUNCTION public.t22a_pausa() RETURNS trigger LANGUAGE plpgsql AS $f$
     BEGIN PERFORM pg_sleep(${PAUSA_S}); RETURN NULL; END $f$`,
  );
  await consultar('DROP TRIGGER IF EXISTS t22a_pausa ON public.enlaces_acceso');
  await consultar(
    'CREATE TRIGGER t22a_pausa AFTER DELETE ON public.enlaces_acceso FOR EACH ROW EXECUTE FUNCTION public.t22a_pausa()',
  );
}

async function quitarPausa(): Promise<void> {
  await consultar('DROP TRIGGER IF EXISTS t22a_pausa ON public.enlaces_acceso').catch(() => undefined);
  await consultar('DROP FUNCTION IF EXISTS public.t22a_pausa()').catch(() => undefined);
}

/** Espera (hasta 20 s) a que alguna sesión esté dormida dentro del disparador: ya borró el enlace y aún no toca al usuario. */
async function esperarPausa(): Promise<void> {
  for (let i = 0; i < 800; i++) {
    const [fila] = await consultar<{ n: string }>(
      "SELECT count(*)::text AS n FROM pg_stat_activity WHERE wait_event = 'PgSleep' AND datname = current_database()",
    );
    if (Number(fila?.n) > 0) return;
    await esperar(25);
  }
  throw new Error('ninguna petición llegó a dormir dentro del disparador de la prueba');
}

/** Espera (hasta 20 s) a que alguna consulta esté bloqueada esperando un candado: el cruce ya se formó. */
async function esperarBloqueo(): Promise<void> {
  for (let i = 0; i < 400; i++) {
    const [fila] = await consultar<{ n: string }>(
      "SELECT count(*)::text AS n FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND datname = current_database()",
    );
    if (Number(fila?.n) > 0) return;
    await esperar(50);
  }
  throw new Error('ninguna petición llegó a esperar un candado');
}

describe.skipIf(!conBase)('005 · H-51 por HTTP: restablecer frente a eliminar', () => {
  let p: AppDePrueba;
  let api: Cliente;

  beforeAll(async () => {
    await prepararBase();
    p = await montarApp();
    api = new Cliente(p.base);
    await instalarPausa();
  });
  afterAll(async () => {
    await quitarPausa();
    await p?.cerrar();
    await limpiarAcceso();
  });
  beforeEach(async () => {
    p.reloj.reiniciar();
    p.lineasDeLog.length = 0;
    await sembrarAcceso();
  });

  it(
    `restablecer el enlace de Beto mientras Ana lo elimina: nunca 500 ni 40P01, y Beto queda eliminado sin sesiones ni enlaces (${REPETICIONES} veces)`,
    async () => {
      const malas: string[] = [];
      for (let i = 1; i <= REPETICIONES && malas.length < MAX_MALAS; i++) {
        await sembrarAcceso();
        const ana = await api.ingresarYObtenerToken(ANA);
        await api.ingresarYObtenerToken(BETO);
        const token = tokenDelEnlace((await api.accionSobre(ana, BETO.id, 'enlace')).json.enlace);

        const restablecimiento = api.post('/restablecer', { cuerpo: { token, nueva: CLAVE_NUEVA } });
        await esperarPausa();
        const baja = api.accionSobre(ana, BETO.id, 'eliminar');
        await esperarBloqueo();
        const [r, b]: [Respuesta, Respuesta] = await Promise.all([restablecimiento, baja]);

        const problemas: string[] = [];
        // El cuerpo del 500 no dice la causa: la dice el log del servidor (`"codigo":"40P01"`).
        const interbloqueos = p.lineasDeLog.filter((l) => l.includes('"codigo":"40P01"')).length;
        if (b.status !== 200) problemas.push(`eliminar: ${b.resumen}${interbloqueos > 0 ? ' [log del servidor: codigo 40P01 (interbloqueo)]' : ''}`);
        const restablecioBien = r.status === 200;
        const enlaceInvalido = r.status === 400 && codigoDe(r) === 'ENLACE_INVALIDO';
        if (!restablecioBien && !enlaceInvalido) problemas.push(`restablecer: ${r.resumen}`);
        const estado = await estadoDe(BETO.id);
        if (estado !== 'eliminado') problemas.push(`estado de Beto: ${String(estado)}`);
        const sesiones = await contarSesiones(BETO.id);
        if (sesiones !== 0) problemas.push(`${sesiones} sesión(es) de Beto`);
        const [enlaces] = await consultar<{ n: string }>(
          'SELECT count(*)::text AS n FROM public.enlaces_acceso WHERE usuario_id = $1',
          [BETO.id],
        );
        if (Number(enlaces?.n) !== 0) problemas.push(`${String(enlaces?.n)} enlace(s) de Beto`);
        if (problemas.length > 0) malas.push(`repetición ${i}: ${problemas.join(' | ')}`);
      }
      expect(malas).toEqual([]);
    },
    300_000,
  );
});
