// Spec 003 · T3 · Lista cerrada de campos permitidos (plan: Contratos, Logger; CA-5, CA-6).
// Datos inventados (Ley 29733): celular 987654321, Jr. Inventado 123, «Feliz día, mamá».
import { describe, expect, it } from 'vitest';
import { filtrarCampos, normalizarEvento } from './campos.js';

const UUID = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';
const CELULAR = '987654321';
const DIRECCION = 'Jr. Inventado 123';
const DEDICATORIA = 'Feliz día, mamá';

function aceptado(campo: string, valor: unknown): void {
  const r = filtrarCampos({ [campo]: valor });
  expect(r.permitidos).toEqual({ [campo]: valor });
  expect(r.descartados).toBe(0);
}

function rechazado(campo: string, valor: unknown): void {
  const r = filtrarCampos({ [campo]: valor });
  expect(r.permitidos).toEqual({});
  expect(Object.keys(r.permitidos)).toEqual([]);
  expect(r.descartados).toBe(1);
}

describe('filtrarCampos · entradas vacías', () => {
  it('sin campos no hay permitidos ni descartados', () => {
    expect(filtrarCampos(undefined)).toEqual({ permitidos: {}, descartados: 0 });
    expect(filtrarCampos({})).toEqual({ permitidos: {}, descartados: 0 });
  });
});

describe('filtrarCampos · campos fuera de la lista (P1)', () => {
  it('descarta y cuenta celular, dirección y dedicatoria (CA-5)', () => {
    const r = filtrarCampos({ pedidoId: UUID, celular: CELULAR, direccion: DIRECCION, dedicatoria: DEDICATORIA, duracionMs: 12 });
    expect(r.permitidos).toEqual({ pedidoId: UUID, duracionMs: 12 });
    expect(r.descartados).toBe(3);
    expect(JSON.stringify(r.permitidos)).not.toContain(CELULAR);
  });

  it.each(['nivel', 'hora', 'servicio', 'evento'])('descarta la clave reservada %s', (clave) => {
    rechazado(clave, 'info');
  });

  it.each(['mensaje', 'msg', 'nombre', 'descartados', 'pid', 'hostname', 'level', 'time'])('descarta %s', (clave) => {
    rechazado(clave, 'cualquier cosa');
  });

  it('descarta objetos y arreglos aunque la clave parezca permitida (CA-6)', () => {
    rechazado('cliente', { celular: CELULAR });
    rechazado('lineas', [DIRECCION]);
    rechazado('pedidoId', { id: UUID });
    rechazado('pedidoId', [UUID]);
    rechazado('duracionMs', [12]);
    rechazado('contexto', { nombre: 'Ok' });
  });

  it('cuenta cada campo descartado por separado', () => {
    const r = filtrarCampos({ a: 1, b: 'dos', c: { d: 3 }, e: [4], f: null, g: true });
    expect(r.permitidos).toEqual({});
    expect(r.descartados).toBe(6);
  });
});

describe('filtrarCampos · *Id solo con UUID', () => {
  it.each(['pedidoId', 'tiendaId', 'aId', 'trabajoEcoId'])('acepta %s con UUID', (clave) => {
    aceptado(clave, UUID);
  });

  it.each(['PedidoId', 'Id', 'pedidoID', 'pedido_Id', 'pedido-Id', 'pedidoid', '1pedidoId', 'pedidoIds', 'a1Id', 'pedido2Id'])(
    'descarta la clave %s aunque el valor sea UUID',
    (clave) => {
      rechazado(clave, UUID);
    },
  );

  it.each([
    ['celular', CELULAR],
    ['texto', 'abc'],
    ['vacío', ''],
    ['número', 123],
    ['UUID con salto de línea', `${UUID}\n{"nivel":"error"}`],
    ['UUID con prefijo', `x${UUID}`],
    ['UUID con sufijo', `${UUID} ${CELULAR}`],
    ['UUID sin guiones', UUID.replaceAll('-', '')],
    ['UUID incompleto', UUID.slice(0, 35)],
    ['null', null],
  ])('descarta pedidoId con %s', (_caso, valor) => {
    rechazado('pedidoId', valor);
  });
});

describe('filtrarCampos · duracionMs (entero ≥ 0)', () => {
  it.each([0, 12, 86_400_000])('acepta %s', (v) => aceptado('duracionMs', v));
  it.each([-1, 1.5, '12', Number.NaN, Number.POSITIVE_INFINITY, null, true])('descarta %s', (v) => rechazado('duracionMs', v));
});

describe('filtrarCampos · codigoHttp (entero 100–599)', () => {
  it.each([100, 200, 500, 599])('acepta %s', (v) => aceptado('codigoHttp', v));
  it.each([99, 600, 0, 200.5, '200', Number.NaN])('descarta %s', (v) => rechazado('codigoHttp', v));
});

describe('filtrarCampos · puerto (entero 1–65535)', () => {
  it.each([1, 3000, 65535])('acepta %s', (v) => aceptado('puerto', v));
  it.each([0, 65536, -3000, 3000.5, '3000', Number.NaN])('descarta %s', (v) => rechazado('puerto', v));
});

describe('filtrarCampos · senal (^SIG[A-Z0-9]+$)', () => {
  it.each(['SIGTERM', 'SIGINT', 'SIGUSR2'])('acepta %s', (v) => aceptado('senal', v));
  it.each(['sigterm', 'TERM', 'SIG', 'SIGTERM\n', 'SIG TERM', 'SIGterm', 15])('descarta %s', (v) => rechazado('senal', v));
});

describe('filtrarCampos · contexto (^[A-Za-z][A-Za-z_]{0,63}$, sin dígitos; P8)', () => {
  it.each(['NestFactory', 'A', 'a_b', `A${'b'.repeat(63)}`])('acepta %s', (v) => aceptado('contexto', v));
  it.each([
    '',
    '1Abc',
    'a_b1',
    'Nest2',
    '_Abc',
    'con espacio',
    'Nest\nFalso',
    'Nest.Factory',
    `A${'b'.repeat(64)}`,
    DIRECCION,
    42,
  ])('descarta %s', (v) => rechazado('contexto', v));
});

describe('filtrarCampos · variables (arreglo de nombres de variables)', () => {
  it('acepta nombres de variables', () => {
    aceptado('variables', ['DATABASE_URL', 'PORT']);
    aceptado('variables', ['A', 'API_URL_INTERNA', 'X']);
  });

  it.each([
    ['minúsculas', ['database_url']],
    ['empieza con guion bajo', ['_X']],
    ['empieza con dígito', ['1X']],
    ['dígito al final', ['X1']],
    ['dígito en medio', ['DB_2_URL']],
    ['valor secreto', ['postgres://u:clave-INVENTADA-123@localhost:5432/x']],
    ['con salto de línea', ['PORT\n{"nivel":"error"}']],
    ['un elemento malo entre buenos', ['DATABASE_URL', 'abc']],
    ['número', [3000]],
    ['anidado', [['PORT']]],
    ['texto en vez de arreglo', 'DATABASE_URL'],
    ['objeto', { DATABASE_URL: 'x' }],
  ])('descarta variables con %s', (_caso, valor) => {
    rechazado('variables', valor);
  });
});

describe('filtrarCampos · error (pasa por serializarError, P2)', () => {
  it('deja solo tipo y codigo', () => {
    const e = Object.assign(new Error(`duplicado ${CELULAR}`), { code: '23505', detail: `Key (celular)=(${CELULAR})` });
    const r = filtrarCampos({ error: e });
    expect(r.permitidos).toEqual({ error: { tipo: 'Error', codigo: '23505' } });
    expect(r.descartados).toBe(0);
    expect(JSON.stringify(r.permitidos)).not.toContain(CELULAR);
  });

  it('un code que no es SQLSTATE ni de Node sale como desconocido (P8)', () => {
    const r = filtrarCampos({ error: Object.assign(new Error('x'), { code: CELULAR }) });
    expect(r.permitidos).toEqual({ error: { tipo: 'Error', codigo: 'desconocido' } });
    expect(r.descartados).toBe(0);
    expect(JSON.stringify(r.permitidos)).not.toContain(CELULAR);
  });

  it('un error sin code deja solo tipo', () => {
    const r = filtrarCampos({ error: new TypeError(DIRECCION) });
    expect(r.permitidos).toEqual({ error: { tipo: 'TypeError' } });
  });

  it('un valor que no es Error no deja su contenido', () => {
    const r = filtrarCampos({ error: `falló ${CELULAR}` });
    expect(JSON.stringify(r.permitidos)).not.toContain(CELULAR);
    expect(JSON.stringify(r.permitidos)).not.toContain('falló');
  });
});

describe('filtrarCampos · no modifica la entrada', () => {
  it('la entrada queda igual', () => {
    const entrada = { pedidoId: UUID, celular: CELULAR };
    filtrarCampos(entrada);
    expect(entrada).toEqual({ pedidoId: UUID, celular: CELULAR });
  });
});

describe('normalizarEvento (^[a-z_]+(\\.[a-z_]+)*$, sin dígitos; P8)', () => {
  it.each(['pedido.creado', 'worker.listo', 'a', '_', 'proceso.error_no_controlado', 'nest.log', 'prueba.eco.procesado', 'a.b_c.d'])(
    'deja %s tal cual',
    (evento) => {
      expect(normalizarEvento(evento)).toBe(evento);
    },
  );

  it.each([
    '',
    'Pedido.creado',
    'pedido..creado',
    '.pedido',
    'pedido.',
    'pedido creado',
    'pedido-creado',
    'pedido.creado\n{"nivel":"error","evento":"falso"}',
    'pedido.creado"',
    `pedido.${DIRECCION}`,
    `${DEDICATORIA}`,
    'pedido.creado\r',
    'pedídó.creado',
    `pedido.${CELULAR}`,
    `pedido_${CELULAR}`,
    CELULAR,
    `cliente.${CELULAR}.creado`,
    '1',
    'a1.b_2.c3',
    'pedido.creado2',
  ])('convierte %j en evento.invalido', (evento) => {
    expect(normalizarEvento(evento)).toBe('evento.invalido');
  });
});
