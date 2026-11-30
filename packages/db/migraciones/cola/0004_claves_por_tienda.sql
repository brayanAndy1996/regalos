-- Spec 004 · T16 · Hallazgos H-30 (B-1) y H-33 (B-2). Los índices únicos parciales de pg-boss (job_i1, i2, i3, i4,
-- i6 e i8) deciden la unicidad por `(name, COALESCE(singleton_key, ''))` según la `policy` del trabajo, y se
-- comprueban sin RLS: con `policy`, `singleton_key` y `singleton_on` escritos por la tienda, una tienda dejaba
-- bloqueada para todas una cola `exclusive` (trabajo con `start_after = 'infinity'`; el `send` de otra tienda caía en
-- `ON CONFLICT DO NOTHING` y devolvía `null`) y sabía, por el 23505, si otra tenía un trabajo con cierta clave.
-- `boss.send` nombra esas columnas en su INSERT (pg-boss 12.40, plans.insertJobs), así que quitarlas del permiso de
-- 0002 rompería el encolado legítimo. En su lugar, antes de insertar cada fila de app_tienda:
--   · `policy` sale siempre de `pgboss.queue` (la tienda no la elige; `send` ya la toma de ahí);
--   · `singleton_key` queda en el espacio de claves de la tienda de la sesión: `<tienda>` sin clave, `<tienda>:<clave>`
--     con clave. Así toda unicidad (por política, por `singleton_on` o por clave) es por tienda: lo que escriba una
--     tienda (también `start_after` o `keep_until` infinitos) solo puede trabar sus propios trabajos, y la respuesta
--     a una clave no dice nada de otra tienda. El prefijo se pone siempre, aunque la clave ya traiga uno;
--   · `group_id`, si viene, va con el mismo prefijo (los límites de concurrencia por grupo no se comparten).
-- La tienda sale de `app.tienda_id` (sin `missing_ok`: ausente da error; `''` falla al convertir), validada como UUID
-- igual que en 0003. La función es SECURITY INVOKER (la de por omisión): corre como app_tienda, que ya puede leer
-- `pgboss.queue (name, policy)` por 0001. app_plataforma y regalos_cola (el worker y pg-boss) no cambian.
-- El trabajo llega al manejador con la clave prefijada (`job.singletonKey`).
-- Lo aplica migrar.ts como regalos_cola después de 0001 a 0003, en cada corrida: idempotente (`CREATE OR REPLACE`).
-- Compatible con el código anterior: hoy solo encola `enPlataforma`, que no pasa por aquí.
CREATE OR REPLACE FUNCTION pgboss.trabajo_de_tienda() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  tienda text;
BEGIN
  IF current_user = 'app_tienda' THEN
    tienda := (current_setting('app.tienda_id')::uuid)::text;
    NEW.policy := (SELECT q.policy FROM pgboss.queue q WHERE q.name = NEW.name);
    NEW.singleton_key := tienda || coalesce(':' || NEW.singleton_key, '');
    NEW.group_id := tienda || ':' || NEW.group_id;
  END IF;
  RETURN NEW;
END
$$;

REVOKE ALL ON FUNCTION pgboss.trabajo_de_tienda() FROM PUBLIC;

CREATE OR REPLACE TRIGGER job_common_tienda
  BEFORE INSERT ON pgboss.job_common
  FOR EACH ROW EXECUTE FUNCTION pgboss.trabajo_de_tienda();
