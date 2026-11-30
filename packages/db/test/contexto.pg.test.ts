// Spec 004 · T5 · Constructores de contexto (plan.md, Contratos y Riesgos: entrada hostil).
// No necesita Postgres, pero va en `test:pg` para que Stryker y la cobertura lo vean (vitest.pg.config.ts).
// Datos inventados (Ley 29733): T1, T2 e inexistente de la spec.
import { describe, expect, it } from 'vitest';
import {
  ContextoAlterado,
  ErrorContexto,
  TransaccionTerminada,
  crearContextoPlataforma,
  crearContextoTienda,
} from '../src/index.js';
import { INEXISTENTE, T1, T2 } from './arnes/index.js';

/** Llama al constructor y devuelve el error; falla si no lanza `ErrorContexto`. */
function rechaza(crear: (x: unknown) => unknown, entrada: unknown): ErrorContexto {
  let error: unknown;
  try {
    crear(entrada);
  } catch (e) {
    error = e;
  }
  expect(error).toBeInstanceOf(ErrorContexto);
  return error as ErrorContexto;
}

describe('clases de error', () => {
  it('ErrorContexto, ContextoAlterado y TransaccionTerminada son Error distintos', () => {
    for (const Clase of [ErrorContexto, ContextoAlterado, TransaccionTerminada]) {
      expect(new Clase('x')).toBeInstanceOf(Error);
    }
    expect(new ErrorContexto('x')).not.toBeInstanceOf(ContextoAlterado);
    expect(new ContextoAlterado('x')).not.toBeInstanceOf(TransaccionTerminada);
    expect(new TransaccionTerminada('x')).not.toBeInstanceOf(ErrorContexto);
  });
});

describe('crearContextoTienda', () => {
  it.each([T1.id, T2.id, INEXISTENTE])('acepta el UUID canónico en minúsculas %s y lo guarda tal cual', (id) => {
    const ctx = crearContextoTienda(id);
    expect(ctx.tiendaId).toBe(id);
    expect(Object.keys(ctx)).toEqual(['tiendaId']);
  });

  it('cada contexto conserva su propia tienda', () => {
    const a = crearContextoTienda(T1.id);
    const b = crearContextoTienda(T2.id);
    expect(a.tiendaId).toBe(T1.id);
    expect(b.tiendaId).toBe(T2.id);
  });

  it.each([
    ['mayúsculas', T1.id.toUpperCase()],
    ['una letra mayúscula', T1.id.replace('f', 'F')],
    ['vacío', ''],
    ['espacio', ' '],
    ['espacio delante', ` ${T1.id}`],
    ['espacio detrás', `${T1.id} `],
    ['salto de línea detrás', `${T1.id}\n`],
    ['llaves', `{${T1.id}}`],
    ['sin guiones', T1.id.replaceAll('-', '')],
    ['guiones corridos', `${T1.id.replaceAll('-', '')}----`],
    ['un carácter de menos', T1.id.slice(0, -1)],
    ['un carácter de más', `${T1.id}1`],
    ['carácter no hexadecimal', T1.id.replace('a', 'g')],
    ['prefijo urn', `urn:uuid:${T1.id}`],
    ['dos ids', `${T1.id},${T2.id}`],
    ['inyección', `${T1.id}'; SET ROLE app_plataforma; --`],
    ['texto', 'florería'],
    ['muy largo', 'a'.repeat(1_000_000)],
    ['dígitos unicode', T1.id.replace('0', '٠')],
  ])('rechaza un texto %s con ErrorContexto', (_caso, entrada) => {
    rechaza(crearContextoTienda, entrada);
  });

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['número', 1],
    ['bigint', 1n],
    ['booleano', true],
    ['símbolo', Symbol('t1')],
    ['arreglo con el id', [T1.id]],
    ['objeto String', Object(T1.id) as unknown],
    ['objeto con toString', { toString: () => T1.id }],
    ['objeto con valueOf', { valueOf: () => T1.id }],
    ['objeto con Symbol.toPrimitive', { [Symbol.toPrimitive]: () => T1.id }],
    ['contexto ya construido', { tiendaId: T1.id }],
    ['función', () => T1.id],
  ])('rechaza un no-texto (%s) con ErrorContexto', (_caso, entrada) => {
    rechaza(crearContextoTienda, entrada);
  });

  it('no invoca toString, valueOf ni getters de la entrada (nunca String(x))', () => {
    let llamado = false;
    const marcar = () => {
      llamado = true;
      return T1.id;
    };
    const hostil = new Proxy(
      {},
      {
        get: () => {
          llamado = true;
          return marcar;
        },
        getPrototypeOf: () => {
          llamado = true;
          return null;
        },
      },
    );
    rechaza(crearContextoTienda, hostil);
    rechaza(crearContextoTienda, { toString: marcar, valueOf: marcar, [Symbol.toPrimitive]: marcar });
    expect(llamado).toBe(false);
  });

  it('el mensaje del error no incluye el valor recibido', () => {
    const casi = T1.id.toUpperCase();
    const error = rechaza(crearContextoTienda, casi);
    expect(error.message).not.toContain(casi);
    expect(error.message.toLowerCase()).not.toContain(T1.id);
    const conNombre = rechaza(crearContextoTienda, T1.nombre);
    expect(conNombre.message).not.toContain(T1.nombre);
  });

  it('rechaza un texto enorme sin tardar (largo acotado antes de la expresión regular)', () => {
    // Sin reloj del sistema (regla zona-horaria): el límite de tiempo de Vitest hace de tope.
    rechaza(crearContextoTienda, `${T1.id}${'-0'.repeat(2_000_000)}`);
  });
});

describe('crearContextoPlataforma', () => {
  it.each(['worker', 'a', 'prueba-eco', 'api-salud', `a${'b'.repeat(31)}`, `a${'-'.repeat(31)}`])(
    'acepta el origen %s y lo guarda tal cual',
    (origen) => {
      const ctx = crearContextoPlataforma(origen);
      expect(ctx.origen).toBe(origen);
      expect(Object.keys(ctx)).toEqual(['origen']);
    },
  );

  it.each([
    ['vacío', ''],
    ['33 caracteres', `a${'b'.repeat(32)}`],
    ['mayúscula al inicio', 'Worker'],
    ['mayúscula en medio', 'woRker'],
    ['dígito al inicio', '1worker'],
    ['dígito en medio', 'worker2'],
    ['guion al inicio', '-worker'],
    ['guion bajo', 'prueba_eco'],
    ['punto', 'prueba.eco'],
    ['espacio', 'prueba eco'],
    ['espacio delante', ' worker'],
    ['salto de línea detrás', 'worker\n'],
    ['salto de línea en medio', 'wor\nker'],
    ['acento', 'migración'],
    ['eñe', 'año'],
    ['id de tienda', T1.id],
    ['muy largo', 'a'.repeat(1_000_000)],
  ])('rechaza un texto %s con ErrorContexto', (_caso, entrada) => {
    rechaza(crearContextoPlataforma, entrada);
  });

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['número', 7],
    ['arreglo', ['worker']],
    ['objeto String', Object('worker') as unknown],
    ['objeto con toString', { toString: () => 'worker' }],
    ['contexto ya construido', { origen: 'worker' }],
  ])('rechaza un no-texto (%s) con ErrorContexto', (_caso, entrada) => {
    rechaza(crearContextoPlataforma, entrada);
  });

  it('el mensaje del error no incluye el valor recibido', () => {
    const error = rechaza(crearContextoPlataforma, 'Florería-Rosa');
    expect(error.message).not.toContain('Florería');
  });

  it('un contexto de plataforma no sirve como contexto de tienda ni al revés', () => {
    rechaza(crearContextoTienda, crearContextoPlataformaSeguro('worker'));
    rechaza(crearContextoPlataforma, crearContextoTiendaSeguro(T1.id));
  });
});

function crearContextoPlataformaSeguro(origen: string): unknown {
  return crearContextoPlataforma(origen);
}

function crearContextoTiendaSeguro(id: string): unknown {
  return crearContextoTienda(id);
}
