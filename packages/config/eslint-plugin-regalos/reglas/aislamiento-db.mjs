import { dentroDe, fuenteDe, rutaDe } from '../util.mjs';

// ADR 0008 / 0016 / 0019 · Aislamiento: la conexión y el esquema crudo solo existen dentro de `packages/db`;
// el resto usa los envoltorios `enTienda`, `enPublico` y `enPlataforma`.
// Spec 004: el constructor de `ContextoTienda` (`crearContextoTienda`) solo se importa en `packages/db`, en pruebas
// (`tests/**` y `**/test/**`) y en `apps/api/src/acceso` (guard de 005); `enPlataforma`, en la lista cerrada.
// Ambos se revisan también por espacio de nombres (`import * as db` → `db.crearContextoTienda`), desestructuración
// e `import()` dinámico.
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

/** Nombre de la propiedad en `obj.x` u `obj['x']`. */
function propiedadDe(miembro) {
  if (!miembro.computed) return nombreDe(miembro.property);
  return miembro.property.type === 'Literal' && typeof miembro.property.value === 'string' ? miembro.property.value : undefined;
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

    /** `const { crearContextoTienda } = db` o `= await import('@regalos/db')`. */
    const revisarDesestructuracion = (node) => {
      if (node.id?.type !== 'ObjectPattern' || !node.init) return;
      const delEspacio = node.init.type === 'Identifier' && espacios.has(node.init.name);
      if (!delEspacio && !esImportDinamicoDeDb(node.init)) return;
      for (const p of node.id.properties) {
        if (p.type === 'Property') vigilar(p, p.computed ? propiedadDe({ computed: true, property: p.key }) : nombreDe(p.key));
      }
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
      MemberExpression(node) {
        const obj = node.object;
        const deEspacio = obj.type === 'Identifier' && espacios.has(obj.name);
        if (deEspacio || esImportDinamicoDeDb(obj)) vigilar(node, propiedadDe(node));
      },
      CallExpression(node) {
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
