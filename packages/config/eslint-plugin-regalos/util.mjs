// Utilidades compartidas por las reglas de `regalos`.

/** Ruta del archivo con separador `/`, relativa al repositorio cuando se puede. */
export function rutaDe(context) {
  const completa = (context.filename ?? context.getFilename()).replaceAll('\\', '/');
  const i = completa.search(/(?:^|\/)(apps|packages|tests)\//);
  return i === -1 ? completa : completa.slice(completa[i] === '/' ? i + 1 : i);
}

/** ¿La ruta cae dentro de alguna de las carpetas o coincide con alguno de los archivos? */
export function dentroDe(ruta, prefijos) {
  return prefijos.some((p) => ruta === p || ruta.startsWith(p.endsWith('/') ? p : `${p}/`));
}

/** Fuente de una importación estática o dinámica con literal. */
export function fuenteDe(node) {
  const f = node.source ?? node.argument;
  return f && f.type === 'Literal' && typeof f.value === 'string' ? f.value : undefined;
}
