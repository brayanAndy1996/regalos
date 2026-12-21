import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// Pruebas de scripts/ci-tiempos.mjs (spec 028, CA-1 a CA-4). Todo con flujos, medidas y jobs.json inventados
// en os.tmpdir(); solo CA-1 corre contra el repositorio real.
const raizRepo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const script = path.join(raizRepo, 'scripts/ci-tiempos.mjs');
const temporales = [];
after(() => { for (const d of temporales) rmSync(d, { recursive: true, force: true }); });

const MEDIDA_BASE = {
  job: 'mutantes',
  paquete: 'packages/prueba',
  minutos: 25,
  fecha: '2026-12-21',
  forzado: true,
  evidencia: 'https://github.com/ejemplo/prueba/actions/runs/1',
};

// Flujo mínimo con los dos jobs exentos y la matriz de mutantes; `extra` agrega jobs y `filas` define la matriz.
function flujo({ filas = ['{ etiqueta: prueba, paquete: packages/prueba, timeout: 30 }'], extra = '' } = {}) {
  return [
    'name: CI de prueba',
    'jobs:',
    '  cambios:',
    '    name: Detectar si hay cambios de código',
    '    runs-on: ubuntu-latest',
    '    timeout-minutes: 5',
    '    steps:',
    '      - run: echo hola',
    '',
    '  mutantes:',
    '    name: Mutantes · ${{ matrix.etiqueta }}',
    '    runs-on: ubuntu-latest',
    '    strategy:',
    '      fail-fast: false',
    '      matrix:',
    '        include:',
    ...filas.map((f) => `          ${f.startsWith('#') ? '' : '- '}${f}`),
    '    timeout-minutes: ${{ matrix.timeout }}',
    '    steps:',
    '      - run: echo mutantes',
    '',
    extra,
    '  verificacion-final:',
    '    name: Verificación final',
    '    runs-on: ubuntu-latest',
    '    timeout-minutes: 5',
    '    steps:',
    '      - run: echo final',
    '',
  ].join('\n');
}

// Árbol temporal con flujo, medidas y (opcional) archivos de evidencia; devuelve rutas y ayudantes.
function entorno({ yaml = flujo(), medidas = [MEDIDA_BASE], archivos = {} } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'ci-tiempos-'));
  temporales.push(dir);
  const escribir = (ruta, texto) => {
    mkdirSync(path.dirname(path.join(dir, ruta)), { recursive: true });
    writeFileSync(path.join(dir, ruta), texto);
  };
  escribir('flujo.yml', yaml);
  escribir('medidas.json', JSON.stringify({ medidas }, null, 2));
  for (const [ruta, texto] of Object.entries(archivos)) escribir(ruta, texto);
  const correr = (extra = []) => {
    const r = spawnSync(
      'node',
      [script, '--raiz', dir, '--flujo', path.join(dir, 'flujo.yml'), '--medidas', path.join(dir, 'medidas.json'), ...extra],
      { cwd: dir, encoding: 'utf8' },
    );
    return { ...r, salida: `${r.stdout ?? ''}${r.stderr ?? ''}` };
  };
  return { dir, escribir, correr };
}

const lineas = (s) => s.salida.split('\n').map((l) => l.trimEnd()).filter(Boolean);
const error = (s, mensaje) => assert.ok(lineas(s).includes(`::error::${mensaje}`), `falta «::error::${mensaje}» en:\n${s.salida}`);
const rojo = (s) => assert.equal(s.status, 1, `se esperaba rojo (1):\n${s.salida}`);
const verde = (s) => assert.equal(s.status, 0, `se esperaba verde (0):\n${s.salida}`);

// ---------------------------------------------------------------- CA-1 (repositorio real)

test('CA-1: el repositorio real queda respaldado: seis de seis, sale 0', () => {
  const r = spawnSync('node', [script], { cwd: raizRepo, encoding: 'utf8' });
  const s = `${r.stdout}${r.stderr}`;
  assert.equal(r.status, 0, s);
  const ultima = r.stdout.trimEnd().split('\n').at(-1);
  assert.equal(ultima, 'Tiempos de CI respaldados: 6 de 6', s);
});

test('CA-1: .github/medidas-ci.json trae las seis filas y las de mutantes con forzado: true', () => {
  const { medidas } = JSON.parse(readFileSync(path.join(raizRepo, '.github/medidas-ci.json'), 'utf8'));
  const claves = medidas.map((m) => (m.job === 'mutantes' ? m.paquete : m.job)).sort();
  assert.deepEqual(claves, [
    'aislamiento-e2e',
    'apps/api',
    'integracion-docker',
    'packages/aplicacion',
    'packages/config',
    'packages/db',
  ]);
  for (const m of medidas.filter((x) => x.job === 'mutantes')) assert.equal(m.forzado, true, `${m.paquete} sin forzado: true`);
  for (const m of medidas) {
    assert.ok(Number.isFinite(m.minutos) && m.minutos > 0, `${m.job}: minutos`);
    assert.ok(m.fecha && m.evidencia, `${m.job}: fecha y evidencia`);
  }
});

// ---------------------------------------------------------------- CA-2

test('CA-2: timeout 30 con medida de 25,0 min -> rojo con la cuenta exacta', () => {
  const s = entorno().correr();
  rojo(s);
  error(s, 'packages/prueba: timeout 30 < 1,5 × 25,0 = 37,5');
});

test('CA-2: timeout 38 con la misma medida -> verde y cuenta 1 de 1', () => {
  const s = entorno({ yaml: flujo({ filas: ['{ etiqueta: prueba, paquete: packages/prueba, timeout: 38 }'] }) }).correr();
  verde(s);
  assert.equal(lineas(s).at(-1), 'Tiempos de CI respaldados: 1 de 1', s.salida);
  assert.ok(!s.salida.includes('::error::'), s.salida);
});

test('CA-2: timeout justo en 1,5 × medida (1,5 × 20,0 = 30,0 con timeout 30) es verde', () => {
  const e = entorno({
    yaml: flujo({ filas: ['{ etiqueta: prueba, paquete: packages/prueba, timeout: 30 }'] }),
    medidas: [{ ...MEDIDA_BASE, minutos: 20 }],
  });
  verde(e.correr());
});

// ---------------------------------------------------------------- CA-3

test('CA-3: una fila de la matriz sin medida -> rojo', () => {
  const s = entorno({
    yaml: flujo({
      filas: [
        '{ etiqueta: prueba, paquete: packages/prueba, timeout: 38 }',
        '{ etiqueta: otra, paquete: packages/otra, timeout: 60 }',
      ],
    }),
  }).correr();
  rojo(s);
  error(s, 'packages/otra: sin medida en .github/medidas-ci.json');
  assert.ok(!s.salida.includes('packages/prueba:'), `la fila respaldada no debe salir:\n${s.salida}`);
});

test('CA-3: una medida sin fila -> rojo (huérfana)', () => {
  const s = entorno({
    yaml: flujo({ filas: ['{ etiqueta: prueba, paquete: packages/prueba, timeout: 38 }'] }),
    medidas: [MEDIDA_BASE, { ...MEDIDA_BASE, paquete: 'packages/fantasma' }],
  }).correr();
  rojo(s);
  error(s, 'packages/fantasma: medida huérfana, sin job ni fila en el flujo');
});

test('CA-3: una medida de un job que ya no existe -> rojo (huérfana)', () => {
  const s = entorno({
    yaml: flujo({ filas: ['{ etiqueta: prueba, paquete: packages/prueba, timeout: 38 }'] }),
    medidas: [MEDIDA_BASE, { job: 'integracion-docker', minutos: 3, fecha: '2026-12-21', evidencia: 'https://example.com/run/1' }],
  }).correr();
  rojo(s);
  error(s, 'integracion-docker: medida huérfana, sin job ni fila en el flujo');
});

test('CA-3: una fila comentada deja su medida huérfana', () => {
  const s = entorno({
    yaml: flujo({
      filas: [
        '{ etiqueta: prueba, paquete: packages/prueba, timeout: 38 }',
        '# - { etiqueta: vieja, paquete: packages/comentada, timeout: 60 }',
      ],
    }),
    medidas: [MEDIDA_BASE, { ...MEDIDA_BASE, paquete: 'packages/comentada' }],
  }).correr();
  rojo(s);
  error(s, 'packages/comentada: medida huérfana, sin job ni fila en el flujo');
});

test('CA-3: un job nuevo pruebas-lentas con timeout-minutes: 20 y sin medida -> rojo', () => {
  const extra = [
    '  pruebas-lentas:',
    '    name: Pruebas lentas',
    '    runs-on: ubuntu-latest',
    '    timeout-minutes: 20',
    '    steps:',
    '      - run: echo lento',
    '',
  ].join('\n');
  const s = entorno({
    yaml: flujo({ filas: ['{ etiqueta: prueba, paquete: packages/prueba, timeout: 38 }'], extra }),
  }).correr();
  rojo(s);
  error(s, 'pruebas-lentas: sin medida en .github/medidas-ci.json');
});

test('CA-3: un job sin timeout-minutes -> rojo', () => {
  const extra = [
    '  sin-limite:',
    '    name: Sin límite',
    '    runs-on: ubuntu-latest',
    '    steps:',
    '      - run: echo sin limite',
    '',
  ].join('\n');
  const s = entorno({
    yaml: flujo({ filas: ['{ etiqueta: prueba, paquete: packages/prueba, timeout: 38 }'], extra }),
    medidas: [MEDIDA_BASE, { job: 'sin-limite', minutos: 2, fecha: '2026-12-21', evidencia: 'https://example.com/run/2' }],
  }).correr();
  rojo(s);
  error(s, 'sin-limite: sin timeout-minutes');
});

test('CA-3: una medida de mutantes con forzado: false -> rojo', () => {
  const s = entorno({
    yaml: flujo({ filas: ['{ etiqueta: prueba, paquete: packages/prueba, timeout: 38 }'] }),
    medidas: [{ ...MEDIDA_BASE, forzado: false }],
  }).correr();
  rojo(s);
  error(s, 'packages/prueba: medida de mutantes sin forzado: true (mide con --force, H-49)');
});

test('CA-3: una evidencia que apunta a una ruta inexistente -> rojo', () => {
  const s = entorno({
    yaml: flujo({ filas: ['{ etiqueta: prueba, paquete: packages/prueba, timeout: 38 }'] }),
    medidas: [{ ...MEDIDA_BASE, evidencia: 'docs/specs/999-nada/resultados.md' }],
  }).correr();
  rojo(s);
  error(s, 'packages/prueba: la evidencia docs/specs/999-nada/resultados.md no existe');
});

test('CA-3: una evidencia que es una ruta existente en --raiz -> verde; una URL https:// no se comprueba', () => {
  const e = entorno({
    yaml: flujo({ filas: ['{ etiqueta: prueba, paquete: packages/prueba, timeout: 38 }'] }),
    medidas: [{ ...MEDIDA_BASE, evidencia: 'docs/specs/999-ejemplo/resultados.md' }],
    archivos: { 'docs/specs/999-ejemplo/resultados.md': '# Resultados inventados\n' },
  });
  verde(e.correr());
});

test('CA-3: una medida de 250,0 min (1,5 × 250 = 375 > 360) -> rojo y pide partir el job', () => {
  const s = entorno({
    yaml: flujo({ filas: ['{ etiqueta: prueba, paquete: packages/prueba, timeout: 380 }'] }),
    medidas: [{ ...MEDIDA_BASE, minutos: 250 }],
  }).correr();
  rojo(s);
  error(s, 'packages/prueba: 1,5 × 250,0 = 375,0 > 360 (límite de GitHub): parte el job');
});

test('CA-3: cambios y verificacion-final sin medida -> verde (exentos)', () => {
  const s = entorno({ yaml: flujo({ filas: ['{ etiqueta: prueba, paquete: packages/prueba, timeout: 38 }'] }) }).correr();
  verde(s);
  assert.ok(!s.salida.includes('cambios'), `cambios no debe salir:\n${s.salida}`);
  assert.ok(!s.salida.includes('verificacion-final'), `verificacion-final no debe salir:\n${s.salida}`);
});

test('CA-3: varios problemas a la vez salen en líneas ::error:: separadas, una por problema', () => {
  const s = entorno({
    yaml: flujo({
      filas: [
        '{ etiqueta: prueba, paquete: packages/prueba, timeout: 30 }',
        '{ etiqueta: otra, paquete: packages/otra, timeout: 60 }',
      ],
    }),
  }).correr();
  rojo(s);
  error(s, 'packages/prueba: timeout 30 < 1,5 × 25,0 = 37,5');
  error(s, 'packages/otra: sin medida en .github/medidas-ci.json');
  assert.equal(lineas(s).filter((l) => l.startsWith('::error::')).length, 2, s.salida);
});

// ---------------------------------------------------------------- Forma de YAML no reconocida y uso

test('Forma de YAML no reconocida: timeout-minutes con otra expresión -> sale 2 y nombra el job', () => {
  const extra = [
    '  raro:',
    '    name: Job raro',
    '    runs-on: ubuntu-latest',
    '    timeout-minutes: ${{ inputs.minutos }}',
    '    steps:',
    '      - run: echo raro',
    '',
  ].join('\n');
  const s = entorno({ yaml: flujo({ filas: ['{ etiqueta: prueba, paquete: packages/prueba, timeout: 38 }'], extra }) }).correr();
  assert.equal(s.status, 2, s.salida);
  assert.ok(lineas(s).some((l) => l.startsWith('::error::') && l.includes('raro')), s.salida);
});

test('Forma de YAML no reconocida: una fila de la matriz que no es «- { … }» -> sale 2', () => {
  const yaml = flujo().replace(
    '          - { etiqueta: prueba, paquete: packages/prueba, timeout: 30 }',
    '          - etiqueta: prueba\n            paquete: packages/prueba\n            timeout: 30',
  );
  const s = entorno({ yaml }).correr();
  assert.equal(s.status, 2, s.salida);
  assert.ok(lineas(s).some((l) => l.startsWith('::error::') && l.includes('mutantes')), s.salida);
});

test('Uso: un --medidas ilegible o inexistente -> sale 2', () => {
  const e = entorno();
  const r = spawnSync('node', [script, '--raiz', e.dir, '--flujo', path.join(e.dir, 'flujo.yml'), '--medidas', path.join(e.dir, 'no-existe.json')], {
    cwd: e.dir,
    encoding: 'utf8',
  });
  assert.equal(r.status, 2, `${r.stdout}${r.stderr}`);
});

test('Uso: un --flujo inexistente -> sale 2', () => {
  const e = entorno();
  const r = spawnSync('node', [script, '--raiz', e.dir, '--flujo', path.join(e.dir, 'no-existe.yml'), '--medidas', path.join(e.dir, 'medidas.json')], {
    cwd: e.dir,
    encoding: 'utf8',
  });
  assert.equal(r.status, 2, `${r.stdout}${r.stderr}`);
});

// ---------------------------------------------------------------- CA-4 (--corrida)

const FLUJO_CORRIDA = flujo({
  filas: ['{ etiqueta: db, paquete: packages/db, timeout: 240 }'],
  extra: [
    '  integracion-docker:',
    '    name: Integración con Docker',
    '    runs-on: ubuntu-24.04',
    '    timeout-minutes: 25',
    '    steps:',
    '      - run: echo docker',
    '',
  ].join('\n'),
});
const MEDIDAS_CORRIDA = [
  { ...MEDIDA_BASE, paquete: 'packages/db', minutos: 139.2 },
  { job: 'integracion-docker', minutos: 3, fecha: '2026-12-21', evidencia: 'https://github.com/ejemplo/prueba/actions/runs/2' },
];

let contadorJobs = 0;
function jobsJson(...jobs) {
  return JSON.stringify({ total_count: jobs.length, jobs }, null, 2);
}
// Un job terminado entre dos horas del mismo día (inventadas).
function job(name, desde, hasta, conclusion = 'success', status = 'completed') {
  return {
    id: ++contadorJobs,
    name,
    status,
    conclusion,
    started_at: `2026-12-21T${desde}Z`,
    completed_at: `2026-12-21T${hasta}Z`,
  };
}
const JOBS_EXENTOS = [
  job('Detectar si hay cambios de código', '09:59:00', '10:00:00'),
  job('Verificación final', '13:20:00', '13:21:00'),
];

function corrida(jobs, { entorno: e = entorno({ yaml: FLUJO_CORRIDA, medidas: MEDIDAS_CORRIDA }) } = {}) {
  e.escribir('jobs.json', jobsJson(...jobs));
  return { e, s: e.correr(['--corrida', path.join(e.dir, 'jobs.json')]) };
}

test('CA-4: «Mutantes · db» de 10:00:00 a 13:20:00 (200,0 de 240 min, 83 %) -> rojo', () => {
  const { s } = corrida([job('Mutantes · db', '10:00:00', '13:20:00'), ...JOBS_EXENTOS]);
  rojo(s);
  error(s, 'Mutantes · db: 200,0 de 240 min (83 %): vuelve a medir con la corrida completa y actualiza .github/medidas-ci.json');
});

test('CA-4: 150,0 min (bajo el 80 %) -> verde y la línea de duración sale impresa', () => {
  const { s } = corrida([job('Mutantes · db', '10:00:00', '12:30:00'), ...JOBS_EXENTOS]);
  verde(s);
  assert.ok(lineas(s).some((l) => l.startsWith('Mutantes · db: 150,0 de 240 min (')), s.salida);
  assert.ok(!s.salida.includes('::error::'), s.salida);
});

test('CA-4: 139,2 min imprime «Mutantes · db: 139,2 de 240 min (58 %)»', () => {
  const { s } = corrida([job('Mutantes · db', '10:00:00', '12:19:12'), ...JOBS_EXENTOS]);
  verde(s);
  assert.ok(lineas(s).includes('Mutantes · db: 139,2 de 240 min (58 %)'), s.salida);
});

test('CA-4: justo el 80 % (192,0 de 240 min) no es rojo; el umbral es estricto', () => {
  const { s } = corrida([job('Mutantes · db', '10:00:00', '13:12:00'), ...JOBS_EXENTOS]);
  verde(s);
  assert.ok(lineas(s).some((l) => l.startsWith('Mutantes · db: 192,0 de 240 min (')), s.salida);
});

test('CA-4: un job fuera de matriz usa su propio timeout-minutes (21,0 de 25 min = 84 % -> rojo)', () => {
  const { s } = corrida([
    job('Mutantes · db', '10:00:00', '12:30:00'),
    job('Integración con Docker', '10:00:00', '10:21:00'),
    ...JOBS_EXENTOS,
  ]);
  rojo(s);
  error(s, 'Integración con Docker: 21,0 de 25 min (84 %): vuelve a medir con la corrida completa y actualiza .github/medidas-ci.json');
});

test('CA-4: un job saltado o cancelado no cuenta, aunque su duración pase el 80 %', () => {
  const { s } = corrida([
    job('Mutantes · db', '10:00:00', '12:30:00'),
    job('Integración con Docker', '10:00:00', '10:24:00', 'skipped'),
    ...JOBS_EXENTOS,
  ]);
  verde(s);
  assert.ok(!s.salida.includes('Integración con Docker'), `un job saltado no debe salir:\n${s.salida}`);

  const cancelado = corrida([
    job('Mutantes · db', '10:00:00', '13:30:00', 'cancelled'),
    job('Integración con Docker', '10:00:00', '10:05:00'),
    ...JOBS_EXENTOS,
  ]);
  verde(cancelado.s);
  assert.ok(!cancelado.s.salida.includes('Mutantes · db'), `un job cancelado no debe salir:\n${cancelado.s.salida}`);
});

test('CA-4: un job que no ha terminado (in_progress) no cuenta', () => {
  const enCurso = { ...job('Mutantes · db', '10:00:00', '13:30:00'), status: 'in_progress', conclusion: null, completed_at: null };
  const { s } = corrida([enCurso, ...JOBS_EXENTOS]);
  verde(s);
});

test('CA-4: un job terminado que no se empareja con el flujo y no es exento -> rojo', () => {
  const { s } = corrida([job('Mutantes · db', '10:00:00', '12:30:00'), job('Job desconocido', '10:00:00', '10:02:00'), ...JOBS_EXENTOS]);
  rojo(s);
  assert.ok(lineas(s).some((l) => l.startsWith('::error::') && l.includes('Job desconocido')), s.salida);
});

test('CA-4: los jobs exentos (cambios, verificacion-final) no se miden contra 80 % aunque tarden', () => {
  const { s } = corrida([
    job('Mutantes · db', '10:00:00', '12:30:00'),
    job('Detectar si hay cambios de código', '10:00:00', '10:09:00'),
    ...JOBS_EXENTOS.slice(1),
  ]);
  verde(s);
});

test('CA-4: --resumen agrega las duraciones al archivo indicado', () => {
  const e = entorno({ yaml: FLUJO_CORRIDA, medidas: MEDIDAS_CORRIDA });
  e.escribir('jobs.json', jobsJson(job('Mutantes · db', '10:00:00', '12:30:00'), ...JOBS_EXENTOS));
  const resumen = path.join(e.dir, 'resumen.md');
  writeFileSync(resumen, '## Previo\n');
  const s = e.correr(['--corrida', path.join(e.dir, 'jobs.json'), '--resumen', resumen]);
  verde(s);
  const texto = readFileSync(resumen, 'utf8');
  assert.ok(texto.startsWith('## Previo\n'), 'debe añadir, no reemplazar');
  assert.ok(texto.includes('Mutantes · db: 150,0 de 240 min'), texto);
});

test('CA-4: sin --corrida la guarda estática no necesita jobs.json y no lo lee', () => {
  const s = entorno({ yaml: flujo({ filas: ['{ etiqueta: prueba, paquete: packages/prueba, timeout: 38 }'] }) }).correr();
  verde(s);
});

test('CA-4: un jobs.json ilegible -> sale 2', () => {
  const e = entorno({ yaml: FLUJO_CORRIDA, medidas: MEDIDAS_CORRIDA });
  e.escribir('jobs.json', 'esto no es json');
  const s = e.correr(['--corrida', path.join(e.dir, 'jobs.json')]);
  assert.equal(s.status, 2, s.salida);
});
