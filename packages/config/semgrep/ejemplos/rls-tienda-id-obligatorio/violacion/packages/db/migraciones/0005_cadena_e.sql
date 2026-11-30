-- VIOLA rls-tienda-id-obligatorio: `missing_ok` con la cadena escrita como E'…'.
CREATE POLICY notas_por_tienda ON notas_prueba TO app_tienda
  USING (tienda_id = current_setting(E'app.tienda_id', true)::uuid);
