import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buscar, configPaquete, copiarEjemplos, correrSemgrep } from './ayuda-herramientas.mjs';

// CA-5: para cada regla de semgrep hay un ejemplo que la viola (carpeta `violacion/`) y uno corregido
// (carpeta `correcto/`). La regla debe marcar todos los archivos de `violacion/` y ninguno de `correcto/`.
const herramienta = buscar('semgrep');
if (!herramienta && process.env.CI) throw new Error('semgrep no está instalado y estamos en CI');

function archivos(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? archivos(p) : [p];
  });
}

const ejemplos = join(configPaquete, 'semgrep/ejemplos');
const reglas = readdirSync(ejemplos).filter((n) => statSync(join(ejemplos, n)).isDirectory());

describe.skipIf(!herramienta)('semgrep: ejemplos que violan y su corrección', () => {
  const carpeta = herramienta ? copiarEjemplos() : '';
  const hallazgos = herramienta ? correrSemgrep(carpeta, herramienta.entorno) : [];

  it('hay una carpeta de ejemplos por cada regla', () => {
    expect(reglas.length).toBeGreaterThan(0);
  });

  for (const regla of reglas) {
    it(`${regla}: detecta la violación`, () => {
      const violadores = archivos(join(ejemplos, regla, 'violacion')).map((a) => relative(ejemplos, a));
      expect(violadores.length).toBeGreaterThan(0);
      for (const v of violadores) {
        expect(hallazgos.some((h) => h.regla === regla && h.ruta === v), `${regla} no marcó ${v}`).toBe(true);
      }
    });

    it(`${regla}: no marca el ejemplo corregido`, () => {
      const correctos = archivos(join(ejemplos, regla, 'correcto')).map((a) => relative(ejemplos, a));
      expect(correctos.length).toBeGreaterThan(0);
      for (const c of correctos) {
        expect(hallazgos.filter((h) => h.ruta === c), `falso positivo sobre ${c}`).toEqual([]);
      }
    });
  }

  it('toda regla de semgrep tiene su carpeta de ejemplos', () => {
    const ids = new Set(hallazgos.map((h) => h.regla));
    for (const id of ids) expect(reglas).toContain(id);
  });
});
