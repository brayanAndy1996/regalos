// Spec 003 · T3 · Manejadores de proceso (CA-9): unhandledRejection y uncaughtException
// → proceso.error_no_controlado con error.tipo y salida con 1. Proceso falso; datos inventados.
import { describe, expect, it } from 'vitest';
import { crearLogger, type DestinoLog } from './logger.js';
import { instalarManejadoresProceso, type ProcesoEventos } from './proceso.js';

const HORA = '2026-11-29T15:04:05.000Z';
const CELULAR = '987654321';
const DIRECCION = 'Jr. Inventado 123';

type EventoProceso = 'unhandledRejection' | 'uncaughtException';
type Linea = Record<string, unknown>;

function preparar() {
  const pasos: string[] = [];
  const escrituras: string[] = [];
  const escuchadores = new Map<EventoProceso, Array<(razon: unknown) => void>>();
  const codigos: number[] = [];
  const destino: DestinoLog = {
    write(linea: string) {
      escrituras.push(linea);
      pasos.push('log');
    },
  };
  const proceso: ProcesoEventos = {
    on(evento, escuchador) {
      escuchadores.set(evento, [...(escuchadores.get(evento) ?? []), escuchador]);
      return proceso;
    },
    exit: ((codigo: number) => {
      codigos.push(codigo);
      pasos.push('exit');
    }) as (codigo: number) => never,
  };
  const log = crearLogger({ servicio: 'worker', destino, hora: () => HORA });
  const disparar = (evento: EventoProceso, razon: unknown) => {
    for (const fn of escuchadores.get(evento) ?? []) fn(razon);
  };
  const texto = () => escrituras.join('');
  const objetos = () =>
    texto()
      .split('\n')
      .filter((l) => l.length > 0)
      .map((l) => JSON.parse(l) as Linea);
  return { log, proceso, escuchadores, codigos, pasos, disparar, texto, objetos };
}

describe('instalarManejadoresProceso · registro', () => {
  it('escucha unhandledRejection y uncaughtException', () => {
    const p = preparar();
    instalarManejadoresProceso(p.log, p.proceso);
    expect(p.escuchadores.get('unhandledRejection')).toHaveLength(1);
    expect(p.escuchadores.get('uncaughtException')).toHaveLength(1);
  });

  it('instalar no escribe ni sale', () => {
    const p = preparar();
    instalarManejadoresProceso(p.log, p.proceso);
    expect(p.texto()).toBe('');
    expect(p.codigos).toEqual([]);
  });
});

describe.each<EventoProceso>(['unhandledRejection', 'uncaughtException'])('instalarManejadoresProceso · %s', (evento) => {
  it('emite proceso.error_no_controlado con error.tipo y sale con 1', () => {
    const p = preparar();
    instalarManejadoresProceso(p.log, p.proceso);
    p.disparar(evento, new TypeError(`celular ${CELULAR}`));
    const lineas = p.objetos();
    expect(lineas).toHaveLength(1);
    expect(lineas[0]).toEqual({
      nivel: 'error',
      hora: HORA,
      servicio: 'worker',
      evento: 'proceso.error_no_controlado',
      error: { tipo: 'TypeError' },
    });
    expect(p.codigos).toEqual([1]);
    expect(p.texto()).not.toContain(CELULAR);
  });

  it('registra antes de salir', () => {
    const p = preparar();
    instalarManejadoresProceso(p.log, p.proceso);
    p.disparar(evento, new Error('x'));
    expect(p.pasos).toEqual(['log', 'exit']);
  });

  it('conserva el codigo y nunca el message, detail ni la pila', () => {
    const p = preparar();
    instalarManejadoresProceso(p.log, p.proceso);
    const e = Object.assign(new Error(`duplicado ${CELULAR}`), { code: '23505', detail: `Key (direccion)=(${DIRECCION})` });
    p.disparar(evento, e);
    const linea = p.objetos()[0] as Linea;
    expect(linea.error).toEqual({ tipo: 'Error', codigo: '23505' });
    for (const dato of [CELULAR, 'Inventado', 'duplicado', 'proceso.test']) expect(p.texto()).not.toContain(dato);
    expect(p.codigos).toEqual([1]);
  });

  it.each([
    ['texto', `rechazo con ${CELULAR}`],
    ['undefined', undefined],
    ['objeto', { celular: CELULAR }],
  ])('una razón que no es Error (%s) sale como NoError sin su contenido', (_caso, razon) => {
    const p = preparar();
    instalarManejadoresProceso(p.log, p.proceso);
    p.disparar(evento, razon);
    const linea = p.objetos()[0] as Linea;
    expect(linea.evento).toBe('proceso.error_no_controlado');
    expect(linea.error).toEqual({ tipo: 'NoError' });
    expect(p.texto()).not.toContain(CELULAR);
    expect(p.codigos).toEqual([1]);
  });
});
