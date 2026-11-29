// Spec 003 · T11 · Ronda adversarial 1 sobre el logger (CA-5 a CA-9).
// Cada prueba intenta sacar un dato inventado a la salida o inyectar una línea.
// Datos inventados (Ley 29733).
import { describe, expect, it } from 'vitest';
import { crearLogger, type DestinoLog } from './logger.js';
import { crearLoggerNest } from './nest.js';
import { instalarManejadoresProceso, type ProcesoEventos } from './proceso.js';

const HORA = '2026-11-29T15:04:05.000Z';
const UUID = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';
const CELULAR = '987654321';
const DIRECCION = 'Jr. Inventado 123';
const DEDICATORIA = 'Feliz día, mamá';
const PROHIBIDOS = [CELULAR, DIRECCION, DEDICATORIA, 'Inventado', 'mamá'];

function preparar() {
  const escrituras: string[] = [];
  const destino: DestinoLog = {
    write(linea: string) {
      escrituras.push(linea);
    },
  };
  const log = crearLogger({ servicio: 'api', destino, hora: () => HORA });
  const texto = () => escrituras.join('');
  const lineas = () => texto().split('\n').filter((l) => l.length > 0);
  const objetos = () => lineas().map((l) => JSON.parse(l) as Record<string, unknown>);
  return { log, texto, lineas, objetos };
}

function sinDatos(texto: string): void {
  for (const dato of PROHIBIDOS) expect(texto).not.toContain(dato);
}

/** Ninguna línea emitida trae separadores de línea, ni crudos ni escapados que un lector pueda partir. */
function sinSeparadores(texto: string): void {
  for (const linea of texto.split('\n').filter((l) => l.length > 0)) expect(linea).not.toMatch(/[\r\u2028\u2029]/);
  expect(texto.endsWith('\n')).toBe(true);
}

describe('adversario · claves y valores de campos', () => {
  // Hallazgo A-1 (media): CLAVE_ID de campos.ts acepta dígitos en la clave; solo se valida el valor.
  it('un *Id cuyo nombre de clave lleva el celular no sale aunque su valor sea UUID', () => {
    const p = preparar();
    p.log.info('pedido.creado', { [`cel${CELULAR}Id`]: UUID, [`${DIRECCION}Id`]: UUID });
    sinDatos(p.texto());
  });

  it('un *Id con UUID seguido de salto de línea y celular se descarta', () => {
    const p = preparar();
    p.log.info('pedido.creado', {
      pedidoId: `${UUID}\n${CELULAR}`,
      tiendaId: `${UUID} ${CELULAR}`,
      clienteId: `${UUID.toUpperCase()}\u2028${CELULAR}`,
    });
    sinDatos(p.texto());
    sinSeparadores(p.texto());
  });

  it('contexto con celular, dirección o salto de línea no sale tal cual', () => {
    const p = preparar();
    p.log.info('nest.log', { contexto: `Pedidos\n{"evento":"falso","celular":"${CELULAR}"}` });
    p.log.info('nest.log', { contexto: DIRECCION });
    p.log.info('nest.log', { contexto: CELULAR });
    sinDatos(p.texto());
    sinSeparadores(p.texto());
    expect(p.lineas()).toHaveLength(3);
  });

  it('variables solo acepta nombres de variables de entorno', () => {
    const p = preparar();
    p.log.error('config.invalida', { variables: [CELULAR, DIRECCION, 'A\nB', { celular: CELULAR }] });
    sinDatos(p.texto());
    sinSeparadores(p.texto());
  });

  it('los campos que pone el logger (nivel, hora, servicio, evento, descartados) no se pisan desde campos', () => {
    const p = preparar();
    p.log.info('pedido.creado', {
      nivel: CELULAR,
      hora: DIRECCION,
      servicio: DEDICATORIA,
      evento: `x\n${CELULAR}`,
      descartados: CELULAR,
    });
    const [linea] = p.objetos();
    expect(linea).toMatchObject({ nivel: 'info', hora: HORA, servicio: 'api', evento: 'pedido.creado' });
    expect(typeof linea?.descartados).toBe('number');
    sinDatos(p.texto());
  });

  it('puerto, codigoHttp y senal no transportan un celular', () => {
    const p = preparar();
    p.log.info('api.escuchando', { puerto: 987654321, codigoHttp: 987654321, senal: CELULAR });
    p.log.info('api.escuchando', { puerto: `${CELULAR}`, codigoHttp: '987654321', senal: `SIG\n${CELULAR}` });
    sinDatos(p.texto());
  });

  // Hallazgo A-2 (media): filtrarCampos lee con Object.entries sin try; un getter que lanza hace lanzar a log.*.
  it('getters que lanzan, símbolos, toJSON y __proto__ no rompen la línea ni la llamada', () => {
    const p = preparar();
    const campos: Record<string, unknown> = JSON.parse(
      `{"__proto__":{"celular":"${CELULAR}"},"pedidoId":"${UUID}"}`,
    ) as Record<string, unknown>;
    Object.defineProperty(campos, 'tiendaId', {
      enumerable: true,
      get() {
        throw new Error(CELULAR);
      },
    });
    (campos as Record<symbol, unknown>)[Symbol(CELULAR)] = DIRECCION;
    campos.duracionMs = { toJSON: () => CELULAR };
    expect(() => p.log.info('pedido.creado', campos)).not.toThrow();
    sinDatos(p.texto());
    expect(p.lineas()).toHaveLength(1);
  });

  it('propiedades heredadas del prototipo de campos no salen', () => {
    const p = preparar();
    const campos = Object.create({ pedidoId: UUID, celular: CELULAR, contexto: DIRECCION }) as Record<string, unknown>;
    p.log.info('pedido.creado', campos);
    sinDatos(p.texto());
  });

  it('evento con dígitos de ancho completo, U+2028 o \\r sale como evento.invalido', () => {
    const p = preparar();
    p.log.info('pedido.９８７６５４３２１');
    p.log.info('pedido.creado\u2028x');
    p.log.info('pedido.creado\r');
    p.log.info('pedido.ⅰⅱ');
    expect(p.objetos().map((o) => o.evento)).toEqual([
      'evento.invalido',
      'evento.invalido',
      'evento.invalido',
      'evento.invalido',
    ]);
  });
});

describe('adversario · errores', () => {
  it('cause, AggregateError, name y stack falsos no salen', () => {
    const p = preparar();
    const conCausa = new Error('x', { cause: new Error(CELULAR) });
    const agregado = new AggregateError([new Error(CELULAR)], DIRECCION);
    const conNombre = new Error('x');
    conNombre.name = `Error ${CELULAR}`;
    conNombre.stack = DEDICATORIA;
    p.log.error('x', { error: conCausa });
    p.log.error('x', { error: agregado });
    p.log.error('x', { error: conNombre });
    sinDatos(p.texto());
  });

  // Hallazgo A-4 (baja): TIPO de errores.ts admite dígitos; el nombre del constructor saca el celular.
  it('un objeto plano o una clase cuyo nombre lleva el celular no filtra el tipo', () => {
    const p = preparar();
    p.log.error('x', { error: { name: CELULAR, message: DIRECCION, code: 'ECONNRESET' } });
    const Clase = { [`E${CELULAR}`]: class extends Error {} }[`E${CELULAR}`] as new () => Error;
    p.log.error('x', { error: new Clase() });
    sinDatos(p.texto());
  });

  // Hallazgo A-2 (media): serializarError lee instanceof, constructor y code sin try.
  it('un error con getters que lanzan, Proxy hostil o cause circular no rompe la llamada', () => {
    const p = preparar();
    const hostil = new Proxy(new Error(CELULAR), {
      get() {
        throw new Error(CELULAR);
      },
      getPrototypeOf() {
        throw new Error(CELULAR);
      },
    });
    const circular = new Error('a') as Error & { cause?: unknown };
    circular.cause = circular;
    const conGetter = new Error('b');
    Object.defineProperty(conGetter, 'code', {
      get() {
        throw new Error(CELULAR);
      },
    });
    expect(() => p.log.error('x', { error: hostil })).not.toThrow();
    expect(() => p.log.error('x', { error: circular })).not.toThrow();
    expect(() => p.log.error('x', { error: conGetter })).not.toThrow();
    sinDatos(p.texto());
    expect(p.lineas()).toHaveLength(3);
  });

  it('code con salto de línea o ancho completo sale como desconocido', () => {
    const p = preparar();
    for (const code of ['ECONNRESET\n987654321', '23505\n', '２３５０５', 'E987654321', 'ECONN\u2028']) {
      const e = Object.assign(new Error('x'), { code });
      p.log.error('x', { error: e });
    }
    const codigos = p.objetos().map((o) => (o.error as { codigo?: string }).codigo);
    expect(codigos).toEqual(['desconocido', 'desconocido', 'desconocido', 'desconocido', 'desconocido']);
  });
});

describe('adversario · Nest y proceso', () => {
  it('el adaptador de Nest no deja pasar el celular por mensaje, contexto ni pila', () => {
    const p = preparar();
    const nest = crearLoggerNest(p.log);
    nest.log(`Pedido de ${CELULAR}`, 'PedidosService');
    nest.log('hola', `Ctx\n${CELULAR}`);
    nest.error(new Error(CELULAR), `Error: ${CELULAR}\n    at x`, DIRECCION);
    nest.warn({ celular: CELULAR }, 'Ctx');
    nest.fatal?.(CELULAR, { contexto: DIRECCION });
    sinDatos(p.texto());
    sinSeparadores(p.texto());
  });

  it('unhandledRejection con string, objeto o null emite una línea sin datos y sale con 1', () => {
    for (const razon of [CELULAR, { name: CELULAR, code: CELULAR }, null, Symbol(CELULAR)]) {
      const p = preparar();
      const escuchadores: Record<string, (r: unknown) => void> = {};
      const codigos: number[] = [];
      const proceso: ProcesoEventos = {
        on(evento, escuchador) {
          escuchadores[evento] = escuchador;
          return proceso;
        },
        exit(codigo: number): never {
          codigos.push(codigo);
          return undefined as never;
        },
      };
      instalarManejadoresProceso(p.log, proceso);
      escuchadores.unhandledRejection?.(razon);
      expect(codigos).toEqual([1]);
      const [linea] = p.objetos();
      expect(linea?.evento).toBe('proceso.error_no_controlado');
      expect(typeof (linea?.error as { tipo?: unknown }).tipo).toBe('string');
      sinDatos(p.texto());
    }
  });
});

// Ronda 2 · caja blanca (campos.ts, errores.ts, nest.ts, proceso.ts).
describe('adversario · caja blanca', () => {
  // Hallazgo A-4 (baja): TIPO, CONTEXTO y VARIABLE admiten dígitos; P8 solo cerró evento y codigo.
  it('contexto, variables y tipo no transportan nueve dígitos seguidos (como evento y codigo, P8)', () => {
    const p = preparar();
    p.log.info('nest.log', { contexto: `Cliente${CELULAR}` });
    p.log.error('config.invalida', { variables: [`CEL_${CELULAR}`] });
    const conNombre = new Error('x');
    Object.defineProperty(conNombre, 'constructor', {
      value: Object.defineProperty(function () {}, 'name', { value: `Cliente${CELULAR}` }),
    });
    p.log.error('x', { error: conNombre });
    sinDatos(p.texto());
  });

  // Hallazgo A-3 (media): serializarError no mira cause; Drizzle 0.45 envuelve el error de pg y se pierde el SQLSTATE.
  it('un error de consulta envuelto (DrizzleQueryError) conserva el SQLSTATE de su causa', () => {
    const p = preparar();
    class DrizzleQueryError extends Error {}
    const pg = Object.assign(new Error(`duplicate key: (celular)=(${CELULAR})`), { code: '23505' });
    p.log.error('pedido.fallo', { error: new DrizzleQueryError(`Failed query, params: ${CELULAR}`, { cause: pg }) });
    expect(p.objetos()[0]?.error).toEqual({ tipo: 'DrizzleQueryError', codigo: '23505' });
    sinDatos(p.texto());
  });

  // Hallazgo A-2 (media): si log.error lanza, manejar no llega a exit(1) y Node imprime la excepción cruda (sale con 7).
  it('el manejador de proceso sale con 1 aunque la razón sea hostil', () => {
    const p = preparar();
    const escuchadores: Record<string, (r: unknown) => void> = {};
    const codigos: number[] = [];
    const proceso: ProcesoEventos = {
      on(evento, escuchador) {
        escuchadores[evento] = escuchador;
        return proceso;
      },
      exit(codigo: number): never {
        codigos.push(codigo);
        return undefined as never;
      },
    };
    instalarManejadoresProceso(p.log, proceso);
    const hostil = new Proxy(new Error(CELULAR), {
      getPrototypeOf() {
        throw new Error(CELULAR);
      },
    });
    expect(() => escuchadores.uncaughtException?.(hostil)).not.toThrow();
    expect(codigos).toEqual([1]);
  });
});
