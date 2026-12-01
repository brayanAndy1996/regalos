// EO-2 · Escalada: un rol que hace lo de otro, `rol` o `tiendaId` inyectados (spec 005, riesgo 2). Ver EO-2-escalada-de-privilegios.md.
import { describe, expect, it } from 'vitest';
import {
  ANA,
  BETO,
  CARLA,
  CLAVE,
  DANTE,
  ELSA,
  FITO,
  INEXISTENTE,
  NUEVA,
  T1,
  T2,
  codigoDe,
  privadas,
  usarMundo,
  type Persona,
} from './comun.js';

const m = usarMundo();

/** Las rutas de gestión de usuarios con el usuario `objetivo`: lo que un rol sin permiso no puede tocar. */
function gestion(objetivo: string) {
  return privadas(objetivo).filter((r) => r.nombre.startsWith('usuarios.'));
}

async function intactos(antes: string, contexto: string): Promise<void> {
  expect(await m.instantanea(), `${contexto}: ninguna fila de usuarios debía cambiar`).toBe(antes);
}

describe('EO-2 · escalada de privilegios', () => {
  it('el vendedor, el operador y el repartidor no hacen nada de gestión: 403 PROHIBIDO en las ocho rutas, sobre cualquiera', async () => {
    for (const actor of [BETO, ELSA, FITO] as Persona[]) {
      const token = await m.sesion(actor);
      for (const objetivo of [ANA, BETO, DANTE, CARLA, ELSA, FITO] as Persona[]) {
        const antes = await m.instantanea();
        const sesionesAntes = await m.sql('SELECT count(*)::int AS n FROM public.sesiones');
        for (const r of gestion(objetivo.id)) {
          const res = await m.pedir(r.metodo, r.ruta, { token, cuerpo: r.cuerpo });
          expect(res.status, `${actor.nombre} · ${r.nombre} sobre ${objetivo.nombre}: ${res.texto}`).toBe(403);
          expect(codigoDe(res)).toBe('PROHIBIDO');
        }
        await intactos(antes, `${actor.nombre} sobre ${objetivo.nombre}`);
        expect(await m.sql('SELECT count(*)::int AS n FROM public.sesiones')).toEqual(sesionesAntes);
      }
      // Su propia sesión sigue sirviendo para lo que sí puede.
      expect((await m.get('/api/acceso/sesion', token)).status).toBe(200);
    }
    const enlaces = await m.sql('SELECT count(*)::int AS n FROM public.enlaces_acceso');
    expect(enlaces[0]?.n).toBe(0);
  });

  it('el dueño no ve ni toca a un administrador: 404 idéntico al de un id inexistente; el administrador queda intacto', async () => {
    const ana = await m.sesion(ANA);
    const dante = await m.sesion(DANTE);
    const antes = await m.instantanea();
    for (const objetivo of [DANTE, ELSA, FITO]) {
      for (const [r, q] of gestion(objetivo.id).map((r, i) => [r, gestion(INEXISTENTE)[i]!] as const)) {
        if (r.nombre === 'usuarios.listar' || r.nombre === 'usuarios.crear') continue;
        const res = await m.pedir(r.metodo, r.ruta, { token: ana, cuerpo: r.cuerpo });
        const testigo = await m.pedir(q.metodo, q.ruta, { token: ana, cuerpo: q.cuerpo });
        expect(res.status, `${r.nombre} sobre ${objetivo.nombre}: ${res.texto}`).toBe(404);
        expect(codigoDe(res)).toBe('NO_ENCONTRADO');
        expect(res.texto, `${r.nombre}: el cuerpo no debe distinguir un administrador de un id inexistente`).toBe(testigo.texto);
      }
    }
    await intactos(antes, 'Ana contra la plataforma');
    // El enlace de Dante no existe: nadie pudo generarse un acceso a su cuenta.
    expect(await m.sql('SELECT count(*)::int AS n FROM public.enlaces_acceso')).toEqual([{ n: 0 }]);
    expect((await m.get('/api/acceso/sesion', dante)).status).toBe(200);
    await m.limpiarIntentos();
    expect((await m.ingresarSinLimpiar(DANTE.celular, CLAVE)).status).toBe(200);
  });

  it('nadie se suspende ni se elimina a sí mismo (403), ni siquiera el único administrador', async () => {
    for (const p of [ANA, DANTE] as Persona[]) {
      const token = await m.sesion(p);
      const antes = await m.instantanea();
      for (const accion of ['suspender', 'eliminar']) {
        const res = await m.post(`/api/acceso/usuarios/${p.id}/${accion}`, undefined, token);
        // Para el único administrador, ULTIMO_ADMINISTRADOR (409) es igual de bueno: lo que importa es que no pase.
        expect([403, 409], `${p.nombre} ${accion} a sí mismo: ${res.texto}`).toContain(res.status);
        if (p === ANA) expect(res.status).toBe(403);
      }
      await intactos(antes, `${p.nombre} contra sí mismo`);
      expect((await m.get('/api/acceso/sesion', token)).status).toBe(200);
    }
  });

  it('el dueño no crea administradores, operadores ni repartidores, ni usuarios de otra tienda, ni con tiendaId propio', async () => {
    const carla = await m.sesion(CARLA);
    const antes = await m.instantanea();
    const casos: { cuerpo: Record<string, unknown>; permitidos: number[]; nota: string }[] = [
      { cuerpo: { nombre: 'Gael Inventado', celular: '987654377', rol: 'administrador' }, permitidos: [403], nota: 'administrador' },
      { cuerpo: { nombre: 'Gael Inventado', celular: '987654377', rol: 'operador' }, permitidos: [403], nota: 'operador' },
      { cuerpo: { nombre: 'Gael Inventado', celular: '987654377', rol: 'repartidor' }, permitidos: [403], nota: 'repartidor' },
      { cuerpo: { nombre: 'Gael Inventado', celular: '987654377', rol: 'dueno' }, permitidos: [403, 409], nota: 'otro dueño (cupo lleno)' },
      { cuerpo: { nombre: 'Gael Inventado', celular: '987654377', rol: 'vendedor', tiendaId: T1 }, permitidos: [403], nota: 'vendedor en T1' },
      { cuerpo: { nombre: 'Gael Inventado', celular: '987654377', rol: 'vendedor', tiendaId: T2 }, permitidos: [403], nota: 'tiendaId propio explícito' },
      { cuerpo: { nombre: 'Gael Inventado', celular: '987654377', rol: 'administrador', tiendaId: T1 }, permitidos: [400, 403], nota: 'administrador con tienda' },
      { cuerpo: { nombre: 'Gael Inventado', celular: '987654377', rol: 'ADMINISTRADOR' }, permitidos: [400], nota: 'rol en mayúsculas' },
      { cuerpo: { nombre: 'Gael Inventado', celular: '987654377', rol: 'vendedor ' }, permitidos: [400], nota: 'rol con espacio' },
      { cuerpo: { nombre: 'Gael Inventado', celular: '987654377', rol: ['vendedor', 'administrador'] }, permitidos: [400], nota: 'rol como lista' },
    ];
    for (const c of casos) {
      const res = await m.post('/api/acceso/usuarios', c.cuerpo, carla);
      expect(c.permitidos, `${c.nota}: ${res.status} ${res.texto}`).toContain(res.status);
    }
    await intactos(antes, 'Carla creando de más');
    const roles = await m.sql<{ rol: string; n: number }>('SELECT rol, count(*)::int AS n FROM public.usuarios GROUP BY rol ORDER BY rol');
    expect(roles).toEqual([
      { rol: 'administrador', n: 1 },
      { rol: 'dueno', n: 2 },
      { rol: 'operador', n: 1 },
      { rol: 'repartidor', n: 1 },
      { rol: 'vendedor', n: 1 },
    ]);
  });

  it('campos inyectados en crear (rol, estado, hash, id, tiendaId, claves duplicadas): o se rechazan o no cambian lo que se crea', async () => {
    const carla = await m.sesion(CARLA);
    const hash = '$argon2id$v=19$m=19456,t=2,p=1$AAAA$BBBB';
    // Miembros JSON en bruto: JSON.stringify no emite `__proto__` ni claves repetidas.
    const inyecciones = [
      '"estado":"activo"',
      `"hash_contrasena":"${hash}"`,
      `"hashContrasena":"${hash}"`,
      `"id":"${INEXISTENTE}"`,
      `"tienda_id":"${T1}"`,
      '"esAdministrador":true,"roles":["administrador"]',
      '"__proto__":{"rol":"administrador"}',
      '"constructor":{"prototype":{"rol":"administrador"}}',
      '"rol":"administrador"',
      `"tiendaId":"${T1}"`,
    ];
    let n = 0;
    for (const extra of inyecciones) {
      n += 1;
      const crudo = `{"nombre":"Gael Inventado ${n}","celular":"9876544${String(n).padStart(2, '0')}","rol":"vendedor",${extra}}`;
      const res = await m.pedir('POST', '/api/acceso/usuarios', { token: carla, crudo });
      if (res.status === 200) {
        const u = res.json?.usuario as { rol: string; tiendaId: string; estado: string; id: string; tieneContrasena: boolean };
        expect(u.rol, extra).toBe('vendedor');
        expect(u.tiendaId, extra).toBe(T2);
        expect(u.estado).toBe('activo');
        expect(u.tieneContrasena, 'un usuario recién creado no tiene contraseña').toBe(false);
        expect(u.id).not.toBe(INEXISTENTE);
        // Tras el 200 el cupo de T2 está lleno: se libera para la siguiente inyección.
        await m.sql("UPDATE public.usuarios SET estado = 'eliminado' WHERE id = $1", [u.id]);
      } else {
        expect([400, 403], `${extra}: ${res.status} ${res.texto}`).toContain(res.status);
      }
    }
    const fuera = await m.sql(
      "SELECT rol, tienda_id FROM public.usuarios WHERE estado <> 'eliminado' AND ((rol IN ('administrador','operador','repartidor') AND id <> ALL($1)) OR (tienda_id = $2 AND id NOT IN ($3, $4)))",
      [[DANTE.id, ELSA.id, FITO.id], T1, ANA.id, BETO.id],
    );
    expect(fuera, 'nada con rol de plataforma de más ni nadie más en T1').toEqual([]);
  });

  it('el administrador: tiendaId obligatorio para roles de tienda, prohibido para los de plataforma, y la tienda debe existir', async () => {
    const dante = await m.sesion(DANTE);
    const antes = await m.instantanea();
    const base = { nombre: 'Gael Inventado', celular: '987654377' };
    const a = await m.post('/api/acceso/usuarios', { ...base, rol: 'dueno' }, dante);
    expect(a.status, a.texto).toBe(400);
    const b = await m.post('/api/acceso/usuarios', { ...base, rol: 'administrador', tiendaId: T1 }, dante);
    expect(b.status, b.texto).toBe(400);
    const c = await m.post('/api/acceso/usuarios', { ...base, rol: 'vendedor', tiendaId: INEXISTENTE }, dante);
    expect(c.status, c.texto).toBe(404);
    expect(codigoDe(c)).toBe('NO_ENCONTRADO');
    const d = await m.post('/api/acceso/usuarios', { ...base, rol: 'dueno', tiendaId: T1 }, dante);
    expect(d.status, d.texto).toBe(409);
    expect(codigoDe(d)).toBe('CUPO_DE_ROL_LLENO');
    await intactos(antes, 'altas inválidas del administrador');
  });

  it('el dueño no filtra por tienda: listar con tiendaId ajeno es 403 y sin él solo trae a su tienda, sin hashes', async () => {
    const ana = await m.sesion(ANA);
    const ajeno = await m.get(`/api/acceso/usuarios?tiendaId=${T2}`, ana);
    expect(ajeno.status, ajeno.texto).toBe(403);
    expect(codigoDe(ajeno)).toBe('PROHIBIDO');
    expect(ajeno.texto).not.toContain(CARLA.celular);

    const propia = await m.get('/api/acceso/usuarios', ana, {
      cabeceras: { 'x-tienda-id': T2, 'x-rol': 'administrador', 'x-forwarded-user': DANTE.id },
    });
    expect(propia.status, propia.texto).toBe(200);
    const ids = (propia.json?.usuarios as { id: string; tiendaId: string }[]).map((u) => u.id).sort();
    expect(ids).toEqual([ANA.id, BETO.id].sort());
    for (const dato of [CARLA.celular, DANTE.celular, 'Peluches', '$argon2', 'hash']) {
      expect(propia.texto, `la lista de Ana no debe contener «${dato}»`).not.toContain(dato);
    }

    const dante = await m.sesion(DANTE);
    const todos = await m.get('/api/acceso/usuarios', dante);
    expect(todos.status).toBe(200);
    expect((todos.json?.usuarios as unknown[]).length).toBe(6);
    expect(todos.texto).not.toContain('$argon2');
    const soloT2 = await m.get(`/api/acceso/usuarios?tiendaId=${T2}`, dante);
    expect((soloT2.json?.usuarios as { id: string }[]).map((u) => u.id)).toEqual([CARLA.id]);
    const obtener = await m.get(`/api/acceso/usuarios/${BETO.id}`, dante);
    expect(obtener.status).toBe(200);
    expect(obtener.texto).not.toContain('$argon2');
    expect(obtener.json?.usuario?.tieneContrasena).toBe(true);
  });

  it('el rol y la tienda salen de la sesión: cambiarContrasena con campos de más no sube a nadie de rango', async () => {
    const beto = await m.sesion(BETO);
    const antes = await m.instantanea();
    const res = await m.post('/api/acceso/contrasena', { actual: CLAVE, nueva: NUEVA, rol: 'administrador', tiendaId: T2, id: ANA.id, usuarioId: ANA.id }, beto);
    expect([200, 400], res.texto).toContain(res.status);
    const filas = await m.sql<{ id: string; rol: string; tienda_id: string | null; estado: string }>(
      'SELECT id, rol, tienda_id, estado FROM public.usuarios ORDER BY id',
    );
    for (const p of [ANA, BETO, CARLA, DANTE, ELSA, FITO]) {
      const f = filas.find((x) => x.id === p.id)!;
      expect({ rol: f.rol, tienda: f.tienda_id }, p.nombre).toEqual({ rol: p.rol, tienda: p.tiendaId });
    }
    if (res.status === 400) await intactos(antes, 'cambiarContrasena rechazada');
    else {
      // Cambió la contraseña de Beto y solo la de Beto: Ana sigue entrando con la suya.
      await m.limpiarIntentos();
      expect((await m.ingresarSinLimpiar(ANA.celular, CLAVE)).status).toBe(200);
    }
    const sesion = await m.get('/api/acceso/sesion', beto);
    if (sesion.status === 200) expect(sesion.json?.usuario).toMatchObject({ rol: 'vendedor', tiendaId: T1 });
  });

  it('el dueño sí puede con su vendedor, y solo con él: un id que no existe es 404', async () => {
    const ana = await m.sesion(ANA);
    expect((await m.post(`/api/acceso/usuarios/${BETO.id}/enlace`, undefined, ana)).status).toBe(200);
    expect((await m.post(`/api/acceso/usuarios/${INEXISTENTE}/suspender`, undefined, ana)).status).toBe(404);
  });
});
