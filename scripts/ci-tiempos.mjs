#!/usr/bin/env node
// Guarda de tiempos de CI (spec 028, ADR 0023, puntos 1 a 4). Node sin dependencias (solo node:*).
// Estática (job «cambios»): cada job y cada fila de la matriz `mutantes` de ci-completo.yml, salvo los exentos,
// tiene su medida en .github/medidas-ci.json; timeout >= 1,5 × minutos; 1,5 × minutos <= 360 (límite de GitHub);
// en mutantes, medida forzada (H-49); evidencia existente si no es URL https.
// Con --corrida <jobs.json> (job «Verificación final»): sale en rojo si un job terminado pasó el 80 % de su timeout.
//
// Uso: node scripts/ci-tiempos.mjs [--raiz <dir>] [--flujo <yml>] [--medidas <json>] [--resumen <archivo>] [--corrida <jobs.json>]
// Salida (stdout): una línea «::error::<problema>» por problema; con --corrida, la duración de cada job medido;
// la última línea es siempre «Tiempos de CI respaldados: <k> de <n>».
// Código: 0 verde · 1 rojo · 2 uso, archivo ilegible o forma de YAML que el lector no entiende.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

// Jobs que no se miden, con su motivo (ADR 0023, punto 2). En el flujo se emparejan por clave; en --corrida, por `name:`.
const EXENTOS = {
  cambios: 'solo decide si hay código; corre en segundos antes que el resto',
  'verificacion-final': 'juzga a los demás; corre al final y su duración no es trabajo que medir',
};

const LIMITE_GITHUB = 360; // minutos por job
const UMBRAL_USO = 0.8; // en --corrida, rojo si la duración pasa el 80 % del timeout (estricto)
const OPCIONES = { '--flujo': 'flujo', '--medidas': 'medidas', '--raiz': 'raiz', '--resumen': 'resumen', '--corrida': 'corrida' };
const USO = 'Uso: node scripts/ci-tiempos.mjs [--raiz <dir>] [--flujo <yml>] [--medidas <json>] [--resumen <archivo>] [--corrida <jobs.json>]';

class Uso extends Error {}

// Minutos con una decimal y coma (139,2), en enteros para no depender de flotantes al redondear.
const fmt = (x) => {
  const decimas = Math.round(x * 10);
  return `${Math.floor(decimas / 10)},${decimas % 10}`;
};
const sinComillas = (v) => v.replace(/^(['"])(.*)\1$/, '$2');

function leerArgumentos(args) {
  const o = { flujo: '.github/workflows/ci-completo.yml', medidas: '.github/medidas-ci.json', raiz: process.cwd(), resumen: null, corrida: null };
  for (let i = 0; i < args.length; i += 2) {
    if (!Object.hasOwn(OPCIONES, args[i]) || i + 1 >= args.length) return null;
    o[OPCIONES[args[i]]] = args[i + 1];
  }
  return o;
}

function leerTexto(ruta) {
  try {
    return readFileSync(ruta, 'utf8');
  } catch {
    throw new Uso(`No se puede leer ${ruta}`);
  }
}

function leerJson(ruta) {
  const texto = leerTexto(ruta);
  try {
    return JSON.parse(texto);
  } catch {
    throw new Uso(`${ruta} no es JSON válido`);
  }
}

// Lector restringido (ADR 0023, punto 4): claves de job a 2 espacios bajo `jobs:`; `name:`, `timeout-minutes:` y
// `strategy:` a 4; en la matriz, `include:` a 8 y filas «- { etiqueta, paquete, timeout }» a 10. Otra forma sale en 2.
// Las líneas que empiezan con «#» no cuentan.
function leerFlujo(texto) {
  const trabajos = [];
  let trabajo = null;
  let enJobs = false;
  let enEstrategia = false;
  let enInclude = false;
  for (const crudo of texto.split('\n')) {
    const linea = crudo.trimEnd();
    if (linea.trim() === '' || linea.trimStart().startsWith('#')) continue;
    const sangria = linea.length - linea.trimStart().length;
    if (sangria === 0) {
      enJobs = linea === 'jobs:';
      trabajo = null;
      continue;
    }
    if (!enJobs) continue;
    if (sangria === 2) {
      const m = /^ {2}([A-Za-z0-9_-]+):$/.exec(linea);
      if (!m) throw new Uso(`Forma de YAML no reconocida en el flujo: «${linea.trim()}»`);
      trabajo = { clave: m[1], nombre: null, timeout: undefined, timeoutDeMatriz: false, filas: [] };
      trabajos.push(trabajo);
      enEstrategia = false;
      enInclude = false;
      continue;
    }
    if (!trabajo) throw new Uso(`Forma de YAML no reconocida en el flujo: «${linea.trim()}»`);
    if (sangria === 4) {
      enEstrategia = false;
      enInclude = false;
      const m = /^ {4}([A-Za-z][A-Za-z0-9_-]*):\s*(.*)$/.exec(linea);
      if (!m) throw new Uso(`${trabajo.clave}: forma de YAML no reconocida «${linea.trim()}»`);
      const [, clave, valor] = m;
      if (clave === 'name') {
        trabajo.nombre = sinComillas(valor);
      } else if (clave === 'timeout-minutes') {
        if (/^\d+$/.test(valor)) trabajo.timeout = Number(valor);
        else if (/^\$\{\{\s*matrix\.timeout\s*\}\}$/.test(valor)) trabajo.timeoutDeMatriz = true;
        else throw new Uso(`${trabajo.clave}: timeout-minutes «${valor}» no es una forma reconocida`);
      } else if (clave === 'strategy') {
        enEstrategia = true;
      }
      continue;
    }
    if (enEstrategia && sangria === 6) {
      enInclude = false;
      continue;
    }
    if (enEstrategia && sangria === 8) {
      if (linea.trim() !== 'include:') throw new Uso(`${trabajo.clave}: matriz con una clave no reconocida «${linea.trim()}»`);
      enInclude = true;
      continue;
    }
    if (enInclude) {
      const m = /^ {10}- \{([^}]*)\}$/.exec(linea);
      if (!m) throw new Uso(`${trabajo.clave}: fila de la matriz no reconocida (usa «- { etiqueta: …, paquete: …, timeout: N }»)`);
      trabajo.filas.push(leerFila(m[1], trabajo.clave));
    }
  }
  return trabajos;
}

function leerFila(texto, clave) {
  const campos = {};
  for (const par of texto.split(',')) {
    const i = par.indexOf(':');
    if (i < 0) throw new Uso(`${clave}: fila de la matriz no reconocida`);
    campos[par.slice(0, i).trim()] = par.slice(i + 1).trim();
  }
  if (!campos.etiqueta || !campos.paquete || !/^\d+$/.test(campos.timeout ?? '')) {
    throw new Uso(`${clave}: fila de la matriz sin etiqueta, paquete o timeout entero`);
  }
  return { etiqueta: campos.etiqueta, paquete: campos.paquete, timeout: Number(campos.timeout) };
}

// Sustituye ${{ matrix.<campo> }} por el valor de la fila. Cualquier otra expresión sale en 2.
function expandir(plantilla, fila, clave) {
  const texto = plantilla.replace(/\$\{\{\s*matrix\.(\w+)\s*\}\}/g, (_, campo) => {
    if (!fila || !Object.hasOwn(fila, campo)) throw new Uso(`${clave}: nombre con matrix.${campo}, no reconocido`);
    return String(fila[campo]);
  });
  if (texto.includes('${{')) throw new Uso(`${clave}: nombre con una expresión no reconocida`);
  return texto;
}

// Elementos a medir: un job sin matriz, o una fila por cada job de matriz. Los exentos van incluidos y se saltan después.
function elementos(trabajos) {
  const salida = [];
  for (const t of trabajos) {
    const exento = Object.hasOwn(EXENTOS, t.clave);
    const plantilla = t.nombre ?? t.clave;
    if (t.filas.length > 0) {
      for (const fila of t.filas) {
        salida.push({ clave: t.clave, fila: true, paquete: fila.paquete, timeout: fila.timeout, nombre: expandir(plantilla, fila, t.clave), exento });
      }
    } else {
      if (t.timeoutDeMatriz) throw new Uso(`${t.clave}: timeout-minutes de matriz sin filas en include`);
      salida.push({ clave: t.clave, fila: false, paquete: undefined, timeout: t.timeout, nombre: expandir(plantilla, null, t.clave), exento });
    }
  }
  return salida;
}

const etiqueta = (item) => (item.fila ? item.paquete : item.clave);
const coincide = (item, m) => m.job === item.clave && (item.fila ? m.paquete === item.paquete : m.paquete === undefined);
const etiquetaMedida = (m) => (m.job === 'mutantes' ? String(m.paquete) : m.job);

function revisarItem(item, medida, raiz) {
  const et = etiqueta(item);
  if (!medida) return [`${et}: sin medida en .github/medidas-ci.json`];
  if (typeof medida.minutos !== 'number' || !Number.isFinite(medida.minutos) || medida.minutos <= 0) {
    return [`${et}: minutos no válidos en .github/medidas-ci.json`];
  }
  const errores = [];
  if (typeof medida.fecha !== 'string' || !medida.fecha || typeof medida.evidencia !== 'string' || !medida.evidencia) {
    errores.push(`${et}: falta fecha o evidencia en .github/medidas-ci.json`);
  }
  if (item.timeout === undefined) {
    errores.push(`${item.clave}: sin timeout-minutes`);
  } else {
    // Décimas enteras para no comparar flotantes: timeout < 1,5 × min ⇔ 20 × timeout < 3 × décimas.
    const decimas = Math.round(medida.minutos * 10);
    const tope = fmt(1.5 * medida.minutos);
    if (item.timeout * 20 < 3 * decimas) {
      errores.push(`${et}: timeout ${item.timeout} < 1,5 × ${fmt(medida.minutos)} = ${tope}`);
    }
    if (3 * decimas > LIMITE_GITHUB * 20) {
      errores.push(`${et}: 1,5 × ${fmt(medida.minutos)} = ${tope} > ${LIMITE_GITHUB} (límite de GitHub): parte el job`);
    }
  }
  if (item.fila && medida.forzado !== true) {
    errores.push(`${et}: medida de mutantes sin forzado: true (mide con --force, H-49)`);
  }
  if (typeof medida.evidencia === 'string' && medida.evidencia && !medida.evidencia.startsWith('https://')) {
    if (!existsSync(path.resolve(raiz, medida.evidencia))) errores.push(`${et}: la evidencia ${medida.evidencia} no existe`);
  }
  return errores;
}

function revisarEstatico(items, medidas, raiz) {
  const errores = [];
  const medibles = items.filter((i) => !i.exento);
  for (const m of medidas) {
    if (!medibles.some((i) => coincide(i, m))) errores.push(`${etiquetaMedida(m)}: medida huérfana, sin job ni fila en el flujo`);
  }
  let respaldados = 0;
  for (const item of medibles) {
    const antes = errores.length;
    errores.push(...revisarItem(item, medidas.find((m) => coincide(item, m)), raiz));
    if (errores.length === antes) respaldados++;
  }
  return { errores, respaldados, total: medibles.length };
}

// El nombre visible de una fila o job es exacto, o lleva un sufijo « (…)».
function emparejar(items, nombre) {
  return items.find((i) => i.nombre === nombre) ?? items.find((i) => nombre.startsWith(`${i.nombre} (`));
}

function revisarCorrida(ruta, items) {
  const datos = leerJson(ruta);
  if (!Array.isArray(datos?.jobs)) throw new Uso(`${ruta}: falta la lista «jobs» de la API de Actions`);
  const lineas = [];
  const errores = [];
  for (const trabajo of datos.jobs) {
    if (trabajo.status !== 'completed' || trabajo.conclusion === 'skipped' || trabajo.conclusion === 'cancelled') continue;
    const nombre = String(trabajo.name ?? '');
    const item = emparejar(items, nombre);
    if (!item) {
      errores.push(`${nombre}: job terminado sin emparejar con el flujo ni exento`);
      continue;
    }
    if (item.exento || item.timeout === undefined) continue;
    const ms = Date.parse(trabajo.completed_at) - Date.parse(trabajo.started_at);
    if (!Number.isFinite(ms)) {
      errores.push(`${item.nombre}: sin duración (falta started_at o completed_at)`);
      continue;
    }
    const pct = Math.round((ms * 100) / (item.timeout * 60000));
    const dur = `${fmt(ms / 60000)} de ${item.timeout} min (${pct} %)`;
    lineas.push(`${item.nombre}: ${dur}`);
    if (ms * 5 > item.timeout * 60000 * 4) {
      errores.push(`${item.nombre}: ${dur}: vuelve a medir con la corrida completa y actualiza .github/medidas-ci.json`);
    }
  }
  return { lineas, errores };
}

function ejecutar(args) {
  const o = leerArgumentos(args);
  if (!o) throw new Uso(USO);
  const raiz = path.resolve(o.raiz);
  const items = elementos(leerFlujo(leerTexto(path.resolve(raiz, o.flujo))));
  const medidas = leerJson(path.resolve(raiz, o.medidas));
  if (!Array.isArray(medidas?.medidas) || medidas.medidas.some((m) => typeof m !== 'object' || m === null || typeof m.job !== 'string')) {
    throw new Uso(`${o.medidas}: falta la lista «medidas» con su «job»`);
  }
  const estatico = revisarEstatico(items, medidas.medidas, raiz);
  const errores = [...estatico.errores];
  const lineas = [];
  if (o.corrida) {
    const corrida = revisarCorrida(path.resolve(o.corrida), items);
    errores.push(...corrida.errores);
    lineas.push(...corrida.lineas);
  }
  const cuenta = `Tiempos de CI respaldados: ${estatico.respaldados} de ${estatico.total}`;
  process.stdout.write([...errores.map((e) => `::error::${e}`), ...lineas, cuenta].join('\n') + '\n');
  if (o.resumen) {
    const bloque = ['', '## Tiempos de CI', '', ...lineas.map((l) => `- ${l}`), ...errores.map((e) => `- Rojo: ${e}`), '', cuenta, ''];
    appendFileSync(path.resolve(o.resumen), bloque.join('\n'));
  }
  return errores.length > 0 ? 1 : 0;
}

try {
  process.exitCode = ejecutar(process.argv.slice(2));
} catch (e) {
  if (!(e instanceof Uso)) throw e;
  process.stdout.write(`::error::${e.message}\n`);
  process.exitCode = 2;
}
