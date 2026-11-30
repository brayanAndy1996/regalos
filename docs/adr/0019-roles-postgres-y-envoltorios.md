# ADR 0019 · Roles de Postgres, envoltorios y pruebas contra Postgres real

- Estado: **aceptado** (decisiones del usuario del 2026-11-30 en la spec 004; detalle técnico del arquitecto en el paso 3)
- Fecha: 2026-11-30 · Spec: 004-aislamiento-tiendas · Complementa: ADR 0008 (no lo reemplaza) y ADR 0012

## Contexto

El ADR 0008 fija la base compartida con RLS forzada, tres roles y tres envoltorios. Para implementarlo faltaba decidir: cómo llega la tienda a la sesión, quién crea cada rol y usuario, cómo ve todo `app_plataforma` si `USING (true)` está prohibido, cómo lee `app_publico` una vista sobre una tabla con RLS forzada, con qué usuario corre pg-boss y contra qué base corren las pruebas.

## Opciones

| Tema | Elegida | Descartadas |
| --- | --- | --- |
| Tienda a la sesión | `set_config('app.tienda_id', $1, true)` parametrizado; UUID validado al construir `ContextoTienda` | `SET LOCAL` armado con texto (inyección); un rol por tienda (miles de roles, migraciones por tienda) |
| Cambio de rol | `SET LOCAL ROLE` con un literal fijo de una lista cerrada (`app_tienda`, `app_publico`, `app_plataforma`) | Un usuario de login y un pool por envoltorio: impide `SET ROLE` entre ellos, pero triplica conexiones y contradice el alcance aprobado (miembros de `regalos_app`). Se revisa en 027 |
| Política de plataforma | `TO app_plataforma USING (current_setting('app.ambito') = 'plataforma')`, con `app.ambito` fijado por el envoltorio | `USING (true)` (prohibido por semgrep); `BYPASSRLS` (prohibido) |
| Vista pública | Dueña `regalos_vistas` (NOLOGIN; solo el migrador es miembro, para asignarle las vistas), `security_barrier`, política `TO regalos_vistas` | `security_invoker` (exige `SELECT` en `tiendas` a `app_publico`, contra CA-6); política hacia `regalos_migrador`; `SECURITY DEFINER` (prohibido) |
| pg-boss | Usuario `regalos_cola`, dueño del esquema `pgboss`; `app_tienda` y `app_plataforma` solo insertan trabajos | `regalos_app` con permisos directos (rompe CA-10); rol `app_worker` (otro rol heredable sin necesidad) |
| Base de las pruebas | Postgres 18 en Docker: el de `pnpm dev:docker` en local, un servicio del job en CI 2 | Testcontainers (otra dependencia y Docker dentro de las pruebas); PGlite (roles y RLS limitados) |

## Decisión

**Usuarios y roles**

| Nombre | Tipo | Lo crea | Permisos |
| --- | --- | --- | --- |
| `regalos_app` | login | `infra/` | Ninguno propio; miembro de los tres `app_*` con `INHERIT FALSE, SET TRUE` |
| `regalos_migrador` | login, `CREATEROLE` | `infra/` | `CREATE` en la base y en `public`; dueño de tablas, esquema `publico` y migraciones; la aplicación nunca lo usa |
| `regalos_cola` | login | `infra/` | Dueño del esquema `pgboss` (creado por `infra/` con `AUTHORIZATION regalos_cola`) |
| `app_tienda`, `app_plataforma` | NOLOGIN | migración | Permisos por tabla; `USAGE` en `pgboss` e inserción mínima de trabajos |
| `app_publico` | NOLOGIN | migración | `USAGE` y `SELECT` solo en `publico` |
| `regalos_vistas` | NOLOGIN | migración | Dueño de las vistas de `publico`; `SELECT` en las columnas que exponen |

`infra/` además revoca `CREATE` y `TEMPORARY` de `PUBLIC`. «Rol de la aplicación» (CA-10) significa `regalos_app` y `app_*`; `regalos_cola` y `regalos_vistas` no lo son.

**Políticas** (escritas a mano en SQL: drizzle-kit no emite `FORCE`)

- Tabla de tienda: `ENABLE` + `FORCE ROW LEVEL SECURITY`, índice que empieza por `tienda_id`, `TO app_tienda USING (tienda_id = current_setting('app.tienda_id')::uuid) WITH CHECK (…igual…)` y la de plataforma por `app.ambito`. Sin `missing_ok`: ausente da error y `''` falla al convertir a `uuid`.
- `tiendas`: `TO app_tienda USING (id = current_setting('app.tienda_id')::uuid)`, la de plataforma y `TO regalos_vistas USING (estado = 'activa')`; en 004 solo `SELECT`.

**Envoltorios** (`packages/db/src/envoltorios.ts`, único archivo con `SET LOCAL ROLE` y `set_config`)

1. Toma un cliente propio del pool y abre la transacción de Drizzle sobre un cliente protegido.
2. `SET LOCAL ROLE <literal>`; `set_config('app.ambito', $1, true)`; en `enTienda`, `set_config('app.tienda_id', $1, true)` con el UUID del contexto.
3. Corre `fn(tx)`. Antes del `COMMIT` comprueba que `current_user` y `app.tienda_id` siguen iguales; si no, revierte y lanza `ContextoAlterado`.
4. Al terminar (éxito o error) el cliente protegido queda cerrado: toda consulta posterior con ese `tx` lanza `TransaccionTerminada` sin tocar la conexión, que ya volvió al pool.
5. El error original se relanza tal cual (conserva `code` y `cause`); los mensajes propios no llevan ids ni nombres.
6. Al confirmar, `DISCARD ALL` y una lectura de la sesión: si quedan rol, tienda o ámbito, o la función usó sentencias preparadas con nombre, la conexión se destruye en vez de volver al pool (hallazgo H-25).

**Guarda de SQL final** (enmienda del paso 9, spec 004, hallazgos H-31 y H-32). Mientras corre la función, `ClienteProtegido.query` mira el texto que llega a Postgres, no el código fuente: lo divide en fichas sin comentarios (anidados) ni espacios, con identificadores entre comillas y `U&"…"` decodificados, cadenas `'…'` y `E'…'` como una ficha y el cuerpo de `$etiqueta$…$etiqueta$` analizado como sentencias. Rechaza, antes de que llegue a Postgres y con `ContextoAlterado` de mensaje fijo (sin el SQL ni sus valores):

- `set_config` con cualquier grafía (mayúsculas, comillas, `U&"…"`, con esquema) y todo `U&"…" UESCAPE`;
- `SET [SESSION|LOCAL] ROLE`, `SET SESSION AUTHORIZATION`, `SET` de un parámetro propio (`app.*`), de `row_security`, de `standard_conforming_strings` y (T19b) de `client_encoding` y `NAMES`;
- `RESET`, `DISCARD`, `DO`, `EXECUTE`, y `BEGIN`/`COMMIT`/`ROLLBACK`/`PREPARE TRANSACTION` (los puntos de guardado se permiten);
- todo lo que no sea texto o un objeto de consulta simple (cursores, flujos), y lo manda por el protocolo extendido, que admite una sola sentencia.

El envoltorio fija la sesión por una vía interna (el cliente del pool, no el protegido), que no pasa por la guarda. La comprobación antes del `COMMIT` (paso 3) se conserva como segunda línea: es lo único que atrapa una función de la base que cambie la sesión por dentro, porque la guarda solo ve su nombre (revisión final de 004: se conserva pese a costar una ida y vuelta por transacción; sus pruebas usan funciones de la base que no restauran rol, tienda ni ámbito). La guarda supone `standard_conforming_strings = on` en la base y en los roles, y una codificación de cliente que el SQL no puede cambiar: las pruebas lo exigen en desarrollo y CI; producción (027) lo fija y lo comprueba.

**pg-boss**: `migrar.ts`, después de las migraciones de Drizzle, arranca pg-boss como `regalos_cola` para instalar o actualizar su esquema y aplica `packages/db/migraciones/cola/*.sql` (permisos mínimos para que `app_tienda` y `app_plataforma` inserten trabajos; nada de `UPDATE` ni `DELETE`). El worker conecta pg-boss con `regalos_cola` y corre sus manejadores dentro de `enPlataforma` con un contexto de sistema.

**Permisos de la cola** (enmienda del paso 9, spec 004, hallazgos H-24, H-30 y H-33; pg-boss 12.40, `plans.insertJobs`). Los aplica `migrar.ts` como `regalos_cola` en cada corrida, de forma idempotente, porque pg-boss puede recrear sus tablas al actualizarse.

| Objeto | `app_tienda` | `app_plataforma` | Motivo |
| --- | --- | --- | --- |
| Esquema `pgboss` | `USAGE` | `USAGE` | `boss.send` dentro del envoltorio |
| `pgboss.job_common` | `INSERT` solo de las columnas que escribe `send` (sin `state`, `retry_count`, `started_on`, `completed_on`, `heartbeat_on`, `output`, `source_*`, `upsert_by_key`); `SELECT (id)` | ídem | Todo trabajo de la aplicación nace `created`; el `RETURNING id` |
| RLS de `job_common` (`ENABLE` + `FORCE`) | `INSERT` y `SELECT` con `data ->> 'tiendaId' = app.tienda_id` (forma canónica, sin `missing_ok`) | `INSERT` y `SELECT` con `app.ambito = 'plataforma'` | Una tienda no encola con `data` de otra |
| Trigger `job_common_tienda` (`SECURITY INVOKER`) | `policy` sale de `pgboss.queue`; `singleton_key` y `group_id` con prefijo `<tienda>` | no aplica | La unicidad y los grupos son por tienda (B-1, B-2) |
| `pgboss.queue` | `SELECT` de las columnas de configuración | ídem | El `LEFT JOIN` de `send` |
| `pgboss.job` (padre) y tablas de colas con `partition: true` | nada | nada | El padre no aplica la RLS de la partición; nadie de la aplicación la toca |

`regalos_cola` pasa por la RLS de `job_common` (es dueño y la tabla tiene `FORCE`) con una política `TO regalos_cola` que exige `session_user = 'regalos_cola'`: nadie la alcanza por `SET ROLE`. Nada de `UPDATE` ni `DELETE` para `app_*`. Todo permiso nuevo sobre la cola lista sus columnas una por una y dice por qué no afecta a otra tienda.

**Pruebas**: las que tocan la base corren con `test:pg` (no con `test`), contra Postgres real con los usuarios de `infra/`; en CI 2 un servicio `postgres:18` del job, con el mismo script de usuarios y las migraciones reales.

## Consecuencias

- La conexión fuera de un envoltorio no lee nada (`42501`); un `tx` que se escapa del envoltorio no sirve para nada.
- SQL dentro de un envoltorio ya no puede hacer `SET ROLE` a otro `app_*` ni cambiar `app.tienda_id`, ni siquiera armado en piezas, en una variable o dentro de `DO … EXECUTE`: la guarda ve el SQL final. El semgrep de código queda como aviso temprano. Riesgo que queda: una función de la base que cambie la sesión por dentro (la frena la comprobación antes del `COMMIT` si no restaura; si restaura, solo la revisión de la migración) y los supuestos de lectura del SQL (`standard_conforming_strings`, codificación del cliente). Detalle en «Riesgos conocidos» de la spec 004.
- Toda vista nueva de `publico` (015) usa `regalos_vistas` como dueña y una política `TO regalos_vistas`.
- Los volúmenes de desarrollo creados antes de 004 no tienen los usuarios: se recrean una vez con `pnpm dev:docker:limpiar`.
- Producción (027) replica el script de usuarios con contraseñas propias.
- `CI liviano` no necesita Postgres; `CI completo` sí (aislamiento y mutantes de `packages/db`).
