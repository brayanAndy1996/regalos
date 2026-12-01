// Spec 005 · T7 · CA-17: cada punto de entrada. Recorre TODAS las rutas del contrato contra la app montada:
// sin declaración de acceso falla con su nombre; toda ruta no pública sin sesión → 401; una ruta montada sin
// meta impide arrancar. Públicas: `salud`, `ingresar` y `restablecer`. Datos inventados (Ley 29733).
import { oc } from '@orpc/contract';
import { SaludSalida, contrato, ROLES } from '@regalos/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  INEXISTENTE,
  codigoDe,
  hayBase,
  limpiarAcceso,
  montarApp,
  pedir,
  prepararBase,
  sembrarAcceso,
  type AppDePrueba,
  type Respuesta,
} from './apoyo.js';

const conBase = await hayBase();

interface RutaDelContrato {
  /** Nombre con punto, como en el contrato: `usuarios.listar`. */
  readonly nombre: string;
  readonly metodo: string;
  readonly ruta: string;
  readonly acceso: unknown;
}

function recorrer(nodo: unknown, prefijo: string[] = []): RutaDelContrato[] {
  if (typeof nodo !== 'object' || nodo === null) return [];
  const def = (nodo as { '~orpc'?: { route?: { method?: string; path?: string }; meta?: { acceso?: unknown } } })['~orpc'];
  if (def?.route?.path !== undefined) {
    return [
      {
        nombre: prefijo.join('.').replace(/^acceso\./, ''),
        metodo: def.route.method ?? 'GET',
        ruta: def.route.path,
        acceso: def.meta?.acceso,
      },
    ];
  }
  return Object.entries(nodo).flatMap(([k, v]) => recorrer(v, [...prefijo, k]));
}

const RUTAS = recorrer(contrato);
const PUBLICAS = ['salud', 'ingresar', 'restablecer'];
const NO_PUBLICAS = RUTAS.filter((r) => !PUBLICAS.includes(r.nombre));
const conId = (r: RutaDelContrato): string => r.ruta.replace('{id}', INEXISTENTE);

describe('CA-17 · el contrato declara el acceso de cada ruta (sin base)', () => {
  it('el recorrido encuentra las 15 rutas del contrato (salud, 6 de acceso y 8 de usuarios)', () => {
    expect(RUTAS.map((r) => r.nombre).sort()).toEqual(
      [
        'salud',
        'ingresar',
        'salir',
        'sesion',
        'cambiarContrasena',
        'cerrarOtrasSesiones',
        'restablecer',
        ...['listar', 'obtener', 'crear', 'suspender', 'reactivar', 'eliminar', 'generarEnlace', 'cerrarSesiones'].map((n) => `usuarios.${n}`),
      ].sort(),
    );
  });

  it.each(RUTAS)('la ruta $nombre declara acceso: «publico» o una lista no vacía de roles válidos', (r) => {
    const valido =
      r.acceso === 'publico' ||
      (Array.isArray(r.acceso) && r.acceso.length > 0 && r.acceso.every((rol) => (ROLES as readonly unknown[]).includes(rol)));
    expect(valido, `la ruta ${r.nombre} (${r.metodo} ${r.ruta}) no declara su acceso`).toBe(true);
  });

  it('solo salud, ingresar y restablecer son públicas', () => {
    expect(
      RUTAS.filter((r) => r.acceso === 'publico')
        .map((r) => r.nombre)
        .sort(),
    ).toEqual([...PUBLICAS].sort());
  });
});

describe.skipIf(!conBase)('CA-17 · recorrido de las rutas montadas', () => {
  let p: AppDePrueba;

  beforeAll(async () => {
    await prepararBase();
    p = await montarApp();
  });
  afterAll(async () => {
    await p?.cerrar();
    await limpiarAcceso();
  });
  beforeEach(async () => {
    p.reloj.reiniciar();
    await sembrarAcceso();
  });

  const llamar = (r: RutaDelContrato, o: Parameters<typeof pedir>[3] = {}): Promise<Respuesta> =>
    pedir(p.base, r.metodo, conId(r), o);

  it.each(NO_PUBLICAS)('$nombre ($metodo $ruta) sin sesión → 401 NO_AUTENTICADO', async (r) => {
    const res = await llamar(r);

    expect(res.status, res.resumen).toBe(401);
    expect(codigoDe(res)).toBe('NO_AUTENTICADO');
  });

  it('el cuerpo del 401 es el mismo en todas las rutas no públicas', async () => {
    const cuerpos = new Set<string>();
    for (const r of NO_PUBLICAS) cuerpos.add((await llamar(r)).texto);

    expect(cuerpos.size).toBe(1);
  });

  it.each(NO_PUBLICAS)('$nombre con una cookie falsa → 401 NO_AUTENTICADO', async (r) => {
    const res = await llamar(r, { token: 'A'.repeat(43) });

    expect(res.status, res.resumen).toBe(401);
    expect(codigoDe(res)).toBe('NO_AUTENTICADO');
  });

  it('salud es pública: 200 sin sesión', async () => {
    const res = await pedir(p.base, 'GET', '/salud');

    expect(res.status, res.resumen).toBe(200);
    expect(res.json).toEqual({ estado: 'ok', base: 'ok' });
  });

  it.each(['/acceso/ingresar', '/acceso/restablecer'])('%s es pública: sin sesión llega al caso de uso (400 por cuerpo vacío, no 401)', async (ruta) => {
    const res = await pedir(p.base, 'POST', ruta, { cuerpo: {} });

    expect(res.status, res.resumen).toBe(400);
  });

  it('ninguna ruta del contrato queda sin montar: ninguna responde 404 a una petición sin sesión', async () => {
    for (const r of RUTAS) {
      const res = await llamar(r);
      expect(res.status, `${r.nombre}: ${res.resumen}`).not.toBe(404);
    }
  });
});

describe.skipIf(!conBase)('CA-17 · una ruta montada sin meta impide arrancar', () => {
  afterAll(() => {
    vi.doUnmock('@regalos/contracts');
    vi.resetModules();
  });

  async function arrancarSin(quitar: (c: typeof contrato) => typeof contrato): Promise<'arrancó' | Error> {
    vi.resetModules();
    vi.doMock('@regalos/contracts', async (original) => {
      const real = await original<typeof import('@regalos/contracts')>();
      return { ...real, contrato: quitar(real.contrato) };
    });
    const { crearApp } = await import('../src/app.js');
    return montarApp({ crear: crearApp }).then(
      async (a) => {
        await a.cerrar();
        return 'arrancó' as const;
      },
      (e: unknown) => (e instanceof Error ? e : new Error(String(e))),
    );
  }

  it('salud sin meta: la app no arranca y el error nombra la ruta', async () => {
    const sinMeta = oc.route({ method: 'GET', path: '/salud' }).output(SaludSalida);

    const r = await arrancarSin((c) => ({ ...c, salud: sinMeta }) as typeof contrato);

    expect(r, 'la app arrancó con una ruta sin declaración de acceso').not.toBe('arrancó');
    expect((r as Error).message).toMatch(/salud/);
  });

  it('usuarios.listar sin meta: la app no arranca y el error nombra la ruta', async () => {
    const sinMeta = oc.route({ method: 'GET', path: '/acceso/usuarios' }).output(SaludSalida);

    const r = await arrancarSin(
      (c) => ({ ...c, acceso: { ...c.acceso, usuarios: { ...c.acceso.usuarios, listar: sinMeta } } }) as unknown as typeof contrato,
    );

    expect(r, 'la app arrancó con una ruta sin declaración de acceso').not.toBe('arrancó');
    expect((r as Error).message).toMatch(/listar|\/acceso\/usuarios/);
  });
});
