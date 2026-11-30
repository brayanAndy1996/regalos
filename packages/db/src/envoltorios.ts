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

/** Además devuelve el inicio de la transacción (en segundos, sin depender de la zona): la identifica al cerrar. */
const FIJAR_SESION = `SELECT set_config('app.ambito', $1, true), set_config('app.tienda_id', $2, true),
                             extract(epoch FROM transaction_timestamp())::text AS inicio`;

const LEER_SESION = `SELECT current_user::text AS rol,
                            coalesce(current_setting('app.tienda_id', true), '') AS tienda,
                            coalesce(current_setting('app.ambito', true), '') AS ambito,
                            session_user::text AS sesion,
                            extract(epoch FROM transaction_timestamp())::text AS inicio`;

interface Sesion {
  rol: string;
  tienda: string;
  ambito: string;
  sesion: string;
  inicio: string;
}

type Estado = 'iniciar' | 'abierto' | 'comprobando' | 'confirmar' | 'revertir' | 'cerrado';

/** Separadores de SQL que Postgres salta antes de una palabra: espacios, comentarios y `;` vacíos. */
const SEPARADOR = /^(?:[\s;]+|--[^\n\r]*|\/\*)/;

/** Quita los separadores del comienzo; en Postgres los comentarios de bloque se anidan. */
function sinSeparadores(texto: string): string {
  let resto = texto;
  for (let m = SEPARADOR.exec(resto); m; m = SEPARADOR.exec(resto)) {
    if (m[0] !== '/*') {
      resto = resto.slice(m[0].length);
      continue;
    }
    let nivel = 0;
    let i = 0;
    do {
      if (resto.startsWith('/*', i)) {
        nivel += 1;
        i += 2;
      } else if (resto.startsWith('*/', i)) {
        nivel -= 1;
        i += 2;
      } else if (i >= resto.length) {
        return '';
      } else {
        i += 1;
      }
    } while (nivel > 0);
    resto = resto.slice(i);
  }
  return resto;
}

/** Las primeras palabras de la sentencia, en minúsculas. */
function palabras(texto: string, cuantas: number): string[] {
  const salida: string[] = [];
  let resto = texto;
  while (salida.length < cuantas) {
    const m = /^[a-z_]+/i.exec(sinSeparadores(resto));
    if (!m) break;
    salida.push(m[0].toLowerCase());
    resto = sinSeparadores(resto).slice(m[0].length);
  }
  return salida;
}

const TERMINAN_TRANSACCION = new Set(['begin', 'start', 'commit', 'end', 'abort', 'rollback', 'prepare']);

/**
 * `true` si la sentencia abre, confirma o revierte la transacción (o la prepara para dos fases). Los puntos de
 * guardado (`SAVEPOINT`, `RELEASE`, `ROLLBACK TO`) no terminan la transacción: se permiten. Cada consulta de la
 * función va por el protocolo extendido, que admite una sola sentencia, así que basta con mirar su comienzo; las
 * de `DO` y `CALL` no pueden terminar una transacción abierta con `BEGIN`.
 */
function controlaTransaccion(texto: string): boolean {
  const [primera, segunda, tercera] = palabras(texto, 3);
  if (primera === undefined || !TERMINAN_TRANSACCION.has(primera)) return false;
  if (primera === 'prepare') return segunda === 'transaction';
  if (primera !== 'rollback') return true;
  const tras = segunda === 'work' || segunda === 'transaction' ? tercera : segunda;
  return tras !== 'to';
}

/**
 * Cliente que Drizzle ve en lugar de la conexión del pool. Primero solo el `begin` de Drizzle; mientras corre la
 * función, toda sentencia que no controle la transacción, de a una (protocolo extendido); después solo el `commit`
 * o `rollback` del propio Drizzle; al terminar, nada: un `tx` que se escapa lanza `TransaccionTerminada` sin tocar
 * la conexión, que ya volvió al pool. Un `COMMIT`, `ROLLBACK` o `PREPARE TRANSACTION` de la función no llega a
 * Postgres: lanza `ContextoAlterado` y deja el envoltorio marcado como alterado, que revierte todo.
 * El estado lo lee de `envolver` y no tiene setter: desde afuera no se puede reabrir.
 * (El nombre no puede llevar «Pool»: Drizzle lo trataría como un pool.)
 */
class ClienteProtegido {
  readonly #cliente: pg.PoolClient;
  readonly #estado: () => Estado;
  #nombradas = false;
  #alterado = false;

  constructor(cliente: pg.PoolClient, estado: () => Estado) {
    this.#cliente = cliente;
    this.#estado = estado;
  }

  /** `true` si alguna consulta usó una sentencia preparada con nombre (pg la recuerda por conexión). */
  get usoNombradas(): boolean {
    return this.#nombradas;
  }

  /** `true` si la función intentó controlar la transacción o la transacción terminó mientras corría. */
  get alterado(): boolean {
    return this.#alterado;
  }

  query(config: unknown, valores?: unknown): Promise<unknown> {
    const estado = this.#estado();
    const texto = typeof config === 'string' ? config : (config as { text?: unknown } | null)?.text;
    if (estado === 'abierto') return this.#deLaFuncion(config, texto, valores);
    if (!permite(estado, texto)) return Promise.reject(new TransaccionTerminada('la transacción del envoltorio ya terminó'));
    const consulta = (this.#cliente.query as (c: unknown, v?: unknown) => Promise<unknown>).call(this.#cliente, config, valores);
    // Si el `rollback` falla, la conexión se destruye igual: así Drizzle relanza el error original.
    return texto === 'rollback' ? consulta.catch(() => ({ rows: [], rowCount: null })) : consulta;
  }

  async #deLaFuncion(config: unknown, texto: unknown, valores: unknown): Promise<unknown> {
    // Solo texto o un objeto de consulta simple (no cursores ni flujos, que pg envía por su cuenta).
    const objeto = typeof config === 'string' ? { text: config } : (config as Record<string, unknown> | null);
    if (typeof texto !== 'string' || objeto === null || typeof objeto.submit === 'function' || controlaTransaccion(texto)) {
      this.#alterado = true;
      throw new ContextoAlterado('la función intentó controlar la transacción del envoltorio');
    }
    if (objeto.name) this.#nombradas = true;
    const extendida = { ...objeto, values: objeto.values ?? valores, queryMode: 'extended' };
    try {
      return await this.#cliente.query(extendida as unknown as pg.QueryConfig);
    } finally {
      // Red de seguridad: si la transacción ya no está abierta (`I`), algo la terminó.
      if (this.#cliente.getTransactionStatus() === 'I') this.#alterado = true;
    }
  }
}

function permite(estado: Estado, texto: unknown): boolean {
  switch (estado) {
    case 'iniciar':
      return texto === 'begin';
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

/** Antes del COMMIT: la transacción, el rol, la tienda y el ámbito siguen siendo los que fijó el envoltorio. */
async function comprobarSesion(cliente: pg.PoolClient, rol: Rol, ambito: Ambito, tienda: string, inicio: string): Promise<void> {
  const s = await leerSesion(cliente);
  if (!s || s.rol !== rol || s.tienda !== tienda || s.ambito !== ambito || s.inicio !== inicio) {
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
  let estado: Estado = 'iniciar';
  const protegido = new ClienteProtegido(cliente, () => estado);
  let limpia = false;
  try {
    const db = drizzle({ client: protegido as unknown as pg.Client });
    const resultado = await db.transaction(async (tx) => {
      try {
        await cliente.query(CAMBIAR_ROL[rol]);
        const { rows } = await cliente.query<{ inicio: string }>(FIJAR_SESION, [ambito, tienda]);
        const inicio = rows[0]?.inicio ?? '';
        estado = 'abierto';
        const valor = await fn(tx);
        estado = 'comprobando';
        if (protegido.alterado) throw new ContextoAlterado('la función intentó controlar la transacción del envoltorio');
        await comprobarSesion(cliente, rol, ambito, tienda, inicio);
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
