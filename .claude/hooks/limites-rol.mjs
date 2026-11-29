#!/usr/bin/env node
// Hook PreToolUse: hace cumplir los límites de carpeta de cada rol.
// Identifica al subagente con `agent_type` del JSON de entrada
// (https://code.claude.com/docs/en/hooks). Sin `agent_type` = sesión principal: se permite todo.
//
// Bash (ADR 0017): el hook mira el TEXTO del comando; no es un límite de seguridad. Para los roles de la
// tabla: (1) salvo tester, bloquea todo comando que contenga `holdout`; (2) salvo tester, bloquea
// búsquedas recursivas sin ruta o con ruta ancestro de docs/specs/*/holdout/; (3) extrae los destinos
// de escritura y aplica a cada uno `razonRuta`, la misma regla de Write y Edit. No ve `node -e` ni
// `sh -c '…'`: esas escrituras las atrapa el CI «Rutas por rol» con esta misma tabla.
// Si el analizador falla, permite (el CI respalda); la regla de `holdout` no puede fallar.
//
// Para bloquear usa exit 2 con el motivo en stderr.
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';

// ---- TABLA DE REGLAS (ajustar aquí) ----
export const REGLAS = {
  // Rutas de pruebas (glob relativo a la raíz del proyecto).
  rutasPrueba: [
    '**/test/**', '**/tests/**', 'tests/**', '**/*.test.*', '**/*.spec.ts',
    'docs/specs/*/holdout/**',
  ],
  // Rutas que NO cuentan como prueba aunque coincidan.
  excepcionesPrueba: ['docs/specs/**/spec.md'],
  holdout: 'docs/specs/*/holdout/**',
  // Único rol que lee holdout.
  lectorHoldout: 'tester',
  roles: {
    // pruebas: true = puede escribir rutas de pruebas. escribe = globs permitidos fuera de pruebas.
    backend: { pruebas: false, escribe: ['apps/api/**', 'apps/worker/**', 'packages/dominio/**', 'packages/aplicacion/**', 'packages/db/**', 'packages/integraciones/**'] },
    frontend: { pruebas: false, escribe: ['apps/panel/**', 'apps/marketplace/**', 'packages/ui/**'] },
    movil: { pruebas: false, escribe: ['apps/repartidor/**'] },
    tester: { pruebas: true, escribe: ['docs/specs/*/resultados.md'], soloPruebas: true },
    adversario: { pruebas: true, escribe: [], soloPruebas: true },
    arquitecto: { pruebas: false, escribe: ['docs/**', 'packages/contracts/**', 'CLAUDE.md', '.claude/**'] },
    // Solo lo usa el check de CI (el orquestador es la sesión principal y no lleva agent_type).
    orquestador: { pruebas: false, escribe: ['docs/specs/ESTADO.md', 'docs/specs/HALLAZGOS.md', 'docs/specs/*/tasks.md'] },
    devops: { pruebas: false, escribe: ['infra/**', '.github/**', 'packages/config/**', 'scripts/**', 'turbo/**', '*', '.*', 'docs/specs/*/cierre.md', 'docs/specs/METRICAS.md', 'docs/specs/ESTADO.md'] },
  },
  herramientasEscritura: ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'],
  herramientasLectura: ['Read', 'Grep', 'Glob'],
  herramientasBash: ['Bash'],
};

export function globARegex(g) {
  let r = '';
  for (let i = 0; i < g.length; i++) {
    if (g.startsWith('**/', i)) { r += '(?:.*/)?'; i += 2; }
    else if (g.startsWith('**', i)) { r += '.*'; i += 1; }
    else if (g[i] === '*') r += '[^/]*';
    else r += g[i].replace(/[.+^${}()|[\]\\?]/g, '\\$&');
  }
  return new RegExp('^' + r + '$');
}
const coincide = (ruta, globs) => globs.some((g) => globARegex(g).test(ruta));
export const esRutaPrueba = (ruta) =>
  coincide(ruta, REGLAS.rutasPrueba) && !coincide(ruta, REGLAS.excepcionesPrueba);

function relativa(ruta, raiz) {
  const abs = path.resolve(raiz, ruta);
  return path.relative(raiz, abs).split(path.sep).join('/');
}

const REPORTAR = ' Si crees que la regla está mal, repórtalo como hallazgo en docs/specs/HALLAZGOS.md vía el orquestador; no la esquives.';

// Motivo por el que `rol` no puede escribir `rutaRelativa` (relativa a la raíz, con `/`), o null si puede.
// Única fuente de la evaluación de rutas: la usan `evaluar` (Write, Edit, Bash) y scripts/verificar-rutas-rol.mjs.
export function razonRuta(rol, rutaRelativa) {
  const regla = REGLAS.roles[rol];
  if (!regla) return null; // fuera de la tabla (p. ej. Explore): sin restricción de ruta
  if (esRutaPrueba(rutaRelativa)) return regla.pruebas ? null : 'ruta de pruebas';
  if (coincide(rutaRelativa, regla.escribe)) return null;
  return regla.soloPruebas ? 'solo escribe pruebas' : 'fuera de sus carpetas';
}

function mensajeEscritura(rol, rel, razon) {
  const regla = REGLAS.roles[rol];
  if (razon === 'ruta de pruebas') {
    return `Bloqueado: el rol «${rol}» intentó escribir «${rel}», que es una ruta de pruebas. Las pruebas las escriben solo tester y adversario (las pruebas definen qué es correcto).${REPORTAR}`;
  }
  const detalle = razon === 'solo escribe pruebas'
    ? `el rol «${rol}» solo escribe pruebas${regla.escribe.length ? ' y ' + regla.escribe.join(', ') : ''}`
    : `fuera de sus carpetas (${regla.escribe.join(', ')})`;
  return `Bloqueado: el rol «${rol}» intentó escribir «${rel}»: ${detalle}.${REPORTAR}`;
}

const mensajeHoldout = (rol, que) =>
  `Bloqueado: el rol «${rol}» intentó leer «${que}». Solo «${REGLAS.lectorHoldout}» lee los escenarios ocultos (holdout) para que nadie los use al implementar.${REPORTAR}`;

const mensajeBusqueda = (rol, que) =>
  `Bloqueado: el rol «${rol}» intentó una búsqueda recursiva «${que}» sin ruta o desde una carpeta que contiene docs/specs/*/holdout/. Indica una ruta acotada (p. ej. apps/api) para no recorrer los escenarios ocultos.${REPORTAR}`;

const recortar = (t) => (t.length > 80 ? t.slice(0, 77) + '...' : t);
const esGlob = (t) => /[*?[{]/.test(t);

// ---- Rutas: relativas a la raíz, o null si caen fuera del proyecto ----
function relativaDesde(ruta, cwd, raiz) {
  const rel = path.relative(raiz, path.resolve(cwd, ruta.replace(/\\/g, '/'))).split(path.sep).join('/');
  if (path.isAbsolute(rel) || rel === '..' || rel.startsWith('../')) return null;
  return rel;
}
function existe(ruta, cwd, tipo) {
  try { return statSync(path.resolve(cwd, ruta))[tipo](); } catch { return false; }
}

// Carpetas (y archivos de holdout) que un comodín o una ruta ancestro puede abarcar.
const CANDIDATOS_ANCESTRO = ['', 'docs', 'docs/specs', 'docs/specs/x', 'docs/specs/x/holdout', 'docs/specs/x/holdout/x.md'];
function esRutaAncestro(tok, cwd, raiz) {
  if (/[$`~]/.test(tok)) return true; // sin resolver
  const abs = path.resolve(cwd, tok.replace(/\\/g, '/'));
  const rel = path.relative(raiz, abs).split(path.sep).join('/');
  if (path.isAbsolute(rel)) return false; // otra unidad (Windows)
  if (rel === '') return true;
  if (rel === '..' || rel.startsWith('../')) {
    const resto = rel.split('/').filter((s) => s !== '..');
    return resto.length === 0 || esGlob(resto[0]); // contiene la raíz
  }
  if (esGlob(rel)) { const re = globARegex(rel); return CANDIDATOS_ANCESTRO.some((c) => re.test(c)); }
  const seg = rel.split('/');
  if (seg[0] !== 'docs') return false;
  if (seg.length === 1) return true;
  if (seg[1] !== 'specs') return false;
  if (seg.length === 2) return true;
  return seg.length === 3 && !existe(abs, cwd, 'isFile');
}

// ---- Análisis de texto de Bash ----
// Divide el comando en segmentos {palabras, destinos}. `\` es literal y se normaliza a `/` (rutas de Windows),
// salvo antes de `( ) ; | & < >`. Separa por | ; & ( ) ` $( y salto de línea; ignora comentarios, `>&n` y
// cuerpos de heredoc. `destinos` son los objetivos de `>`, `>>`, `2>`, `&>`.
function tokenizar(texto) {
  const segmentos = [];
  let seg = { palabras: [], destinos: [] };
  let palabra = '';
  let hay = false; // hay palabra aunque sea vacía ('')
  let modo = null; // qué hace la próxima palabra: 'redir' | 'salta' | 'heredoc'
  const heredocs = [];
  const cerrarPalabra = () => {
    if (!hay) return;
    if (modo === 'heredoc') heredocs.push(palabra);
    else if (modo === 'redir') seg.destinos.push(palabra.replace(/\\/g, '/'));
    else if (modo !== 'salta') seg.palabras.push(palabra.replace(/\\/g, '/'));
    modo = null; palabra = ''; hay = false;
  };
  const cerrarSegmento = () => {
    cerrarPalabra(); modo = null;
    if (seg.palabras.length || seg.destinos.length) segmentos.push(seg);
    seg = { palabras: [], destinos: [] };
  };
  const n = texto.length;
  for (let i = 0; i < n; i++) {
    const c = texto[i];
    if (c === "'" || c === '"') {
      hay = true;
      const j = texto.indexOf(c, i + 1);
      if (j < 0) { palabra += texto.slice(i + 1); break; }
      palabra += texto.slice(i + 1, j); i = j;
    } else if (c === '\n') {
      cerrarSegmento();
      while (heredocs.length) {
        const delim = heredocs.shift();
        while (i + 1 < n) {
          const fin = texto.indexOf('\n', i + 1);
          const linea = texto.slice(i + 1, fin < 0 ? n : fin);
          i = fin < 0 ? n : fin;
          if (linea.trim() === delim) break;
        }
      }
    } else if (c === ' ' || c === '\t' || c === '\r') {
      cerrarPalabra();
    } else if (c === '#' && !hay) {
      const fin = texto.indexOf('\n', i);
      i = fin < 0 ? n : fin - 1;
    } else if (c === '$' && texto[i + 1] === '(') {
      cerrarSegmento(); i++;
    } else if (c === '`' || c === '(' || c === ')' || c === ';' || c === '|') {
      cerrarSegmento();
    } else if (c === '&') {
      if (texto[i + 1] === '>') { cerrarPalabra(); i += texto[i + 2] === '>' ? 2 : 1; modo = 'redir'; }
      else cerrarSegmento();
    } else if (c === '>') {
      if (hay && /^\d+$/.test(palabra)) { palabra = ''; hay = false; } else cerrarPalabra();
      if (texto[i + 1] === '&' && /[0-9-]/.test(texto[i + 2] ?? '')) { // >&2, >&-
        i += 2; while (/[0-9-]/.test(texto[i + 1] ?? '')) i++;
        continue;
      }
      if (texto[i + 1] === '>' || texto[i + 1] === '|' || texto[i + 1] === '&') i++;
      modo = 'redir';
    } else if (c === '<') {
      cerrarPalabra();
      if (texto.startsWith('<<<', i)) { i += 2; modo = 'salta'; }
      else if (texto.startsWith('<<', i)) { i += texto[i + 2] === '-' ? 2 : 1; modo = 'heredoc'; }
      else { if (texto[i + 1] === '&') i++; modo = 'salta'; }
    } else if (c === '\\' && '();|&<>'.includes(texto[i + 1] ?? ' ')) {
      palabra += texto[++i]; hay = true;
    } else {
      palabra += c; hay = true;
    }
  }
  cerrarSegmento();
  return segmentos;
}

// Opciones estilo getopt. cortas: letras con valor (pegado o en el argumento siguiente); adjuntas: letras
// cuyo valor es el resto del grupo; largas: nombres con valor; fin: letra tras la cual el resto es sufijo.
function opciones(args, { cortas = '', adjuntas = '', largas = [], fin = '' } = {}) {
  const op = new Map(); const pos = []; const despues = [];
  let guiones = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (guiones) { despues.push(a); pos.push(a); continue; }
    if (a === '--') { guiones = true; continue; }
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      const nombre = eq < 0 ? a : a.slice(0, eq);
      if (eq >= 0) op.set(nombre, a.slice(eq + 1));
      else if (largas.includes(nombre.slice(2))) op.set(nombre, args[++i] ?? '');
      else op.set(nombre, true);
    } else if (a.length > 1 && a[0] === '-') {
      for (let k = 1; k < a.length; k++) {
        const ch = a[k];
        if (fin.includes(ch)) { op.set('-' + ch, true); break; }
        if (cortas.includes(ch)) { op.set('-' + ch, a.slice(k + 1) || (args[++i] ?? '')); break; }
        if (adjuntas.includes(ch)) { op.set('-' + ch, a.slice(k + 1)); break; }
        op.set('-' + ch, true);
      }
    } else pos.push(a);
  }
  return { op, pos, despues, guiones };
}

const ENVOLTURAS = new Set(['sudo', 'env', 'command', 'exec', 'nohup', 'time', 'nice', 'builtin', 'then', 'do', 'else', 'if', 'while', 'until', '{', '}', '!']);
function comando(palabras) {
  let i = 0; let envuelto = false;
  while (i < palabras.length) {
    const w = palabras[i];
    if (ENVOLTURAS.has(w)) { envuelto = true; i++; }
    else if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(w)) i++;
    else if (envuelto && w.startsWith('-')) i++;
    else break;
  }
  if (i >= palabras.length) return null;
  return { nombre: path.posix.basename(palabras[i]).replace(/\.exe$/i, '').toLowerCase(), args: palabras.slice(i + 1) };
}

// ---- Búsquedas recursivas: null si el comando no lo es; si lo es, las rutas que recibe ----
const LARGAS_GREP = ['regexp', 'file', 'max-count', 'after-context', 'before-context', 'context', 'directories', 'devices', 'include', 'exclude', 'exclude-from', 'exclude-dir', 'label', 'binary-files'];
const LARGAS_RG = ['regexp', 'file', 'glob', 'iglob', 'type', 'type-not', 'type-add', 'type-clear', 'max-count', 'threads', 'after-context', 'before-context', 'context', 'replace', 'max-depth', 'maxdepth', 'max-filesize', 'encoding', 'colors', 'color', 'sort', 'sortr', 'pre', 'pre-glob', 'ignore-file', 'context-separator', 'max-columns', 'engine', 'path-separator'];
function busquedaRecursiva(nombre, args) {
  if (nombre === 'grep' || nombre === 'egrep' || nombre === 'fgrep') {
    const { op, pos } = opciones(args, { cortas: 'efmABCdD', largas: LARGAS_GREP });
    const recursiva = op.has('-r') || op.has('-R') || op.has('--recursive') || op.has('--dereference-recursive')
      || op.get('-d') === 'recurse' || op.get('--directories') === 'recurse';
    if (!recursiva) return null;
    const explicito = op.has('-e') || op.has('-f') || op.has('--regexp') || op.has('--file');
    return explicito ? pos : pos.slice(1);
  }
  if (nombre === 'rg') {
    const { op, pos } = opciones(args, { cortas: 'efgtTABCmjMErd', largas: LARGAS_RG });
    if (op.has('--version') || op.has('--help') || op.has('-V') || op.has('-h') || op.has('--type-list')) return null;
    const sinPatron = op.has('-e') || op.has('-f') || op.has('--regexp') || op.has('--file') || op.has('--files');
    return sinPatron ? pos : pos.slice(1);
  }
  if (nombre === 'git') {
    let i = 0;
    while (i < args.length && args[i].startsWith('-')) i += ['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path'].includes(args[i]) ? 2 : 1;
    if (args[i] !== 'grep') return null;
    const { op, pos, despues, guiones } = opciones(args.slice(i + 1), { cortas: 'efmABC', largas: ['regexp', 'file', 'max-depth', 'threads', 'context', 'after-context', 'before-context', 'max-count'] });
    if (guiones) return despues;
    const explicito = op.has('-e') || op.has('-f') || op.has('--regexp') || op.has('--file');
    return explicito ? pos : pos.slice(1);
  }
  if (nombre === 'find') {
    let i = 0;
    while (i < args.length && /^-(?:[HLP]|O\d?)$/.test(args[i])) i++;
    const rutas = [];
    while (i < args.length && !/^[-(!,]/.test(args[i])) rutas.push(args[i++]);
    return rutas;
  }
  return null;
}

// ---- Destinos de escritura de un segmento: [{ t, dir? }] ----
function destinosEscritura(seg, cwd) {
  const salida = seg.destinos.map((t) => ({ t }));
  const cmd = comando(seg.palabras);
  if (!cmd) return salida;
  const { nombre, args } = cmd;
  const lista = (pos, dir) => pos.forEach((t) => salida.push({ t, dir }));
  switch (nombre) {
    case 'tee': lista(opciones(args).pos); break;
    case 'rm': case 'rmdir': case 'unlink': lista(opciones(args).pos, true); break;
    case 'mkdir': lista(opciones(args, { cortas: 'm', largas: ['mode'] }).pos, true); break;
    case 'touch': lista(opciones(args, { cortas: 'dtr', largas: ['date', 'reference', 'time'] }).pos); break;
    case 'truncate': lista(opciones(args, { cortas: 'sr', largas: ['size', 'reference'] }).pos); break;
    case 'dd': args.filter((a) => a.startsWith('of=')).forEach((a) => salida.push({ t: a.slice(3) })); break;
    case 'sed': {
      const { op, pos } = opciones(args, { cortas: 'efl', largas: ['expression', 'file', 'line-length'], fin: 'i' });
      if (!op.has('-i') && !op.has('--in-place')) break;
      if (pos[0] === '') pos.shift(); // sed -i '' (BSD)
      lista(op.has('-e') || op.has('-f') || op.has('--expression') || op.has('--file') ? pos : pos.slice(1));
      break;
    }
    case 'perl': {
      const { op, pos } = opciones(args, { cortas: 'eE', adjuntas: 'MmFIxVCdD', fin: 'i' });
      if (!op.has('-i')) break;
      lista(op.has('-e') || op.has('-E') ? pos : pos.slice(1));
      break;
    }
    case 'cp': case 'mv': case 'ln': {
      const { op, pos } = opciones(args, { cortas: 'tS', largas: ['target-directory', 'suffix'] });
      const objetivo = op.get('-t') || op.get('--target-directory');
      let fuentes; let destino;
      if (objetivo) { fuentes = pos; destino = objetivo; }
      else if (nombre === 'ln' && pos.length === 1) { fuentes = []; destino = pos[0].replace(/\/+$/, '').split('/').pop(); }
      else if (pos.length >= 2) { fuentes = pos.slice(0, -1); destino = pos[pos.length - 1]; }
      else break;
      const sinCarpeta = op.has('-T') || op.has('--no-target-directory');
      const esCarpeta = !sinCarpeta && (objetivo || fuentes.length > 1 || /\/\.?$/.test(destino) || existe(destino, cwd, 'isDirectory'));
      if (esCarpeta) fuentes.forEach((f) => salida.push({ t: destino.replace(/\/+$/, '') + '/' + (f.replace(/\/+$/, '').split('/').pop() || '') }));
      else salida.push({ t: destino });
      if (nombre === 'mv') fuentes.forEach((f) => salida.push({ t: f })); // lo movido deja de existir ahí
      break;
    }
    default:
  }
  return salida;
}

// mkdir, rm y rmdir actúan sobre carpetas: `apps/api/test` cuenta como ruta de pruebas aunque no termine en `/`.
function razonDirectorio(rol, rel) {
  const regla = REGLAS.roles[rol];
  if (!regla) return null;
  if (esRutaPrueba(rel + '/') && !esRutaPrueba(rel)) return regla.pruebas ? null : 'ruta de pruebas';
  return razonRuta(rol, rel);
}

function evaluarBash(rol, texto, cwd, raiz) {
  if (!REGLAS.roles[rol]) return null; // subagente fuera de la tabla
  const esLector = rol === REGLAS.lectorHoldout;
  if (!esLector && /holdout/i.test(texto)) return mensajeHoldout(rol, recortar(texto));
  try {
    for (const seg of tokenizar(texto)) {
      const cmd = comando(seg.palabras);
      if (!esLector && cmd) {
        const rutas = busquedaRecursiva(cmd.nombre, cmd.args);
        if (rutas && (rutas.length === 0 || rutas.some((r) => esRutaAncestro(r, cwd, raiz)))) {
          return mensajeBusqueda(rol, recortar([cmd.nombre, ...cmd.args].join(' ')));
        }
      }
      for (const { t, dir } of destinosEscritura(seg, cwd)) {
        if (!t || t === '-' || /[$`]/.test(t) || t.startsWith('~')) continue; // sin resolver: lo cubre el CI
        const rel = relativaDesde(t, cwd, raiz);
        if (rel === null || rel === '') continue; // fuera del proyecto (incluye /dev/null y /tmp)
        const razon = dir ? razonDirectorio(rol, rel) : razonRuta(rol, rel);
        if (razon) return mensajeEscritura(rol, rel, razon);
      }
    }
  } catch { /* si el analizador falla, permite: el CI respalda */ }
  return null;
}

// Devuelve null si se permite, o el motivo del bloqueo.
export function evaluar(entrada, raiz) {
  const rol = entrada.agent_type;
  if (!rol) return null; // sesión principal
  const { tool_name: herramienta, tool_input: ti = {} } = entrada;
  const cwd = entrada.cwd || raiz;
  if (REGLAS.herramientasBash.includes(herramienta)) return evaluarBash(rol, String(ti.command ?? ''), cwd, raiz);
  const esEscritura = REGLAS.herramientasEscritura.includes(herramienta);
  const esLectura = REGLAS.herramientasLectura.includes(herramienta);
  if (!esEscritura && !esLectura) return null;

  if (esLectura) {
    if (rol === REGLAS.lectorHoldout) return null;
    const candidatos = [ti.file_path, ti.path, ti.glob, herramienta === 'Glob' ? ti.pattern : null].filter(Boolean);
    for (const c of candidatos) {
      const rel = /holdout/.test(c) ? relativa(c, raiz) : c;
      if (coincide(rel, [REGLAS.holdout]) || /holdout/.test(c)) return mensajeHoldout(rol, c);
    }
    if (herramienta === 'Grep' && REGLAS.roles[rol] && (!ti.path || esRutaAncestro(ti.path, cwd, raiz))) {
      return mensajeBusqueda(rol, `Grep ${ti.pattern ?? ''} ${ti.path ?? '(sin ruta)'}`.trim());
    }
    return null;
  }

  const destino = ti.file_path ?? ti.notebook_path;
  if (!destino) return null;
  const rel = relativa(destino, raiz);
  const razon = razonRuta(rol, rel);
  return razon ? mensajeEscritura(rol, rel, razon) : null;
}

function main() {
  let entrada;
  try { entrada = JSON.parse(readFileSync(0, 'utf8')); } catch { process.exit(0); }
  const raiz = process.env.CLAUDE_PROJECT_DIR || entrada.cwd || process.cwd();
  let motivo = null;
  try { motivo = evaluar(entrada, raiz); } catch { process.exit(0); } // excepción del analizador: permite, el CI respalda
  if (motivo) { process.stderr.write(motivo + '\n'); process.exit(2); }
  process.exit(0);
}
import { fileURLToPath } from 'node:url';
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
