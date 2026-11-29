import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buscar, raiz } from './ayuda-herramientas.mjs';

// CA-5 (secretos): gitleaks falla con un secreto de ejemplo y pasa sin él. El secreto de ejemplo se
// arma en memoria y se escribe en una carpeta temporal, para no dejar nada parecido a un secreto en el repositorio.
const herramienta = buscar('gitleaks');
if (!herramienta && process.env.CI) throw new Error('gitleaks no está instalado y estamos en CI');

function escanear(carpeta) {
  return spawnSync(
    'gitleaks',
    ['detect', '--no-git', '--source', carpeta, '--config', join(raiz, '.gitleaks.toml'), '--no-banner', '--exit-code', '1'],
    { env: herramienta.entorno, encoding: 'utf8' },
  );
}

describe.skipIf(!herramienta)('gitleaks', () => {
  it('detecta un secreto de ejemplo', () => {
    const carpeta = mkdtempSync(join(tmpdir(), 'gitleaks-viola-'));
    mkdirSync(join(carpeta, 'src'));
    const clave = ['AKIA', 'QYLPMN5HHHFPZAM2'].join(''); // forma de clave de acceso de AWS (de la documentación de gitleaks)
    writeFileSync(join(carpeta, 'src', 'config.ts'), `export const aws = "${clave}";\nconst slack = "xoxb-${'1234567890'}-${'1234567890123'}-${'abcdefghijklmnopqrstuvwx'}";\n`);
    const r = escanear(carpeta);
    expect(r.status, r.stdout + r.stderr).toBe(1);
  });

  it('pasa sin el secreto (ejemplo corregido: se lee de la configuración)', () => {
    const carpeta = mkdtempSync(join(tmpdir(), 'gitleaks-ok-'));
    writeFileSync(join(carpeta, 'config.ts'), 'export const clave = config.AWS_ACCESS_KEY_ID;\n');
    const r = escanear(carpeta);
    expect(r.status, r.stdout + r.stderr).toBe(0);
  });
});
