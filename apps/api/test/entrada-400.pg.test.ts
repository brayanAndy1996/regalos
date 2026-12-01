// Spec 005 · T7 · CA-19 (parte de la API: un 400 de validación no repite la entrada) y CA-10 (129 caracteres).
// Datos inventados (Ley 29733).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ANA,
  CLAVE,
  CLAVE_NUEVA,
  Cliente,
  DANTE,
  consultar,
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

const LARGA = 'ñ'.repeat(129);
const NOMBRE_LARGO = 'Nombre-Inventado-'.repeat(6);
const CELULAR_MALO = '98765-celular-malo-777';

describe.skipIf(!conBase)('entrada hostil por HTTP · 400 sin eco', () => {
  let p: AppDePrueba;
  let api: Cliente;
  let dante: string;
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
    dante = await api.ingresarYObtenerToken(DANTE);
    ana = await api.ingresarYObtenerToken(ANA);
  });

  function sinEco(r: Respuesta, ...prohibidos: string[]): void {
    for (const texto of prohibidos) expect(r.texto, `el 400 repite «${texto.slice(0, 20)}…»`).not.toContain(texto);
    expect(r.texto).not.toMatch(/987\s?654\s?321|987-654-321|\+51/);
  }

  async function intentosRegistrados(): Promise<number> {
    return Number((await consultar<{ n: string }>('SELECT count(*) AS n FROM public.intentos_ingreso'))[0]?.n);
  }

  describe('ingresar', () => {
    it('contraseña de 129 caracteres → 400 sin calcular argon2 (no registra intento) y sin repetir celular ni contraseña', async () => {
      const r = await api.ingresar('987 654 321', LARGA);

      expect(r.status, r.resumen).toBe(400);
      expect(cookieDeSesion(r)).toBeUndefined();
      sinEco(r, LARGA, '987 654 321');
      expect(await intentosRegistrados(), 'un 400 de validación no cuenta como intento').toBe(0);
    });

    it('128 caracteres es válido: llega al caso de uso y da CREDENCIALES_INVALIDAS (401), no 400', async () => {
      const r = await api.ingresar('987654321', 'ñ'.repeat(128));

      expect(r.status, r.resumen).toBe(401);
    });

    it('una contraseña de más de 512 unidades → 400 sin eco', async () => {
      const enorme = 'x'.repeat(600);

      const r = await api.ingresar('987654321', enorme);

      expect(r.status, r.resumen).toBe(400);
      sinEco(r, enorme);
    });

    it.each([
      ['sin contraseña', { celular: '987654321' }],
      ['sin celular', { contrasena: CLAVE }],
      ['con celular de tipo número', { celular: 987654321, contrasena: CLAVE }],
      ['con contraseña de tipo número', { celular: '987654321', contrasena: 12345678 }],
    ])('cuerpo %s → 400 sin repetir el celular ni la contraseña', async (_nombre, cuerpo) => {
      const r = await api.post('/ingresar', { cuerpo });

      expect(r.status, r.resumen).toBe(400);
      sinEco(r, CLAVE, '987654321');
    });

    it('un celular de más de 32 caracteres → 400 sin eco', async () => {
      const largo = '9'.repeat(40);

      const r = await api.ingresar(largo, CLAVE);

      expect(r.status, r.resumen).toBe(400);
      sinEco(r, largo, CLAVE);
    });

    it('un celular malformado pero corto sigue el camino de las credenciales inválidas (401), como uno inexistente', async () => {
      const malo = await api.ingresar(CELULAR_MALO.slice(0, 20), CLAVE);
      const inexistente = await api.ingresar('987654399', CLAVE);

      expect(malo.status, malo.resumen).toBe(401);
      expect(malo.texto).toBe(inexistente.texto);
    });
  });

  describe('usuarios.crear', () => {
    it.each([
      ['celular malformado', { nombre: 'Gaby Inventada', celular: CELULAR_MALO, rol: 'operador' }, [CELULAR_MALO]],
      ['nombre de más de 80 caracteres', { nombre: NOMBRE_LARGO, celular: '987654330', rol: 'operador' }, [NOMBRE_LARGO, '987654330']],
      ['nombre vacío', { nombre: '   ', celular: '987654330', rol: 'operador' }, ['987654330']],
      ['rol inexistente', { nombre: 'Gaby Inventada', celular: '987654330', rol: 'superadministrador' }, ['superadministrador', '987654330']],
      ['celular de tipo número', { nombre: 'Gaby Inventada', celular: 987654330, rol: 'operador' }, ['987654330']],
    ])('%s → 400 sin repetir lo enviado y sin crear nada', async (_nombre, cuerpo, prohibidos) => {
      const r = await api.post('/usuarios', { token: dante, cuerpo });

      expect(r.status, r.resumen).toBe(400);
      sinEco(r, ...prohibidos, 'Gaby Inventada');
      expect(await consultar("SELECT 1 FROM public.usuarios WHERE nombre = 'Gaby Inventada'")).toHaveLength(0);
    });

    it('un rol de plataforma con tiendaId inyectado se rechaza antes de la base', async () => {
      const r = await api.post('/usuarios', {
        token: dante,
        cuerpo: { nombre: 'Gaby Inventada', celular: '987654330', rol: 'operador', tiendaId: '0192f0a0-0000-7000-8000-000000000001' },
      });

      expect(r.status, r.resumen).toBe(400);
      expect(await consultar("SELECT 1 FROM public.usuarios WHERE nombre = 'Gaby Inventada'")).toHaveLength(0);
    });
  });

  describe('cambiarContrasena y restablecer', () => {
    it('nueva de 129 caracteres → 400 sin eco y sin cambiar la contraseña', async () => {
      const r = await api.post('/contrasena', { token: ana, cuerpo: { actual: CLAVE, nueva: LARGA } });

      expect(r.status, r.resumen).toBe(400);
      sinEco(r, LARGA, CLAVE);
      expect((await api.ingresar('987654321', CLAVE)).status, 'la contraseña no cambió').toBe(200);
    });

    it('actual de 129 caracteres → 400 sin eco (no se calcula argon2 sobre ella)', async () => {
      const r = await api.post('/contrasena', { token: ana, cuerpo: { actual: LARGA, nueva: CLAVE_NUEVA } });

      expect(r.status, r.resumen).toBe(400);
      sinEco(r, LARGA, CLAVE_NUEVA);
    });

    it('restablecer con un token de más de 256 caracteres → 400 sin repetir el token ni la contraseña', async () => {
      const token = 'T'.repeat(300);

      const r = await api.post('/restablecer', { cuerpo: { token, nueva: CLAVE_NUEVA } });

      expect(r.status, r.resumen).toBe(400);
      sinEco(r, token, CLAVE_NUEVA);
    });

    it('restablecer con una contraseña de 129 caracteres → 400 sin eco', async () => {
      const r = await api.post('/restablecer', { cuerpo: { token: 'A'.repeat(43), nueva: LARGA } });

      expect(r.status, r.resumen).toBe(400);
      sinEco(r, LARGA, 'A'.repeat(43));
    });
  });
});
