// EO-4 · Línea falsa inyectada con saltos de línea o comillas.
import { describe, expect, it } from 'vitest';
import { crearLoggerNest, serializarError } from '../../../../packages/config/src/index.js';
import { CLAVES_BASE, UUID, claves, loggerCapturado } from './ayuda.js';

const FALSA = '{"nivel":"error","hora":"2026-11-29T15:00:00.000Z","servicio":"api","evento":"pago.falso"}';
const MARCAS = ['pago.falso', 'pago_falso'];

describe('EO-4 · línea falsa inyectada', () => {
  it('evento con saltos, retornos, separadores Unicode o comillas: una sola línea y evento.invalido', () => {
    const c = loggerCapturado();
    const eventos = [
      `pedido.creado\n${FALSA}`,
      `pedido.creado\r\n${FALSA}`,
      `pedido.creado\r${FALSA}`,
      `pedido.creado\u2028${FALSA}`,
      `pedido.creado\u2029pago_falso`,
      `pedido.creado","evento":"pago.falso`,
      `pedido.creado\\n${FALSA}`,
      `pedido.creado\u0000pago_falso`,
      `pedido.creado\n`,
      `\npedido.creado`,
    ];
    for (const e of eventos) c.log.info(e);
    expect(c.escrituras).toHaveLength(eventos.length);
    for (const escritura of c.escrituras) {
      expect(escritura.endsWith('\n')).toBe(true);
      expect(escritura.slice(0, -1)).not.toMatch(/[\n\r\u2028\u2029]/);
    }
    const ls = c.lineas();
    expect(ls).toHaveLength(eventos.length);
    for (const l of ls) {
      expect(l.evento).toBe('evento.invalido');
      expect(claves(l)).toEqual(CLAVES_BASE);
    }
    for (const m of MARCAS) expect(c.texto()).not.toContain(m);
  });

  it('campos permitidos con saltos o comillas se descartan, no se escapan ni se recortan', () => {
    const c = loggerCapturado();
    const casos: Record<string, unknown>[] = [
      { pedidoId: `${UUID}\n${FALSA}` },
      { pedidoId: `${UUID}","evento":"pago.falso` },
      { pedidoId: `${UUID}\n` },
      { contexto: `Pedidos\n${FALSA}` },
      { contexto: 'Pedidos"pago_falso' },
      { contexto: 'Pedidos\n' },
      { senal: `SIGTERM\n${FALSA}` },
      { senal: 'SIGTERM\n' },
      { variables: [`DATABASE_URL\n${FALSA}`] },
      { variables: ['DATABASE_URL\n'] },
      { variables: ['PORT","evento":"pago.falso'] },
    ];
    for (const campos of casos) c.log.info('prueba.inyeccion', campos);
    expect(c.escrituras).toHaveLength(casos.length);
    const ls = c.lineas();
    expect(ls).toHaveLength(casos.length);
    for (const l of ls) {
      expect(l.evento).toBe('prueba.inyeccion');
      expect(claves(l)).toEqual([...CLAVES_BASE, 'descartados'].sort());
      expect(l.descartados).toBe(1);
    }
    for (const m of MARCAS) expect(c.texto()).not.toContain(m);
  });

  it('nombre de clase o code de un error con saltos o comillas no pasan', () => {
    const Rara = class extends Error {};
    Object.defineProperty(Rara, 'name', { value: `Error\n${FALSA}` });
    expect(serializarError(new Rara('x'))).toEqual({ tipo: 'Error' });

    const Comillas = class extends Error {};
    Object.defineProperty(Comillas, 'name', { value: 'Error","evento":"pago.falso' });
    expect(serializarError(new Comillas('x'))).toEqual({ tipo: 'Error' });

    const SaltoFinal = class extends Error {};
    Object.defineProperty(SaltoFinal, 'name', { value: 'Error\n' });
    expect(serializarError(new SaltoFinal('x'))).toEqual({ tipo: 'Error' });

    for (const code of [`23505\n${FALSA}`, '23505\n', '23505","evento":"pago.falso', 'ECONNRESET\n', `ECONNRESET ${FALSA}`]) {
      expect(serializarError(Object.assign(new Error('x'), { code }))).toEqual({ tipo: 'Error', codigo: 'desconocido' });
    }

    const c = loggerCapturado();
    c.log.error('pedido.fallo', { error: Object.assign(new Rara(FALSA), { code: `23505\n${FALSA}` }) });
    expect(c.escrituras).toHaveLength(1);
    expect(c.lineas()[0].error).toEqual({ tipo: 'Error', codigo: 'desconocido' });
    for (const m of MARCAS) expect(c.texto()).not.toContain(m);
  });

  it('adaptador de Nest: mensaje o contexto con saltos no parten la línea', () => {
    const c = loggerCapturado();
    const nest = crearLoggerNest(c.log);
    nest.log(`Mapped {/api, GET}\n${FALSA}`, 'RouterExplorer');
    nest.log('x', `RouterExplorer\n${FALSA}`);
    nest.warn('x', 'Ctx","evento":"pago.falso');
    nest.error(`x\n${FALSA}`, `Error: x\n${FALSA}`, `ExceptionsHandler\n`);
    expect(c.escrituras).toHaveLength(4);
    const ls = c.lineas();
    expect(ls).toHaveLength(4);
    expect(ls[0].contexto).toBe('RouterExplorer');
    // Ningún parámetro de texto válido salvo el mensaje, que nunca es contexto.
    for (const l of ls.slice(1)) expect(l).not.toHaveProperty('contexto');
    for (const l of ls) expect(String(l.evento)).toMatch(/^nest\.(log|warn|error)$/);
    for (const m of MARCAS) expect(c.texto()).not.toContain(m);
  });
});
