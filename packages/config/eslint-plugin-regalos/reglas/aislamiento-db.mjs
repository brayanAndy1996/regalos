import { dentroDe, fuenteDe, rutaDe } from '../util.mjs';

// ADR 0008 / 0016 / 0019 · Aislamiento: la conexión y el esquema crudo solo existen dentro de `packages/db`;
// el resto usa los envoltorios `enTienda`, `enPublico` y `enPlataforma`.
// Spec 004: el constructor de `ContextoTienda` (`crearContextoTienda`) solo se importa en `packages/db`, en pruebas
// (`tests/**` y `**/test/**`) y en `apps/api/src/acceso` (guard de 005); `enPlataforma`, en la lista cerrada.
// Ambos se revisan también por espacio de nombres (`import * as db` → `db.crearContextoTienda`), desestructuración
// e `import()` dinámico, y por los caminos que llevan el módulo a otro nombre (spec 004, A-11): el módulo dinámico
// guardado (`const m = await import(…)`, `.then((m) => …)`), un alias (`const otro = db`) y la clave con plantilla
// (`db[\`enPlataforma\`]`). Una clave calculada (`db[nombre]`) puede ser cualquiera: se revisa como las dos.
const DENTRO_DE_DB = ['packages/db'];
// `pgTable` solo se llama en la casa de `tablaDeTienda` y `tablaGlobal`.
const CASA_DE_PGTABLE = 'packages/db/src/tablas.ts';
const CONTEXTO_TIENDA_AUTORIZADAS = ['apps/api/src/acceso'];
const CONEXION = new Set(['obtenerDb', 'obtenerPool', 'cerrarDb', 'urlBase']);
const PAQUETES_CLIENTE = /^(pg|postgres|drizzle-orm\/(node-postgres|postgres-js|pg-core|pglite)|@neondatabase\/serverless)(\/|$)/;
const PAQUETE_DB = /^@regalos\/db(\/|$)/;
const CONSTRUCTOR_TIENDA = 'crearContextoTienda';
const PLATAFORMA = 'enPlataforma';

/** ¿Es un archivo de pruebas? `tests/**` o cualquier carpeta `test/`. */
function esPrueba(ruta) {
  return ruta.startsWith('tests/') || ruta.startsWith('test/') || ruta.includes('/test/');
}

function nombreDe(nodo) {
  if (!nodo) return undefined;
  if (nodo.type === 'Identifier') return nodo.name;
  if (nodo.type === 'Literal' && typeof nodo.value === 'string') return nodo.value;
  return undefined;
}

/** Texto de una plantilla sin `${…}` (`\`enPlataforma\``); `undefined` si tiene expresiones. */
function textoDePlantilla(nodo) {
  if (nodo?.type !== 'TemplateLiteral' || nodo.expressions.length > 0) return undefined;
  return nodo.quasis.map((q) => q.value.cooked ?? '').join('');
}

/** Nombre de la propiedad en `obj.x`, `obj['x']` u `obj[\`x\`]`; `undefined` si la clave se calcula. */
function propiedadDe(miembro) {
  if (!miembro.computed) return nombreDe(miembro.property);
  const p = miembro.property;
  if (p.type === 'Literal' && typeof p.value === 'string') return p.value;
  return textoDePlantilla(p);
}

/** ¿La clave de `obj[clave]` es calculada (ni identificador, ni literal, ni plantilla fija)? */
function claveCalculada(miembro) {
  return miembro.computed && propiedadDe(miembro) === undefined;
}

/** ¿El nodo es `import('@regalos/db')` o `await import('@regalos/db')`? */
function esImportDinamicoDeDb(nodo) {
  const n = nodo?.type === 'AwaitExpression' ? nodo.argument : nodo;
  if (n?.type !== 'ImportExpression') return false;
  const fuente = fuenteDe(n);
  return Boolean(fuente && PAQUETE_DB.test(fuente));
}

export default {
  meta: {
    type: 'problem',
    docs: {
      description:
        'La conexión a la base solo se importa dentro de packages/db; `pgTable` directo prohibido; `enPlataforma` y el constructor de `ContextoTienda` con lista cerrada.',
    },
    schema: [
      {
        type: 'object',
        properties: { carpetasEnPlataforma: { type: 'array', items: { type: 'string' } } },
        additionalProperties: false,
      },
    ],
    messages: {
      cliente: 'Prohibido importar `{{fuente}}` fuera de packages/db: toda consulta va dentro de `enTienda`, `enPublico` o `enPlataforma`.',
      conexion: 'Prohibido importar `{{nombre}}` fuera de packages/db: la conexión sin envoltorio no se usa; usa `enTienda`, `enPublico` o `enPlataforma`.',
      pgTable: 'Prohibido `pgTable` directo: usa `tablaDeTienda` o `tablaGlobal`.',
      plataforma: '`enPlataforma` solo se usa en carpetas autorizadas ({{lista}}).',
      contextoTienda:
        '`crearContextoTienda` solo se usa en packages/db, en pruebas y en apps/api/src/acceso (guard): el resto recibe un `ContextoTienda` ya construido.',
    },
  },
  defaultOptions: [],
  create(context) {
    const ruta = rutaDe(context);
    const opciones = context.options[0] ?? {};
    const autorizadas = [...DENTRO_DE_DB, ...(opciones.carpetasEnPlataforma ?? ['packages/aplicacion/src/plataforma'])];
    const enDb = dentroDe(ruta, DENTRO_DE_DB);
    const pgTablePermitido = ruta === CASA_DE_PGTABLE;
    const constructorPermitido = enDb || esPrueba(ruta) || dentroDe(ruta, CONTEXTO_TIENDA_AUTORIZADAS);
    const plataformaPermitida = dentroDe(ruta, autorizadas);
    /** Nombres locales de `import * as x from '@regalos/db'`. */
    const espacios = new Set();

    /** ¿El nodo es el módulo `@regalos/db` entero: un espacio de nombres, su alias o `import()`/`await import()`? */
    const esModuloDb = (nodo) => {
      if (!nodo) return false;
      if (nodo.type === 'Identifier') return espacios.has(nodo.name);
      if (nodo.type === 'AwaitExpression' && nodo.argument?.type === 'Identifier') return espacios.has(nodo.argument.name);
      if (nodo.type === 'TSAsExpression' || nodo.type === 'TSNonNullExpression' || nodo.type === 'TSSatisfiesExpression') {
        return esModuloDb(nodo.expression);
      }
      return esImportDinamicoDeDb(nodo);
    };

    /** Reporta si `nombre` es un valor de `@regalos/db` que este archivo no puede usar. */
    const vigilar = (node, nombre) => {
      if (nombre === CONSTRUCTOR_TIENDA && !constructorPermitido) context.report({ node, messageId: 'contextoTienda' });
      if (nombre === PLATAFORMA && !plataformaPermitida) {
        context.report({ node, messageId: 'plataforma', data: { lista: autorizadas.join(', ') } });
      }
    };

    const revisar = (node) => {
      const fuente = fuenteDe(node);
      if (!fuente) return;
      if (!enDb && PAQUETES_CLIENTE.test(fuente)) context.report({ node, messageId: 'cliente', data: { fuente } });
      if (!enDb && /^(\.{1,2}\/).*\/db\/src\/conexion(\.js)?$/.test(fuente)) {
        context.report({ node, messageId: 'cliente', data: { fuente } });
      }
      if (!PAQUETE_DB.test(fuente) || !node.specifiers) return;
      const soloTipos = node.importKind === 'type' || node.exportKind === 'type';
      for (const s of node.specifiers) {
        if (s.type === 'ImportNamespaceSpecifier') {
          espacios.add(s.local.name);
          continue;
        }
        const n = nombreDe(s.imported) ?? nombreDe(s.local);
        if (!n) continue;
        if (!enDb && CONEXION.has(n)) context.report({ node: s, messageId: 'conexion', data: { nombre: n } });
        if (!soloTipos && s.importKind !== 'type' && s.exportKind !== 'type') vigilar(s, n);
      }
    };

    /** `{ crearContextoTienda, enPlataforma: p }` tomado del módulo: revisa cada propiedad. */
    const revisarPatron = (patron) => {
      for (const p of patron.properties) {
        if (p.type !== 'Property') continue;
        const miembro = { computed: p.computed, property: p.key };
        if (claveCalculada(miembro)) {
          vigilar(p, CONSTRUCTOR_TIENDA);
          vigilar(p, PLATAFORMA);
        } else vigilar(p, propiedadDe(miembro));
      }
    };

    /**
     * `const { crearContextoTienda } = db` o `= await import('@regalos/db')`; y `const m = await import(…)` u
     * `const otro = db`, que dejan el módulo con otro nombre.
     */
    const revisarDesestructuracion = (node) => {
      if (!node.init || !esModuloDb(node.init)) return;
      if (node.id?.type === 'ObjectPattern') revisarPatron(node.id);
      else if (node.id?.type === 'Identifier') espacios.add(node.id.name);
    };

    /** `import('@regalos/db').then((m) => …)` o `.then(({ enPlataforma }) => …)`. */
    const revisarThen = (node) => {
      const callee = node.callee;
      if (callee.type !== 'MemberExpression' || propiedadDe(callee) !== 'then' || !esImportDinamicoDeDb(callee.object)) return;
      const fn = node.arguments[0];
      if (fn?.type !== 'ArrowFunctionExpression' && fn?.type !== 'FunctionExpression') return;
      const param = fn.params[0];
      if (param?.type === 'Identifier') espacios.add(param.name);
      else if (param?.type === 'ObjectPattern') revisarPatron(param);
    };

    return {
      ImportDeclaration: revisar,
      ImportExpression: revisar,
      ExportNamedDeclaration: (n) => n.source && revisar(n),
      ExportAllDeclaration(node) {
        revisar(node);
        // `export * from '@regalos/db'` reexporta el constructor y `enPlataforma` con otro nombre de paquete.
        const fuente = fuenteDe(node);
        if (fuente && PAQUETE_DB.test(fuente)) {
          vigilar(node, CONSTRUCTOR_TIENDA);
          vigilar(node, PLATAFORMA);
        }
      },
      VariableDeclarator: revisarDesestructuracion,
      // `otro = db` o `otro = await import('@regalos/db')`: el alias se vigila igual.
      AssignmentExpression(node) {
        if (node.left.type === 'Identifier' && esModuloDb(node.right)) espacios.add(node.left.name);
        if (node.left.type === 'ObjectPattern' && esModuloDb(node.right)) revisarPatron(node.left);
      },
      MemberExpression(node) {
        if (!esModuloDb(node.object)) return;
        if (claveCalculada(node)) {
          vigilar(node, CONSTRUCTOR_TIENDA);
          vigilar(node, PLATAFORMA);
        } else vigilar(node, propiedadDe(node));
      },
      CallExpression(node) {
        revisarThen(node);
        if (node.callee.type === 'Identifier' && node.callee.name === 'pgTable' && !pgTablePermitido) {
          context.report({ node, messageId: 'pgTable' });
        }
        if (
          node.callee.type === 'Identifier' &&
          node.callee.name === 'require' &&
          node.arguments[0]?.type === 'Literal' &&
          typeof node.arguments[0].value === 'string' &&
          !enDb &&
          PAQUETES_CLIENTE.test(node.arguments[0].value)
        ) {
          context.report({ node, messageId: 'cliente', data: { fuente: node.arguments[0].value } });
        }
      },
    };
  },
};
