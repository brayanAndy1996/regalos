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
  type Marca,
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

const MENSAJE_SESION = 'el rol o el contexto de la sesión cambiaron dentro del envoltorio';

interface Ficha {
  /** `palabra` sin comillas, `ident` entre comillas (ya decodificado), `opaco` si no se puede decodificar, `otro`. */
  tipo: 'palabra' | 'ident' | 'opaco' | 'otro';
  valor: string;
}

const INICIO_PALABRA = /[A-Za-z_\u0080-￿]/;
const RESTO_PALABRA = /[\w$\u0080-￿]/;
const ETIQUETA_DOLAR = /^\$(?:[A-Za-z_\u0080-￿][\w\u0080-￿]*)?\$/;
const ESCAPE_UNICODE = /\\(?:(\\)|\+([0-9a-fA-F]{6})|([0-9a-fA-F]{4}))/g;

/** Posición tras los espacios y comentarios que Postgres salta desde `i` (los de bloque se anidan). */
function saltarBlancos(t: string, desde: number): number {
  let i = desde;
  while (i < t.length) {
    if (/\s/.test(t[i] ?? '')) {
      i += 1;
    } else if (t.startsWith('--', i)) {
      const fin = t.slice(i).search(/[\n\r]/);
      i = fin < 0 ? t.length : i + fin;
    } else if (t.startsWith('/*', i)) {
      let nivel = 0;
      do {
        if (t.startsWith('/*', i)) {
          nivel += 1;
          i += 2;
        } else if (t.startsWith('*/', i)) {
          nivel -= 1;
          i += 2;
        } else {
          i += 1;
        }
      } while (nivel > 0 && i < t.length);
    } else {
      return i;
    }
  }
  return t.length;
}

/** Fin (exclusivo) de la cadena `'…'` que empieza en `i`; con `escapes` (`E'…'`) la barra invertida escapa. */
function finDeCadena(t: string, i: number, escapes: boolean): number {
  let j = i + 1;
  while (j < t.length) {
    if (escapes && t[j] === '\\') j += 2;
    else if (t[j] !== "'") j += 1;
    else if (t[j + 1] === "'") j += 2;
    else return j + 1;
  }
  return t.length;
}

/** Decodifica un identificador entre comillas (`""` es una comilla); con `unicode` (`U&"…"`) también `\XXXX` y `\+XXXXXX`. */
function leerEntreComillas(t: string, i: number, unicode: boolean): { ficha: Ficha; fin: number } {
  let j = i + 1;
  let nombre = '';
  while (j < t.length && !(t[j] === '"' && t[j + 1] !== '"')) {
    const largo = t[j] === '"' ? 2 : 1;
    nombre += t.slice(j, j + largo);
    j += largo;
  }
  const fin = Math.min(j + 1, t.length);
  // Con `UESCAPE` el carácter de escape lo elige el SQL: no se decodifica, se rechaza.
  const otroEscape = unicode && /^uescape\b/i.test(t.slice(saltarBlancos(t, fin)));
  if (otroEscape) return { ficha: { tipo: 'opaco', valor: '' }, fin };
  const crudo = nombre.replaceAll('""', '"');
  const valor = unicode
    ? crudo.replace(ESCAPE_UNICODE, (todo, barra: string | undefined, largo: string | undefined, corto: string | undefined) => {
        if (barra) return '\\';
        const codigo = Number.parseInt(largo ?? corto ?? '', 16);
        return codigo <= 0x10ffff ? String.fromCodePoint(codigo) : todo;
      })
    : crudo;
  return { ficha: { tipo: 'ident', valor }, fin };
}

/**
 * Divide el SQL que llega a Postgres en fichas: sin comentarios ni espacios; identificadores entre comillas y
 * `U&"…"` decodificados; cadenas `'…'` como una sola ficha; el contenido de `$etiqueta$…$etiqueta$` se analiza
 * también (como sentencias propias); `;` separa sentencias.
 */
function fichar(t: string, salida: Ficha[] = []): Ficha[] {
  let i = saltarBlancos(t, 0);
  while (i < t.length) {
    const c = t[i] ?? '';
    if (c === ';') {
      salida.push({ tipo: 'otro', valor: ';' });
      i += 1;
    } else if (c === "'") {
      i = finDeCadena(t, i, false);
      salida.push({ tipo: 'otro', valor: "'" });
    } else if (c === '"') {
      const { ficha, fin } = leerEntreComillas(t, i, false);
      salida.push(ficha);
      i = fin;
    } else if (c === '$' && ETIQUETA_DOLAR.test(t.slice(i))) {
      const etiqueta = ETIQUETA_DOLAR.exec(t.slice(i))?.[0] ?? '$$';
      const cierre = t.indexOf(etiqueta, i + etiqueta.length);
      const fin = cierre < 0 ? t.length : cierre;
      salida.push({ tipo: 'otro', valor: ';' });
      fichar(t.slice(i + etiqueta.length, fin), salida);
      salida.push({ tipo: 'otro', valor: ';' });
      i = cierre < 0 ? t.length : cierre + etiqueta.length;
    } else if (INICIO_PALABRA.test(c)) {
      let fin = i + 1;
      while (fin < t.length && RESTO_PALABRA.test(t[fin] ?? '')) fin += 1;
      const palabra = t.slice(i, fin);
      if (/^u$/i.test(palabra) && t[fin] === '&' && t[fin + 1] === '"') {
        const { ficha, fin: despues } = leerEntreComillas(t, fin + 1, true);
        salida.push(ficha);
        i = despues;
      } else if (/^e$/i.test(palabra) && t[fin] === "'") {
        i = finDeCadena(t, fin, true);
        salida.push({ tipo: 'otro', valor: "'" });
      } else {
        salida.push({ tipo: 'palabra', valor: palabra });
        i = fin;
      }
    } else {
      salida.push({ tipo: 'otro', valor: c });
      i += 1;
    }
    i = saltarBlancos(t, i);
  }
  return salida;
}

const SENTENCIAS_VEDADAS = new Set(['reset', 'discard', 'do', 'execute']);
/** Parámetros que cambian cómo se lee el SQL o la seguridad de la fila. */
const PARAMETROS_VEDADOS = new Set([
  'role',
  'authorization',
  'standard_conforming_strings',
  'row_security',
  'client_encoding',
  'names',
]);

const esNombre = (f: Ficha | undefined): f is Ficha => f !== undefined && (f.tipo === 'palabra' || f.tipo === 'ident');
const minuscula = (f: Ficha | undefined): string => (esNombre(f) ? f.valor.toLowerCase() : '');

/** `SET` que cambia el rol, la autorización de sesión, un parámetro propio (`app.…`) o el análisis del SQL. */
function setVedado(sentencia: Ficha[]): boolean {
  const resto = sentencia.slice(1);
  const modificador = ['session', 'local'].includes(minuscula(resto[0])) && resto[0]?.tipo === 'palabra' ? 1 : 0;
  const nombre = minuscula(resto[modificador]);
  const propio = resto[modificador]?.valor.includes('.') === true || resto[modificador + 1]?.valor === '.';
  return (
    PARAMETROS_VEDADOS.has(nombre) || propio || (nombre === 'session' && minuscula(resto[modificador + 1]) === 'authorization')
  );
}

/**
 * `true` si el SQL final (no el código fuente) cambia la sesión que fijó el envoltorio: `set_config` con cualquier
 * grafía de identificador (mayúsculas, comillas, `U&"…"`, esquema), `SET ROLE`, `SET SESSION AUTHORIZATION`,
 * `RESET`, `DISCARD`, `DO`, `EXECUTE`, o `SET` de un parámetro propio o que cambia el análisis del SQL.
 */
function cambiaLaSesion(texto: string): boolean {
  const fichas = fichar(texto);
  if (fichas.some((f) => f.tipo === 'opaco' || minuscula(f) === 'set_config')) return true;
  let sentencia: Ficha[] = [];
  for (const f of [...fichas, { tipo: 'otro', valor: ';' } as const]) {
    if (f.valor !== ';' || f.tipo !== 'otro') {
      sentencia.push(f);
      continue;
    }
    const [primera] = sentencia;
    const inicio = primera?.tipo === 'palabra' ? primera.valor.toLowerCase() : '';
    if (SENTENCIAS_VEDADAS.has(inicio) || (inicio === 'set' && setVedado(sentencia))) return true;
    sentencia = [];
  }
  return false;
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
  #sesion = false;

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

  /** `true` si la función intentó cambiar la sesión (rol, tienda, ámbito) con SQL; la sentencia no llegó a Postgres. */
  get sesionAlterada(): boolean {
    return this.#sesion;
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
    if (typeof texto === 'string' && cambiaLaSesion(texto)) {
      // El error que sube no lleva el SQL ni sus valores: `envolver` lo reemplaza por uno propio (Drizzle lo envuelve).
      this.#alterado = true;
      this.#sesion = true;
      throw new ContextoAlterado(MENSAJE_SESION);
    }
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
    throw new ContextoAlterado(MENSAJE_SESION);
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
        if (protegido.sesionAlterada) throw new ContextoAlterado(MENSAJE_SESION);
        if (protegido.alterado) throw new ContextoAlterado('la función intentó controlar la transacción del envoltorio');
        await comprobarSesion(cliente, rol, ambito, tienda, inicio);
        estado = 'confirmar';
        return valor;
      } catch (e) {
        estado = 'revertir';
        // Sea cual sea el error que dejó la función (Drizzle envuelve el SQL y sus valores), sale el propio, sin datos.
        throw protegido.sesionAlterada ? new ContextoAlterado(MENSAJE_SESION) : e;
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

/** Contexto del acceso (ADR 0020): global (ingreso, validación, administrador) o de una tienda (dueño sobre su vendedor). */
export type ContextoAcceso = (
  | { readonly alcance: 'global' }
  | { readonly alcance: 'tienda'; readonly tiendaId: string }
) &
  Marca<'acceso'>;

/** Contexto de alcance global. Solo en `packages/aplicacion/src/acceso` y `packages/db`. */
export function crearContextoAccesoGlobal(): ContextoAcceso {
  throw new Error('no implementado');
}

/** Contexto de alcance de tienda; la tienda sale de un `ContextoTienda` ya construido por el guard. */
export function contextoAccesoDeTienda(ctx: ContextoTienda): ContextoAcceso {
  void ctx;
  throw new Error('no implementado');
}

/** Envoltorio del acceso: `SET LOCAL ROLE app_acceso` con los mismos pasos que los demás (ADR 0019 y 0020). */
export async function enAcceso<T>(ctx: ContextoAcceso, fn: (tx: Tx) => Promise<T>): Promise<T> {
  void ctx;
  void fn;
  throw new Error('no implementado');
}
