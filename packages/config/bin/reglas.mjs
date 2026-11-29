#!/usr/bin/env node
// `pnpm reglas`: semgrep (convenciones de ADR 0016 que ESLint no ve) y gitleaks (secretos) sobre el repositorio real.
// Opciones: --solo-semgrep | --solo-gitleaks. Falla si falta una herramienta (no se omite en silencio).
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const args = new Set(process.argv.slice(2));
const entorno = {
  ...process.env,
  SEMGREP_ENABLE_VERSION_CHECK: '0',
  SEMGREP_SEND_METRICS: 'off',
  PATH: [process.env.PATH, join(homedir(), '.local/bin'), process.env.GITLEAKS_DIR].filter(Boolean).join(':'),
};

const pasos = [
  {
    nombre: 'semgrep',
    activo: !args.has('--solo-gitleaks'),
    comando: 'semgrep',
    args: ['scan', '--config', 'packages/config/semgrep/reglas', '--error', '--metrics=off', '--disable-version-check', '--quiet', '.'],
    ayuda: 'Instálalo con `pip install semgrep` (no forma parte del repositorio).',
  },
  {
    nombre: 'gitleaks',
    activo: !args.has('--solo-semgrep'),
    comando: 'gitleaks',
    args: ['detect', '--no-git', '--source', '.', '--config', '.gitleaks.toml', '--no-banner', '--redact', '--exit-code', '1'],
    ayuda: 'Descarga el binario de https://github.com/gitleaks/gitleaks/releases (o define GITLEAKS_DIR con su carpeta).',
  },
];

let fallo = false;
for (const p of pasos.filter((x) => x.activo)) {
  console.log(`\n== ${p.nombre} ==`);
  const r = spawnSync(p.comando, p.args, { cwd: raiz, env: entorno, stdio: 'inherit' });
  if (r.error) {
    console.error(`No se encontró ${p.comando}. ${p.ayuda}`);
    fallo = true;
  } else if (r.status !== 0) {
    console.error(`${p.nombre}: encontró violaciones (código ${r.status}).`);
    fallo = true;
  } else {
    console.log(`${p.nombre}: sin violaciones.`);
  }
}
process.exit(fallo ? 1 : 0);
