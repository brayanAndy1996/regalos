// Spec 005 · T19 · Comportamientos que los mutantes mostraron sin vigilar: la lista de contraseñas comunes completa, el
// límite de intentos (ventana, devolución del intento de la IP, qué cuenta), los logs de cada rechazo (solo `usuarioId`,
// `rol` y `motivo`), lo que el dueño no puede gestionar, `reactivar` frente a `suspender`/`eliminar`, y que un token mal
// formado se rechaza sin tocar la base. Contra Postgres real, datos inventados (Ley 29733).
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hayBase } from '../../../db/test/arnes/index.js';
import {
  cambiarContrasena,
  cerrarSesionesDeUsuario,
  crearUsuario,
  eliminarUsuario,
  exigirContrasenaFuerte,
  generarEnlace,
  ingresar,
  reactivarUsuario,
  restablecer,
  suspenderUsuario,
  validarSesion,
} from '../../src/acceso/index.js';
import {
  CONTRASENA,
  IP_A,
  IP_B,
  MINUTO,
  NUEVA,
  T1,
  T2,
  U,
  abrirSesion,
  actorConSesion,
  cerrarAcceso,
  causaContiene,
  contar,
  crearEntorno,
  duranteCambio,
  enlacesDe,
  errorDe,
  errorSincronoDe,
  fijarEstadoTienda,
  fijarEstadoUsuario,
  prepararAcceso,
  reiniciar,
  sesionesDe,
  sql,
  tokenDeEnlace,
  type Entorno,
} from './ayuda.js';

vi.setConfig({ testTimeout: 120_000 });
const conBase = await hayBase();

const COMUNES = [
  '12345678', '123456789', '1234567890', '87654321', '11111111', '00000000', '12341234', '123123123',
  'contraseña', 'contrasena', 'contraseña1', 'contrasena1', 'contraseña123', 'contrasena123',
  'password', 'password1', 'password123', 'passw0rd', 'qwertyui', 'qwerty123', 'qwertyuiop',
  'abcd1234', 'abc12345', 'iloveyou', '1q2w3e4r', 'admin123', 'administrador', 'bienvenido', 'bienvenida', 'peru1234',
];

describe('contraseñas comunes (PA-1)', () => {
  it.each(COMUNES)('«%s» → CONTRASENA_DEBIL, también con mayúsculas', (comun) => {
    for (const variante of [comun, comun.toUpperCase(), comun[0]?.toUpperCase() + comun.slice(1)]) {
      expect(errorSincronoDe(() => exigirContrasenaFuerte(variante))).toMatchObject({ code: 'CONTRASENA_DEBIL', status: 400 });
    }
  });

  it('«contraseña» escrita con la ñ descompuesta (n + tilde) también se rechaza', () => {
    expect(errorSincronoDe(() => exigirContrasenaFuerte('contraseña'))).toMatchObject({ code: 'CONTRASENA_DEBIL' });
  });

  it('una contraseña de 8 caracteres que no es común se acepta', () => {
    expect(() => exigirContrasenaFuerte('passwordx')).not.toThrow();
    expect(() => exigirContrasenaFuerte('12 ñ 456 ')).not.toThrow();
  });
});

const MALA = 'clave-ERRADA-999';

describe.skipIf(!conBase)('acceso · intentos, logs y gestión (T19)', () => {
  beforeAll(prepararAcceso);
  afterAll(cerrarAcceso);

  let e: Entorno;
  beforeEach(async () => {
    e = crearEntorno();
    await reiniciar(e.reloj);
  });

  const entrar = (celular: string, contrasena = CONTRASENA, ip = IP_A) => ingresar(e.deps, { celular, contrasena, ip });
  const celularInexistente = (i: number) => `98700${String(i).padStart(4, '0')}`;

  /** Instala un disparador en `usuarios`, `sesiones` o `enlaces_acceso` y lo quita siempre al terminar. */
  async function conDisparador<T>(
    tabla: 'usuarios' | 'sesiones' | 'enlaces_acceso',
    evento: 'INSERT' | 'UPDATE' | 'DELETE',
    nivel: 'ROW' | 'STATEMENT',
    cuerpo: string,
    fn: () => Promise<T>,
  ): Promise<T> {
    await sql(`CREATE OR REPLACE FUNCTION public.t19_disp() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN ${cuerpo} END $f$`);
    await sql(`CREATE TRIGGER t19_disp BEFORE ${evento} ON public.${tabla} FOR EACH ${nivel} EXECUTE FUNCTION public.t19_disp()`);
    try {
      return await fn();
    } finally {
      await sql(`DROP TRIGGER IF EXISTS t19_disp ON public.${tabla}`);
      await sql('DROP FUNCTION IF EXISTS public.t19_disp()');
    }
  }

  /**
   * Quita de la vista la tabla `enlaces_acceso` (la renombra) y la devuelve siempre al terminar: cualquier consulta que la
   * nombre, aunque sea un `SELECT`, falla con `relation "enlaces_acceso" does not exist`. Los disparadores no se disparan
   * con un `SELECT`, y desde T22b `restablecer` solo lee la tabla antes de bloquear al usuario (T22e).
   */
  async function sinTablaDeEnlaces<T>(fn: () => Promise<T>): Promise<T> {
    await sql('ALTER TABLE public.enlaces_acceso RENAME TO enlaces_acceso_t22e');
    try {
      return await fn();
    } finally {
      await sql('ALTER TABLE public.enlaces_acceso_t22e RENAME TO enlaces_acceso');
    }
  }
  const TABLA_DE_ENLACES_AUSENTE = 'relation "enlaces_acceso" does not exist';

  const SE_TOCO = 'se tocó la tabla';
  const TOCAR = `RAISE EXCEPTION '${SE_TOCO}';`;

  describe('límite de intentos', () => {
    it('la ventana de 15 min se reinicia justo a los 15 min, no un segundo después', async () => {
      await errorDe(entrar(U.beto.celular, MALA));
      e.reloj.avanzar(15 * MINUTO);
      for (let i = 0; i < 4; i++) await errorDe(entrar(U.beto.celular, MALA));
      // Son 4 fallos de la ventana nueva: el quinto intento (correcto) todavía entra.
      expect((await entrar(U.beto.celular)).usuario.id).toBe(U.beto.id);
    });

    it('un ingreso correcto no deja rastro del intento de la IP ni del celular', async () => {
      await entrar(U.ana.celular, CONTRASENA, IP_B);
      expect(await contar('intentos_ingreso')).toBe(0);
    });

    it('un ingreso correcto devuelve el intento de la IP: tras 29 fallos, el éxito no la bloquea', async () => {
      for (let i = 0; i < 29; i++) await errorDe(entrar(celularInexistente(i), MALA, IP_B));
      expect((await entrar(U.ana.celular, CONTRASENA, IP_B)).usuario.id).toBe(U.ana.id);
      // La IP lleva 29 fallos: el siguiente (el 30.º) responde como fallo, no como bloqueo.
      expect(await errorDe(entrar(celularInexistente(99), MALA, IP_B))).toMatchObject({ code: 'CREDENCIALES_INVALIDAS' });
      // Y ahora sí: 30 fallos seguidos de la IP bloquean al siguiente.
      expect(await errorDe(entrar(celularInexistente(98), MALA, IP_B))).toMatchObject({ code: 'DEMASIADOS_INTENTOS', status: 429 });
    });

    it('el bloqueo por IP se registra con motivo «ip» y sin más campos', async () => {
      for (let i = 0; i < 30; i++) await errorDe(entrar(celularInexistente(i), MALA, IP_B));
      e.eventos.length = 0;
      expect(await errorDe(entrar(U.ana.celular, CONTRASENA, IP_B))).toMatchObject({ code: 'DEMASIADOS_INTENTOS', status: 429 });
      expect(e.eventos).toEqual([{ nivel: 'warn', evento: 'acceso.bloqueo', campos: { motivo: 'ip' } }]);
    });

    it('el bloqueo por celular se registra con motivo «celular» y sin más campos', async () => {
      for (let i = 0; i < 5; i++) await errorDe(entrar(U.beto.celular, MALA));
      e.eventos.length = 0;
      expect(await errorDe(entrar(U.beto.celular))).toMatchObject({ code: 'DEMASIADOS_INTENTOS', status: 429 });
      expect(e.eventos).toEqual([{ nivel: 'warn', evento: 'acceso.bloqueo', campos: { motivo: 'celular' } }]);
    });

    it('un celular que no se puede normalizar cuenta solo contra la IP (una sola fila de conteo)', async () => {
      expect(await errorDe(entrar('no-es-un-celular', MALA))).toMatchObject({ code: 'CREDENCIALES_INVALIDAS', status: 401 });
      expect(await contar('intentos_ingreso')).toBe(1);
    });
  });

  describe('logs del ingreso', () => {
    it('contraseña errada de un usuario que existe: motivo «credenciales», su id y su rol', async () => {
      await errorDe(entrar(U.beto.celular, MALA));
      expect(e.eventos).toEqual([
        { nivel: 'warn', evento: 'acceso.fallo', campos: { motivo: 'credenciales', usuarioId: U.beto.id, rol: 'vendedor' } },
      ]);
    });

    it('celular que no existe: motivo «credenciales» y nada más', async () => {
      await errorDe(entrar('987654399', MALA));
      expect(e.eventos).toEqual([{ nivel: 'warn', evento: 'acceso.fallo', campos: { motivo: 'credenciales' } }]);
    });

    it('usuario suspendido con la contraseña correcta: motivo «suspendido», su id y su rol', async () => {
      await fijarEstadoUsuario(U.beto.id, 'suspendido');
      expect(await errorDe(entrar(U.beto.celular))).toMatchObject({ code: 'ACCESO_SUSPENDIDO', status: 403 });
      expect(e.eventos).toEqual([
        { nivel: 'warn', evento: 'acceso.fallo', campos: { motivo: 'suspendido', usuarioId: U.beto.id, rol: 'vendedor' } },
      ]);
      expect(await sesionesDe(U.beto.id)).toBe(0);
    });

    it('tienda suspendida con la contraseña correcta: motivo «suspendido», su id y su rol', async () => {
      await fijarEstadoTienda(T1.id, 'suspendida');
      expect(await errorDe(entrar(U.ana.celular))).toMatchObject({ code: 'ACCESO_SUSPENDIDO', status: 403 });
      expect(e.eventos).toEqual([
        { nivel: 'warn', evento: 'acceso.fallo', campos: { motivo: 'suspendido', usuarioId: U.ana.id, rol: 'dueno' } },
      ]);
    });

    it('un ingreso correcto registra «acceso.ingreso» con su id y su rol', async () => {
      await entrar(U.ana.celular);
      expect(e.eventos).toEqual([{ nivel: 'info', evento: 'acceso.ingreso', campos: { usuarioId: U.ana.id, rol: 'dueno' } }]);
    });
  });

  describe('cambiarContrasena · estado y logs', () => {
    it('un usuario eliminado ya no puede cambiar su contraseña → NO_AUTENTICADO', async () => {
      const beto = await actorConSesion(e.reloj, U.beto);
      await fijarEstadoUsuario(U.beto.id, 'eliminado');
      expect(await errorDe(cambiarContrasena(e.deps, beto, { actual: CONTRASENA, nueva: NUEVA }))).toMatchObject({
        code: 'NO_AUTENTICADO',
        status: 401,
      });
    });

    it('la contraseña actual errada se registra con motivo «contrasena_actual», su id y su rol', async () => {
      const beto = await actorConSesion(e.reloj, U.beto);
      expect(await errorDe(cambiarContrasena(e.deps, beto, { actual: MALA, nueva: NUEVA }))).toMatchObject({
        code: 'CREDENCIALES_INVALIDAS',
        status: 401,
      });
      expect(e.eventos).toEqual([
        { nivel: 'warn', evento: 'acceso.fallo', campos: { motivo: 'contrasena_actual', usuarioId: U.beto.id, rol: 'vendedor' } },
      ]);
    });

    it('tras 5 fallos el siguiente cambio se bloquea y se registra con motivo «celular», su id y su rol', async () => {
      const beto = await actorConSesion(e.reloj, U.beto);
      for (let i = 0; i < 5; i++) await errorDe(cambiarContrasena(e.deps, beto, { actual: MALA, nueva: NUEVA }));
      e.eventos.length = 0;
      expect(await errorDe(cambiarContrasena(e.deps, beto, { actual: CONTRASENA, nueva: NUEVA }))).toMatchObject({
        code: 'DEMASIADOS_INTENTOS',
        status: 429,
      });
      expect(e.eventos).toEqual([
        { nivel: 'warn', evento: 'acceso.bloqueo', campos: { motivo: 'celular', usuarioId: U.beto.id, rol: 'vendedor' } },
      ]);
    });
  });

  describe('el usuario desaparece mientras corre argon2', () => {
    const borrarA = (id: string) => [
      `DELETE FROM public.sesiones WHERE usuario_id = '${id}'; DELETE FROM public.enlaces_acceso WHERE usuario_id = '${id}'; DELETE FROM public.usuarios WHERE id = '${id}'`,
      [] as unknown[],
    ] as const;

    it('ingresar → CREDENCIALES_INVALIDAS, sin sesión', async () => {
      const [cambio, valores] = borrarA(U.beto.id);
      const r = await duranteCambio(cambio, [...valores], () => entrar(U.beto.celular));
      expect(r.salida).toBeUndefined();
      expect(await errorDe(Promise.reject(r.error))).toMatchObject({ code: 'CREDENCIALES_INVALIDAS', status: 401 });
      expect(await contar('sesiones')).toBe(0);
    });

    it('cambiarContrasena → NO_AUTENTICADO', async () => {
      const beto = await actorConSesion(e.reloj, U.beto);
      const [cambio, valores] = borrarA(U.beto.id);
      const r = await duranteCambio(cambio, [...valores], () => cambiarContrasena(e.deps, beto, { actual: CONTRASENA, nueva: NUEVA }));
      expect(r.salida).toBeUndefined();
      expect(await errorDe(Promise.reject(r.error))).toMatchObject({ code: 'NO_AUTENTICADO', status: 401 });
    });
  });

  describe('restablecer', () => {
    it('un restablecimiento correcto registra «acceso.restablecimiento» con el id y el rol del usuario', async () => {
      const dante = await actorConSesion(e.reloj, U.dante);
      const { usuario, enlace } = await crearUsuario(e.deps, dante, {
        nombre: 'Gael Inventado',
        celular: '+51987654328',
        rol: 'vendedor',
        tiendaId: T2.id,
      });
      e.eventos.length = 0;
      await restablecer(e.deps, { token: tokenDeEnlace(enlace), nueva: NUEVA });
      expect(e.eventos).toEqual([
        { nivel: 'info', evento: 'acceso.restablecimiento', campos: { usuarioId: usuario.id, rol: 'vendedor' } },
      ]);
    });

    it.each(['', 'abc', 'a'.repeat(42), 'a'.repeat(44), `${'a'.repeat(42)}!`, `${'a'.repeat(42)}=`, ' '.repeat(43), 'ñ'.repeat(43)])(
      'un token mal formado («%s») se rechaza sin tocar la tabla de enlaces',
      async (token) => {
        await sinTablaDeEnlaces(async () => {
          expect(await errorDe(restablecer(e.deps, { token, nueva: NUEVA }))).toMatchObject({ code: 'ENLACE_INVALIDO', status: 400 });
        });
      },
    );

    it('(control) un token bien formado sí llega a la tabla de enlaces (aunque solo la lea)', async () => {
      await sinTablaDeEnlaces(async () => {
        const error = await restablecer(e.deps, { token: 'a'.repeat(43), nueva: NUEVA }).then(
          () => undefined,
          (x: unknown) => x,
        );
        expect(causaContiene(error, TABLA_DE_ENLACES_AUSENTE)).toBe(true);
      });
    });
  });

  describe('validarSesion', () => {
    it.each([undefined, '', 'abc', 'a'.repeat(42), 'a'.repeat(44), `${'a'.repeat(42)}!`, 'ñ'.repeat(43)])(
      'un token ausente o mal formado (%s) → NO_AUTENTICADO sin tocar la tabla de sesiones',
      async (token) => {
        await conDisparador('sesiones', 'UPDATE', 'STATEMENT', TOCAR, async () => {
          expect(await errorDe(validarSesion(e.deps, token))).toMatchObject({ code: 'NO_AUTENTICADO', status: 401 });
        });
      },
    );

    it('(control) un token bien formado sí llega a la tabla de sesiones', async () => {
      await conDisparador('sesiones', 'UPDATE', 'STATEMENT', TOCAR, async () => {
        const error = await validarSesion(e.deps, 'a'.repeat(43)).then(
          () => undefined,
          (x: unknown) => x,
        );
        expect(causaContiene(error, SE_TOCO)).toBe(true);
      });
    });
  });

  describe('gestión de usuarios', () => {
    it('el dueño no gestiona a quien no es su vendedor (ni a sí mismo) para enlaces, cierres y reactivaciones', async () => {
      const ana = await actorConSesion(e.reloj, U.ana);
      const antes = await sesionesDe(U.ana.id);
      for (const id of [U.ana.id, U.ana.id.toUpperCase()]) {
        expect(await errorDe(generarEnlace(e.deps, ana, id))).toMatchObject({ code: 'NO_ENCONTRADO', status: 404 });
        expect(await errorDe(cerrarSesionesDeUsuario(e.deps, ana, id))).toMatchObject({ code: 'NO_ENCONTRADO', status: 404 });
        expect(await errorDe(reactivarUsuario(e.deps, ana, id))).toMatchObject({ code: 'NO_ENCONTRADO', status: 404 });
      }
      expect(await sesionesDe(U.ana.id)).toBe(antes);
      expect(await enlacesDe(U.ana.id)).toBe(0);
    });

    it('un administrador que crea un rol de tienda sin tienda → NO_ENCONTRADO y no se crea nada', async () => {
      const dante = await actorConSesion(e.reloj, U.dante);
      expect(
        await errorDe(crearUsuario(e.deps, dante, { nombre: 'Gael Inventado', celular: '+51987654328', rol: 'vendedor' })),
      ).toMatchObject({ code: 'NO_ENCONTRADO', status: 404 });
      expect(await contar('usuarios')).toBe(6);
      expect(await contar('enlaces_acceso')).toBe(0);
    });

    it('un alta correcta registra «acceso.alta» con el id y el rol del creado', async () => {
      const dante = await actorConSesion(e.reloj, U.dante);
      const { usuario } = await crearUsuario(e.deps, dante, {
        nombre: 'Gael Inventado',
        celular: '+51987654328',
        rol: 'vendedor',
        tiendaId: T2.id,
      });
      expect(e.eventos).toEqual([{ nivel: 'info', evento: 'acceso.alta', campos: { usuarioId: usuario.id, rol: 'vendedor' } }]);
    });

    it('una violación de unicidad que no es del celular ni del cupo sale tal cual, sin nombre de la API', async () => {
      const dante = await actorConSesion(e.reloj, U.dante);
      await conDisparador('usuarios', 'INSERT', 'ROW', `NEW.id := '${U.ana.id}'; RETURN NEW;`, async () => {
        const error = await crearUsuario(e.deps, dante, {
          nombre: 'Gael Inventado',
          celular: '+51987654328',
          rol: 'vendedor',
          tiendaId: T2.id,
        }).then(
          () => undefined,
          (x: unknown) => x,
        );
        expect(error).toBeInstanceOf(Error);
        expect((error as { code?: unknown }).code).toBeUndefined();
        expect(causaContiene(error, 'usuarios_pkey')).toBe(true);
      });
      expect(await contar('usuarios')).toBe(6);
    });

    it('un error de la base que no es de unicidad sale con su propio mensaje (no un fallo de la cadena de causas)', async () => {
      const dante = await actorConSesion(e.reloj, U.dante);
      await conDisparador('usuarios', 'INSERT', 'ROW', "RAISE EXCEPTION 'falla inducida por la prueba';", async () => {
        const error = await crearUsuario(e.deps, dante, {
          nombre: 'Gael Inventado',
          celular: '+51987654328',
          rol: 'vendedor',
          tiendaId: T2.id,
        }).then(
          () => undefined,
          (x: unknown) => x,
        );
        expect(causaContiene(error, 'falla inducida por la prueba')).toBe(true);
        expect(error).not.toBeInstanceOf(TypeError);
      });
    });

    it('reactivar no cierra sesiones ni toca enlaces; suspender no toca enlaces; eliminar sí', async () => {
      const dante = await actorConSesion(e.reloj, U.dante);
      const { usuario } = await crearUsuario(e.deps, dante, {
        nombre: 'Gael Inventado',
        celular: '+51987654328',
        rol: 'vendedor',
        tiendaId: T2.id,
      });
      expect(await enlacesDe(usuario.id)).toBe(1);

      await suspenderUsuario(e.deps, dante, usuario.id);
      expect(await enlacesDe(usuario.id)).toBe(1);

      const sesionNueva = await abrirSesion(e.reloj, { id: usuario.id } as never);
      expect(sesionNueva.sesionId).toBeTruthy();
      await reactivarUsuario(e.deps, dante, usuario.id);
      expect(await sesionesDe(usuario.id)).toBe(1);
      expect(await enlacesDe(usuario.id)).toBe(1);

      await eliminarUsuario(e.deps, dante, usuario.id);
      expect(await sesionesDe(usuario.id)).toBe(0);
      expect(await enlacesDe(usuario.id)).toBe(0);
    });

    it('reactivarse a sí mismo no es una baja: un administrador activo puede, y conserva su sesión', async () => {
      const dante = await actorConSesion(e.reloj, U.dante);
      const r = await reactivarUsuario(e.deps, dante, U.dante.id);
      expect(r).toMatchObject({ id: U.dante.id, estado: 'activo' });
      expect(await sesionesDe(U.dante.id)).toBe(1);
    });

    it('si el UPDATE no devuelve fila → NO_ENCONTRADO y no cambia nada', async () => {
      const ana = await actorConSesion(e.reloj, U.ana);
      await conDisparador('usuarios', 'UPDATE', 'ROW', 'RETURN NULL;', async () => {
        expect(await errorDe(suspenderUsuario(e.deps, ana, U.beto.id))).toMatchObject({ code: 'NO_ENCONTRADO', status: 404 });
      });
      const [fila] = await sql<{ estado: string }>('SELECT estado FROM public.usuarios WHERE id = $1', [U.beto.id]);
      expect(fila?.estado).toBe('activo');
    });
  });
});
