// EO-6 · Concurrencia: cupo de RF-002, celular único y último administrador (spec 005, riesgo 4).
// Ver EO-6-cupo-celular-y-ultimo-administrador.md.
import { describe, expect, it } from 'vitest';
import { ANA, BETO, CARLA, CLAVE, DANTE, ELSA, T1, T2, codigoDe, usarMundo, type Respuesta } from './comun.js';

const m = usarMundo();

const estados = (rs: Respuesta[]): string => rs.map((r) => `${r.status}${codigoDe(r) ? `:${codigoDe(r)}` : ''}`).join(' ');

async function crearVendedor(token: string, celular: string, extra: Record<string, unknown> = {}): Promise<Respuesta> {
  return m.post('/api/acceso/usuarios', { nombre: 'Gael Inventado', celular, rol: 'vendedor', ...extra }, token);
}

describe('EO-6 · cupo de RF-002 con altas simultáneas', () => {
  it('doce altas simultáneas de vendedor en T2 (del dueño y del administrador): exactamente una entra y once son CUPO_DE_ROL_LLENO', async () => {
    const carla = await m.sesion(CARLA);
    const dante = await m.sesion(DANTE);
    const rs = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        i % 2 === 0
          ? crearVendedor(carla, `9876544${String(i).padStart(2, '0')}`)
          : crearVendedor(dante, `9876545${String(i).padStart(2, '0')}`, { tiendaId: T2 }),
      ),
    );
    expect(rs.filter((r) => r.status === 200), estados(rs)).toHaveLength(1);
    for (const r of rs.filter((r) => r.status !== 200)) {
      expect(r.status, r.texto).toBe(409);
      expect(codigoDe(r)).toBe('CUPO_DE_ROL_LLENO');
    }
    const filas = await m.sql<{ n: number }>("SELECT count(*)::int AS n FROM public.usuarios WHERE tienda_id = $1 AND rol = 'vendedor' AND estado <> 'eliminado'", [T2]);
    expect(filas[0]!.n, 'la base nunca tiene dos vendedores vivos en T2').toBe(1);
    expect(await m.sql('SELECT count(*)::int AS n FROM public.enlaces_acceso'), 'un solo alta, un solo enlace').toEqual([{ n: 1 }]);
  });

  it('el cupo sigue la vida del usuario: suspendido ocupa, eliminado libera, y reactivar no abre un segundo lugar', async () => {
    const ana = await m.sesion(ANA);
    const dante = await m.sesion(DANTE);
    // T1 ya tiene a Beto: ni un vendedor más ni un dueño más.
    expect((await crearVendedor(ana, '987654377')).status).toBe(409);
    expect(codigoDe(await crearVendedor(ana, '987654377'))).toBe('CUPO_DE_ROL_LLENO');
    const otroDueno = await m.post('/api/acceso/usuarios', { nombre: 'Hugo Inventado', celular: '987654378', rol: 'dueno', tiendaId: T1 }, dante);
    expect(codigoDe(otroDueno)).toBe('CUPO_DE_ROL_LLENO');

    expect((await m.post(`/api/acceso/usuarios/${BETO.id}/suspender`, undefined, ana)).status).toBe(200);
    expect(codigoDe(await crearVendedor(ana, '987654377')), 'un suspendido sigue ocupando el lugar').toBe('CUPO_DE_ROL_LLENO');

    expect((await m.post(`/api/acceso/usuarios/${BETO.id}/eliminar`, undefined, ana)).status).toBe(200);
    const libre = await crearVendedor(ana, '987654377');
    expect(libre.status, `un eliminado libera el lugar: ${libre.texto}`).toBe(200);
    const nuevoId = (libre.json?.usuario as { id: string }).id;

    // Ahora el eliminado ni vuelve ni cuenta: reactivarlo es 404 y el lugar sigue ocupado por el nuevo.
    expect((await m.post(`/api/acceso/usuarios/${BETO.id}/reactivar`, undefined, ana)).status).toBe(404);
    expect(codigoDe(await crearVendedor(ana, '987654379'))).toBe('CUPO_DE_ROL_LLENO');

    // Carreras: seis altas más y una eliminación del nuevo a la vez. Pase lo que pase, nunca hay dos vendedores vivos.
    const rs = await Promise.all([
      ...Array.from({ length: 6 }, (_, i) => crearVendedor(ana, `98765442${i}`)),
      m.post(`/api/acceso/usuarios/${nuevoId}/eliminar`, undefined, ana),
    ]);
    const vivos = await m.sql<{ n: number }>("SELECT count(*)::int AS n FROM public.usuarios WHERE tienda_id = $1 AND rol = 'vendedor' AND estado <> 'eliminado'", [T1]);
    expect(vivos[0]!.n, `estados: ${estados(rs)}`).toBeLessThanOrEqual(1);
    expect(rs.filter((r) => r.status === 200 && r.json?.usuario && (r.json.usuario as { rol?: string }).rol === 'vendedor' && (r.json.usuario as { id: string }).id !== nuevoId).length, estados(rs)).toBeLessThanOrEqual(1);
    for (const r of rs) expect([200, 409], `${r.status} ${r.texto}`).toContain(r.status);
  });

  it('suspender y reactivar a la vez no duplican nada ni dejan al usuario a medias', async () => {
    const ana = await m.sesion(ANA);
    const rs = await Promise.all([
      ...Array.from({ length: 5 }, () => m.post(`/api/acceso/usuarios/${BETO.id}/suspender`, undefined, ana)),
      ...Array.from({ length: 5 }, () => m.post(`/api/acceso/usuarios/${BETO.id}/reactivar`, undefined, ana)),
    ]);
    for (const r of rs) expect(r.status, r.texto).toBeLessThan(500);
    const [u] = await m.sql<{ estado: string }>('SELECT estado FROM public.usuarios WHERE id = $1', [BETO.id]);
    expect(['activo', 'suspendido']).toContain(u!.estado);
    // El estado final y las sesiones concuerdan: un suspendido no deja sesiones.
    if (u!.estado === 'suspendido') expect(await m.sesionesDe(BETO.id)).toBe(0);
    expect(await m.sql("SELECT count(*)::int AS n FROM public.usuarios WHERE tienda_id = $1 AND rol = 'vendedor'", [T1])).toEqual([{ n: 1 }]);
  });

  it('los roles de plataforma no tienen cupo: diez altas simultáneas de operadores y repartidores entran todas', async () => {
    const dante = await m.sesion(DANTE);
    const rs = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        m.post('/api/acceso/usuarios', { nombre: `Persona Inventada ${i}`, celular: `98765450${i}`, rol: i % 2 ? 'operador' : 'repartidor' }, dante),
      ),
    );
    expect(rs.filter((r) => r.status === 200), estados(rs)).toHaveLength(10);
    const filas = await m.sql<{ n: number }>("SELECT count(*)::int AS n FROM public.usuarios WHERE tienda_id IS NULL AND estado = 'activo'");
    expect(filas[0]!.n).toBe(3 + 10);
  });
});

describe('EO-6 · un celular, una cuenta', () => {
  it('el mismo celular pedido a la vez por dos tiendas distintas: uno entra y el otro es CELULAR_EN_USO sin nombrar a nadie', async () => {
    // Quitamos a Beto para que T1 tenga cupo; T2 ya lo tiene.
    const ana = await m.sesion(ANA);
    const carla = await m.sesion(CARLA);
    expect((await m.post(`/api/acceso/usuarios/${BETO.id}/eliminar`, undefined, ana)).status).toBe(200);
    for (let ronda = 0; ronda < 3; ronda++) {
      const celular = `98765460${ronda}`;
      const [a, b] = await Promise.all([crearVendedor(ana, celular), crearVendedor(carla, celular)]);
      const ok = [a, b].filter((r) => r.status === 200);
      expect(ok, `ronda ${ronda}: ${estados([a, b])}`).toHaveLength(1);
      const perdedora = [a, b].find((r) => r.status !== 200)!;
      expect(perdedora.status, perdedora.texto).toBe(409);
      expect(['CELULAR_EN_USO', 'CUPO_DE_ROL_LLENO']).toContain(codigoDe(perdedora));
      for (const dato of ['Florería', 'Peluches', 'Gael', ANA.nombre, CARLA.nombre, T1, T2, celular]) {
        expect(perdedora.texto, `el 409 no debe nombrar «${dato}»`).not.toContain(dato);
      }
      const filas = await m.sql<{ n: number }>("SELECT count(*)::int AS n FROM public.usuarios WHERE celular = $1 AND estado <> 'eliminado'", [`+51${celular}`]);
      expect(filas[0]!.n, `ronda ${ronda}: dos cuentas vivas con el mismo celular`).toBe(1);
      // Liberar para la siguiente ronda: quien entró, eliminado.
      const creado = (ok[0]!.json?.usuario as { id: string }).id;
      await m.sql("UPDATE public.usuarios SET estado = 'eliminado' WHERE id = $1", [creado]);
    }
  });

  it('el mismo celular en distintos formatos, a la vez y en la misma tienda: uno solo', async () => {
    const carla = await m.sesion(CARLA);
    await m.sql("UPDATE public.usuarios SET estado = 'eliminado' WHERE id = $1", [BETO.id]);
    const dante = await m.sesion(DANTE);
    const formatos = ['987654470', '+51987654470', '51 987-654-470', ' 987 654 470 '];
    const rs = await Promise.all([
      crearVendedor(carla, formatos[0]!),
      crearVendedor(dante, formatos[1]!, { tiendaId: T1 }),
      crearVendedor(dante, formatos[2]!, { tiendaId: T2 }),
      crearVendedor(carla, formatos[3]!),
    ]);
    expect(rs.filter((r) => r.status === 200), estados(rs)).toHaveLength(1);
    const filas = await m.sql<{ n: number }>("SELECT count(*)::int AS n FROM public.usuarios WHERE celular = '+51987654470' AND estado <> 'eliminado'");
    expect(filas[0]!.n).toBe(1);
  });

  it('el celular de un eliminado se puede volver a usar, el de un suspendido no', async () => {
    const dante = await m.sesion(DANTE);
    const ana = await m.sesion(ANA);
    expect((await m.post(`/api/acceso/usuarios/${BETO.id}/suspender`, undefined, ana)).status).toBe(200);
    const conSuspendido = await m.post('/api/acceso/usuarios', { nombre: 'Gael Inventado', celular: BETO.celular, rol: 'operador' }, dante);
    expect(conSuspendido.status, conSuspendido.texto).toBe(409);
    expect(codigoDe(conSuspendido)).toBe('CELULAR_EN_USO');
    expect((await m.post(`/api/acceso/usuarios/${BETO.id}/eliminar`, undefined, ana)).status).toBe(200);
    const conEliminado = await m.post('/api/acceso/usuarios', { nombre: 'Gael Inventado', celular: BETO.celular, rol: 'operador' }, dante);
    expect(conEliminado.status, conEliminado.texto).toBe(200);
    // El nuevo no hereda nada del eliminado: sin contraseña y sin sesiones; el eliminado no vuelve con la suya.
    expect(conEliminado.json?.usuario).toMatchObject({ rol: 'operador', tiendaId: null, tieneContrasena: false });
    await m.limpiarIntentos();
    expect((await m.ingresarSinLimpiar(BETO.celular, CLAVE)).status).toBe(401);
  });
});

describe('EO-6 · el último administrador', () => {
  it('dos administradores que se suspenden entre sí a la vez: nunca quedan los dos suspendidos', async () => {
    // Un segundo administrador, con contraseña, sembrado como admin de base.
    const gina = '0192f0a0-0000-7000-8000-000000000107';
    const GINA = { id: gina, nombre: 'Gina Inventada', rol: 'administrador', tiendaId: null, celular: '987654327' } as const;
    const [hash] = await m.sql<{ h: string }>('SELECT hash_contrasena AS h FROM public.usuarios WHERE id = $1', [DANTE.id]);
    await m.sql(
      "INSERT INTO public.usuarios (id, tienda_id, rol, nombre, celular, hash_contrasena, estado, creado_en, actualizado_en) VALUES ($1, NULL, 'administrador', 'Gina Inventada', '+51987654327', $2, 'activo', $3, $3)",
      [gina, hash!.h, m.reloj.ahora()],
    );
    for (let ronda = 0; ronda < 5; ronda++) {
      // Un suspendido pierde sus sesiones: cada ronda entra de nuevo.
      const dante = await m.sesion(DANTE);
      const ginaToken = await m.sesion(GINA);
      const [a, b] = await Promise.all([
        m.post(`/api/acceso/usuarios/${gina}/suspender`, undefined, dante),
        m.post(`/api/acceso/usuarios/${DANTE.id}/suspender`, undefined, ginaToken),
      ]);
      const activos = await m.sql<{ n: number }>("SELECT count(*)::int AS n FROM public.usuarios WHERE rol = 'administrador' AND estado = 'activo'");
      expect(activos[0]!.n, `ronda ${ronda}: ${a.status} ${a.texto} · ${b.status} ${b.texto}`).toBeGreaterThanOrEqual(1);
      for (const r of [a, b]) {
        expect([200, 401, 409], `${r.status} ${r.texto}`).toContain(r.status);
        if (r.status === 409) expect(codigoDe(r)).toBe('ULTIMO_ADMINISTRADOR');
      }
      // Reponer: el sobreviviente reactiva al otro.
      await m.sql("UPDATE public.usuarios SET estado = 'activo' WHERE rol = 'administrador'");
    }
    // Lo mismo con eliminar, que no se puede reponer: tras la carrera queda uno activo.
    const dante = await m.sesion(DANTE);
    const ginaToken = await m.sesion(GINA);
    const [a, b] = await Promise.all([
      m.post(`/api/acceso/usuarios/${gina}/eliminar`, undefined, dante),
      m.post(`/api/acceso/usuarios/${DANTE.id}/eliminar`, undefined, ginaToken),
    ]);
    const activos = await m.sql<{ n: number }>("SELECT count(*)::int AS n FROM public.usuarios WHERE rol = 'administrador' AND estado = 'activo'");
    expect(activos[0]!.n, `${a.status} ${a.texto} · ${b.status} ${b.texto}`).toBe(1);
  });

  it('con un solo administrador, ni un operador ni él mismo lo suspenden o eliminan: el único queda', async () => {
    const dante = await m.sesion(DANTE);
    // Elsa es operador: no administra. El único administrador no puede con sí mismo (403 o 409) y nadie más puede.
    const elsa = await m.sesion(ELSA);
    const r = await m.post(`/api/acceso/usuarios/${DANTE.id}/suspender`, undefined, elsa);
    expect(r.status).toBe(403);
    const propia = await m.post(`/api/acceso/usuarios/${DANTE.id}/eliminar`, undefined, dante);
    expect([403, 409]).toContain(propia.status);
    const [u] = await m.sql<{ estado: string }>('SELECT estado FROM public.usuarios WHERE id = $1', [DANTE.id]);
    expect(u!.estado).toBe('activo');
  });
});
