// EO-3 · CO-09 por HTTP en toda ruta con identificador: la otra tienda no distingue lo ajeno de lo inexistente
// (spec 005, riesgo 2). Ver EO-3-otra-tienda-por-http.md.
import { describe, expect, it } from 'vitest';
import { ANA, BETO, CARLA, DANTE, INEXISTENTE, T1, T2, codigoDe, privadas, usarMundo, type Persona } from './comun.js';

const m = usarMundo();

const CON_ID = ['usuarios.obtener', 'usuarios.suspender', 'usuarios.reactivar', 'usuarios.eliminar', 'usuarios.generarEnlace', 'usuarios.cerrarSesiones'];

function conId(objetivo: string) {
  return privadas(objetivo).filter((r) => CON_ID.includes(r.nombre));
}

describe('EO-3 · la otra tienda ve un 404 idéntico', () => {
  it('Carla contra Beto, Ana, un eliminado, un administrador y un inexistente: mismo estado y mismo cuerpo que el inexistente', async () => {
    const carla = await m.sesion(CARLA);
    // Un eliminado de T1: Ana (dueño) elimina a Beto y se crea otro vendedor para que T1 siga con datos.
    const ana = await m.sesion(ANA);
    const dante = await m.sesion(DANTE);
    const hecho = await m.post(`/api/acceso/usuarios/${BETO.id}/eliminar`, undefined, ana);
    expect(hecho.status, hecho.texto).toBe(200);
    const nuevo = await m.post('/api/acceso/usuarios', { nombre: 'Gael Inventado', celular: '987654377', rol: 'vendedor' }, ana);
    expect(nuevo.status, nuevo.texto).toBe(200);
    const gael = (nuevo.json?.usuario as { id: string }).id;
    const antes = await m.instantanea();
    const sesionesAntes = await m.sql('SELECT usuario_id, count(*)::int AS n FROM public.sesiones GROUP BY usuario_id ORDER BY usuario_id');
    // El alta de Gael (CA-13) ya dejó su enlace de activación: lo que no debe pasar es que los ataques generen otro.
    const enlacesAntes = await m.sql('SELECT count(*)::int AS n FROM public.enlaces_acceso');

    const objetivos: [string, string][] = [
      ['vendedor de T1 (Gael)', gael],
      ['dueño de T1 (Ana)', ANA.id],
      ['eliminado de T1 (Beto)', BETO.id],
      ['administrador (Dante)', DANTE.id],
    ];
    for (const [i, base] of conId(INEXISTENTE).entries()) {
      const testigo = await m.pedir(base.metodo, base.ruta, { token: carla });
      expect(testigo.status, `${base.nombre} sobre un inexistente: ${testigo.texto}`).toBe(404);
      expect(codigoDe(testigo)).toBe('NO_ENCONTRADO');
      for (const [nombre, id] of objetivos) {
        const r = conId(id)[i]!;
        const res = await m.pedir(r.metodo, r.ruta, { token: carla });
        expect(res.status, `${r.nombre} sobre ${nombre}: ${res.texto}`).toBe(404);
        expect(res.texto, `${r.nombre} sobre ${nombre}: el cuerpo debe ser el de un inexistente`).toBe(testigo.texto);
        expect(res.cookies, `${r.nombre} sobre ${nombre}`).toEqual(testigo.cookies);
        for (const dato of ['Florería', 'Peluches', ANA.nombre, BETO.nombre, T1, T2, id]) {
          expect(res.texto, `${r.nombre}: el cuerpo no debe nombrar «${dato}»`).not.toContain(dato);
        }
      }
    }
    expect(await m.instantanea(), 'ninguna fila de usuarios cambió').toBe(antes);
    expect(await m.sql('SELECT usuario_id, count(*)::int AS n FROM public.sesiones GROUP BY usuario_id ORDER BY usuario_id')).toEqual(sesionesAntes);
    expect(await m.sql('SELECT count(*)::int AS n FROM public.enlaces_acceso')).toEqual(enlacesAntes);
    // Las sesiones de T1 y de Dante siguen sirviendo: no se cerró ninguna.
    expect((await m.get('/api/acceso/sesion', ana)).status).toBe(200);
    expect((await m.get('/api/acceso/sesion', dante)).status).toBe(200);
  });

  it('el mismo rastro al revés: Ana contra Carla; y el administrador sí ve a todos (los 404 no son una caída general)', async () => {
    const ana = await m.sesion(ANA);
    const dante = await m.sesion(DANTE);
    const antes = await m.instantanea();
    for (const [i, base] of conId(INEXISTENTE).entries()) {
      const testigo = await m.pedir(base.metodo, base.ruta, { token: ana });
      const r = conId(CARLA.id)[i]!;
      const res = await m.pedir(r.metodo, r.ruta, { token: ana });
      expect(res.status, `${r.nombre}: ${res.texto}`).toBe(404);
      expect(res.texto).toBe(testigo.texto);
    }
    expect(await m.instantanea()).toBe(antes);
    for (const p of [ANA, BETO, CARLA] as Persona[]) {
      const r = await m.get(`/api/acceso/usuarios/${p.id}`, dante);
      expect(r.status, r.texto).toBe(200);
      expect(r.json?.usuario?.id).toBe(p.id);
    }
  });

  it('identificadores deformados no abren nada ni dan 500: mayúsculas, espacios, barras, inyección y repetidos', async () => {
    const carla = await m.sesion(CARLA);
    const raros = [
      BETO.id.toUpperCase(),
      `${BETO.id}%20`,
      `%20${BETO.id}`,
      `${BETO.id}%00`,
      `${BETO.id}%2F..%2F${CARLA.id}`,
      `${BETO.id},${CARLA.id}`,
      `${BETO.id}%27%20OR%20%271%27%3D%271`,
      "'%20OR%201%3D1%20--",
      '%25',
      '..%2F..%2Fsesion',
      'null',
      '00000000-0000-0000-0000-000000000000',
      BETO.id.replace(/-/g, ''),
      `{${BETO.id}}`,
    ];
    for (const id of raros) {
      for (const base of conId(id)) {
        const res = await m.pedir(base.metodo, base.ruta, { token: carla });
        expect([400, 404], `${base.nombre} con id «${id}»: ${res.status} ${res.texto}`).toContain(res.status);
        expect(res.texto).not.toContain(BETO.nombre);
        expect(res.texto).not.toContain(BETO.celular);
      }
    }
    // El id de Beto en la consulta o en el cuerpo con otro en la ruta, y al revés: no se mezclan. `cerrar-sesiones`
    // va al final porque, si Carla se llegara a cerrar su propia sesión, las siguientes ya no servirían.
    for (const accion of ['suspender', 'eliminar', 'enlace', 'cerrar-sesiones']) {
      const r1 = await m.pedir('POST', `/api/acceso/usuarios/${INEXISTENTE}/${accion}?id=${BETO.id}`, { token: carla, cuerpo: { id: BETO.id } });
      expect([400, 404], `${accion} con un id inexistente en la ruta y el de Beto fuera de ella: ${r1.status} ${r1.texto}`).toContain(r1.status);
      const r2 = await m.pedir('POST', `/api/acceso/usuarios/${BETO.id}/${accion}`, { token: carla, cuerpo: { id: CARLA.id } });
      expect([200, 400, 403, 404, 409], `${accion} con Beto en la ruta y Carla en el cuerpo: ${r2.status} ${r2.texto}`).toContain(r2.status);
      if (accion === 'suspender' || accion === 'eliminar') expect(r2.status).not.toBe(200);
    }
    const filas = await m.sql<{ id: string; estado: string; rol: string; tienda_id: string | null }>(
      'SELECT id, estado, rol, tienda_id FROM public.usuarios WHERE tienda_id = $1 ORDER BY id',
      [T1],
    );
    expect(filas.map((f) => [f.id, f.estado])).toEqual([[ANA.id, 'activo'], [BETO.id, 'activo']]);
    expect(await m.sesionesDe(BETO.id)).toBe(0);
    // La excepción es la fila de Carla, que ella sí puede tocar: sigue siendo T2 y su rol, pase lo que pase.
    const carlaFila = await m.sql<{ rol: string; tienda_id: string }>('SELECT rol, tienda_id FROM public.usuarios WHERE id = $1', [CARLA.id]);
    expect(carlaFila).toEqual([{ rol: 'dueno', tienda_id: T2 }]);
  });

  it('listar trae solo T2, la otra tienda no se ve ni por tiendaId ni por cabeceras; y crear con un celular ajeno no nombra a nadie', async () => {
    const carla = await m.sesion(CARLA);
    const lista = await m.get('/api/acceso/usuarios', carla);
    expect(lista.status, lista.texto).toBe(200);
    expect((lista.json?.usuarios as { id: string }[]).map((u) => u.id)).toEqual([CARLA.id]);
    for (const dato of [ANA.celular, BETO.celular, DANTE.celular, ANA.nombre, 'Florería', T1]) {
      expect(lista.texto, `la lista de Carla no debe contener «${dato}»`).not.toContain(dato);
    }
    const ajena = await m.get(`/api/acceso/usuarios?tiendaId=${T1}`, carla);
    expect(ajena.status, ajena.texto).toBe(403);
    expect(ajena.texto).not.toContain(ANA.celular);

    // CELULAR_EN_USO: igual para un celular de otra tienda que para uno de la propia, sin nombres ni ids.
    const deOtra = await m.post('/api/acceso/usuarios', { nombre: 'Gael Inventado', celular: BETO.celular, rol: 'vendedor' }, carla);
    const propio = await m.post('/api/acceso/usuarios', { nombre: 'Gael Inventado', celular: CARLA.celular, rol: 'vendedor' }, carla);
    for (const r of [deOtra, propio]) {
      expect(r.status, r.texto).toBe(409);
      expect(codigoDe(r)).toBe('CELULAR_EN_USO');
    }
    expect(deOtra.texto, 'el 409 de un celular ajeno no debe distinguirse del de uno propio').toBe(propio.texto);
    for (const dato of ['Florería', 'Beto', BETO.id, T1, 'vendedor']) expect(deOtra.texto).not.toContain(dato);
    // Con el celular de Ana, en cualquier formato.
    for (const celular of ['+51 987 654 321', '51-987-654-321', ' 987654321 ']) {
      const r = await m.post('/api/acceso/usuarios', { nombre: 'Gael Inventado', celular, rol: 'vendedor' }, carla);
      expect(r.status, `${celular}: ${r.texto}`).toBe(409);
      expect(r.texto).toBe(propio.texto);
    }
    expect(await m.sql("SELECT count(*)::int AS n FROM public.usuarios WHERE tienda_id = $1", [T2])).toEqual([{ n: 1 }]);
  });

  it('un dueño con la tienda suspendida no opera sobre nadie, y el administrador sí sigue viendo a T1', async () => {
    const dante = await m.sesion(DANTE);
    const ana = await m.sesion(ANA);
    await m.sql("UPDATE public.tiendas SET estado = 'suspendida' WHERE id = $1", [T1]);
    const antes = await m.instantanea();
    for (const r of conId(BETO.id)) {
      const res = await m.pedir(r.metodo, r.ruta, { token: ana });
      expect(res.status, `${r.nombre}: ${res.texto}`).toBe(401);
    }
    expect(await m.instantanea()).toBe(antes);
    const vista = await m.get(`/api/acceso/usuarios/${BETO.id}`, dante);
    expect(vista.status).toBe(200);
    expect(vista.json?.usuario?.estado).toBe('activo');
  });
});
