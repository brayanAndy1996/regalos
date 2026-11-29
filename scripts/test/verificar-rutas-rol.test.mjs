import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../verificar-rutas-rol.mjs');
const temporales = [];
after(() => { for (const d of temporales) rmSync(d, { recursive: true, force: true }); });

function git(cwd, args, input) {
  const r = spawnSync('git', ['-c', 'user.name=Prueba', '-c', 'user.email=prueba@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd, input, encoding: 'utf8' });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}

// Repositorio temporal con un commit inicial; devuelve helpers para commitear.
function repo() {
  const dir = mkdtempSync(path.join(tmpdir(), 'rutas-rol-'));
  temporales.push(dir);
  git(dir, ['init', '-q', '-b', 'main']);
  const escribir = (ruta, texto = 'x\n') => {
    mkdirSync(path.dirname(path.join(dir, ruta)), { recursive: true });
    writeFileSync(path.join(dir, ruta), texto);
  };
  // mensaje: texto completo (asunto + trailers), pasado por stdin para no depender del shell.
  const commit = (mensaje) => {
    git(dir, ['add', '-A']);
    git(dir, ['commit', '-q', '--allow-empty', '-F', '-'], mensaje);
    return git(dir, ['rev-parse', 'HEAD']);
  };
  escribir('README.md', 'inicio\n');
  const base = commit('Commit inicial\n\nRol: arquitecto\n');
  return { dir, base, escribir, commit };
}

function correr({ dir }, args, env = {}) {
  return spawnSync('node', [script, ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, GITHUB_STEP_SUMMARY: '', ...env } });
}

const corto = (dir, sha) => git(dir, ['rev-parse', '--short', sha]);

test('CA-7: backend toca docs/x.md -> sale 1 e imprime la violación', () => {
  const r = repo();
  r.escribir('docs/x.md');
  const sha = r.commit('Doc fuera de rol\n\nRol: backend\n');
  const s = correr(r, [r.base, sha]);
  assert.equal(s.status, 1, s.stdout + s.stderr);
  assert.ok(s.stdout.includes(`${corto(r.dir, sha)} backend docs/x.md: fuera de sus carpetas`), s.stdout);
});

test('CA-7: backend toca solo apps/api/src/x.ts -> sale 0', () => {
  const r = repo();
  r.escribir('apps/api/src/x.ts');
  const sha = r.commit('Código del backend\n\nRol: backend\n');
  const s = correr(r, [r.base, sha]);
  assert.equal(s.status, 0, s.stdout + s.stderr);
});

test('CA-7: backend borra apps/api/src/x.test.ts -> sale 1', () => {
  const r = repo();
  r.escribir('apps/api/src/x.test.ts');
  const conPrueba = r.commit('Prueba del tester\n\nRol: tester\n');
  rmSync(path.join(r.dir, 'apps/api/src/x.test.ts'));
  const sha = r.commit('Borra la prueba\n\nRol: backend\n');
  const s = correr(r, [conPrueba, sha]);
  assert.equal(s.status, 1, s.stdout + s.stderr);
  assert.ok(s.stdout.includes(`${corto(r.dir, sha)} backend apps/api/src/x.test.ts:`), s.stdout);
});

test('CA-7: renombre de apps/api/a.ts a packages/ui/a.ts -> sale 1 y nombra el destino', () => {
  const r = repo();
  r.escribir('apps/api/a.ts', 'export const a = 1;\nexport const b = 2;\nexport const c = 3;\n');
  const conArchivo = r.commit('Archivo del backend\n\nRol: backend\n');
  mkdirSync(path.join(r.dir, 'packages/ui'), { recursive: true });
  git(r.dir, ['mv', 'apps/api/a.ts', 'packages/ui/a.ts']);
  const sha = r.commit('Mueve el archivo\n\nRol: backend\n');
  const s = correr(r, [conArchivo, sha]);
  assert.equal(s.status, 1, s.stdout + s.stderr);
  assert.ok(s.stdout.includes(`${corto(r.dir, sha)} backend packages/ui/a.ts:`), s.stdout);
});

test('CA-7: renombre desde fuera de sus carpetas hacia las suyas también se reporta', () => {
  const r = repo();
  r.escribir('packages/ui/b.ts', 'export const a = 1;\nexport const b = 2;\nexport const c = 3;\n');
  const conArchivo = r.commit('Archivo de la interfaz\n\nRol: frontend\n');
  mkdirSync(path.join(r.dir, 'apps/api'), { recursive: true });
  git(r.dir, ['mv', 'packages/ui/b.ts', 'apps/api/b.ts']);
  const sha = r.commit('Mueve al backend\n\nRol: backend\n');
  const s = correr(r, [conArchivo, sha]);
  assert.equal(s.status, 1, s.stdout + s.stderr);
  assert.ok(s.stdout.includes(`${corto(r.dir, sha)} backend packages/ui/b.ts:`), s.stdout);
});

test('CA-8: commit sin Rol: -> sale 1 y nombra el commit y la convención', () => {
  const r = repo();
  r.escribir('apps/api/src/x.ts');
  const sha = r.commit('Sin trailer\n');
  const s = correr(r, [r.base, sha]);
  assert.equal(s.status, 1, s.stdout + s.stderr);
  assert.ok(s.stdout.includes(corto(r.dir, sha)), s.stdout);
  assert.ok(s.stdout.includes('Rol: <rol>'), s.stdout);
});

test('CA-8: rol desconocido -> sale 1 y nombra el commit y la convención', () => {
  const r = repo();
  r.escribir('apps/api/src/x.ts');
  const sha = r.commit('Rol inventado\n\nRol: hechicero\n');
  const s = correr(r, [r.base, sha]);
  assert.equal(s.status, 1, s.stdout + s.stderr);
  assert.ok(s.stdout.includes(corto(r.dir, sha)), s.stdout);
  assert.ok(s.stdout.includes('Rol: <rol>'), s.stdout);
});

test('CA-8: dos trailers Rol: -> sale 1 y nombra el commit y la convención', () => {
  const r = repo();
  r.escribir('apps/api/src/x.ts');
  const sha = r.commit('Dos roles\n\nRol: backend\nRol: tester\n');
  const s = correr(r, [r.base, sha]);
  assert.equal(s.status, 1, s.stdout + s.stderr);
  assert.ok(s.stdout.includes(corto(r.dir, sha)), s.stdout);
  assert.ok(s.stdout.includes('Rol: <rol>'), s.stdout);
});

test('CA-8: Rol: usuario que toca docs/x.md -> sale 0 y aparece en el resumen', () => {
  const r = repo();
  r.escribir('docs/x.md');
  const sha = r.commit('Cambio del usuario\n\nRol: usuario\n');
  const resumen = path.join(r.dir, '..', `resumen-${path.basename(r.dir)}.md`);
  const s = correr(r, [r.base, sha], { GITHUB_STEP_SUMMARY: resumen });
  temporales.push(resumen);
  assert.equal(s.status, 0, s.stdout + s.stderr);
  assert.ok(s.stdout.includes(corto(r.dir, sha)), s.stdout);
  assert.match(s.stdout, /usuario/);
  assert.ok(existsSync(resumen), 'debe escribir $GITHUB_STEP_SUMMARY');
  assert.ok(readFileSync(resumen, 'utf8').includes(corto(r.dir, sha)));
});

test('un commit inválido en medio del rango hace fallar todo el rango', () => {
  const r = repo();
  r.escribir('apps/api/src/a.ts');
  r.commit('Bien\n\nRol: backend\n');
  r.escribir('apps/api/src/b.ts');
  const malo = r.commit('Sin trailer\n');
  r.escribir('apps/api/src/c.ts');
  const ultimo = r.commit('Bien otra vez\n\nRol: backend\n');
  const s = correr(r, [r.base, ultimo]);
  assert.equal(s.status, 1, s.stdout + s.stderr);
  assert.ok(s.stdout.includes(corto(r.dir, malo)), s.stdout);
});

test('los commits de merge no se evalúan', () => {
  const r = repo();
  git(r.dir, ['checkout', '-q', '-b', 'lateral']);
  r.escribir('apps/api/src/l.ts');
  r.commit('Lateral\n\nRol: backend\n');
  git(r.dir, ['checkout', '-q', 'main']);
  r.escribir('apps/api/src/m.ts');
  r.commit('Principal\n\nRol: backend\n');
  git(r.dir, ['merge', '-q', '--no-ff', '-m', 'Fusión sin trailer', 'lateral']);
  const head = git(r.dir, ['rev-parse', 'HEAD']);
  const s = correr(r, [r.base, head]);
  assert.equal(s.status, 0, s.stdout + s.stderr);
});

test('base en ceros -> usa merge-base con el respaldo', () => {
  const r = repo();
  git(r.dir, ['checkout', '-q', '-b', 'rama']);
  r.escribir('docs/x.md');
  const sha = r.commit('Doc fuera de rol\n\nRol: backend\n');
  const s = correr(r, ['0000000000000000000000000000000000000000', sha, 'main']);
  assert.equal(s.status, 1, s.stdout + s.stderr);
  assert.ok(s.stdout.includes(`${corto(r.dir, sha)} backend docs/x.md:`), s.stdout);
});

test('sin argumentos -> sale 2 (uso)', () => {
  const r = repo();
  const s = correr(r, []);
  assert.equal(s.status, 2, s.stdout + s.stderr);
});

test('CA-11: solo importa node:* y el hook; sin lista propia de carpetas', () => {
  assert.ok(existsSync(script), 'scripts/verificar-rutas-rol.mjs debe existir');
  const fuente = readFileSync(script, 'utf8');
  const especificadores = [...fuente.matchAll(/(?:import\s[^'"]*?from\s*|import\s*\(\s*|import\s+)['"]([^'"]+)['"]/g)].map((m) => m[1]);
  assert.ok(especificadores.some((e) => e.endsWith('limites-rol.mjs')), 'importa REGLAS y evaluar del hook');
  for (const e of especificadores) {
    assert.ok(e.startsWith('node:') || e.endsWith('limites-rol.mjs'), `importación no permitida: ${e}`);
  }
  assert.doesNotMatch(fuente, /require\(/);
  assert.doesNotMatch(fuente, /\b(apps|packages)\//, 'no debe llevar su propia lista de carpetas');
});
