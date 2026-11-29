import { dentroDe, rutaDe } from '../util.mjs';

// ADR 0016 · Dinero: sin flotantes ni aritmética suelta fuera de `packages/dominio/src/dinero/`.
const PERMITIDO = ['packages/dominio/src/dinero'];
const PROHIBIDAS = new Set(['parseFloat', 'toFixed']);
const ES_DINERO = /(centimos|puntosbasicos|pb)$/i;

function nombre(n) {
  if (n.type === 'Identifier') return n.name;
  if (n.type === 'MemberExpression' && !n.computed && n.property.type === 'Identifier') return n.property.name;
  if (n.type === 'CallExpression') return nombre(n.callee);
  if (n.type === 'TSNonNullExpression' || n.type === 'TSAsExpression') return nombre(n.expression);
  return undefined;
}

export default {
  meta: {
    type: 'problem',
    docs: { description: 'Prohíbe flotantes y aritmética suelta sobre dinero (Centimos) fuera de dominio/dinero.' },
    schema: [],
    messages: {
      flotante: 'Prohibido `{{que}}` con dinero: usa `packages/dominio/src/dinero` (enteros en céntimos).',
      marca: 'Prohibido forzar el tipo de marca `{{tipo}}`: créalo con `centimos(n)` / `puntosBasicos(n)`.',
      aritmetica: 'Prohibido `{{op}}` sobre `{{nombre}}` fuera de dominio/dinero: usa `sumar`, `restar`, `porCantidad`, `descuentoPorcentual` o `comision`.',
    },
  },
  create(context) {
    if (dentroDe(rutaDe(context), PERMITIDO)) return {};
    const marca = (node, tipoNode) => {
      const t = tipoNode?.type === 'TSTypeReference' && tipoNode.typeName.type === 'Identifier' ? tipoNode.typeName.name : undefined;
      if (t === 'Centimos' || t === 'PuntosBasicos') context.report({ node, messageId: 'marca', data: { tipo: t } });
    };
    const operacion = (node, op, izq, der) => {
      for (const lado of [izq, der]) {
        const n = nombre(lado);
        if (n && ES_DINERO.test(n)) return context.report({ node, messageId: 'aritmetica', data: { op, nombre: n } });
      }
    };
    return {
      CallExpression(node) {
        const n = nombre(node.callee);
        if (n && PROHIBIDAS.has(n)) context.report({ node, messageId: 'flotante', data: { que: n } });
      },
      TSAsExpression: (node) => marca(node, node.typeAnnotation),
      TSTypeAssertion: (node) => marca(node, node.typeAnnotation),
      BinaryExpression(node) {
        if (['*', '/', '%', '**'].includes(node.operator)) operacion(node, node.operator, node.left, node.right);
      },
      AssignmentExpression(node) {
        if (['*=', '/=', '%=', '**='].includes(node.operator)) operacion(node, node.operator, node.left, node.right);
      },
    };
  },
};
