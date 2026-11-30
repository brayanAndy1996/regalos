-- Correcto: lectura y escritura filtradas por la tienda de la sesión.
CREATE POLICY notas_por_tienda ON notas_prueba TO app_tienda
  USING (tienda_id = current_setting('app.tienda_id')::uuid)
  WITH CHECK (tienda_id = current_setting('app.tienda_id')::uuid);
