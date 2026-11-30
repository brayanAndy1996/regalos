// Spec 005 · T6 · Enlaces de un solo uso (CA-13): activar la cuenta y restablecer la contraseña. 256 bits, solo su
// hash en la base, 24 h, `<PANEL_URL>/restablecer#<token>`. Datos inventados.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hayBase } from '../../../db/test/arnes/index.js';
import {
  crearUsuario,
  eliminarUsuario,
  generarEnlace,
  ingresar,
  restablecer,
  validarSesion,
} from '../../src/acceso/index.js';
import {
  CONTRASENA,
  HORA,
  IP_A,
  NUEVA,
  PANEL_URL,
  T2,
  U,
  abrirSesion,
  actorConSesion,
  alterar,
  cerrarAcceso,
  crearEntorno,
  enlacesDe,
  errorDe,
  hashDeContrasena,
  prepararAcceso,
  reiniciar,
  reiniciarIntentos,
  sesionesDe,
  sha256,
  sql,
  tokenDeEnlace,
  type Entorno,
} from './ayuda.js';

vi.setConfig({ testTimeout: 60_000 });
const conBase = await hayBase();

const INVALIDO = { code: 'ENLACE_INVALIDO', status: 400 } as const;
const CELULAR_NUEVO = '+51987654328';

describe.skipIf(!conBase)('enlaces de acceso', () => {
  beforeAll(prepararAcceso);
  afterAll(cerrarAcceso);

  let e: Entorno;
  beforeEach(async () => {
    e = crearEntorno();
    await reiniciar(e.reloj);
  });

  /** Dante crea a Gael (vendedor de T2) y devuelve su enlace de activación. */
  async function altaDeGael() {
    const dante = await actorConSesion(e.reloj, U.dante);
    const { usuario, enlace } = await crearUsuario(e.deps, dante, {
      nombre: 'Gael Inventado',
      celular: CELULAR_NUEVO,
      rol: 'vendedor',
      tiendaId: T2.id,
    });
    return { usuario, enlace, token: tokenDeEnlace(enlace), dante };
  }

  describe('alta y activación', () => {
    it('`crearUsuario` devuelve el usuario sin contraseña y el enlace con un token de 256 bits en el fragmento', async () => {
      const { usuario, enlace, token } = await altaDeGael();
      expect(usuario).toMatchObject({
        nombre: 'Gael Inventado',
        celular: CELULAR_NUEVO,
        rol: 'vendedor',
        tiendaId: T2.id,
        estado: 'activo',
        tieneContrasena: false,
      });
      expect(usuario.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      expect(enlace).toBe(`${PANEL_URL}/restablecer#${token}`);
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    });

    it('en la base: sin contraseña, y del enlace solo su SHA-256 con vencimiento a las 24 h', async () => {
      const { usuario, token } = await altaDeGael();
      expect(await hashDeContrasena(usuario.id)).toBeNull();
      const filas = await sql<{ h: Buffer; tipo: string; vence: string; creado: string }>(
        `SELECT token_hash AS h, tipo, floor(extract(epoch FROM vence_en) * 1000)::text AS vence,
                floor(extract(epoch FROM creado_en) * 1000)::text AS creado
           FROM public.enlaces_acceso WHERE usuario_id = $1`,
        [usuario.id],
      );
      expect(filas).toHaveLength(1);
      expect(filas[0]?.h.equals(sha256(token))).toBe(true);
      expect(filas[0]?.tipo).toBe('activacion');
      const ahora = e.reloj.ahora().getTime();
      expect(filas[0]?.creado).toBe(String(ahora));
      expect(filas[0]?.vence).toBe(String(ahora + 24 * HORA));
      const volcado = (await sql<{ t: string }>('SELECT t::text AS t FROM public.enlaces_acceso t')).map((f) => f.t).join('\n');
      expect(volcado).not.toContain(token);
    });

    it('hasta usar el enlace, ingresar da CREDENCIALES_INVALIDAS (CA-2), con cualquier contraseña', async () => {
      await altaDeGael();
      for (const contrasena of [CONTRASENA, NUEVA, '', 'null', 'undefined']) {
        await reiniciarIntentos();
        expect(await errorDe(ingresar(e.deps, { celular: CELULAR_NUEVO, contrasena, ip: IP_A }))).toMatchObject({
          code: 'CREDENCIALES_INVALIDAS',
        });
      }
    });

    it('`restablecer` con el token y una nueva: fija la contraseña, gasta el enlace y la persona puede ingresar', async () => {
      const { usuario, token } = await altaDeGael();
      await restablecer(e.deps, { token, nueva: NUEVA });
      expect(await enlacesDe(usuario.id)).toBe(0);
      expect((await hashDeContrasena(usuario.id))?.startsWith('$argon2id$')).toBe(true);
      const salida = await ingresar(e.deps, { celular: CELULAR_NUEVO, contrasena: NUEVA, ip: IP_A });
      expect(salida.usuario).toEqual({ id: usuario.id, nombre: 'Gael Inventado', rol: 'vendedor', tiendaId: T2.id });
    });

    it('`restablecer` cierra todas las sesiones del usuario y reinicia su conteo de intentos', async () => {
      const ana = await actorConSesion(e.reloj, U.ana);
      const s1 = await abrirSesion(e.reloj, U.beto);
      const s2 = await abrirSesion(e.reloj, U.beto);
      const { enlace } = await generarEnlace(e.deps, ana, U.beto.id);
      for (let i = 0; i < 5; i++) await errorDe(ingresar(e.deps, { celular: U.beto.celular, contrasena: 'incorrecta-1', ip: IP_A }));
      expect(await errorDe(ingresar(e.deps, { celular: U.beto.celular, contrasena: CONTRASENA, ip: IP_A }))).toMatchObject({
        code: 'DEMASIADOS_INTENTOS',
      });
      await restablecer(e.deps, { token: tokenDeEnlace(enlace), nueva: NUEVA });
      expect(await sesionesDe(U.beto.id)).toBe(0);
      for (const s of [s1, s2]) expect(await errorDe(validarSesion(e.deps, s.token))).toMatchObject({ code: 'NO_AUTENTICADO' });
      // El conteo del celular quedó en cero: entra sin esperar los 15 minutos.
      expect((await ingresar(e.deps, { celular: U.beto.celular, contrasena: NUEVA, ip: IP_A })).usuario.id).toBe(U.beto.id);
    });

    it('no toca las sesiones de otros usuarios', async () => {
      const ana = await actorConSesion(e.reloj, U.ana);
      const { enlace } = await generarEnlace(e.deps, ana, U.beto.id);
      await restablecer(e.deps, { token: tokenDeEnlace(enlace), nueva: NUEVA });
      expect((await validarSesion(e.deps, ana.token)).usuario.id).toBe(U.ana.id);
    });
  });

  describe('lo que no vale es ENLACE_INVALIDO, idéntico', () => {
    it('segundo uso, token alterado, el hash guardado como token, forma inválida y vacío', async () => {
      const { usuario, token } = await altaDeGael();
      await restablecer(e.deps, { token, nueva: NUEVA });
      const guardado = sha256(token);
      const casos = [
        token,
        alterar(token),
        guardado.toString('base64url'),
        guardado.toString('hex'),
        token.slice(0, -1),
        `${token}A`,
        '',
        'x'.repeat(256),
        'A'.repeat(43),
      ];
      const errores = [];
      for (const t of casos) errores.push(await errorDe(restablecer(e.deps, { token: t, nueva: 'otra-clave-INVENTADA-9' })));
      expect(errores[0]).toMatchObject(INVALIDO);
      for (const err of errores) expect(err).toEqual(errores[0]);
      // Nadie cambió la contraseña de Gael con esos intentos.
      expect((await ingresar(e.deps, { celular: CELULAR_NUEVO, contrasena: NUEVA, ip: IP_A })).usuario.id).toBe(usuario.id);
    });

    it('vence a las 24 h: a 24 h − 1 s sirve, a 24 h exactas y a 24 h + 1 s, no', async () => {
      const a = await altaDeGael();
      e.reloj.avanzar(24 * HORA - 1_000);
      await restablecer(e.deps, { token: a.token, nueva: NUEVA });

      await reiniciar(e.reloj);
      const b = await altaDeGael();
      e.reloj.avanzar(24 * HORA);
      expect(await errorDe(restablecer(e.deps, { token: b.token, nueva: NUEVA }))).toMatchObject(INVALIDO);

      await reiniciar(e.reloj);
      const c = await altaDeGael();
      e.reloj.avanzar(24 * HORA + 1_000);
      expect(await errorDe(restablecer(e.deps, { token: c.token, nueva: NUEVA }))).toMatchObject(INVALIDO);
      expect(await hashDeContrasena(c.usuario.id)).toBeNull();
    });

    it('un enlace anterior a uno nuevo deja de servir; el nuevo sí', async () => {
      const { usuario, token: viejo, dante } = await altaDeGael();
      const { enlace } = await generarEnlace(e.deps, dante, usuario.id);
      const nuevo = tokenDeEnlace(enlace);
      expect(nuevo).not.toBe(viejo);
      expect(await enlacesDe(usuario.id)).toBe(1);
      expect(await errorDe(restablecer(e.deps, { token: viejo, nueva: NUEVA }))).toMatchObject(INVALIDO);
      await restablecer(e.deps, { token: nuevo, nueva: NUEVA });
    });

    it('generar otro enlace para un usuario con contraseña es de restablecimiento y reemplaza al anterior', async () => {
      const ana = await actorConSesion(e.reloj, U.ana);
      const uno = await generarEnlace(e.deps, ana, U.beto.id);
      const dos = await generarEnlace(e.deps, ana, U.beto.id);
      expect(uno.enlace.startsWith(`${PANEL_URL}/restablecer#`)).toBe(true);
      expect(tokenDeEnlace(dos.enlace)).not.toBe(tokenDeEnlace(uno.enlace));
      const filas = await sql<{ tipo: string }>('SELECT tipo FROM public.enlaces_acceso WHERE usuario_id = $1', [U.beto.id]);
      expect(filas).toEqual([{ tipo: 'restablecimiento' }]);
      expect(await errorDe(restablecer(e.deps, { token: tokenDeEnlace(uno.enlace), nueva: NUEVA }))).toMatchObject(INVALIDO);
    });

    it('un enlace de otro usuario no sirve a los demás: no cambia la contraseña de Ana al usar el de Beto', async () => {
      const ana = await actorConSesion(e.reloj, U.ana);
      const antes = await hashDeContrasena(U.ana.id);
      const { enlace } = await generarEnlace(e.deps, ana, U.beto.id);
      await restablecer(e.deps, { token: tokenDeEnlace(enlace), nueva: NUEVA });
      expect(await hashDeContrasena(U.ana.id)).toBe(antes);
      expect(await hashDeContrasena(U.beto.id)).not.toBe(antes);
    });

    it('al eliminar al usuario, su enlace deja de servir y se borra', async () => {
      const { usuario, token, dante } = await altaDeGael();
      await eliminarUsuario(e.deps, dante, usuario.id);
      expect(await enlacesDe(usuario.id)).toBe(0);
      expect(await errorDe(restablecer(e.deps, { token, nueva: NUEVA }))).toMatchObject(INVALIDO);
    });

    it('con una nueva débil → CONTRASENA_DEBIL y el enlace no se gasta', async () => {
      const { usuario, token } = await altaDeGael();
      for (const nueva of ['abc1234', '12345678']) {
        expect(await errorDe(restablecer(e.deps, { token, nueva }))).toMatchObject({ code: 'CONTRASENA_DEBIL', status: 400 });
      }
      expect(await enlacesDe(usuario.id)).toBe(1);
      await restablecer(e.deps, { token, nueva: NUEVA });
    });
  });

  describe('simultáneos', () => {
    it('dos usos a la vez del mismo enlace: exactamente uno funciona', async () => {
      const { usuario, token } = await altaDeGael();
      const resultados = await Promise.allSettled([
        restablecer(e.deps, { token, nueva: 'primera-clave-INVENTADA' }),
        restablecer(e.deps, { token, nueva: 'segunda-clave-INVENTADA' }),
      ]);
      const buenos = resultados.filter((r) => r.status === 'fulfilled');
      const malos = resultados.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      expect(buenos).toHaveLength(1);
      expect(malos).toHaveLength(1);
      expect(malos[0]?.reason).toMatchObject(INVALIDO);
      // La contraseña es la del que ganó, y solo esa.
      const ganadora = resultados[0]?.status === 'fulfilled' ? 'primera-clave-INVENTADA' : 'segunda-clave-INVENTADA';
      const perdedora = ganadora === 'primera-clave-INVENTADA' ? 'segunda-clave-INVENTADA' : 'primera-clave-INVENTADA';
      expect(await errorDe(ingresar(e.deps, { celular: CELULAR_NUEVO, contrasena: perdedora, ip: IP_A }))).toMatchObject({
        code: 'CREDENCIALES_INVALIDAS',
      });
      await reiniciarIntentos();
      expect((await ingresar(e.deps, { celular: CELULAR_NUEVO, contrasena: ganadora, ip: IP_A })).usuario.id).toBe(usuario.id);
    });

    it('doce usos a la vez: exactamente uno y once ENLACE_INVALIDO', async () => {
      const { token } = await altaDeGael();
      const resultados = await Promise.allSettled(Array.from({ length: 12 }, (_, i) => restablecer(e.deps, { token, nueva: `clave-simultanea-${i}-X` })));
      expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      for (const r of resultados) {
        if (r.status === 'rejected') expect(r.reason).toMatchObject(INVALIDO);
      }
    });
  });

  it('el enlace usa el origen del panel de las dependencias, sin barra doble', async () => {
    const ana = await actorConSesion(e.reloj, U.ana);
    const { enlace } = await generarEnlace({ ...e.deps, panelUrl: 'http://localhost:3001' }, ana, U.beto.id);
    expect(enlace).toMatch(/^http:\/\/localhost:3001\/restablecer#[A-Za-z0-9_-]{43}$/);
  });
});
