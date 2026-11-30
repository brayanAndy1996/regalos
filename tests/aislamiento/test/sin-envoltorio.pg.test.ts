// Spec 004 · T6 · CA-3: fuera de un envoltorio, `regalos_app` no tiene permisos.
// Conexiones crudas como regalos_app (la URL de la aplicación, con los clientes `pg` del arnés:
// la regla `regalos/aislamiento-db` no deja importar `pg` aquí) sobre las tres relaciones, por cada
// punto de entrada: consulta simple, parametrizada y en transacción con `app.tienda_id` fijado a
// mano. La salud de la base (`/api/salud`) sigue respondiendo con el pool de @regalos/db.
import { comprobarConexion } from '@regalos/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { INEXISTENTE, T1, conCliente, falloDe, hayBase, limpiarBase, prepararBase } from './apoyo.js';

const conBase = await hayBase();

const RELACIONES = [
  {
    nombre: 'public.tiendas',
    insertar: `INSERT INTO public.tiendas (id, nombre, estado, creada_en) VALUES ('${INEXISTENTE}', 'intrusa', 'activa', now())`,
  },
  {
    nombre: 'public.notas_prueba',
    insertar: `INSERT INTO public.notas_prueba (id, tienda_id, texto) VALUES ('${INEXISTENTE}', '${T1.id}', 'intrusa')`,
  },
  {
    nombre: 'publico.tiendas_activas',
    insertar: `INSERT INTO publico.tiendas_activas (id, nombre) VALUES ('${INEXISTENTE}', 'intrusa')`,
  },
] as const;

describe.skipIf(!conBase)('CA-3 · regalos_app sin envoltorio no tiene permisos', () => {
  beforeAll(prepararBase);
  afterAll(limpiarBase);

  it('la URL de la aplicación entra como regalos_app, sin rol cambiado ni tienda en la sesión', async () => {
    const fila = await conCliente('app', async (c) => {
      const { rows } = await c.query<{ usuario: string; sesion: string; tienda: string | null }>(
        "SELECT current_user AS usuario, session_user AS sesion, current_setting('app.tienda_id', true) AS tienda",
      );
      return rows[0];
    });
    expect(fila?.usuario).toBe('regalos_app');
    expect(fila?.sesion).toBe('regalos_app');
    expect([null, '']).toContain(fila?.tienda);
  });

  describe.each(RELACIONES)('$nombre', ({ nombre, insertar }) => {
    it('SELECT con consulta simple: code 42501', async () => {
      const fallo = await falloDe(conCliente('app', (c) => c.query(`SELECT * FROM ${nombre}`)));
      expect(fallo).toMatchObject({ codigo: '42501' });
    });

    it('SELECT parametrizado: code 42501', async () => {
      const fallo = await falloDe(conCliente('app', (c) => c.query(`SELECT * FROM ${nombre} WHERE id = $1`, [T1.id])));
      expect(fallo).toMatchObject({ codigo: '42501' });
    });

    it('SELECT en una transacción con `app.tienda_id` fijado a mano (sin cambiar de rol): code 42501', async () => {
      const fallo = await falloDe(
        conCliente('app', async (c) => {
          await c.query('BEGIN');
          try {
            await c.query("SELECT set_config('app.tienda_id', $1, true)", [T1.id]);
            await c.query(`SELECT * FROM ${nombre}`);
          } finally {
            await c.query('ROLLBACK');
          }
        }),
      );
      expect(fallo).toMatchObject({ codigo: '42501' });
    });

    it('INSERT: code 42501 y nada insertado', async () => {
      expect(await falloDe(conCliente('app', (c) => c.query(insertar)))).toMatchObject({ codigo: '42501' });
      const { rows } = await conCliente('admin', (c) =>
        c.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${nombre} WHERE id = $1`, [INEXISTENTE]),
      );
      expect(rows).toEqual([{ n: 0 }]);
    });
  });

  it('la salud de la base (`/api/salud` con "base":"ok") sigue respondiendo como regalos_app', async () => {
    expect(await comprobarConexion()).toBe(true);
  });
});
