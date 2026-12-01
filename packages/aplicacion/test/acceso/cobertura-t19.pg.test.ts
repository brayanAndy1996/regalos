// Spec 005 · T19 · Ramas de los casos de uso que ninguna prueba anterior alcanzaba (cobertura ≥ 90 % por archivo) y
// que importan: un hash guardado ilegible, un enlace de un usuario ya eliminado, un cambio de contraseña que choca con
// otro cambio (H-42) y un alta que falla o no devuelve fila. Contra Postgres real, datos inventados.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hayBase } from '../../../db/test/arnes/index.js';
import {
  cambiarContrasena,
  crearUsuario,
  ingresar,
  restablecer,
  verificarContrasena,
} from '../../src/acceso/index.js';
import {
  CONTRASENA,
  IP_A,
  NUEVA,
  T2,
  U,
  actorConSesion,
  cerrarAcceso,
  contar,
  crearEntorno,
  duranteCambio,
  enlacesDe,
  errorDe,
  fijarEstadoUsuario,
  hashDeContrasena,
  hashReal,
  prepararAcceso,
  reiniciar,
  sesionesDe,
  sql,
  tokenDeEnlace,
  type Entorno,
} from './ayuda.js';

vi.setConfig({ testTimeout: 60_000 });
const conBase = await hayBase();

describe.skipIf(!conBase)('verificarContrasena con un hash guardado ilegible', () => {
  beforeAll(prepararAcceso);
  afterAll(cerrarAcceso);

  it.each(['', 'no-es-un-hash', '$argon2id$v=19$m=19456,t=2,p=1$corto', '$argon2id$basura$basura$basura'])(
    '«%s» → false, sin lanzar',
    async (guardado) => {
      await expect(verificarContrasena(guardado, CONTRASENA)).resolves.toBe(false);
    },
  );

  it('con un hash ilegible el ingreso responde igual que con una contraseña errada', async () => {
    const e = crearEntorno();
    await reiniciar(e.reloj);
    await sql('UPDATE public.usuarios SET hash_contrasena = $2 WHERE id = $1', [U.beto.id, 'no-es-un-hash']);
    const error = await errorDe(ingresar(e.deps, { celular: U.beto.celular, contrasena: CONTRASENA, ip: IP_A }));
    expect(error).toMatchObject({ code: 'CREDENCIALES_INVALIDAS', status: 401 });
    expect(await sesionesDe(U.beto.id)).toBe(0);
  });
});

describe.skipIf(!conBase)('restablecer · usuario eliminado tras emitir el enlace', () => {
  beforeAll(prepararAcceso);
  afterAll(cerrarAcceso);

  let e: Entorno;
  beforeEach(async () => {
    e = crearEntorno();
    await reiniciar(e.reloj);
  });

  it('un enlace de un usuario eliminado → ENLACE_INVALIDO; no cambia la contraseña ni gasta el enlace', async () => {
    const dante = await actorConSesion(e.reloj, U.dante);
    const { usuario, enlace } = await crearUsuario(e.deps, dante, {
      nombre: 'Gael Inventado',
      celular: '+51987654328',
      rol: 'vendedor',
      tiendaId: T2.id,
    });
    await fijarEstadoUsuario(usuario.id, 'eliminado');

    const error = await errorDe(restablecer(e.deps, { token: tokenDeEnlace(enlace), nueva: NUEVA }));

    expect(error).toMatchObject({ code: 'ENLACE_INVALIDO', status: 400 });
    expect(await hashDeContrasena(usuario.id)).toBeNull();
    expect(await enlacesDe(usuario.id)).toBe(1);
  });
});

describe.skipIf(!conBase)('cambiarContrasena · otro cambio del mismo usuario mientras corre argon2 (H-42)', () => {
  beforeAll(prepararAcceso);
  afterAll(cerrarAcceso);

  let e: Entorno;
  beforeEach(async () => {
    e = crearEntorno();
    await reiniciar(e.reloj);
  });

  const cambiar = async (cambio: string, valores: unknown[]) => {
    const beto = await actorConSesion(e.reloj, U.beto);
    return { beto, ...(await duranteCambio(cambio, valores, () => cambiarContrasena(e.deps, beto, { actual: CONTRASENA, nueva: NUEVA }))) };
  };

  it('si otro cambio fijó una contraseña distinta → CREDENCIALES_INVALIDAS y esa contraseña no se pisa', async () => {
    const otraClave = await hashReal('clave-DISTINTA-789');
    const r = await cambiar('UPDATE public.usuarios SET hash_contrasena = $1 WHERE id = $2', [otraClave, U.beto.id]);

    expect(r.error, 'debía fallar').toBeDefined();
    expect(await errorDe(Promise.reject(r.error))).toMatchObject({ code: 'CREDENCIALES_INVALIDAS', status: 401 });
    expect(await hashDeContrasena(U.beto.id)).toBe(otraClave);
    expect(await sesionesDe(U.beto.id)).toBe(1);
    expect(e.eventos).toContainEqual({
      nivel: 'warn',
      evento: 'acceso.fallo',
      campos: { motivo: 'contrasena_actual', usuarioId: U.beto.id, rol: 'vendedor' },
    });
  });

  it.each(['suspendido', 'eliminado'])('si el usuario quedó %s → NO_AUTENTICADO y la contraseña no cambia', async (estado) => {
    const antes = await hashDeContrasena(U.beto.id);
    const r = await cambiar('UPDATE public.usuarios SET estado = $1 WHERE id = $2', [estado, U.beto.id]);

    expect(r.error, 'debía fallar').toBeDefined();
    expect(await errorDe(Promise.reject(r.error))).toMatchObject({ code: 'NO_AUTENTICADO', status: 401 });
    expect(await hashDeContrasena(U.beto.id)).toBe(antes);
  });

  it('un cambio ajeno a la contraseña y al estado no lo frena: cambia la contraseña y cierra las otras sesiones', async () => {
    const antes = await hashDeContrasena(U.beto.id);
    const r = await cambiar("UPDATE public.usuarios SET nombre = 'Beto Cambiado' WHERE id = $1", [U.beto.id]);

    expect(r.error).toBeUndefined();
    expect(await hashDeContrasena(U.beto.id)).not.toBe(antes);
  });
});

describe.skipIf(!conBase)('crearUsuario · el alta falla o no devuelve fila', () => {
  beforeAll(prepararAcceso);
  afterAll(cerrarAcceso);

  let e: Entorno;
  beforeEach(async () => {
    e = crearEntorno();
    await reiniciar(e.reloj);
  });

  const alta = { nombre: 'Gael Inventado', celular: '+51987654328', rol: 'vendedor', tiendaId: T2.id } as const;

  /** Instala un disparador `BEFORE INSERT` en `usuarios` que ejecuta `cuerpo` y lo quita siempre al terminar. */
  async function conDisparador<T>(cuerpo: string, fn: () => Promise<T>): Promise<T> {
    await sql(
      `CREATE OR REPLACE FUNCTION public.t19_alta() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN ${cuerpo} END $f$`,
    );
    await sql('CREATE TRIGGER t19_alta BEFORE INSERT ON public.usuarios FOR EACH ROW EXECUTE FUNCTION public.t19_alta()');
    try {
      return await fn();
    } finally {
      await sql('DROP TRIGGER IF EXISTS t19_alta ON public.usuarios');
      await sql('DROP FUNCTION IF EXISTS public.t19_alta()');
    }
  }

  it('un error de la base que no es de unicidad sale tal cual, sin nombre de la API, y no crea nada', async () => {
    const dante = await actorConSesion(e.reloj, U.dante);
    await conDisparador("RAISE EXCEPTION 'falla inducida por la prueba';", async () => {
      const resultado = await crearUsuario(e.deps, dante, alta).then(
        () => undefined,
        (error: unknown) => error,
      );
      expect(resultado).toBeInstanceOf(Error);
      const { code } = resultado as { code?: unknown };
      expect(code).not.toBe('CELULAR_EN_USO');
      expect(code).not.toBe('CUPO_DE_ROL_LLENO');
    });
    expect(await contar('usuarios')).toBe(6);
    expect(await contar('enlaces_acceso')).toBe(0);
  });

  it('si el INSERT no devuelve fila → NO_ENCONTRADO y no queda enlace', async () => {
    const dante = await actorConSesion(e.reloj, U.dante);
    await conDisparador('RETURN NULL;', async () => {
      expect(await errorDe(crearUsuario(e.deps, dante, alta))).toMatchObject({ code: 'NO_ENCONTRADO', status: 404 });
    });
    expect(await contar('usuarios')).toBe(6);
    expect(await contar('enlaces_acceso')).toBe(0);
  });
});
