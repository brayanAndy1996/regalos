// Spec 004 · Arnés · Datos inventados (spec.md, Criterios de aceptación). Nunca datos reales (Ley 29733).
// Se siembran y se borran como admin (superusuario: no lo frena la RLS) en cada corrida (decisión 4, opción A).
import type pg from 'pg';
import { conCliente } from './clientes.js';
import { comprobarConexion, comprobarDestino } from './guarda.js';
import { configPruebas } from './urls.js';

export const T1 = { id: '0192f0a0-0000-7000-8000-000000000001', nombre: 'Florería Rosa', estado: 'activa' } as const;
export const T2 = { id: '0192f0a0-0000-7000-8000-000000000002', nombre: 'Peluches Amor', estado: 'suspendida' } as const;
/** Id con forma válida que no corresponde a ninguna tienda. */
export const INEXISTENTE = '0192f0a0-0000-7000-8000-000000000099';

/** Una nota por tienda en `notas_prueba`; el texto no lleva nombres ni ids (CA-8 los busca en el log). */
export const NOTA_T1 = { id: '0192f0a0-0000-7000-8000-0000000000a1', tiendaId: T1.id, texto: 'nota de prueba uno' } as const;
export const NOTA_T2 = { id: '0192f0a0-0000-7000-8000-0000000000a2', tiendaId: T2.id, texto: 'nota de prueba dos' } as const;

/**
 * Abre un cliente del admin solo si el entorno y la base son los de pruebas (H-28), lo confirma ya conectado
 * y corre `fn`. Toda escritura de la semilla pasa por aquí.
 */
async function comoAdminDePruebas(operacion: string, urlAdmin: string, fn: (c: pg.Client) => Promise<void>): Promise<void> {
  comprobarDestino(operacion, configPruebas().entorno, urlAdmin, 'admin');
  await conCliente({ url: urlAdmin }, async (c) => {
    await comprobarConexion(operacion, c, 'admin');
    await fn(c);
  });
}

export async function sembrar(urlAdmin: string): Promise<void> {
  await comoAdminDePruebas('sembrar T1 y T2', urlAdmin, async (c) => {
    await c.query('BEGIN');
    try {
      for (const t of [T1, T2]) {
        await c.query('INSERT INTO public.tiendas (id, nombre, estado, creada_en) VALUES ($1, $2, $3, now())', [
          t.id,
          t.nombre,
          t.estado,
        ]);
      }
      for (const n of [NOTA_T1, NOTA_T2]) {
        await c.query('INSERT INTO public.notas_prueba (id, tienda_id, texto) VALUES ($1, $2, $3)', [n.id, n.tiendaId, n.texto]);
      }
      await c.query('COMMIT');
    } catch (e) {
      await c.query('ROLLBACK');
      throw e;
    }
  });
}

/**
 * Deja `tiendas` y `notas_prueba` vacías (las pruebas cuentan filas exactas: CA-6, CA-7).
 * Se niega con `BaseNoEsDePruebas` fuera de `desarrollo`/`prueba` o fuera de la base de pruebas (H-28).
 */
export async function limpiar(urlAdmin: string): Promise<void> {
  await comoAdminDePruebas('hacer TRUNCATE de tiendas y notas_prueba', urlAdmin, async (c) => {
    await c.query('TRUNCATE public.notas_prueba, public.tiendas');
  });
}
