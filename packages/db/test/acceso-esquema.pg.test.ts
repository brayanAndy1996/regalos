// Spec 005 · T19 · El esquema de Drizzle de `src/acceso.ts` es el de la base: las tablas, columnas, claves, índices,
// restricciones CHECK y claves foráneas que declara el código son las de la migración `0003_acceso.sql` (texto) y las
// del catálogo de Postgres (migración aplicada). Sin esto, una columna o una restricción mal escrita en el código no
// la detecta ninguna otra prueba (la aplicación usa SQL propio y la base se crea con la migración). Sin servidor en
// `desarrollo` queda omitida. Datos inventados (Ley 29733): ninguno, solo estructura.
import { readFileSync } from 'node:fs';
import { type SQL } from 'drizzle-orm';
import { PgDialect, getTableConfig } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import { enlaces_acceso, intentos_ingreso, sesiones, usuarios } from '../src/acceso.js';
import { hayBase } from './arnes/index.js';
import { filasComoAdmin } from './acceso-ayuda.js';

const conBase = await hayBase();

const MIGRACION = readFileSync(new URL('../migraciones/0003_acceso.sql', import.meta.url), 'utf8');
const dialecto = new PgDialect();
const texto = (consulta: SQL): string => dialecto.sqlToQuery(consulta).sql;
const literales = (consulta: string): string[] => [...consulta.matchAll(/'([^']*)'/g)].map((m) => m[1] ?? '');

const TABLAS = [
  ['usuarios', usuarios],
  ['sesiones', sesiones],
  ['intentos_ingreso', intentos_ingreso],
  ['enlaces_acceso', enlaces_acceso],
] as const;

describe.skipIf(!conBase)('src/acceso.ts · las cuatro tablas', () => {
  it('declara exactamente las cuatro tablas del acceso, en el esquema por defecto', () => {
    expect(TABLAS.map(([, tabla]) => getTableConfig(tabla).name)).toEqual([
      'usuarios',
      'sesiones',
      'intentos_ingreso',
      'enlaces_acceso',
    ]);
    for (const [, tabla] of TABLAS) expect(getTableConfig(tabla).schema).toBeUndefined();
  });

  it.each(TABLAS)('«%s»: cada columna está en la migración con su tipo, su clave, su valor por defecto y su nulidad', (nombre, tabla) => {
    const { columns } = getTableConfig(tabla);
    expect(columns.length).toBeGreaterThan(0);
    for (const c of columns) {
      const predeterminado = !c.hasDefault
        ? ''
        : typeof c.default === 'string'
          ? ` DEFAULT '${c.default}'`
          : ` DEFAULT ${texto(c.default as SQL)}`;
      // drizzle-kit entrecomilla el tipo de las columnas hechas con `customType` (`"bytea"`); los demás van sin comillas.
      const tipo = c.getSQLType() === 'bytea' ? '"bytea"' : c.getSQLType();
      const esperada = `"${c.name}" ${tipo}${c.primary ? ' PRIMARY KEY' : ''}${predeterminado}${c.notNull ? ' NOT NULL' : ''}`;
      expect(MIGRACION, `columna ${nombre}.${c.name}`).toContain(esperada);
    }
    // Y la migración no trae columnas de más: el bloque CREATE TABLE tiene una línea por columna y por restricción.
    const bloque = MIGRACION.match(new RegExp(`CREATE TABLE "${nombre}" \\(([\\s\\S]*?)\\n\\);`))?.[1] ?? '';
    const lineasDeColumna = bloque.split('\n').filter((l) => l.trim().startsWith('"'));
    expect(lineasDeColumna).toHaveLength(columns.length);
  });

  it.each(TABLAS)('«%s»: las columnas de la base son las del código, en el mismo orden', async (nombre, tabla) => {
    const { columns } = getTableConfig(tabla);
    const reales = await filasComoAdmin<{ column_name: string; data_type: string; is_nullable: string; column_default: string | null }>(
      `SELECT column_name, data_type, is_nullable, column_default FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position`,
      [nombre],
    );
    expect(reales.map((r) => r.column_name)).toEqual(columns.map((c) => c.name));
    columns.forEach((c, i) => {
      const r = reales[i];
      expect(r?.data_type, `tipo de ${nombre}.${c.name}`).toBe(c.getSQLType());
      expect(r?.is_nullable, `nulidad de ${nombre}.${c.name}`).toBe(c.notNull ? 'NO' : 'YES');
      expect(r?.column_default !== null, `valor por defecto de ${nombre}.${c.name}`).toBe(c.hasDefault);
      if (typeof c.default === 'string') expect(r?.column_default).toBe(`'${c.default}'::text`);
      else if (c.hasDefault) expect(r?.column_default).toBe(texto(c.default as SQL));
    });
  });

  it.each(TABLAS)('«%s»: la clave primaria de la base es la del código', async (nombre, tabla) => {
    const primarias = getTableConfig(tabla)
      .columns.filter((c) => c.primary)
      .map((c) => c.name);
    expect(primarias).toHaveLength(1);
    const reales = await filasComoAdmin<{ attname: string }>(
      `SELECT a.attname FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
        WHERE i.indisprimary AND i.indrelid = ('public.' || $1)::regclass`,
      [nombre],
    );
    expect(reales.map((r) => r.attname)).toEqual(primarias);
  });

  it.each(TABLAS)('«%s»: las restricciones CHECK del código son las de la migración y las de la base', async (nombre, tabla) => {
    const { checks } = getTableConfig(tabla);
    for (const c of checks) {
      expect(texto(c.value), `CHECK ${c.name}`).not.toBe('');
      expect(MIGRACION).toContain(`CONSTRAINT "${c.name}" CHECK (${texto(c.value)})`);
    }
    const reales = await filasComoAdmin<{ conname: string }>(
      "SELECT conname FROM pg_constraint WHERE contype = 'c' AND conrelid = ('public.' || $1)::regclass ORDER BY conname",
      [nombre],
    );
    expect(reales.map((r) => r.conname)).toEqual(checks.map((c) => c.name).sort());
  });

  it.each(TABLAS)('«%s»: los índices del código son los de la migración y los de la base (nombre, unicidad, columnas, filtro)', async (nombre, tabla) => {
    const { indexes } = getTableConfig(tabla);
    for (const { config } of indexes) {
      const columnas = config.columns.map((c) => `"${(c as { name: string }).name}"`).join(',');
      const filtro = config.where ? ` WHERE ${texto(config.where)}` : '';
      const esperado = `CREATE ${config.unique ? 'UNIQUE ' : ''}INDEX "${config.name}" ON "${nombre}" USING btree (${columnas})${filtro};`;
      expect(MIGRACION, `índice ${config.name}`).toContain(esperado);
    }
    const reales = await filasComoAdmin<{ indexname: string; indexdef: string }>(
      `SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename = $1 AND indexname NOT LIKE '%_pkey' ORDER BY indexname`,
      [nombre],
    );
    expect(reales.map((r) => r.indexname)).toEqual(indexes.map((i) => i.config.name!).sort());
    for (const { config } of indexes) {
      const real = reales.find((r) => r.indexname === config.name)?.indexdef ?? '';
      expect(real.startsWith(`CREATE ${config.unique ? 'UNIQUE ' : ''}INDEX`), `unicidad de ${config.name}`).toBe(true);
      expect(real.includes(' WHERE '), `filtro de ${config.name}`).toBe(config.where !== undefined);
    }
  });

  it('las claves foráneas de sesiones y enlaces apuntan a usuarios(id) y están en la migración y en la base', async () => {
    for (const [nombre, tabla] of [
      ['sesiones', sesiones],
      ['enlaces_acceso', enlaces_acceso],
    ] as const) {
      const { foreignKeys } = getTableConfig(tabla);
      expect(foreignKeys).toHaveLength(1);
      const [fk] = foreignKeys;
      const ref = fk!.reference();
      expect(ref.columns.map((c) => c.name)).toEqual(['usuario_id']);
      expect(ref.foreignColumns.map((c) => c.name)).toEqual(['id']);
      expect(getTableConfig(ref.foreignTable).name).toBe('usuarios');
      expect(MIGRACION).toContain(
        `ALTER TABLE "${nombre}" ADD CONSTRAINT "${fk!.getName()}" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id")`,
      );
      const reales = await filasComoAdmin<{ conname: string; definicion: string }>(
        `SELECT conname, pg_get_constraintdef(oid) AS definicion FROM pg_constraint
          WHERE contype = 'f' AND conrelid = ('public.' || $1)::regclass`,
        [nombre],
      );
      expect(reales).toHaveLength(1);
      expect(reales[0]?.conname).toBe(fk!.getName());
      expect(reales[0]?.definicion).toBe('FOREIGN KEY (usuario_id) REFERENCES usuarios(id)');
    }
    expect(getTableConfig(usuarios).foreignKeys).toHaveLength(0);
    expect(getTableConfig(intentos_ingreso).foreignKeys).toHaveLength(0);
  });

  it('los valores de las columnas enumeradas son los que fijan las restricciones CHECK', () => {
    const enumeradas = (tabla: typeof usuarios | typeof enlaces_acceso, columna: string): string[] =>
      [...(getTableConfig(tabla).columns.find((c) => c.name === columna)?.enumValues ?? [])].sort();
    const check = (tabla: typeof usuarios | typeof enlaces_acceso, nombre: string): string =>
      texto(getTableConfig(tabla).checks.find((c) => c.name === nombre)!.value);

    expect(enumeradas(usuarios, 'estado')).toEqual(['activo', 'eliminado', 'suspendido']);
    expect(literales(check(usuarios, 'usuarios_estado_check')).sort()).toEqual(enumeradas(usuarios, 'estado'));

    expect(enumeradas(usuarios, 'rol')).toEqual(['administrador', 'dueno', 'operador', 'repartidor', 'vendedor']);
    expect([...new Set(literales(check(usuarios, 'usuarios_rol_tienda_check')))].sort()).toEqual(enumeradas(usuarios, 'rol'));

    expect(enumeradas(enlaces_acceso, 'tipo')).toEqual(['activacion', 'restablecimiento']);
    expect(literales(check(enlaces_acceso, 'enlaces_acceso_tipo_check')).sort()).toEqual(enumeradas(enlaces_acceso, 'tipo'));
  });

  it('el tipo binario de los hashes y las claves es bytea, no texto', () => {
    const tipoDe = (tabla: typeof sesiones, columna: string): string | undefined =>
      getTableConfig(tabla).columns.find((c) => c.name === columna)?.getSQLType();
    expect(tipoDe(sesiones, 'token_hash')).toBe('bytea');
    expect(tipoDe(enlaces_acceso as unknown as typeof sesiones, 'token_hash')).toBe('bytea');
    expect(tipoDe(intentos_ingreso as unknown as typeof sesiones, 'clave')).toBe('bytea');
  });

  it('todas las marcas de tiempo llevan zona horaria', () => {
    for (const [, tabla] of TABLAS) {
      for (const c of getTableConfig(tabla).columns.filter((x) => x.name.endsWith('_en') || x.name.endsWith('_desde') || x.name.endsWith('_hasta'))) {
        expect(c.getSQLType(), `${c.name}`).toBe('timestamp with time zone');
      }
    }
  });
});

describe.skipIf(!conBase)('src/acceso.ts · requiere la base de pruebas', () => {
  it('la migración 0003 está aplicada (las cuatro tablas existen)', async () => {
    const filas = await filasComoAdmin<{ n: number }>(
      `SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public'
          AND table_name IN ('usuarios', 'sesiones', 'intentos_ingreso', 'enlaces_acceso')`,
    );
    expect(filas[0]?.n).toBe(4);
  });
});
