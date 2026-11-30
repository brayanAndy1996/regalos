// Spec 003 · T11 · Ronda adversarial 1 sobre el arranque real de migraciones (CA-1, CA-9).
// Compila a `node_modules/.cache/adv/dist` para no pisar el `dist` de las pruebas de T5, y enlaza
// `node_modules/.cache/adv/migraciones` a la carpeta real: migrar.js la busca en `../migraciones`.
// Datos inventados (Ley 29733): clave clave-INVENTADA-123.
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, symlinkSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { carpetaTemporal, ejecutar, lineas, puertoLibre } from './proceso.js';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const BASE = `${RAIZ}node_modules/.cache/adv`;
const SALIDA = `${BASE}/dist`;
const PRINCIPAL = `${SALIDA}/migrar.js`;
const TSC = `${RAIZ}node_modules/typescript/bin/tsc`;
const CLAVE = 'clave-INVENTADA-123';

let tmp: ReturnType<typeof carpetaTemporal>;

beforeAll(() => {
  const r = spawnSync(
    process.execPath,
    [TSC, '-p', 'tsconfig.json', '--outDir', SALIDA, '--tsBuildInfoFile', `${SALIDA}.tsbuildinfo`],
    { cwd: RAIZ, encoding: 'utf8' },
  );
  if (r.status !== 0) throw new Error(`no compiló:\n${r.stdout}${r.stderr}`);
  mkdirSync(BASE, { recursive: true });
  rmSync(`${BASE}/migraciones`, { recursive: true, force: true });
  symlinkSync(`${RAIZ}migraciones`, `${BASE}/migraciones`, 'dir');
  tmp = carpetaTemporal();
}, 300_000);

afterAll(() => tmp?.borrar());

describe('adversario · migraciones', () => {
  // Hallazgo A-3 (media): DrizzleQueryError lleva ECONNREFUSED en cause y serializarError no lo lee: sale sin codigo.
  it('con la base inalcanzable sale con 1, una línea JSON con error.codigo y sin la clave ni la URL', async () => {
    // Un puerto libre en 127.0.0.1: nadie escucha, la conexión se rechaza.
    const puerto = await puertoLibre();
    const r = await ejecutar([PRINCIPAL], {
      // 004: también la URL de la cola (regalos_cola), con su clave inventada.
      env: {
        DATABASE_URL: `postgres://u:${CLAVE}@127.0.0.1:${puerto}/x`,
        DATABASE_URL_COLA: `postgres://c:${CLAVE}@127.0.0.1:${puerto}/x`,
      },
      cwd: tmp.ruta,
      limiteMs: 20_000,
    });
    expect(r.codigo, r.salida).toBe(1);
    expect(r.salida).not.toContain(CLAVE);
    expect(r.salida).not.toContain('postgres://');
    const todas = lineas(r.salida);
    for (const l of todas) expect(l.json, `línea que no es JSON: ${l.texto}`).toBeDefined();
    const final = todas.at(-1)?.json;
    expect(final).toMatchObject({ servicio: 'migraciones', evento: 'proceso.error_no_controlado' });
    // ECONNREFUSED viaja en la causa: sin él, el registro no dice por qué no arrancó.
    expect(final?.error).toEqual(expect.objectContaining({ codigo: 'ECONNREFUSED' }));
  }, 40_000);
});
