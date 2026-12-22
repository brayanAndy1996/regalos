#!/usr/bin/env node
// Guarda de los escenarios ocultos (spec 028, ADR 0023, puntos 5 a 7). Node sin dependencias (solo node:*).
// No lee el contenido de ningún oculto: mira nombres de archivo, spec.md y resultados.md (--indice),
// y de tsc solo cuenta errores por archivo (--tipos); nunca imprime la salida del compilador.
//
// Uso: node scripts/ci-ocultos.mjs (--indice | --tipos) [--raiz <dir>] [--resumen <archivo>]
// Salida: 0 verde · 1 rojo (cada problema en una línea ::error::) · 2 uso o archivo ilegible.
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

// Specs que no se revisan, con su motivo (ADR 0023, punto 7). _plantilla no empieza por NNN y ya queda fuera.
const EXENTAS = {
  '003': 'congelada antes de la regla y en la suite de regresión',
  '004': 'congelada antes de la regla y en la suite de regresión',
  '005': 'congelada antes de la regla y en la suite de regresión',
};

const RE_EO_ARCHIVO = /^EO-(\d+)-.*\.test\.ts$/;

class ArchivoIlegible extends Error {}

function leerArgumentos(args) {
  const o = { modo: null, raiz: process.cwd(), resumen: null };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--indice' || a === '--tipos') {
      if (o.modo) return null;
      o.modo = a.slice(2);
    } else if ((a === '--raiz' || a === '--resumen') && i + 1 < args.length) {
      o[a.slice(2)] = args[++i];
    } else {
      return null;
    }
  }
  return o.modo ? o : null;
}

// Specs revisables: carpetas NNN-* (no exentas) con algún holdout/EO-<n>-*.test.ts. Solo readdir.
function specsRevisables(raiz) {
  const specs = path.join(raiz, 'docs', 'specs');
  const salida = [];
  for (const e of readdirSync(specs, { withFileTypes: true })) {
    if (!e.isDirectory() || !/^\d{3}-/.test(e.name)) continue;
    const nnn = e.name.slice(0, 3);
    if (Object.hasOwn(EXENTAS, nnn)) continue;
    const carpeta = path.join(specs, e.name);
    const holdout = path.join(carpeta, 'holdout');
    if (!existsSync(holdout)) continue;
    const eos = readdirSync(holdout, { withFileTypes: true })
      .filter((f) => f.isFile() && RE_EO_ARCHIVO.test(f.name))
      .map((f) => String(Number(RE_EO_ARCHIVO.exec(f.name)[1])))
      .sort((x, y) => Number(x) - Number(y));
    if (eos.length > 0) salida.push({ nnn, carpeta, holdout, eos });
  }
  return salida;
}

function leerArchivo(ruta) {
  try {
    return readFileSync(ruta, 'utf8');
  } catch {
    throw new ArchivoIlegible(`no se puede leer ${path.basename(ruta)}`);
  }
}

// Cada línea con «EO-<n> ↔» debe ser «EO-<n> ↔ CA-<m>[, CA-<k>…]: sin contradicción» con CA existentes.
function revisarIndice(spec, errores) {
  const { nnn, carpeta } = spec;
  const specMd = leerArchivo(path.join(carpeta, 'spec.md'));
  const resultados = leerArchivo(path.join(carpeta, 'resultados.md'));
  const conFila = new Set();
  const citados = new Set();
  resultados.split('\n').forEach((linea, i) => {
    const m = /EO-(\d+) ↔ (.*)$/.exec(linea);
    if (!m) return;
    const eo = String(Number(m[1]));
    citados.add(eo);
    if (!/: sin contradicción\s*$/.test(linea)) {
      errores.push(`${nnn}: resultados.md línea ${i + 1}: falta «: sin contradicción»`);
      return;
    }
    const cas = /^(CA-\d+(?:, CA-\d+)*): sin contradicción\s*$/.exec(m[2]);
    if (!cas) {
      errores.push(`${nnn}: resultados.md línea ${i + 1}: formato «EO-${eo} ↔ CA-…: sin contradicción»`);
      return;
    }
    for (const ca of cas[1].split(', ')) {
      if (!specMd.includes(`**${ca}**`)) {
        errores.push(`${nnn}: EO-${eo} ↔ ${ca}: ${ca} no existe en spec.md`);
      } else {
        conFila.add(eo);
      }
    }
  });
  for (const eo of spec.eos) {
    if (!conFila.has(eo)) errores.push(`${nnn}: EO-${eo} sin fila «EO-${eo} ↔ CA-…» en resultados.md`);
  }
  for (const eo of [...citados].sort((x, y) => Number(x) - Number(y))) {
    if (!spec.eos.includes(eo)) errores.push(`${nnn}: EO-${eo} citado en resultados.md sin archivo`);
  }
}

// Cuenta errores de tsc por EO (o «otros archivos»); la salida del compilador no sale del script.
function revisarTipos(spec, tsc, raiz, errores) {
  const { nnn, holdout } = spec;
  const tsconfig = path.join(holdout, 'tsconfig.json');
  if (!existsSync(tsconfig)) {
    errores.push(`${nnn}: falta holdout/tsconfig.json para comprobar los tipos`);
    return;
  }
  const r = spawnSync(process.execPath, [tsc, '--noEmit', '--pretty', 'false', '-p', tsconfig], {
    cwd: raiz,
    encoding: 'utf8',
  });
  if (r.error) throw new ArchivoIlegible(`no se puede correr tsc: ${r.error.code ?? 'error'}`);
  const cuentas = new Map();
  for (const linea of `${r.stdout}`.split('\n')) {
    const m = /^(.+?)\(\d+,\d+\): error TS\d+/.exec(linea);
    if (!m) continue;
    const eo = RE_EO_ARCHIVO.exec(path.basename(m[1]));
    const etiqueta = eo ? `EO-${String(Number(eo[1]))}` : 'otros archivos';
    cuentas.set(etiqueta, (cuentas.get(etiqueta) ?? 0) + 1);
  }
  for (const [etiqueta, k] of [...cuentas].sort(([x], [y]) => x.localeCompare(y, 'es', { numeric: true }))) {
    errores.push(`${nnn}: ${etiqueta} · ${k} errores de tipos`);
  }
  if (cuentas.size === 0 && r.status !== 0) {
    errores.push(`${nnn}: tsc salió con ${r.status ?? 1} sin errores por EO (revisa holdout/tsconfig.json)`);
  }
}

function resolverTsc() {
  const req = createRequire(import.meta.url);
  return path.join(path.dirname(req.resolve('typescript/package.json')), 'bin', 'tsc');
}

function principal(args) {
  const o = leerArgumentos(args);
  if (!o) {
    process.stderr.write('Uso: node scripts/ci-ocultos.mjs (--indice | --tipos) [--raiz <dir>] [--resumen <archivo>]\n');
    return 2;
  }
  const raiz = path.resolve(o.raiz);
  const errores = [];
  const revisadas = [];
  try {
    const tsc = o.modo === 'tipos' ? resolverTsc() : null;
    for (const spec of specsRevisables(raiz)) {
      revisadas.push(spec.nnn);
      if (o.modo === 'indice') revisarIndice(spec, errores);
      else revisarTipos(spec, tsc, raiz, errores);
    }
  } catch (e) {
    if (!(e instanceof ArchivoIlegible)) throw e;
    process.stdout.write(`::error::${e.message}\n`);
    return 2;
  }
  const exentas = Object.entries(EXENTAS).map(([n, motivo]) => `${n} (${motivo})`).join(', ');
  const ultima = `Ocultos revisados: ${revisadas.length ? revisadas.join(', ') : 'ninguno'} · exentas: ${exentas}`;
  process.stdout.write(errores.map((e) => `::error::${e}\n`).join('') + ultima + '\n');
  if (o.resumen) {
    const md = [`### Ocultos (--${o.modo})`, '', ...errores.map((e) => `- ${e}`), ...(errores.length ? [''] : []), ultima, ''];
    appendFileSync(path.resolve(o.resumen), md.join('\n') + '\n');
  }
  return errores.length ? 1 : 0;
}

process.exitCode = principal(process.argv.slice(2));
