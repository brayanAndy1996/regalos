// EO-4 · Enumeración de cuentas y fuerza bruta: respuestas, tiempos, formatos del celular, IP falsificada
// (spec 005, riesgo 2). Ver EO-4-enumeracion-y-fuerza-bruta.md.
import { describe, expect, it } from 'vitest';
import {
  ANA,
  BETO,
  CARLA,
  CELULAR_INEXISTENTE,
  CLAVE,
  DANTE,
  MS,
  T1,
  codigoDe,
  mediana,
  sinCookie,
  usarMundo,
  type Respuesta,
} from './comun.js';

const m = usarMundo();

const MAL = 'clave-INCORRECTA-999';
const FORMATOS_DE_ANA = ['987654321', '+51987654321', '51 987-654-321', ' 987 654 321 ', '+51 987 654 321', '51987654321'];

/** Lo que una persona externa puede comparar de una respuesta: estado, cuerpo y cabeceras que importan. */
function huella(r: Respuesta): string {
  return JSON.stringify({
    status: r.status,
    texto: r.texto,
    tipo: r.cabeceras.get('content-type'),
    cookies: r.cookies.length,
    largo: r.cabeceras.get('content-length'),
  });
}

async function ingresar(celular: string, contrasena: string, extra: Record<string, string> = {}): Promise<Respuesta> {
  return m.ingresarSinLimpiar(celular, contrasena, { cabeceras: extra });
}

describe('EO-4 · sin enumeración de cuentas', () => {
  it('cinco motivos distintos de fallo dan la misma respuesta, byte por byte y sin cookie', async () => {
    const dante = await m.sesion(DANTE);
    // Beto eliminado, Carla sin contraseña (cuenta recién creada), Ana con la clave mala, un número que no existe y uno mal formado.
    expect((await m.post(`/api/acceso/usuarios/${BETO.id}/eliminar`, undefined, dante)).status).toBe(200);
    await m.sql('UPDATE public.usuarios SET hash_contrasena = NULL WHERE id = $1', [CARLA.id]);
    const casos: [string, string, string][] = [
      ['clave errada de una cuenta activa', ANA.celular, MAL],
      ['celular inexistente', CELULAR_INEXISTENTE, CLAVE],
      ['usuario eliminado, con su clave correcta', BETO.celular, CLAVE],
      ['cuenta sin contraseña todavía', CARLA.celular, CLAVE],
      ['celular mal formado', 'abc-123', CLAVE],
      ['celular con otro prefijo', '+1 987 654 321', CLAVE],
      ['celular vacío', '', CLAVE],
    ];
    const huellas = new Set<string>();
    for (const [nombre, celular, clave] of casos) {
      await m.limpiarIntentos();
      const r = await ingresar(celular, clave);
      expect(r.status, `${nombre}: ${r.texto}`).toBe(401);
      expect(codigoDe(r), nombre).toBe('CREDENCIALES_INVALIDAS');
      sinCookie(r, nombre);
      huellas.add(huella(r));
    }
    expect([...huellas], 'todas las respuestas 401 deben ser idénticas').toHaveLength(1);
  });

  it('suspendido o tienda suspendida: con la clave errada se ve igual que cualquier fallo; solo con la correcta aparece ACCESO_SUSPENDIDO, sin cookie', async () => {
    const dante = await m.sesion(DANTE);
    expect((await m.post(`/api/acceso/usuarios/${BETO.id}/suspender`, undefined, dante)).status).toBe(200);
    await m.limpiarIntentos();
    const testigo = huella(await ingresar(CELULAR_INEXISTENTE, MAL));
    expect(huella(await ingresar(BETO.celular, MAL)), 'suspendido con clave errada').toBe(testigo);
    const bien = await ingresar(BETO.celular, CLAVE);
    expect(bien.status, bien.texto).toBe(403);
    expect(codigoDe(bien)).toBe('ACCESO_SUSPENDIDO');
    sinCookie(bien, 'suspendido con clave correcta');

    await m.sql("UPDATE public.tiendas SET estado = 'suspendida' WHERE id = $1", [T1]);
    await m.limpiarIntentos();
    expect(huella(await ingresar(ANA.celular, MAL)), 'tienda suspendida con clave errada').toBe(testigo);
    const bienAna = await ingresar(ANA.celular, CLAVE);
    expect(bienAna.status, bienAna.texto).toBe(403);
    expect(codigoDe(bienAna)).toBe('ACCESO_SUSPENDIDO');
    sinCookie(bienAna, 'tienda suspendida con clave correcta');
  });

  it('los tiempos no delatan: una cuenta inexistente, eliminada, sin contraseña o un celular malformado cuestan lo mismo que una clave errada', async () => {
    const dante = await m.sesion(DANTE);
    expect((await m.post(`/api/acceso/usuarios/${BETO.id}/eliminar`, undefined, dante)).status).toBe(200);
    await m.sql('UPDATE public.usuarios SET hash_contrasena = NULL WHERE id = $1', [CARLA.id]);
    const muestras = 9;
    const medir = async (celular: string, clave: string): Promise<number> => {
      const ms: number[] = [];
      for (let i = 0; i < muestras; i++) {
        await m.limpiarIntentos();
        ms.push((await ingresar(celular, clave)).ms);
      }
      return mediana(ms);
    };
    const existente = await medir(ANA.celular, MAL);
    const otros: [string, number][] = [
      ['inexistente', await medir(CELULAR_INEXISTENTE, MAL)],
      ['eliminado', await medir(BETO.celular, CLAVE)],
      ['sin contraseña', await medir(CARLA.celular, CLAVE)],
      ['mal formado', await medir('abc-123', CLAVE)],
    ];
    for (const [nombre, ms] of otros) {
      expect(ms, `${nombre}: ${Math.round(ms)} ms contra ${Math.round(existente)} ms de una clave errada`).toBeGreaterThanOrEqual(existente * 0.5);
    }
  });
});

describe('EO-4 · el límite de intentos', () => {
  it('cuenta por celular sin importar cómo se escribe: seis formatos distintos suman, y un inexistente responde igual al bloqueo', async () => {
    await m.limpiarIntentos();
    for (const formato of FORMATOS_DE_ANA.slice(0, 5)) {
      const r = await ingresar(formato, MAL);
      expect(r.status, `${formato}: ${r.texto}`).toBe(401);
    }
    const sexto = await ingresar(FORMATOS_DE_ANA[5]!, CLAVE);
    expect(sexto.status, `el 6.º, aun con la clave correcta: ${sexto.texto}`).toBe(429);
    expect(codigoDe(sexto)).toBe('DEMASIADOS_INTENTOS');
    sinCookie(sexto, 'bloqueado');

    // El mismo bloqueo para un número que no existe tras sus 5 fallos: sin cuentas que delatar.
    for (const formato of ['987654399', '+51987654399', '51 987-654-399', ' 987 654 399 ', '+51 987 654 399']) {
      expect((await ingresar(formato, MAL)).status).toBe(401);
    }
    const inexistente = await ingresar('51987654399', CLAVE);
    expect(huella(inexistente)).toBe(huella(sexto));

    // Escribir el celular de otra forma no abre la puerta, y las demás cuentas no se enteran.
    for (const formato of FORMATOS_DE_ANA) expect((await ingresar(formato, CLAVE)).status, formato).toBe(429);
    expect((await ingresar(DANTE.celular, CLAVE)).status, 'otra cuenta, otra clave de intentos').toBe(200);
  });

  it('el bloqueo dura 15 minutos: pasados los 15 se entra y el éxito reinicia el conteo', async () => {
    await m.limpiarIntentos();
    for (let i = 0; i < 5; i++) expect((await ingresar(ANA.celular, MAL)).status).toBe(401);
    expect((await ingresar(ANA.celular, CLAVE)).status).toBe(429);
    m.reloj.avanzar(15 * MS.minuto + MS.segundo);
    const dentro = await ingresar(ANA.celular, CLAVE);
    expect(dentro.status, `a los 15 min + 1 s: ${dentro.texto}`).toBe(200);
    // Reinicio: 4 fallos y un éxito, dos veces seguidas, no bloquean (son 5 «seguidos» solo si no hay éxito entre ellos).
    for (let ronda = 0; ronda < 2; ronda++) {
      for (let i = 0; i < 4; i++) expect((await ingresar(ANA.celular, MAL)).status, `ronda ${ronda} fallo ${i}`).toBe(401);
      expect((await ingresar(ANA.celular, CLAVE)).status, `ronda ${ronda} éxito`).toBe(200);
    }
    // Un fallo nuevo después de reiniciar cuenta desde 1: hacen falta 5 seguidos para el bloqueo.
    for (let i = 0; i < 5; i++) expect((await ingresar(ANA.celular, MAL)).status).toBe(401);
    expect((await ingresar(ANA.celular, CLAVE)).status).toBe(429);
  });

  it('20 intentos errados a la vez contra una misma cuenta: solo 5 llegan a comprobar la clave, el resto es 429', async () => {
    await m.limpiarIntentos();
    const rs = await Promise.all(Array.from({ length: 20 }, () => ingresar(BETO.celular, MAL)));
    const estados = rs.map((r) => r.status).sort();
    expect(estados.filter((s) => s === 401), `estados: ${estados.join(',')}`).toHaveLength(5);
    expect(estados.filter((s) => s === 429)).toHaveLength(15);
    // Ni una clave correcta pasa mientras dure el bloqueo.
    expect((await ingresar(BETO.celular, CLAVE)).status).toBe(429);
    expect(await m.sesionesDe(BETO.id)).toBe(0);
  });

  it('30 fallos desde una IP con celulares distintos bloquean a esa IP aunque cambie X-Forwarded-For en cada petición', async () => {
    await m.limpiarIntentos();
    const estados: number[] = [];
    for (let i = 0; i < 31; i++) {
      const celular = `9876540${String(i).padStart(2, '0')}`; // 9 dígitos, ninguno es de una cuenta
      const r = await ingresar(celular, MAL, {
        'x-forwarded-for': `203.0.113.${i + 1}`,
        'x-real-ip': `198.51.100.${i + 1}`,
        forwarded: `for=192.0.2.${i + 1}`,
      });
      estados.push(r.status);
    }
    expect(estados.slice(0, 30), 'los 30 primeros se comprueban').toEqual(Array(30).fill(401));
    expect(estados[30], 'el 31.º ya está bloqueado por IP').toBe(429);
    // Esa IP bloqueada tampoco deja entrar a una cuenta que no falló nunca, y la respuesta es la de siempre.
    const ana = await ingresar(ANA.celular, CLAVE, { 'x-forwarded-for': '203.0.113.250' });
    expect(ana.status, ana.texto).toBe(429);
    expect(codigoDe(ana)).toBe('DEMASIADOS_INTENTOS');
    sinCookie(ana, 'IP bloqueada');
    // Pasados los 15 min vuelve.
    m.reloj.avanzar(15 * MS.minuto + MS.segundo);
    expect((await ingresar(ANA.celular, CLAVE)).status).toBe(200);
  });

  it('el conteo vive en la base: si se vacía la memoria del proceso no se pierde (las filas están en intentos_ingreso)', async () => {
    await m.limpiarIntentos();
    for (let i = 0; i < 5; i++) await ingresar(ANA.celular, MAL);
    const filas = await m.sql<{ n: string }>('SELECT count(*)::text AS n FROM public.intentos_ingreso');
    expect(Number(filas[0]?.n), 'al menos la fila del celular y la de la IP').toBeGreaterThanOrEqual(2);
    // Ni el celular ni el token de ningún tipo se guardan en claro en la clave del conteo.
    const claves = await m.sql<{ clave: Buffer }>('SELECT clave FROM public.intentos_ingreso');
    for (const { clave } of claves) {
      const texto = clave.toString('latin1');
      expect(texto).not.toContain('987654321');
      expect(clave.length, 'SHA-256').toBe(32);
    }
  });
});

describe('EO-4 · entrada hostil en ingresar', () => {
  it('contraseña de 129 puntos de código o de 600 caracteres: 400 que no repite ni el celular ni la contraseña, sin calcular argon2', async () => {
    await m.limpiarIntentos();
    const casos = ['Z'.repeat(129), 'Z'.repeat(600), 'ñ'.repeat(129)];
    const normal = await ingresar(ANA.celular, MAL);
    for (const clave of casos) {
      const r = await m.pedir('POST', '/api/acceso/ingresar', { cuerpo: { celular: ANA.celular, contrasena: clave } });
      expect(r.status, `${clave.length} caracteres: ${r.texto}`).toBe(400);
      expect(r.texto).not.toContain(ANA.celular);
      expect(r.texto).not.toContain(clave.slice(0, 20));
      expect(r.ms, 'rechazada sin pasar por argon2').toBeLessThan(normal.ms * 0.6);
    }
    const largo = await m.pedir('POST', '/api/acceso/ingresar', { cuerpo: { celular: '9'.repeat(33), contrasena: CLAVE } });
    expect(largo.status).toBe(400);
    expect(largo.texto).not.toContain('9999999999');
  });

  it('cuerpos rotos, tipos que no son texto y claves de más: 4xx sin eco y nunca 5xx ni cookie', async () => {
    await m.limpiarIntentos();
    const crudos = [
      '{"celular":"987654321","contrasena":',
      '[]',
      'null',
      '"987654321"',
      '{"celular":987654321,"contrasena":"clave-INVENTADA-123"}',
      '{"celular":{"$ne":""},"contrasena":{"$ne":""}}',
      '{"celular":["987654321"],"contrasena":["clave-INVENTADA-123"]}',
      '{"celular":"987654321","contrasena":"clave-INVENTADA-123","rol":"administrador","tiendaId":"x"}',
    ];
    for (const crudo of crudos) {
      const r = await m.pedir('POST', '/api/acceso/ingresar', { crudo });
      expect(r.status, `${crudo}: ${r.status} ${r.texto}`).toBeGreaterThanOrEqual(200);
      expect(r.status, crudo).toBeLessThan(500);
      if (r.status === 200) {
        // Solo el último caso (claves de más) puede entrar, y entra como Ana, sin cambiar de rol.
        expect(crudo).toContain('"rol":"administrador"');
        expect(r.json?.usuario).toMatchObject({ id: ANA.id, rol: 'dueno', tiendaId: T1 });
      } else {
        sinCookie(r, crudo);
        expect(r.texto).not.toContain('clave-INVENTADA-123');
        expect(r.texto).not.toContain('987654321');
      }
    }
  });

  it('el 400 y el 401 no nombran la cuenta y ninguna respuesta de ingresar lleva el token fuera de Set-Cookie', async () => {
    await m.limpiarIntentos();
    const ok = await ingresar(ANA.celular, CLAVE);
    expect(ok.status).toBe(200);
    const cookie = ok.cookies.find((c) => c.startsWith('__Host-sesion='));
    expect(cookie).toBeDefined();
    const token = cookie!.slice('__Host-sesion='.length).split(';')[0]!;
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(ok.texto).not.toContain(token);
    for (const [nombre, valor] of ok.cabeceras.entries()) {
      if (nombre === 'set-cookie') continue;
      expect(valor, `la cabecera ${nombre} no debe llevar el token`).not.toContain(token);
    }
    expect(cookie).toMatch(/;\s*HttpOnly/i);
    expect(cookie).toMatch(/;\s*Secure/i);
    expect(cookie).toMatch(/;\s*SameSite=Lax/i);
    expect(cookie).toMatch(/;\s*Path=\//i);
    expect(cookie).not.toMatch(/Domain=/i);
    // Los logs de todo este escenario no contienen el celular, la clave, el token ni la IP.
    const registro = m.logs.join('\n');
    for (const dato of ['987654321', CLAVE, MAL, token, '127.0.0.1', '::1', 'Ana Inventada']) {
      expect(registro, `el log no debe contener «${dato}»`).not.toContain(dato);
    }
  });
});
