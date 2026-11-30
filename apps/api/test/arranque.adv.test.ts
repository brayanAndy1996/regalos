// Spec 003 · T11 · Ronda adversarial 1 sobre el arranque real de la api (CA-8, CA-9).
// Compila a `node_modules/.cache/adv-dist` para no pisar el `dist` que compila arranque.test.ts en paralelo.
// Datos inventados (Ley 29733): celular 987654321.
import { spawnSync } from 'node:child_process';
import { createServer, type Server } from 'node:net';
import { rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { carpetaTemporal, ejecutar, lineas, puertoLibre, soloJson } from './proceso.js';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const CACHE = `${RAIZ}node_modules/.cache/`;
const SALIDA = `${CACHE}adv-dist`;
const MAIN = `${SALIDA}/main.js`;
const FIXTURE = `${CACHE}adv-proveedor-que-lanza.mjs`;
const TSC = `${RAIZ}node_modules/typescript/bin/tsc`;
const CELULAR = '987654321';

// Un proveedor que lanza al construirse con el celular en el mensaje: Nest falla dentro de `create`.
const CODIGO_FIXTURE = `
import 'reflect-metadata';
import { Injectable, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
class Hostil { constructor() { throw new Error('No hay stock para el cliente ${CELULAR}'); } }
Injectable()(Hostil);
const crear = NestFactory.create.bind(NestFactory);
NestFactory.create = (m, ...r) => { class M {} Module({ imports: [m], providers: [Hostil] })(M); return crear(M, ...r); };
`;

let tmp: ReturnType<typeof carpetaTemporal>;

beforeAll(() => {
  const r = spawnSync(
    process.execPath,
    [TSC, '-p', 'tsconfig.json', '--outDir', SALIDA, '--tsBuildInfoFile', `${SALIDA}.tsbuildinfo`],
    { cwd: RAIZ, encoding: 'utf8' },
  );
  if (r.status !== 0) throw new Error(`no compiló:\n${r.stdout}${r.stderr}`);
  writeFileSync(FIXTURE, CODIGO_FIXTURE);
  tmp = carpetaTemporal();
}, 300_000);

afterAll(() => {
  tmp?.borrar();
  rmSync(FIXTURE, { force: true });
});

function todasJson(salida: string): void {
  for (const l of lineas(salida)) expect(l.json, `línea que no es JSON: ${l.texto}`).toBeDefined();
}

describe('adversario · api', () => {
  it('un proveedor que lanza al iniciar Nest sale con 1, solo líneas JSON y sin el celular', async () => {
    const puerto = await puertoLibre();
    const r = await ejecutar(['--import', FIXTURE, MAIN], { env: { PORT: String(puerto) }, cwd: tmp.ruta, limiteMs: 20_000 });
    expect(r.codigo, r.salida).toBe(1);
    expect(r.salida).not.toContain(CELULAR);
    todasJson(r.salida);
  }, 40_000);

  it('el puerto ocupado sale con 1 por proceso.error_no_controlado con codigo EADDRINUSE', async () => {
    const puerto = await puertoLibre();
    const ocupante: Server = createServer();
    await new Promise<void>((listo) => ocupante.listen(puerto, listo));
    try {
      const r = await ejecutar([MAIN], { env: { PORT: String(puerto) }, cwd: tmp.ruta, limiteMs: 20_000 });
      expect(r.codigo, r.salida).toBe(1);
      todasJson(r.salida);
      expect(soloJson(r.salida)).toContainEqual(
        expect.objectContaining({
          evento: 'proceso.error_no_controlado',
          error: expect.objectContaining({ codigo: 'EADDRINUSE' }) as unknown,
        }),
      );
    } finally {
      await new Promise((listo) => ocupante.close(listo));
    }
  }, 40_000);
});
