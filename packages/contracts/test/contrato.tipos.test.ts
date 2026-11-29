import { describe, expect, expectTypeOf, it } from 'vitest';
import { crearClienteApi, type SaludSalida } from '../src/index.js';

// CA-4: el cliente solo conoce los procedimientos del contrato.
// `tsc -p tsconfig.test.json` falla si algún @ts-expect-error deja de ser necesario.
describe('contrato tipado (CA-4)', () => {
  const cliente = crearClienteApi('http://localhost:3000/api', {
    fetch: async () =>
      new Response(JSON.stringify({ estado: 'ok', base: 'ok' }), {
        headers: { 'content-type': 'application/json' },
      }),
  });

  it('llamar a un procedimiento inexistente no compila', () => {
    // @ts-expect-error pedidos no existe en el contrato
    const inexistente = cliente.pedidos;
    expect(inexistente).toBeDefined();
  });

  it('salud() devuelve el tipo del contrato', async () => {
    expectTypeOf(cliente.salud).returns.resolves.toEqualTypeOf<SaludSalida>();
    const r = await cliente.salud();
    expectTypeOf(r.estado).toEqualTypeOf<'ok'>();
    expectTypeOf(r.base).toEqualTypeOf<'ok' | 'error'>();
    expect(r).toEqual({ estado: 'ok', base: 'ok' });
  });
});
