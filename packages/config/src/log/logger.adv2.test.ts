// Spec 003 · T11 · Ronda adversarial 2 (última): ataca las correcciones de A-1 a A-4
// (claves y nombres sin dígitos, logger que nunca lanza, serializarError que sigue cause).
// Datos inventados (Ley 29733).
import { describe, expect, it } from 'vitest';
import { crearLogger, type DestinoLog } from './logger.js';
import { crearLoggerNest } from './nest.js';
import { instalarManejadoresProceso, type ProcesoEventos } from './proceso.js';

const HORA = '2026-11-29T15:04:05.000Z';
const UUID = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';
const CELULAR = '987654321';
const NOMBRE = 'RosaInventada';
const ANCHO = '９８７６５４３２１';
const ARABE = '٩٨٧٦٥٤٣٢١';
const SUPER = '⁹⁸⁷⁶⁵⁴³²¹';
const PROHIBIDOS = [CELULAR, ANCHO, ARABE, SUPER, NOMBRE, 'Inventado'];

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

function sinSeparadores(texto: string): void {
  for (const linea of texto.split('\n').filter((l) => l.length > 0)) expect(linea).not.toMatch(/[\r\u2028\u2029]/);
}

function errorConNombre(nombre: string, mensaje: string): Error {
  const Clase = class extends Error {};
  Object.defineProperty(Clase, 'name', { value: nombre });
  return new Clase(mensaje);
}

describe('adversario 2 · dígitos que no son ASCII', () => {
  it('ancho completo, árabe-índicos y superíndices no pasan en claves, tipo, contexto, variables ni evento', () => {
    const p = preparar();
    for (const d of [ANCHO, ARABE, SUPER]) {
      p.log.info(`pedido.${d}`, {
        [`cel${d}Id`]: UUID,
        contexto: `Cliente${d}`,
        variables: [`DB_${d}`],
        error: errorConNombre(`Cliente${d}`, CELULAR),
      });
    }
    expect(p.objetos().map((o) => o.evento)).toEqual(['evento.invalido', 'evento.invalido', 'evento.invalido']);
    sinDatos(p.texto());
    sinSeparadores(p.texto());
  });

  it('U+2028 y U+2029 en claves, contexto, variables y tipo no parten la línea', () => {
    const p = preparar();
    p.log.info('pedido.creado', {
      'pedido\u2028Id': UUID,
      contexto: 'Nest\u2028Rosa',
      variables: ['DB\u2029URL'],
      error: errorConNombre('Tipo\u2028Rosa', 'x'),
    });
    expect(p.lineas()).toHaveLength(1);
    sinSeparadores(p.texto());
  });
});

describe('adversario 2 · valores permitidos que aún aceptan dígitos', () => {
  // Hallazgo B-1 (baja): SENAL = /^SIG[A-Z0-9]+$/ acepta dígitos; `SIG987654321` sale tal cual.
  // Causa raíz: la corrección de A-1/A-4 quitó dígitos de claves, tipo, contexto y variables pero no de `senal`
  // (bastaría la lista cerrada de señales de Node: SIGTERM, SIGINT, SIGUSR1, SIGUSR2, SIGHUP...).
  it('senal con un celular tras SIG se descarta', () => {
    const p = preparar();
    p.log.info('worker.cerrando', { senal: `SIG${CELULAR}` });
    sinDatos(p.texto());
  });
});

describe('adversario 2 · variables con un arreglo hostil', () => {
  // Hallazgo B-2 (media): `variables` copia con Array.prototype.slice, que respeta Symbol.species; una subclase de
  // Array (o un `constructor` falso) controla la copia: su `every` dice que sí y su `toJSON` decide qué se emite.
  // Causa raíz: la copia defensiva de A-2 no es una copia plana (usar Array.from con un bucle o [...v] sobre un
  // arreglo nuevo, y validar cada elemento leído una sola vez).
  it('una subclase de Array con every o toJSON propios no emite el celular', () => {
    class SiempreSi extends Array<unknown> {}
    Object.defineProperty(SiempreSi.prototype, 'every', { value: () => true });
    class ConToJSON extends Array<unknown> {
      toJSON(): unknown {
        return [CELULAR];
      }
    }
    const p = preparar();
    p.log.error('config.invalida', { variables: SiempreSi.from([CELULAR]) });
    p.log.error('config.invalida', { variables: ConToJSON.from(['DATABASE_URL']) });
    sinDatos(p.texto());
  });

  // Hallazgo B-3 (baja): un arreglo disperso con length 2**32-1 bloquea el proceso ~1 min (slice y every recorren
  // los huecos uno por uno); aquí se mide con 1e7 (cientos de ms). Causa raíz: `variables` no acota la
  // longitud antes de copiar (p. ej. descartar si length > 64, como CONTEXTO acota a 64 caracteres).
  it('un arreglo disperso enorme en variables no bloquea el logger', () => {
    const p = preparar();
    const disperso: string[] = [];
    disperso.length = 1e7;
    const inicio = performance.now();
    p.log.error('config.invalida', { variables: disperso });
    expect(performance.now() - inicio).toBeLessThan(100);
  });

  it('objetos enormes, profundos o con muchas claves se procesan en tiempo acotado', () => {
    const p = preparar();
    const muchas: Record<string, unknown> = {};
    for (let i = 0; i < 100_000; i++) muchas[`campo${'x'.repeat(i % 50)}${i}`] = CELULAR;
    let profundo: Record<string, unknown> = { celular: CELULAR };
    for (let i = 0; i < 100_000; i++) profundo = { hijo: profundo };
    let cadena: Error = new Error(CELULAR);
    for (let i = 0; i < 100_000; i++) cadena = new Error(CELULAR, { cause: cadena });
    const inicio = performance.now();
    p.log.info('pedido.creado', muchas);
    p.log.info('pedido.creado', { contexto: profundo, pedidoId: profundo, error: cadena });
    p.log.info(`pedido.${'a'.repeat(1_000_000)}!`, { [`${'a'.repeat(1_000_000)}I`]: UUID });
    expect(performance.now() - inicio).toBeLessThan(1500);
    expect(p.objetos()[0]?.descartados).toBe(100_000);
    sinDatos(p.texto());
  });
});

describe('adversario 2 · cause, getters y AggregateError', () => {
  it('code válido en el segundo nivel con el celular en el message del primero emite solo tipo y codigo', () => {
    const p = preparar();
    const pg = Object.assign(new Error(`duplicado ${CELULAR}`), { code: '23505', detail: `(celular)=(${CELULAR})` });
    const envuelto = Object.assign(new TypeError(`Failed query: ${CELULAR}`, { cause: pg }), { code: CELULAR });
    p.log.error('pedido.fallo', { error: envuelto });
    expect(p.objetos()[0]?.error).toEqual({ tipo: 'TypeError', codigo: '23505' });
    sinDatos(p.texto());
  });

  it('cause circular, con getter que lanza o que cambia en cada lectura no lanza ni filtra', () => {
    const p = preparar();
    const a = new Error(CELULAR);
    const b = new Error(CELULAR, { cause: a });
    Object.assign(a, { cause: b });
    const conGetter = new Error(CELULAR);
    Object.defineProperty(conGetter, 'cause', {
      get() {
        throw new Error(CELULAR);
      },
    });
    let lecturas = 0;
    const cambiante = new Error(CELULAR);
    Object.defineProperty(cambiante, 'code', {
      get() {
        lecturas++;
        return lecturas === 1 ? 'ECONNRESET' : CELULAR;
      },
    });
    const sinFin = new Error(CELULAR);
    Object.defineProperty(sinFin, 'cause', { get: () => new Error(CELULAR, { cause: sinFin }) });
    expect(() => {
      for (const error of [a, conGetter, cambiante, sinFin]) p.log.error('pedido.fallo', { error });
    }).not.toThrow();
    expect(p.lineas()).toHaveLength(4);
    for (const o of p.objetos()) expect(Object.keys(o.error as object).every((k) => k === 'tipo' || k === 'codigo')).toBe(true);
    sinDatos(p.texto());
  });

  it('AggregateError con errors hostiles y el fallback { tipo: "Error" } no agregan nada a la línea', () => {
    const p = preparar();
    const agregado = new AggregateError([new Error(CELULAR), { code: CELULAR }], CELULAR);
    const hostil = new Proxy(new Error(CELULAR), {
      getPrototypeOf() {
        throw new Error(CELULAR);
      },
    });
    p.log.error('pedido.fallo', { error: agregado });
    p.log.error('pedido.fallo', { error: hostil });
    const [uno, dos] = p.objetos();
    expect(uno?.error).toEqual({ tipo: 'AggregateError' });
    expect(dos).toEqual({ nivel: 'error', hora: HORA, servicio: 'api', evento: 'pedido.fallo', error: { tipo: 'Error' } });
    sinDatos(p.texto());
  });
});

describe('adversario 2 · adaptador de Nest', () => {
  // Hallazgo B-4 (media): si el último parámetro (el contexto de Nest) no es válido, findLast toma uno anterior,
  // que es parte del mensaje o la pila: `new Logger('PedidosV2Controller').log('creado', nombre)` emite
  // `contexto: <nombre>`. Causa raíz: nest.ts busca el último texto válido en vez de validar solo el último parámetro.
  it('con un contexto inválido no usa como contexto un parámetro anterior (dato o pila)', () => {
    const p = preparar();
    const nest = crearLoggerNest(p.log);
    nest.log('pedido creado para', NOMBRE, 'PedidosV2Controller');
    nest.error(`falló ${CELULAR}`, NOMBRE, 'Pagos-Controller');
    for (const o of p.objetos()) expect(o).not.toHaveProperty('contexto');
    sinDatos(p.texto());
  });
});

describe('adversario 2 · manejadores de proceso', () => {
  it('si exit lanza, la línea ya salió y lo que se propaga no lleva la razón', () => {
    const p = preparar();
    const escuchadores = new Map<string, (razon: unknown) => void>();
    const proceso: ProcesoEventos = {
      on(evento, escuchador) {
        escuchadores.set(evento, escuchador);
        return proceso;
      },
      exit(): never {
        throw new Error('exit falló');
      },
    };
    instalarManejadoresProceso(p.log, proceso);
    let propagado: unknown;
    try {
      escuchadores.get('uncaughtException')?.(new Error(CELULAR));
    } catch (e) {
      propagado = e;
    }
    expect(p.objetos()[0]).toMatchObject({ evento: 'proceso.error_no_controlado', error: { tipo: 'Error' } });
    expect(String(propagado)).not.toContain(CELULAR);
    sinDatos(p.texto());
  });
});
