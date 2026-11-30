-- Violación: desactivar RLS con comentarios entre las palabras (spec 004, B-5).
ALTER TABLE pedidos DISABLE/**/ROW /* a /* b */ c */ LEVEL SECURITY;
