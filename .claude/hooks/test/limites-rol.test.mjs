import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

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

// ---- Spec 002: Bash por rol ----
const canario = 'docs/specs/002-bash-por-rol/holdout/canario.md';
const bash = (rol, command) => correr(rol, 'Bash', { command });

test('CA-1: backend no lee el canario con Bash', () => {
  bloqueado(bash('backend', `cat ${canario}`));
  bloqueado(bash('backend', `cat DOCS/SPECS/002-bash-por-rol/HOLDOUT/canario.md`));
});
test('CA-1: tester y sesión principal leen el canario con Bash', () => {
  permitido(bash('tester', `cat ${canario}`));
  permitido(bash(undefined, `cat ${canario}`));
});

test('CA-2: backend no escribe fuera de sus carpetas con Bash', () => {
  bloqueado(bash('backend', 'echo x > packages/contracts/src/a.ts'));
  bloqueado(bash('backend', "sed -i 's/a/b/' docs/03-arquitectura.md"));
  bloqueado(bash('backend', 'cp a.ts apps/api/src/a.test.ts'));
  bloqueado(bash('backend', 'echo x > packages\\contracts\\a.ts'));
});
test('CA-2: backend permite comandos dentro de sus carpetas o fuera del proyecto', () => {
  permitido(bash('backend', 'echo x > apps/api/src/a.ts'));
  permitido(bash('backend', 'pnpm --filter @regalos/api test'));
  permitido(bash('backend', 'echo x > /tmp/a.txt'));
  permitido(bash('backend', 'ls > /dev/null'));
});

test('CA-3: frontend no mueve archivos a carpetas ajenas', () =>
  bloqueado(bash('frontend', 'mv apps/panel/a.ts packages/db/a.ts')));
test('CA-3: tester solo escribe pruebas con Bash', () => {
  bloqueado(bash('tester', 'echo x > apps/api/src/a.ts'));
  permitido(bash('tester', 'echo x > apps/api/src/a.test.ts'));
});

test('CA-4: backend no hace búsquedas recursivas sin ruta o con ruta ancestro', () => {
  bloqueado(bash('backend', 'grep -rn foo .'));
  bloqueado(bash('backend', 'rg foo'));
  bloqueado(bash('backend', 'rg foo docs/specs'));
  bloqueado(correr('backend', 'Grep', { pattern: 'foo', path: '.' }));
});
test('CA-4: backend busca en rutas acotadas', () => {
  permitido(bash('backend', 'rg foo apps/api'));
  permitido(correr('backend', 'Grep', { pattern: 'foo', path: 'apps/api' }));
});
test('CA-4: tester busca sin ruta', () => permitido(bash('tester', 'rg foo')));

function frontmatter(archivo) {
  const m = fs.readFileSync(archivo, 'utf8').replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---/);
  assert.ok(m, `${archivo} sin frontmatter`);
  return m[1];
}
test('CA-6: los 7 agentes deshabilitan PowerShell y Monitor', () => {
  const dir = path.join(raiz, '.claude/agents');
  const archivos = fs.readdirSync(dir).filter((f) => f.endsWith('.md'));
  assert.equal(archivos.length, 7);
  for (const f of archivos) {
    const linea = frontmatter(path.join(dir, f)).split('\n').find((l) => /^disallowedTools\s*:/.test(l));
    assert.ok(linea, `${f}: falta disallowedTools`);
    assert.match(linea, /\bPowerShell\b/, f);
    assert.match(linea, /\bMonitor\b/, f);
  }
});
test('CA-6: el README pide Git Bash en Windows', () =>
  assert.match(fs.readFileSync(path.join(raiz, 'README.md'), 'utf8'), /Git Bash/));
