// Spec 003 · T3 · Logger con lista cerrada de campos (CA-5, CA-6, CA-7; P1, P2, P3).
// Destino y hora inyectados. Datos inventados (Ley 29733).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { crearLogger, type DestinoLog, type ServicioLog } from './logger.js';

const HORA = '2026-11-29T15:04:05.000Z';
const UUID = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';
const CELULAR = '987654321';
const DIRECCION = 'Jr. Inventado 123';
const DEDICATORIA = 'Feliz día, mamá';

type Linea = Record<string, unknown>;

function preparar(servicio: ServicioLog = 'api') {
  const escrituras: string[] = [];
  const destino: DestinoLog = {
    write(linea: string) {
      escrituras.push(linea);
    },
  };
  const log = crearLogger({ servicio, destino, hora: () => HORA });
  const texto = () => escrituras.join('');
  const lineas = () => texto().split('\n').filter((l) => l.length > 0);
  const objetos = () => lineas().map((l) => JSON.parse(l) as Linea);
  const una = (): Linea => {
    const todas = objetos();
    expect(todas).toHaveLength(1);
    return todas[0] as Linea;
  };
  return { log, texto, lineas, objetos, una };
}

function sinSaltos(valor: unknown): void {
  if (typeof valor === 'string') expect(valor).not.toMatch(/[\r\n]/);
  else if (Array.isArray(valor)) valor.forEach(sinSaltos);
  else if (valor && typeof valor === 'object') Object.values(valor).forEach(sinSaltos);
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('crearLogger · CA-5', () => {
  it('emite exactamente nivel, hora, servicio, evento, pedidoId, duracionMs y descartados', () => {
    const p = preparar('api');
    p.log.info('pedido.creado', {
      pedidoId: UUID,
      celular: CELULAR,
      direccion: DIRECCION,
      dedicatoria: DEDICATORIA,
      duracionMs: 12,
    });
    const linea = p.una();
    expect(Object.keys(linea).sort()).toEqual(
      ['descartados', 'duracionMs', 'evento', 'hora', 'nivel', 'pedidoId', 'servicio'].sort(),
    );
    expect(linea).toEqual({
      nivel: 'info',
      hora: HORA,
      servicio: 'api',
      evento: 'pedido.creado',
      pedidoId: UUID,
      duracionMs: 12,
      descartados: 3,
    });
    for (const dato of [CELULAR, DIRECCION, DEDICATORIA, 'Inventado', 'mamá']) expect(p.texto()).not.toContain(dato);
  });

  it('es una sola línea JSON terminada en salto de línea', () => {
    const p = preparar();
    p.log.info('pedido.creado', { pedidoId: UUID });
    expect(p.texto().endsWith('\n')).toBe(true);
    expect(p.texto().slice(0, -1)).not.toContain('\n');
    expect(p.lineas()).toHaveLength(1);
  });

  it('cada llamada emite su propia línea', () => {
    const p = preparar();
    p.log.info('a');
    p.log.warn('b');
    p.log.error('c');
    expect(p.objetos().map((l) => l.evento)).toEqual(['a', 'b', 'c']);
  });
});

describe('crearLogger · claves base', () => {
  it('sin campos emite solo nivel, hora, servicio y evento (sin descartados)', () => {
    const p = preparar('worker');
    p.log.info('worker.listo');
    expect(p.una()).toEqual({ nivel: 'info', hora: HORA, servicio: 'worker', evento: 'worker.listo' });
  });

  it('descartados no aparece si es 0', () => {
    const p = preparar();
    p.log.info('pedido.creado', { pedidoId: UUID, duracionMs: 0 });
    expect(p.una()).not.toHaveProperty('descartados');
  });

  it.each<ServicioLog>(['api', 'worker', 'migraciones'])('servicio %s', (servicio) => {
    const p = preparar(servicio);
    p.log.info('x');
    expect(p.una().servicio).toBe(servicio);
  });

  it('no emite claves propias de pino (pid, hostname, level, time, msg)', () => {
    const p = preparar();
    p.log.info('x', { duracionMs: 1 });
    const linea = p.una();
    for (const clave of ['pid', 'hostname', 'level', 'time', 'msg', 'message', 'v']) expect(linea).not.toHaveProperty(clave);
  });

  it('usa la hora inyectada', () => {
    const p = preparar();
    p.log.info('x');
    expect(p.una().hora).toBe(HORA);
  });

  it('los campos no pisan nivel, hora, servicio ni evento, y se cuentan', () => {
    const p = preparar('api');
    p.log.info('pedido.creado', { nivel: 'error', hora: 'ayer', servicio: 'worker', evento: 'falso' });
    expect(p.una()).toEqual({ nivel: 'info', hora: HORA, servicio: 'api', evento: 'pedido.creado', descartados: 4 });
  });
});

describe('crearLogger · niveles', () => {
  it.each([
    ['info', 'info'],
    ['warn', 'warn'],
    ['error', 'error'],
  ] as const)('%s emite nivel "%s"', (metodo, nivel) => {
    const p = preparar();
    p.log[metodo]('x');
    expect(p.una().nivel).toBe(nivel);
  });

  it('en desarrollo (ENTORNO ausente) emite debug', () => {
    vi.stubEnv('ENTORNO', undefined);
    const p = preparar();
    p.log.debug('x');
    expect(p.una().nivel).toBe('debug');
  });

  it('en desarrollo explícito emite debug', () => {
    vi.stubEnv('ENTORNO', 'desarrollo');
    const p = preparar();
    p.log.debug('x');
    expect(p.una().nivel).toBe('debug');
  });

  it.each(['prueba', 'produccion'])('en %s no emite debug pero sí info', (entorno) => {
    vi.stubEnv('ENTORNO', entorno);
    const p = preparar();
    p.log.debug('x');
    expect(p.lineas()).toHaveLength(0);
    p.log.info('y');
    expect(p.una().evento).toBe('y');
  });
});

describe('crearLogger · CA-6', () => {
  it('un evento fuera del patrón sale como evento.invalido sin su contenido', () => {
    const p = preparar();
    p.log.info(`pedido.creado ${CELULAR}`);
    expect(p.una().evento).toBe('evento.invalido');
    expect(p.texto()).not.toContain(CELULAR);
  });

  it('un evento con dígitos sale como evento.invalido: pedido.987654321 (P8)', () => {
    const p = preparar();
    p.log.info(`pedido.${CELULAR}`);
    expect(p.una()).toEqual({ nivel: 'info', hora: HORA, servicio: 'api', evento: 'evento.invalido' });
    expect(p.texto()).not.toContain(CELULAR);
  });

  it('un *Id que no es UUID se descarta y se cuenta', () => {
    const p = preparar();
    p.log.info('pedido.creado', { pedidoId: CELULAR, tiendaId: UUID });
    const linea = p.una();
    expect(linea).not.toHaveProperty('pedidoId');
    expect(linea.tiendaId).toBe(UUID);
    expect(linea.descartados).toBe(1);
    expect(p.texto()).not.toContain(CELULAR);
  });

  it('objetos y arreglos se descartan y se cuentan', () => {
    const p = preparar();
    p.log.info('pedido.creado', {
      cliente: { celular: CELULAR },
      lineas: [{ dedicatoria: DEDICATORIA }],
      duracionMs: 5,
    });
    const linea = p.una();
    expect(linea).toEqual({ nivel: 'info', hora: HORA, servicio: 'api', evento: 'pedido.creado', duracionMs: 5, descartados: 2 });
    expect(p.texto()).not.toContain(CELULAR);
    expect(p.texto()).not.toContain('mamá');
  });

  it('variables (arreglo) y error (objeto) sí pasan', () => {
    const p = preparar();
    p.log.error('config.invalida', { variables: ['DATABASE_URL', 'PORT'], error: new Error(CELULAR) });
    const linea = p.una();
    expect(linea.variables).toEqual(['DATABASE_URL', 'PORT']);
    expect(linea.error).toEqual({ tipo: 'Error' });
    expect(linea).not.toHaveProperty('descartados');
  });

  it('ningún valor contiene saltos de línea, aunque se intente inyectar una línea falsa', () => {
    const falsa = '\n{"nivel":"error","hora":"x","servicio":"api","evento":"pago.aprobado"}\n';
    const p = preparar();
    p.log.info(`pedido.creado${falsa}`, {
      contexto: `Nest${falsa}`,
      senal: `SIGTERM${falsa}`,
      pedidoId: `${UUID}${falsa}`,
      variables: [`PORT${falsa}`],
      notas: falsa,
      error: Object.assign(new Error(falsa), { code: `X${falsa}` }),
    });
    expect(p.lineas()).toHaveLength(1);
    const linea = p.una();
    sinSaltos(linea);
    expect(linea.evento).toBe('evento.invalido');
    expect(p.texto()).not.toContain('pago.aprobado');
    expect(linea.error).toEqual({ tipo: 'Error', codigo: 'desconocido' });
    expect(linea.descartados).toBe(5);
  });

  it('comillas en el evento no rompen el JSON', () => {
    const p = preparar();
    p.log.info('a","nivel":"error');
    expect(p.una()).toEqual({ nivel: 'info', hora: HORA, servicio: 'api', evento: 'evento.invalido' });
  });
});

describe('crearLogger · CA-7', () => {
  it('log.error("x", { error }) emite tipo y codigo, sin mensaje ni pila', () => {
    const p = preparar();
    const error = Object.assign(new Error(`duplicado celular ${CELULAR}`), {
      code: '23505',
      detail: `Key (celular)=(${CELULAR}) already exists.`,
    });
    p.log.error('x', { error });
    const linea = p.una();
    expect(linea).toEqual({ nivel: 'error', hora: HORA, servicio: 'api', evento: 'x', error: { tipo: 'Error', codigo: '23505' } });
    expect(p.texto()).not.toContain(CELULAR);
    expect(p.texto()).not.toContain('duplicado');
    expect(p.texto()).not.toContain('stack');
    expect(p.texto()).not.toContain('logger.test');
  });

  it('un code con el celular sale como codigo "desconocido" y el celular no aparece (P8)', () => {
    const p = preparar();
    p.log.error('pedido.fallo', { error: Object.assign(new Error('x'), { code: CELULAR }) });
    expect(p.una()).toEqual({
      nivel: 'error',
      hora: HORA,
      servicio: 'api',
      evento: 'pedido.fallo',
      error: { tipo: 'Error', codigo: 'desconocido' },
    });
    expect(p.texto()).not.toContain(CELULAR);
  });

  it('un code de Node (ECONNRESET) pasa tal cual', () => {
    const p = preparar();
    p.log.error('db.conexion_perdida', { error: Object.assign(new Error('x'), { code: 'ECONNRESET' }) });
    expect(p.una().error).toEqual({ tipo: 'Error', codigo: 'ECONNRESET' });
  });
});

describe('crearLogger · campos permitidos llegan intactos', () => {
  it('codigoHttp, puerto, senal y contexto', () => {
    const p = preparar();
    p.log.info('http.respuesta', { codigoHttp: 500, puerto: 3000, senal: 'SIGTERM', contexto: 'RouterExplorer' });
    expect(p.una()).toEqual({
      nivel: 'info',
      hora: HORA,
      servicio: 'api',
      evento: 'http.respuesta',
      codigoHttp: 500,
      puerto: 3000,
      senal: 'SIGTERM',
      contexto: 'RouterExplorer',
    });
  });
});
