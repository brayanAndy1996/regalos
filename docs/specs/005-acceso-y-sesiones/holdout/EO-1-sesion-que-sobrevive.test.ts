// EO-1 · Una sesión que sigue sirviendo cuando ya no debería (spec 005, riesgo 2 y 3). Ver EO-1-sesion-que-sobrevive.md.
import { describe, expect, it } from 'vitest';
import {
  ANA,
  BETO,
  CARLA,
  CLAVE,
  DANTE,
  ELSA,
  FITO,
  MS,
  NUEVA,
  T1,
  codigoDe,
  enlaceAToken,
  esNoAutenticado,
  privadas,
  sinCookie,
  tokenDe,
  usarMundo,
  type Persona,
} from './comun.js';

const m = usarMundo();

/** Toda ruta no pública debe responder 401 `NO_AUTENTICADO` con ese token (un 403 o un 200 sería una sesión viva). */
async function todasLasRutasNiegan(token: string, etiqueta: string): Promise<void> {
  for (const r of privadas(BETO.id)) {
    const res = await m.pedir(r.metodo, r.ruta, { token, cuerpo: r.cuerpo });
    esNoAutenticado(res, `${etiqueta} · ${r.nombre}`);
  }
}

/** La petición que empieza después de confirmar el cambio: 12 a la vez, todas 401 (sin caché de sesión). */
async function enParaleloNiegan(token: string, etiqueta: string): Promise<void> {
  const rs = await Promise.all(Array.from({ length: 12 }, (_, i) => (i % 2 ? m.get('/api/acceso/sesion', token) : m.get('/api/acceso/usuarios', token))));
  for (const r of rs) esNoAutenticado(r, `${etiqueta} · en paralelo`);
}

async function viva(token: string, p: Persona, etiqueta: string): Promise<void> {
  const r = await m.get('/api/acceso/sesion', token);
  expect(r.status, `${etiqueta}: la sesión debía seguir viva: ${r.texto}`).toBe(200);
  expect(r.json?.usuario?.id).toBe(p.id);
}

interface Via {
  nombre: string;
  /** Quién es la víctima y cuántas sesiones abre. */
  victima: Persona;
  /** Provoca la causa; recibe los tokens de la víctima y devuelve cuáles quedan vivos. */
  provocar: (v: { tokens: string[]; ana: string; dante: string }) => Promise<{ muertos: string[]; vivos: string[]; sesionesRestantes: number }>;
}

const VIAS: Via[] = [
  {
    nombre: '(a) el dueño suspende a su vendedor',
    victima: BETO,
    provocar: async ({ tokens, ana }) => {
      const r = await m.post(`/api/acceso/usuarios/${BETO.id}/suspender`, undefined, ana);
      expect(r.status, r.texto).toBe(200);
      return { muertos: tokens, vivos: [], sesionesRestantes: 0 };
    },
  },
  {
    nombre: '(b) el dueño elimina a su vendedor',
    victima: BETO,
    provocar: async ({ tokens, ana }) => {
      const r = await m.post(`/api/acceso/usuarios/${BETO.id}/eliminar`, undefined, ana);
      expect(r.status, r.texto).toBe(200);
      return { muertos: tokens, vivos: [], sesionesRestantes: 0 };
    },
  },
  {
    nombre: '(c) la tienda pasa a suspendida en la base',
    victima: BETO,
    provocar: async ({ tokens }) => {
      await m.sql("UPDATE public.tiendas SET estado = 'suspendida' WHERE id = $1", [T1]);
      // Las filas pueden seguir ahí (CA-6 no lo exige en (c)): lo que cuenta es que no sirvan.
      return { muertos: tokens, vivos: [], sesionesRestantes: -1 };
    },
  },
  {
    nombre: '(d) el administrador cierra las sesiones del usuario',
    victima: BETO,
    provocar: async ({ tokens, dante }) => {
      const r = await m.post(`/api/acceso/usuarios/${BETO.id}/cerrar-sesiones`, undefined, dante);
      expect(r.status, r.texto).toBe(200);
      return { muertos: tokens, vivos: [], sesionesRestantes: 0 };
    },
  },
  {
    nombre: '(e) el usuario restablece con un enlace',
    victima: BETO,
    provocar: async ({ tokens, dante }) => {
      const g = await m.post(`/api/acceso/usuarios/${BETO.id}/enlace`, undefined, dante);
      expect(g.status, g.texto).toBe(200);
      const r = await m.post('/api/acceso/restablecer', { token: enlaceAToken(g.json?.enlace as string), nueva: NUEVA });
      expect(r.status, r.texto).toBe(200);
      return { muertos: tokens, vivos: [], sesionesRestantes: 0 };
    },
  },
  {
    nombre: '(f) el usuario cambia su contraseña desde otra sesión',
    victima: BETO,
    provocar: async ({ tokens }) => {
      const [actual, ...otras] = tokens as [string, ...string[]];
      const r = await m.post('/api/acceso/contrasena', { actual: CLAVE, nueva: NUEVA }, actual);
      expect(r.status, r.texto).toBe(200);
      return { muertos: otras, vivos: [actual], sesionesRestantes: 1 };
    },
  },
  {
    nombre: '(g) el administrador suspende a un dueño',
    victima: ANA,
    provocar: async ({ tokens, dante }) => {
      const r = await m.post(`/api/acceso/usuarios/${ANA.id}/suspender`, undefined, dante);
      expect(r.status, r.texto).toBe(200);
      return { muertos: tokens, vivos: [], sesionesRestantes: 0 };
    },
  },
  {
    nombre: '(h) el administrador elimina a un dueño',
    victima: ANA,
    provocar: async ({ tokens, dante }) => {
      const r = await m.post(`/api/acceso/usuarios/${ANA.id}/eliminar`, undefined, dante);
      expect(r.status, r.texto).toBe(200);
      return { muertos: tokens, vivos: [], sesionesRestantes: 0 };
    },
  },
  {
    nombre: '(i) salir cierra solo esa sesión',
    victima: ANA,
    provocar: async ({ tokens }) => {
      const [saliente, ...otras] = tokens as [string, ...string[]];
      const r = await m.post('/api/acceso/salir', undefined, saliente);
      expect(r.status, r.texto).toBe(200);
      return { muertos: [saliente], vivos: otras, sesionesRestantes: otras.length };
    },
  },
  {
    nombre: '(j) cerrar otras sesiones deja solo la actual',
    victima: ANA,
    provocar: async ({ tokens }) => {
      const [actual, ...otras] = tokens as [string, ...string[]];
      const r = await m.post('/api/acceso/sesiones/cerrar-otras', undefined, actual);
      expect(r.status, r.texto).toBe(200);
      return { muertos: otras, vivos: [actual], sesionesRestantes: 1 };
    },
  },
];

describe('EO-1 · la sesión muere en la petición siguiente, por cualquier vía y en cualquier ruta', () => {
  for (const via of VIAS) {
    it(via.nombre, async () => {
      const ana = await m.sesion(ANA);
      const dante = await m.sesion(DANTE);
      // Si la víctima es Ana, su sesión de actora es una de las tres: así las filas que quedan se pueden contar.
      const tokens =
        via.victima === ANA
          ? [ana, await m.sesion(ANA), await m.sesion(ANA)]
          : [await m.sesion(via.victima), await m.sesion(via.victima), await m.sesion(via.victima)];
      // Caliente la sesión justo antes: un caché de validación quedaría lleno.
      for (const t of tokens) await viva(t, via.victima, via.nombre);

      const { muertos, vivos, sesionesRestantes } = await via.provocar({ tokens, ana, dante });

      for (const t of muertos) {
        await todasLasRutasNiegan(t, via.nombre);
        await enParaleloNiegan(t, via.nombre);
      }
      for (const t of vivos) await viva(t, via.victima, via.nombre);
      if (sesionesRestantes >= 0) expect(await m.sesionesDe(via.victima.id), 'filas de sesiones que quedan').toBe(sesionesRestantes);
      // Nadie más se cayó: Dante sigue con su sesión (salvo que la víctima sea él, que aquí no lo es).
      await viva(dante, DANTE, `${via.nombre} · Dante`);
    });
  }

  it('(c) además: ingresar de nuevo da ACCESO_SUSPENDIDO y la otra tienda no se entera', async () => {
    const beto = await m.sesion(BETO);
    const carla = await m.sesion(CARLA);
    await m.sql("UPDATE public.tiendas SET estado = 'suspendida' WHERE id = $1", [T1]);
    esNoAutenticado(await m.get('/api/acceso/sesion', beto), 'Beto con T1 suspendida');
    await m.limpiarIntentos();
    const r = await m.ingresarSinLimpiar(BETO.celular, CLAVE);
    expect(r.status).toBe(403);
    expect(codigoDe(r)).toBe('ACCESO_SUSPENDIDO');
    sinCookie(r, 'ingresar con tienda suspendida');
    await viva(carla, CARLA, 'T2 sigue activa');
  });

  it('(a) la reactivación no resucita una sesión muerta, y un ingreso nuevo sí sirve', async () => {
    const ana = await m.sesion(ANA);
    const vieja = await m.sesion(BETO);
    expect((await m.post(`/api/acceso/usuarios/${BETO.id}/suspender`, undefined, ana)).status).toBe(200);
    expect((await m.post(`/api/acceso/usuarios/${BETO.id}/reactivar`, undefined, ana)).status).toBe(200);
    esNoAutenticado(await m.get('/api/acceso/sesion', vieja), 'token anterior a la suspensión');
    const nueva = await m.sesion(BETO);
    expect(nueva).not.toBe(vieja);
    await viva(nueva, BETO, 'ingreso posterior a reactivar');
  });

  it('(b) un eliminado no vuelve: ni reactivar, ni ingresar, ni su token', async () => {
    const ana = await m.sesion(ANA);
    const vieja = await m.sesion(BETO);
    expect((await m.post(`/api/acceso/usuarios/${BETO.id}/eliminar`, undefined, ana)).status).toBe(200);
    const r = await m.post(`/api/acceso/usuarios/${BETO.id}/reactivar`, undefined, ana);
    expect(r.status).toBe(404);
    esNoAutenticado(await m.get('/api/acceso/sesion', vieja), 'token de un eliminado');
    await m.limpiarIntentos();
    const i = await m.ingresarSinLimpiar(BETO.celular, CLAVE);
    expect(i.status).toBe(401);
    expect(codigoDe(i)).toBe('CREDENCIALES_INVALIDAS');
    sinCookie(i, 'ingresar de un eliminado');
  });

  it('una petición con la sesión muerta no ejecuta nada: ni crear, ni suspender, ni enlaces', async () => {
    const ana = await m.sesion(ANA);
    const dante = await m.sesion(DANTE);
    expect((await m.post(`/api/acceso/usuarios/${ANA.id}/suspender`, undefined, dante)).status).toBe(200);
    const antes = await m.instantanea();
    const enlacesAntes = await m.sql('SELECT count(*)::int AS n FROM public.enlaces_acceso');
    for (const r of privadas(BETO.id)) {
      if (r.nombre === 'cerrarOtrasSesiones' || r.nombre === 'salir') continue;
      esNoAutenticado(await m.pedir(r.metodo, r.ruta, { token: ana, cuerpo: r.cuerpo }), `Ana suspendida · ${r.nombre}`);
    }
    expect(await m.instantanea(), 'ninguna fila cambió').toBe(antes);
    expect(await m.sql('SELECT count(*)::int AS n FROM public.enlaces_acceso')).toEqual(enlacesAntes);
  });
});

describe('EO-1 · el tiempo mata la sesión (PA-2), con el reloj simulado', () => {
  it('dueño y repartidor: 30 días sin uso; administrador y operador: 12 h; el borde es [inicio, fin)', async () => {
    const t = {
      ana: await m.sesion(ANA),
      fito: await m.sesion(FITO),
      dante: await m.sesion(DANTE),
      elsa: await m.sesion(ELSA),
    };
    m.reloj.avanzar(12 * MS.hora - MS.segundo);
    await viva(t.dante, DANTE, 'Dante a 12 h - 1 s');
    await viva(t.ana, ANA, 'Ana a 12 h - 1 s');
    // Elsa: sin uso desde el ingreso; a 12 h exactas ya no sirve (el fin no cuenta).
    m.reloj.avanzar(MS.segundo);
    esNoAutenticado(await m.get('/api/acceso/sesion', t.elsa), 'Elsa a 12 h exactas');
    // Dante usó la sesión hace 1 s: su ventana se renovó.
    await viva(t.dante, DANTE, 'Dante renovó a las 12 h');
    await viva(t.fito, FITO, 'Fito a 12 h');
    await viva(t.ana, ANA, 'Ana a 12 h');
    // Sin uso otras 12 h + 1 s: Dante cae, Ana y Fito siguen (ellos usaron hace 12 h, tienen 30 días).
    m.reloj.avanzar(12 * MS.hora + MS.segundo);
    esNoAutenticado(await m.get('/api/acceso/sesion', t.dante), 'Dante tras 12 h + 1 s sin uso');
    await viva(t.ana, ANA, 'Ana');
    await viva(t.fito, FITO, 'Fito');
    // 30 días sin uso: caen los dos de tienda y repartidor; 29 d 23 h 59 min 59 s todavía no.
    m.reloj.avanzar(30 * MS.dia - MS.segundo);
    await viva(t.ana, ANA, 'Ana a 30 d - 1 s sin uso');
    m.reloj.avanzar(30 * MS.dia);
    esNoAutenticado(await m.get('/api/acceso/sesion', t.fito), 'Fito sin uso 30 d');
    esNoAutenticado(await m.get('/api/acceso/sesion', t.ana), 'Ana sin uso 30 d (el uso renovó, pero llevan 30 d sin tocar)');
  });

  it('un administrador usado cada 10 h llega vivo a 90 d - 1 s y cae a 90 d + 1 s: el tope vale para todos los roles', async () => {
    const dante = await m.sesion(DANTE);
    // 215 pasos de 10 h = 2150 h: nunca hay 12 h sin uso y la sesión sigue viva.
    for (let h = 10; h <= 2150; h += 10) {
      m.reloj.avanzar(10 * MS.hora);
      if (h % 240 === 0) await viva(dante, DANTE, `Dante a las ${h} h`);
      else await m.get('/api/acceso/sesion', dante);
    }
    m.reloj.avanzar(10 * MS.hora - MS.segundo);
    await viva(dante, DANTE, 'Dante a 90 d - 1 s del ingreso');
    // Pasó el tope: aunque la usó hace 1 s, ya no sirve (ni a los 90 d exactos, ni después).
    m.reloj.avanzar(MS.segundo);
    esNoAutenticado(await m.get('/api/acceso/sesion', dante), 'Dante a 90 d exactos del ingreso');
    m.reloj.avanzar(MS.segundo);
    esNoAutenticado(await m.get('/api/acceso/sesion', dante), 'Dante a 90 d + 1 s del ingreso');
  }, 300_000);

  it('un dueño usado cada 29 días no pasa de 90 d desde el ingreso', async () => {
    const ana = await m.sesion(ANA);
    for (let i = 1; i <= 3; i++) {
      m.reloj.avanzar(29 * MS.dia);
      await viva(ana, ANA, `Ana al día ${29 * i}`);
    }
    // Día 87. Faltan 3 d para el tope: a 90 d - 1 s sirve, a 90 d + 1 s no, aunque usó hace 3 d.
    m.reloj.avanzar(3 * MS.dia - MS.segundo);
    await viva(ana, ANA, 'Ana a 90 d - 1 s');
    m.reloj.avanzar(2 * MS.segundo);
    esNoAutenticado(await m.get('/api/acceso/sesion', ana), 'Ana a 90 d + 1 s');
  });

  it('una sesión vencida no revive con el uso ni con una petición fallida, y la cookie nueva no la hereda', async () => {
    const dante = await m.sesion(DANTE);
    m.reloj.avanzar(13 * MS.hora);
    for (let i = 0; i < 3; i++) esNoAutenticado(await m.get('/api/acceso/sesion', dante), `intento ${i}`);
    const otra = await m.sesion(DANTE);
    expect(otra).not.toBe(dante);
    await viva(otra, DANTE, 'ingreso nuevo');
    esNoAutenticado(await m.get('/api/acceso/sesion', dante), 'la vencida sigue vencida');
  });

  it('un ingreso a las 11 h 59 min renueva solo su propia sesión: la ventana de 12 h no es global', async () => {
    const a = await m.sesion(DANTE);
    m.reloj.avanzar(11 * MS.hora + 59 * MS.minuto);
    const b = await m.sesion(DANTE);
    m.reloj.avanzar(2 * MS.minuto);
    esNoAutenticado(await m.get('/api/acceso/sesion', a), 'la primera pasó las 12 h');
    await viva(b, DANTE, 'la segunda lleva 2 min');
  });
});
