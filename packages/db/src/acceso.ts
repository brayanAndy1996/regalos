// Tablas globales del acceso (spec 005, plan «Contratos»). Las políticas, `FORCE ROW LEVEL SECURITY` y los
// permisos de `app_acceso` van en SQL a mano (migración 0003, ADR 0020); aquí solo la forma de las tablas.
import { sql } from 'drizzle-orm';
import { check, customType, index, integer, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { tablaGlobal } from './tablas.js';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' });

const marca = (nombre: string) => timestamp(nombre, { withTimezone: true });

const ROLES_DE_TIENDA = sql`('dueno', 'vendedor')`;
const ROLES_DE_PLATAFORMA = sql`('administrador', 'operador', 'repartidor')`;

/** Usuarios (UUID v7; el hash de la contraseña es nulo hasta usar el enlace de activación). */
export const usuarios = tablaGlobal(
  'usuarios',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    tienda_id: uuid('tienda_id'),
    rol: text('rol', { enum: ['dueno', 'vendedor', 'administrador', 'operador', 'repartidor'] }).notNull(),
    nombre: text('nombre').notNull(),
    celular: text('celular').notNull(),
    hash_contrasena: text('hash_contrasena'),
    estado: text('estado', { enum: ['activo', 'suspendido', 'eliminado'] }).notNull().default('activo'),
    creado_en: marca('creado_en').notNull(),
    actualizado_en: marca('actualizado_en').notNull(),
  },
  (t) => [
    check('usuarios_estado_check', sql`${t.estado} IN ('activo', 'suspendido', 'eliminado')`),
    check(
      'usuarios_rol_tienda_check',
      sql`(${t.rol} IN ${ROLES_DE_TIENDA} AND ${t.tienda_id} IS NOT NULL) OR (${t.rol} IN ${ROLES_DE_PLATAFORMA} AND ${t.tienda_id} IS NULL)`,
    ),
    // Cupo de RF-002 garantizado por la base: un dueño y un vendedor por tienda; un suspendido ocupa cupo.
    uniqueIndex('usuarios_tienda_rol_uq')
      .on(t.tienda_id, t.rol)
      .where(sql`${t.estado} <> 'eliminado' AND ${t.tienda_id} IS NOT NULL`),
    uniqueIndex('usuarios_celular_uq')
      .on(t.celular)
      .where(sql`${t.estado} <> 'eliminado'`),
  ],
);

/** Sesiones: solo el SHA-256 del token (ADR 0011). */
export const sesiones = tablaGlobal(
  'sesiones',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    usuario_id: uuid('usuario_id')
      .notNull()
      .references(() => usuarios.id),
    token_hash: bytea('token_hash').notNull(),
    creada_en: marca('creada_en').notNull(),
    ultimo_uso_en: marca('ultimo_uso_en').notNull(),
    vence_inactividad_en: marca('vence_inactividad_en').notNull(),
    vence_en: marca('vence_en').notNull(),
  },
  (t) => [
    uniqueIndex('sesiones_token_hash_uq').on(t.token_hash),
    index('sesiones_usuario_id_idx').on(t.usuario_id),
    check('sesiones_vence_check', sql`${t.vence_inactividad_en} <= ${t.vence_en}`),
  ],
);

/** Intentos de ingreso por clave (SHA-256 de `celular:+519…` o `ip:<ip>`; PA-3). */
export const intentos_ingreso = tablaGlobal('intentos_ingreso', {
  clave: bytea('clave').primaryKey(),
  fallos: integer('fallos').notNull(),
  ventana_desde: marca('ventana_desde').notNull(),
  bloqueado_hasta: marca('bloqueado_hasta'),
});

/** Enlaces de un solo uso para activar la cuenta o restablecer la contraseña (24 h; solo su hash). */
export const enlaces_acceso = tablaGlobal(
  'enlaces_acceso',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    usuario_id: uuid('usuario_id')
      .notNull()
      .references(() => usuarios.id),
    token_hash: bytea('token_hash').notNull(),
    tipo: text('tipo', { enum: ['activacion', 'restablecimiento'] }).notNull(),
    creado_en: marca('creado_en').notNull(),
    vence_en: marca('vence_en').notNull(),
  },
  (t) => [
    uniqueIndex('enlaces_acceso_token_hash_uq').on(t.token_hash),
    index('enlaces_acceso_usuario_id_idx').on(t.usuario_id),
    check('enlaces_acceso_tipo_check', sql`${t.tipo} IN ('activacion', 'restablecimiento')`),
  ],
);
