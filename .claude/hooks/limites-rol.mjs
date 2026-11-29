#!/usr/bin/env node
// Hook PreToolUse: hace cumplir los límites de carpeta de cada rol.
// Identifica al subagente con `agent_type` del JSON de entrada
// (https://code.claude.com/docs/en/hooks). Sin `agent_type` = sesión principal: se permite todo.
//
// Bash: no se intenta parsear comandos arbitrarios. La restricción de Bash para los roles
// de implementación queda a cargo del campo `tools`/`disallowedTools` de cada agente y del CI.
//
// Para bloquear usa exit 2 con el motivo en stderr.
import { readFileSync } from 'node:fs';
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
    devops: { pruebas: false, escribe: ['infra/**', '.github/**', 'packages/config/**', 'scripts/**', 'turbo/**', '*', '.*', 'docs/specs/*/cierre.md', 'docs/specs/METRICAS.md', 'docs/specs/ESTADO.md'] },
  },
  herramientasEscritura: ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'],
  herramientasLectura: ['Read', 'Grep', 'Glob'],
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

// Devuelve null si se permite, o el motivo del bloqueo.
export function evaluar(entrada, raiz) {
  const rol = entrada.agent_type;
  if (!rol) return null; // sesión principal
  const { tool_name: herramienta, tool_input: ti = {} } = entrada;
  const esEscritura = REGLAS.herramientasEscritura.includes(herramienta);
  const esLectura = REGLAS.herramientasLectura.includes(herramienta);
  if (!esEscritura && !esLectura) return null;

  const reportar = ' Si crees que la regla está mal, repórtalo como hallazgo en docs/specs/HALLAZGOS.md vía el orquestador; no la esquives.';

  if (esLectura) {
    if (rol === REGLAS.lectorHoldout) return null;
    const candidatos = [ti.file_path, ti.path, ti.glob, herramienta === 'Glob' ? ti.pattern : null].filter(Boolean);
    for (const c of candidatos) {
      const rel = /holdout/.test(c) ? relativa(c, raiz) : c;
      if (coincide(rel, [REGLAS.holdout]) || /holdout/.test(c)) {
        return `Bloqueado: el rol «${rol}» intentó leer «${c}». Solo «${REGLAS.lectorHoldout}» lee los escenarios ocultos (holdout) para que nadie los use al implementar.${reportar}`;
      }
    }
    return null;
  }

  const destino = ti.file_path ?? ti.notebook_path;
  if (!destino) return null;
  const rel = relativa(destino, raiz);
  const regla = REGLAS.roles[rol];
  if (!regla) return null; // subagente fuera de la tabla (p. ej. Explore): sin restricción de ruta
  const prueba = esRutaPrueba(rel);
  if (prueba) {
    if (regla.pruebas) return null;
    return `Bloqueado: el rol «${rol}» intentó escribir «${rel}», que es una ruta de pruebas. Las pruebas las escriben solo tester y adversario (las pruebas definen qué es correcto).${reportar}`;
  }
  if (coincide(rel, regla.escribe)) return null;
  const razon = regla.soloPruebas
    ? `el rol «${rol}» solo escribe pruebas${regla.escribe.length ? ' y ' + regla.escribe.join(', ') : ''}`
    : `fuera de sus carpetas (${regla.escribe.join(', ')})`;
  return `Bloqueado: el rol «${rol}» intentó escribir «${rel}»: ${razon}.${reportar}`;
}

function main() {
  let entrada;
  try { entrada = JSON.parse(readFileSync(0, 'utf8')); } catch { process.exit(0); }
  const raiz = process.env.CLAUDE_PROJECT_DIR || entrada.cwd || process.cwd();
  const motivo = evaluar(entrada, raiz);
  if (motivo) { process.stderr.write(motivo + '\n'); process.exit(2); }
  process.exit(0);
}
import { fileURLToPath } from 'node:url';
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
