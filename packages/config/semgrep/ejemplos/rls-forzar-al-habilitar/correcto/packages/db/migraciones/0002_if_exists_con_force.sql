-- Correcto: con IF EXISTS, habilitada y forzada.
CREATE TABLE public.notas_caso (id uuid PRIMARY KEY, tienda_id uuid NOT NULL);
ALTER TABLE IF EXISTS public.notas_caso ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.notas_caso FORCE ROW LEVEL SECURITY;
