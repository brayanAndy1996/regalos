import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const aqui = dirname(fileURLToPath(import.meta.url));
export const configPaquete = resolve(aqui, '..');
export const raiz = resolve(configPaquete, '../..');

/** Busca un ejecutable en PATH y en los lugares habituales de instalación local. */
export function buscar(nombre) {
  const extra = [join(homedir(), '.local/bin'), '/usr/local/bin', process.env.GITLEAKS_DIR ?? ''].filter(Boolean);
  const entorno = { ...process.env, SEMGREP_ENABLE_VERSION_CHECK: '0', SEMGREP_SEND_METRICS: 'off', PATH: `${process.env.PATH}:${extra.join(':')}` };
  const r = spawnSync(nombre, ['--version'], { env: entorno, encoding: 'utf8' });
  return r.error || r.status !== 0 ? undefined : { entorno };
}

/** Copia los ejemplos fuera del repositorio: el .semgrepignore de la raíz los omite a propósito. */
export function copiarEjemplos() {
  const destino = mkdtempSync(join(tmpdir(), 'ejemplos-semgrep-'));
  cpSync(join(configPaquete, 'semgrep/ejemplos'), destino, { recursive: true });
  return destino;
}

export function correrSemgrep(carpeta, entorno) {
  const r = spawnSync(
    'semgrep',
    ['scan', '--config', join(configPaquete, 'semgrep/reglas'), '--metrics=off', '--disable-version-check', '--json', '--quiet', '.'],
    { cwd: carpeta, env: entorno, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  const salida = JSON.parse(r.stdout);
  if (salida.errors?.length) throw new Error(`semgrep falló: ${JSON.stringify(salida.errors)}`);
  return salida.results.map((x) => ({ regla: x.check_id.split('.').pop(), ruta: x.path }));
}

export { mkdirSync, mkdtempSync, writeFileSync };
