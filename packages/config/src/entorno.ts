export type Entorno = 'desarrollo' | 'prueba' | 'produccion';

export function noImplementado(..._usados: unknown[]): never {
  void _usados;
  throw new Error('no implementado');
}
