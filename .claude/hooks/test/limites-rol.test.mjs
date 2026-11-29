import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../limites-rol.mjs');
const raiz = path.resolve(path.dirname(script), '../..');

function correr(rol, tool_name, tool_input) {
  const entrada = { hook_event_name: 'PreToolUse', cwd: raiz, tool_name, tool_input, ...(rol ? { agent_type: rol } : {}) };
  return spawnSync('node', [script], { input: JSON.stringify(entrada), encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: raiz } });
}
const bloqueado = (r) => { assert.equal(r.status, 2, r.stderr); assert.match(r.stderr, /Bloqueado/); };
const permitido = (r) => assert.equal(r.status, 0, r.stderr);

test('CA-6: backend no edita pruebas', () =>
  bloqueado(correr('backend', 'Edit', { file_path: path.join(raiz, 'apps/api/test/cualquiera.test.ts') })));
test('CA-6: tester no edita código de producción', () =>
  bloqueado(correr('tester', 'Edit', { file_path: 'apps/api/src/main.ts' })));
test('CA-6: backend no lee holdout', () =>
  bloqueado(correr('backend', 'Read', { file_path: 'docs/specs/002-x/holdout/a.md' })));
test('backend no busca en holdout con Grep', () =>
  bloqueado(correr('backend', 'Grep', { pattern: 'x', path: 'docs/specs/002-x/holdout' })));
test('backend no escribe fuera de sus carpetas', () =>
  bloqueado(correr('backend', 'Write', { file_path: 'apps/panel/page.tsx' })));
test('adversario no escribe código de producción', () =>
  bloqueado(correr('adversario', 'Write', { file_path: 'packages/dominio/src/x.ts' })));
test('arquitecto no escribe código de producción', () =>
  bloqueado(correr('arquitecto', 'Write', { file_path: 'apps/api/src/main.ts' })));

test('backend edita código de su carpeta', () =>
  permitido(correr('backend', 'Edit', { file_path: 'apps/api/src/main.ts' })));
test('tester lee holdout', () =>
  permitido(correr('tester', 'Read', { file_path: 'docs/specs/002-x/holdout/a.md' })));
test('tester escribe pruebas y resultados', () => {
  permitido(correr('tester', 'Write', { file_path: 'apps/api/test/a.test.ts' }));
  permitido(correr('tester', 'Write', { file_path: 'docs/specs/001-x/resultados.md' }));
});
test('arquitecto escribe spec.md y contratos', () => {
  permitido(correr('arquitecto', 'Write', { file_path: 'docs/specs/001-x/spec.md' }));
  permitido(correr('arquitecto', 'Write', { file_path: 'packages/contracts/src/a.ts' }));
});
test('devops escribe infra y config de la raíz', () => {
  permitido(correr('devops', 'Write', { file_path: 'infra/compose.yml' }));
  permitido(correr('devops', 'Edit', { file_path: 'turbo.json' }));
});
test('sesión principal edita cualquier cosa', () => {
  permitido(correr(undefined, 'Edit', { file_path: 'apps/api/test/a.test.ts' }));
  permitido(correr(undefined, 'Read', { file_path: 'docs/specs/002-x/holdout/a.md' }));
});
