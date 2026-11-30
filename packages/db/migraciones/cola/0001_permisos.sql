-- Spec 004 · Permisos mínimos para que app_tienda y app_plataforma encolen trabajos con
-- `boss.send(..., { db: dbParaBoss(tx) })` dentro de un envoltorio (ADR 0019). Lo aplica migrar.ts como
-- regalos_cola (dueño del esquema y de las tablas de pg-boss) después de instalar pg-boss. Idempotente.
-- Nada de UPDATE ni DELETE. Lo que pide el INSERT de pg-boss 12.40 (plans.insertJobs):
--   · INSERT en pgboss.job_common (las colas sin `partition: true` van a esa tabla);
--   · SELECT (id) en pgboss.job_common, por el `RETURNING id`;
--   · SELECT de las columnas de configuración de pgboss.queue, por el `LEFT JOIN` que toma sus valores.
GRANT USAGE ON SCHEMA pgboss TO app_tienda, app_plataforma;
GRANT INSERT ON pgboss.job_common TO app_tienda, app_plataforma;
GRANT SELECT (id) ON pgboss.job_common TO app_tienda, app_plataforma;
GRANT SELECT (
  name, policy, retry_limit, retry_delay, retry_backoff, retry_delay_max,
  expire_seconds, retention_seconds, deletion_seconds, dead_letter, heartbeat_seconds
) ON pgboss.queue TO app_tienda, app_plataforma;
