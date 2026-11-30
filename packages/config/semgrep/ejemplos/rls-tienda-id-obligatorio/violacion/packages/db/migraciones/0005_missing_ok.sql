-- VIOLA rls-tienda-id-obligatorio: sin sesión de tienda la variable vale NULL y el error se oculta.
CREATE POLICY notas_por_tienda ON notas_prueba TO app_tienda
  USING (tienda_id = current_setting('app.tienda_id', true)::uuid);
