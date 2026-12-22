// Spec 005 · T17 · Ronda adversarial 2 (la última): las correcciones de T16 (revalidación `FOR SHARE` del hash en
// `ingresar`, ids normalizados con `Uuid`, `textoLibre`) y sus alrededores: carreras con otras vías que cambian la
// cuenta, bloqueos entre transacciones, normalización de texto e ids, datos ya guardados, IPv6 detrás del proxy,
// tamaño del cuerpo, ráfagas con `ULTIMO_ADMINISTRADOR` y bordes de la expiración. Las que pasan quedan como regresión.
// Datos inventados (Ley 29733): ningún celular, nombre ni clave es real.
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ANA,
  BETO,
  CARLA,
  CLAVE,
  CLAVE_NUEVA,
  Cliente,
  DANTE,
  DIA,
  ELSA,
  FITO,
  HASH_DE_CLAVE,
  HORA,
  INEXISTENTE,
  INICIO,
  MINUTO,
  PANEL_URL,
  T1,
  celularEscrito,
  codigoDe,
  consultar,
  contarSesiones,
  estadoDe,
  hayBase,
  esperarPeticionesEnVuelo,
  limpiarAcceso,
  montarApp,
  pedir,
  prepararBase,
  sembrarAcceso,
  tokenDe,
  type AppDePrueba,
  type Respuesta,
} from './apoyo.js';

const conBase = await hayBase();

const tokenDelEnlace = (enlace: string): string => enlace.split('#')[1] ?? '';
const esperar = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

const D2 = { id: '0192f0a0-0000-7000-8000-000000000107', celular: '+51987654327', nombre: 'Delia Inventada' } as const;
const D3 = { id: '0192f0a0-0000-7000-8000-000000000108', celular: '+51987654328', nombre: 'Doris Inventada' } as const;

async function sembrarAdministrador(a: { id: string; celular: string; nombre: string }): Promise<void> {
  await consultar(
    `INSERT INTO public.usuarios (id, tienda_id, rol, nombre, celular, hash_contrasena, estado, creado_en, actualizado_en)
     VALUES ($1, NULL, 'administrador', $2, $3, $4, 'activo', $5, $5)`,
    [a.id, a.nombre, a.celular, HASH_DE_CLAVE, INICIO],
  );
}

async function administradoresActivos(): Promise<number> {
  const f = await consultar<{ n: string }>(
    "SELECT count(*) AS n FROM public.usuarios WHERE rol = 'administrador' AND estado = 'activo'",
  );
  return Number(f[0]?.n);
}

// H-62: varias pruebas hacen rondas con argon2 (ADV2-11: 8 rondas con 3 ingresos y 6 acciones; 2 s medidos sin carga).
// El tiempo por defecto de 5 s no alcanza bajo cobertura en un runner lento: 60 s es ≥ 30 veces lo medido.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

describe.skipIf(!conBase)('005 · ronda adversarial 2', () => {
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

  // ── La revalidación de T16b y las otras vías que cambian la cuenta ───

  // Suspender: regresión normal (corregido en T18a: el ingreso revalida `estado = 'activo'`).
  // cerrarSesiones: caracterización del riesgo aceptado en spec.md, «Riesgos conocidos» (ADV2-1, H-45): un ingreso que
  // ya pasó la revalidación puede dejar viva su sesión nueva, pero es una sesión normal (vigencias de PA-2) y el
  // siguiente cierre la mata. Si alguna de esas dos cosas deja de cumplirse, el riesgo ya no es el documentado.
  it('ADV2-1 · ingreso en curso: suspender no deja sesión viva; con cerrarSesiones la que sobrevive es normal y el siguiente cierre la mata', async ({ annotate }) => {
    const sobrevivientesSuspender: string[] = [];
    const fueraDeLoDocumentado: string[] = [];
    let sobrevivientesCierre = 0;
    for (let intento = 0; intento < 16; intento++) {
      await sembrarAcceso();
      const viaSuspender = intento % 2 === 0;
      const desfaseMs = Math.floor(intento / 2) * 8;
      const gestor = await api.ingresarYObtenerToken(viaSuspender ? ANA : DANTE);
      const pIngreso = api.ingresar(celularEscrito(BETO), CLAVE);
      await esperar(desfaseMs);
      const accion = await api.accionSobre(gestor, BETO.id, viaSuspender ? 'suspender' : 'cerrar-sesiones');
      const ingreso = await pIngreso;
      expect(accion.status, accion.resumen).toBe(200);
      if (ingreso.status !== 200) continue;
      const token = tokenDe(ingreso);
      if (viaSuspender) {
        // Sus filas de sesiones se borran con la suspensión (CA-6 a); al reactivarlo, ninguna sesión anterior revive.
        const filas = await contarSesiones(BETO.id);
        expect((await api.accionSobre(gestor, BETO.id, 'reactivar')).status).toBe(200);
        if (filas > 0 || (await api.sesion(token)).status === 200) sobrevivientesSuspender.push(`suspender +${desfaseMs} ms (${filas} fila)`);
        continue;
      }
      if ((await api.sesion(token)).status !== 200) continue;
      sobrevivientesCierre++;
      // Riesgo aceptado: la sobreviviente es la única del vendedor y lleva las vigencias de PA-2 (30 días sin uso, 90 desde el ingreso).
      const vigencias = await consultar<{ filas: string; inactividad_ok: boolean; tope_ok: boolean }>(
        `SELECT count(*) AS filas,
                bool_and(vence_inactividad_en - ultimo_uso_en = interval '30 days') AS inactividad_ok,
                bool_and(vence_en - creada_en = interval '90 days') AS tope_ok
           FROM public.sesiones WHERE usuario_id = $1`,
        [BETO.id],
      );
      const v = vigencias[0];
      if (Number(v?.filas) !== 1 || v?.inactividad_ok !== true || v.tope_ok !== true) {
        fueraDeLoDocumentado.push(`+${desfaseMs} ms: vigencias ${JSON.stringify(v)}`);
      }
      // Riesgo aceptado: el siguiente «cerrar las sesiones de este usuario» la cierra de inmediato.
      expect((await api.accionSobre(gestor, BETO.id, 'cerrar-sesiones')).status).toBe(200);
      const despues = await api.sesion(token);
      const filas = await contarSesiones(BETO.id);
      if (despues.status !== 401 || filas !== 0) {
        fueraDeLoDocumentado.push(`+${desfaseMs} ms: tras el segundo cierre → ${despues.status} con ${filas} fila`);
      }
    }
    await annotate(`cerrarSesiones dejó ${sobrevivientesCierre} de 8 sesiones vivas hasta el siguiente cierre (riesgo aceptado, H-45)`);
    expect(sobrevivientesSuspender).toEqual([]);
    expect(fueraDeLoDocumentado).toEqual([]);
  });

  it('ADV2-2 · un `cambiarContrasena` en curso no pisa la contraseña que fijó un `restablecer` que terminó antes', async () => {
    const pisadas: string[] = [];
    for (let intento = 0; intento < 10; intento++) {
      await sembrarAcceso();
      const desfaseMs = intento * 6;
      // Beto (o quien tiene su sesión vieja) cambia la contraseña; a la vez, Beto restablece con el enlace de Dante.
      const vieja = await api.ingresarYObtenerToken(BETO);
      const dante = await api.ingresarYObtenerToken(DANTE);
      const token = tokenDelEnlace((await api.accionSobre(dante, BETO.id, 'enlace')).json.enlace);
      const pCambio = api.post('/contrasena', { token: vieja, cuerpo: { actual: CLAVE, nueva: 'clave-del-INTRUSO-789' } });
      await esperar(desfaseMs);
      const rest = await api.post('/restablecer', { cuerpo: { token, nueva: CLAVE_NUEVA } });
      const cambio = await pCambio;
      expect(rest.status, rest.resumen).toBe(200);
      if (cambio.status !== 200) continue;
      // Si el cambio terminó después del restablecimiento, ganó la clave del intruso y la nueva de Beto no sirve.
      const conNueva = await api.ingresar(celularEscrito(BETO), CLAVE_NUEVA);
      if (conNueva.status !== 200) pisadas.push(`+${desfaseMs} ms: la clave restablecida → ${conNueva.status}`);
    }
    expect(pisadas).toEqual([]);
  });

  it('ADV2-3 · ingresos correctos repetidos del mismo usuario y la misma IP no se bloquean entre sí (nunca 500)', async () => {
    const malos: string[] = [];
    for (let ronda = 0; ronda < 30; ronda++) {
      await sembrarAcceso();
      const a = api.ingresar(celularEscrito(ANA), CLAVE);
      await esperar(20 + ronda * 3);
      const b = api.ingresar(celularEscrito(ANA), CLAVE);
      for (const r of await Promise.all([a, b])) if (r.status !== 200) malos.push(`ronda ${ronda}: ${r.resumen}`);
    }
    expect(malos).toEqual([]);
    expect(p.lineasDeLog.join('\n')).not.toMatch(/deadlock|40P01/);
  });

  it('ADV2-4 · 18 ingresos simultáneos de seis usuarios desde una IP: todos 200, sin 500 y en poco tiempo', async () => {
    const usuarios = [ANA, BETO, CARLA, DANTE, ELSA, FITO];
    const inicio = performance.now();
    const respuestas = await Promise.all(
      [0, 1, 2].flatMap(() => usuarios.map((u) => api.ingresar(celularEscrito(u), CLAVE))),
    );
    const ms = performance.now() - inicio;
    expect(respuestas.map((r) => r.status)).toEqual(Array.from({ length: 18 }, () => 200));
    expect(ms).toBeLessThan(10_000);
  });

  // ── Normalización de texto (contraseña NFC/NFD, sustitutos sueltos) ──

  it('ADV2-5 · la contraseña vale igual en NFC y en NFD, la fije `restablecer` o `cambiarContrasena`', async () => {
    const nfc = 'añoñerÍa-INVENTADA'.normalize('NFC');
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc);
    const dante = await api.ingresarYObtenerToken(DANTE);
    const token = tokenDelEnlace((await api.accionSobre(dante, BETO.id, 'enlace')).json.enlace);
    expect((await api.post('/restablecer', { cuerpo: { token, nueva: nfd } })).status).toBe(200);
    const conNfc = await api.ingresar(celularEscrito(BETO), nfc);
    expect(conNfc.status, conNfc.resumen).toBe(200);
    const cambio = await api.post('/contrasena', { token: tokenDe(conNfc), cuerpo: { actual: nfd, nueva: CLAVE_NUEVA.normalize('NFD') } });
    expect(cambio.status, cambio.resumen).toBe(200);
    expect((await api.ingresar(celularEscrito(BETO), CLAVE_NUEVA)).status).toBe(200);
  });

  it('ADV2-6 · un sustituto UTF-16 suelto no se guarda alterado ni iguala dos contraseñas distintas', async () => {
    const dante = await api.ingresarYObtenerToken(DANTE);
    // Nombre: o se rechaza (400) o vuelve tal cual; nunca se guarda como U+FFFD en silencio.
    const nombre = 'Lia \uD800 Inventada';
    const alta = await api.post('/usuarios', { token: dante, cuerpo: { nombre, celular: '987654381', rol: 'operador' } });
    expect(alta.status, alta.resumen).not.toBe(500);
    if (alta.status === 200) expect.soft(alta.json.usuario.nombre, 'nombre guardado').toBe(nombre);
    // Contraseña: fijada con U+D800, otra con U+DBFF en el mismo lugar no debe entrar.
    const token = tokenDelEnlace((await api.accionSobre(dante, BETO.id, 'enlace')).json.enlace);
    const rest = await api.post('/restablecer', { cuerpo: { token, nueva: 'clave-\uD800-INVENTADA' } });
    expect(rest.status, rest.resumen).not.toBe(500);
    if (rest.status === 200) {
      const otra = await api.ingresar(celularEscrito(BETO), 'clave-\uDBFF-INVENTADA');
      expect(otra.status, `otra contraseña con otro sustituto: ${otra.resumen}`).toBe(401);
    }
  });

  // ── Identificadores en ruta y consulta (ADR 0021) ───────────────────

  it('ADV2-7 · un id o `tiendaId` en mayúsculas sirve igual en cada ruta, y entre tiendas da el mismo 404 que uno inexistente', async () => {
    const dante = await api.ingresarYObtenerToken(DANTE);
    const ID = BETO.id.toUpperCase();
    const obtener = await api.get(`/usuarios/${ID}`, { token: dante });
    expect(obtener.status, obtener.resumen).toBe(200);
    expect(obtener.json.usuario.id).toBe(BETO.id);
    for (const accion of ['enlace', 'cerrar-sesiones', 'suspender', 'reactivar']) {
      const r = await api.accionSobre(dante, ID, accion);
      expect(r.status, `${accion}: ${r.resumen}`).toBe(200);
    }
    const minus = await api.get(`/usuarios?tiendaId=${T1.id}`, { token: dante });
    const mayus = await api.get(`/usuarios?tiendaId=${T1.id.toUpperCase()}`, { token: dante });
    expect(mayus.status, mayus.resumen).toBe(200);
    expect(mayus.json.usuarios.map((u) => u.id)).toEqual(minus.json.usuarios.map((u) => u.id));

    const carla = await api.ingresarYObtenerToken(CARLA);
    for (const accion of ['suspender', 'eliminar', 'enlace', 'cerrar-sesiones', 'reactivar']) {
      const ajeno = await api.accionSobre(carla, ID, accion);
      const nadie = await api.accionSobre(carla, INEXISTENTE.toUpperCase(), accion);
      expect([ajeno.status, ajeno.texto], accion).toEqual([nadie.status, nadie.texto]);
      expect(ajeno.status, ajeno.resumen).toBe(404);
    }
    expect(await estadoDe(BETO.id)).toBe('activo');
  });

  it('ADV2-8 · ids con otra forma en la ruta o la consulta → 400 o 404 con nombre, nunca 500', async () => {
    const dante = await api.ingresarYObtenerToken(DANTE);
    const sinGuiones = BETO.id.replaceAll('-', '');
    const variantes = [
      `%7B${BETO.id}%7D`,
      `urn:uuid:${BETO.id}`,
      sinGuiones,
      `${BETO.id}%00`,
      `${BETO.id}%20`,
      `%20${BETO.id}`,
      `${BETO.id.slice(0, -1)}%EF%BC%92`, // dígito de ancho completo
      `${BETO.id}%E2%80%8B`, // espacio de ancho cero
      '%C0%AE%C0%AE',
    ];
    for (const v of variantes) {
      const r = await api.get(`/usuarios/${v}`, { token: dante });
      expect([400, 404], `${v}: ${r.resumen}`).toContain(r.status);
      expect(codigoDe(r), r.resumen).toBeDefined();
      const q = await api.get(`/usuarios?tiendaId=${v}`, { token: dante });
      expect([400, 404], `?tiendaId=${v}: ${q.resumen}`).toContain(q.status);
    }
  });

  // ── Datos ya guardados ──────────────────────────────────────────────

  it('ADV2-9 · datos guardados antes de las reglas del contrato no tumban `listar`, `obtener` ni el ingreso', async () => {
    const GIL = '0192f0a0-0000-7000-8000-000000000109';
    // Vendedor de T2 sembrado por SQL con el nombre que hoy rechaza `textoLibre` (control y espacios al borde).
    await consultar(
      `INSERT INTO public.usuarios (id, tienda_id, rol, nombre, celular, hash_contrasena, estado, creado_en, actualizado_en)
       VALUES ($1, $2, 'vendedor', $3, $4, $5, 'activo', $6, $6)`,
      [GIL, CARLA.tiendaId, ' Gil\u0007\u0085Inventado ', '+51987654329', HASH_DE_CLAVE, INICIO],
    );
    const dante = await api.ingresarYObtenerToken(DANTE);
    const listar = await api.listar(dante);
    expect(listar.status, listar.resumen).toBe(200);
    expect((await api.get(`/usuarios/${GIL}`, { token: dante })).status).toBe(200);
    const gil = await api.ingresar('987654329', CLAVE);
    expect(gil.status, gil.resumen).toBe(200);
    expect((await api.sesion(tokenDe(gil))).status).toBe(200);
  });

  // Caracterización del riesgo aceptado en spec.md, «Riesgos conocidos» (ADV2-10, H-47): la base no exige la forma
  // `+519XXXXXXXX` y un celular guardado de otra forma (semilla, SQL a mano) hace que `listar` dé 500 a toda su tienda.
  // Si `listar` empieza a responder 200 aquí, el riesgo cambió: actualiza «Riesgos conocidos» y convierte esta prueba.
  it('ADV2-10 · un celular guardado sin normalizar: `listar` da 500 genérico solo a su tienda y vuelve al normalizarlo (riesgo aceptado)', async () => {
    const HUGO = '0192f0a0-0000-7000-8000-000000000110';
    await consultar(
      `INSERT INTO public.usuarios (id, tienda_id, rol, nombre, celular, hash_contrasena, estado, creado_en, actualizado_en)
       VALUES ($1, $2, 'vendedor', 'Hugo Inventado', '987 654 330', $3, 'activo', $4, $4)`,
      [HUGO, CARLA.tiendaId, HASH_DE_CLAVE, INICIO],
    );
    const carla = await api.ingresarYObtenerToken(CARLA);
    const r = await api.listar(carla);
    expect(r.status, `H-47 cambió: ${r.resumen}`).toBe(500);
    // El 500 es el genérico: no repite el dato guardado ni detalles internos.
    expect(r.texto).not.toMatch(/987 654 330|Hugo|celular|zod|stack/i);
    // Solo afecta a la tienda de ese usuario: la otra tienda lista con normalidad.
    const ana = await api.ingresarYObtenerToken(ANA);
    const otra = await api.listar(ana);
    expect(otra.status, otra.resumen).toBe(200);
    // La causa es el dato: normalizado, la tienda vuelve a listar y lo incluye.
    await consultar("UPDATE public.usuarios SET celular = '+51987654330' WHERE id = $1", [HUGO]);
    const normalizado = await api.listar(carla);
    expect(normalizado.status, normalizado.resumen).toBe(200);
    expect(normalizado.json.usuarios.map((u) => u.id)).toContain(HUGO);
  });

  // ── Ráfagas con ULTIMO_ADMINISTRADOR ─────────────────────────────────

  it('ADV2-11 · tres administradores que se dan de baja en ráfaga cruzada: siempre queda uno activo y nunca 500', async () => {
    const malos: string[] = [];
    for (let ronda = 0; ronda < 8; ronda++) {
      await sembrarAcceso();
      await sembrarAdministrador(D2);
      await sembrarAdministrador(D3);
      const tDante = await api.ingresarYObtenerToken(DANTE);
      const tD2 = await api.ingresar('987654327', CLAVE).then(tokenDe);
      const tD3 = await api.ingresar('987654328', CLAVE).then(tokenDe);
      const baja = ronda % 2 === 0 ? 'suspender' : 'eliminar';
      const respuestas = await Promise.all([
        api.accionSobre(tDante, D2.id, baja),
        api.accionSobre(tD2, D3.id.toUpperCase(), baja),
        api.accionSobre(tD3, DANTE.id, baja),
        api.accionSobre(tDante, D3.id, 'eliminar'),
        api.accionSobre(tD2, DANTE.id, 'suspender'),
        api.accionSobre(tD3, D2.id, 'eliminar'),
      ]);
      for (const r of respuestas) if (![200, 401, 404, 409].includes(r.status)) malos.push(`ronda ${ronda}: ${r.resumen}`);
      const activos = await administradoresActivos();
      if (activos < 1) malos.push(`ronda ${ronda}: ${activos} administradores activos`);
    }
    expect(malos).toEqual([]);
  });

  // ── Bordes de la expiración (vigencias `[inicio, fin)`) ──────────────

  it('ADV2-12 · sesión: 12 h y 30 días sin uso, y el tope de 90 días, vencen justo en el borde y no 1 ms antes', async () => {
    const dante = await api.ingresarYObtenerToken(DANTE);
    p.reloj.avanzar(12 * HORA - 1);
    expect((await api.sesion(dante)).status, 'admin a 12 h - 1 ms').toBe(200);
    p.reloj.avanzar(12 * HORA);
    expect((await api.sesion(dante)).status, 'admin a 12 h exactas desde el último uso').toBe(401);

    p.reloj.reiniciar();
    const ana = await api.ingresarYObtenerToken(ANA);
    const ana2 = await api.ingresarYObtenerToken(ANA);
    p.reloj.avanzar(30 * DIA - 1);
    expect((await api.sesion(ana)).status, 'dueño a 30 d - 1 ms').toBe(200);
    p.reloj.avanzar(1);
    expect((await api.sesion(ana2)).status, 'dueño a 30 d exactos').toBe(401);

    p.reloj.reiniciar();
    const elsa = await api.ingresarYObtenerToken(ELSA);
    let transcurrido = 0;
    while (transcurrido + 11 * HORA < 90 * DIA - 1) {
      p.reloj.avanzar(11 * HORA);
      transcurrido += 11 * HORA;
      expect((await api.sesion(elsa)).status, `operador a ${transcurrido / HORA} h`).toBe(200);
    }
    p.reloj.avanzar(90 * DIA - 1 - transcurrido);
    expect((await api.sesion(elsa)).status, 'operador a 90 d - 1 ms').toBe(200);
    p.reloj.avanzar(1);
    expect((await api.sesion(elsa)).status, 'operador a 90 d exactos').toBe(401);
  });

  it('ADV2-13 · enlace a 24 h exactas y bloqueo a 15 min exactos: borde `[inicio, fin)`', async () => {
    const dante = await api.ingresarYObtenerToken(DANTE);
    const t1 = tokenDelEnlace((await api.accionSobre(dante, BETO.id, 'enlace')).json.enlace);
    p.reloj.avanzar(24 * HORA);
    const vencido = await api.post('/restablecer', { cuerpo: { token: t1, nueva: CLAVE_NUEVA } });
    expect(codigoDe(vencido), vencido.resumen).toBe('ENLACE_INVALIDO');

    p.reloj.reiniciar();
    await sembrarAcceso();
    const dante2 = await api.ingresarYObtenerToken(DANTE);
    const t2 = tokenDelEnlace((await api.accionSobre(dante2, BETO.id, 'enlace')).json.enlace);
    p.reloj.avanzar(24 * HORA - 1);
    expect((await api.post('/restablecer', { cuerpo: { token: t2, nueva: CLAVE_NUEVA } })).status).toBe(200);

    p.reloj.reiniciar();
    await sembrarAcceso();
    for (let i = 0; i < 5; i++) expect((await api.ingresar(celularEscrito(ANA), `errada-INVENTADA-${i}`)).status).toBe(401);
    p.reloj.avanzar(15 * MINUTO - 1);
    expect(codigoDe(await api.ingresar(celularEscrito(ANA), CLAVE))).toBe('DEMASIADOS_INTENTOS');
    p.reloj.avanzar(1);
    const vuelve = await api.ingresar(celularEscrito(ANA), CLAVE);
    expect(vuelve.status, vuelve.resumen).toBe(200);
  });

  // ── Tamaño del cuerpo ────────────────────────────────────────────────

  it('ADV2-14 · cuerpos enormes (JSON, texto plano, gzip) → 4xx sin leerlos enteros, nunca 500 ni eco', async () => {
    const url = `${p.base}/api/acceso/ingresar`;
    const relleno = 'x'.repeat(300_000);
    const casos: { nombre: string; tipo: string; cuerpo: Buffer | string; codificacion?: string }[] = [
      { nombre: 'json 300 KB', tipo: 'application/json', cuerpo: JSON.stringify({ celular: '987654321', contrasena: relleno }) },
      { nombre: 'texto 8 MB', tipo: 'text/plain', cuerpo: 'y'.repeat(8_000_000) },
      { nombre: 'binario 8 MB', tipo: 'application/octet-stream', cuerpo: Buffer.alloc(8_000_000, 0x7a) },
      {
        nombre: 'multipart 8 MB',
        tipo: 'multipart/form-data; boundary=lim',
        cuerpo: `--lim\r\nContent-Disposition: form-data; name="celular"\r\n\r\n${'w'.repeat(8_000_000)}\r\n--lim--\r\n`,
      },
      {
        nombre: 'gzip que infla a 20 MB',
        tipo: 'application/json',
        codificacion: 'gzip',
        cuerpo: gzipSync(Buffer.from(`{"celular":"987654321","contrasena":"${'z'.repeat(20_000_000)}"}`)),
      },
    ];
    for (const c of casos) {
      const cabeceras: Record<string, string> = { 'content-type': c.tipo, origin: PANEL_URL };
      if (c.codificacion) cabeceras['content-encoding'] = c.codificacion;
      const r = await fetch(url, { method: 'POST', headers: cabeceras, body: c.cuerpo });
      const texto = await r.text();
      expect.soft([413, 415], `${c.nombre}: HTTP ${r.status} ${texto.slice(0, 200)}`).toContain(r.status);
      expect.soft(texto).not.toMatch(/xxxx|yyyy|zzzz/);
    }
  });

  // ── IPv6 detrás del proxy de confianza ───────────────────────────────

  it('ADV2-15 · IPv6: la misma red /64 escrita de otra forma cuenta junta; IPv4 y su forma mapeada también', async () => {
    const detras = await montarApp({ config: { proxyConfiable: ['127.0.0.1'] }, reloj: p.reloj });
    try {
      const desde = (ip: string, celular: string, clave: string): Promise<Respuesta> =>
        pedir(detras.base, 'POST', '/acceso/ingresar', {
          cuerpo: { celular, contrasena: clave },
          cabeceras: { 'x-forwarded-for': ip },
        });
      const fallar30 = async (ips: readonly string[]): Promise<void> => {
        for (let i = 0; i < 30; i++) {
          const r = await desde(ips[i % ips.length] ?? '', `9876544${String(i).padStart(2, '0')}`, 'errada-INVENTADA');
          expect(r.status, r.resumen).toBe(401);
        }
      };
      await fallar30(['2001:db8:1:2::a', '2001:db8:1:2:ffff::1', '2001:0db8:0001:0002:0000:0000:0000:00aa']);
      for (const ip of ['2001:DB8:1:2::B', '2001:db8:1:2:0:0:0:c', '2001:db8:1:2::a%eth0']) {
        expect(codigoDe(await desde(ip, celularEscrito(ANA), CLAVE)), ip).toBe('DEMASIADOS_INTENTOS');
      }
      expect((await desde('2001:db8:1:3::a', celularEscrito(ANA), CLAVE)).status, 'otra /64').toBe(200);

      await sembrarAcceso();
      await fallar30(['198.51.100.7', '::ffff:198.51.100.7']);
      for (const ip of ['198.51.100.7', '::FFFF:198.51.100.7']) {
        expect(codigoDe(await desde(ip, celularEscrito(BETO), CLAVE)), ip).toBe('DEMASIADOS_INTENTOS');
      }
    } finally {
      await detras.cerrar();
    }
  });
});
