// Spec 005 · T7 · CA-12 (PA-3), parte de la API: límite por IP, `X-Forwarded-For` y reinicio de la app con el
// conteo vivo. El límite por celular, sus formatos y la ventana están en las pruebas de aplicación (T6).
// Datos inventados (Ley 29733): los celulares 98700000N no corresponden a nadie.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ANA,
  CELULAR_INEXISTENTE,
  CLAVE,
  Cliente,
  MINUTO,
  codigoDe,
  cookieDeSesion,
  hayBase,
  limpiarAcceso,
  montarApp,
  prepararBase,
  sembrarAcceso,
  type AppDePrueba,
  type Respuesta,
} from './apoyo.js';

const conBase = await hayBase();

const FALLOS_POR_IP = 30;
const FALLOS_POR_CELULAR = 5;
const celularN = (n: number): string => `98700${String(n).padStart(4, '0')}`;

describe.skipIf(!conBase)('CA-12 · intentos por IP y reinicio', () => {
  let p: AppDePrueba | undefined;
  let api: Cliente;

  beforeAll(async () => {
    await prepararBase();
  });
  afterAll(limpiarAcceso);
  beforeEach(async () => {
    await sembrarAcceso();
  });
  afterEach(async () => {
    await p?.cerrar();
    p = undefined;
  });

  async function montar(proxyConfiable: string[] = []): Promise<void> {
    p = await montarApp({ config: { proxyConfiable } });
    api = new Cliente(p.base);
  }

  function esBloqueo(r: Respuesta): boolean {
    return r.status === 429 && codigoDe(r) === 'DEMASIADOS_INTENTOS' && cookieDeSesion(r) === undefined;
  }

  async function fallar(n: number, cabeceras: (i: number) => Record<string, string> = () => ({})): Promise<void> {
    for (let i = 1; i <= n; i++) {
      const r = await api.ingresar(celularN(i), 'clave-errada-999', { cabeceras: cabeceras(i) });
      expect(r.status, `fallo ${i}: ${r.resumen}`).toBe(401);
      expect(codigoDe(r)).toBe('CREDENCIALES_INVALIDAS');
    }
  }

  describe('sin proxy de confianza (API_PROXY_CONFIABLE vacía)', () => {
    beforeEach(() => montar());

    it('30 fallos con celulares distintos → el siguiente, aun con la contraseña correcta, da 429 para esa IP', async () => {
      await fallar(FALLOS_POR_IP);

      const r = await api.ingresar('987654321', CLAVE);

      expect(esBloqueo(r), r.resumen).toBe(true);
    }, 60_000);

    it('a los 15 min vuelve a entrar', async () => {
      await fallar(FALLOS_POR_IP);
      expect(esBloqueo(await api.ingresar('987654321', CLAVE))).toBe(true);

      p!.reloj.avanzar(15 * MINUTO + 1_000);

      const r = await api.ingresar('987654321', CLAVE);
      expect(r.status, r.resumen).toBe(200);
      expect(r.json.usuario.id).toBe(ANA.id);
    }, 60_000);

    it('29 fallos no bloquean (el umbral es 30)', async () => {
      await fallar(FALLOS_POR_IP - 1);

      const r = await api.ingresar('987654321', CLAVE);

      expect(r.status, r.resumen).toBe(200);
    }, 60_000);

    it('un X-Forwarded-For del cliente no cambia la IP contada: cambiarlo en cada petición no evita el bloqueo', async () => {
      await fallar(FALLOS_POR_IP, (i) => ({ 'x-forwarded-for': `203.0.113.${i}` }));

      const r = await api.ingresar('987654321', CLAVE, { cabeceras: { 'x-forwarded-for': '198.51.100.77' } });

      expect(esBloqueo(r), r.resumen).toBe(true);
    }, 60_000);

    it('tampoco sirve Forwarded, X-Real-IP ni una lista en X-Forwarded-For', async () => {
      await fallar(FALLOS_POR_IP, (i) => ({
        'x-forwarded-for': `203.0.113.${i}, 198.51.100.${i}`,
        'x-real-ip': `192.0.2.${i}`,
        forwarded: `for=203.0.113.${i}`,
      }));

      const r = await api.ingresar('987654321', CLAVE, { cabeceras: { 'x-real-ip': '192.0.2.200', forwarded: 'for=203.0.113.200' } });

      expect(esBloqueo(r), r.resumen).toBe(true);
    }, 60_000);
  });

  describe('reinicio de la app con el conteo vivo', () => {
    it('5 fallos para un celular, se reinicia la API y el 6.º ingreso, aun con la contraseña correcta, da 429', async () => {
      await montar();
      for (let i = 1; i <= FALLOS_POR_CELULAR; i++) {
        const r = await api.ingresar('987654321', 'clave-errada-999');
        expect(r.status, `fallo ${i}: ${r.resumen}`).toBe(401);
      }
      const reloj = p!.reloj;
      await p!.cerrar();
      p = await montarApp({ reloj });
      api = new Cliente(p.base);

      const r = await api.ingresar('987654321', CLAVE);

      expect(esBloqueo(r), r.resumen).toBe(true);
    }, 60_000);

    it('con un celular inexistente la respuesta tras el reinicio es la misma que con uno existente', async () => {
      await montar();
      for (let i = 1; i <= FALLOS_POR_CELULAR; i++) {
        await api.ingresar('987654321', 'clave-errada-999');
        await api.ingresar(CELULAR_INEXISTENTE, 'clave-errada-999');
      }
      const reloj = p!.reloj;
      await p!.cerrar();
      p = await montarApp({ reloj });
      api = new Cliente(p.base);

      const existente = await api.ingresar('987654321', CLAVE);
      const inexistente = await api.ingresar(CELULAR_INEXISTENTE, CLAVE);

      expect(esBloqueo(existente), existente.resumen).toBe(true);
      expect(esBloqueo(inexistente), inexistente.resumen).toBe(true);
      expect(inexistente.texto).toBe(existente.texto);
    }, 60_000);

    it('el conteo por IP también sobrevive al reinicio', async () => {
      await montar();
      await fallar(FALLOS_POR_IP);
      const reloj = p!.reloj;
      await p!.cerrar();
      p = await montarApp({ reloj });
      api = new Cliente(p.base);

      const r = await api.ingresar('987654321', CLAVE);

      expect(esBloqueo(r), r.resumen).toBe(true);
    }, 60_000);
  });

  describe('con proxy de confianza (API_PROXY_CONFIABLE = 127.0.0.1, ::1)', () => {
    beforeEach(() => montar(['127.0.0.1', '::1']));

    it('la IP contada es la de X-Forwarded-For que fija el proxy: otra IP no está bloqueada', async () => {
      const cab = { 'x-forwarded-for': '203.0.113.10' };
      await fallar(FALLOS_POR_IP, () => cab);

      const mismaIp = await api.ingresar('987654321', CLAVE, { cabeceras: cab });
      const otraIp = await api.ingresar('987654321', CLAVE, { cabeceras: { 'x-forwarded-for': '203.0.113.11' } });

      expect(esBloqueo(mismaIp), mismaIp.resumen).toBe(true);
      expect(otraIp.status, otraIp.resumen).toBe(200);
    }, 60_000);

    it('las direcciones IPv6 de un mismo /64 cuentan como una sola IP', async () => {
      for (let i = 1; i <= FALLOS_POR_IP; i++) {
        const r = await api.ingresar(celularN(i), 'clave-errada-999', { cabeceras: { 'x-forwarded-for': `2001:db8:1:2::${i.toString(16)}` } });
        expect(r.status, `fallo ${i}: ${r.resumen}`).toBe(401);
      }

      const mismoBloque = await api.ingresar('987654321', CLAVE, { cabeceras: { 'x-forwarded-for': '2001:db8:1:2:ffff::1' } });
      const otroBloque = await api.ingresar('987654321', CLAVE, { cabeceras: { 'x-forwarded-for': '2001:db8:1:3::1' } });

      expect(esBloqueo(mismoBloque), mismoBloque.resumen).toBe(true);
      expect(otroBloque.status, otroBloque.resumen).toBe(200);
    }, 60_000);
  });
});
