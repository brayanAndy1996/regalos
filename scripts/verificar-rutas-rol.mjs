#!/usr/bin/env node
// Check de CI «Rutas por rol» (ADR 0017): por cada commit sin merge del rango lee el trailer `Rol: <rol>`
// (exactamente uno) y evalúa cada ruta tocada con la tabla del hook de roles, que es la única fuente.
// `Rol: usuario` omite el control de rutas y se lista en el resumen.
//
// Uso: node scripts/verificar-rutas-rol.mjs <base> <head> [<respaldo>] [--resumen <archivo>]
// (respaldo por defecto: origin/main; sin --resumen no se escribe resumen en archivo).
// Salida: 0 sin problemas · 1 violación o trailer inválido · 2 uso o error de git.
import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { REGLAS, razonRuta } from '../.claude/hooks/limites-rol.mjs';

const USO = 'Uso: node scripts/verificar-rutas-rol.mjs <base> <head> [<respaldo>] [--resumen <archivo>]';

const ROL_USUARIO = 'usuario';

class ErrorGit extends Error {}

function git(args, entrada) {
  const r = spawnSync('git', args, { encoding: 'utf8', input: entrada, maxBuffer: 256 * 1024 * 1024 });
  if (r.error || r.status !== 0) {
    throw new ErrorGit(`git ${args.join(' ')}: ${r.error ? r.error.message : r.stderr.trim()}`);
  }
  return r.stdout;
}

function existeCommit(ref) {
  const r = spawnSync('git', ['cat-file', '-e', `${ref}^{commit}`], { encoding: 'utf8' });
  return r.status === 0;
}

// Resuelve la base: vacía, ceros o inexistente (rama nueva, force-push) -> merge-base con el respaldo.
function resolverBase(base, head, respaldo) {
  if (base && !/^0+$/.test(base) && existeCommit(base)) return base;
  return git(['merge-base', respaldo, head]).trim();
}

// Rol del commit, o { problema } si el trailer falta, se repite o no existe en la tabla.
function leerRol(sha) {
  const mensaje = git(['show', '-s', '--format=%B', sha]);
  const trailers = git(['interpret-trailers', '--parse'], mensaje).split('\n');
  const roles = trailers
    .map((l) => /^Rol:[ \t]*(.*?)[ \t]*$/i.exec(l))
    .filter(Boolean)
    .map((m) => m[1]);
  if (roles.length === 0) return { problema: 'falta el trailer Rol' };
  if (roles.length > 1) return { problema: `hay ${roles.length} trailers Rol y debe haber uno` };
  const rol = roles[0].toLowerCase();
  if (rol !== ROL_USUARIO && !Object.hasOwn(REGLAS.roles, rol)) return { problema: `rol desconocido «${roles[0]}»` };
  return { rol };
}

// Rutas tocadas: incluye borradas y ambos lados de un renombre o copia.
function rutasTocadas(sha) {
  const t = git(['diff-tree', '-r', '-z', '--name-status', '-M', '--root', '--no-commit-id', sha]).split('\0');
  const rutas = [];
  for (let i = 0; i < t.length && t[i] !== ''; ) {
    const estado = t[i++];
    const cuantas = /^[RC]/.test(estado) ? 2 : 1;
    for (let k = 0; k < cuantas; k++) rutas.push(t[i++]);
  }
  return rutas;
}

// Separa los posicionales de `--resumen <archivo>`, que puede ir en cualquier posición.
function leerArgumentos(args) {
  const posicionales = [];
  let archivoResumen;
  let uso = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--resumen') {
      if (i + 1 >= args.length) uso = true;
      else archivoResumen = args[++i];
    } else {
      posicionales.push(args[i]);
    }
  }
  return { posicionales, archivoResumen, uso };
}

function main() {
  const { posicionales, archivoResumen, uso } = leerArgumentos(process.argv.slice(2));
  const [base, head, respaldo = 'origin/main'] = posicionales;
  if (uso || head === undefined || posicionales.length > 3) {
    process.stderr.write(`${USO}\n`);
    return 2;
  }
  const desde = resolverBase(base, head, respaldo);
  const commits = git(['rev-list', '--no-merges', '--reverse', `${desde}..${head}`]).split('\n').filter(Boolean);

  const lineas = [];
  const usuario = [];
  let fallos = 0;
  for (const sha of commits) {
    const corto = git(['rev-parse', '--short', sha]).trim();
    const { rol, problema } = leerRol(sha);
    if (problema) {
      lineas.push(`${corto}: ${problema}; cada commit lleva un trailer «Rol: <rol>»`);
      fallos++;
      continue;
    }
    if (rol === ROL_USUARIO) { usuario.push(corto); continue; }
    for (const ruta of rutasTocadas(sha)) {
      const razon = razonRuta(rol, ruta);
      if (razon) { lineas.push(`${corto} ${rol} ${ruta}: ${razon}`); fallos++; }
    }
  }

  const resumen = [
    ...lineas,
    `Rutas por rol: ${commits.length} commit(s) revisados, ${fallos} problema(s).`,
    usuario.length ? `Commits con Rol: ${ROL_USUARIO} (sin control de rutas): ${usuario.map((c) => `${c} ${ROL_USUARIO}`).join(', ')}` : null,
  ].filter(Boolean);
  process.stdout.write(`${resumen.join('\n')}\n`);

  if (archivoResumen) {
    const md = ['## Rutas por rol', '', ...resumen.map((l) => `- ${l}`), ''].join('\n');
    appendFileSync(archivoResumen, md + '\n');
  }
  return fallos > 0 ? 1 : 0;
}

try {
  process.exitCode = main();
} catch (e) {
  if (!(e instanceof ErrorGit)) throw e;
  process.stderr.write(`${e.message}\n`);
  process.exitCode = 2;
}
