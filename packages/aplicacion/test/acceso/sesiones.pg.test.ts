// Spec 005 · T6 · Validación de la sesión en cada petición y su cierre (CA-5 a CA-8, CA-11; RF-004).
// «De inmediato» = la primera petición que empieza después de confirmar el cambio (spec.md, Riesgos conocidos).
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hayBase } from '../../../db/test/arnes/index.js';
import {
  cambiarContrasena,
  cerrarOtrasSesiones,
  cerrarSesionesDeUsuario,
  eliminarUsuario,
  generarEnlace,
  ingresar,
  restablecer,
  salir,
  suspenderUsuario,
  validarSesion,
} from '../../src/acceso/index.js';
import {
  CONTRASENA,
  DIA,
  HORA,
  IP_A,
  NUEVA,
  T1,
  U,
  abrirSesion,
  actorConSesion,
  actorDe,
  alterar,
  cerrarAcceso,
  conFalla,
  causaContiene,
  contar,
  crearEntorno,
  errorDe,
  fijarEstadoTienda,
  fijarEstadoUsuario,
  hashDeContrasena,
  prepararAcceso,
  reiniciar,
  sesionesDe,
  sql,
  tokenDeEnlace,
  usuarioSesion,
  type Entorno,
  type UsuarioPrueba,
} from './ayuda.js';

vi.setConfig({ testTimeout: 120_000 });
const conBase = await hayBase();

const NO_AUTENTICADO = { code: 'NO_AUTENTICADO', status: 401 } as const;

describe.skipIf(!conBase)('sesiones', () => {
  beforeAll(prepararAcceso);
  afterAll(cerrarAcceso);

  let e: Entorno;
  beforeEach(async () => {
    e = crearEntorno();
    await reiniciar(e.reloj);
  });

  describe('validarSesion (CA-5)', () => {
    it('con una sesión vigente devuelve el usuario, el id de la sesión y su fin', async () => {
      const s = await abrirSesion(e.reloj, U.ana);
      const v = await validarSesion(e.deps, s.token);
      expect(v.usuario).toEqual(usuarioSesion(U.ana));
      expect(v.sesionId).toBe(s.sesionId);
      expect(v.venceEn).toEqual(new Date(e.reloj.ahora().getTime() + 90 * DIA));
    });

    it('cada petición renueva el último uso con la hora del Reloj', async () => {
      const s = await abrirSesion(e.reloj, U.ana);
      e.reloj.avanzar(2 * HORA);
      await validarSesion(e.deps, s.token);
      const filas = await sql<{ uso: string; inactividad: string }>(
        `SELECT floor(extract(epoch FROM ultimo_uso_en) * 1000)::text AS uso,
                floor(extract(epoch FROM vence_inactividad_en) * 1000)::text AS inactividad
           FROM public.sesiones WHERE id = $1`,
        [s.sesionId],
      );
      const ahora = e.reloj.ahora().getTime();
      expect(filas).toEqual([{ uso: String(ahora), inactividad: String(ahora + 30 * DIA) }]);
    });

    it('sin cookie, con un carácter cambiado, con otro formato o desconocida: NO_AUTENTICADO, mismo cuerpo', async () => {
      const s = await abrirSesion(e.reloj, U.ana);
      const candidatos: (string | undefined)[] = [
        undefined,
        '',
        alterar(s.token),
        s.token.slice(0, -1),
        `${s.token}A`,
        // Otro formato (base64 estándar con relleno): termina en `=`, así que nunca coincide con el token real.
        `${s.token.replaceAll('-', '+').replaceAll('_', '/')}=`,
        // Primer carácter distinto: siempre difiere del real.
        `${s.token[0] === 'A' ? 'B' : 'A'}${s.token.slice(1)}`,
        'x'.repeat(5000),
        'A'.repeat(43),
      ];
      const errores = [];
      for (const c of candidatos) errores.push(await errorDe(validarSesion(e.deps, c)));
      expect(errores[0]).toMatchObject(NO_AUTENTICADO);
      for (const err of errores) expect(err).toEqual(errores[0]);
    });

    it('un usuario eliminado o suspendido, o su tienda suspendida, no valida aunque la fila de sesión exista', async () => {
      const casos: [UsuarioPrueba, () => Promise<void>][] = [
        [U.beto, () => fijarEstadoUsuario(U.beto.id, 'suspendido')],
        [U.beto, () => fijarEstadoUsuario(U.beto.id, 'eliminado')],
        [U.ana, () => fijarEstadoTienda(T1.id, 'suspendida')],
      ];
      for (const [u, cambiar] of casos) {
        await reiniciar(e.reloj);
        const s = await abrirSesion(e.reloj, u);
        expect((await validarSesion(e.deps, s.token)).usuario.id).toBe(u.id);
        await cambiar();
        expect(await errorDe(validarSesion(e.deps, s.token))).toMatchObject(NO_AUTENTICADO);
      }
    });

    it('la sesión de un rol de plataforma no depende de ninguna tienda suspendida', async () => {
      const s = await abrirSesion(e.reloj, U.dante);
      await fijarEstadoTienda(T1.id, 'suspendida');
      expect((await validarSesion(e.deps, s.token)).usuario.id).toBe(U.dante.id);
    });

    it('un fallo de validación no renueva ni borra otras sesiones', async () => {
      const s = await abrirSesion(e.reloj, U.ana);
      await errorDe(validarSesion(e.deps, alterar(s.token)));
      expect(await sesionesDe(U.ana.id)).toBe(1);
    });
  });

  describe('CA-6 · la sesión cae en la petición siguiente, por cada vía', () => {
    /** Beto con dos sesiones abiertas: la que se vigila y otra «desde otro lugar». */
    async function conBeto() {
      const vigilada = await abrirSesion(e.reloj, U.beto);
      const otra = await actorConSesion(e.reloj, U.beto);
      expect((await validarSesion(e.deps, vigilada.token)).usuario.id).toBe(U.beto.id);
      return { vigilada, otra };
    }
    const cae = async (token: string) => expect(await errorDe(validarSesion(e.deps, token))).toMatchObject(NO_AUTENTICADO);

    it('(a) Ana lo suspende: caen todas sus sesiones y se borran sus filas', async () => {
      const { vigilada, otra } = await conBeto();
      const ana = await actorConSesion(e.reloj, U.ana);
      const salida = await suspenderUsuario(e.deps, ana, U.beto.id);
      expect(salida).toMatchObject({ id: U.beto.id, estado: 'suspendido' });
      await cae(vigilada.token);
      await cae(otra.token);
      expect(await sesionesDe(U.beto.id)).toBe(0);
      expect((await validarSesion(e.deps, ana.token)).usuario.id).toBe(U.ana.id);
    });

    it('(b) Ana lo elimina: caen sus sesiones y se borran sus filas', async () => {
      const { vigilada, otra } = await conBeto();
      const ana = await actorConSesion(e.reloj, U.ana);
      await eliminarUsuario(e.deps, ana, U.beto.id);
      await cae(vigilada.token);
      await cae(otra.token);
      expect(await sesionesDe(U.beto.id)).toBe(0);
    });

    it('(c) T1 pasa a suspendida en la base: cae la sesión de Beto y la de Ana', async () => {
      const { vigilada } = await conBeto();
      const ana = await abrirSesion(e.reloj, U.ana);
      await fijarEstadoTienda(T1.id, 'suspendida');
      await cae(vigilada.token);
      await cae(ana.token);
    });

    it('(d) Dante cierra sus sesiones: caen y se borran sus filas, las de otros siguen', async () => {
      const { vigilada, otra } = await conBeto();
      const ana = await abrirSesion(e.reloj, U.ana);
      const dante = await actorConSesion(e.reloj, U.dante);
      await cerrarSesionesDeUsuario(e.deps, dante, U.beto.id);
      await cae(vigilada.token);
      await cae(otra.token);
      expect(await sesionesDe(U.beto.id)).toBe(0);
      expect((await validarSesion(e.deps, ana.token)).usuario.id).toBe(U.ana.id);
    });

    it('(e) Beto restablece con un enlace: caen todas sus sesiones y se borran sus filas', async () => {
      const { vigilada, otra } = await conBeto();
      const ana = await actorConSesion(e.reloj, U.ana);
      const { enlace } = await generarEnlace(e.deps, ana, U.beto.id);
      await restablecer(e.deps, { token: tokenDeEnlace(enlace), nueva: NUEVA });
      await cae(vigilada.token);
      await cae(otra.token);
      expect(await sesionesDe(U.beto.id)).toBe(0);
    });

    it('(f) Beto cambia su contraseña desde otra sesión: cae la otra y queda la actual', async () => {
      const { vigilada, otra } = await conBeto();
      await cambiarContrasena(e.deps, otra, { actual: CONTRASENA, nueva: NUEVA });
      await cae(vigilada.token);
      expect((await validarSesion(e.deps, otra.token)).usuario.id).toBe(U.beto.id);
      expect(await sesionesDe(U.beto.id)).toBe(1);
    });

    it('(a) el cambio de estado y el borrado de sesiones van en la misma transacción', async () => {
      const { vigilada } = await conBeto();
      const ana = await actorConSesion(e.reloj, U.ana);
      const fallo = await conFalla('sesiones', 'DELETE', null, () =>
        suspenderUsuario(e.deps, ana, U.beto.id).then(
          () => undefined,
          (x: unknown) => x,
        ),
      );
      expect(causaContiene(fallo, 'falla inducida por la prueba')).toBe(true);
      const estado = await sql<{ estado: string }>('SELECT estado FROM public.usuarios WHERE id = $1', [U.beto.id]);
      expect(estado).toEqual([{ estado: 'activo' }]);
      expect((await validarSesion(e.deps, vigilada.token)).usuario.id).toBe(U.beto.id);
    });

    it('(b) eliminar y borrar sesiones van en la misma transacción', async () => {
      await conBeto();
      const ana = await actorConSesion(e.reloj, U.ana);
      const fallo = await conFalla('sesiones', 'DELETE', null, () =>
        eliminarUsuario(e.deps, ana, U.beto.id).then(
          () => undefined,
          (x: unknown) => x,
        ),
      );
      expect(causaContiene(fallo, 'falla inducida por la prueba')).toBe(true);
      expect(await sql('SELECT estado FROM public.usuarios WHERE id = $1', [U.beto.id])).toEqual([{ estado: 'activo' }]);
      expect(await sesionesDe(U.beto.id)).toBe(2);
    });

    it('(e) fijar la contraseña y cerrar las sesiones van en la misma transacción; el enlace no se gasta', async () => {
      await conBeto();
      const ana = await actorConSesion(e.reloj, U.ana);
      const { enlace } = await generarEnlace(e.deps, ana, U.beto.id);
      const antes = await hashDeContrasena(U.beto.id);
      const fallo = await conFalla('sesiones', 'DELETE', null, () =>
        restablecer(e.deps, { token: tokenDeEnlace(enlace), nueva: NUEVA }).then(
          () => undefined,
          (x: unknown) => x,
        ),
      );
      expect(causaContiene(fallo, 'falla inducida por la prueba')).toBe(true);
      expect(await hashDeContrasena(U.beto.id)).toBe(antes);
      await restablecer(e.deps, { token: tokenDeEnlace(enlace), nueva: NUEVA });
      expect(await sesionesDe(U.beto.id)).toBe(0);
    });

    it('(d) cerrar sesiones de un usuario que no tiene ninguna no falla', async () => {
      const dante = await actorConSesion(e.reloj, U.dante);
      await expect(cerrarSesionesDeUsuario(e.deps, dante, U.beto.id)).resolves.toBeUndefined();
    });
  });

  describe('CA-7 · vigencia por rol (PA-2), con el Reloj simulado', () => {
    const casos = [
      { u: U.ana, inactividad: 30 * DIA, paso: DIA, etiqueta: '30 días' },
      { u: U.fito, inactividad: 30 * DIA, paso: DIA, etiqueta: '30 días' },
      { u: U.dante, inactividad: 12 * HORA, paso: 6 * HORA, etiqueta: '12 h' },
      { u: U.elsa, inactividad: 12 * HORA, paso: 6 * HORA, etiqueta: '12 h' },
    ];

    it.each(casos)('$u.rol sin uso: sirve a $etiqueta − 1 s y no a $etiqueta (límite exclusivo) ni a + 1 s', async ({ u, inactividad }) => {
      const a = await ingresar(e.deps, { celular: u.celular, contrasena: CONTRASENA, ip: IP_A });
      const b = await ingresar(e.deps, { celular: u.celular, contrasena: CONTRASENA, ip: IP_A });
      const c = await ingresar(e.deps, { celular: u.celular, contrasena: CONTRASENA, ip: IP_A });
      e.reloj.avanzar(inactividad - 1_000);
      expect((await validarSesion(e.deps, a.token)).usuario.id).toBe(u.id);
      e.reloj.avanzar(1_000);
      expect(await errorDe(validarSesion(e.deps, b.token))).toMatchObject(NO_AUTENTICADO);
      e.reloj.avanzar(1_000);
      expect(await errorDe(validarSesion(e.deps, c.token))).toMatchObject(NO_AUTENTICADO);
    });

    it.each(casos)('$u.rol usada con frecuencia: cae a los 90 días + 1 s del ingreso (también a los 90 días exactos)', async ({ u, paso }) => {
      const a = await ingresar(e.deps, { celular: u.celular, contrasena: CONTRASENA, ip: IP_A });
      const b = await ingresar(e.deps, { celular: u.celular, contrasena: CONTRASENA, ip: IP_A });
      const total = 90 * DIA - 1_000;
      let corrido = 0;
      while (corrido + paso < total) {
        e.reloj.avanzar(paso);
        corrido += paso;
        await validarSesion(e.deps, a.token);
        await validarSesion(e.deps, b.token);
      }
      e.reloj.avanzar(total - corrido);
      expect((await validarSesion(e.deps, a.token)).usuario.id).toBe(u.id);
      e.reloj.avanzar(1_000);
      expect(await errorDe(validarSesion(e.deps, b.token))).toMatchObject(NO_AUTENTICADO);
      e.reloj.avanzar(1_000);
      expect(await errorDe(validarSesion(e.deps, a.token))).toMatchObject(NO_AUTENTICADO);
    });

    it('una sesión vencida no se revive con la hora: sigue en 401 aunque el reloj no avance', async () => {
      const a = await ingresar(e.deps, { celular: U.dante.celular, contrasena: CONTRASENA, ip: IP_A });
      e.reloj.avanzar(13 * HORA);
      await errorDe(validarSesion(e.deps, a.token));
      await errorDe(validarSesion(e.deps, a.token));
      expect(await errorDe(validarSesion(e.deps, a.token))).toMatchObject(NO_AUTENTICADO);
    });

    it('usar la sesión extiende la inactividad pero nunca pasa del tope: el uso a 89 días no la estira más allá de 90', async () => {
      const a = await ingresar(e.deps, { celular: U.ana.celular, contrasena: CONTRASENA, ip: IP_A });
      e.reloj.avanzar(29 * DIA);
      await validarSesion(e.deps, a.token);
      e.reloj.avanzar(29 * DIA);
      await validarSesion(e.deps, a.token);
      e.reloj.avanzar(29 * DIA);
      const v = await validarSesion(e.deps, a.token);
      expect(v.venceEn).toEqual(new Date(a.venceEn));
      e.reloj.avanzar(3 * DIA + 1_000);
      expect(await errorDe(validarSesion(e.deps, a.token))).toMatchObject(NO_AUTENTICADO);
    });
  });

  describe('CA-8 · salir y cerrar las otras sesiones', () => {
    it('`salir` borra solo esa sesión; ese token → NO_AUTENTICADO y las otras de Ana siguen', async () => {
      const a = await actorConSesion(e.reloj, U.ana);
      const b = await abrirSesion(e.reloj, U.ana);
      const beto = await abrirSesion(e.reloj, U.beto);
      await salir(e.deps, a);
      expect(await errorDe(validarSesion(e.deps, a.token))).toMatchObject(NO_AUTENTICADO);
      expect((await validarSesion(e.deps, b.token)).usuario.id).toBe(U.ana.id);
      expect((await validarSesion(e.deps, beto.token)).usuario.id).toBe(U.beto.id);
      expect(await contar('sesiones')).toBe(2);
    });

    it('`salir` dos veces no falla', async () => {
      const a = await actorConSesion(e.reloj, U.ana);
      await salir(e.deps, a);
      await expect(salir(e.deps, a)).resolves.toBeUndefined();
    });

    it('`cerrarOtrasSesiones` deja solo la actual y no toca a otros usuarios', async () => {
      const a = await abrirSesion(e.reloj, U.ana);
      const actual = await actorConSesion(e.reloj, U.ana);
      const c = await abrirSesion(e.reloj, U.ana);
      const beto = await abrirSesion(e.reloj, U.beto);
      await cerrarOtrasSesiones(e.deps, actual);
      expect(await errorDe(validarSesion(e.deps, a.token))).toMatchObject(NO_AUTENTICADO);
      expect(await errorDe(validarSesion(e.deps, c.token))).toMatchObject(NO_AUTENTICADO);
      expect((await validarSesion(e.deps, actual.token)).usuario.id).toBe(U.ana.id);
      expect((await validarSesion(e.deps, beto.token)).usuario.id).toBe(U.beto.id);
      expect(await sesionesDe(U.ana.id)).toBe(1);
    });

    it('un actor con el id de sesión de otro usuario no cierra sesiones ajenas', async () => {
      const beto = await abrirSesion(e.reloj, U.beto);
      const ana = await actorConSesion(e.reloj, U.ana);
      await salir(e.deps, { ...actorDe(U.ana, beto.sesionId) });
      expect((await validarSesion(e.deps, beto.token)).usuario.id).toBe(U.beto.id);
      expect((await validarSesion(e.deps, ana.token)).usuario.id).toBe(U.ana.id);
    });
  });

  describe('CA-11 · cambiarContrasena', () => {
    it('con la actual correcta: cambia la contraseña, cierra las demás sesiones y conserva la actual', async () => {
      const otra = await abrirSesion(e.reloj, U.ana);
      const actual = await actorConSesion(e.reloj, U.ana);
      const antes = await hashDeContrasena(U.ana.id);
      await cambiarContrasena(e.deps, actual, { actual: CONTRASENA, nueva: NUEVA });
      expect(await errorDe(validarSesion(e.deps, otra.token))).toMatchObject(NO_AUTENTICADO);
      expect((await validarSesion(e.deps, actual.token)).usuario.id).toBe(U.ana.id);
      const despues = await hashDeContrasena(U.ana.id);
      expect(despues).not.toBe(antes);
      expect(despues?.startsWith('$argon2id$')).toBe(true);
      expect(await errorDe(ingresar(e.deps, { celular: U.ana.celular, contrasena: CONTRASENA, ip: IP_A }))).toMatchObject({
        code: 'CREDENCIALES_INVALIDAS',
      });
      expect((await ingresar(e.deps, { celular: U.ana.celular, contrasena: NUEVA, ip: IP_A })).usuario.id).toBe(U.ana.id);
    });

    it('con la actual errada → CREDENCIALES_INVALIDAS 401, nada cambia', async () => {
      const otra = await abrirSesion(e.reloj, U.ana);
      const actual = await actorConSesion(e.reloj, U.ana);
      const antes = await hashDeContrasena(U.ana.id);
      expect(await errorDe(cambiarContrasena(e.deps, actual, { actual: NUEVA, nueva: 'una-clave-NUEVA-789' }))).toMatchObject({
        code: 'CREDENCIALES_INVALIDAS',
        status: 401,
      });
      expect(await hashDeContrasena(U.ana.id)).toBe(antes);
      expect((await validarSesion(e.deps, otra.token)).usuario.id).toBe(U.ana.id);
    });

    it('con una nueva débil (7 caracteres o común) → CONTRASENA_DEBIL 400, nada cambia', async () => {
      const otra = await abrirSesion(e.reloj, U.ana);
      const actual = await actorConSesion(e.reloj, U.ana);
      const antes = await hashDeContrasena(U.ana.id);
      for (const nueva of ['abc1234', '12345678', 'contraseña']) {
        expect(await errorDe(cambiarContrasena(e.deps, actual, { actual: CONTRASENA, nueva }))).toMatchObject({
          code: 'CONTRASENA_DEBIL',
          status: 400,
        });
      }
      expect(await hashDeContrasena(U.ana.id)).toBe(antes);
      expect((await validarSesion(e.deps, otra.token)).usuario.id).toBe(U.ana.id);
    });

    it('cambiar y cerrar las demás sesiones van en la misma transacción', async () => {
      const otra = await abrirSesion(e.reloj, U.ana);
      const actual = await actorConSesion(e.reloj, U.ana);
      const antes = await hashDeContrasena(U.ana.id);
      const fallo = await conFalla('sesiones', 'DELETE', null, () =>
        cambiarContrasena(e.deps, actual, { actual: CONTRASENA, nueva: NUEVA }).then(
          () => undefined,
          (x: unknown) => x,
        ),
      );
      expect(causaContiene(fallo, 'falla inducida por la prueba')).toBe(true);
      expect(await hashDeContrasena(U.ana.id)).toBe(antes);
      expect((await validarSesion(e.deps, otra.token)).usuario.id).toBe(U.ana.id);
    });

    it('guarda en la base solo el hash, nunca la contraseña', async () => {
      const actual = await actorConSesion(e.reloj, U.ana);
      await cambiarContrasena(e.deps, actual, { actual: CONTRASENA, nueva: NUEVA });
      const volcado = (await sql<{ t: string }>('SELECT t::text AS t FROM public.usuarios t')).map((f) => f.t).join('\n');
      expect(volcado).not.toContain(NUEVA);
      expect(volcado).not.toContain(CONTRASENA);
    });
  });
});
