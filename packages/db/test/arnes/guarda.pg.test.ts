// Spec 004 · Corrección de H-28 (A-12) · Con Postgres real: `limpiar` no toca una base que no es la de pruebas,
// y la comprobación hecha ya conectada (current_database, current_user) rechaza lo que la URL no muestra.
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  BaseNoEsDePruebas,
  comprobarConexion,
  conBaseDeDatos,
  conCliente,
  hayBase,
  limpiar,
  limpiarBase,
  prepararBase,
  urlDe,
} from './index.js';

const conBase = await hayBase();

describe.skipIf(!conBase)('guarda del arnés contra Postgres real', () => {
  const ajena = `arnes_ajena_${randomBytes(4).toString('hex')}`;
  const contar = () =>
    conCliente({ url: conBaseDeDatos(urlDe('admin'), ajena) }, async (c) => {
      const { rows } = await c.query<{ n: number }>('SELECT count(*)::int AS n FROM public.tiendas');
      return rows[0]?.n;
    });

  beforeAll(async () => {
    await prepararBase();
    // Una base ajena con una tabla `tiendas` y una fila: lo que borraría un TRUNCATE en el lugar equivocado.
    await conCliente('admin', (c) => c.query(`CREATE DATABASE ${ajena}`));
    await conCliente({ url: conBaseDeDatos(urlDe('admin'), ajena) }, async (c) => {
      await c.query('CREATE TABLE public.tiendas (id int)');
      await c.query('CREATE TABLE public.notas_prueba (id int)');
      await c.query('INSERT INTO public.tiendas VALUES (1)');
    });
  });

  afterAll(async () => {
    await conCliente('admin', (c) => c.query(`DROP DATABASE IF EXISTS ${ajena} WITH (FORCE)`));
    await limpiarBase();
  });

  it('limpiar contra otra base del mismo servidor se niega y la deja intacta', async () => {
    const fallo = await limpiar(conBaseDeDatos(urlDe('admin'), ajena)).catch((e: unknown) => e);
    expect(fallo).toBeInstanceOf(BaseNoEsDePruebas);
    expect((fallo as Error).message).toContain(`la base es «${ajena}»`);
    expect(await contar()).toBe(1);
  });

  it('ya conectado: otra base u otro usuario se rechazan aunque la URL no lo diga', async () => {
    const enAjena = await conCliente({ url: conBaseDeDatos(urlDe('admin'), ajena) }, (c) =>
      comprobarConexion('hacer TRUNCATE', c, 'admin').catch((e: unknown) => e),
    );
    expect(enAjena).toBeInstanceOf(BaseNoEsDePruebas);
    expect((enAjena as Error).message).toContain(`Postgres dice que la base es «${ajena}»`);

    const comoApp = await conCliente('app', (c) => comprobarConexion('hacer TRUNCATE', c, 'admin').catch((e: unknown) => e));
    expect(comoApp).toBeInstanceOf(BaseNoEsDePruebas);
    expect((comoApp as Error).message).toContain('Postgres dice que el usuario es «regalos_app», no «regalos»');
  });

  it('en la base de pruebas la comprobación pasa y limpiar borra', async () => {
    await conCliente('admin', (c) => comprobarConexion('hacer TRUNCATE', c, 'admin'));
    await conCliente('migrador', (c) => comprobarConexion('migrar', c, 'migrador'));
    await limpiar(urlDe('admin'));
    const n = await conCliente('admin', async (c) => (await c.query<{ n: number }>('SELECT count(*)::int AS n FROM public.tiendas')).rows[0]?.n);
    expect(n).toBe(0);
  });
});
