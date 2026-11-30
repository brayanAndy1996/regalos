// Spec 005 · T6 · Límite de intentos de ingreso (PA-3, CA-12): 5 fallos seguidos por celular o 30 por IP en 15 min →
// espera de 15 min. El intento se reserva con un incremento atómico antes de argon2 (plan, «Orden de `ingresar`»).
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hayBase } from '../../../db/test/arnes/index.js';
import { cambiarContrasena, ingresar } from '../../src/acceso/index.js';
import {
  CELULAR_INEXISTENTE,
  CONTRASENA,
  IP_A,
  IP_B,
  MINUTO,
  NUEVA,
  U,
  actorConSesion,
  cerrarAcceso,
  contar,
  crearEntorno,
  errorDe,
  hashReal,
  mediana,
  prepararAcceso,
  reiniciar,
  reiniciarIntentos,
  sha256,
  sql,
  type Entorno,
} from './ayuda.js';

vi.setConfig({ testTimeout: 120_000 });
const conBase = await hayBase();

const BLOQUEO = { code: 'DEMASIADOS_INTENTOS', status: 429 } as const;
const INVALIDAS = { code: 'CREDENCIALES_INVALIDAS', status: 401 } as const;

describe.skipIf(!conBase)('intentos de ingreso', () => {
  beforeAll(prepararAcceso);
  afterAll(cerrarAcceso);

  let e: Entorno;
  beforeEach(async () => {
    e = crearEntorno();
    await reiniciar(e.reloj);
  });

  const probar = (celular: string, contrasena: string, ip = IP_A) => ingresar(e.deps, { celular, contrasena, ip });
  const fallar = (celular: string, veces: number, ip = IP_A) =>
    (async () => {
      for (let i = 0; i < veces; i++) expect(await errorDe(probar(celular, NUEVA, ip))).toMatchObject(INVALIDAS);
    })();

  describe('por celular', () => {
    it('5 fallos seguidos: el 6.º, aun con la contraseña correcta, → DEMASIADOS_INTENTOS 429', async () => {
      await fallar('987654321', 5);
      expect(await errorDe(probar('987654321', CONTRASENA))).toMatchObject(BLOQUEO);
      expect(await contar('sesiones')).toBe(0);
    });

    it('4 fallos y la contraseña correcta en el 5.º intento: entra', async () => {
      await fallar('987654321', 4);
      expect((await probar('987654321', CONTRASENA)).usuario.id).toBe(U.ana.id);
    });

    it('cuenta igual escrito de otra forma: 3 como «987654321» y 2 como «+51 987 654 321»', async () => {
      await fallar('987654321', 3);
      await fallar('+51 987 654 321', 2);
      expect(await errorDe(probar('51-987-654-321', CONTRASENA))).toMatchObject(BLOQUEO);
      expect(await errorDe(probar('987654321', CONTRASENA))).toMatchObject(BLOQUEO);
    });

    it('con un celular inexistente la respuesta es la misma, también el 429', async () => {
      await fallar(CELULAR_INEXISTENTE, 5);
      const bloqueado = await errorDe(probar(CELULAR_INEXISTENTE, CONTRASENA));
      expect(bloqueado).toMatchObject(BLOQUEO);

      await reiniciarIntentos();
      await fallar('987654321', 5);
      expect(await errorDe(probar('987654321', CONTRASENA))).toEqual(bloqueado);
    });

    it('un usuario eliminado también se bloquea igual (sin revelar el estado)', async () => {
      await sql("UPDATE public.usuarios SET estado = 'eliminado' WHERE id = $1", [U.fito.id]);
      await fallar(U.fito.celular, 5);
      expect(await errorDe(probar(U.fito.celular, CONTRASENA))).toMatchObject(BLOQUEO);
    });

    it('a los 14 min 59 s del 5.º fallo sigue bloqueado', async () => {
      await fallar('987654321', 5);
      e.reloj.avanzar(15 * MINUTO - 1_000);
      expect(await errorDe(probar('987654321', CONTRASENA))).toMatchObject(BLOQUEO);
    });

    it('a los 15 min (+ 1 s) vuelve a entrar', async () => {
      await fallar('987654321', 5);
      e.reloj.avanzar(15 * MINUTO + 1_000);
      expect((await probar('987654321', CONTRASENA)).usuario.id).toBe(U.ana.id);
    });

    it('a los 15 min exactos ya no hay bloqueo (vigencia [inicio, fin))', async () => {
      await fallar('987654321', 5);
      e.reloj.avanzar(15 * MINUTO);
      expect((await probar('987654321', CONTRASENA)).usuario.id).toBe(U.ana.id);
    });

    it('un ingreso correcto reinicia el conteo: 4 fallos, éxito, 4 fallos y otro éxito', async () => {
      await fallar('987654321', 4);
      await probar('987654321', CONTRASENA);
      await fallar('987654321', 4);
      expect((await probar('987654321', CONTRASENA)).usuario.id).toBe(U.ana.id);
    });

    it('tras el éxito hacen falta otros 5 fallos para bloquear', async () => {
      await fallar('987654321', 4);
      await probar('987654321', CONTRASENA);
      await fallar('987654321', 5);
      expect(await errorDe(probar('987654321', CONTRASENA))).toMatchObject(BLOQUEO);
    });

    it('la ventana corre desde el primer fallo: 3 fallos, 15 min + 1 s, 2 fallos más no bloquean', async () => {
      await fallar('987654321', 3);
      e.reloj.avanzar(15 * MINUTO + 1_000);
      await fallar('987654321', 2);
      expect((await probar('987654321', CONTRASENA)).usuario.id).toBe(U.ana.id);
    });

    it('el bloqueo de un celular no afecta a otro celular ni a otra IP', async () => {
      await fallar('987654321', 5);
      expect((await probar(U.beto.celular, CONTRASENA)).usuario.id).toBe(U.beto.id);
      expect(await errorDe(probar('987654321', CONTRASENA, IP_B))).toMatchObject(BLOQUEO);
    });

    it('el conteo vive en la base (sobrevive a reiniciar la API): clave = SHA-256 de «celular:+519…» y de «ip:<ip>»', async () => {
      await fallar('+51 987 654 321', 5);
      const filas = await sql<{ clave: Buffer; fallos: number }>('SELECT clave, fallos FROM public.intentos_ingreso');
      const porClave = new Map(filas.map((f) => [f.clave.toString('hex'), f.fallos]));
      expect(porClave.size).toBe(2);
      expect(porClave.get(sha256('celular:+51987654321').toString('hex'))).toBe(5);
      expect(porClave.get(sha256(`ip:${IP_A}`).toString('hex'))).toBe(5);
      // Un entorno nuevo (otro proceso) lee el mismo conteo.
      const otro = crearEntorno();
      expect(await errorDe(ingresar(otro.deps, { celular: '987654321', contrasena: CONTRASENA, ip: IP_A }))).toMatchObject(BLOQUEO);
    });

    it('el celular y la IP no se guardan en claro', async () => {
      await fallar('987654321', 2);
      const volcado = (await sql<{ t: string }>('SELECT t::text AS t FROM public.intentos_ingreso t')).map((f) => f.t).join('\n');
      for (const secreto of ['987654321', '51987654321', IP_A]) expect(volcado).not.toContain(secreto);
    });
  });

  describe('por IP', () => {
    const celularesDistintos = (n: number) => Array.from({ length: n }, (_, i) => `+51987650${String(i + 100).padStart(3, '0')}`);

    it('30 fallos desde una IP con celulares distintos → el siguiente, de cualquier celular, → 429 para esa IP', async () => {
      for (const celular of celularesDistintos(30)) {
        expect(await errorDe(probar(celular, NUEVA, IP_A))).toMatchObject(INVALIDAS);
      }
      expect(await errorDe(probar('987654321', CONTRASENA, IP_A))).toMatchObject(BLOQUEO);
      expect(await errorDe(probar(U.beto.celular, CONTRASENA, IP_A))).toMatchObject(BLOQUEO);
      // Otra IP no se ve afectada.
      expect((await probar('987654321', CONTRASENA, IP_B)).usuario.id).toBe(U.ana.id);
    });

    it('29 fallos y el ingreso correcto en el 30.º intento: entra', async () => {
      for (const celular of celularesDistintos(29)) await errorDe(probar(celular, NUEVA, IP_A));
      expect((await probar('987654321', CONTRASENA, IP_A)).usuario.id).toBe(U.ana.id);
    });

    it('la IP vuelve a servir a los 15 min', async () => {
      for (const celular of celularesDistintos(30)) await errorDe(probar(celular, NUEVA, IP_A));
      e.reloj.avanzar(15 * MINUTO + 1_000);
      expect((await probar('987654321', CONTRASENA, IP_A)).usuario.id).toBe(U.ana.id);
    });

    it('IPv6: las direcciones de un mismo /64 cuentan juntas; otro /64, no', async () => {
      const mismoPrefijo = (i: number) => `2001:db8:abcd:12:${i.toString(16)}::${i.toString(16)}`;
      for (let i = 1; i <= 30; i++) {
        await errorDe(probar(`+51987651${String(i).padStart(3, '0')}`, NUEVA, mismoPrefijo(i)));
      }
      expect(await errorDe(probar('987654321', CONTRASENA, '2001:db8:abcd:12:ffff::1'))).toMatchObject(BLOQUEO);
      expect((await probar('987654321', CONTRASENA, '2001:db8:abcd:13::1')).usuario.id).toBe(U.ana.id);
    });
  });

  describe('orden: el intento se reserva antes de argon2', () => {
    it('el 429 no calcula argon2: sale en mucho menos tiempo que un fallo que sí lo calcula', async () => {
      // Con el hash barato de siembra (m=1024, t=1) argon2 cuesta ~1 ms, menos que una transacción: se siembra el real (PA-1).
      await sql('UPDATE public.usuarios SET hash_contrasena = $2 WHERE id = $1', [U.ana.id, await hashReal(CONTRASENA)]);
      const fallos: number[] = [];
      for (let i = 0; i < 9; i++) {
        await reiniciarIntentos();
        const inicio = performance.now();
        await errorDe(probar('987654321', NUEVA));
        fallos.push(performance.now() - inicio);
      }
      await reiniciarIntentos();
      await fallar('987654321', 5);
      const bloqueos: number[] = [];
      for (let i = 0; i < 9; i++) {
        const inicio = performance.now();
        expect(await errorDe(probar('987654321', CONTRASENA))).toMatchObject(BLOQUEO);
        bloqueos.push(performance.now() - inicio);
      }
      expect(mediana(fallos)).toBeGreaterThan(5); // sanidad: el fallo sí calcula argon2 con parámetros reales
      expect(mediana(bloqueos)).toBeLessThan(mediana(fallos) * 0.5);
    });

    it('20 intentos errados simultáneos: exactamente 5 llegan a argon2 (401) y 15 → 429', async () => {
      const resultados = await Promise.allSettled(Array.from({ length: 20 }, () => probar('987654321', NUEVA)));
      const codigos = resultados.map((r) => (r.status === 'rejected' ? (r.reason as { code?: string }).code : 'OK'));
      expect(codigos.filter((c) => c === 'CREDENCIALES_INVALIDAS')).toHaveLength(5);
      expect(codigos.filter((c) => c === 'DEMASIADOS_INTENTOS')).toHaveLength(15);
    });
  });

  describe('cambiarContrasena cuenta como intento (CA-11)', () => {
    it('5 contraseñas actuales erradas → la 6.º, aun correcta, → DEMASIADOS_INTENTOS', async () => {
      const actor = await actorConSesion(e.reloj, U.ana);
      for (let i = 0; i < 5; i++) {
        expect(await errorDe(cambiarContrasena(e.deps, actor, { actual: NUEVA, nueva: 'una-clave-NUEVA-789' }))).toMatchObject(INVALIDAS);
      }
      expect(await errorDe(cambiarContrasena(e.deps, actor, { actual: CONTRASENA, nueva: 'una-clave-NUEVA-789' }))).toMatchObject(BLOQUEO);
    });

    it('los fallos al cambiar la contraseña suman a los del ingreso', async () => {
      const actor = await actorConSesion(e.reloj, U.ana);
      await fallar('987654321', 3);
      for (let i = 0; i < 2; i++) await errorDe(cambiarContrasena(e.deps, actor, { actual: NUEVA, nueva: 'una-clave-NUEVA-789' }));
      expect(await errorDe(probar('987654321', CONTRASENA))).toMatchObject(BLOQUEO);
    });
  });
});
