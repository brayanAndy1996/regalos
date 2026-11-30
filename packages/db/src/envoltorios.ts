import { drizzle } from 'drizzle-orm/node-postgres';
import type pg from 'pg';
import { poolPrivado, type Tx } from './conexion.js';
import {
  ContextoAlterado,
  TransaccionTerminada,
  comprobarPlataforma,
  tiendaDe,
  type ContextoPlataforma,
  type ContextoTienda,
} from './contexto.js';

// Único archivo que usa `SET LOCAL ROLE` y `set_config` (ADR 0019).

type Rol = 'app_tienda' | 'app_plataforma' | 'app_publico';
type Ambito = 'tienda' | 'plataforma' | 'publico';

/** El rol va como literal fijo de una lista cerrada: nunca se arma con texto de afuera. */
const CAMBIAR_ROL: Record<Rol, string> = {
  app_tienda: 'SET LOCAL ROLE app_tienda',
  app_plataforma: 'SET LOCAL ROLE app_plataforma',
  app_publico: 'SET LOCAL ROLE app_publico',
};

const FIJAR_SESION = "SELECT set_config('app.ambito', $1, true), set_config('app.tienda_id', $2, true)";

const LEER_SESION = `SELECT current_user::text AS rol,
                            coalesce(current_setting('app.tienda_id', true), '') AS tienda,
                            coalesce(current_setting('app.ambito', true), '') AS ambito,
                            session_user::text AS sesion`;

interface Sesion {
  rol: string;
  tienda: string;
  ambito: string;
  sesion: string;
}

type Estado = 'abierto' | 'comprobando' | 'confirmar' | 'revertir' | 'cerrado';

/**
 * Cliente que Drizzle ve en lugar de la conexión del pool. Mientras corre la función deja pasar
 * todo; después solo el `commit` o `rollback` del propio Drizzle; al terminar, nada: un `tx` que se
 * escapa lanza `TransaccionTerminada` sin tocar la conexión, que ya volvió al pool.
 * El estado lo lee de `envolver` y no tiene setter: desde afuera no se puede reabrir.
 * (El nombre no puede llevar «Pool»: Drizzle lo trataría como un pool.)
 */
class ClienteProtegido {
  readonly #cliente: pg.PoolClient;
  readonly #estado: () => Estado;
  #nombradas = false;

  constructor(cliente: pg.PoolClient, estado: () => Estado) {
    this.#cliente = cliente;
    this.#estado = estado;
  }

  /** `true` si alguna consulta usó una sentencia preparada con nombre (pg la recuerda por conexión). */
  get usoNombradas(): boolean {
    return this.#nombradas;
  }

  query(config: unknown, valores?: unknown): Promise<unknown> {
    const texto = typeof config === 'string' ? config : (config as { text?: unknown } | null)?.text;
    if (!permite(this.#estado(), texto)) return Promise.reject(new TransaccionTerminada('la transacción del envoltorio ya terminó'));
    if ((config as { name?: unknown } | null)?.name) this.#nombradas = true;
    const consulta = (this.#cliente.query as (c: unknown, v?: unknown) => Promise<unknown>).call(this.#cliente, config, valores);
    // Si el `rollback` falla, la conexión se destruye igual: así Drizzle relanza el error original.
    return texto === 'rollback' ? consulta.catch(() => ({ rows: [], rowCount: null })) : consulta;
  }
}

function permite(estado: Estado, texto: unknown): boolean {
  switch (estado) {
    case 'abierto':
      return true;
    case 'confirmar':
      return texto === 'commit' || texto === 'rollback';
    case 'revertir':
      return texto === 'rollback';
    default:
      return false;
  }
}

async function leerSesion(cliente: pg.PoolClient): Promise<Sesion | undefined> {
  const { rows } = await cliente.query<Sesion>(LEER_SESION);
  return rows[0];
}

/** Antes del COMMIT: el rol, la tienda y el ámbito siguen siendo los que fijó el envoltorio. */
async function comprobarSesion(cliente: pg.PoolClient, rol: Rol, ambito: Ambito, tienda: string): Promise<void> {
  const s = await leerSesion(cliente);
  if (!s || s.rol !== rol || s.tienda !== tienda || s.ambito !== ambito) {
    throw new ContextoAlterado('el rol o el contexto de la sesión cambiaron dentro del envoltorio');
  }
}

/**
 * Después del COMMIT: `DISCARD ALL` borra todo estado de sesión que deje la función (cursores `WITH HOLD`,
 * `SET` sin `LOCAL`, temporales, `LISTEN`, candados de aviso, sentencias preparadas) y luego se comprueba
 * que no quedan rol, tienda ni ámbito. Si algo falla, la conexión no vuelve al pool: se destruye.
 */
async function sesionLimpia(cliente: pg.PoolClient): Promise<boolean> {
  try {
    await cliente.query('DISCARD ALL');
    const s = await leerSesion(cliente);
    return s !== undefined && s.rol === s.sesion && s.tienda === '' && s.ambito === '';
  } catch {
    return false;
  }
}

function sinManejar(): void {
  /* el error de una conexión prestada llega a su consulta; sin esto tumbaría el proceso */
}

async function envolver<T>(rol: Rol, ambito: Ambito, tienda: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const cliente = await poolPrivado().connect();
  cliente.on('error', sinManejar);
  let estado: Estado = 'abierto';
  const protegido = new ClienteProtegido(cliente, () => estado);
  let limpia = false;
  try {
    const db = drizzle({ client: protegido as unknown as pg.Client });
    const resultado = await db.transaction(async (tx) => {
      await cliente.query(CAMBIAR_ROL[rol]);
      await cliente.query(FIJAR_SESION, [ambito, tienda]);
      try {
        const valor = await fn(tx);
        estado = 'comprobando';
        await comprobarSesion(cliente, rol, ambito, tienda);
        estado = 'confirmar';
        return valor;
      } catch (e) {
        estado = 'revertir';
        throw e;
      }
    });
    estado = 'cerrado';
    // `DISCARD ALL` borra también las sentencias con nombre que pg cree preparadas: esa conexión no se reutiliza.
    limpia = !protegido.usoNombradas && (await sesionLimpia(cliente));
    return resultado;
  } finally {
    estado = 'cerrado';
    cliente.off('error', sinManejar);
    // Con error (o con la sesión sucia) la conexión no vuelve al pool: se destruye.
    cliente.release(!limpia);
  }
}

export async function enTienda<T>(ctx: ContextoTienda, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const tienda = tiendaDe(ctx);
  return envolver('app_tienda', 'tienda', tienda, fn);
}

export async function enPlataforma<T>(ctx: ContextoPlataforma, fn: (tx: Tx) => Promise<T>): Promise<T> {
  comprobarPlataforma(ctx);
  return envolver('app_plataforma', 'plataforma', '', fn);
}

export async function enPublico<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return envolver('app_publico', 'publico', '', fn);
}
