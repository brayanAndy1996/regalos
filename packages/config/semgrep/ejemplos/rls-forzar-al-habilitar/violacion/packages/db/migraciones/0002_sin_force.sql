-- VIOLA rls-forzar-al-habilitar: habilita RLS pero nunca la fuerza.
CREATE TABLE productos (id uuid PRIMARY KEY, tienda_id uuid NOT NULL);
ALTER TABLE productos ENABLE ROW LEVEL SECURITY;
