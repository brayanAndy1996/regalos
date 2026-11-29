// Compila @regalos/config una sola vez: los escenarios que corren procesos reales importan su `dist`.
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');

export default function preparar() {
  execFileSync('pnpm', ['--filter', '@regalos/config', 'build'], { cwd: raiz, stdio: 'inherit' });
}
