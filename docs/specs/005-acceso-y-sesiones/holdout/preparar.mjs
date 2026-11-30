// Compila la API y sus paquetes una sola vez: los escenarios montan `apps/api/dist` con un reloj simulado.
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');

export default function preparar() {
  if (process.env.HOLDOUT_SIN_COMPILAR === '1') return;
  execFileSync('pnpm', ['--filter', '@regalos/api...', 'build'], { cwd: raiz, stdio: 'inherit' });
}
