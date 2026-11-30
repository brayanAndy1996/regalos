-- Spec 004 · T14 · Hallazgo H-24 (A-4). El INSERT de app_tienda y app_plataforma en pgboss.job_common pasa
-- de toda la fila a las columnas que escribe `boss.send` (pg-boss 12.40, plans.insertJobs: JOB_INSERT_COLUMNS).
-- Sin `state`, `retry_count`, `started_on`, `completed_on`, `heartbeat_on`, `output`, `source_*` ni
-- `upsert_by_key`: todo trabajo que encola la aplicación nace `created` (valor por defecto) y sin resultado.
-- Lo aplica migrar.ts como regalos_cola después de 0001 (que concede INSERT de tabla). Idempotente:
-- revocar el INSERT de tabla quita también el de columnas, y luego se concede solo el de columnas.
-- Compatible con el código anterior: `send` no escribe ninguna columna fuera de esta lista.
REVOKE INSERT ON pgboss.job_common FROM app_tienda, app_plataforma;
GRANT INSERT (
  id, name, data, priority, start_after, created_on,
  singleton_key, singleton_on, group_id, group_tier,
  expire_seconds, deletion_seconds, keep_until,
  retry_limit, retry_delay, retry_backoff, retry_delay_max,
  policy, dead_letter, heartbeat_seconds,
  blocked, blocking, pending_dependencies, trace_context
) ON pgboss.job_common TO app_tienda, app_plataforma;
