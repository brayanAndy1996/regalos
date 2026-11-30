// Spec 004 · Arnés · Exige las migraciones reales y aplica la migración solo de prueba.
// Sin las reales (p. ej. sin `tiendas`) falla con «faltan migraciones» y la lista de lo que falta:
// el arnés nunca crea por su cuenta lo que deben crear las migraciones o `infra/`.
import { readFileSync } from 'node:fs';
import { conCliente } from './clientes.js';
import { comprobarConexion, comprobarDestino } from './guarda.js';
import { configPruebas } from './urls.js';

const DIARIO = new URL('../../migraciones/meta/_journal.json', import.meta.url);
const NOTAS_PRUEBA_SQL = new URL('../migraciones/0001_notas_prueba.sql', import.meta.url);

const ROLES = ['regalos_app', 'regalos_migrador', 'regalos_cola', 'app_tienda', 'app_publico', 'app_plataforma', 'app_acceso'];

const OBJETOS = [
  { nombre: 'tiendas', sql: "to_regclass('public.tiendas')" },
  { nombre: 'publico.tiendas_activas', sql: "to_regclass('publico.tiendas_activas')" },
  { nombre: 'esquema pgboss', sql: "to_regnamespace('pgboss')" },
];

export class FaltanMigraciones extends Error {
  readonly faltan: readonly string[];

  constructor(faltan: string[]) {
    super(
      `faltan migraciones en la base de pruebas: ${faltan.join(', ')}. ` +
        'Aplica las migraciones reales (pnpm --filter @regalos/db migrar) y los usuarios de infra/ antes de test:pg.',
    );
    this.name = 'FaltanMigraciones';
    this.faltan = faltan;
  }
}

interface Diario {
  entries: { tag: string; when: number }[];
}

/** Comprueba, como admin, que la base tiene todas las migraciones del diario de Drizzle y lo que crean. */
export async function comprobarMigraciones(urlAdmin: string): Promise<void> {
  const diario = JSON.parse(readFileSync(DIARIO, 'utf8')) as Diario;
  const faltan = await conCliente({ url: urlAdmin }, async (c) => {
    const lista: string[] = [];
    const { rows: tabla } = await c.query<{ existe: boolean }>(
      "SELECT to_regclass('drizzle.__drizzle_migrations') IS NOT NULL AS existe",
    );
    const aplicadas = new Set<number>();
    if (tabla[0]?.existe) {
      const { rows } = await c.query<{ created_at: string }>('SELECT created_at FROM drizzle.__drizzle_migrations');
      for (const r of rows) aplicadas.add(Number(r.created_at));
    }
    for (const e of diario.entries) if (!aplicadas.has(e.when)) lista.push(`migración ${e.tag}`);

    const { rows: objetos } = await c.query<Record<string, boolean>>(
      `SELECT ${OBJETOS.map((o, i) => `${o.sql} IS NOT NULL AS o${i}`).join(', ')}`,
    );
    OBJETOS.forEach((o, i) => {
      if (!objetos[0]?.[`o${i}`]) lista.push(o.nombre);
    });

    const { rows: roles } = await c.query<{ rolname: string }>('SELECT rolname FROM pg_roles WHERE rolname = ANY($1)', [ROLES]);
    const hay = new Set(roles.map((r) => r.rolname));
    for (const r of ROLES) if (!hay.has(r)) lista.push(`rol ${r}`);
    return lista;
  });
  if (faltan.length > 0) throw new FaltanMigraciones(faltan);
}

/** Comprueba que la app no es superusuario (RLS se aplicaría en vano) y que admin sí lo es (siembra y limpia). */
export async function comprobarUsuarios(urlApp: string, urlAdmin: string): Promise<void> {
  const esSuper = (url: string) =>
    conCliente({ url }, async (c) => {
      const { rows } = await c.query<{ rolsuper: boolean }>('SELECT rolsuper FROM pg_roles WHERE rolname = current_user');
      return rows[0]?.rolsuper === true;
    });
  if (await esSuper(urlApp)) throw new Error('arnés: DATABASE_URL no puede ser superusuario; debe ser regalos_app');
  if (!(await esSuper(urlAdmin))) throw new Error('arnés: DATABASE_URL_ADMIN debe ser el superusuario del contenedor');
}

/** Aplica `test/migraciones/0001_notas_prueba.sql` como regalos_migrador si la tabla aún no existe. */
export async function aplicarNotasPrueba(urlMigrador: string): Promise<void> {
  const operacion = 'aplicar la migración de prueba notas_prueba';
  comprobarDestino(operacion, configPruebas().entorno, urlMigrador, 'migrador');
  const sql = readFileSync(NOTAS_PRUEBA_SQL, 'utf8');
  await conCliente({ url: urlMigrador }, async (c) => {
    await comprobarConexion(operacion, c, 'migrador');
    const { rows } = await c.query<{ existe: boolean }>("SELECT to_regclass('public.notas_prueba') IS NOT NULL AS existe");
    if (rows[0]?.existe) return;
    await c.query('BEGIN');
    try {
      await c.query(sql);
      await c.query('COMMIT');
    } catch (e) {
      await c.query('ROLLBACK');
      throw e;
    }
  });
}
