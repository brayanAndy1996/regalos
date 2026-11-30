-- Spec 004 · T14 · Hallazgo H-24 (A-4), parte pendiente (decisión del usuario del 2026-11-30): RLS habilitada y
-- forzada en pgboss.job_common para que una tienda no encole trabajos con `data` de otra tienda.
--   · app_tienda: el INSERT exige `data ->> 'tiendaId'` igual al `app.tienda_id` de la sesión, validado como UUID
--     igual que en el resto de políticas (sin `missing_ok`: ausente da error y `''` falla al convertir). Se compara
--     como texto contra la forma canónica (`::uuid::text`), que es la que fija `crearContextoTienda`: un `data` sin
--     `tiendaId`, con otro o con un texto que no es UUID se rechaza con 42501, sin errores de conversión al revisar
--     filas ajenas.
--   · app_plataforma: inserta en cualquier cola con `app.ambito = 'plataforma'` (el eco y el worker, ADR 0019).
--   · SELECT de cada uno con el mismo predicado: lo pide el `RETURNING id` de `boss.send` (además del permiso de
--     columnas de 0001, que sigue limitando a `id`).
--   · regalos_cola (dueño, pg-boss): con FORCE el dueño también pasa por RLS; su política le deja todo, solo si entró
--     con su propio usuario (no por `SET ROLE` desde otro). Las consultas por la tabla padre `pgboss.job` no aplican
--     las políticas de la partición, pero app_tienda y app_plataforma no tienen permiso sobre `pgboss.job`.
-- Lo aplica migrar.ts como regalos_cola después de 0001 y 0002, en cada corrida: idempotente (cada política se crea
-- solo si falta; si pg-boss recrea la tabla al actualizarse, se vuelven a crear). Compatible con el código anterior:
-- hoy solo encola `enPlataforma`, y pg-boss sigue entrando como regalos_cola.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'pgboss' AND tablename = 'job_common' AND policyname = 'job_common_cola') THEN
    CREATE POLICY job_common_cola ON pgboss.job_common TO regalos_cola
      USING (session_user = 'regalos_cola')
      WITH CHECK (session_user = 'regalos_cola');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'pgboss' AND tablename = 'job_common' AND policyname = 'job_common_tienda_insertar') THEN
    CREATE POLICY job_common_tienda_insertar ON pgboss.job_common FOR INSERT TO app_tienda
      WITH CHECK ((data ->> 'tiendaId') = (current_setting('app.tienda_id')::uuid)::text);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'pgboss' AND tablename = 'job_common' AND policyname = 'job_common_tienda_leer') THEN
    CREATE POLICY job_common_tienda_leer ON pgboss.job_common FOR SELECT TO app_tienda
      USING ((data ->> 'tiendaId') = (current_setting('app.tienda_id')::uuid)::text);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'pgboss' AND tablename = 'job_common' AND policyname = 'job_common_plataforma_insertar') THEN
    CREATE POLICY job_common_plataforma_insertar ON pgboss.job_common FOR INSERT TO app_plataforma
      WITH CHECK (current_setting('app.ambito') = 'plataforma');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'pgboss' AND tablename = 'job_common' AND policyname = 'job_common_plataforma_leer') THEN
    CREATE POLICY job_common_plataforma_leer ON pgboss.job_common FOR SELECT TO app_plataforma
      USING (current_setting('app.ambito') = 'plataforma');
  END IF;
END
$$;

ALTER TABLE pgboss.job_common ENABLE ROW LEVEL SECURITY;
ALTER TABLE pgboss.job_common FORCE ROW LEVEL SECURITY;
