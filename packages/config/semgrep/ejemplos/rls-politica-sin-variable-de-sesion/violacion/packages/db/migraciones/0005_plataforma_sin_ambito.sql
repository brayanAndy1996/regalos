-- VIOLA rls-politica-sin-variable-de-sesion: la de plataforma no exige el ámbito de la sesión.
CREATE POLICY notas_plataforma ON notas_prueba TO app_plataforma
  USING (NOT false);
