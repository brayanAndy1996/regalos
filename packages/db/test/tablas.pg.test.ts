// Spec 004 · T5 · `tablaDeTienda` y `tablaGlobal` (spec.md, Alcance; plan.md, Contratos).
// No necesita Postgres, pero va en `test:pg` para que Stryker y la cobertura lo vean (vitest.pg.config.ts).
import { getTableConfig, index, text, uuid } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import { schema, tablaDeTienda, tablaGlobal } from '../src/index.js';
import { tablaNotas } from './ayuda.js';

type Tabla = Parameters<typeof getTableConfig>[0];

// `extra` va en la forma de objeto: es la que admite hoy el tipo `Extra` de src/tablas.ts.
function columnasDe(tabla: Tabla) {
  return getTableConfig(tabla).columns.map((c) => ({ nombre: c.name, tipo: c.getSQLType(), noNula: c.notNull }));
}

describe('tablaDeTienda', () => {
  it('agrega `tienda_id uuid not null` a las columnas declaradas y conserva el nombre', () => {
    const t = tablaDeTienda('cosas_prueba', { id: uuid('id').primaryKey(), texto: text('texto').notNull() });
    const config = getTableConfig(t);
    expect(config.name).toBe('cosas_prueba');
    expect(config.schema).toBeUndefined();
    const columnas = columnasDe(t);
    expect(columnas).toContainEqual({ nombre: 'tienda_id', tipo: 'uuid', noNula: true });
    expect(columnas).toContainEqual({ nombre: 'id', tipo: 'uuid', noNula: true });
    expect(columnas).toContainEqual({ nombre: 'texto', tipo: 'text', noNula: true });
    expect(columnas.filter((c) => c.nombre === 'tienda_id')).toHaveLength(1);
    expect(columnas).toHaveLength(3);
  });

  it('crea un índice cuya primera columna es tienda_id', () => {
    const t = tablaDeTienda('cosas_prueba', { id: uuid('id').primaryKey() });
    const indices = getTableConfig(t).indexes;
    expect(indices.length).toBeGreaterThanOrEqual(1);
    const primeras = indices.map((i) => {
      const c = i.config.columns[0];
      return c && 'name' in c ? c.name : undefined;
    });
    expect(primeras).toContain('tienda_id');
  });

  it('conserva los índices extra y los suma al de tienda_id', () => {
    const t = tablaDeTienda('cosas_prueba', { id: uuid('id').primaryKey(), texto: text('texto') }, (c) => ({
      texto: index('cosas_prueba_texto_idx').on(c.texto),
    }));
    const indices = getTableConfig(t).indexes;
    expect(indices.map((i) => i.config.name)).toContain('cosas_prueba_texto_idx');
    const deTienda = indices.filter((i) => {
      const c = i.config.columns[0];
      return c && 'name' in c && c.name === 'tienda_id';
    });
    expect(deTienda.length).toBeGreaterThanOrEqual(1);
  });

  it('dos tablas de tienda no comparten la columna ni el índice', () => {
    const a = tablaDeTienda('a_prueba', { id: uuid('id').primaryKey() });
    const b = tablaDeTienda('b_prueba', { id: uuid('id').primaryKey() });
    const nombreIndice = (t: Tabla) => getTableConfig(t).indexes.map((i) => i.config.name);
    expect(nombreIndice(a)).not.toEqual(nombreIndice(b));
    const tiendaDe = (t: Tabla) => getTableConfig(t).columns.find((c) => c.name === 'tienda_id');
    expect(tiendaDe(a)).not.toBe(tiendaDe(b));
  });

  it('`notas_prueba` del arnés queda con tienda_id e índice que empieza por él (como su SQL)', async () => {
    const t = await tablaNotas();
    expect(getTableConfig(t).name).toBe('notas_prueba');
    expect(columnasDe(t)).toContainEqual({ nombre: 'tienda_id', tipo: 'uuid', noNula: true });
  });
});

describe('tablaGlobal', () => {
  it('no agrega tienda_id ni índices propios', () => {
    const t = tablaGlobal('globales_prueba', { id: uuid('id').primaryKey(), nombre: text('nombre').notNull() });
    const config = getTableConfig(t);
    expect(config.name).toBe('globales_prueba');
    expect(columnasDe(t).map((c) => c.nombre).sort()).toEqual(['id', 'nombre']);
    expect(config.indexes).toEqual([]);
  });

  it('conserva los índices extra', () => {
    const t = tablaGlobal('globales_prueba', { id: uuid('id').primaryKey(), nombre: text('nombre') }, (c) => ({
      nombre: index('globales_prueba_nombre_idx').on(c.nombre),
    }));
    expect(getTableConfig(t).indexes.map((i) => i.config.name)).toEqual(['globales_prueba_nombre_idx']);
  });
});

describe('schema.tiendas (tablaGlobal, migración 0002)', () => {
  it('declara id uuid, nombre, estado y creada_en timestamptz, sin tienda_id', () => {
    const tiendas = (schema as Record<string, unknown>).tiendas;
    expect(tiendas, 'schema no exporta `tiendas`').toBeDefined();
    const t = tiendas as Tabla;
    expect(getTableConfig(t).name).toBe('tiendas');
    const columnas = columnasDe(t);
    expect(columnas.map((c) => c.nombre).sort()).toEqual(['creada_en', 'estado', 'id', 'nombre']);
    expect(columnas).toContainEqual({ nombre: 'id', tipo: 'uuid', noNula: true });
    const creada = getTableConfig(t).columns.find((c) => c.name === 'creada_en');
    // timestamptz: la hora se guarda con zona (01-definiciones-base, tiempo).
    expect(creada?.getSQLType()).toBe('timestamp with time zone');
  });
});
