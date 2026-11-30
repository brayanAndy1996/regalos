-- VIOLA rls-politica-sin-variable-de-sesion: siempre verdadera para toda fila con tienda.
CREATE POLICY notas_por_tienda ON notas_prueba TO app_tienda
  USING (tienda_id IS NOT NULL)
  WITH CHECK (tienda_id IS NOT NULL);
