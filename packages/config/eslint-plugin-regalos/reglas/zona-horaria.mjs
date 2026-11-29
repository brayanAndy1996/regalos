import { dentroDe, rutaDe } from '../util.mjs';

// ADR 0016 · Tiempo: la hora actual llega por `Reloj` y America/Lima se evalúa en un solo módulo.
const ADAPTADOR_RELOJ = ['packages/dominio/src/tiempo/reloj.ts', 'packages/dominio/src/tiempo'];
const MODULO_TIEMPO = ['packages/dominio/src/tiempo'];
const HORA_LOCAL = new Set([
  'getHours', 'getMinutes', 'getSeconds', 'getMilliseconds', 'getDate', 'getDay', 'getMonth', 'getFullYear', 'getYear',
  'setHours', 'setMinutes', 'setSeconds', 'setMilliseconds', 'setDate', 'setMonth', 'setFullYear', 'setYear',
  'toLocaleString', 'toLocaleDateString', 'toLocaleTimeString', 'getTimezoneOffset', 'toDateString', 'toTimeString',
]);

export default {
  meta: {
    type: 'problem',
    docs: { description: 'Prohíbe new Date()/Date.now() fuera del reloj y métodos de hora local fuera de dominio/tiempo.' },
    schema: [],
    messages: {
      ahora: 'Prohibido `{{que}}`: la hora actual llega por el puerto `Reloj`.',
      local: 'Prohibido `.{{metodo}}()`: usa UTC (`getUTC*`) o el módulo `packages/dominio/src/tiempo` para America/Lima.',
    },
  },
  create(context) {
    const ruta = rutaDe(context);
    const enReloj = dentroDe(ruta, ADAPTADOR_RELOJ);
    const enTiempo = dentroDe(ruta, MODULO_TIEMPO);
    return {
      NewExpression(node) {
        if (!enReloj && node.callee.type === 'Identifier' && node.callee.name === 'Date' && node.arguments.length === 0) {
          context.report({ node, messageId: 'ahora', data: { que: 'new Date()' } });
        }
      },
      CallExpression(node) {
        const c = node.callee;
        if (c.type !== 'MemberExpression' || c.computed || c.property.type !== 'Identifier') return;
        if (!enReloj && c.object.type === 'Identifier' && c.object.name === 'Date' && c.property.name === 'now') {
          context.report({ node, messageId: 'ahora', data: { que: 'Date.now()' } });
        }
        if (!enTiempo && HORA_LOCAL.has(c.property.name) && !(c.object.type === 'Identifier' && c.object.name === 'Date')) {
          context.report({ node, messageId: 'local', data: { metodo: c.property.name } });
        }
      },
    };
  },
};
