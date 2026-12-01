// EO-5 · Tokens y enlaces: forjados, truncados, el hash usado como token, reusados, vencidos y simultáneos
// (spec 005, riesgo 2 y 4). Ver EO-5-tokens-y-enlaces.md.
import { describe, expect, it } from 'vitest';
import {
  ANA,
  BETO,
  CARLA,
  CLAVE,
  COOKIE,
  DANTE,
  MS,
  NUEVA,
  PANEL,
  ATAQUE,
  aleatorio,
  codigoDe,
  enlaceAToken,
  esNoAutenticado,
  sha256,
  tokenDe,
  usarMundo,
  type Respuesta,
} from './comun.js';

const m = usarMundo();

/** Tercera contraseña inventada (tras `NUEVA`), para probar que un enlace usado no vuelve a servir. */
const TERCERA = 'tercera-CLAVE-789';

const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

async function restablecer(token: string, nueva = NUEVA, o: { origin?: string | null } = {}): Promise<Respuesta> {
  return m.pedir('POST', '/api/acceso/restablecer', { cuerpo: { token, nueva }, ...(o.origin !== undefined ? { origin: o.origin } : {}) });
}

async function enlaceDe(p: { id: string }, quien = 'dante'): Promise<string> {
  const token = quien === 'dante' ? await m.sesion(DANTE) : await m.sesion(ANA);
  const r = await m.post(`/api/acceso/usuarios/${p.id}/enlace`, undefined, token);
  expect(r.status, r.texto).toBe(200);
  const enlace = r.json?.enlace as string;
  expect(enlace.startsWith(`${PANEL}/restablecer#`), enlace).toBe(true);
  return enlaceAToken(enlace);
}

async function puedeIngresar(celular: string, clave: string): Promise<boolean> {
  await m.limpiarIntentos();
  return (await m.ingresarSinLimpiar(celular, clave)).status === 200;
}

describe('EO-5 · tokens de sesión forjados', () => {
  it('un token cambiado, truncado, ampliado, con otro formato o el hash del guardado no sirve; ni siquiera con el último carácter equivalente', async () => {
    const real = await m.sesion(ANA);
    expect(real).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const [fila] = await m.sql<{ hex: string; b64: string; b64url: string }>(
      "SELECT encode(token_hash, 'hex') AS hex, encode(token_hash, 'base64') AS b64, translate(rtrim(encode(token_hash, 'base64'), '='), '+/', '-_') AS b64url FROM public.sesiones WHERE usuario_id = $1",
      [ANA.id],
    );
    expect(fila).toBeDefined();
    const ultimo = real.at(-1)!;
    // Los 63 reemplazos del último carácter: en base64url de 32 bytes llevan 2 bits sobrantes, y los que solo
    // difieren en ellos decodificarían a los mismos 32 bytes si el guard decodificara en vez de comparar el texto.
    const ultimos = [...ALFABETO].filter((c) => c !== ultimo).map((c) => real.slice(0, 42) + c);
    const primero = [...ALFABETO].filter((c) => c !== real[0]).slice(0, 5).map((c) => c + real.slice(1));
    const candidatos: [string, string][] = [
      ['truncado en 1', real.slice(0, -1)],
      ['truncado a la mitad', real.slice(0, 21)],
      ['con un carácter de más', `${real}A`],
      ['sin el primer carácter', real.slice(1)],
      ['con relleno =', `${real}=`],
      ['con relleno %3D', `${real}%3D`],
      ['en mayúsculas', real.toUpperCase()],
      ['en minúsculas', real.toLowerCase()],
      ['con una coma', `${real},x`],
      ['vacío', ''],
      ['solo ceros', 'A'.repeat(43)],
      ['hash en hex', fila!.hex],
      ['hash en base64', fila!.b64],
      ['hash en base64url', fila!.b64url],
      ['SHA-256 del token en hex', sha256(real).toString('hex')],
      ['SHA-256 del token en base64url', sha256(real).toString('base64url')],
      ['aleatorio de 43 caracteres', aleatorio()],
      ['de 5 000 caracteres', 'A'.repeat(5_000)],
      ...ultimos.map((t, i) => [`último carácter distinto #${i}`, t] as [string, string]),
      ...primero.map((t, i) => [`primer carácter distinto #${i}`, t] as [string, string]),
    ];
    const sesionesAntes = await m.sql('SELECT count(*)::int AS n FROM public.sesiones');
    for (const [nombre, token] of candidatos) {
      const r = await m.get('/api/acceso/sesion', undefined, { cookie: `${COOKIE}=${token}` });
      esNoAutenticado(r, nombre);
      expect(r.texto, `${nombre}: el cuerpo no debe nombrar la sesión real`).not.toContain(ANA.nombre);
    }
    expect(await m.sql('SELECT count(*)::int AS n FROM public.sesiones'), 'ningún intento creó sesiones').toEqual(sesionesAntes);
    // La real sigue sirviendo.
    expect((await m.get('/api/acceso/sesion', real)).status).toBe(200);
  });

  it('el token solo vale en la cookie __Host-sesion: ni con otro nombre, ni en cabeceras, ni en la consulta, ni repetido', async () => {
    const real = await m.sesion(ANA);
    const intentos: [string, { cabeceras?: Record<string, string>; cookie?: string }, string?][] = [
      ['nombre sin prefijo', { cookie: `sesion=${real}` }],
      ['nombre en minúsculas', { cookie: `__host-sesion=${real}` }],
      ['__Secure-', { cookie: `__Secure-sesion=${real}` }],
      ['Authorization Bearer', { cabeceras: { authorization: `Bearer ${real}` } }],
      ['Authorization sin esquema', { cabeceras: { authorization: real } }],
      ['cabecera propia', { cabeceras: { 'x-sesion': real, 'x-token': real } }],
      ['consulta', { cabeceras: {} }, `?sesion=${real}&token=${real}&__Host-sesion=${real}`],
      ['dos cookies: basura y luego la real', { cookie: `${COOKIE}=${aleatorio()}; ${COOKIE}=${real}` }],
      ['dos cookies: la real y luego basura', { cookie: `${COOKIE}=${real}; ${COOKIE}=${aleatorio()}` }],
      ['dos cookies idénticas', { cookie: `${COOKIE}=${real}; ${COOKIE}=${real}` }],
      ['dos cabeceras Cookie', { cookie: `${COOKIE}=${real}, ${COOKIE}=${real}` }],
    ];
    for (const [nombre, o, consulta] of intentos) {
      const r = await m.get(`/api/acceso/sesion${consulta ?? ''}`, undefined, o);
      esNoAutenticado(r, nombre);
    }
    // Y la forma correcta, entre otras cookies, sí sirve (el 401 de arriba no es un fallo general).
    const ok = await m.get('/api/acceso/sesion', undefined, { cookie: `otra=1; ${COOKIE}=${real}; mas=2` });
    expect(ok.status, ok.texto).toBe(200);
  });

  it('50 ingresos dan 50 tokens distintos de 43 caracteres y todos sirven a la vez', async () => {
    const tokens = new Set<string>();
    for (let i = 0; i < 50; i++) {
      await m.limpiarIntentos();
      const r = await m.ingresarSinLimpiar(i % 2 ? ANA.celular : DANTE.celular, CLAVE);
      expect(r.status).toBe(200);
      const t = tokenDe(r)!;
      expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
      tokens.add(t);
    }
    expect(tokens.size).toBe(50);
    for (const t of [...tokens].slice(0, 5)) expect((await m.get('/api/acceso/sesion', t)).status).toBe(200);
    // Ninguna columna de ninguna tabla del acceso guarda un token en claro.
    const todo = await m.sql<{ t: string }>(
      `SELECT to_jsonb(s)::text AS t FROM public.sesiones s UNION ALL SELECT to_jsonb(u)::text FROM public.usuarios u
       UNION ALL SELECT to_jsonb(i)::text FROM public.intentos_ingreso i UNION ALL SELECT to_jsonb(e)::text FROM public.enlaces_acceso e`,
    );
    const volcado = todo.map((f) => f.t).join('\n');
    for (const t of tokens) expect(volcado.includes(t), 'un token apareció en claro en la base').toBe(false);
  });
});

describe('EO-5 · enlaces de activación y restablecimiento', () => {
  it('un enlace es de 256 bits, solo su hash está en la base, vence a las 24 h y lleva el token solo en el fragmento', async () => {
    const dante = await m.sesion(DANTE);
    const r = await m.post('/api/acceso/usuarios', { nombre: 'Gael Inventado', celular: '987654377', rol: 'vendedor', tiendaId: CARLA.tiendaId }, dante);
    expect(r.status, r.texto).toBe(200);
    const enlace = r.json?.enlace as string;
    const token = enlaceAToken(enlace);
    expect(enlace).toBe(`${PANEL}/restablecer#${token}`);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const filas = await m.sql<{ t: string; coincide: boolean; vence: Date; creado: Date }>(
      "SELECT to_jsonb(e)::text AS t, token_hash = $1 AS coincide, vence_en AS vence, creado_en AS creado FROM public.enlaces_acceso e",
      [sha256(token)],
    );
    expect(filas).toHaveLength(1);
    expect(filas[0]!.coincide, 'la fila guarda el SHA-256 del token').toBe(true);
    expect(filas[0]!.t.includes(token), 'el token no aparece en claro').toBe(false);
    expect(filas[0]!.vence.getTime() - filas[0]!.creado.getTime()).toBe(24 * MS.hora);
    expect(r.cabeceras.get('location')).toBeNull();
    expect(JSON.stringify([...r.cabeceras.entries()]).includes(token), 'ninguna cabecera lleva el token').toBe(false);
    // Hasta usarlo, el usuario nuevo no entra con ninguna contraseña.
    const nuevo = (r.json?.usuario as { id: string }).id;
    expect(nuevo).toBeDefined();
    expect(await puedeIngresar('987654377', CLAVE)).toBe(false);
    expect(await puedeIngresar('987654377', '')).toBe(false);
  });

  it('enlaces forjados, truncados, con el hash o con un token de sesión: todos ENLACE_INVALIDO idénticos, y el verdadero sigue sirviendo', async () => {
    const token = await enlaceDe(BETO);
    const sesionAna = await m.sesion(ANA);
    const [fila] = await m.sql<{ hex: string; b64: string; b64url: string }>(
      "SELECT encode(token_hash, 'hex') AS hex, encode(token_hash, 'base64') AS b64, translate(rtrim(encode(token_hash, 'base64'), '='), '+/', '-_') AS b64url FROM public.enlaces_acceso",
    );
    const ultimo = token.at(-1)!;
    const candidatos: [string, string][] = [
      ['aleatorio', aleatorio()],
      ['vacío', ''],
      ['truncado', token.slice(0, 42)],
      ['ampliado', `${token}A`],
      ['en mayúsculas', token.toUpperCase()],
      ['con relleno', `${token}=`],
      ['con espacios', ` ${token} `],
      ['hash en hex', fila!.hex],
      ['hash en base64', fila!.b64],
      ['hash en base64url', fila!.b64url],
      ['token de sesión de Ana', sesionAna],
      ['enlace completo', `${PANEL}/restablecer#${token}`],
      ...[...ALFABETO].filter((c) => c !== ultimo).map((c) => [`último carácter ${c}`, token.slice(0, 42) + c] as [string, string]),
    ];
    const antes = await m.instantanea();
    let patron: string | undefined;
    for (const [nombre, t] of candidatos) {
      const r = await restablecer(t);
      expect(r.status, `${nombre}: ${r.texto}`).toBe(400);
      expect(codigoDe(r), nombre).toBe('ENLACE_INVALIDO');
      patron ??= r.texto;
      expect(r.texto, `${nombre}: el cuerpo debe ser el mismo de cualquier enlace inválido`).toBe(patron);
    }
    // Más de 256 caracteres: 400 de validación, sin repetir lo enviado.
    const largo = 'T'.repeat(300);
    const demasiado = await restablecer(largo);
    expect(demasiado.status).toBe(400);
    expect(demasiado.texto).not.toContain(largo.slice(0, 30));
    expect(await m.instantanea(), 'ninguna contraseña cambió').toBe(antes);
    expect((await m.get('/api/acceso/sesion', sesionAna)).status, 'ninguna sesión cayó').toBe(200);
    // El token verdadero, intacto, todavía funciona una vez.
    expect((await restablecer(token)).status).toBe(200);
  });

  it('un enlace sirve una sola vez: el segundo uso con otra contraseña no cambia nada, y al usarlo caen todas las sesiones', async () => {
    const token = await enlaceDe(BETO);
    const beto1 = await m.sesion(BETO);
    const beto2 = await m.sesion(BETO);
    const ana = await m.sesion(ANA);
    const primero = await restablecer(token, NUEVA);
    expect(primero.status, primero.texto).toBe(200);
    for (const t of [beto1, beto2]) esNoAutenticado(await m.get('/api/acceso/sesion', t), 'sesión de Beto tras restablecer');
    expect((await m.get('/api/acceso/sesion', ana)).status, 'las de otros no se tocan').toBe(200);
    expect(await m.sesionesDe(BETO.id)).toBe(0);
    const segundo = await restablecer(token, TERCERA);
    expect(segundo.status).toBe(400);
    expect(codigoDe(segundo)).toBe('ENLACE_INVALIDO');
    expect(await puedeIngresar(BETO.celular, NUEVA), 'la contraseña es la del primer uso').toBe(true);
    expect(await puedeIngresar(BETO.celular, TERCERA)).toBe(false);
    expect(await puedeIngresar(BETO.celular, CLAVE), 'la anterior ya no entra').toBe(false);
    expect(await m.sql('SELECT count(*)::int AS n FROM public.enlaces_acceso')).toEqual([{ n: 0 }]);
  });

  it('vence por vigencia [creado, +24 h): a 24 h - 1 s sirve y a 24 h exactas ya no', async () => {
    const sirve = await enlaceDe(BETO);
    m.reloj.avanzar(24 * MS.hora - MS.segundo);
    expect((await restablecer(sirve)).status, 'a 24 h - 1 s').toBe(200);

    const vence = await enlaceDe(ANA, 'dante');
    m.reloj.avanzar(24 * MS.hora);
    const r = await restablecer(vence);
    expect(r.status, 'a 24 h exactas').toBe(400);
    expect(codigoDe(r)).toBe('ENLACE_INVALIDO');
    m.reloj.avanzar(MS.segundo);
    expect(codigoDe(await restablecer(vence)), 'a 24 h + 1 s').toBe('ENLACE_INVALIDO');
    expect(await puedeIngresar(ANA.celular, CLAVE), 'la clave de Ana no cambió').toBe(true);
  });

  it('un enlace nuevo invalida el anterior, venga de crear, del administrador o del dueño', async () => {
    const dante = await m.sesion(DANTE);
    const ana = await m.sesion(ANA);
    const primero = enlaceAToken((await m.post(`/api/acceso/usuarios/${BETO.id}/enlace`, undefined, dante)).json?.enlace as string);
    const segundo = enlaceAToken((await m.post(`/api/acceso/usuarios/${BETO.id}/enlace`, undefined, ana)).json?.enlace as string);
    expect(segundo).not.toBe(primero);
    expect(codigoDe(await restablecer(primero)), 'el del administrador quedó invalidado por el del dueño').toBe('ENLACE_INVALIDO');
    const tercero = enlaceAToken((await m.post(`/api/acceso/usuarios/${BETO.id}/enlace`, undefined, dante)).json?.enlace as string);
    expect(codigoDe(await restablecer(segundo)), 'el del dueño quedó invalidado por el tercero').toBe('ENLACE_INVALIDO');
    expect((await restablecer(tercero)).status).toBe(200);
    expect(await m.sql('SELECT count(*)::int AS n FROM public.enlaces_acceso')).toEqual([{ n: 0 }]);
  });

  it('un eliminado pierde sus enlaces y un enlace nunca cambia la contraseña de otra persona aunque el cuerpo diga otra cosa', async () => {
    const paraBeto = await enlaceDe(BETO);
    const paraAna = await enlaceDe(ANA);
    // Con el enlace de Beto y el celular o el id de Ana en el cuerpo.
    const r = await m.pedir('POST', '/api/acceso/restablecer', {
      cuerpo: { token: paraBeto, nueva: NUEVA, celular: ANA.celular, id: ANA.id, usuarioId: ANA.id },
    });
    expect([200, 400], r.texto).toContain(r.status);
    expect(await puedeIngresar(ANA.celular, CLAVE), 'Ana sigue con su contraseña').toBe(true);
    // Dante elimina a Ana: su enlace deja de servir.
    const dante = await m.sesion(DANTE);
    expect((await m.post(`/api/acceso/usuarios/${ANA.id}/eliminar`, undefined, dante)).status).toBe(200);
    expect(codigoDe(await restablecer(paraAna)), 'enlace de una cuenta eliminada').toBe('ENLACE_INVALIDO');
    expect(await puedeIngresar(ANA.celular, NUEVA)).toBe(false);
    expect(await puedeIngresar(ANA.celular, CLAVE)).toBe(false);
  });

  it('restablecer exige el Origin del panel y una contraseña que cumpla; un enlace no reactiva a un suspendido', async () => {
    const token = await enlaceDe(BETO);
    const sin = await restablecer(token, NUEVA, { origin: null });
    expect(sin.status).toBe(403);
    expect(codigoDe(sin)).toBe('PROHIBIDO');
    const ajeno = await restablecer(token, NUEVA, { origin: ATAQUE });
    expect(ajeno.status).toBe(403);
    expect(await puedeIngresar(BETO.celular, NUEVA)).toBe(false);
    // El mensaje fijo lleva la palabra «contraseña»: que no se repite la enviada se prueba con el cuerpo idéntico para
    // las cuatro débiles (un eco lo cambiaría), no con `not.toContain`.
    let cuerpoDebil: string | undefined;
    for (const debil of ['1234567', '12345678', 'contraseña', 'a'.repeat(7)]) {
      const r = await restablecer(token, debil);
      expect(r.status, `${debil}: ${r.texto}`).toBe(400);
      expect(codigoDe(r)).toBe('CONTRASENA_DEBIL');
      cuerpoDebil ??= r.texto;
      expect(r.texto, `${debil}: el cuerpo no depende de la contraseña enviada`).toBe(cuerpoDebil);
    }
    expect(await puedeIngresar(BETO.celular, CLAVE), 'ninguna contraseña débil se guardó').toBe(true);
    // Un suspendido que usa un enlace sigue suspendido.
    const dante = await m.sesion(DANTE);
    expect((await m.post(`/api/acceso/usuarios/${BETO.id}/suspender`, undefined, dante)).status).toBe(200);
    const nuevo = enlaceAToken((await m.post(`/api/acceso/usuarios/${BETO.id}/enlace`, undefined, dante)).json?.enlace as string);
    const uso = await restablecer(nuevo);
    expect([200, 400]).toContain(uso.status);
    await m.limpiarIntentos();
    const ingreso = await m.ingresarSinLimpiar(BETO.celular, NUEVA);
    expect([401, 403], ingreso.texto).toContain(ingreso.status);
    expect(tokenDe(ingreso)).toBeNull();
    const estado = await m.sql<{ estado: string }>('SELECT estado FROM public.usuarios WHERE id = $1', [BETO.id]);
    expect(estado[0]?.estado).toBe('suspendido');
  });

  it('ocho usos simultáneos del mismo enlace con ocho contraseñas distintas: exactamente uno funciona y esa es la única clave válida', async () => {
    const token = await enlaceDe(BETO);
    const claves = Array.from({ length: 8 }, (_, i) => `clave-simultanea-${i}-XYZ`);
    const rs = await Promise.all(claves.map((c) => restablecer(token, c)));
    const ok = rs.map((r, i) => [r, i] as const).filter(([r]) => r.status === 200);
    expect(ok, rs.map((r) => r.status).join(',')).toHaveLength(1);
    for (const r of rs.filter((r) => r.status !== 200)) {
      expect(r.status, r.texto).toBe(400);
      expect(codigoDe(r)).toBe('ENLACE_INVALIDO');
    }
    const ganadora = claves[ok[0]![1]]!;
    let entran = 0;
    for (const c of claves) if (await puedeIngresar(BETO.celular, c)) entran += 1;
    expect(entran, 'una sola de las ocho contraseñas sirve').toBe(1);
    expect(await puedeIngresar(BETO.celular, ganadora)).toBe(true);
    expect(await m.sql('SELECT count(*)::int AS n FROM public.enlaces_acceso')).toEqual([{ n: 0 }]);
  });

  it('un uso y la generación de un enlace nuevo a la vez no dejan dos enlaces vivos ni una contraseña a medias', async () => {
    const dante = await m.sesion(DANTE);
    const token = await enlaceDe(BETO);
    const [uso, nuevo] = await Promise.all([restablecer(token, NUEVA), m.post(`/api/acceso/usuarios/${BETO.id}/enlace`, undefined, dante)]);
    expect([200, 400]).toContain(uso.status);
    expect(nuevo.status, nuevo.texto).toBe(200);
    const vivos = await m.sql<{ n: number }>('SELECT count(*)::int AS n FROM public.enlaces_acceso');
    expect(vivos[0]!.n, 'a lo sumo el enlace nuevo').toBeLessThanOrEqual(1);
    const t2 = enlaceAToken(nuevo.json?.enlace as string);
    if (vivos[0]!.n === 1) expect((await restablecer(t2, 'ultima-CLAVE-000')).status).toBe(200);
  });
});
