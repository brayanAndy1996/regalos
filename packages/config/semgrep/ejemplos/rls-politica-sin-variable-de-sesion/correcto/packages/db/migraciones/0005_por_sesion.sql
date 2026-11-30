-- Correcto: cada política depende de la variable de sesión de su rol.
CREATE POLICY notas_por_tienda ON notas_prueba TO app_tienda
  USING (tienda_id = current_setting('app.tienda_id')::uuid)
  WITH CHECK (tienda_id = current_setting('app.tienda_id')::uuid);
CREATE POLICY notas_plataforma ON notas_prueba TO app_plataforma
  USING (current_setting('app.ambito') = 'plataforma')
  WITH CHECK (current_setting('app.ambito') = 'plataforma');
