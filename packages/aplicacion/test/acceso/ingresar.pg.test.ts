// Spec 005 · T6 · `ingresar` (CA-1 a CA-4): formatos de celular, sesión nueva, sin enumeración, suspendidos.
// Contra Postgres real con el `Reloj` simulado. Datos inventados.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hayBase } from '../../../db/test/arnes/index.js';
import { ingresar, validarSesion } from '../../src/acceso/index.js';
import {
  BASE,
  CELULAR_INEXISTENTE,
  CONTRASENA,
  DIA,
  HORA,
  IP_A,
  NUEVA,
  T1,
  U,
  cerrarAcceso,
  contar,
  crearEntorno,
  errorDe,
  fijarEstadoTienda,
  fijarEstadoUsuario,
  hashReal,
  mediana,
  prepararAcceso,
  reiniciar,
  reiniciarIntentos,
  sha256,
  sql,
  usuarioSesion,
  type Entorno,
} from './ayuda.js';

vi.setConfig({ testTimeout: 60_000 });
const conBase = await hayBase();

describe.skipIf(!conBase)('ingresar', () => {
  beforeAll(prepararAcceso);
  afterAll(cerrarAcceso);

  let e: Entorno;
  beforeEach(async () => {
    e = crearEntorno();
    await reiniciar(e.reloj);
  });

  const entrar = (u: (typeof BASE)[number], contrasena = CONTRASENA, celular = u.celular, ip = IP_A) =>
    ingresar(e.deps, { celular, contrasena, ip });

  describe('CA-1 · ingreso correcto', () => {
    it.each(['987 654 321', '+51987654321', '51 987-654-321', '987654321', ' 987-654-321 '])(
      'Ana entra con el celular escrito «%s»',
      async (celular) => {
        const salida = await ingresar(e.deps, { celular, contrasena: CONTRASENA, ip: IP_A });
        expect(salida.usuario).toEqual({ id: U.ana.id, nombre: 'Ana Inventada', rol: 'dueno', tiendaId: T1.id });
        expect(salida.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      },
    );

    it('la salida lleva el token y el fin de la sesión (90 días), y ninguna pista del hash', async () => {
      const salida = await entrar(U.ana);
      expect(Object.keys(salida).sort()).toEqual(['token', 'usuario', 'venceEn']);
      expect(salida.venceEn).toEqual(new Date(e.reloj.ahora().getTime() + 90 * DIA));
      expect(JSON.stringify(salida)).not.toContain('argon2');
    });

    it('dos ingresos dan dos tokens distintos y ambos sirven', async () => {
      const a = await entrar(U.ana);
      const b = await entrar(U.ana);
      expect(a.token).not.toBe(b.token);
      expect((await validarSesion(e.deps, a.token)).usuario.id).toBe(U.ana.id);
      expect((await validarSesion(e.deps, b.token)).usuario.id).toBe(U.ana.id);
      expect(await contar('sesiones', 'usuario_id = $1', [U.ana.id])).toBe(2);
    });

    it.each(BASE)('cada rol entra y recibe su usuario de sesión ($rol)', async (u) => {
      const salida = await entrar(u);
      expect(salida.usuario).toEqual(usuarioSesion(u));
    });

    it('la sesión guarda la hora del Reloj y la política de su rol (30 días o 12 h, tope de 90 días)', async () => {
      const casos = [
        [U.ana, 30 * DIA],
        [U.beto, 30 * DIA],
        [U.fito, 30 * DIA],
        [U.dante, 12 * HORA],
        [U.elsa, 12 * HORA],
      ] as const;
      for (const [u, inactividad] of casos) {
        e.reloj.avanzar(1_000);
        const ahora = e.reloj.ahora().getTime();
        const { token } = await entrar(u);
        const filas = await sql<{ creada: string; uso: string; inactividad: string; vence: string }>(
          `SELECT floor(extract(epoch FROM creada_en) * 1000)::text AS creada,
                  floor(extract(epoch FROM ultimo_uso_en) * 1000)::text AS uso,
                  floor(extract(epoch FROM vence_inactividad_en) * 1000)::text AS inactividad,
                  floor(extract(epoch FROM vence_en) * 1000)::text AS vence
             FROM public.sesiones WHERE token_hash = $1`,
          [sha256(token)],
        );
        expect(filas).toEqual([
          { creada: String(ahora), uso: String(ahora), inactividad: String(ahora + inactividad), vence: String(ahora + 90 * DIA) },
        ]);
      }
    });
  });

  describe('CA-4 · solo el SHA-256 del token en la base', () => {
    it('la fila guarda sha256(token) y ninguna tabla contiene el token', async () => {
      const { token } = await entrar(U.ana);
      const filas = await sql<{ h: Buffer }>('SELECT token_hash AS h FROM public.sesiones WHERE usuario_id = $1', [U.ana.id]);
      expect(filas).toHaveLength(1);
      expect(filas[0]?.h.equals(sha256(token))).toBe(true);
      for (const tabla of ['usuarios', 'sesiones', 'intentos_ingreso', 'enlaces_acceso']) {
        const volcado = await sql<{ t: string }>(`SELECT t::text AS t FROM public.${tabla} t`);
        for (const f of volcado) {
          expect(f.t).not.toContain(token);
          expect(f.t).not.toContain(Buffer.from(token, 'base64url').toString('hex'));
        }
      }
    });

    it('mandar como cookie el valor guardado (el hash) no sirve', async () => {
      const { token } = await entrar(U.ana);
      const guardado = sha256(token);
      for (const candidato of [guardado.toString('base64url'), guardado.toString('hex'), guardado.toString('base64')]) {
        expect(await errorDe(validarSesion(e.deps, candidato))).toMatchObject({ code: 'NO_AUTENTICADO', status: 401 });
      }
    });
  });

  describe('CA-2 · sin enumeración', () => {
    it('contraseña errada, celular inexistente, mal escrito, sin contraseña o usuario eliminado: el mismo 401 sin sesión', async () => {
      await fijarEstadoUsuario(U.fito.id, 'eliminado');
      await sql('UPDATE public.usuarios SET hash_contrasena = NULL WHERE id = $1', [U.elsa.id]);
      const intentos = [
        { celular: U.ana.celular, contrasena: NUEVA },
        { celular: CELULAR_INEXISTENTE, contrasena: CONTRASENA },
        { celular: 'no es un celular', contrasena: CONTRASENA },
        { celular: '12345', contrasena: CONTRASENA },
        { celular: U.fito.celular, contrasena: CONTRASENA },
        { celular: U.elsa.celular, contrasena: CONTRASENA },
      ];
      const errores = [];
      for (const i of intentos) {
        await reiniciarIntentos();
        errores.push(await errorDe(ingresar(e.deps, { ...i, ip: IP_A })));
      }
      expect(errores[0]).toMatchObject({ code: 'CREDENCIALES_INVALIDAS', status: 401 });
      for (const err of errores) expect(err).toEqual(errores[0]);
      expect(await contar('sesiones')).toBe(0);
    });

    it('con el celular inexistente también corre argon2: mediana de 20 intentos ≥ 50 % de la del celular existente', async () => {
      await sql('UPDATE public.usuarios SET hash_contrasena = $2 WHERE id = $1', [U.ana.id, await hashReal(CONTRASENA)]);
      const medir = async (celular: string): Promise<number> => {
        const tiempos: number[] = [];
        for (let i = 0; i < 20; i++) {
          await reiniciarIntentos();
          const inicio = performance.now();
          await errorDe(ingresar(e.deps, { celular, contrasena: NUEVA, ip: IP_A }));
          tiempos.push(performance.now() - inicio);
        }
        return mediana(tiempos);
      };
      const existente = await medir(U.ana.celular);
      const inexistente = await medir(CELULAR_INEXISTENTE);
      expect(existente).toBeGreaterThan(5);
      expect(inexistente).toBeGreaterThanOrEqual(existente * 0.5);
    });

    it('la contraseña correcta de un eliminado no entra', async () => {
      await fijarEstadoUsuario(U.beto.id, 'eliminado');
      expect(await errorDe(entrar(U.beto))).toMatchObject({ code: 'CREDENCIALES_INVALIDAS' });
    });

    it('no deja fila de sesión ni cambia nada ante un fallo', async () => {
      const antes = await sql('SELECT row_to_json(u)::jsonb AS f FROM public.usuarios u ORDER BY id');
      await errorDe(entrar(U.ana, NUEVA));
      expect(await contar('sesiones')).toBe(0);
      expect(await sql('SELECT row_to_json(u)::jsonb AS f FROM public.usuarios u ORDER BY id')).toEqual(antes);
    });
  });

  describe('CA-3 · suspendidos', () => {
    it('Beto suspendido con la contraseña correcta → ACCESO_SUSPENDIDO 403, sin sesión', async () => {
      await fijarEstadoUsuario(U.beto.id, 'suspendido');
      expect(await errorDe(entrar(U.beto))).toMatchObject({ code: 'ACCESO_SUSPENDIDO', status: 403 });
      expect(await contar('sesiones')).toBe(0);
    });

    it('Beto suspendido con la contraseña errada → la respuesta de CA-2', async () => {
      await fijarEstadoUsuario(U.beto.id, 'suspendido');
      const errada = await errorDe(entrar(U.beto, NUEVA));
      await reiniciarIntentos();
      const inexistente = await errorDe(ingresar(e.deps, { celular: CELULAR_INEXISTENTE, contrasena: NUEVA, ip: IP_A }));
      expect(errada).toMatchObject({ code: 'CREDENCIALES_INVALIDAS', status: 401 });
      expect(errada).toEqual(inexistente);
    });

    it('T1 suspendida: Ana y Beto con la correcta → ACCESO_SUSPENDIDO; con la errada → CA-2', async () => {
      await fijarEstadoTienda(T1.id, 'suspendida');
      for (const u of [U.ana, U.beto]) {
        await reiniciarIntentos();
        expect(await errorDe(entrar(u))).toMatchObject({ code: 'ACCESO_SUSPENDIDO', status: 403 });
        await reiniciarIntentos();
        expect(await errorDe(entrar(u, NUEVA))).toMatchObject({ code: 'CREDENCIALES_INVALIDAS', status: 401 });
      }
      expect(await contar('sesiones')).toBe(0);
    });

    it('con T1 suspendida, Carla (T2) y los roles de plataforma entran', async () => {
      await fijarEstadoTienda(T1.id, 'suspendida');
      for (const u of [U.carla, U.dante, U.elsa, U.fito]) expect((await entrar(u)).usuario.id).toBe(u.id);
    });

    it('al reactivar al usuario, entra', async () => {
      await fijarEstadoUsuario(U.beto.id, 'suspendido');
      await errorDe(entrar(U.beto));
      await fijarEstadoUsuario(U.beto.id, 'activo');
      expect((await entrar(U.beto)).usuario.id).toBe(U.beto.id);
    });
  });
});
