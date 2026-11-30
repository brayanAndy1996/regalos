# 004 · Aislamiento entre tiendas
Nivel: A · Estado: aprobada · Requerimientos: RF-003, RNF-01, CO-09, H-6 · ADR: 0008, 0016, 0019

## Objetivo

Que Postgres, y no el programa, impida que una tienda lea o escriba datos de otra, y que fuera de un envoltorio la conexión no tenga permisos.

## Alcance

- `packages/db`: `enTienda`, `enPlataforma`, `enPublico` (transacción, `SET LOCAL ROLE`, `app.tienda_id`); tipos de marca `ContextoTienda` y `ContextoPlataforma`; `tablaDeTienda()` y `tablaGlobal()`; `conexion.ts` toma la URL de `@regalos/config`.
- Migraciones: roles `app_tienda`, `app_publico`, `app_plataforma` (NOLOGIN), miembros de `regalos_app` con `INHERIT FALSE`; tabla global `tiendas` (`id` UUID v7, `nombre`, `estado` `activa|suspendida`, `creada_en` timestamptz) con RLS forzada; vista `publico.tiendas_activas (id, nombre)`.
- Usuarios `regalos_app`, `regalos_migrador` y `regalos_cola` en `infra/` para desarrollo y CI.
- Semgrep de migraciones: siguen las prohibiciones actuales; `GRANT … TO regalos_app` solo admite esa membresía con `INHERIT FALSE`. Se agregan `OWNER TO` hacia roles de la aplicación, `SUPERUSER`/`CREATEROLE`/`INHERIT TRUE`/`WITH ADMIN` en ellos, `ALTER POLICY`, `USING (true)`, `WITH CHECK (true)`, `current_setting('app.tienda_id', true)`, `row_security`, `GRANT … TO PUBLIC` y `ALTER DEFAULT PRIVILEGES` hacia `regalos_app`. Semgrep de código: `SET ROLE`, `RESET ROLE`, `SET LOCAL` y `set_config(` solo en `envoltorios.ts`. Cada regla con ejemplo `violacion/` y `correcto/`.
- Lint: el constructor de `ContextoTienda` solo se importa en `packages/db`, pruebas y `apps/api/src/acceso` (guard de 005).
- H-6: borrar el bloque de exenciones de `eco.ts` y `conexion.ts`; retirar `apps/api/src/eco.ts` y conservar su garantía (CA-3 de 001) como prueba con `enPlataforma`.
- `tests/aislamiento` con T1 y T2, catálogo y roles; CI 2 con Postgres 18 y Stryker sobre `packages/db`.

## Fuera de alcance

Login, sesiones, guards y 404 por HTTP (005); seed (007); tablas de negocio (009+); vistas del catálogo (015); `exportar-tienda` (026); credenciales de producción (027); la exención de `adaptador-boss.ts` (no es H-6).

## Nivel de riesgo

1. Dinero o stock: no. 2. Datos ajenos: sí · una política mal escrita expone una tienda a otra. 3. Invisible: sí · quien sufre la fuga no la ve. 4. Concurrencia: sí · conexiones del pool reutilizadas entre tiendas, API y worker. 5. Costo externo: no.

Resultado → **A**: TDD, ocultos, adversarial, mutantes y revisión final del arquitecto.

## Criterios de aceptación

Datos inventados: T1 «Florería Rosa» `0192f0a0-0000-7000-8000-000000000001` (activa), T2 «Peluches Amor» `…-000000000002` (suspendida), inexistente `…-000000000099`; tabla de tienda de prueba `notas_prueba` con una fila por tienda.

- **CA-1** (CO-09): `enTienda(T2)` busca por id la fila de T1 → 0 filas sin error, igual que el inexistente; `enTienda(T1)` → 1 fila. En `tiendas`, cada tienda ve solo la suya.
- **CA-2**: `enTienda(T2)` con `UPDATE` o `DELETE` sobre el id de T1 → 0 filas afectadas, T1 intacta; `INSERT` con `tienda_id` de T1 → `code` `42501`, nada insertado.
- **CA-3** (cada punto de entrada): como `regalos_app` sin envoltorio, `SELECT` a `tiendas`, a la tabla de prueba y a `tiendas_activas` → `42501`. Tras un envoltorio, con éxito o con error, la conexión devuelta al pool tiene `current_user = regalos_app` y `app.tienda_id` vacío. `/api/salud` sigue en `"base":"ok"`.
- **CA-4**: con `app_tienda` y `app.tienda_id` ausente o `''`, toda consulta a la tabla de prueba falla; nunca devuelve filas.
- **CA-5**: 40 `enTienda` simultáneos alternando T1 y T2 sobre un pool de 10 → cada uno ve solo su fila.
- **CA-6**: `enPublico` lee de `tiendas_activas` exactamente `[{ id: T1, nombre: 'Florería Rosa' }]`; `SELECT` a `tiendas` y toda escritura → `42501`.
- **CA-7**: `enPlataforma` ve las dos filas de la tabla de prueba y de `tiendas`; importarlo fuera de las carpetas autorizadas falla el lint.
- **CA-8** (texto libre y utilidad): un error dentro de un envoltorio revierte todo y conserva el `code` de Postgres; registrado con el logger de 003 tal como lo envuelve Drizzle, la línea trae `codigo: "42501"` y no contiene `Florería Rosa`, ids de tienda ni el `detail`.
- **CA-9**: la prueba del catálogo exige RLS habilitada y forzada en toda tabla de `public` y `publico` (salvo Drizzle y pg-boss) que no esté en la lista de globales (vacía en 004); una tabla sin `FORCE` la hace fallar con su nombre.
- **CA-10**: `regalos_app` y `app_*` sin `SUPERUSER`, `BYPASSRLS`, `CREATEROLE` ni `CREATEDB`; `regalos_app` sin permisos directos y con membresías `inherit = false`; ningún rol de la aplicación es dueño de una tabla; `app_publico` solo con `SELECT` en `publico`.
- **CA-11**: cada regla de semgrep nueva falla en `violacion/` (también en minúsculas, con `ONLY` y nombres entre comillas) y pasa en `correcto/`; `{ tiendaId }` literal no compila como `ContextoTienda`.
- **CA-12** (H-6): sin el bloque, `pnpm lint` y `pnpm typecheck` en 0 errores; `@regalos/db` no exporta `obtenerDb`, `obtenerPool` ni `urlBase`; no existe `apps/api/src/eco.ts`; encolar con `enPlataforma` deja 1 trabajo al confirmar y 0 al revertir; el worker procesa `prueba.eco` en `pnpm dev:docker`.

## Casos de oro que aplican

CO-09 a nivel de base (CA-1); por HTTP, en 005.

## Escenarios ocultos y mutation testing

Ocultos (tester, del más dañino al menos): (1) T2 lee o escribe datos de T1 con filtros amplios, `RETURNING`, `INSERT … SELECT` o subconsultas; (2) consulta fuera del envoltorio: conexión cruda, `tx` usado después de terminar, conexión reutilizada; (3) rol con permisos de más: membresía heredable, permiso a `PUBLIC`, rol dueño, `app_publico` que escribe; (4) tabla sin RLS, sin `FORCE` o con política permisiva que escapa a semgrep y al catálogo; (5) `app.tienda_id` ausente, vacío o inválido que devuelve filas.

Mutation testing sobre `packages/db/src/` (envoltorios, contextos, tablas, conexión), no lint ni semgrep: cobertura ≥ 90 % por archivo, mutantes muertos ≥ 80 %.

## Riesgos conocidos

- `regalos_app` es miembro de los tres roles: SQL dentro de un envoltorio podría hacer `SET ROLE app_plataforma` o cambiar `app.tienda_id`. Mitigación: la guarda de `ClienteProtegido.query` mira el SQL final que llega a Postgres (T17b, ADR 0019) y rechaza `set_config`, `SET ROLE`, `SET SESSION AUTHORIZATION`, `SET app.*`, `RESET`, `DISCARD`, `DO`, `EXECUTE` y los `SET` que cambian cómo se lee el SQL; luego, la comprobación antes del `COMMIT` y `DISCARD ALL` al devolver la conexión.
- Evasiones del semgrep y del lint (`sql.raw` en piezas, `DO $$ … EXECUTE … $$`, SQL en una variable, `Reflect.get(db, 'enPlataforma')`): el semgrep queda como aviso temprano en el PR; la barrera es la guarda, que ve el texto ya armado. Lo que queda: (a) una función de la base (migración futura, extensión o pg-boss) que cambie rol, tienda o ámbito por dentro, porque la guarda solo ve el nombre de la función: si no los restaura, la frena la comprobación antes del `COMMIT` (T19a la prueba); si los restaura, la fuga es la función misma y solo la frena la revisión de la migración (ningún semgrep prohíbe `set_config` ni `SET ROLE` en migraciones; propuesta para T21); (b) la guarda supone `standard_conforming_strings = on` en la base y en los roles (T19a lo exige) y una codificación de cliente fija (T19b veda `SET client_encoding` y `SET NAMES`); (c) rechazos conservadores, no escapes: `SELECT $$set_config$$` o `$$do …$$` se rechazan aunque sean texto; (d) el import de `enPlataforma` por formas que el lint no ve solo lo frena la revisión del PR.
- `comprobarSesion` se conserva como defensa en profundidad (decisión de T19): es la única barrera contra (a) y cuesta una ida y vuelta por transacción.
- Cola compartida (`pgboss.job_common`): una tienda puede escribir `start_after` o `keep_until` infinitos o una `priority` alta, pero solo sobre sus trabajos (la unicidad va por su espacio de claves, B-1); la prioridad sí puede adelantar los suyos frente a los de otras tiendas en la misma cola, sin leerlos ni cambiarlos. Hoy ninguna tienda encola (solo `enPlataforma`): la primera spec que encole por tienda revisa la prioridad.
- Las consultas por la tabla padre `pgboss.job` no aplican la RLS de la partición, pero `app_*` no tienen ningún permiso sobre ella (`42501`); solo `regalos_cola` (worker) la lee. Una cola con `partition: true` crea su propia tabla sin RLS ni trigger: `app_*` no tienen permiso y no encolan ahí; quien la use replica `cola/0002` a `0004`.
- Un `id` de trabajo repetido devuelve `null` sin error: una tienda sabe que un id existe solo si lo adivina (UUID aleatorio que no se comparte entre tiendas). Aceptado.
- B-2 (`singleton_key` y `23505`): cerrado por el prefijo de tienda de `cola/0004`; el `23505` o el `null` solo responden sobre el espacio de claves de la propia tienda.
- Cambiar una política exige `DROP`/`ALTER POLICY`, prohibidos: se hace con una spec que enmienda la regla.

## Preguntas abiertas

Ninguna.

## Decisiones del usuario

- 2026-11-30: `tiendaId` a la sesión con `set_config('app.tienda_id', $1, true)` parametrizado y UUID validado al construir el contexto (opción A).
- 2026-11-30: el worker usa `enPlataforma` con un contexto de sistema; pg-boss conecta como `regalos_cola`, limitado al esquema `pgboss`, y `app_*` solo insertan trabajos (opción A).
- 2026-11-30: pruebas contra Postgres 18 real en Docker: el de `pnpm dev:docker` en local y un servicio del job en CI 2 (opción A).
- 2026-11-30: el arnés crea y borra T1 y T2 en cada corrida; el seed queda en 007 (opción A).
- 2026-11-30: tabla de prueba `notas_prueba`, declarada con `tablaDeTienda` en una migración solo de prueba (opción A).
