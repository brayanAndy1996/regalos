// Spec 004 · T5 · CA-11 (tipo): `{ tiendaId }` literal no compila como `ContextoTienda`.
// Compila test/tipos/contexto.ts con las opciones de tsconfig.json del paquete (un tsconfig temporal
// fuera del repositorio que lo extiende). Corre en `test` (sin base): no necesita Postgres.
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { carpetaTemporal } from './proceso.js';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const TSC = join(RAIZ, 'node_modules/typescript/bin/tsc');
const tmp = carpetaTemporal();

afterAll(() => tmp.borrar());

/** Compila `archivos` con las opciones del paquete y devuelve código y salida de tsc. */
function compilarTipos(archivos: string[]): { codigo: number | null; salida: string } {
  const config = join(tmp.ruta, `tsconfig.${archivos.length}.json`);
  writeFileSync(
    config,
    JSON.stringify({
      extends: join(RAIZ, 'tsconfig.json'),
      compilerOptions: { noEmit: true, rootDir: '/', typeRoots: [join(RAIZ, 'node_modules/@types')], tsBuildInfoFile: null, incremental: false },
      include: [],
      files: archivos,
    }),
  );
  const r = spawnSync(process.execPath, [TSC, '-p', config], { cwd: RAIZ, encoding: 'utf8', timeout: 120_000 });
  return { codigo: r.status, salida: `${r.stdout}${r.stderr}` };
}

describe('ContextoTienda · tipo nominal (CA-11)', () => {
  it('cada @ts-expect-error de test/tipos/contexto.ts hace falta y lo correcto compila', () => {
    const r = compilarTipos([join(RAIZ, 'test/tipos/contexto.ts')]);
    expect(r.salida).not.toMatch(/TS2578/); // un @ts-expect-error sin error: la marca no protege
    expect(r.codigo, r.salida).toBe(0);
  }, 120_000);

  it('control: un literal sin @ts-expect-error hace fallar la compilación', () => {
    const archivo = join(tmp.ruta, 'literal.ts');
    writeFileSync(
      archivo,
      `import type { ContextoTienda } from ${JSON.stringify(join(RAIZ, 'src/index.js'))};\n` +
        `export const ctx: ContextoTienda = { tiendaId: '0192f0a0-0000-7000-8000-000000000001' };\n`,
    );
    const r = compilarTipos([archivo]);
    expect(r.codigo).not.toBe(0);
    expect(r.salida).toMatch(/literal\.ts\(2,\d+\): error TS2322/);
  }, 120_000);
});
