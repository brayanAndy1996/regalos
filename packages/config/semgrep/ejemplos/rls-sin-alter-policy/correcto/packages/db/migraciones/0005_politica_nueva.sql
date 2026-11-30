-- Correcto: la política se crea una vez, filtrada por tienda.
CREATE POLICY notas_por_tienda ON notas_prueba TO app_tienda
  USING (tienda_id = current_setting('app.tienda_id')::uuid)
  WITH CHECK (tienda_id = current_setting('app.tienda_id')::uuid);
