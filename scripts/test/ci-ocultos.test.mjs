import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// Pruebas de scripts/ci-ocultos.mjs (spec 028, CA-5 a CA-9). Árboles inventados en os.tmpdir().
const aqui = path.dirname(fileURLToPath(import.meta.url));
const script = path.resolve(aqui, '../ci-ocultos.mjs');
const repoReal = path.resolve(aqui, '../..');
const temporales = [];
after(() => { for (const d of temporales) rmSync(d, { recursive: true, force: true }); });

const CANARIO = 'CANARIO-028';
const TSCONFIG = JSON.stringify({
  compilerOptions: { noEmit: true, strict: true, target: 'ES2022', module: 'ESNext', moduleResolution: 'Bundler', types: [], skipLibCheck: true },
  include: ['*.ts'],
});
const SPEC_090 = '# 090 · Prueba\n\n- **CA-1**: uno\n- **CA-2**: dos\n- **CA-3**: tres\n';

// Raíz temporal con docs/specs/; escribir() crea carpetas intermedias.
function arbol() {
  const dir = mkdtempSync(path.join(tmpdir(), 'ci-ocultos-'));
  temporales.push(dir);
  const raiz = path.join(dir, 'raiz');
  mkdirSync(path.join(raiz, 'docs/specs'), { recursive: true });
  const escribir = (ruta, texto) => {
    mkdirSync(path.dirname(path.join(raiz, ruta)), { recursive: true });
    writeFileSync(path.join(raiz, ruta), texto);
  };
  return { dir, raiz, escribir };
}

// EO válido que compila y lleva el canario en un comentario (nadie debe leerlo).
const eoLimpio = (n) => `// ${CANARIO}\nexport const valor${n}: number = ${n};\n`;

// Spec 090 con EO-1 y EO-2, spec.md con CA-1 a CA-3, tsconfig autónomo y las filas de resultados.md dadas.
function spec090(resultados) {
  const t = arbol();
  t.escribir('docs/specs/090-prueba/spec.md', SPEC_090);
  t.escribir('docs/specs/090-prueba/resultados.md', resultados);
  t.escribir('docs/specs/090-prueba/holdout/EO-1-alta.test.ts', eoLimpio(1));
  t.escribir('docs/specs/090-prueba/holdout/EO-2-baja.test.ts', eoLimpio(2));
  t.escribir('docs/specs/090-prueba/holdout/tsconfig.json', TSCONFIG);
  return t;
}

// CA-8 en cada caso: ni el canario ni el texto de tsc ni un código TS<n> salen por stdout o stderr.
function verificarSinFuga(s, dir) {
  const salida = `${s.stdout}${s.stderr}`.replaceAll(dir, '<raiz>');
  assert.ok(!salida.includes(CANARIO), `fuga del canario:\n${salida}`);
  assert.ok(!/error TS\d+|\bTS\d{4}\b/.test(salida), `fuga de un código TS:\n${salida}`);
  assert.ok(!/is not assignable|Cannot find name|Type '/.test(salida), `fuga del mensaje de tsc:\n${salida}`);
}

function correr(t, args, opciones = {}) {
  const s = spawnSync(process.execPath, [script, ...args, '--raiz', t.raiz], { cwd: tmpdir(), encoding: 'utf8', ...opciones });
  verificarSinFuga(s, t.dir);
  return s;
}

const lineas = (s) => `${s.stdout}${s.stderr}`.split('\n').map((l) => l.trimEnd()).filter(Boolean);
const errores = (s) => lineas(s).filter((l) => l.startsWith('::error::'));
const ultima = (s) => lineas(s).at(-1) ?? '';
const EXENTAS_FINAL = /^Ocultos revisados: (ninguno|\d{3}(, \d{3})*) · exentas: 003 \(.+\), 004 \(.+\), 005 \(.+\)$/;

// ---------------------------------------------------------------- CA-5

test('CA-5: --indice con EO-2 sin fila -> rojo con el mensaje exacto', () => {
  const t = spec090('# Resultados\n\nEO-1 ↔ CA-1, CA-3: sin contradicción\n');
  const s = correr(t, ['--indice']);
  assert.equal(s.status, 1, s.stdout + s.stderr);
  assert.deepEqual(errores(s), ['::error::090: EO-2 sin fila «EO-2 ↔ CA-…» en resultados.md']);
});

test('CA-5: al agregar «EO-2 ↔ CA-2: sin contradicción» -> verde y lista 090 como revisada', () => {
  const t = spec090('# Resultados\n\nEO-1 ↔ CA-1, CA-3: sin contradicción\nEO-2 ↔ CA-2: sin contradicción\n');
  const s = correr(t, ['--indice']);
  assert.equal(s.status, 0, s.stdout + s.stderr);
  assert.deepEqual(errores(s), []);
  assert.ok(ultima(s).startsWith('Ocultos revisados: 090 · exentas: 003 ('), ultima(s));
  assert.match(ultima(s), EXENTAS_FINAL);
});

test('CA-5: --indice no abre los ocultos (un oculto ilegible como TypeScript no cambia el resultado)', () => {
  const t = spec090('# Resultados\n\nEO-1 ↔ CA-1: sin contradicción\nEO-2 ↔ CA-2: sin contradicción\n');
  t.escribir('docs/specs/090-prueba/holdout/EO-1-alta.test.ts', `${CANARIO} {{{ esto no es TypeScript\n`);
  const s = correr(t, ['--indice']);
  assert.equal(s.status, 0, s.stdout + s.stderr);
});

// ---------------------------------------------------------------- CA-6

test('CA-6: una fila cita CA-7 que no existe en spec.md -> rojo', () => {
  const t = spec090('# Resultados\n\nEO-1 ↔ CA-7: sin contradicción\nEO-2 ↔ CA-2: sin contradicción\n');
  const s = correr(t, ['--indice']);
  assert.equal(s.status, 1, s.stdout + s.stderr);
  assert.ok(errores(s).includes('::error::090: EO-1 ↔ CA-7: CA-7 no existe en spec.md'), s.stdout);
});

test('CA-6: una fila cita EO-3 sin archivo -> rojo', () => {
  const t = spec090('# Resultados\n\nEO-1 ↔ CA-1: sin contradicción\nEO-2 ↔ CA-2: sin contradicción\nEO-3 ↔ CA-1: sin contradicción\n');
  const s = correr(t, ['--indice']);
  assert.equal(s.status, 1, s.stdout + s.stderr);
  assert.ok(errores(s).includes('::error::090: EO-3 citado en resultados.md sin archivo'), s.stdout);
});

test('CA-6: una fila sin «: sin contradicción» -> rojo con su número de línea', () => {
  // Línea 1 «# Resultados», 2 vacía, 3 la fila rota, 4 la de EO-2.
  const t = spec090('# Resultados\n\nEO-1 ↔ CA-1\nEO-2 ↔ CA-2: sin contradicción\n');
  const s = correr(t, ['--indice']);
  assert.equal(s.status, 1, s.stdout + s.stderr);
  assert.ok(errores(s).includes('::error::090: resultados.md línea 3: falta «: sin contradicción»'), s.stdout);
});

test('CA-6: _plantilla, 003, 004, 005 y una carpeta sin EO-* -> verde sin revisarlas', () => {
  const t = arbol();
  for (const carpeta of ['_plantilla', '003-exenta', '004-exenta', '005-exenta']) {
    // Sin spec.md ni resultados.md y con un EO sin fila: revisarlas daría rojo.
    t.escribir(`docs/specs/${carpeta}/holdout/EO-1-algo.test.ts`, eoLimpio(1));
  }
  t.escribir('docs/specs/002-sin-eo/spec.md', '# 002\n');
  t.escribir('docs/specs/002-sin-eo/holdout/notas.md', 'sin escenarios\n');
  t.escribir('docs/specs/001-sin-holdout/spec.md', '# 001\n');
  const s = correr(t, ['--indice']);
  assert.equal(s.status, 0, s.stdout + s.stderr);
  assert.deepEqual(errores(s), []);
  assert.ok(ultima(s).startsWith('Ocultos revisados: ninguno · exentas: 003 ('), ultima(s));
  assert.match(ultima(s), EXENTAS_FINAL);
});

test('CA-6: las exentas no se revisan tampoco en --tipos (sin tsconfig y con un tipo roto)', () => {
  const t = arbol();
  t.escribir('docs/specs/004-exenta/holdout/EO-1-algo.test.ts', 'export const x: number = "texto";\n');
  const s = correr(t, ['--tipos']);
  assert.equal(s.status, 0, s.stdout + s.stderr);
  assert.match(ultima(s), EXENTAS_FINAL);
});

// ---------------------------------------------------------------- CA-7

test('CA-7: un EO con un error de tipos -> rojo, solo la cuenta por EO', () => {
  const t = spec090('# Resultados\n');
  t.escribir('docs/specs/090-prueba/holdout/EO-1-alta.test.ts', `export const n: number = '${CANARIO}';\n`);
  const s = correr(t, ['--tipos']);
  assert.equal(s.status, 1, s.stdout + s.stderr);
  assert.deepEqual(errores(s), ['::error::090: EO-1 · 1 errores de tipos']);
});

test('CA-7: dos errores en el mismo EO se cuentan juntos y el EO limpio no se nombra', () => {
  const t = spec090('# Resultados\n');
  t.escribir('docs/specs/090-prueba/holdout/EO-1-alta.test.ts', `export const a: number = '${CANARIO}';\nexport const b: string = 7;\n`);
  const s = correr(t, ['--tipos']);
  assert.equal(s.status, 1, s.stdout + s.stderr);
  assert.deepEqual(errores(s), ['::error::090: EO-1 · 2 errores de tipos']);
});

test('CA-7: un error en un archivo que no es EO se cuenta como «otros archivos»', () => {
  const t = spec090('# Resultados\n');
  t.escribir('docs/specs/090-prueba/holdout/apoyo.ts', `export const c: number = '${CANARIO}';\n`);
  const s = correr(t, ['--tipos']);
  assert.equal(s.status, 1, s.stdout + s.stderr);
  assert.deepEqual(errores(s), ['::error::090: otros archivos · 1 errores de tipos']);
});

test('CA-7: sin holdout/tsconfig.json -> rojo que nombra la spec y el archivo', () => {
  const t = spec090('# Resultados\n');
  rmSync(path.join(t.raiz, 'docs/specs/090-prueba/holdout/tsconfig.json'));
  const s = correr(t, ['--tipos']);
  assert.equal(s.status, 1, s.stdout + s.stderr);
  const e = errores(s);
  assert.equal(e.length, 1, s.stdout);
  assert.ok(e[0].startsWith('::error::090: ') && e[0].includes('tsconfig.json'), e[0]);
});

test('CA-7: corregido el tipo -> verde y lista 090 como revisada', () => {
  const t = spec090('# Resultados\n');
  t.escribir('docs/specs/090-prueba/holdout/EO-1-alta.test.ts', `export const n: number = 1;\n// ${CANARIO}\n`);
  const s = correr(t, ['--tipos']);
  assert.equal(s.status, 0, s.stdout + s.stderr);
  assert.deepEqual(errores(s), []);
  assert.ok(ultima(s).startsWith('Ocultos revisados: 090 · exentas: 003 ('), ultima(s));
});

// ---------------------------------------------------------------- CA-8

test('CA-8: con el canario en un tipo roto, stdout y stderr no traen el canario ni texto de tsc', () => {
  const t = spec090('# Resultados\n');
  t.escribir('docs/specs/090-prueba/holdout/EO-1-alta.test.ts', `const n: number = '${CANARIO}';\nexport { n };\n`);
  const s = spawnSync(process.execPath, [script, '--tipos', '--raiz', t.raiz], { cwd: tmpdir(), encoding: 'utf8' });
  assert.equal(s.status, 1, s.stdout + s.stderr);
  // La salida es la cuenta fija del contrato y nada más que ::error:: y la última línea.
  assert.deepEqual(errores(s), ['::error::090: EO-1 · 1 errores de tipos']);
  verificarSinFuga(s, t.dir);
});

test('CA-8: --indice con un oculto que contiene el canario tampoco lo imprime', () => {
  const t = spec090('# Resultados\n\nEO-1 ↔ CA-1: sin contradicción\n');
  t.escribir('docs/specs/090-prueba/holdout/EO-2-baja.test.ts', `${CANARIO}\n`);
  const s = spawnSync(process.execPath, [script, '--indice', '--raiz', t.raiz], { cwd: tmpdir(), encoding: 'utf8' });
  assert.equal(s.status, 1, s.stdout + s.stderr);
  assert.deepEqual(errores(s), ['::error::090: EO-2 sin fila «EO-2 ↔ CA-…» en resultados.md']);
  verificarSinFuga(s, t.dir);
});

// ---------------------------------------------------------------- uso

test('uso: sin --indice ni --tipos sale con 2', () => {
  const t = arbol();
  const s = correr(t, []);
  assert.equal(s.status, 2, s.stdout + s.stderr);
});

// ---------------------------------------------------------------- CA-9

for (const modo of ['--indice', '--tipos']) {
  test(`CA-9: ${modo} contra el repositorio real sale verde y lista revisadas y exentas con su motivo`, () => {
    const s = spawnSync(process.execPath, [script, modo], { cwd: repoReal, encoding: 'utf8' });
    assert.equal(s.status, 0, s.stdout + s.stderr);
    assert.deepEqual(errores(s), []);
    assert.match(ultima(s), EXENTAS_FINAL);
  });
}
