-- VIOLA rls-politica-permisiva: cualquier tienda ve y escribe todas las filas.
CREATE POLICY notas_abiertas ON notas_prueba TO app_tienda
  USING (true)
  WITH CHECK (true);
