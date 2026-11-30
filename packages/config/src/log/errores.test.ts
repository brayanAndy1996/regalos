// Spec 003 · T3 · serializarError: solo tipo y codigo; nunca message, stack, detail ni cause (P2, CA-7).
// Datos inventados (Ley 29733).
import { describe, expect, it } from 'vitest';
import { serializarError } from './errores.js';

const CELULAR = '987654321';
const DIRECCION = 'Jr. Inventado 123';
const CLAVE = 'clave-INVENTADA-123';

function errorPostgres(): Error {
  return Object.assign(new Error(`duplicate key value violates unique constraint, celular ${CELULAR}`), {
    code: '23505',
    detail: `Key (celular)=(${CELULAR}) already exists.`,
    hint: DIRECCION,
    where: `postgres://u:${CLAVE}@localhost:5432/x`,
    table: 'clientes',
    column: 'celular',
    cause: new Error(`causa ${DIRECCION}`),
  });
}

function sinFugas(r: unknown): void {
  const texto = JSON.stringify(r);
  for (const dato of [CELULAR, DIRECCION, CLAVE, 'duplicate', 'at ', 'clientes']) expect(texto).not.toContain(dato);
}

describe('serializarError · forma (CA-7)', () => {
  it('Error de Postgres → { tipo: "Error", codigo: "23505" } y nada más', () => {
    const r = serializarError(errorPostgres());
    expect(r).toEqual({ tipo: 'Error', codigo: '23505' });
    expect(Object.keys(r).sort()).toEqual(['codigo', 'tipo']);
    sinFugas(r);
  });

  it('Error sin code → solo tipo', () => {
    const r = serializarError(new Error(`celular ${CELULAR}`));
    expect(r).toEqual({ tipo: 'Error' });
    expect(Object.keys(r)).toEqual(['tipo']);
    sinFugas(r);
  });

  it('nunca incluye message, stack, detail, cause ni name', () => {
    const r = serializarError(errorPostgres()) as unknown as Record<string, unknown>;
    for (const clave of ['message', 'stack', 'detail', 'cause', 'name', 'hint', 'where', 'table', 'column', 'mensaje', 'pila']) {
      expect(r).not.toHaveProperty(clave);
    }
  });
});

describe('serializarError · tipo', () => {
  it.each([
    [new TypeError('x'), 'TypeError'],
    [new RangeError('x'), 'RangeError'],
    [new SyntaxError('x'), 'SyntaxError'],
    [new AggregateError([new Error(CELULAR)], DIRECCION), 'AggregateError'],
  ])('usa el nombre del constructor (%s)', (e, tipo) => {
    const r = serializarError(e);
    expect(r.tipo).toBe(tipo);
    sinFugas(r);
  });

  it('acepta una subclase propia con nombre válido', () => {
    class ErrorDeNegocio extends Error {}
    expect(serializarError(new ErrorDeNegocio(CELULAR))).toEqual({ tipo: 'ErrorDeNegocio' });
  });

  it('acepta un nombre de 64 caracteres', () => {
    class E extends Error {}
    const nombre = `A${'b'.repeat(63)}`;
    Object.defineProperty(E, 'name', { value: nombre });
    expect(serializarError(new E('x')).tipo).toBe(nombre);
  });

  it.each([
    ['con espacios y datos', `${CELULAR} ${DIRECCION}`],
    ['en minúscula', 'errorRaro'],
    ['de 65 caracteres', `A${'b'.repeat(64)}`],
    ['con salto de línea', 'Error\n{"nivel":"error"}'],
    ['con guion bajo', 'Error_Raro'],
    ['vacío', ''],
    ['con punto', 'Mi.Error'],
  ])('si el nombre del constructor es inválido (%s) usa "Error"', (_caso, nombre) => {
    class E extends Error {}
    Object.defineProperty(E, 'name', { value: nombre });
    const r = serializarError(new E(CELULAR));
    expect(r.tipo).toBe('Error');
    sinFugas(r);
  });

  it('el name propio del error no cambia el tipo', () => {
    const e = new Error('x');
    e.name = `Robado ${CELULAR}`;
    const r = serializarError(e);
    expect(r.tipo).toBe('Error');
    sinFugas(r);
  });

  it.each([
    ['texto', `falló ${CELULAR}`],
    ['número', 42],
    ['null', null],
    ['undefined', undefined],
    ['objeto con forma de error', { name: 'Error', message: CELULAR, stack: DIRECCION }],
    ['arreglo', [CELULAR]],
  ])('un valor que no es Error (%s) da tipo "NoError" sin su contenido', (_caso, valor) => {
    const r = serializarError(valor);
    expect(r.tipo).toBe('NoError');
    expect(Object.keys(r).every((k) => k === 'tipo' || k === 'codigo')).toBe(true);
    sinFugas(r);
  });
});

describe('serializarError · codigo (SQLSTATE ^[0-9A-Z]{5}$ o Node ^E[A-Z_]+$; si no, desconocido; P8)', () => {
  it.each([
    ['SQLSTATE', '23505'],
    ['SQLSTATE con letra', 'P0001'],
    ['SQLSTATE solo letras', 'XXAAA'],
    ['SQLSTATE que empieza con E', 'E1234'],
    ['Node', 'ECONNRESET'],
    ['Node', 'ECONNREFUSED'],
    ['Node con guion bajo', 'EAI_AGAIN'],
    ['Node largo', 'ERR_INVALID_ARG_TYPE'],
    ['Node mínimo', 'EA'],
  ])('deja pasar code %s %s', (_caso, code) => {
    expect(serializarError(Object.assign(new Error('x'), { code }))).toEqual({ tipo: 'Error', codigo: code });
  });

  it.each([
    ['celular en texto', CELULAR],
    ['celular en número', Number(CELULAR)],
    ['número', 23505],
    ['minúsculas', 'econnrefused'],
    ['SQLSTATE en minúsculas', 'p0001'],
    ['vacío', ''],
    ['4 caracteres', '2350'],
    ['6 caracteres', '235050'],
    ['solo E', 'E'],
    ['Node con dígito', 'ERR_X1'],
    ['Node con dígito al final', 'ECONN2'],
    ['32 letras sin E', 'A'.repeat(32)],
    ['con salto de línea', '23505\n{"nivel":"error"}'],
    ['Node con salto final', 'ECONNRESET\n'],
    ['con espacio', '23 505'],
    ['con guion', 'ERR-X'],
    ['con datos', `celular ${CELULAR}`],
    ['objeto', { valor: '23505' }],
    ['booleano', true],
  ])('code %s sale como codigo "desconocido"', (_caso, code) => {
    const r = serializarError(Object.assign(new Error('x'), { code }));
    expect(r).toEqual({ tipo: 'Error', codigo: 'desconocido' });
    sinFugas(r);
  });

  it('el celular de 9 dígitos como code no aparece en la salida (CA-7)', () => {
    const r = serializarError(Object.assign(new Error(`celular ${CELULAR}`), { code: CELULAR }));
    expect(r).toEqual({ tipo: 'Error', codigo: 'desconocido' });
    expect(JSON.stringify(r)).not.toContain(CELULAR);
  });

  it('sin code, codigo se omite', () => {
    const r = serializarError(new RangeError('x'));
    expect(r).toEqual({ tipo: 'RangeError' });
    expect(r).not.toHaveProperty('codigo');
  });
});

describe('serializarError · no modifica el error', () => {
  it('message, stack y code quedan intactos', () => {
    const e = errorPostgres();
    const { message, stack } = e;
    serializarError(e);
    expect(e.message).toBe(message);
    expect(e.stack).toBe(stack);
    expect((e as Error & { code: string }).code).toBe('23505');
  });
});
