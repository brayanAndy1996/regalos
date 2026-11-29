import { dentroDe, rutaDe } from '../util.mjs';

// ADR 0016 · Secretos: solo `packages/config` lee variables de entorno (las valida con zod).
const PERMITIDO = ['packages/config'];

export default {
  meta: {
    type: 'problem',
    docs: { description: 'Prohíbe process.env fuera de packages/config.' },
    schema: [],
    messages: { env: 'Prohibido `process.env` fuera de packages/config: lee la configuración validada desde `@regalos/config`.' },
  },
  create(context) {
    if (dentroDe(rutaDe(context), PERMITIDO)) return {};
    return {
      MemberExpression(node) {
        const o = node.object;
        if (o.type === 'Identifier' && o.name === 'process' && !node.computed && node.property.name === 'env') {
          context.report({ node, messageId: 'env' });
        }
      },
    };
  },
};
