// Spec 005 · T5 · Permisos por columna de `app_acceso`, `app_tienda`, `app_plataforma` y `app_publico` sobre las
// cuatro tablas del acceso y sobre `tiendas` (ADR 0020, tabla «Permisos»; CA-18). Dos formas: el catálogo
// (`has_column_privilege`, exacto) y el efecto real (una prueba `42501` por cada columna fuera de la lista, por
// `enAcceso`). Datos inventados (Ley 29733). Sin servidor en `desarrollo` queda omitida.
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { contextoAccesoDeTienda, crearContextoAccesoGlobal, crearContextoPlataforma, crearContextoTienda, enAcceso, enPlataforma, enPublico, enTienda } from '../src/index.js';
import { T1, T2, hayBase } from './arnes/index.js';
import {
  AHORA,
  ANA,
  BETO,
  CELULAR_LIBRE,
  CLAVE_INTENTOS,
  filasComoAdmin,
  sha256Hex,
  sqlstateDe,
  tokenDeSesion,
  usarBaseAcceso,
} from './acceso-ayuda.js';
import { afectadas, filas } from './ayuda.js';

const conBase = await hayBase();

const global = () => crearContextoAccesoGlobal();
const deTienda = (id: string) => contextoAccesoDeTienda(crearContextoTienda(id));

type Tabla = 'usuarios' | 'sesiones' | 'intentos_ingreso' | 'enlaces_acceso' | 'tiendas';

/** Columnas reales de cada tabla (el plan fija las del acceso; las de `tiendas` son las de 004). */
const COLUMNAS: Record<Tabla, string[]> = {
  usuarios: ['id', 'tienda_id', 'rol', 'nombre', 'celular', 'hash_contrasena', 'estado', 'creado_en', 'actualizado_en'],
  sesiones: ['id', 'usuario_id', 'token_hash', 'creada_en', 'ultimo_uso_en', 'vence_inactividad_en', 'vence_en'],
  intentos_ingreso: ['clave', 'fallos', 'ventana_desde', 'bloqueado_hasta'],
  enlaces_acceso: ['id', 'usuario_id', 'token_hash', 'tipo', 'creado_en', 'vence_en'],
  tiendas: ['id', 'nombre', 'estado', 'creada_en'],
};
const TABLAS = Object.keys(COLUMNAS) as Tabla[];
const DEL_ACCESO: Tabla[] = ['usuarios', 'sesiones', 'intentos_ingreso', 'enlaces_acceso'];

interface Permisos {
  select: string[];
  insert: string[];
  update: string[];
  delete: boolean;
}
const NADA: Permisos = { select: [], insert: [], update: [], delete: false };

/** ADR 0020: lo que `app_acceso` puede en cada tabla (todo `INSERT` y `UPDATE` con lista de columnas). */
const APP_ACCESO: Record<Tabla, Permisos> = {
  usuarios: {
    select: COLUMNAS.usuarios,
    insert: ['tienda_id', 'rol', 'nombre', 'celular', 'creado_en', 'actualizado_en'],
    update: ['estado', 'hash_contrasena', 'actualizado_en'],
    delete: false,
  },
  sesiones: {
    select: COLUMNAS.sesiones,
    insert: ['usuario_id', 'token_hash', 'creada_en', 'ultimo_uso_en', 'vence_inactividad_en', 'vence_en'],
    update: ['ultimo_uso_en', 'vence_inactividad_en'],
    delete: true,
  },
  intentos_ingreso: {
    select: COLUMNAS.intentos_ingreso,
    insert: COLUMNAS.intentos_ingreso,
    update: ['fallos', 'ventana_desde', 'bloqueado_hasta'],
    delete: true,
  },
  enlaces_acceso: {
    select: COLUMNAS.enlaces_acceso,
    insert: ['usuario_id', 'token_hash', 'tipo', 'creado_en', 'vence_en'],
    update: [],
    delete: true,
  },
  tiendas: { select: ['id', 'estado'], insert: [], update: [], delete: false },
};

/** `app_tienda` y `app_plataforma`: solo `SELECT (id, tienda_id, rol, nombre, estado)` en `usuarios`. */
const LECTORES_DE_USUARIOS: Permisos = { ...NADA, select: ['id', 'tienda_id', 'rol', 'nombre', 'estado'] };

/** Columna de cada tabla con un valor mínimo válido, para armar sentencias que solo fallen por el permiso. */
const VALOR_DE: Record<string, string> = {
  id: "'0192f0a0-0000-7000-8000-0000000000f1'",
  tienda_id: `'${T2.id}'`,
  usuario_id: `'${BETO.id}'`,
  rol: "'vendedor'",
  nombre: "'Gus Inventado'",
  celular: `'${CELULAR_LIBRE}'`,
  hash_contrasena: "'hash-inventado'",
  estado: "'activo'",
  creado_en: `'${AHORA.toISOString()}'::timestamptz`,
  actualizado_en: `'${AHORA.toISOString()}'::timestamptz`,
  token_hash: "decode('aa', 'hex')",
  creada_en: 'now()',
  ultimo_uso_en: 'now()',
  vence_inactividad_en: 'now()',
  vence_en: 'now()',
  tipo: "'activacion'",
};

const BASE_DE_INSERT: Record<Exclude<Tabla, 'tiendas' | 'intentos_ingreso'>, string[]> = {
  usuarios: ['tienda_id', 'rol', 'nombre', 'celular', 'creado_en', 'actualizado_en'],
  sesiones: ['usuario_id', 'token_hash', 'creada_en', 'ultimo_uso_en', 'vence_inactividad_en', 'vence_en'],
  enlaces_acceso: ['usuario_id', 'token_hash', 'tipo', 'creado_en', 'vence_en'],
};

const insertarConColumna = (tabla: keyof typeof BASE_DE_INSERT, extra: string) => {
  const columnas = [extra, ...BASE_DE_INSERT[tabla]];
  return sql.raw(
    `INSERT INTO public.${tabla} (${columnas.join(', ')}) VALUES (${columnas.map((c) => VALOR_DE[c] ?? 'NULL').join(', ')})`,
  );
};

const actualizarColumna = (tabla: Tabla, columna: string) =>
  sql.raw(`UPDATE public.${tabla} SET ${columna} = ${columna} WHERE ${tabla === 'intentos_ingreso' ? 'true' : `id = '${BETO.id}'`}`);

/** Corre `consulta` en un `enAcceso` global y devuelve el SQLSTATE con el que falla. */
const codigoGlobal = (consulta: ReturnType<typeof sql.raw>) => sqlstateDe(enAcceso(global(), (tx) => tx.execute(consulta)));

describe.skipIf(!conBase)('permisos de las tablas del acceso (catálogo)', () => {
  usarBaseAcceso({ sembrar: false });

  it('las cuatro tablas tienen exactamente las columnas del plan: nada que guarde un token en claro', async () => {
    const filasCatalogo = await filasComoAdmin<{ tabla: string; columna: string; tipo: string }>(
      `SELECT table_name AS tabla, column_name AS columna, data_type AS tipo
         FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = ANY($1) ORDER BY table_name, ordinal_position`,
      [DEL_ACCESO],
    );
    for (const tabla of DEL_ACCESO) {
      expect(
        filasCatalogo.filter((f) => f.tabla === tabla).map((f) => f.columna),
        tabla,
      ).toEqual(COLUMNAS[tabla]);
    }
    const tipo = (tabla: string, columna: string) => filasCatalogo.find((f) => f.tabla === tabla && f.columna === columna)?.tipo;
    expect(tipo('sesiones', 'token_hash')).toBe('bytea');
    expect(tipo('enlaces_acceso', 'token_hash')).toBe('bytea');
    expect(tipo('intentos_ingreso', 'clave')).toBe('bytea');
    expect(tipo('usuarios', 'hash_contrasena')).toBe('text');
    for (const marca of ['creado_en', 'actualizado_en']) expect(tipo('usuarios', marca)).toBe('timestamp with time zone');
  });

  describe('app_acceso', () => {
    for (const tabla of TABLAS) {
      const p = APP_ACCESO[tabla];

      it(`${tabla}: SELECT, INSERT y UPDATE por columna exactamente como el ADR 0020`, async () => {
        const efectivos = await filasComoAdmin<{ columna: string; sel: boolean; ins: boolean; upd: boolean }>(
          `SELECT c AS columna,
                  has_column_privilege('app_acceso', 'public.${tabla}', c, 'SELECT') AS sel,
                  has_column_privilege('app_acceso', 'public.${tabla}', c, 'INSERT') AS ins,
                  has_column_privilege('app_acceso', 'public.${tabla}', c, 'UPDATE') AS upd
             FROM unnest($1::text[]) AS c`,
          [COLUMNAS[tabla]],
        );
        // Mismo conjunto de columnas, sin depender del orden en que se declaran (el ADR lista `estado` antes que el hash).
        const columnasCon = (permiso: 'sel' | 'ins' | 'upd') => efectivos.filter((f) => f[permiso]).map((f) => f.columna).sort();
        expect(columnasCon('sel')).toEqual([...p.select].sort());
        expect(columnasCon('ins')).toEqual([...p.insert].sort());
        expect(columnasCon('upd')).toEqual([...p.update].sort());
      });

      it(`${tabla}: DELETE ${p.delete ? 'sí' : 'no'}; TRUNCATE, REFERENCES y TRIGGER no`, async () => {
        const [f] = await filasComoAdmin<Record<string, boolean>>(
          `SELECT has_table_privilege('app_acceso', 'public.${tabla}', 'DELETE') AS del,
                  has_table_privilege('app_acceso', 'public.${tabla}', 'TRUNCATE') AS tru,
                  has_table_privilege('app_acceso', 'public.${tabla}', 'REFERENCES') AS ref,
                  has_table_privilege('app_acceso', 'public.${tabla}', 'TRIGGER') AS tri`,
        );
        expect(f).toEqual({ del: p.delete, tru: false, ref: false, tri: false });
      });
    }

    it('ningún permiso en otra relación (notas_prueba, vistas de `publico`, pgboss, secuencias)', async () => {
      const otras = await filasComoAdmin<{ objeto: string }>(
        `SELECT format('%s', c.oid::regclass) AS objeto
           FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname IN ('public', 'publico', 'pgboss') AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
            AND c.relname <> ALL($1::text[])
            AND (has_any_column_privilege('app_acceso', c.oid, 'SELECT, INSERT, UPDATE, REFERENCES')
                 OR has_table_privilege('app_acceso', c.oid, 'DELETE, TRUNCATE, TRIGGER'))
         UNION ALL
         SELECT format('secuencia %s', s.oid::regclass)
           FROM (SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                  WHERE n.nspname IN ('public', 'publico', 'pgboss') AND c.relkind = 'S' OFFSET 0) AS s
          WHERE has_sequence_privilege('app_acceso', s.oid, 'USAGE, SELECT, UPDATE')
         UNION ALL
         SELECT 'CREATE en un esquema' FROM pg_namespace n
          WHERE n.nspname IN ('public', 'publico', 'pgboss') AND has_schema_privilege('app_acceso', n.oid, 'CREATE')
         ORDER BY 1`,
        [TABLAS],
      );
      expect(otras).toEqual([]);
    });
  });

  describe('app_tienda y app_plataforma', () => {
    for (const rol of ['app_tienda', 'app_plataforma']) {
      it(`${rol}: solo SELECT (id, tienda_id, rol, nombre, estado) en usuarios; nada en sesiones, intentos ni enlaces`, async () => {
        for (const tabla of DEL_ACCESO) {
          const esperado = tabla === 'usuarios' ? LECTORES_DE_USUARIOS : NADA;
          const efectivos = await filasComoAdmin<{ columna: string; sel: boolean; ins: boolean; upd: boolean }>(
            `SELECT c AS columna,
                    has_column_privilege($2::name, 'public.${tabla}', c, 'SELECT') AS sel,
                    has_column_privilege($2::name, 'public.${tabla}', c, 'INSERT') AS ins,
                    has_column_privilege($2::name, 'public.${tabla}', c, 'UPDATE') AS upd
               FROM unnest($1::text[]) AS c`,
            [COLUMNAS[tabla], rol],
          );
          expect(efectivos.filter((f) => f.sel).map((f) => f.columna), `${tabla}: SELECT`).toEqual(esperado.select);
          expect(efectivos.filter((f) => f.ins).map((f) => f.columna), `${tabla}: INSERT`).toEqual([]);
          expect(efectivos.filter((f) => f.upd).map((f) => f.columna), `${tabla}: UPDATE`).toEqual([]);
          const [t] = await filasComoAdmin<Record<string, boolean>>(
            `SELECT has_table_privilege($1::name, 'public.${tabla}', 'DELETE, TRUNCATE, REFERENCES, TRIGGER') AS mas`,
            [rol],
          );
          expect(t?.mas, `${tabla}: DELETE, TRUNCATE, REFERENCES o TRIGGER`).toBe(false);
        }
      });
    }
  });

  describe('app_publico', () => {
    it('no tiene ningún permiso, ni de columna, en las cuatro tablas del acceso', async () => {
      const [f] = await filasComoAdmin<{ mas: boolean }>(
        `SELECT bool_or(has_any_column_privilege('app_publico', t::regclass, 'SELECT, INSERT, UPDATE, REFERENCES')
                        OR has_table_privilege('app_publico', t::regclass, 'DELETE, TRUNCATE, TRIGGER')) AS mas
           FROM unnest($1::text[]) AS t`,
        [DEL_ACCESO.map((t) => `public.${t}`)],
      );
      expect(f?.mas).toBe(false);
    });
  });
});

describe.skipIf(!conBase)('permisos de app_acceso en efecto (Postgres real)', () => {
  usarBaseAcceso();

  describe('lo permitido funciona', () => {
    it('usuarios: INSERT de (tienda_id, rol, nombre, celular, creado_en, actualizado_en): id v7, estado `activo` y sin contraseña los pone la base; las marcas, la hora del Reloj', async () => {
      const [f] = await enAcceso(global(), (tx) =>
        filas<{ id: string; estado: string; hash: string | null; creado: boolean; actualizado: boolean }>(
          tx,
          sql`INSERT INTO public.usuarios (tienda_id, rol, nombre, celular, creado_en, actualizado_en)
              VALUES (${T2.id}, 'vendedor', 'Gus Inventado', ${CELULAR_LIBRE}, ${AHORA.toISOString()}::timestamptz, ${AHORA.toISOString()}::timestamptz)
              RETURNING id::text, estado, hash_contrasena AS hash,
                        creado_en = ${AHORA.toISOString()}::timestamptz AS creado, actualizado_en = ${AHORA.toISOString()}::timestamptz AS actualizado`,
        ),
      );
      expect(f?.estado).toBe('activo');
      expect(f?.hash).toBeNull();
      expect(f?.creado).toBe(true);
      expect(f?.actualizado).toBe(true);
      expect(f?.id[14], `el id ${f?.id} no es UUID v7`).toBe('7');
    });

    it('usuarios: UPDATE de estado, hash_contrasena y actualizado_en; SELECT de todas las columnas (incluido el hash)', async () => {
      const n = await enAcceso(global(), (tx) =>
        afectadas(
          tx,
          sql`UPDATE public.usuarios SET estado = 'suspendido', hash_contrasena = 'hash-nuevo', actualizado_en = ${AHORA.toISOString()}::timestamptz
              WHERE id = ${BETO.id}`,
        ),
      );
      expect(n).toBe(1);
      const [f] = await enAcceso(global(), (tx) =>
        filas<{ estado: string; hash_contrasena: string; celular: string }>(
          tx,
          sql`SELECT estado, hash_contrasena, celular FROM public.usuarios WHERE id = ${BETO.id}`,
        ),
      );
      expect(f).toEqual({ estado: 'suspendido', hash_contrasena: 'hash-nuevo', celular: BETO.celular });
    });

    it('sesiones: INSERT, UPDATE de las dos marcas de uso y DELETE', async () => {
      const hash = sha256Hex('token-nuevo-inventado');
      await enAcceso(global(), (tx) =>
        tx.execute(
          sql`INSERT INTO public.sesiones (usuario_id, token_hash, creada_en, ultimo_uso_en, vence_inactividad_en, vence_en)
              VALUES (${ANA.id}, decode(${hash}, 'hex'), ${AHORA.toISOString()}::timestamptz, ${AHORA.toISOString()}::timestamptz,
                      ${AHORA.toISOString()}::timestamptz + interval '30 days', ${AHORA.toISOString()}::timestamptz + interval '90 days')`,
        ),
      );
      const actualizadas = await enAcceso(global(), (tx) =>
        afectadas(
          tx,
          sql`UPDATE public.sesiones SET ultimo_uso_en = ${AHORA.toISOString()}::timestamptz + interval '1 day',
                                         vence_inactividad_en = ${AHORA.toISOString()}::timestamptz + interval '31 days'
              WHERE token_hash = decode(${hash}, 'hex')`,
        ),
      );
      expect(actualizadas).toBe(1);
      const borradas = await enAcceso(global(), (tx) => afectadas(tx, sql`DELETE FROM public.sesiones WHERE token_hash = decode(${hash}, 'hex')`));
      expect(borradas).toBe(1);
    });

    it('intentos_ingreso: INSERT, UPDATE de fallos, ventana y bloqueo, y DELETE', async () => {
      const clave = sha256Hex('ip:203.0.113.7');
      await enAcceso(global(), (tx) =>
        tx.execute(sql`INSERT INTO public.intentos_ingreso (clave, fallos, ventana_desde) VALUES (decode(${clave}, 'hex'), 1, ${AHORA.toISOString()}::timestamptz)`),
      );
      const n = await enAcceso(global(), (tx) =>
        afectadas(
          tx,
          sql`UPDATE public.intentos_ingreso SET fallos = 5, ventana_desde = ${AHORA.toISOString()}::timestamptz,
                                                 bloqueado_hasta = ${AHORA.toISOString()}::timestamptz + interval '15 minutes'
              WHERE clave = decode(${clave}, 'hex')`,
        ),
      );
      expect(n).toBe(1);
      expect(await enAcceso(global(), (tx) => afectadas(tx, sql`DELETE FROM public.intentos_ingreso WHERE clave = decode(${clave}, 'hex')`))).toBe(1);
    });

    it('enlaces_acceso: INSERT y DELETE … RETURNING (usar el enlace)', async () => {
      const hash = sha256Hex('enlace-nuevo-inventado');
      await enAcceso(global(), (tx) =>
        tx.execute(
          sql`INSERT INTO public.enlaces_acceso (usuario_id, token_hash, tipo, creado_en, vence_en)
              VALUES (${ANA.id}, decode(${hash}, 'hex'), 'restablecimiento', ${AHORA.toISOString()}::timestamptz,
                      ${AHORA.toISOString()}::timestamptz + interval '24 hours')`,
        ),
      );
      const usados = await enAcceso(global(), (tx) =>
        filas<{ usuario_id: string }>(
          tx,
          sql`DELETE FROM public.enlaces_acceso WHERE token_hash = decode(${hash}, 'hex') AND ${AHORA.toISOString()}::timestamptz < vence_en
              RETURNING usuario_id::text`,
        ),
      );
      expect(usados).toEqual([{ usuario_id: ANA.id }]);
    });

    it('tiendas: lee (id, estado) de las dos tiendas, ya activas', async () => {
      const f = await enAcceso(global(), (tx) => filas(tx, sql`SELECT id::text, estado FROM public.tiendas ORDER BY id`));
      expect(f).toEqual([
        { id: T1.id, estado: 'activa' },
        { id: T2.id, estado: 'activa' },
      ]);
    });

    it('las sesiones sembradas se leen por el hash del token (nunca por el token)', async () => {
      const f = await enAcceso(global(), (tx) =>
        filas(tx, sql`SELECT usuario_id::text FROM public.sesiones WHERE token_hash = decode(${sha256Hex(tokenDeSesion(ANA))}, 'hex')`),
      );
      expect(f).toEqual([{ usuario_id: ANA.id }]);
      expect(await enAcceso(global(), (tx) => filas(tx, sql`SELECT 1 FROM public.sesiones WHERE token_hash = decode(${sha256Hex(sha256Hex(tokenDeSesion(ANA)))}, 'hex')`))).toEqual([]);
    });
  });

  describe('lo que no está en la lista falla con 42501 (una prueba por columna)', () => {
    const UPDATE_FUERA: [Tabla, string][] = [
      ...(['id', 'tienda_id', 'rol', 'nombre', 'celular', 'creado_en'] as const).map((c): [Tabla, string] => ['usuarios', c]),
      ...(['id', 'usuario_id', 'token_hash', 'creada_en', 'vence_en'] as const).map((c): [Tabla, string] => ['sesiones', c]),
      ['intentos_ingreso', 'clave'],
      ...(['id', 'usuario_id', 'token_hash', 'tipo', 'creado_en', 'vence_en'] as const).map((c): [Tabla, string] => ['enlaces_acceso', c]),
    ];

    it.each(UPDATE_FUERA)('UPDATE de %s.%s → 42501', async (tabla, columna) => {
      expect(await codigoGlobal(actualizarColumna(tabla, columna))).toBe('42501');
    });

    const INSERT_FUERA: [keyof typeof BASE_DE_INSERT, string][] = [
      ...(['id', 'hash_contrasena', 'estado'] as const).map((c): [keyof typeof BASE_DE_INSERT, string] => ['usuarios', c]),
      ['sesiones', 'id'],
      ['enlaces_acceso', 'id'],
    ];

    it.each(INSERT_FUERA)('INSERT en %s con la columna %s → 42501', async (tabla, columna) => {
      expect(await sqlstateDe(enAcceso(global(), (tx) => tx.execute(insertarConColumna(tabla, columna))))).toBe('42501');
    });

    it.each(DEL_ACCESO.concat('tiendas'))('TRUNCATE de %s → 42501', async (tabla) => {
      expect(await codigoGlobal(sql.raw(`TRUNCATE public.${tabla}`))).toBe('42501');
    });

    it.each(['usuarios', 'tiendas'] as const)('DELETE de %s → 42501', async (tabla) => {
      expect(await codigoGlobal(sql.raw(`DELETE FROM public.${tabla} WHERE false`))).toBe('42501');
    });

    it('tiendas: INSERT y UPDATE → 42501', async () => {
      expect(await codigoGlobal(sql.raw("INSERT INTO public.tiendas (id, nombre, estado) VALUES (gen_random_uuid(), 'Otra', 'activa')"))).toBe('42501');
      expect(await codigoGlobal(sql.raw("UPDATE public.tiendas SET estado = 'suspendida'"))).toBe('42501');
    });

    it.each(['nombre', 'creada_en', '*'])('tiendas: SELECT de %s → 42501', async (columna) => {
      expect(await codigoGlobal(sql.raw(`SELECT ${columna} FROM public.tiendas`))).toBe('42501');
    });

    it('notas_prueba (una tabla de tienda): ni leerla → 42501', async () => {
      expect(await codigoGlobal(sql.raw('SELECT id FROM public.notas_prueba'))).toBe('42501');
    });

    it('el UUID nulo del alcance global no abre nada de tienda: enTienda con él sigue sin ver usuarios', async () => {
      const f = await enTienda(crearContextoTienda('00000000-0000-0000-0000-000000000000'), (tx) =>
        filas(tx, sql`SELECT id::text FROM public.usuarios`),
      );
      expect(f).toEqual([]);
    });
  });

  describe('app_tienda, app_plataforma y app_publico (CA-18)', () => {
    const LECTURAS_DE_MAS = ['celular', 'hash_contrasena', 'creado_en', 'actualizado_en', '*'];

    it.each(LECTURAS_DE_MAS)('enTienda(T1): SELECT %s de usuarios → 42501 (el hash y el celular no se leen)', async (columna) => {
      expect(await sqlstateDe(enTienda(crearContextoTienda(T1.id), (tx) => tx.execute(sql.raw(`SELECT ${columna} FROM public.usuarios`))))).toBe('42501');
    });

    it.each(LECTURAS_DE_MAS)('enPlataforma: SELECT %s de usuarios → 42501', async (columna) => {
      expect(
        await sqlstateDe(enPlataforma(crearContextoPlataforma('pruebas-db'), (tx) => tx.execute(sql.raw(`SELECT ${columna} FROM public.usuarios`)))),
      ).toBe('42501');
    });

    it.each(['sesiones', 'intentos_ingreso', 'enlaces_acceso'])('enTienda(T1) y enPlataforma: SELECT de %s → 42501', async (tabla) => {
      const consulta = sql.raw(`SELECT * FROM public.${tabla}`);
      expect(await sqlstateDe(enTienda(crearContextoTienda(T1.id), (tx) => tx.execute(consulta)))).toBe('42501');
      expect(await sqlstateDe(enPlataforma(crearContextoPlataforma('pruebas-db'), (tx) => tx.execute(consulta)))).toBe('42501');
    });

    it('enTienda y enPlataforma no escriben usuarios', async () => {
      const tocar = [
        sql.raw(`UPDATE public.usuarios SET estado = 'suspendido' WHERE id = '${BETO.id}'`),
        sql.raw(`DELETE FROM public.usuarios WHERE id = '${BETO.id}'`),
        sql.raw(`INSERT INTO public.usuarios (tienda_id, rol, nombre, celular) VALUES ('${T1.id}', 'vendedor', 'Gus', '${CELULAR_LIBRE}')`),
      ];
      for (const s of tocar) {
        expect(await sqlstateDe(enTienda(crearContextoTienda(T1.id), (tx) => tx.execute(s)))).toBe('42501');
        expect(await sqlstateDe(enPlataforma(crearContextoPlataforma('pruebas-db'), (tx) => tx.execute(s)))).toBe('42501');
      }
    });

    it.each(DEL_ACCESO)('enPublico: SELECT de %s → 42501 (app_publico no lee nada de esto)', async (tabla) => {
      expect(await sqlstateDe(enPublico((tx) => tx.execute(sql.raw(`SELECT * FROM public.${tabla}`))))).toBe('42501');
    });

    it('la clave de intentos sembrada solo la lee app_acceso (control)', async () => {
      const f = await enAcceso(global(), (tx) =>
        filas(tx, sql`SELECT fallos FROM public.intentos_ingreso WHERE clave = decode(${CLAVE_INTENTOS}, 'hex')`),
      );
      expect(f).toEqual([{ fallos: 3 }]);
    });

    it('en alcance de tienda, la tienda del contexto no abre intentos ni tiendas (solo alcance global)', async () => {
      const f = await enAcceso(deTienda(T1.id), async (tx) => ({
        intentos: await filas(tx, sql`SELECT fallos FROM public.intentos_ingreso`),
        tiendas: await filas(tx, sql`SELECT id::text FROM public.tiendas`),
      }));
      expect(f).toEqual({ intentos: [], tiendas: [] });
    });
  });
});
