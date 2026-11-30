-- VIOLA rls-politica-permisiva: `NOT false` también es siempre verdadero.
CREATE POLICY notas_por_tienda ON notas_prueba TO app_tienda
  USING (NOT false);
