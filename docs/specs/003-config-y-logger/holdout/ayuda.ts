// Ayudas compartidas de los escenarios ocultos de la 003. Datos inventados (Ley 29733).
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect } from 'vitest';
import { crearLogger, type Logger, type ServicioLog } from '../../../../packages/config/src/index.js';

export const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
export const DIST_CONFIG = join(RAIZ, 'packages/config/dist');
export const URL_INDEX = pathToFileURL(join(DIST_CONFIG, 'index.js')).href;
export const URL_WEB = pathToFileURL(join(DIST_CONFIG, 'web.js')).href;

export const CELULAR = '987654321';
export const DIRECCION = 'Jr. Inventado 123';
export const DEDICATORIA = 'Feliz día, mamá';
export const CLAVE = 'clave-INVENTADA-123';
export const UUID = '3f2b8c1e-7a4d-4e9b-9c1a-5d6e7f8a9b0c';
export const HORA = '2026-11-29T15:00:00.000Z';

/** Fragmentos que nunca deben llegar a la salida (también cubren escapes `í` de la dedicatoria). */
export const PROHIBIDOS = [CELULAR, 'Inventado 123', 'Feliz d', 'INVENTAD'];

export function sinDatos(texto: string, extra: string[] = []): void {
  for (const f of [...PROHIBIDOS, ...extra]) expect(texto, `la salida contiene «${f}»`).not.toContain(f);
}

export type Linea = Record<string, unknown>;

/** Cada línea no vacía debe ser JSON; devuelve los objetos. */
export function aLineas(texto: string): Linea[] {
  return texto
    .split('\n')
    .filter((l) => l.trim() !== '')
    .map((l) => {
      try {
        return JSON.parse(l) as Linea;
      } catch {
        throw new Error(`línea no JSON (${l.length} caracteres)`);
      }
    });
}

export interface Capturado {
  log: Logger;
  escrituras: string[];
  texto(): string;
  lineas(): Linea[];
}

export function loggerCapturado(servicio: ServicioLog = 'api'): Capturado {
  const escrituras: string[] = [];
  const log = crearLogger({
    servicio,
    destino: { write: (l: string) => void escrituras.push(l) },
    hora: () => HORA,
  });
  return {
    log,
    escrituras,
    texto: () => escrituras.join(''),
    lineas: () => aLineas(escrituras.join('')),
  };
}

export const CLAVES_BASE = ['evento', 'hora', 'nivel', 'servicio'];

export function claves(l: Linea): string[] {
  return Object.keys(l).sort();
}

export interface ResultadoProceso {
  codigo: number | null;
  stdout: string;
  stderr: string;
  salida: string;
}

const VARIABLES_LIMPIAS = ['DATABASE_URL', 'PORT', 'ENTORNO', 'API_URL_INTERNA', 'NEXT_PUBLIC_API_URL_INTERNA', 'NODE_OPTIONS'];

/**
 * Corre `node --input-type=module -e codigo` con un entorno controlado. Usa `/usr/bin/env` para quitar
 * y poner variables sin leer `process.env` (la regla `sin-process-env` lo prohíbe fuera de config).
 */
export function correrNode(codigo: string, vars: Record<string, string> = {}): ResultadoProceso {
  return correr([process.execPath, '--input-type=module', '-e', codigo], vars, 60_000);
}

export function correr(comando: string[], vars: Record<string, string>, timeout: number, cwd = RAIZ): ResultadoProceso {
  const args = [
    ...VARIABLES_LIMPIAS.flatMap((v) => ['-u', v]),
    ...Object.entries(vars).map(([k, v]) => `${k}=${v}`),
    ...comando,
  ];
  const r = spawnSync('/usr/bin/env', args, { cwd, encoding: 'utf8', timeout, maxBuffer: 64 * 1024 * 1024 });
  const stdout = r.stdout ?? '';
  const stderr = r.stderr ?? '';
  return { codigo: r.status, stdout, stderr, salida: stdout + stderr };
}
