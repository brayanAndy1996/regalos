// EO-2 · Dato personal en un error: `message`, `detail` de Postgres, excepción que Nest o Node imprimen por su cuenta.
import { describe, expect, it } from 'vitest';
import {
  crearLoggerNest,
  instalarManejadoresProceso,
  serializarError,
  type ProcesoEventos,
} from '../../../../packages/config/src/index.js';
import {
  CELULAR,
  DEDICATORIA,
  DIRECCION,
  URL_INDEX,
  aLineas,
  correrNode,
  loggerCapturado,
  sinDatos,
} from './ayuda.js';

/** Imita el `DatabaseError` del driver de Postgres sin depender de él. */
class DatabaseError extends Error {
  code = '23505';
  detail = `Key (celular)=(${CELULAR}) already exists.`;
  hint = DIRECCION;
  where = DEDICATORIA;
  table = 'clientes';
  constraint = 'clientes_celular_key';
}

class SalidaFalsa extends Error {}

describe('EO-2 · dato personal en un error', () => {
  it('un error de Postgres sale solo con tipo y codigo: sin message, detail, hint, cause ni pila', () => {
    const c = loggerCapturado();
    const e = new DatabaseError(`duplicate key value violates unique constraint: ${CELULAR}`, {
      cause: new Error(DEDICATORIA),
    });
    c.log.error('pedido.fallo', { error: e });
    const [l] = c.lineas();
    expect(l.error).toEqual({ tipo: 'DatabaseError', codigo: '23505' });
    expect(c.texto()).not.toMatch(/\bat \S+:\d+/);
    sinDatos(c.texto());
  });

  it('tipo sale del constructor, nunca de e.name ni de un nombre de clase inválido', () => {
    const e1 = new Error('x');
    e1.name = CELULAR;
    expect(serializarError(e1)).toEqual({ tipo: 'Error' });

    const Rara = class extends Error {};
    Object.defineProperty(Rara, 'name', { value: `Pedido de ${CELULAR}` });
    expect(serializarError(new Rara('x'))).toEqual({ tipo: 'Error' });

    const SinNombre = class extends Error {};
    Object.defineProperty(SinNombre, 'name', { value: '' });
    expect(serializarError(new SinNombre('x'))).toEqual({ tipo: 'Error' });
  });

  it('lo que se lanza sin ser Error sale como NoError sin su contenido', () => {
    const valores: unknown[] = [
      CELULAR,
      { message: CELULAR, detail: DIRECCION },
      [DEDICATORIA],
      Number(CELULAR),
      null,
      undefined,
      Object.create(null) as object,
    ];
    for (const v of valores) {
      const s = serializarError(v);
      expect(s.tipo).toBe('NoError');
      sinDatos(JSON.stringify(s));
    }
  });

  it('un code con datos o que no es SQLSTATE ni de Node sale como codigo "desconocido" (P8)', () => {
    const codes: unknown[] = [
      CELULAR,
      Number(CELULAR),
      `E${CELULAR}`,
      `ERR_${CELULAR}`,
      CELULAR.slice(0, 5).padEnd(6, '9'),
      `23505 ${CELULAR}`,
      DIRECCION,
      23505,
      { valor: CELULAR },
      'X'.repeat(33),
      `${CELULAR}_`.padEnd(33, '9'),
    ];
    for (const code of codes) {
      const e = Object.assign(new Error(CELULAR), { code });
      const s = serializarError(e);
      expect(s).toEqual({ tipo: 'Error', codigo: 'desconocido' });
      sinDatos(JSON.stringify(s));
    }
  });

  it('el celular como code no sale en la línea: codigo "desconocido" (P8)', () => {
    const c = loggerCapturado();
    c.log.error('pedido.fallo', { error: Object.assign(new Error(CELULAR), { code: CELULAR }) });
    const [l] = c.lineas();
    expect(l.error).toEqual({ tipo: 'Error', codigo: 'desconocido' });
    sinDatos(c.texto());
  });

  it('SQLSTATE y códigos de Node pasan; sin code, codigo se omite', () => {
    for (const code of ['23505', '40P01', 'ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN']) {
      expect(serializarError(Object.assign(new Error(CELULAR), { code }))).toEqual({ tipo: 'Error', codigo: code });
    }
    const s = serializarError(new TypeError(CELULAR));
    expect(s).toEqual({ tipo: 'TypeError' });
    expect(s).not.toHaveProperty('codigo');
  });

  it('AggregateError y errores encadenados no sacan los errores internos', () => {
    const c = loggerCapturado();
    c.log.error('pedido.fallo', {
      error: new AggregateError([new Error(CELULAR), new Error(DIRECCION)], DEDICATORIA),
    });
    const [l] = c.lineas();
    expect(l.error).toEqual({ tipo: 'AggregateError' });
    sinDatos(c.texto());
  });

  it('un error con getters que lanzan no rompe el log ni deja escapar el dato', () => {
    const c = loggerCapturado();
    const e = new Error('x');
    Object.defineProperty(e, 'code', {
      get() {
        throw new Error(CELULAR);
      },
    });
    expect(() => c.log.error('pedido.fallo', { error: e })).not.toThrow();
    sinDatos(c.texto());
  });

  it('adaptador de Nest: mensaje y pila del ExceptionsHandler se descartan; queda el contexto', () => {
    const c = loggerCapturado();
    const nest = crearLoggerNest(c.log);
    nest.error(`Pedido ${CELULAR} falló`, `Error: ${DIRECCION}\n    at Servicio (/app/x.js:1:1)`, 'ExceptionsHandler');
    nest.error(Object.assign(new Error(CELULAR), { code: '23505' }));
    nest.warn({ celular: CELULAR, direccion: DIRECCION }, 'PedidosService');
    nest.log(DEDICATORIA, 'RouterExplorer');
    const ls = c.lineas();
    expect(ls[0]).toMatchObject({ evento: 'nest.error', contexto: 'ExceptionsHandler' });
    expect(ls[1]).toMatchObject({ evento: 'nest.error', error: { tipo: 'Error', codigo: '23505' } });
    expect(ls[2]).toMatchObject({ evento: 'nest.warn', contexto: 'PedidosService' });
    expect(ls[3]).toMatchObject({ evento: 'nest.log', contexto: 'RouterExplorer' });
    sinDatos(c.texto());
  });

  it('adaptador de Nest: un mensaje solo, aunque parezca un contexto válido, nunca se usa como contexto', () => {
    const c = loggerCapturado();
    const nest = crearLoggerNest(c.log);
    nest.log(`Cliente${CELULAR}`);
    nest.warn(`Celular_${CELULAR}`);
    nest.error(`Pedido${CELULAR}`);
    nest.fatal?.(new Error(CELULAR));
    nest.verbose?.(DEDICATORIA, `Cliente${CELULAR}x`, 'Ctx');
    nest.debug?.(DIRECCION);
    sinDatos(c.texto());
    for (const l of c.lineas()) expect(String(l.evento)).toMatch(/^nest\.(log|warn|error|fatal|verbose|debug)$/);
  });

  it('manejadores de proceso (proceso falso): error y rechazo con datos salen solo con tipo', () => {
    const c = loggerCapturado();
    const escuchadores = new Map<string, (razon: unknown) => void>();
    const salidas: number[] = [];
    const proceso: ProcesoEventos = {
      on(evento, escuchador) {
        escuchadores.set(evento, escuchador);
        return proceso;
      },
      exit(codigo: number): never {
        salidas.push(codigo);
        throw new SalidaFalsa();
      },
    };
    instalarManejadoresProceso(c.log, proceso);
    const disparar = (evento: string, razon: unknown) => {
      try {
        escuchadores.get(evento)?.(razon);
      } catch (e) {
        if (!(e instanceof SalidaFalsa)) throw e;
      }
    };
    disparar('uncaughtException', Object.assign(new Error(CELULAR), { code: '23505', detail: DIRECCION }));
    disparar('unhandledRejection', DEDICATORIA);
    const ls = c.lineas();
    expect(ls).toHaveLength(2);
    expect(ls[0]).toMatchObject({ evento: 'proceso.error_no_controlado', error: { tipo: 'Error', codigo: '23505' } });
    expect(ls[1]).toMatchObject({ evento: 'proceso.error_no_controlado', error: { tipo: 'NoError' } });
    expect(salidas).toEqual([1, 1]);
    sinDatos(c.texto());
  });

  const guion = (disparo: string) => `
    import { crearLogger, instalarManejadoresProceso } from ${JSON.stringify(URL_INDEX)};
    const log = crearLogger({ servicio: 'worker' });
    instalarManejadoresProceso(log);
    ${disparo}
  `;

  it('proceso real: Node no imprime por su cuenta una excepción no controlada con datos', () => {
    const r = correrNode(
      guion(`setTimeout(() => { throw Object.assign(new Error('Pedido de ${CELULAR}'), { detail: '${DIRECCION}' }); }, 5);`),
    );
    expect(r.codigo).toBe(1);
    sinDatos(r.salida);
    const ls = aLineas(r.stdout);
    expect(ls.at(-1)).toMatchObject({ evento: 'proceso.error_no_controlado', error: { tipo: 'Error' } });
    expect(r.stderr).toBe('');
  });

  it('proceso real: Node no imprime por su cuenta un rechazo no controlado con datos', () => {
    const r = correrNode(guion(`Promise.reject(new TypeError('${DEDICATORIA} ${CELULAR}'));`));
    expect(r.codigo).toBe(1);
    sinDatos(r.salida);
    const ls = aLineas(r.stdout);
    expect(ls.at(-1)).toMatchObject({ evento: 'proceso.error_no_controlado', error: { tipo: 'TypeError' } });
    expect(r.stderr).toBe('');
  });
});
