#!/usr/bin/env node
// Corre ESLint sobre todo el monorepo con `eslint.config.mjs` de la raíz.
// Se resuelve desde packages/config porque ahí vive la dependencia (no hay ESLint en la raíz).
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const paquete = createRequire(import.meta.url)('eslint/package.json');
const bin = join(dirname(createRequire(import.meta.url).resolve('eslint/package.json')), paquete.bin.eslint);
const r = spawnSync(process.execPath, [bin, '.', ...process.argv.slice(2)], { cwd: raiz, stdio: 'inherit' });
process.exit(r.status ?? 1);
