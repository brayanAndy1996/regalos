-- Correcto: RLS habilitada y forzada, política por tienda.
CREATE TABLE pedidos (id uuid PRIMARY KEY, tienda_id uuid NOT NULL, total_centimos integer NOT NULL CHECK (total_centimos >= 0));
ALTER TABLE pedidos ENABLE ROW LEVEL SECURITY;
ALTER TABLE pedidos FORCE ROW LEVEL SECURITY;
CREATE POLICY por_tienda ON pedidos USING (tienda_id = current_setting('app.tienda_id')::uuid);
