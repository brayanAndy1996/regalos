// Spec 005 · T15 · Ronda adversarial 1 (caja negra): sesión que sobrevive, escalada, CO-09 hacia la plataforma,
// enumeración por tiempo, tokens y enlaces maleables, cookie y `Origin` hostiles, entrada hostil y fuga en logs.
// ADV-15 a ADV-17 salen de la lectura del código (caja blanca). Las que pasan quedan como regresión.
// Datos inventados (Ley 29733): ningún celular, nombre ni clave es real.
import { request } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ANA,
  BETO,
  CARLA,
  CLAVE,
  CLAVE_NUEVA,
  CELULAR_INEXISTENTE,
  Cliente,
  DANTE,
  ELSA,
  FITO,
  HASH_DE_CLAVE,
  INEXISTENTE,
  INICIO,
  MINUTO,
  NOMBRE_COOKIE,
  PANEL_URL,
  T1,
  T2,
  celularEscrito,
  codigoDe,
  consultar,
  esperarPeticionesEnVuelo,
  estadoDe,
  hayBase,
  limpiarAcceso,
  montarApp,
  pedir,
  prepararBase,
  sembrarAcceso,
  sha256,
  type AppDePrueba,
  type Respuesta,
} from './apoyo.js';

const conBase = await hayBase();

const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** Mismo token con el último carácter cambiado solo en los 2 bits que base64url descarta (43 caracteres = 256 bits + 2). */
function variantePorBitsSobrantes(token: string): string {
  const ultimo = token.at(-1) ?? 'A';
  const valor = ALFABETO.indexOf(ultimo);
  return token.slice(0, -1) + (ALFABETO[valor ^ 1] ?? 'A');
}

/** Mismo token escrito con el alfabeto base64 clásico (`-` → `+`, `_` → `/`). */
const varianteBase64Clasico = (token: string): string => token.replaceAll('-', '+').replaceAll('_', '/');

const tokenDelEnlace = (enlace: string): string => enlace.split('#')[1] ?? '';

/** `POST /ingresar` desde una IP de origen concreta del loopback (127.0.0.0/8), con `Origin` del panel. */
function ingresarDesde(base: string, ipOrigen: string, celular: string, contrasena: string): Promise<{ status: number; code?: string }> {
  const url = new URL(`${base}/api/acceso/ingresar`);
  const cuerpo = JSON.stringify({ celular, contrasena });
  return new Promise((resolver, rechazar) => {
    const req = request(
      {
        host: url.hostname,
        port: url.port,
        path: url.pathname,
        method: 'POST',
        localAddress: ipOrigen,
        headers: { 'content-type': 'application/json', origin: PANEL_URL, 'content-length': Buffer.byteLength(cuerpo) },
      },
      (res) => {
        let texto = '';
        res.on('data', (d: Buffer) => (texto += d.toString()));
        res.on('end', () => {
          let code: string | undefined;
          try {
            code = (JSON.parse(texto) as { code?: string }).code;
          } catch {
            code = undefined;
          }
          resolver({ status: res.statusCode ?? 0, code });
        });
      },
    );
    req.on('error', rechazar);
    req.end(cuerpo);
  });
}

const mediana = (xs: number[]): number => {
  const o = [...xs].sort((a, b) => a - b);
  return o[Math.floor(o.length / 2)] ?? 0;
};

async function activosAdministradores(): Promise<number> {
  const f = await consultar<{ n: string }>(
    "SELECT count(*) AS n FROM public.usuarios WHERE rol = 'administrador' AND estado = 'activo'",
  );
  return Number(f[0]?.n);
}

const D2 = { id: '0192f0a0-0000-7000-8000-000000000107', celular: '+51987654327', nombre: 'Delia Inventada' } as const;

async function sembrarSegundoAdministrador(): Promise<void> {
  await consultar(
    `INSERT INTO public.usuarios (id, tienda_id, rol, nombre, celular, hash_contrasena, estado, creado_en, actualizado_en)
     VALUES ($1, NULL, 'administrador', $2, $3, $4, 'activo', $5, $5)`,
    [D2.id, D2.nombre, D2.celular, HASH_DE_CLAVE, INICIO],
  );
}

// H-62: ADV-4, ADV-8 y ADV-16 hacen varios ingresos con argon2 (hasta 2,5 s medidos sin carga); el tiempo por defecto
// de 5 s no alcanza bajo cobertura en un runner lento. 60 s es ≥ 20 veces lo medido.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

describe.skipIf(!conBase)('005 · ronda adversarial 1', () => {
  let p: AppDePrueba;
  let api: Cliente;

  beforeAll(async () => {
    await prepararBase();
    p = await montarApp();
    api = new Cliente(p.base);
  });
  afterAll(async () => {
    await esperarPeticionesEnVuelo();
    await p?.cerrar();
    await limpiarAcceso();
  });
  beforeEach(async () => {
    await esperarPeticionesEnVuelo();
    p.reloj.reiniciar();
    await sembrarAcceso();
  });

  // ── Fuerza bruta e intentos ──────────────────────────────────────────

  it('ADV-1 · 20 contraseñas erradas en paralelo para un celular: a lo más 5 llegan a argon2; luego la correcta → 429', async () => {
    const respuestas = await Promise.all(
      Array.from({ length: 20 }, (_, i) => api.ingresar(celularEscrito(ANA), `errada-INVENTADA-${i}`)),
    );
    const evaluadas = respuestas.filter((r) => codigoDe(r) === 'CREDENCIALES_INVALIDAS').length;
    expect(evaluadas, respuestas.map((r) => r.status).join(',')).toBeLessThanOrEqual(5);
    expect(respuestas.every((r) => [401, 429].includes(r.status))).toBe(true);
    const correcta = await api.ingresar(celularEscrito(ANA), CLAVE);
    expect(codigoDe(correcta), correcta.resumen).toBe('DEMASIADOS_INTENTOS');
  });

  it('ADV-2 · un ingreso correcto con la cuenta propia no reinicia el conteo de la IP', async () => {
    const fallar = async (n: number, desde: number): Promise<void> => {
      for (let i = 0; i < n; i++) {
        const celular = `9876540${String(desde + i).padStart(2, '0')}`;
        await api.ingresar(celular, 'errada-INVENTADA-1');
      }
    };
    await fallar(15, 0);
    expect((await api.ingresar(celularEscrito(ELSA), CLAVE)).status).toBe(200);
    await fallar(15, 20);
    const despues = await api.ingresar('987654088', 'errada-INVENTADA-1');
    expect(codigoDe(despues), despues.resumen).toBe('DEMASIADOS_INTENTOS');
  });

  it('ADV-3 · el bloqueo por IP es de esa IP: otra IP del loopback sigue entrando', async () => {
    for (let i = 0; i < 30; i++) {
      await ingresarDesde(p.base, '127.0.0.2', `9876541${String(i).padStart(2, '0')}`, 'errada-INVENTADA-1');
    }
    const bloqueada = await ingresarDesde(p.base, '127.0.0.2', '987654199', 'errada-INVENTADA-1');
    expect(bloqueada.code).toBe('DEMASIADOS_INTENTOS');
    const otra = await ingresarDesde(p.base, '127.0.0.3', celularEscrito(ANA), CLAVE);
    expect(otra.status).toBe(200);
  });

  it('ADV-4 · sin enumeración por tiempo: usuario sin contraseña y celular malformado también pagan argon2', async () => {
    const dante = await api.ingresarYObtenerToken(DANTE);
    const alta = await api.post('/usuarios', {
      token: dante,
      cuerpo: { nombre: 'Gina Inventada', celular: '987654340', rol: 'operador' },
    });
    expect(alta.status, alta.resumen).toBe(200);
    const medir = async (celular: string): Promise<number[]> => {
      const tiempos: number[] = [];
      for (let i = 0; i < 15; i++) {
        await consultar('DELETE FROM public.intentos_ingreso');
        const t0 = performance.now();
        const r = await api.ingresar(celular, 'errada-INVENTADA-9');
        tiempos.push(performance.now() - t0);
        expect(codigoDe(r), r.resumen).toBe('CREDENCIALES_INVALIDAS');
      }
      return tiempos;
    };
    const existente = mediana(await medir(celularEscrito(ANA)));
    const sinContrasena = mediana(await medir('987654340'));
    const malformado = mediana(await medir('12345'));
    expect(sinContrasena, `existente ${existente} ms`).toBeGreaterThanOrEqual(existente * 0.5);
    expect(malformado, `existente ${existente} ms`).toBeGreaterThanOrEqual(existente * 0.5);
  });

  // ── Escalada y CO-09 hacia la plataforma ─────────────────────────────

  it('ADV-5 · un dueño no crea cuentas de plataforma (403) y sobre una existente recibe lo mismo que con un id inexistente', async () => {
    const ana = await api.ingresarYObtenerToken(ANA);
    const dante = await api.ingresarYObtenerToken(DANTE);
    for (const [i, rol] of (['administrador', 'operador', 'repartidor'] as const).entries()) {
      const r = await api.post('/usuarios', {
        token: ana,
        cuerpo: { nombre: 'Hugo Inventado', celular: `98765435${i}`, rol },
      });
      expect(r.status, r.resumen).toBe(403);
      expect(codigoDe(r)).toBe('PROHIBIDO');
    }
    expect(await consultar("SELECT id FROM public.usuarios WHERE nombre = 'Hugo Inventado'")).toHaveLength(0);
    const obt = async (id: string): Promise<Respuesta> => api.get(`/usuarios/${id}`, { token: ana });
    const base = await obt(INEXISTENTE);
    expect(base.status).toBe(404);
    for (const objetivo of [DANTE, ELSA, FITO]) {
      const r = await obt(objetivo.id);
      expect([r.status, r.texto], r.resumen).toEqual([base.status, base.texto]);
      for (const accion of ['suspender', 'reactivar', 'eliminar', 'enlace', 'cerrar-sesiones']) {
        const a = await api.accionSobre(ana, objetivo.id, accion);
        const b = await api.accionSobre(ana, INEXISTENTE, accion);
        expect([a.status, a.texto], `${accion} ${a.resumen}`).toEqual([b.status, b.texto]);
      }
    }
    expect(await estadoDe(DANTE.id)).toBe('activo');
    expect((await api.sesion(dante)).status).toBe(200);
    expect(await consultar('SELECT id FROM public.enlaces_acceso')).toHaveLength(0);
  });

  it('ADV-6 ·un `tiendaId` en la query de `usuarios.crear` no cambia la tienda del dueño', async () => {
    const carla = await api.ingresarYObtenerToken(CARLA);
    const r = await api.post(`/usuarios?tiendaId=${T1.id}`, {
      token: carla,
      cuerpo: { nombre: 'Iris Inventada', celular: '987654360', rol: 'vendedor' },
    });
    expect(codigoDe(r), r.resumen).not.toBe('CUPO_DE_ROL_LLENO');
    const enT1 = await consultar('SELECT id FROM public.usuarios WHERE tienda_id = $1', [T1.id]);
    expect(enT1).toHaveLength(2);
    if (r.status === 200) expect(r.json.usuario.tiendaId).toBe(T2.id);
  });

  it('ADV-7 ·reactivar o generar enlace de un eliminado → 404 como inexistente, sin pasar el cupo', async () => {
    const ana = await api.ingresarYObtenerToken(ANA);
    expect((await api.accionSobre(ana, BETO.id, 'eliminar')).status).toBe(200);
    const nuevo = await api.post('/usuarios', {
      token: ana,
      cuerpo: { nombre: 'Bruno Inventado', celular: '987654370', rol: 'vendedor' },
    });
    expect(nuevo.status, nuevo.resumen).toBe(200);
    const dante = await api.ingresarYObtenerToken(DANTE);
    for (const token of [ana, dante]) {
      for (const accion of ['reactivar', 'enlace', 'suspender', 'cerrar-sesiones']) {
        const r = await api.accionSobre(token, BETO.id, accion);
        const b = await api.accionSobre(token, INEXISTENTE, accion);
        expect([r.status, r.texto], `${accion} ${r.resumen}`).toEqual([b.status, b.texto]);
      }
    }
    expect(await estadoDe(BETO.id)).toBe('eliminado');
    const vendedores = await consultar(
      "SELECT id FROM public.usuarios WHERE tienda_id = $1 AND rol = 'vendedor' AND estado <> 'eliminado'",
      [T1.id],
    );
    expect(vendedores).toHaveLength(1);
  });

  it('ADV-8 ·dos administradores se suspenden a la vez: siempre queda uno activo', async () => {
    for (let ronda = 0; ronda < 6; ronda++) {
      await sembrarAcceso();
      await sembrarSegundoAdministrador();
      const dante = await api.ingresarYObtenerToken(DANTE);
      const delia = tokenDeIngreso(await api.ingresar(D2.celular, CLAVE));
      const accion = ronda % 2 === 0 ? 'suspender' : 'eliminar';
      const [a, b] = await Promise.all([
        api.accionSobre(dante, D2.id, accion),
        api.accionSobre(delia, DANTE.id, accion),
      ]);
      expect(await activosAdministradores(), `ronda ${ronda} ${accion}: ${a.status} / ${b.status}`).toBeGreaterThanOrEqual(1);
    }
  });

  // ── Tokens, cookie y `Origin` hostiles ───────────────────────────────

  it('ADV-9 ·el token de sesión no es maleable: bits sobrantes, alfabeto base64 clásico o relleno `=` → 401', async () => {
    let token = '';
    for (let i = 0; i < 12 && !/[-_]/.test(token); i++) token = await api.ingresarYObtenerToken(ANA);
    expect(token).toMatch(/[-_]/);
    for (const variante of [variantePorBitsSobrantes(token), varianteBase64Clasico(token), `${token}=`]) {
      expect(variante).not.toBe(token);
      const r = await api.sesion(variante);
      expect(r.status, `variante ${JSON.stringify(variante.slice(-3))}: ${r.resumen}`).toBe(401);
    }
    expect((await api.sesion(token)).status).toBe(200);
    // Cookie duplicada, otro nombre o `Authorization: Bearer` tampoco autentican.
    const casos: { cookieCruda?: string; cabeceras?: Record<string, string> }[] = [
      { cookieCruda: `${NOMBRE_COOKIE}=${token}; ${NOMBRE_COOKIE}=basura` },
      { cookieCruda: `${NOMBRE_COOKIE}=basura; ${NOMBRE_COOKIE}=${token}` },
      { cookieCruda: `sesion=${token}` },
      { cookieCruda: `__host-sesion=${token}` },
      { cabeceras: { authorization: `Bearer ${token}` } },
    ];
    for (const c of casos) {
      const r = await api.get('/sesion', c);
      expect(r.status, `${JSON.stringify(c).replace(token, '<token>')}: ${r.status}`).toBe(401);
    }
  });

  it('ADV-10 ·`Origin` parecido al del panel → 403 y la sesión sigue', async () => {
    const token = await api.ingresarYObtenerToken(ANA);
    const origenes = [
      'null',
      `${PANEL_URL}.ataque.example`,
      `${PANEL_URL}@ataque.example`,
      `${PANEL_URL}1`,
      `${PANEL_URL}, https://ataque.example`,
      `https://ataque.example, ${PANEL_URL}`,
      PANEL_URL.replace('http:', 'https:'),
    ];
    for (const origen of origenes) {
      const r = await api.post('/salir', { token, origen });
      expect(r.status, `${origen}: ${r.resumen}`).toBe(403);
    }
    expect((await api.sesion(token)).status).toBe(200);
  });

  it('ADV-11 ·un GET o HEAD sobre una ruta que modifica no cambia nada (sin `Origin`)', async () => {
    const ana = await api.ingresarYObtenerToken(ANA);
    const beto = await api.ingresarYObtenerToken(BETO);
    for (const metodo of ['GET', 'HEAD']) {
      for (const ruta of [`/usuarios/${BETO.id}/suspender`, `/usuarios/${BETO.id}/eliminar`, `/usuarios/${BETO.id}/cerrar-sesiones`, '/salir', '/sesiones/cerrar-otras']) {
        const r = await pedir(p.base, metodo, `/acceso${ruta}`, { token: ana, origen: null });
        expect(r.status, `${metodo} ${ruta}: ${r.resumen}`).toBeGreaterThanOrEqual(400);
      }
    }
    expect(await estadoDe(BETO.id)).toBe('activo');
    expect((await api.sesion(beto)).status).toBe(200);
    expect((await api.sesion(ana)).status).toBe(200);
  });

  // ── Enlaces ──────────────────────────────────────────────────────────

  it('ADV-12 ·el enlace no es maleable ni se usa con su hash; una contraseña débil no lo quema ni toca las sesiones', async () => {
    const dante = await api.ingresarYObtenerToken(DANTE);
    const beto = await api.ingresarYObtenerToken(BETO);
    const gen = await api.accionSobre(dante, BETO.id, 'enlace');
    expect(gen.status, gen.resumen).toBe(200);
    const token = tokenDelEnlace(gen.json.enlace);
    const invalido = await api.post('/restablecer', { cuerpo: { token: 'x'.repeat(43), nueva: CLAVE_NUEVA } });
    expect(codigoDe(invalido)).toBe('ENLACE_INVALIDO');
    for (const variante of [
      variantePorBitsSobrantes(token),
      `${token}=`,
      varianteBase64Clasico(token),
      sha256(token).toString('hex'),
      sha256(token).toString('base64url'),
    ]) {
      if (variante === token) continue;
      const r = await api.post('/restablecer', { cuerpo: { token: variante, nueva: CLAVE_NUEVA } });
      expect([r.status, r.texto], r.resumen).toEqual([invalido.status, invalido.texto]);
    }
    const debil = await api.post('/restablecer', { cuerpo: { token, nueva: '1234567' } });
    expect(codigoDe(debil), debil.resumen).toBe('CONTRASENA_DEBIL');
    expect((await api.sesion(beto)).status).toBe(200);
    const bueno = await api.post('/restablecer', { cuerpo: { token, nueva: CLAVE_NUEVA } });
    expect(bueno.status, bueno.resumen).toBe(200);
    expect((await api.sesion(beto)).status).toBe(401);
  });

  // ── Entrada hostil y logs ────────────────────────────────────────────

  it('ADV-13 ·entrada de tipo hostil → 400 o 404 con nombre, nunca 500, y sin eco del celular ni la clave', async () => {
    const dante = await api.ingresarYObtenerToken(DANTE);
    const cuerpos: unknown[] = [
      { celular: ['987654321'], contrasena: CLAVE },
      { celular: 987654321, contrasena: CLAVE },
      { celular: '987654321', contrasena: { toString: CLAVE } },
      { celular: '987654321', contrasena: ['clave-INVENTADA-123'] },
      { celular: '987654321' },
      { celular: { $ne: null }, contrasena: CLAVE },
    ];
    for (const cuerpo of cuerpos) {
      const r = await api.post('/ingresar', { cuerpo });
      expect(r.status, r.resumen).toBe(400);
      expect(r.texto).not.toMatch(/987654|clave-INVENTADA/);
    }
    const nul = await api.ingresar(celularEscrito(ANA), 'clave-INVENTADA-123\u0000x');
    expect([400, 401], nul.resumen).toContain(nul.status);
    const sinTienda = await api.post('/usuarios', {
      token: dante,
      cuerpo: { nombre: 'Juan Inventado', celular: '987654380', rol: 'vendedor', tiendaId: INEXISTENTE },
    });
    expect(codigoDe(sinTienda), sinTienda.resumen).toBe('NO_ENCONTRADO');
    const sinTiendaDueno = await api.post('/usuarios', {
      token: dante,
      cuerpo: { nombre: 'Juan Inventado', celular: '987654381', rol: 'dueno' },
    });
    expect(sinTiendaDueno.status, sinTiendaDueno.resumen).toBe(400);
    expect(sinTiendaDueno.texto).not.toMatch(/987654/);
  });

  // ── Caja blanca ──────────────────────────────────────────────────────

  it('ADV-15 ·nadie se suspende ni se elimina a sí mismo escribiendo su id en mayúsculas → 403', async () => {
    await sembrarSegundoAdministrador();
    const dante = await api.ingresarYObtenerToken(DANTE);
    for (const accion of ['suspender', 'eliminar']) {
      const r = await api.accionSobre(dante, DANTE.id.toUpperCase(), accion);
      expect(r.status, `${accion}: ${r.resumen}`).toBe(403);
    }
    expect(await estadoDe(DANTE.id)).toBe('activo');
  });

  it('ADV-16 ·un ingreso con la contraseña vieja que corre junto a `restablecer` o `cambiarContrasena` no deja una sesión viva', async () => {
    const sobrevivientes: string[] = [];
    for (let intento = 0; intento < 16; intento++) {
      await sembrarAcceso();
      const viaCambio = intento % 2 === 1;
      const desfaseMs = Math.floor(intento / 2) * 8;
      let cambiar: () => Promise<Respuesta>;
      if (viaCambio) {
        const otra = await api.ingresarYObtenerToken(BETO);
        cambiar = () => api.post('/contrasena', { token: otra, cuerpo: { actual: CLAVE, nueva: CLAVE_NUEVA } });
      } else {
        const dante = await api.ingresarYObtenerToken(DANTE);
        const token = tokenDelEnlace((await api.accionSobre(dante, BETO.id, 'enlace')).json.enlace);
        cambiar = () => api.post('/restablecer', { cuerpo: { token, nueva: CLAVE_NUEVA } });
      }
      const pCambio = cambiar();
      await new Promise((r) => setTimeout(r, desfaseMs));
      const ingreso = await api.ingresar(celularEscrito(BETO), CLAVE);
      const cambio = await pCambio;
      expect(cambio.status, cambio.resumen).toBe(200);
      if (ingreso.status !== 200) continue;
      const vieja = tokenDeIngreso(ingreso);
      if ((await api.sesion(vieja)).status === 200) sobrevivientes.push(`${viaCambio ? 'cambiarContrasena' : 'restablecer'} +${desfaseMs} ms`);
    }
    expect(sobrevivientes).toEqual([]);
  });

  it('ADV-17 ·un nombre con el carácter NUL → 400 con nombre, no 500, y el log no lleva el celular ni el nombre', async () => {
    const dante = await api.ingresarYObtenerToken(DANTE);
    const desde = p.lineasDeLog.length;
    const r = await api.post('/usuarios', {
      token: dante,
      cuerpo: { nombre: 'Luz\u0000Inventada', celular: '987654391', rol: 'operador' },
    });
    const texto = p.lineasDeLog.slice(desde).join('\n');
    expect(texto, 'log').not.toMatch(/987654391|Luz|Inventada|INSERT INTO/);
    expect(r.status, `${r.resumen} · log: ${texto.slice(0, 400)}`).toBe(400);
  });

  it('ADV-14 ·por HTTP, ningún log de ingreso, fallo, bloqueo, alta o restablecimiento lleva datos personales o secretos', async () => {
    const desde = p.lineasDeLog.length;
    const secretos: string[] = [];
    await api.ingresar('51 987-654-321', 'errada-INVENTADA-1');
    await api.ingresar(CELULAR_INEXISTENTE, 'errada-INVENTADA-1');
    const ana = await api.ingresar('+51 987 654 321', CLAVE);
    secretos.push(tokenDeIngreso(ana));
    for (let i = 0; i < 6; i++) await api.ingresar(celularEscrito(CARLA), 'errada-INVENTADA-2');
    const dante = await api.ingresarYObtenerToken(DANTE);
    secretos.push(dante);
    const alta = await api.post('/usuarios', {
      token: dante,
      cuerpo: { nombre: 'Kira Inventada', celular: '987 654 390', rol: 'repartidor' },
    });
    expect(alta.status, alta.resumen).toBe(200);
    const tokenEnlace = tokenDelEnlace(alta.json.enlace);
    secretos.push(tokenEnlace, sha256(tokenEnlace).toString('hex'));
    const rest = await api.post('/restablecer', { cuerpo: { token: tokenEnlace, nueva: CLAVE_NUEVA } });
    expect(rest.status, rest.resumen).toBe(200);
    p.reloj.avanzar(16 * MINUTO);
    const texto = p.lineasDeLog.slice(desde).join('\n');
    expect(texto.length).toBeGreaterThan(0);
    const prohibidos = [
      /987\D{0,3}654\D{0,3}3\d\d/,
      /Inventad/,
      /clave-INVENTADA|otra-CLAVE|errada-INVENTADA/,
      /127\.0\.0\.1/,
      /\$argon2/,
      /restablecer#/,
      ...secretos.map((s) => new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))),
    ];
    for (const patron of prohibidos) expect(texto, String(patron)).not.toMatch(patron);
  });
});

function tokenDeIngreso(r: Respuesta): string {
  const linea = r.cookies.find((c) => c.startsWith(`${NOMBRE_COOKIE}=`));
  if (linea === undefined) throw new Error(`sin cookie: ${r.resumen}`);
  return linea.slice(NOMBRE_COOKIE.length + 1).split(';')[0] ?? '';
}
