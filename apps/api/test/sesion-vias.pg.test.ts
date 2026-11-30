// Spec 005 · T7 · CA-6 (RF-004): una sesión deja de servir en la petición siguiente a cada vía de revocación.
// Escenario oculto 1 del plan de pruebas, parte visible. Datos inventados (Ley 29733).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ANA,
  BETO,
  CLAVE,
  CLAVE_NUEVA,
  Cliente,
  DANTE,
  T1,
  codigoDe,
  consultar,
  contarSesiones,
  hayBase,
  limpiarAcceso,
  montarApp,
  prepararBase,
  sembrarAcceso,
  type AppDePrueba,
} from './apoyo.js';

const conBase = await hayBase();

interface Via {
  readonly nombre: string;
  /** Ejecuta la vía; `betoA` es la sesión que debe caer, `betoB` otra sesión de Beto, `ana`/`dante` las de quienes actúan. */
  readonly ejecutar: (api: Cliente, s: { betoA: string; betoB: string; ana: string; dante: string }) => Promise<void>;
  /** Si la vía borra las filas de `sesiones` de Beto en la misma transacción. */
  readonly borraFilas: boolean;
  /** Si la sesión `betoB` también debe caer. */
  readonly caeBetoB: boolean;
}

const VIAS: readonly Via[] = [
  {
    nombre: '(a) Ana lo suspende',
    ejecutar: async (api, s) => {
      expect((await api.accionSobre(s.ana, BETO.id, 'suspender')).status).toBe(200);
    },
    borraFilas: true,
    caeBetoB: true,
  },
  {
    nombre: '(b) Ana lo elimina',
    ejecutar: async (api, s) => {
      expect((await api.accionSobre(s.ana, BETO.id, 'eliminar')).status).toBe(200);
    },
    borraFilas: true,
    caeBetoB: true,
  },
  {
    nombre: '(c) T1 pasa a suspendida en la base',
    ejecutar: async () => {
      await consultar("UPDATE public.tiendas SET estado = 'suspendida' WHERE id = $1", [T1.id]);
    },
    borraFilas: false,
    caeBetoB: true,
  },
  {
    nombre: '(d) Dante cierra sus sesiones',
    ejecutar: async (api, s) => {
      const r = await api.accionSobre(s.dante, BETO.id, 'cerrar-sesiones');
      expect(r.status, r.resumen).toBe(200);
    },
    borraFilas: true,
    caeBetoB: true,
  },
  {
    nombre: '(e) Beto restablece con un enlace',
    ejecutar: async (api, s) => {
      const g = await api.accionSobre(s.ana, BETO.id, 'enlace');
      expect(g.status, g.resumen).toBe(200);
      const token = new URL(g.json.enlace as string).hash.slice(1);
      const r = await api.post('/restablecer', { cuerpo: { token, nueva: CLAVE_NUEVA } });
      expect(r.status, r.resumen).toBe(200);
    },
    borraFilas: true,
    caeBetoB: true,
  },
  {
    nombre: '(f) Beto cambia su contraseña desde otra sesión',
    ejecutar: async (api, s) => {
      const r = await api.post('/contrasena', { token: s.betoB, cuerpo: { actual: CLAVE, nueva: CLAVE_NUEVA } });
      expect(r.status, r.resumen).toBe(200);
    },
    borraFilas: false,
    caeBetoB: false,
  },
];

describe.skipIf(!conBase)('CA-6 · la sesión cae en la petición siguiente', () => {
  let p: AppDePrueba;
  let api: Cliente;

  beforeAll(async () => {
    await prepararBase();
    p = await montarApp();
    api = new Cliente(p.base);
  });
  afterAll(async () => {
    await p?.cerrar();
    await limpiarAcceso();
  });
  beforeEach(async () => {
    p.reloj.reiniciar();
    await sembrarAcceso();
  });

  it.each(VIAS)('$nombre', async (via) => {
    const betoA = await api.ingresarYObtenerToken(BETO);
    const betoB = await api.ingresarYObtenerToken(BETO);
    const ana = await api.ingresarYObtenerToken(ANA);
    const dante = await api.ingresarYObtenerToken(DANTE);

    // Antes de la vía la sesión sirve: `sesion` 200 y `usuarios.listar` pasa la autenticación (un vendedor da 403, no 401).
    expect((await api.sesion(betoA)).status).toBe(200);
    expect((await api.listar(betoA)).status, 'antes: un vendedor autenticado no puede listar → 403').toBe(403);

    await via.ejecutar(api, { betoA, betoB, ana, dante });

    for (const [nombre, llamada] of [
      ['sesion', () => api.sesion(betoA)],
      ['usuarios.listar', () => api.listar(betoA)],
    ] as const) {
      const r = await llamada();
      expect(r.status, `${nombre} con la sesión revocada: ${r.resumen}`).toBe(401);
      expect(codigoDe(r)).toBe('NO_AUTENTICADO');
    }
    if (via.caeBetoB) expect((await api.sesion(betoB)).status, 'la otra sesión de Beto también cae').toBe(401);
    else expect((await api.sesion(betoB)).status, 'la sesión desde la que se cambió la contraseña se conserva').toBe(200);
    if (via.borraFilas) expect(await contarSesiones(BETO.id), 'las filas de sesiones se borran en la misma transacción').toBe(0);
    // Quien actúa no pierde la suya (salvo en (c), donde Ana también es de T1).
    if (via.nombre.startsWith('(c)')) expect((await api.sesion(ana)).status).toBe(401);
    else expect((await api.sesion(ana)).status).toBe(200);
  });

  it('(e) tras restablecer, Beto entra con la contraseña nueva y no con la anterior', async () => {
    const ana = await api.ingresarYObtenerToken(ANA);
    const g = await api.accionSobre(ana, BETO.id, 'enlace');
    const token = new URL(g.json.enlace as string).hash.slice(1);
    expect((await api.post('/restablecer', { cuerpo: { token, nueva: CLAVE_NUEVA } })).status).toBe(200);

    expect((await api.ingresar('987654322', CLAVE_NUEVA)).status).toBe(200);
    const vieja = await api.ingresar('987654322', CLAVE);
    expect(vieja.status).toBe(401);
    expect(codigoDe(vieja)).toBe('CREDENCIALES_INVALIDAS');
  });

  it('(f) con la contraseña actual errada cambiarContrasena da 401 y la sesión de Beto sigue', async () => {
    const betoA = await api.ingresarYObtenerToken(BETO);
    const betoB = await api.ingresarYObtenerToken(BETO);

    const r = await api.post('/contrasena', { token: betoB, cuerpo: { actual: 'clave-errada-999', nueva: CLAVE_NUEVA } });

    expect(r.status, r.resumen).toBe(401);
    expect(codigoDe(r)).toBe('CREDENCIALES_INVALIDAS');
    expect((await api.sesion(betoA)).status).toBe(200);
    expect((await api.sesion(betoB)).status).toBe(200);
  });
});
