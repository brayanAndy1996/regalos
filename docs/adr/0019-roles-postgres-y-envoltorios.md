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

**pg-boss**: `migrar.ts`, después de las migraciones de Drizzle, arranca pg-boss como `regalos_cola` para instalar o actualizar su esquema y aplica `packages/db/migraciones/cola/*.sql` (permisos mínimos para que `app_tienda` y `app_plataforma` inserten trabajos; nada de `UPDATE` ni `DELETE`). El worker conecta pg-boss con `regalos_cola` y corre sus manejadores dentro de `enPlataforma` con un contexto de sistema.

**Pruebas**: las que tocan la base corren con `test:pg` (no con `test`), contra Postgres real con los usuarios de `infra/`; en CI 2 un servicio `postgres:18` del job, con el mismo script de usuarios y las migraciones reales.

## Consecuencias

- La conexión fuera de un envoltorio no lee nada (`42501`); un `tx` que se escapa del envoltorio no sirve para nada.
- Riesgo que queda: SQL dentro de un envoltorio puede hacer `SET ROLE` a otro `app_*` y volver antes del `COMMIT`. Lo frenan semgrep (código y migraciones), la prohibición de SQL armado con texto y la ronda adversarial; la comprobación antes del `COMMIT` solo atrapa al que no vuelve.
- Toda vista nueva de `publico` (015) usa `regalos_vistas` como dueña y una política `TO regalos_vistas`.
- Los volúmenes de desarrollo creados antes de 004 no tienen los usuarios: se recrean una vez con `pnpm dev:docker:limpiar`.
- Producción (027) replica el script de usuarios con contraseñas propias.
- `CI liviano` no necesita Postgres; `CI completo` sí (aislamiento y mutantes de `packages/db`).
