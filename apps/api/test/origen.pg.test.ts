// Spec 005 · T7 · CA-9 (ASVS V4.2.2): las peticiones que modifican exigen `Origin` del panel.
// Datos inventados (Ley 29733).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ANA,
  BETO,
  CLAVE,
  CLAVE_NUEVA,
  Cliente,
  ORIGEN_ATAQUE,
  PANEL_URL,
  codigoDe,
  contarSesiones,
  cookieDeSesion,
  estadoDe,
  hayBase,
  limpiarAcceso,
  montarApp,
  pedir,
  prepararBase,
  sembrarAcceso,
  consultar,
  type AppDePrueba,
} from './apoyo.js';

const conBase = await hayBase();

describe.skipIf(!conBase)('CA-9 · Origin', () => {
  let p: AppDePrueba;
  let api: Cliente;
  let ana: string;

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
    ana = await api.ingresarYObtenerToken(ANA);
  });

  it.each([
    ['otro origen', ORIGEN_ATAQUE],
    ['el mismo host con otro puerto', 'http://localhost:3002'],
    ['el origen del panel con un sufijo', `${PANEL_URL}.ataque.example`],
    ['el origen del panel por https', 'https://localhost:3001'],
    ['null', 'null'],
    ['vacío', ''],
  ])('POST con cookie válida y Origin %s → 403 PROHIBIDO y nada cambia', async (_nombre, origen) => {
    const r = await api.accionSobre(ana, BETO.id, 'suspender', { origen });

    expect(r.status, r.resumen).toBe(403);
    expect(codigoDe(r)).toBe('PROHIBIDO');
    expect(await estadoDe(BETO.id)).toBe('activo');
  });

  it('POST con cookie válida y sin Origin → 403 PROHIBIDO y nada cambia', async () => {
    const r = await api.accionSobre(ana, BETO.id, 'suspender', { origen: null });

    expect(r.status, r.resumen).toBe(403);
    expect(codigoDe(r)).toBe('PROHIBIDO');
    expect(await estadoDe(BETO.id)).toBe('activo');
  });

  it('el rechazo por Origin no cierra la sesión ni la borra: con el Origin correcto la misma cookie sirve', async () => {
    const malo = await api.post('/salir', { token: ana, origen: ORIGEN_ATAQUE });
    expect(malo.status, malo.resumen).toBe(403);
    expect(await contarSesiones(ANA.id)).toBe(1);

    const bueno = await api.post('/salir', { token: ana, origen: PANEL_URL });
    expect(bueno.status, bueno.resumen).toBe(200);
    expect(await contarSesiones(ANA.id)).toBe(0);
  });

  it('cambiarContrasena y cerrarOtrasSesiones desde otro origen no cambian nada', async () => {
    const otra = await api.ingresarYObtenerToken(ANA);

    const a = await api.post('/contrasena', { token: ana, origen: ORIGEN_ATAQUE, cuerpo: { actual: CLAVE, nueva: CLAVE_NUEVA } });
    const b = await api.post('/sesiones/cerrar-otras', { token: ana, origen: null });

    expect(a.status, a.resumen).toBe(403);
    expect(b.status, b.resumen).toBe(403);
    expect((await api.sesion(otra)).status).toBe(200);
    expect((await api.ingresar('987654321', CLAVE)).status, 'la contraseña no cambió').toBe(200);
  });

  it('ingresar y restablecer también exigen el Origin del panel: sin él → 403 y sin cookie', async () => {
    for (const origen of [ORIGEN_ATAQUE, null]) {
      const i = await api.ingresar('987654321', CLAVE, { origen });
      expect(i.status, i.resumen).toBe(403);
      expect(codigoDe(i)).toBe('PROHIBIDO');
      expect(cookieDeSesion(i), 'sin cookie').toBeUndefined();
      const r = await api.post('/restablecer', { origen, cuerpo: { token: 'x'.repeat(43), nueva: CLAVE_NUEVA } });
      expect(r.status, r.resumen).toBe(403);
      expect(codigoDe(r)).toBe('PROHIBIDO');
    }
    expect(
      (await consultar<{ n: string }>('SELECT count(*) AS n FROM public.intentos_ingreso'))[0]?.n,
      'un Origin malo no cuenta como intento de ingreso',
    ).toBe('0');
  });

  it('un GET sin Origin funciona; con el Origin del panel también', async () => {
    const sin = await api.get('/sesion', { token: ana, origen: null });
    const con = await api.get('/sesion', { token: ana, origen: PANEL_URL });

    expect(sin.status, sin.resumen).toBe(200);
    expect(con.status, con.resumen).toBe(200);
  });

  it('el rechazo es idéntico con y sin sesión válida: 403 PROHIBIDO con el mismo cuerpo', async () => {
    const con = await api.accionSobre(ana, BETO.id, 'suspender', { origen: ORIGEN_ATAQUE });
    const sin = await pedir(p.base, 'POST', `/acceso/usuarios/${BETO.id}/suspender`, { origen: ORIGEN_ATAQUE });

    expect(con.status).toBe(403);
    expect(sin.status, sin.resumen).toBe(403);
    expect(sin.texto).toBe(con.texto);
  });
});
