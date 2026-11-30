-- Correcto: sin la variable de sesión la consulta falla.
CREATE POLICY notas_por_tienda ON notas_prueba TO app_tienda
  USING (tienda_id = current_setting('app.tienda_id')::uuid);
