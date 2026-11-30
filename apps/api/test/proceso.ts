// Utilidades de prueba (spec 003, T5): lanzar procesos reales de Node y leer su salida.
// El entorno del hijo se arma a mano (nunca se hereda el del runner): así la prueba controla
// exactamente qué variables existen y no depende de un `.env` local.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export interface Resultado {
  codigo: number | null;
  senal: NodeJS.Signals | null;
  salida: string;
}

export interface Proceso {
  hijo: ChildProcess;
  salida: () => string;
  terminado: Promise<Resultado>;
  sigueVivo: () => boolean;
  detener: (senal?: NodeJS.Signals) => Promise<Resultado>;
}

export interface Opciones {
  env: Record<string, string>;
  cwd?: string;
  /** Pasado este tiempo el proceso se mata con SIGKILL (código `null`): la prueba falla, no se cuelga. */
  limiteMs: number;
}

// Next declara NODE_ENV obligatorio en ProcessEnv; aquí el entorno del hijo es exactamente el que se arma.
function comoEnv(env: Record<string, string>): NodeJS.ProcessEnv {
  return env as NodeJS.ProcessEnv;
}

/** Lanza `node <args>` con stdout y stderr juntos en `salida`. */
export function lanzar(args: string[], opciones: Opciones): Proceso {
  const hijo = spawn(process.execPath, args, {
    env: comoEnv(opciones.env),
    cwd: opciones.cwd,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let salida = '';
  let vivo = true;
  hijo.stdout?.on('data', (d: Buffer) => (salida += d.toString('utf8')));
  hijo.stderr?.on('data', (d: Buffer) => (salida += d.toString('utf8')));
  const limite = setTimeout(() => hijo.kill('SIGKILL'), opciones.limiteMs);
  // `close` (no `exit`): espera a que stdout y stderr se vacíen.
  const terminado = new Promise<Resultado>((resolver) => {
    hijo.on('close', (codigo, senal) => {
      vivo = false;
      clearTimeout(limite);
      resolver({ codigo, senal, salida });
    });
  });
  return {
    hijo,
    salida: () => salida,
    terminado,
    sigueVivo: () => vivo,
    detener: (senal: NodeJS.Signals = 'SIGTERM') => {
      if (vivo) hijo.kill(senal);
      return terminado;
    },
  };
}

/** Corre `node <args>` hasta que termine (o hasta `limiteMs`). */
export function ejecutar(args: string[], opciones: Opciones): Promise<Resultado> {
  return lanzar(args, opciones).terminado;
}

/** Corre un comando de compilación del paquete y falla con su salida si no termina en 0. */
export function compilar(args: string[], cwd: string, env: Record<string, string>): void {
  const r = spawnSync(process.execPath, args, { cwd, env: comoEnv(env), encoding: 'utf8', timeout: 600_000 });
  if (r.status !== 0) {
    throw new Error(`La compilación falló (${args.join(' ')}):\n${r.stdout}\n${r.stderr}`);
  }
}

export interface Linea {
  texto: string;
  json: Record<string, unknown> | undefined;
}

/** Separa la salida en líneas no vacías e intenta leer cada una como un objeto JSON. */
export function lineas(salida: string): Linea[] {
  return salida
    .split('\n')
    .filter((l) => l.trim() !== '')
    .map((texto) => {
      try {
        const v: unknown = JSON.parse(texto);
        const json = typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;
        return { texto, json };
      } catch {
        return { texto, json: undefined };
      }
    });
}

/** Objetos JSON de la salida; falla si alguna línea no es un objeto JSON (P3: siempre JSON de una línea). */
export function soloJson(salida: string): Record<string, unknown>[] {
  const todas = lineas(salida);
  const noJson = todas.filter((l) => l.json === undefined).map((l) => l.texto);
  if (noJson.length > 0) {
    throw new Error(`Hay líneas que no son JSON:\n${noJson.slice(0, 10).join('\n')}`);
  }
  return todas.map((l) => l.json as Record<string, unknown>);
}

export function carpetaTemporal(): { ruta: string; borrar: () => void } {
  const ruta = mkdtempSync(join(tmpdir(), 'regalos-003-'));
  return { ruta, borrar: () => rmSync(ruta, { recursive: true, force: true }) };
}

export function puertoLibre(): Promise<number> {
  return new Promise((resolver, rechazar) => {
    const s = createServer();
    s.once('error', rechazar);
    s.listen(0, '127.0.0.1', () => {
      const dir = s.address();
      const puerto = typeof dir === 'object' && dir !== null ? dir.port : 0;
      s.close(() => resolver(puerto));
    });
  });
}

/** Reintenta un GET hasta obtener una respuesta (cualquier código) o hasta que se acabe el tiempo. */
export async function esperarHttp(url: string, proceso: Proceso, ms: number): Promise<Response> {
  // Se cuenta el tiempo por intentos (sin leer el reloj del sistema, regla zona-horaria).
  const paso = 150;
  let ultimo: unknown;
  for (let esperado = 0; esperado < ms && proceso.sigueVivo(); esperado += paso) {
    try {
      return await fetch(url, { signal: AbortSignal.timeout(1_000) });
    } catch (e) {
      ultimo = e;
      await new Promise((r) => setTimeout(r, paso));
    }
  }
  throw new Error(
    `No respondió ${url} en ${ms} ms (vivo: ${proceso.sigueVivo()}, último error: ${String(ultimo)}).\nSalida:\n${proceso.salida()}`,
  );
}

/** Espera a que la salida cumpla una condición, o a que el proceso termine, o al límite. */
export async function esperarSalida(proceso: Proceso, condicion: (salida: string) => boolean, ms: number): Promise<void> {
  const paso = 50;
  for (let esperado = 0; esperado < ms && proceso.sigueVivo() && !condicion(proceso.salida()); esperado += paso) {
    await new Promise((r) => setTimeout(r, paso));
  }
}
