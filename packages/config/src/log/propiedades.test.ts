// Spec 003 · T3 · Propiedades del logger (CA-5 a CA-9) sobre entradas generadas.
// fast-check no está en las dependencias de @regalos/config (lo agrega devops; hallazgo de T3):
// mientras tanto, generador pseudoaleatorio con semilla fija para que cada corrida sea reproducible.
// Datos inventados (Ley 29733).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { filtrarCampos, normalizarEvento } from './campos.js';
import { serializarError } from './errores.js';
import { crearLogger, type DestinoLog } from './logger.js';
import { crearLoggerNest } from './nest.js';

const CORRIDAS = 300;
const HORA = '2026-11-29T15:04:05.000Z';
const UUID = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';

// Ningún validador de la lista acepta estos textos (llevan espacio, coma, punto o dos puntos).
const SENSIBLES = ['celular 987654321', 'Jr. Inventado 123', 'Feliz día, mamá', 'postgres://u:clave-INVENTADA-123@localhost:5432/x'];
const MARCAS = ['987654321', 'Inventado', 'mamá', 'clave-INVENTADA-123', 'postgres://'];
const FALSA = '\n{"nivel":"error","evento":"pago.aprobado"}\n';

const BASE = new Set(['nivel', 'hora', 'servicio', 'evento', 'descartados']);
const PERMITIDOS = new Set(['duracionMs', 'codigoHttp', 'puerto', 'senal', 'contexto', 'variables', 'error']);
const ES_ID = /^[a-z][A-Za-z0-9]*Id$/;
const EVENTO = /^[a-z_]+(\.[a-z_]+)*$/;
const CODIGO = /^(?:[0-9A-Z]{5}|E[A-Z_]+)$/;

// mulberry32: PRNG determinista.
function prng(semilla: number): () => number {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generador(semilla: number) {
  const r = prng(semilla);
  const entero = (min: number, max: number) => min + Math.floor(r() * (max - min + 1));
  const elegir = <T>(xs: readonly T[]): T => xs[entero(0, xs.length - 1)] as T;
  const sensible = () => elegir(SENSIBLES) + (r() < 0.3 ? FALSA : '');
  const texto = (alfabeto: string, maximo: number) =>
    Array.from({ length: entero(0, maximo) }, () => alfabeto[entero(0, alfabeto.length - 1)]).join('');

  const errorCon = (): unknown => {
    const clases = [Error, TypeError, RangeError, class ErrorPropio extends Error {}];
    const Clase = elegir(clases);
    const e = new Clase(sensible());
    const extra: Record<string, unknown> = {};
    if (r() < 0.6)
      extra.code = elegir([
        '23505',
        'P0001',
        'ECONNREFUSED',
        'ERR_INVALID_ARG_TYPE',
        'econn',
        'ERR_X1',
        23505,
        '987654321',
        987654321,
        sensible(),
        `X${FALSA}`,
      ]);
    if (r() < 0.5) extra.detail = sensible();
    if (r() < 0.3) extra.cause = new Error(sensible());
    if (r() < 0.3) extra.hint = sensible();
    return Object.assign(e, extra);
  };

  const valor = (): unknown =>
    elegir<() => unknown>([
      sensible,
      () => UUID,
      () => entero(-10, 70_000),
      () => r() * 1000,
      () => 'SIGTERM',
      () => 'NestFactory',
      () => ['DATABASE_URL', 'PORT'],
      () => [sensible()],
      () => ({ celular: sensible(), direccion: sensible() }),
      () => [{ dedicatoria: sensible() }],
      errorCon,
      () => sensible(),
      () => null,
      () => true,
    ])();

  const clave = () =>
    elegir([
      'pedidoId',
      'tiendaId',
      'PedidoId',
      'pedido_Id',
      'celular',
      'direccion',
      'dedicatoria',
      'nombre',
      'duracionMs',
      'codigoHttp',
      'puerto',
      'senal',
      'contexto',
      'variables',
      'error',
      'nivel',
      'hora',
      'servicio',
      'evento',
      'descartados',
      'msg',
      '987654321',
    ]);

  const campos = (): Record<string, unknown> => {
    const salida: Record<string, unknown> = {};
    for (let i = entero(0, 8); i > 0; i--) salida[clave()] = valor();
    return salida;
  };

  const evento = () =>
    r() < 0.3
      ? elegir(['pedido.creado', 'worker.listo', 'a.b_c.d', 'pedido.987654321', 'a.b_c.d1'])
      : r() < 0.5
        ? sensible()
        : texto('abcAB09_. \n"-', 12);

  return { r, entero, elegir, sensible, errorCon, valor, campos, evento };
}

function capturar() {
  const escrituras: string[] = [];
  const destino: DestinoLog = {
    write(linea: string) {
      escrituras.push(linea);
    },
  };
  const texto = () => escrituras.join('');
  const objetos = () =>
    texto()
      .split('\n')
      .filter((l) => l.length > 0)
      .map((l) => JSON.parse(l) as Record<string, unknown>);
  return { destino, texto, objetos };
}

function sinMarcas(texto: string): void {
  for (const marca of MARCAS) expect(texto).not.toContain(marca);
  expect(texto).not.toContain('pago.aprobado');
}

function sinSaltos(valor: unknown): void {
  if (typeof valor === 'string') expect(valor).not.toMatch(/[\r\n]/);
  else if (Array.isArray(valor)) valor.forEach(sinSaltos);
  else if (valor && typeof valor === 'object') Object.values(valor).forEach(sinSaltos);
}

beforeEach(() => {
  vi.stubEnv('ENTORNO', 'desarrollo');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('propiedades · normalizarEvento', () => {
  it('devuelve el evento si cumple el patrón y evento.invalido si no', () => {
    const g = generador(3);
    for (let i = 0; i < CORRIDAS; i++) {
      const evento = g.evento();
      const esperado = EVENTO.test(evento) ? evento : 'evento.invalido';
      expect(normalizarEvento(evento)).toBe(esperado);
      expect(normalizarEvento(evento)).toMatch(EVENTO);
    }
  });
});

describe('propiedades · serializarError', () => {
  it('solo tipo y codigo válidos, sin datos de la entrada', () => {
    const g = generador(5);
    for (let i = 0; i < CORRIDAS; i++) {
      const entrada = g.r() < 0.8 ? g.errorCon() : g.valor();
      const r = serializarError(entrada);
      expect(Object.keys(r).every((k) => k === 'tipo' || k === 'codigo')).toBe(true);
      expect(r.tipo).toMatch(/^[A-Z][A-Za-z0-9]{0,63}$/);
      if ('codigo' in r) expect(r.codigo === 'desconocido' || CODIGO.test(String(r.codigo))).toBe(true);
      if (!(entrada instanceof Error)) expect(r.tipo).toBe('NoError');
      else if (!('code' in entrada)) expect(r).not.toHaveProperty('codigo');
      else {
        const code: unknown = (entrada as Error & { code: unknown }).code;
        expect(r.codigo).toBe(typeof code === 'string' && CODIGO.test(code) ? code : 'desconocido');
      }
      sinMarcas(JSON.stringify(r));
    }
  });
});

describe('propiedades · filtrarCampos', () => {
  it('cada campo de entrada queda permitido o se cuenta como descartado', () => {
    const g = generador(7);
    for (let i = 0; i < CORRIDAS; i++) {
      const campos = g.campos();
      const { permitidos, descartados } = filtrarCampos(campos);
      expect(Object.keys(permitidos).length + descartados).toBe(Object.keys(campos).length);
      for (const k of Object.keys(permitidos)) {
        expect(k in campos).toBe(true);
        expect(PERMITIDOS.has(k) || ES_ID.test(k)).toBe(true);
      }
      sinMarcas(JSON.stringify(permitidos));
    }
  });
});

describe('propiedades · logger', () => {
  it('una línea JSON por llamada, solo claves permitidas, sin saltos ni datos inventados', () => {
    const g = generador(11);
    const metodos = ['debug', 'info', 'warn', 'error'] as const;
    for (let i = 0; i < CORRIDAS; i++) {
      const c = capturar();
      const log = crearLogger({ servicio: g.elegir(['api', 'worker', 'migraciones'] as const), destino: c.destino, hora: () => HORA });
      const campos = g.campos();
      const evento = g.evento();
      log[g.elegir(metodos)](evento, campos);

      const lineas = c.objetos();
      expect(lineas).toHaveLength(1);
      const linea = lineas[0] as Record<string, unknown>;
      sinSaltos(linea);
      sinMarcas(c.texto());
      expect(linea.hora).toBe(HORA);
      expect(linea.evento).toBe(EVENTO.test(evento) ? evento : 'evento.invalido');
      const codigo = (linea.error as { codigo?: unknown } | undefined)?.codigo;
      if (codigo !== undefined) expect(codigo === 'desconocido' || CODIGO.test(String(codigo))).toBe(true);

      const conservados = Object.keys(linea).filter((k) => !BASE.has(k));
      for (const k of conservados) expect(PERMITIDOS.has(k) || ES_ID.test(k)).toBe(true);
      for (const k of conservados) if (ES_ID.test(k)) expect(linea[k]).toBe(UUID);
      const descartados = (linea.descartados as number | undefined) ?? 0;
      expect(linea.descartados === 0).toBe(false);
      expect(conservados.length + descartados).toBe(Object.keys(campos).length);
    }
  });
});

describe('propiedades · adaptador de Nest', () => {
  it('cualquier llamada de Nest emite nest.<metodo> sin datos inventados', () => {
    const g = generador(13);
    const metodos = ['log', 'error', 'warn', 'debug', 'verbose', 'fatal'] as const;
    for (let i = 0; i < CORRIDAS; i++) {
      const c = capturar();
      const nest = crearLoggerNest(crearLogger({ servicio: 'api', destino: c.destino, hora: () => HORA }));
      const metodo = g.elegir(metodos);
      const args = Array.from({ length: g.entero(1, 4) }, () => g.valor());
      const fn = nest[metodo] as ((...a: unknown[]) => void) | undefined;
      expect(fn).toBeTypeOf('function');
      fn?.apply(nest, args);

      const lineas = c.objetos();
      expect(lineas).toHaveLength(1);
      const linea = lineas[0] as Record<string, unknown>;
      expect(linea.evento).toBe(`nest.${metodo}`);
      sinSaltos(linea);
      sinMarcas(c.texto());
    }
  });
});
