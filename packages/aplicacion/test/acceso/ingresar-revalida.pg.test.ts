// Spec 005 · T19 · `ingresar` revalida al crear la sesión (ADV2-1, H-38, H-45): si mientras corre argon2 cambia la
// contraseña, o el usuario se suspende o se elimina, no nace ninguna sesión. La carrera se arma con una transacción
// abierta que tiene la fila del usuario bloqueada: el ingreso lee el estado viejo, calcula argon2 y espera en el
// `FOR SHARE` del final hasta que la transacción confirma. Contra Postgres real, datos inventados.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hayBase } from '../../../db/test/arnes/index.js';
import { ingresar } from '../../src/acceso/index.js';
import {
  CONTRASENA,
  IP_A,
  NUEVA,
  U,
  cerrarAcceso,
  contar,
  crearEntorno,
  duranteCambio,
  errorDe,
  hashReal,
  prepararAcceso,
  reiniciar,
  type Entorno,
} from './ayuda.js';

vi.setConfig({ testTimeout: 60_000 });
const conBase = await hayBase();

const ingresarMientrasCambia = (e: Entorno, cambio: string, valores: unknown[]) =>
  duranteCambio(cambio, valores, () => ingresar(e.deps, { celular: U.beto.celular, contrasena: CONTRASENA, ip: IP_A }));

describe.skipIf(!conBase)('ingresar · revalidación al crear la sesión', () => {
  beforeAll(prepararAcceso);
  afterAll(cerrarAcceso);

  let e: Entorno;
  beforeEach(async () => {
    e = crearEntorno();
    await reiniciar(e.reloj);
  });

  it('cambiar la contraseña mientras corre argon2 → CREDENCIALES_INVALIDAS, sin sesión y con su log', async () => {
    const nuevoHash = await hashReal(NUEVA);
    const r = (await ingresarMientrasCambia(e, 'UPDATE public.usuarios SET hash_contrasena = $1 WHERE id = $2', [
      nuevoHash,
      U.beto.id,
    ]));

    expect(r.salida, 'el ingreso no debía tener éxito').toBeUndefined();
    const error = await errorDe(Promise.reject(r.error));
    expect(error).toMatchObject({ code: 'CREDENCIALES_INVALIDAS', status: 401 });
    expect(await contar('sesiones', 'usuario_id = $1', [U.beto.id])).toBe(0);
    expect(e.eventos.filter((x) => x.evento === 'acceso.ingreso')).toEqual([]);
    expect(e.eventos).toContainEqual({
      nivel: 'warn',
      evento: 'acceso.fallo',
      campos: { motivo: 'credenciales', usuarioId: U.beto.id, rol: 'vendedor' },
    });
  });

  it('eliminar al usuario mientras corre argon2 → CREDENCIALES_INVALIDAS (no se dice que existía), sin sesión', async () => {
    const r = (await ingresarMientrasCambia(e, "UPDATE public.usuarios SET estado = 'eliminado' WHERE id = $1", [
      U.beto.id,
    ]));

    expect(r.salida).toBeUndefined();
    const error = await errorDe(Promise.reject(r.error));
    expect(error).toMatchObject({ code: 'CREDENCIALES_INVALIDAS', status: 401 });
    expect(await contar('sesiones', 'usuario_id = $1', [U.beto.id])).toBe(0);
    expect(e.eventos).toContainEqual({
      nivel: 'warn',
      evento: 'acceso.fallo',
      campos: { motivo: 'credenciales', usuarioId: U.beto.id, rol: 'vendedor' },
    });
  });

  it('suspender al usuario mientras corre argon2 → ACCESO_SUSPENDIDO, sin sesión y con su log', async () => {
    const r = (await ingresarMientrasCambia(e, "UPDATE public.usuarios SET estado = 'suspendido' WHERE id = $1", [
      U.beto.id,
    ]));

    expect(r.salida).toBeUndefined();
    const error = await errorDe(Promise.reject(r.error));
    expect(error).toMatchObject({ code: 'ACCESO_SUSPENDIDO', status: 403 });
    expect(await contar('sesiones', 'usuario_id = $1', [U.beto.id])).toBe(0);
    expect(e.eventos).toContainEqual({
      nivel: 'warn',
      evento: 'acceso.fallo',
      campos: { motivo: 'suspendido', usuarioId: U.beto.id, rol: 'vendedor' },
    });
  });

  it('un cambio que no toca ni la contraseña ni el estado no estorba: el ingreso sigue y crea su sesión', async () => {
    const r = (await ingresarMientrasCambia(e, "UPDATE public.usuarios SET nombre = 'Beto Cambiado' WHERE id = $1", [
      U.beto.id,
    ]));

    expect(r.error).toBeUndefined();
    expect(r.salida?.usuario.id).toBe(U.beto.id);
    expect(await contar('sesiones', 'usuario_id = $1', [U.beto.id])).toBe(1);
  });
});
