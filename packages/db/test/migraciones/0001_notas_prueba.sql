-- Spec 004 · Migración solo de prueba: tabla de tienda `notas_prueba` (decisión 5, opción A).
-- La aplica el arnés (packages/db/test/arnes) como regalos_migrador, después de las migraciones reales.
-- Refleja la declaración `tablaDeTienda('notas_prueba', …)` de test/arnes/notas-prueba.ts:
-- `tienda_id uuid not null` e índice que empieza por él. Políticas según ADR 0019 (sin missing_ok).

CREATE TABLE public.notas_prueba (
  id uuid PRIMARY KEY,
  tienda_id uuid NOT NULL REFERENCES public.tiendas (id),
  texto text NOT NULL
);

CREATE INDEX notas_prueba_tienda_id_idx ON public.notas_prueba (tienda_id, id);

ALTER TABLE public.notas_prueba ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notas_prueba FORCE ROW LEVEL SECURITY;

CREATE POLICY notas_prueba_tienda ON public.notas_prueba
  TO app_tienda
  USING (tienda_id = current_setting('app.tienda_id')::uuid)
  WITH CHECK (tienda_id = current_setting('app.tienda_id')::uuid);

CREATE POLICY notas_prueba_plataforma ON public.notas_prueba
  TO app_plataforma
  USING (current_setting('app.ambito') = 'plataforma')
  WITH CHECK (current_setting('app.ambito') = 'plataforma');

GRANT SELECT, INSERT, UPDATE, DELETE ON public.notas_prueba TO app_tienda, app_plataforma;
