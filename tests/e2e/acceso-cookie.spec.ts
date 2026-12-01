// Spec 005 · T8 · La cookie `__Host-sesion` en Chromium, a través del panel (plan, Riesgos: `__Host-` en
// `http://localhost`). Comprueba que el navegador la acepta sobre http://localhost, que queda (HttpOnly, Secure,
// SameSite=Lax, Path=/, sin Domain), que viaja en la petición siguiente por el rewrite `/api` del panel, que
// sobrevive a recargar y que `salir` la borra. Corre con `pnpm dev:docker` arriba (panel :3001, API, Postgres) y
// siembra a Ana Inventada como admin de la base de pruebas. Datos inventados (Ley 29733).
import { expect, test, type Page } from '@playwright/test';
import { ANA, CLAVE, T1, comoAdminLeer, limpiarAcceso, prepararAcceso } from '../aislamiento/test/http-apoyo.js';

const PANEL = 'http://localhost:3001';
const COOKIE = '__Host-sesion';

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  await prepararAcceso();
});

test.afterAll(async () => {
  await limpiarAcceso();
});

/** `fetch` desde la página: el navegador pone su `Origin` y su cookie, como lo haría el panel. */
async function llamar(page: Page, metodo: 'GET' | 'POST', ruta: string, cuerpo?: unknown) {
  return page.evaluate(
    async ({ metodo, ruta, cuerpo }) => {
      const r = await fetch(`/api${ruta}`, {
        method: metodo,
        headers: metodo === 'POST' ? { 'content-type': 'application/json' } : {},
        body: metodo === 'POST' ? JSON.stringify(cuerpo ?? {}) : undefined,
        credentials: 'same-origin',
      });
      const texto = await r.text();
      return { estado: r.status, texto };
    },
    { metodo, ruta, cuerpo },
  );
}

async function cookieDeSesion(page: Page) {
  const cookies = await page.context().cookies(PANEL);
  return cookies.find((c) => c.name === COOKIE);
}

test('ingresar por el panel deja la cookie __Host-sesion con sus atributos y sin token en el cuerpo', async ({ page }) => {
  await page.goto('/');
  expect(await cookieDeSesion(page)).toBeUndefined();

  const r = await llamar(page, 'POST', '/acceso/ingresar', { celular: '987 654 321', contrasena: CLAVE });
  expect(r.estado, r.texto).toBe(200);
  expect(JSON.parse(r.texto)).toEqual({ usuario: { id: ANA.id, nombre: ANA.nombre, rol: 'dueno', tiendaId: T1.id } });

  const cookie = await cookieDeSesion(page);
  expect(cookie, 'el navegador no guardó __Host-sesion sobre http://localhost').toBeDefined();
  expect(cookie).toMatchObject({ name: COOKIE, httpOnly: true, secure: true, sameSite: 'Lax', path: '/' });
  expect(cookie?.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(r.texto).not.toContain(cookie?.value ?? 'x');
  // HttpOnly: el JavaScript de la página no la ve.
  expect(await page.evaluate(() => document.cookie)).not.toContain('__Host-sesion');
});

test('la cookie sirve en la petición siguiente, sobrevive a recargar y abre la misma sesión', async ({ page, context }) => {
  // Ingresa de nuevo en este contexto para no depender del orden de las pruebas.
  await page.goto('/');
  const entrada = await llamar(page, 'POST', '/acceso/ingresar', { celular: '+51987654321', contrasena: CLAVE });
  expect(entrada.estado, entrada.texto).toBe(200);

  const antes = await llamar(page, 'GET', '/acceso/sesion');
  expect(antes.estado, antes.texto).toBe(200);
  expect(JSON.parse(antes.texto)).toEqual({ usuario: { id: ANA.id, nombre: ANA.nombre, rol: 'dueno', tiendaId: T1.id } });

  await page.reload();
  const despues = await llamar(page, 'GET', '/acceso/sesion');
  expect(despues.estado, despues.texto).toBe(200);
  expect(despues.texto).toBe(antes.texto);

  // Una pestaña nueva del mismo contexto comparte la sesión.
  const otra = await context.newPage();
  await otra.goto('/');
  const enOtra = await llamar(otra, 'GET', '/acceso/sesion');
  expect(enOtra.estado, enOtra.texto).toBe(200);
});

test('salir borra la cookie del navegador y la sesión deja de servir', async ({ page }) => {
  await page.goto('/');
  const entrada = await llamar(page, 'POST', '/acceso/ingresar', { celular: '987654321', contrasena: CLAVE });
  expect(entrada.estado, entrada.texto).toBe(200);
  expect(await cookieDeSesion(page)).toBeDefined();

  const salida = await llamar(page, 'POST', '/acceso/salir');
  expect(salida.estado, salida.texto).toBe(200);
  expect(await cookieDeSesion(page), 'salir debía borrar la cookie').toBeUndefined();

  const tras = await llamar(page, 'GET', '/acceso/sesion');
  expect(tras.estado, tras.texto).toBe(401);
  expect(JSON.parse(tras.texto)).toMatchObject({ code: 'NO_AUTENTICADO' });
});

test('un POST desde otro origen (127.0.0.1 en vez del panel) se rechaza con 403 y no deja cookie', async ({ page }) => {
  await page.goto('http://127.0.0.1:3001/');
  const r = await llamar(page, 'POST', '/acceso/ingresar', { celular: '987654321', contrasena: CLAVE });
  expect(r.estado, r.texto).toBe(403);
  expect(JSON.parse(r.texto)).toMatchObject({ code: 'PROHIBIDO' });
  const cookies = await page.context().cookies('http://127.0.0.1:3001');
  expect(cookies.find((c) => c.name === COOKIE)).toBeUndefined();
});

test('en la base solo queda el hash del token, nunca el token que tiene el navegador', async ({ page }) => {
  await page.goto('/');
  const entrada = await llamar(page, 'POST', '/acceso/ingresar', { celular: '987654321', contrasena: CLAVE });
  expect(entrada.estado, entrada.texto).toBe(200);
  const token = (await cookieDeSesion(page))?.value ?? '';
  expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);

  const sesiones = await comoAdminLeer<{ token_hash: Buffer }>('SELECT token_hash FROM public.sesiones');
  expect(sesiones.length).toBeGreaterThan(0);
  for (const s of sesiones) {
    expect(s.token_hash).toHaveLength(32);
    expect(s.token_hash.toString('base64url')).not.toBe(token);
    expect(s.token_hash.toString('utf8')).not.toContain(token);
  }
});
