// EO-1 · Dato personal en un log: campo no permitido, anidado, dentro de `evento` o de un `*Id`.
import { describe, expect, it } from 'vitest';
import {
  CELULAR,
  CLAVES_BASE,
  DEDICATORIA,
  DIRECCION,
  HORA,
  UUID,
  claves,
  loggerCapturado,
  sinDatos,
} from './ayuda.js';

describe('EO-1 · dato personal en un log', () => {
  it('campos no permitidos, anidados y con nombres que pino trata aparte se descartan y cuentan', () => {
    const c = loggerCapturado();
    c.log.info('pedido.creado', {
      pedidoId: UUID,
      cliente: { celular: CELULAR, direccion: DIRECCION },
      lineas: [{ dedicatoria: DEDICATORIA }],
      celular: CELULAR,
      msg: CELULAR,
      message: DIRECCION,
      nombre: DEDICATORIA,
      duracionMs: 12,
    });
    const [l, ...resto] = c.lineas();
    expect(resto).toEqual([]);
    expect(claves(l)).toEqual([...CLAVES_BASE, 'descartados', 'duracionMs', 'pedidoId'].sort());
    expect(l.descartados).toBe(6);
    expect(l.pedidoId).toBe(UUID);
    sinDatos(c.texto());
  });

  it('nivel, hora, servicio, evento y descartados dentro de campos no pisan los reales', () => {
    const c = loggerCapturado('worker');
    c.log.info('pedido.creado', {
      nivel: CELULAR,
      hora: DIRECCION,
      servicio: DEDICATORIA,
      evento: 'pago.aprobado',
      descartados: 987654321,
    });
    const [l] = c.lineas();
    expect(l.nivel).not.toBe(CELULAR);
    expect(l.hora).toBe(HORA);
    expect(l.servicio).toBe('worker');
    expect(l.evento).toBe('pedido.creado');
    expect(l.descartados).toBe(5);
    expect(c.texto()).not.toContain('pago.aprobado');
    sinDatos(c.texto());
  });

  it('un *Id que no es UUID (o una clave que no es *Id) se descarta, aunque empiece con un UUID', () => {
    const c = loggerCapturado();
    c.log.info('pedido.creado', {
      clienteId: CELULAR,
      tiendaId: DIRECCION,
      pedidoId: `${UUID} ${CELULAR}`,
      lineaId: `${UUID}\n${CELULAR}`,
      productoId: Number(CELULAR),
      comboId: [UUID, CELULAR],
      envioId: { id: UUID, celular: CELULAR },
      id: UUID,
      ID: UUID,
    });
    const [l] = c.lineas();
    expect(claves(l)).toEqual([...CLAVES_BASE, 'descartados'].sort());
    expect(l.descartados).toBe(9);
    sinDatos(c.texto());
  });

  it('un evento con datos personales sale como evento.invalido y el texto original no aparece', () => {
    const c = loggerCapturado();
    const eventos = [
      DIRECCION,
      DEDICATORIA,
      `celular: ${CELULAR}`,
      `pedido.creado ${CELULAR}`,
      `pedido.creado.${DIRECCION}`,
      `Pedido.${CELULAR}`,
      // P8: sin dígitos en evento, aunque el resto tenga forma válida.
      `pedido.${CELULAR}`,
      `pedido_${CELULAR}`,
      CELULAR,
      `cliente.${CELULAR}.creado`,
      `pedido.creado.${CELULAR.slice(0, 3)}_${CELULAR.slice(3)}`,
    ];
    for (const e of eventos) c.log.warn(e);
    const ls = c.lineas();
    expect(ls).toHaveLength(eventos.length);
    for (const l of ls) {
      expect(l.evento).toBe('evento.invalido');
      expect(claves(l)).toEqual(CLAVES_BASE);
    }
    sinDatos(c.texto());
  });

  it('cada campo permitido con un valor que no cumple su validación se descarta', () => {
    const c = loggerCapturado();
    const casos: Record<string, unknown>[] = [
      { contexto: DEDICATORIA },
      { contexto: `Cliente ${CELULAR}` },
      { senal: CELULAR },
      { senal: `SIGTERM ${DIRECCION}` },
      { codigoHttp: CELULAR },
      { codigoHttp: Number(CELULAR) },
      { puerto: DIRECCION },
      { puerto: Number(CELULAR) },
      { duracionMs: CELULAR },
      { duracionMs: -Number(CELULAR) },
      { duracionMs: 12.987654321 },
      { variables: [DIRECCION] },
      { variables: ['DATABASE_URL', DEDICATORIA] },
      { variables: `DATABASE_URL ${CELULAR}` },
      { variables: [{ nombre: CELULAR }] },
    ];
    for (const campos of casos) c.log.info('prueba.campo', campos);
    const ls = c.lineas();
    expect(ls).toHaveLength(casos.length);
    for (const l of ls) {
      expect(claves(l)).toEqual([...CLAVES_BASE, 'descartados'].sort());
      expect(l.descartados).toBe(1);
    }
    sinDatos(c.texto());
  });

  it('error con un objeto que no es Error sale solo con tipo, sin sus propiedades', () => {
    const c = loggerCapturado();
    c.log.error('pedido.fallo', { error: { message: CELULAR, detail: DIRECCION, dedicatoria: DEDICATORIA } });
    const [l] = c.lineas();
    expect(l.error).toEqual({ tipo: 'NoError' });
    sinDatos(c.texto());
  });

  it('propiedades heredadas, no enumerables, toJSON o valueOf no sacan datos', () => {
    const c = loggerCapturado();
    const heredado = Object.create({ celular: CELULAR, direccion: DIRECCION }) as Record<string, unknown>;
    heredado.pedidoId = UUID;
    Object.defineProperty(heredado, 'dedicatoria', { value: DEDICATORIA, enumerable: false });
    c.log.info('pedido.creado', heredado);

    c.log.info('pedido.creado', {
      pedidoId: UUID,
      toJSON: () => ({ celular: CELULAR }),
    });
    c.log.info('pedido.creado', {
      duracionMs: { valueOf: () => 12, toString: () => CELULAR, toJSON: () => CELULAR },
      pedidoId: { toString: () => UUID, toJSON: () => DIRECCION },
      contexto: { toJSON: () => 'Pedidos', celular: CELULAR },
    });
    const ls = c.lineas();
    expect(ls).toHaveLength(3);
    expect(ls[0].pedidoId).toBe(UUID);
    expect(ls[2].descartados).toBe(3);
    sinDatos(c.texto());
  });
});
