// Spec 003 · T3 · Adaptador del logger de Nest (CA-8): nest.<metodo>, contexto, error; el mensaje se descarta siempre.
// Datos inventados (Ley 29733).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearLogger, type DestinoLog } from './logger.js';
import { crearLoggerNest, type LoggerNest } from './nest.js';

const HORA = '2026-11-29T15:04:05.000Z';
const CELULAR = '987654321';
const DIRECCION = 'Jr. Inventado 123';
const DEDICATORIA = 'Feliz día, mamá';

type Linea = Record<string, unknown>;
type Metodo = 'log' | 'error' | 'warn' | 'debug' | 'verbose' | 'fatal';

function preparar() {
  const escrituras: string[] = [];
  const destino: DestinoLog = {
    write(linea: string) {
      escrituras.push(linea);
    },
  };
  const nest = crearLoggerNest(crearLogger({ servicio: 'api', destino, hora: () => HORA }));
  const texto = () => escrituras.join('');
  const objetos = () =>
    texto()
      .split('\n')
      .filter((l) => l.length > 0)
      .map((l) => JSON.parse(l) as Linea);
  const una = (): Linea => {
    const todas = objetos();
    expect(todas).toHaveLength(1);
    return todas[0] as Linea;
  };
  return { nest, texto, objetos, una };
}

function llamar(nest: LoggerNest, metodo: Metodo, ...args: unknown[]): void {
  const fn = nest[metodo];
  expect(typeof fn).toBe('function');
  (fn as (...a: unknown[]) => void).apply(nest, args);
}

const METODOS: Metodo[] = ['log', 'error', 'warn', 'debug', 'verbose', 'fatal'];

// debug y verbose solo salen en desarrollo (nivel mínimo debug).
beforeEach(() => {
  vi.stubEnv('ENTORNO', 'desarrollo');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('crearLoggerNest · forma', () => {
  it('expone log, error, warn, debug, verbose y fatal', () => {
    const { nest } = preparar();
    for (const m of METODOS) expect(typeof nest[m]).toBe('function');
  });
});

describe('crearLoggerNest · evento y contexto', () => {
  it.each(METODOS)('%s emite nest.%s con el contexto y sin el mensaje', (metodo) => {
    const p = preparar();
    llamar(p.nest, metodo, `Pedido de ${CELULAR} a ${DIRECCION}`, 'RouterExplorer');
    const linea = p.una();
    expect(linea.evento).toBe(`nest.${metodo}`);
    expect(linea.contexto).toBe('RouterExplorer');
    expect(linea.servicio).toBe('api');
    expect(p.texto()).not.toContain(CELULAR);
    expect(p.texto()).not.toContain('Inventado');
  });

  it('error y warn salen con su nivel', () => {
    const p = preparar();
    llamar(p.nest, 'error', 'algo', 'ExceptionsHandler');
    llamar(p.nest, 'warn', 'algo', 'NestApplication');
    expect(p.objetos().map((l) => l.nivel)).toEqual(['error', 'warn']);
  });

  it('el contexto es el último parámetro de texto (firma de Nest: mensaje, pila, contexto)', () => {
    const p = preparar();
    const pila = `Error: ${CELULAR}\n    at Controlador.crear (/app/src/pedidos.ts:10:5)`;
    llamar(p.nest, 'error', `falló ${CELULAR}`, pila, 'ExceptionsHandler');
    const linea = p.una();
    expect(linea.contexto).toBe('ExceptionsHandler');
    expect(p.texto()).not.toContain(CELULAR);
    expect(p.texto()).not.toContain('pedidos.ts');
    expect(p.texto()).not.toContain('Controlador');
  });

  it('sin contexto no emite contexto (el mensaje nunca se usa como contexto)', () => {
    const p = preparar();
    llamar(p.nest, 'log', 'MariaInventada');
    const linea = p.una();
    expect(linea.evento).toBe('nest.log');
    expect(linea).not.toHaveProperty('contexto');
    expect(p.texto()).not.toContain('MariaInventada');
  });

  it('un contexto inválido no aparece', () => {
    const p = preparar();
    llamar(p.nest, 'log', 'hola', `Contexto ${CELULAR}`);
    const linea = p.una();
    expect(linea).not.toHaveProperty('contexto');
    expect(p.texto()).not.toContain(CELULAR);
  });

  it('un contexto con salto de línea no inyecta líneas', () => {
    const p = preparar();
    llamar(p.nest, 'log', 'hola', 'Nest\n{"nivel":"error","evento":"pago.aprobado"}');
    expect(p.objetos()).toHaveLength(1);
    expect(p.texto()).not.toContain('pago.aprobado');
  });
});

describe('crearLoggerNest · errores (CA-8)', () => {
  it('un Error como mensaje sale como error { tipo, codigo } sin message ni pila', () => {
    const p = preparar();
    const e = Object.assign(new Error(`celular ${CELULAR}`), { code: '23505' });
    llamar(p.nest, 'error', e, 'ExceptionsHandler');
    const linea = p.una();
    expect(linea.evento).toBe('nest.error');
    expect(linea.error).toEqual({ tipo: 'Error', codigo: '23505' });
    expect(linea.contexto).toBe('ExceptionsHandler');
    expect(p.texto()).not.toContain(CELULAR);
    expect(p.texto()).not.toContain('nest.test');
  });

  it('un Error entre los parámetros opcionales también sale como error', () => {
    const p = preparar();
    llamar(p.nest, 'error', `falló ${DIRECCION}`, new TypeError(CELULAR), 'ExceptionsHandler');
    const linea = p.una();
    expect(linea.error).toEqual({ tipo: 'TypeError' });
    expect(linea.contexto).toBe('ExceptionsHandler');
    expect(p.texto()).not.toContain(CELULAR);
    expect(p.texto()).not.toContain('Inventado');
  });

  it('sin Error no hay campo error', () => {
    const p = preparar();
    llamar(p.nest, 'error', 'algo', 'ExceptionsHandler');
    expect(p.una()).not.toHaveProperty('error');
  });
});

describe('crearLoggerNest · mensajes que no son texto', () => {
  it('objetos y arreglos como mensaje u opcionales no dejan su contenido', () => {
    const p = preparar();
    llamar(p.nest, 'log', { celular: CELULAR, dedicatoria: DEDICATORIA }, [DIRECCION], 'NestFactory');
    const linea = p.una();
    expect(linea.evento).toBe('nest.log');
    expect(linea.contexto).toBe('NestFactory');
    for (const dato of [CELULAR, 'mamá', 'Inventado', 'celular', 'dedicatoria']) expect(p.texto()).not.toContain(dato);
  });

  it('sin parámetros opcionales emite el evento sin contexto ni error', () => {
    const p = preparar();
    llamar(p.nest, 'warn', undefined);
    const linea = p.una();
    expect(linea).toMatchObject({ nivel: 'warn', hora: HORA, servicio: 'api', evento: 'nest.warn' });
    expect(linea).not.toHaveProperty('contexto');
    expect(linea).not.toHaveProperty('error');
  });
});
