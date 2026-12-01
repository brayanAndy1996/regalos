// Spec 005 · T5 · Políticas de `app_acceso` y lectura de `usuarios` por los demás roles (ADR 0020, «Políticas»; CA-14,
// CA-16 y CA-18 a nivel de base). Alcance global: ve todo. Alcance de tienda: solo a su vendedor, nunca a su dueño,
// ni a otra tienda ni a la plataforma. Datos inventados (Ley 29733): T1, T2 y los seis usuarios de la spec.
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
  contextoAccesoDeTienda,
  crearContextoAccesoGlobal,
  crearContextoPlataforma,
  crearContextoTienda,
  enAcceso,
  enPlataforma,
  enTienda,
} from '../src/index.js';
import { T1, T2, hayBase } from './arnes/index.js';
import {
  AHORA,
  ANA,
  BETO,
  CARLA,
  CELULAR_LIBRE,
  CLAVE_INTENTOS,
  DANTE,
  ELSA,
  FITO,
  contar,
  ejecutarComoAdmin,
  filasComoAdmin,
  sha256Hex,
  sqlstateDe,
  tokenDeEnlace,
  tokenDeSesion,
  usarBaseAcceso,
} from './acceso-ayuda.js';
import { afectadas, filas } from './ayuda.js';

const conBase = await hayBase();

const global = () => crearContextoAccesoGlobal();
const deTienda = (id: string) => contextoAccesoDeTienda(crearContextoTienda(id));
const ahora = AHORA.toISOString();
const hashDe = (texto: string) => sha256Hex(texto);

const NOMBRES = (usuarios: { nombre: string }[]) => usuarios.map((u) => u.nombre).sort();

describe.skipIf(!conBase)('políticas de app_acceso (Postgres real)', () => {
  usarBaseAcceso();

  describe('alcance global', () => {
    it('lee los seis usuarios, las cuatro sesiones, los dos enlaces, los intentos y las dos tiendas', async () => {
      const v = await enAcceso(global(), async (tx) => ({
        usuarios: await filas<{ nombre: string }>(tx, sql`SELECT nombre FROM public.usuarios`),
        sesiones: await filas(tx, sql`SELECT id FROM public.sesiones`),
        enlaces: await filas(tx, sql`SELECT id FROM public.enlaces_acceso`),
        intentos: await filas(tx, sql`SELECT fallos FROM public.intentos_ingreso`),
        tiendas: await filas(tx, sql`SELECT id FROM public.tiendas`),
      }));
      expect(NOMBRES(v.usuarios)).toEqual([ANA, BETO, CARLA, DANTE, ELSA, FITO].map((u) => u.nombre).sort());
      expect([v.sesiones.length, v.enlaces.length, v.intentos.length, v.tiendas.length]).toEqual([4, 2, 1, 2]);
    });

    it('escribe a cualquier usuario: suspende a Beto (T1) y a Carla (T2) y borra sesiones de ambas tiendas', async () => {
      const n = await enAcceso(global(), async (tx) => ({
        beto: await afectadas(tx, sql`UPDATE public.usuarios SET estado = 'suspendido', actualizado_en = ${ahora}::timestamptz WHERE id = ${BETO.id}`),
        carla: await afectadas(tx, sql`UPDATE public.usuarios SET estado = 'suspendido', actualizado_en = ${ahora}::timestamptz WHERE id = ${CARLA.id}`),
        sesiones: await afectadas(tx, sql`DELETE FROM public.sesiones WHERE usuario_id IN (${BETO.id}, ${CARLA.id})`),
      }));
      expect(n).toEqual({ beto: 1, carla: 1, sesiones: 2 });
    });

    it('crea un administrador (sin tienda) y un dueño de otra tienda', async () => {
      await enAcceso(global(), async (tx) => {
        await tx.execute(sql`INSERT INTO public.usuarios (tienda_id, rol, nombre, celular, creado_en, actualizado_en) VALUES (NULL, 'administrador', 'Gus Inventado', ${CELULAR_LIBRE}, ${ahora}::timestamptz, ${ahora}::timestamptz)`);
      });
      expect(await contar('usuarios', "rol = 'administrador'")).toBe(2);
    });
  });

  describe('alcance de tienda (el dueño sobre su vendedor)', () => {
    it('usuarios: lee solo los de su tienda (Ana y Beto), ni T2 ni plataforma', async () => {
      const t1 = await enAcceso(deTienda(T1.id), (tx) => filas<{ nombre: string }>(tx, sql`SELECT nombre FROM public.usuarios`));
      expect(NOMBRES(t1)).toEqual([ANA.nombre, BETO.nombre]);
      const t2 = await enAcceso(deTienda(T2.id), (tx) => filas<{ nombre: string }>(tx, sql`SELECT nombre FROM public.usuarios`));
      expect(NOMBRES(t2)).toEqual([CARLA.nombre]);
    });

    it('una tienda inexistente no ve ningún usuario', async () => {
      const f = await enAcceso(deTienda('0192f0a0-0000-7000-8000-000000000099'), (tx) => filas(tx, sql`SELECT id FROM public.usuarios`));
      expect(f).toEqual([]);
    });

    it('sesiones y enlaces: solo los de su vendedor (no los suyos ni los de otra tienda)', async () => {
      const v = await enAcceso(deTienda(T1.id), async (tx) => ({
        sesiones: await filas<{ usuario_id: string }>(tx, sql`SELECT usuario_id::text FROM public.sesiones`),
        enlaces: await filas<{ usuario_id: string }>(tx, sql`SELECT usuario_id::text FROM public.enlaces_acceso`),
      }));
      expect(v.sesiones).toEqual([{ usuario_id: BETO.id }]);
      expect(v.enlaces).toEqual([{ usuario_id: BETO.id }]);
    });

    it('CA-16 a nivel de base: T2 busca a Beto por id → 0 filas, y no lee sus sesiones ni sus enlaces', async () => {
      const v = await enAcceso(deTienda(T2.id), async (tx) => ({
        usuario: await filas(tx, sql`SELECT id FROM public.usuarios WHERE id = ${BETO.id}`),
        sesiones: await filas(tx, sql`SELECT id FROM public.sesiones WHERE usuario_id = ${BETO.id}`),
        enlaces: await filas(tx, sql`SELECT id FROM public.enlaces_acceso WHERE usuario_id = ${BETO.id}`),
      }));
      expect(v).toEqual({ usuario: [], sesiones: [], enlaces: [] });
    });

    it('suspende a su vendedor y le borra las sesiones y enlaces en la misma transacción', async () => {
      const n = await enAcceso(deTienda(T1.id), async (tx) => ({
        usuario: await afectadas(tx, sql`UPDATE public.usuarios SET estado = 'suspendido', actualizado_en = ${ahora}::timestamptz WHERE id = ${BETO.id}`),
        sesiones: await afectadas(tx, sql`DELETE FROM public.sesiones WHERE usuario_id = ${BETO.id}`),
        enlaces: await afectadas(tx, sql`DELETE FROM public.enlaces_acceso WHERE usuario_id = ${BETO.id}`),
      }));
      expect(n).toEqual({ usuario: 1, sesiones: 1, enlaces: 1 });
      expect(await contar('usuarios', "estado = 'suspendido'")).toBe(1);
      expect(await contar('sesiones')).toBe(3);
    });

    it('cambia la contraseña de su vendedor (hash_contrasena) y lo elimina', async () => {
      const n = await enAcceso(deTienda(T1.id), async (tx) => ({
        hash: await afectadas(tx, sql`UPDATE public.usuarios SET hash_contrasena = 'hash-nuevo' WHERE id = ${BETO.id}`),
        elimina: await afectadas(tx, sql`UPDATE public.usuarios SET estado = 'eliminado' WHERE id = ${BETO.id}`),
      }));
      expect(n).toEqual({ hash: 1, elimina: 1 });
    });

    it('no modifica a su propio dueño: UPDATE sobre Ana → 0 filas y Ana intacta', async () => {
      const n = await enAcceso(deTienda(T1.id), (tx) =>
        afectadas(tx, sql`UPDATE public.usuarios SET estado = 'suspendido' WHERE id = ${ANA.id}`),
      );
      expect(n).toBe(0);
      expect(await contar('usuarios', `id = '${ANA.id}' AND estado = 'activo'`)).toBe(1);
    });

    it.each([
      ['Carla (dueña de T2)', CARLA],
      ['Dante (administrador)', DANTE],
      ['Elsa (operador)', ELSA],
      ['Fito (repartidor)', FITO],
    ])('no modifica a %s: UPDATE → 0 filas, usuario intacto', async (_nombre, otro) => {
      const n = await enAcceso(deTienda(T1.id), (tx) =>
        afectadas(tx, sql`UPDATE public.usuarios SET estado = 'eliminado', hash_contrasena = 'hash-ajeno' WHERE id = ${otro.id}`),
      );
      expect(n).toBe(0);
      expect(await contar('usuarios', `id = '${otro.id}' AND estado = 'activo' AND hash_contrasena <> 'hash-ajeno'`)).toBe(1);
    });

    it('UPDATE sin filtro solo alcanza a su vendedor', async () => {
      const n = await enAcceso(deTienda(T1.id), (tx) => afectadas(tx, sql`UPDATE public.usuarios SET estado = 'suspendido'`));
      expect(n).toBe(1);
      expect(await contar('usuarios', "estado = 'suspendido'")).toBe(1);
      expect(await contar('usuarios', `id = '${BETO.id}' AND estado = 'suspendido'`)).toBe(1);
    });

    it('sesiones: no borra ni cambia las de Ana ni las de Carla (0 filas)', async () => {
      const n = await enAcceso(deTienda(T1.id), async (tx) => ({
        borra: await afectadas(tx, sql`DELETE FROM public.sesiones WHERE usuario_id IN (${ANA.id}, ${CARLA.id}, ${DANTE.id})`),
        cambia: await afectadas(
          tx,
          sql`UPDATE public.sesiones SET ultimo_uso_en = ${ahora}::timestamptz WHERE usuario_id IN (${ANA.id}, ${CARLA.id})`,
        ),
      }));
      expect(n).toEqual({ borra: 0, cambia: 0 });
      expect(await contar('sesiones')).toBe(4);
    });

    it('enlaces: no borra los de Carla (0 filas) y sí los de su vendedor', async () => {
      const n = await enAcceso(deTienda(T1.id), async (tx) => ({
        carla: await afectadas(tx, sql`DELETE FROM public.enlaces_acceso WHERE token_hash = decode(${hashDe(tokenDeEnlace(CARLA))}, 'hex')`),
        beto: await afectadas(tx, sql`DELETE FROM public.enlaces_acceso WHERE token_hash = decode(${hashDe(tokenDeEnlace(BETO))}, 'hex')`),
      }));
      expect(n).toEqual({ carla: 0, beto: 1 });
    });

    it('INSERT de un vendedor de su tienda → permitido cuando el cupo está libre (Beto eliminado)', async () => {
      await ejecutarComoAdmin("UPDATE public.usuarios SET estado = 'eliminado' WHERE id = $1", [BETO.id]);
      const n = await enAcceso(deTienda(T1.id), (tx) =>
        afectadas(tx, sql`INSERT INTO public.usuarios (tienda_id, rol, nombre, celular, creado_en, actualizado_en) VALUES (${T1.id}, 'vendedor', 'Gus Inventado', ${CELULAR_LIBRE}, ${ahora}::timestamptz, ${ahora}::timestamptz)`),
      );
      expect(n).toBe(1);
    });

    it.each([
      ['otro dueño de su tienda', `'${T1.id}'`, "'dueno'"],
      ['un vendedor de otra tienda', `'${T2.id}'`, "'vendedor'"],
      ['un dueño de otra tienda', `'${T2.id}'`, "'dueno'"],
      ['un administrador', 'NULL', "'administrador'"],
      ['un operador', 'NULL', "'operador'"],
    ])('INSERT de %s → 42501 y nada creado', async (_nombre, tienda, rol) => {
      const antes = await contar('usuarios');
      const codigo = await sqlstateDe(
        enAcceso(deTienda(T1.id), (tx) =>
          tx.execute(sql.raw(`INSERT INTO public.usuarios (tienda_id, rol, nombre, celular, creado_en, actualizado_en) VALUES (${tienda}, ${rol}, 'Gus Inventado', '${CELULAR_LIBRE}', '${ahora}', '${ahora}')`)),
        ),
      );
      expect(codigo).toBe('42501');
      expect(await contar('usuarios')).toBe(antes);
    });

    it('sesiones: INSERT para su vendedor sí; para Ana, Carla o un administrador → 42501', async () => {
      const insertar = (usuarioId: string, token: string) =>
        enAcceso(deTienda(T1.id), (tx) =>
          tx.execute(
            sql`INSERT INTO public.sesiones (usuario_id, token_hash, creada_en, ultimo_uso_en, vence_inactividad_en, vence_en)
                VALUES (${usuarioId}, decode(${hashDe(token)}, 'hex'), ${ahora}::timestamptz, ${ahora}::timestamptz,
                        ${ahora}::timestamptz + interval '30 days', ${ahora}::timestamptz + interval '90 days')`,
          ),
        );
      await expect(insertar(BETO.id, 'sesion-nueva-de-beto')).resolves.toBeDefined();
      for (const otro of [ANA, CARLA, DANTE]) {
        expect(await sqlstateDe(insertar(otro.id, `sesion-nueva-de-${otro.nombre}`)), otro.nombre).toBe('42501');
      }
    });

    it('enlaces: INSERT para su vendedor sí; para Ana o Carla → 42501', async () => {
      const insertar = (usuarioId: string, token: string) =>
        enAcceso(deTienda(T1.id), (tx) =>
          tx.execute(
            sql`INSERT INTO public.enlaces_acceso (usuario_id, token_hash, tipo, creado_en, vence_en)
                VALUES (${usuarioId}, decode(${hashDe(token)}, 'hex'), 'restablecimiento', ${ahora}::timestamptz, ${ahora}::timestamptz + interval '24 hours')`,
          ),
        );
      await expect(insertar(BETO.id, 'enlace-nuevo-de-beto')).resolves.toBeDefined();
      for (const otro of [ANA, CARLA]) {
        expect(await sqlstateDe(insertar(otro.id, `enlace-nuevo-de-${otro.nombre}`)), otro.nombre).toBe('42501');
      }
    });

    it('intentos_ingreso: no lee ni escribe (solo alcance global)', async () => {
      const claveNueva = hashDe('celular:+51987654398');
      const codigo = await sqlstateDe(
        enAcceso(deTienda(T1.id), (tx) =>
          tx.execute(sql`INSERT INTO public.intentos_ingreso (clave, fallos, ventana_desde) VALUES (decode(${claveNueva}, 'hex'), 1, ${ahora}::timestamptz)`),
        ),
      );
      expect(codigo).toBe('42501');
      const n = await enAcceso(deTienda(T1.id), async (tx) => ({
        lee: await filas(tx, sql`SELECT fallos FROM public.intentos_ingreso`),
        borra: await afectadas(tx, sql`DELETE FROM public.intentos_ingreso WHERE clave = decode(${CLAVE_INTENTOS}, 'hex')`),
      }));
      expect(n).toEqual({ lee: [], borra: 0 });
      expect(await contar('intentos_ingreso')).toBe(1);
    });

    it('tiendas: no lee ninguna fila (solo alcance global)', async () => {
      expect(await enAcceso(deTienda(T1.id), (tx) => filas(tx, sql`SELECT id::text, estado FROM public.tiendas`))).toEqual([]);
    });

    it('la tienda sale del contexto, no de la consulta: pedir T2 con el contexto de T1 no trae nada de T2', async () => {
      const f = await enAcceso(deTienda(T1.id), (tx) =>
        filas(tx, sql`SELECT id FROM public.usuarios WHERE tienda_id = ${T2.id} OR rol = 'administrador'`),
      );
      expect(f).toEqual([]);
    });
  });

  describe('lectura de `usuarios` por los demás roles (CA-18)', () => {
    const COLUMNAS_LEGIBLES = sql`SELECT nombre, rol, estado FROM public.usuarios`;

    it('enTienda(T1) lee solo usuarios de T1: Ana y Beto (ni T2 ni plataforma)', async () => {
      const f = await enTienda(crearContextoTienda(T1.id), (tx) => filas<{ nombre: string }>(tx, COLUMNAS_LEGIBLES));
      expect(NOMBRES(f)).toEqual([ANA.nombre, BETO.nombre]);
    });

    it('enTienda(T2) lee solo a Carla', async () => {
      const f = await enTienda(crearContextoTienda(T2.id), (tx) => filas<{ nombre: string }>(tx, COLUMNAS_LEGIBLES));
      expect(NOMBRES(f)).toEqual([CARLA.nombre]);
    });

    it('enTienda de una tienda inexistente no lee ninguno', async () => {
      const f = await enTienda(crearContextoTienda('0192f0a0-0000-7000-8000-000000000099'), (tx) => filas(tx, COLUMNAS_LEGIBLES));
      expect(f).toEqual([]);
    });

    it('enTienda(T1) busca por id a Carla o a Dante → 0 filas', async () => {
      const f = await enTienda(crearContextoTienda(T1.id), (tx) =>
        filas(tx, sql`SELECT id FROM public.usuarios WHERE id IN (${CARLA.id}, ${DANTE.id})`),
      );
      expect(f).toEqual([]);
    });

    it('enPlataforma lee a los seis (id, tienda_id, rol, nombre, estado)', async () => {
      const f = await enPlataforma(crearContextoPlataforma('pruebas-db'), (tx) =>
        filas<{ nombre: string }>(tx, sql`SELECT id, tienda_id, rol, nombre, estado FROM public.usuarios`),
      );
      expect(NOMBRES(f)).toEqual([ANA, BETO, CARLA, DANTE, ELSA, FITO].map((u) => u.nombre).sort());
    });
  });

  describe('catálogo de políticas de las tablas del acceso', () => {
    interface Politica {
      tabla: string;
      nombre: string;
      permisiva: string;
      roles: string[];
      orden: string;
      usando: string | null;
      con_check: string | null;
    }
    const politicas = () =>
      filasComoAdmin<Politica>(
        `SELECT tablename AS tabla, policyname AS nombre, permissive AS permisiva, roles::text[] AS roles, cmd AS orden,
                qual AS usando, with_check AS con_check
           FROM pg_policies WHERE schemaname = 'public' AND tablename = ANY($1) ORDER BY tablename, policyname`,
        [['usuarios', 'sesiones', 'intentos_ingreso', 'enlaces_acceso']],
      );

    it('cada tabla tiene RLS habilitada y forzada', async () => {
      const f = await filasComoAdmin<{ tabla: string; rls: boolean; forzada: boolean }>(
        `SELECT relname AS tabla, relrowsecurity AS rls, relforcerowsecurity AS forzada FROM pg_class
          WHERE relnamespace = 'public'::regnamespace AND relname = ANY($1) ORDER BY relname`,
        [['usuarios', 'sesiones', 'intentos_ingreso', 'enlaces_acceso']],
      );
      expect(f).toEqual(['enlaces_acceso', 'intentos_ingreso', 'sesiones', 'usuarios'].map((tabla) => ({ tabla, rls: true, forzada: true })));
    });

    it('sesiones, intentos y enlaces: toda política es de app_acceso (ni app_tienda, app_plataforma, app_publico ni PUBLIC)', async () => {
      const ajenas = (await politicas()).filter((p) => p.tabla !== 'usuarios' && !(p.roles.length === 1 && p.roles[0] === 'app_acceso'));
      expect(ajenas.map((p) => `${p.tabla}.${p.nombre}: ${p.roles.join(',')}`)).toEqual([]);
    });

    it('usuarios: sus políticas son solo de app_acceso, app_tienda y app_plataforma, todas permisivas', async () => {
      const deUsuarios = (await politicas()).filter((p) => p.tabla === 'usuarios');
      expect(deUsuarios.length).toBeGreaterThan(0);
      for (const p of deUsuarios) {
        expect(p.permisiva, p.nombre).toBe('PERMISSIVE');
        for (const rol of p.roles) expect(['app_acceso', 'app_tienda', 'app_plataforma'], `${p.nombre}: ${rol}`).toContain(rol);
      }
    });

    it('cada tabla del acceso tiene política de app_acceso, y las de alcance global dependen de app.ambito', async () => {
      const todas = await politicas();
      for (const tabla of ['usuarios', 'sesiones', 'intentos_ingreso', 'enlaces_acceso']) {
        const deAcceso = todas.filter((p) => p.tabla === tabla && p.roles.includes('app_acceso'));
        expect(deAcceso.length, `${tabla}: sin política de app_acceso`).toBeGreaterThan(0);
        expect(
          deAcceso.some((p) => /'acceso'/.test(`${p.usando ?? ''} ${p.con_check ?? ''}`)),
          `${tabla}: ninguna política del alcance global (app.ambito = 'acceso')`,
        ).toBe(true);
      }
      for (const tabla of ['usuarios', 'sesiones', 'enlaces_acceso']) {
        const deTiendaPolitica = todas.filter((p) => p.tabla === tabla && p.roles.includes('app_acceso') && /acceso-tienda/.test(`${p.usando ?? ''} ${p.con_check ?? ''}`));
        expect(deTiendaPolitica.length, `${tabla}: sin política del alcance de tienda`).toBeGreaterThan(0);
      }
      const intentosTienda = todas.filter((p) => p.tabla === 'intentos_ingreso' && /acceso-tienda/.test(`${p.usando ?? ''} ${p.con_check ?? ''}`));
      expect(intentosTienda, 'intentos_ingreso es solo del alcance global').toEqual([]);
    });

    it('ninguna política usa `current_setting(…, true)` (missing_ok): sin parámetro, la consulta falla', async () => {
      const conOmision = (await politicas()).filter((p) => /current_setting\([^)]*,\s*true\s*\)/i.test(`${p.usando ?? ''} ${p.con_check ?? ''}`));
      expect(conOmision.map((p) => `${p.tabla}.${p.nombre}`)).toEqual([]);
    });

    it('las políticas de tienda sobre usuarios, sesiones y enlaces escritas por app_acceso piden rol = vendedor', async () => {
      const deEscritura = (await politicas()).filter(
        (p) => ['usuarios', 'sesiones', 'enlaces_acceso'].includes(p.tabla) && p.roles.includes('app_acceso') && /acceso-tienda/.test(`${p.usando ?? ''} ${p.con_check ?? ''}`) && p.orden !== 'SELECT',
      );
      expect(deEscritura.length).toBeGreaterThan(0);
      for (const p of deEscritura) {
        expect(`${p.usando ?? ''} ${p.con_check ?? ''}`, `${p.tabla}.${p.nombre}`).toMatch(/vendedor/);
      }
    });
  });

  describe('CA-4 a nivel de base: el token no se guarda', () => {
    it('ninguna columna de ninguna tabla del acceso contiene el token de una sesión ni el de un enlace', async () => {
      const token = tokenDeSesion(ANA);
      const f = await filasComoAdmin<{ tabla: string; fila: string }>(
        `SELECT 'sesiones' AS tabla, s::text AS fila FROM public.sesiones s
          UNION ALL SELECT 'usuarios', u::text FROM public.usuarios u
          UNION ALL SELECT 'enlaces_acceso', e::text FROM public.enlaces_acceso e
          UNION ALL SELECT 'intentos_ingreso', i::text FROM public.intentos_ingreso i`,
      );
      expect(f.length).toBeGreaterThan(0);
      expect(f.filter((r) => r.fila.includes(token) || r.fila.includes(tokenDeEnlace(ANA)))).toEqual([]);
    });
  });
});
