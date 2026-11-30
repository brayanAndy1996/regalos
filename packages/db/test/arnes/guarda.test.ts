// Spec 004 · Corrección de H-28 (A-12) · El arnés se niega a escribir fuera de la base de pruebas.
// Sin base: corre con `test`. Las URLs apuntan a un servidor inexistente (`.invalid`): si el arnés intentara
// conectar, el error sería ENOTFOUND y no `BaseNoEsDePruebas`, así que cada negativa prueba que no conectó.
// Datos inventados (Ley 29733): usuarios y claves de mentira.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BASE_DE_PRUEBAS, BaseNoEsDePruebas, USUARIOS_DE_PRUEBA, comprobarDestino } from './guarda.js';

const CLAVE = 'clave-inventada-h28';
const url = (usuario: string, base = 'regalos', extra = '') =>
  `postgres://${usuario}:${CLAVE}@base-inventada.invalid:5432/${base}${extra}`;

const BUENAS = {
  DATABASE_URL: url('regalos_app'),
  DATABASE_URL_COLA: url('regalos_cola'),
  DATABASE_URL_MIGRADOR: url('regalos_migrador'),
  DATABASE_URL_ADMIN: url('regalos'),
};

describe('guarda del arnés · comprobarDestino (sin conectar)', () => {
  it('la base y los usuarios esperados son los de dev:docker y CI 2', () => {
    expect(BASE_DE_PRUEBAS).toBe('regalos');
    expect(USUARIOS_DE_PRUEBA).toEqual({
      app: 'regalos_app',
      cola: 'regalos_cola',
      migrador: 'regalos_migrador',
      admin: 'regalos',
    });
  });

  it.each(['desarrollo', 'prueba'])('acepta la base de pruebas en %s', (entorno) => {
    expect(() => comprobarDestino('limpiar', entorno, url('regalos'), 'admin')).not.toThrow();
    expect(() => comprobarDestino('migrar', entorno, url('regalos_migrador'), 'migrador')).not.toThrow();
  });

  it.each(['produccion', 'PRUEBA', '', 'staging'])('se niega con ENTORNO=«%s» aunque la URL sea la de pruebas', (entorno) => {
    const intento = () => comprobarDestino('hacer TRUNCATE', entorno, url('regalos'), 'admin');
    expect(intento).toThrow(BaseNoEsDePruebas);
    expect(intento).toThrow(/me niego a hacer TRUNCATE: el entorno es/);
  });

  it.each([
    ['otra base en la ruta', url('regalos', 'regalos_produccion'), /la base es «regalos_produccion»/],
    ['base en mayúsculas', url('regalos', 'Regalos'), /la base es «Regalos»/],
    ['?database= que cambia la base', url('regalos', 'regalos', '?database=tienda_real'), /la base es «tienda_real»/],
    ['?dbname= que cambia la base', url('regalos', 'regalos', '?dbname=tienda_real'), /la base es «tienda_real»/],
    ['otro usuario', url('postgres'), /el usuario es «postgres»/],
    ['?user= que cambia el usuario', url('regalos', 'regalos', '?user=postgres'), /el usuario es «postgres»/],
    ['el usuario de la app como admin', url('regalos_app'), /el usuario es «regalos_app»/],
    ['URL inválida', 'no es una url', /la base es «»/],
  ])('se niega con %s', (_caso, destino, motivo) => {
    const intento = () => comprobarDestino('hacer TRUNCATE', 'prueba', destino, 'admin');
    expect(intento).toThrow(BaseNoEsDePruebas);
    expect(intento).toThrow(motivo);
  });

  it('sin base en la ruta Postgres usa el nombre del usuario: el migrador queda fuera', () => {
    expect(() => comprobarDestino('migrar', 'prueba', url('regalos_migrador', ''), 'migrador')).toThrow(
      /la base es «regalos_migrador»/,
    );
  });

  it('el mensaje es claro y nunca trae la contraseña', () => {
    let mensaje = '';
    try {
      comprobarDestino('hacer TRUNCATE', 'prueba', url('postgres', 'regalos_produccion'), 'admin');
    } catch (e) {
      mensaje = (e as Error).message;
    }
    expect(mensaje).toMatch(/^arnés: me niego a hacer TRUNCATE: la base es «regalos_produccion» en base-inventada\.invalid:5432/);
    expect(mensaje).toContain('ENTORNO=desarrollo o prueba');
    expect(mensaje).not.toContain(CLAVE);
  });
});

describe('guarda del arnés · las operaciones que escriben se niegan antes de conectar', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  /** Arnés recién importado (sin la configuración en caché) con estas variables. */
  async function arnesCon(variables: Record<string, string>) {
    vi.resetModules();
    for (const [nombre, valor] of Object.entries(variables)) vi.stubEnv(nombre, valor);
    return import('./index.js');
  }

  /**
   * Defensa en profundidad (H-28): con ENTORNO=produccion se niega la capa de configuración (`ErrorConfig`, que
   * nombra ENTORNO) o la del arnés (`BaseNoEsDePruebas`). Se compara por nombre porque `vi.resetModules()` deja
   * clases distintas. Cualquier otro error (p. ej. ENOTFOUND) significaría que intentó conectar y falla la prueba.
   */
  async function seNiega(intento: () => unknown): Promise<void> {
    const error = await Promise.resolve()
      .then(intento)
      .then(
        () => undefined,
        (e: unknown) => e,
      );
    expect(error, 'debió negarse antes de conectar').toBeInstanceOf(Error);
    const { name, message } = error as Error;
    expect(['ErrorConfig', 'BaseNoEsDePruebas']).toContain(name);
    if (name === 'ErrorConfig') expect(message).toMatch(/ENTORNO/);
    else expect(message).toMatch(/el entorno es «produccion»/);
    expect(message).not.toContain(CLAVE);
  }

  it('con ENTORNO=produccion, limpiar, limpiarBase, prepararBase, sembrar y aplicarNotasPrueba se niegan', async () => {
    const a = await arnesCon({ ENTORNO: 'produccion', ...BUENAS });
    const intentos = [
      () => a.limpiar(BUENAS.DATABASE_URL_ADMIN),
      () => a.limpiarBase(),
      () => a.prepararBase(),
      () => a.sembrar(BUENAS.DATABASE_URL_ADMIN),
      () => a.aplicarNotasPrueba(BUENAS.DATABASE_URL_MIGRADOR),
    ];
    for (const intento of intentos) await seNiega(intento);
  });

  it('con ENTORNO=produccion, configPruebas y hayBase se niegan', async () => {
    const a = await arnesCon({ ENTORNO: 'produccion', ...BUENAS });
    await seNiega(() => a.configPruebas());
    await seNiega(() => a.hayBase());
  });

  it('en `prueba` con la base de admin apuntando a otra base, limpiarBase se niega', async () => {
    const a = await arnesCon({ ENTORNO: 'prueba', ...BUENAS, DATABASE_URL_ADMIN: url('regalos', 'regalos_produccion') });
    await expect(a.limpiarBase()).rejects.toThrow(/me niego a hacer TRUNCATE de tiendas y notas_prueba: la base es «regalos_produccion»/);
  });

  it('en `prueba`, limpiar con la URL de otro usuario se niega', async () => {
    const a = await arnesCon({ ENTORNO: 'prueba', ...BUENAS });
    await expect(a.limpiar(BUENAS.DATABASE_URL)).rejects.toThrow(/el usuario es «regalos_app» en base-inventada\.invalid:5432, no «regalos»\./);
    await expect(a.aplicarNotasPrueba(BUENAS.DATABASE_URL_ADMIN)).rejects.toThrow(/el usuario es «regalos» en base-inventada\.invalid:5432, no «regalos_migrador»\./);
  });

  it('en `prueba` con la base correcta sí intenta conectar (la guarda no bloquea de más)', async () => {
    const a = await arnesCon({ ENTORNO: 'prueba', ...BUENAS });
    const fallo = await a.limpiar(BUENAS.DATABASE_URL_ADMIN).catch((e: unknown) => e);
    expect(fallo).not.toBeInstanceOf(a.BaseNoEsDePruebas);
    expect((fallo as { code?: string }).code).toMatch(/^(ENOTFOUND|EAI_AGAIN)$/);
  });
});
