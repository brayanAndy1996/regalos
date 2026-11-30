# 004 · Tareas

<!-- Cada tarea en 6 líneas o menos. Contexto = rutas exactas (y sección) que el agente lee; nada más. -->
<!-- Todo «Hecho cuando» de una tarea que escribe código incluye `pnpm lint` y `pnpm typecheck` en verde (Kaizen 002, H-7). -->
<!-- Las pruebas de bloqueo de rol (hook o CI) las ejecuta el orquestador desde la sesión principal, porque ningún rol puede hacer el commit de prueba. El borrado de ramas remotas desechables queda al usuario si la sesión no tiene permiso (Kaizen 002, H-9). -->
<!-- Las tareas de pruebas visibles del tester piden una prueba por cada punto de entrada de una regla de seguridad (importar y llamar, build y arranque), no solo la del CA literal (003, H-19). -->
<!-- El código de producción no se acomoda a un fixture: si una prueba necesita algo del entorno, lo da el fixture (003, T15). -->
<!-- Cada commit lleva `Rol: <rol de la tarea>` y no mezcla roles. Según §4 y el hook: `packages/db`, `packages/aplicacion`, `apps/api` y `apps/worker` los escribe backend; `packages/config` (semgrep, lint, esquemas), `eslint.config.mjs`, `turbo.json`, `package.json` raíz, `pnpm-lock.yaml`, `infra/` y `.github/workflows/` los escribe devops; `tests/**` y `**/test/**` solo tester y adversario. Backend y tester no hacen commit de `pnpm-lock.yaml`: lo regenera devops (T3). -->

| ID | Rol | Modelo · esfuerzo | Depende de | TDD | ADV | ∥ | Estado |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T1 | backend | Sonnet · medium | — | — | — | — | hecha |
| T2 | tester | Opus · high | T1 | sí | — | — | hecha |
| T3 | devops | Sonnet · medium | T1, T2 | — | — | T4 | hecha |
| T4 | devops | Sonnet · medium | T1 | — | — | T3 | hecha |
| T5 | tester | Opus · high | T3, T4 | sí | — | T6, T7, T8 | hecha |
| T6 | tester | Opus · high | T3, T4 | sí | — | T5, T7, T8 | hecha |
| T7 | tester | Opus · high | T3 | sí | — | T5, T6, T8 | hecha |
| T8 | tester | Opus · high | T3, T4 | — | — | T5, T6, T7 | hecha |
| T9 | devops | Opus · high | T7 | — | — | T10 | hecha |
| T10 | backend | Opus · high | T5, T6 | — | — | T9 | hecha |
| T11 | backend | Sonnet · medium | T10 | — | — | — | hecha |
| T12 | devops | Sonnet · medium | T9, T11 | — | — | — | hecha |
| T13 | adversario | Opus · high | T12 | — | sí | — | hecha |
| T14 | backend / devops | según el archivo | T13 | — | — | — | hecha |
| T15 | adversario | Opus · high | T14 | — | sí | — | hecha |
| T16 | backend / devops | según el archivo | T15 | — | — | — | hecha |
| T17 | tester | Opus · high | T14 (o T16) | — | — | — | hecha |
| T17b | backend | Opus · high | T17 | — | — | T17c | hecha |
| T17c | devops | Haiku · medium | T17 | — | — | T17b | hecha |
| T17d | tester | Opus · high | T17b | — | — | — | hecha |
| T18 | tester | Opus · high | T17d | — | — | — | hecha |
| T19 | arquitecto | Opus · high | T18 | — | — | — | hecha: aprobada tras T19a a T19c |
| T19a | tester | Opus · high | T19 | sí | — | T19c | hecha |
| T19b | backend | Sonnet · medium | T19a | — | — | T19c | hecha |
| T19c | devops | Haiku · medium | T19 | — | — | T19a, T19b | hecha |
| T20a | devops | Sonnet · medium | T19 | — | — | — | pendiente |
| T20 | devops | Sonnet · medium | T19 | — | — | — | pendiente |
| T21 | arquitecto | Opus · high | T19 | — | — | T20 | condicional |

T9 y T10 van en paralelo porque no comparten archivos; si las reglas de T9 marcan una migración de T10, lo resuelve T12 devolviéndolo a backend.

### T1 · Esqueleto de `packages/db` (backend)
Contexto: `docs/specs/004-aislamiento-tiendas/plan.md` (Archivos, Contratos); `docs/adr/0019-roles-postgres-y-envoltorios.md` (Decisión: Envoltorios); `packages/db/package.json`; `packages/db/src/*.ts`; `packages/config/stryker.config.mjs`
Hacer: firmas y tipos del contrato en `src/{contexto,envoltorios,tablas}.ts` que lanzan `no implementado`, exportados en `index.ts` (sin quitar aún lo que usa `eco`); scripts `test` (sin base), `test:pg`, `cobertura` (líneas y ramas ≥ 90 por archivo) y `mutantes`; `vitest.pg.config.ts` en serie; `stryker.config.mjs` sobre `src/{envoltorios,contexto,tablas,conexion}.ts` con el runner de `test:pg`, `concurrency: 1`, `break: 80`; devDependencies de Stryker y cobertura
Hecho cuando: `pnpm --filter @regalos/db build` en verde; `pnpm lint` y `pnpm typecheck` en verde (sin commit de `pnpm-lock.yaml`)
Escalamientos: —

### T2 · Arnés y paquete de `tests/aislamiento` (tester)
Contexto: `spec.md` (Criterios: datos inventados; Decisiones); `plan.md` (Contratos: Arnés, Variables); `docs/adr/0019-roles-postgres-y-envoltorios.md` (Políticas); `tests/aislamiento/package.json`; `packages/db/src/tablas.ts`
Hacer: `packages/db/test/arnes/` (URLs por `esquemaPruebasDb`, comprobar migraciones, aplicar `test/migraciones/0001_notas_prueba.sql` como migrador, sembrar y limpiar como admin); esa migración con `tablaDeTienda`, RLS forzada y las dos políticas; en `tests/aislamiento`: dependencias (`@regalos/db`, `@regalos/config`, `@regalos/aplicacion`, `pg`, `pg-boss`), script `test:pg`, `vitest.config.ts` en serie
Hecho cuando: el arnés compila y falla con «faltan migraciones» contra una base sin ellas; `pnpm lint` y `pnpm typecheck` en verde (sin commit de `pnpm-lock.yaml`)
Escalamientos: si el arnés necesita algo de producción que el plan no da, lo reporta

### T3 · Lockfile, esquemas de base y `test:pg` (devops)
Contexto: `plan.md` (Archivos; Contratos: Variables); `packages/config/src/esquemas.ts`, `src/index.ts`, `eslint-base.mjs`; `turbo.json`; `package.json`
Hacer: `pnpm-lock.yaml` con los cambios de T1 y T2; `esquemaDb`, `colaUrl` (`DATABASE_URL_COLA`) en worker y migraciones, `esquemaPruebasDb` (app, cola, migrador, admin), valores locales por usuario de ADR 0019; tarea `test:pg` en `turbo.json` y script raíz; `carpetasEnPlataforma` incluye rutas de prueba
Hecho cuando: `pnpm install --frozen-lockfile` y `pnpm build` en verde; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T4 · Usuarios de Postgres, Compose y CI 2 (devops)
Contexto: `docs/adr/0019-roles-postgres-y-envoltorios.md` (Decisión: Usuarios y roles; Pruebas); `plan.md` (Mutation testing); `infra/compose.dev.yml`; `.github/workflows/ci-completo.yml`; `packages/db/package.json` (scripts)
Hacer: `infra/postgres/usuarios.sh` (los 3 usuarios de login, `pgboss` de `regalos_cola`, revocar `CREATE`/`TEMPORARY` de `PUBLIC`; contraseñas por variable, sin literales que marque gitleaks) montado en el init de Postgres; URL por servicio (migrador, api, worker); en CI 2, servicio `postgres:18` con el script y migraciones en `aislamiento-e2e` y `mutantes`, que corren `test:pg`, `cobertura` y `mutantes` de verdad (arregla la guarda `ls` y falla si hay config y no corrió)
Hecho cuando: `pnpm dev:docker:limpiar && pnpm dev:docker` crea los usuarios y la API queda sana (el worker puede fallar hasta T11); `actionlint` (o revisión) del workflow sin errores; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si un servicio del job no puede montar el script, lo corre con `psql` tras el checkout

### T5 · Pruebas de envoltorios en rojo (tester)
Contexto: `spec.md` (CA-1 a CA-8, CA-11 tipo, CA-12 encolar); `plan.md` (Contratos, Riesgos); `packages/db/src/*.ts`; `packages/db/test/arnes/`; `packages/db/test/migrar*.test.ts`
Hacer: `packages/db/test/*.pg.test.ts`: cada CA por cada envoltorio y punto de entrada (éxito y error, estado de la conexión devuelta al pool, `tx` usado después, 40 simultáneos, constructores con entradas inválidas, log de CA-8 con el logger de 003, 1 y 0 trabajos con `dbParaBoss`); prueba de tipos de `{ tiendaId }`; ajustar `migrar*.test.ts` a los usuarios nuevos
Hecho cuando: corren y fallan por `no implementado` o por faltar migraciones, no por el arnés; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T6 · Pruebas de `tests/aislamiento` en rojo (tester)
Contexto: `spec.md` (CA-1, CA-2, CA-3, CA-6, CA-9, CA-10, CA-12 exportaciones); `plan.md` (Contratos, Decisiones); `docs/adr/0019-roles-postgres-y-envoltorios.md` (Usuarios y roles); `packages/db/test/arnes/`
Hacer: `co-09.test.ts` con la API pública de `@regalos/db`; `sin-envoltorio.test.ts` como `regalos_app` con `pg` crudo sobre las tres relaciones; `catalogo.test.ts` (`TABLAS_SIN_RLS = []`, falla con el nombre de la tabla); `roles.test.ts` (atributos, membresías, dueños, permisos de `app_publico`); `exportaciones.test.ts`
Hecho cuando: fallan por la razón esperada (faltan migraciones o envoltorios); `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T7 · Pruebas de reglas y esquemas en rojo (tester)
Contexto: `spec.md` (Alcance: semgrep y lint; CA-7 lint, CA-11); `plan.md` (Contratos: Variables; Decisiones: semgrep); `packages/config/test/{semgrep,aislamiento-db}.test.mjs`, `ayuda-herramientas.mjs`, `ayuda-eslint.mjs`; `packages/config/src/esquemas.ts`
Hacer: `packages/config/test/semgrep-004.test.mjs` con casos en línea por regla nueva (mayúsculas, minúsculas, `ONLY`, comillas, saltos de línea, y su correcto); casos de lint para el constructor de `ContextoTienda` y `enPlataforma` fuera de carpetas; pruebas de los esquemas nuevos
Hecho cuando: las de reglas fallan porque la regla no existe; las de esquemas pueden salir en verde (los hizo T3 para el arnés); `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T8 · Escenarios ocultos (tester)
Contexto: `spec.md` (Escenarios ocultos y mutation testing; Criterios); `plan.md` (Contratos, Riesgos); `packages/db/test/arnes/`
Hacer: de 3 a 6 escenarios en `docs/specs/004-aislamiento-tiendas/holdout/`, del más dañino al menos (CO-09 primero), contra Postgres real; ninguna otra tarea los lista ni los lee
Hecho cuando: cada escenario corre con el arnés y falla hoy por falta de implementación
Escalamientos: —

### T9 · Reglas de semgrep y lint (devops)
Contexto: `spec.md` (Alcance: semgrep y lint); `plan.md` (Decisiones: semgrep); `packages/config/semgrep/reglas/*.yaml`; `packages/config/semgrep/ejemplos/`; `packages/config/eslint-plugin-regalos/reglas/aislamiento-db.mjs`; pruebas de T7
Hacer: reglas de migraciones y de código de la spec, cada una con `violacion/` y `correcto/`; el `GRANT … TO regalos_app` actual solo admite la membresía con `INHERIT FALSE`; código excluye `envoltorios.ts` y rutas de prueba; lint del constructor de `ContextoTienda` (`packages/db`, pruebas, `apps/api/src/acceso`)
Hecho cuando: pruebas de T7 y `packages/config/test` en verde; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si una regla no puede distinguir un caso sin falsos positivos, lo reporta

### T10 · Migraciones y envoltorios (backend)
Contexto: `plan.md` (Archivos, Contratos, Riesgos); `docs/adr/0019-roles-postgres-y-envoltorios.md` (Decisión); `packages/db/src/*.ts`; `packages/db/migraciones/`
Hacer: migraciones de roles, `tiendas`, `publico.tiendas_activas` y `cola/0001_permisos.sql` según ADR 0019; `contexto`, `tablas`, `envoltorios` (cliente protegido, comprobación antes del `COMMIT`), `conexion` con `esquemaDb` y sin `process.env`; `migrar.ts` con pg-boss como `regalos_cola`; `index.ts` sin `obtenerDb`, `obtenerPool` ni `urlBase` (ajusta `adaptador-boss.ts` si el `Tx` cambia)
Hecho cuando: pruebas de T5 y T6 en verde con `test:pg`; `pnpm lint` y `pnpm typecheck` en verde (salvo lo que T11 resuelve en `aplicacion` y `api`)
Escalamientos: si un permiso de pg-boss exige más que insertar, lo reporta antes de concederlo

### T11 · Eco con `enPlataforma` y worker con `regalos_cola` (backend)
Contexto: `plan.md` (Archivos); `packages/aplicacion/src/{eco,index}.ts`; `apps/api/src/eco.ts`; `apps/api/package.json`; `apps/worker/src/main.ts`
Hacer: mover `encolarEco` a `packages/aplicacion/src/plataforma/eco.ts` dentro de `enPlataforma`; borrar `apps/api/src/eco.ts` y su script; el worker conecta pg-boss con `colaUrl`
Hecho cuando: `pnpm build` en verde; en `pnpm dev:docker` el worker registra `prueba.eco.procesado` para un trabajo encolado con `enPlataforma`; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T12 · H-6: sin exenciones y todo en verde (devops)
Contexto: `spec.md` (CA-12); `eslint.config.mjs`
Hacer: borrar el bloque de exenciones de `eco.ts` y `conexion.ts` (queda solo `adaptador-boss.ts`); correr la suite completa
Hecho cuando: `pnpm lint`, `pnpm typecheck`, `pnpm reglas`, `pnpm build`, `pnpm test` y `pnpm test:pg` en verde; si algo falla, lo devuelve al rol dueño del archivo sin desactivar reglas
Escalamientos: —

### T13 · Ronda adversarial 1 (adversario)
Contexto: `spec.md`; `plan.md` (Contratos, Riesgos); `docs/specs/ATAQUES.md`; luego (caja blanca) `packages/db/src/**`, `packages/db/migraciones/**`, `packages/config/semgrep/reglas/*.yaml`
Hacer: unas 15 pruebas `*.adv.test.ts` en `packages/db/test`, `tests/aislamiento` o `packages/config/test`: escalada con `SET ROLE`, `tx` que escapa, entrada hostil a los constructores, políticas que evaden semgrep y catálogo, fuga en logs, concurrencia; cada falla con severidad y causa raíz
Hecho cuando: hallazgos registrados (vía orquestador en `HALLAZGOS.md`); las que pasan quedan como regresión
Escalamientos: —

### T14 · Correcciones de la ronda 1 (backend / devops)
Contexto: hallazgos de T13 en `docs/specs/HALLAZGOS.md`; los archivos que nombra cada hallazgo
Hacer: corregir cada hallazgo en su carpeta (backend: `packages/db`, `apps`; devops: `packages/config`, `infra`, CI); un commit por rol
Hecho cuando: pruebas de T13 en verde y nada de T5 a T7 en rojo; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si una prueba adversarial parece mal, se escala; no se edita

### T15 · Ronda adversarial 2 (adversario, solo si T13 dejó hallazgos medios o altos)
Contexto: el de T13 y los hallazgos de T13
Hacer: hasta 15 pruebas sobre las correcciones y sus alrededores; es la última ronda
Hecho cuando: hallazgos registrados; las que pasan quedan como regresión
Escalamientos: —

### T16 · Correcciones de la ronda 2 (backend / devops, si T15 dejó hallazgos)
Contexto: hallazgos de T15; los archivos que nombra cada uno
Hacer: como T14
Hecho cuando: pruebas de T15 en verde; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T17 · Cobertura y mutantes de `packages/db` (tester)
Contexto: `spec.md` (Escenarios ocultos y mutation testing); `plan.md` (Mutation testing); `packages/db/src/**`; `packages/db/stryker.config.mjs`
Hacer: con Postgres de `pnpm dev:docker`, correr `pnpm --filter @regalos/db cobertura` y `mutantes` (y los de `@regalos/config` si su `src/` cambió); matar sobrevivientes con pruebas nuevas; justificar en una línea cada equivalente
Hecho cuando: cobertura ≥ 90 % por archivo (líneas y ramas) y mutantes muertos ≥ 80 %; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si un mutante solo muere cambiando producción, lo reporta

### T17b · Cerrar B-4 en el envoltorio (backend)
Contexto: `spec.md` (CA-8); `docs/adr/0019-roles-postgres-y-envoltorios.md` (guarda de transacción); `packages/db/src/envoltorios.ts`; `packages/db/test/ronda2.adv2.pg.test.ts` (solo la prueba B-4, no se edita)
Hacer: ampliar la guarda de `ClienteProtegido.query`, que ya rechaza `COMMIT`/`ROLLBACK`/`BEGIN`, para que mire el SQL final que llega a Postgres (no el código fuente), sin distinguir mayúsculas, comentarios ni espacios: rechazar `set_config` (también como identificador entre comillas o con escapes `U&"…"`), `SET [SESSION|LOCAL] ROLE`, `SET SESSION AUTHORIZATION`, `RESET`, `DISCARD`, `DO` y `EXECUTE`; error propio sin el texto del SQL. Lo único que cambia sesión es el envoltorio, por una vía interna que no pasa por la guarda
Hecho cuando: B-4 y el resto de `test:pg` de db en verde; `pnpm --filter @regalos/db mutantes` arranca; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si una prueba legítima del repo usa alguna de esas sentencias, lo reporta sin tocar la prueba

### T17c · `.stryker-tmp` ignorado (devops)
Contexto: `.gitignore`; `eslint.config.mjs`; `packages/config/eslint-base.mjs`
Hacer: ignorar `**/.stryker-tmp/` en git y en ESLint (los dos), sin tocar reglas
Hecho cuando: con un `.stryker-tmp` de ejemplo en `packages/db`, `git status` no lo lista y `pnpm lint` no lo mira
Escalamientos: —

### T17d · Pruebas al día con la guarda de T17b (tester)
Contexto: `spec.md` (CA-8); `packages/db/src/envoltorios.ts` (guarda de `ClienteProtegido.query`); `packages/db/test/ronda2.adv2.pg.test.ts` (B-4); `packages/db/test/ronda1.adv.pg.test.ts` («cambiar de rol a uno no autorizado» y «RESET ROLE deja… 42501»); `packages/db/stryker.config.mjs`
Hacer: (1) B-4 y las dos de ronda 1 siguen probando lo mismo (T2 no lee nada de T1, el rol no cambia) pero aceptan que la sentencia ya no llegue a Postgres: el envoltorio lanza `ContextoAlterado` con mensaje fijo sin SQL ni valores; conserva la aserción de que no se filtra ningún dato y el control de notas al final. (2) Pruebas unitarias directas de la tokenización de la guarda (grafías de `set_config`, `U&"…"`, `UESCAPE`, esquema, `$$`, `SET [LOCAL|SESSION] ROLE`, `SET SESSION AUTHORIZATION`, `RESET`, `DISCARD`, `DO`, `EXECUTE`, `SET app.*`; y variantes legítimas que deben pasar, como `SELECT` con la palabra en un literal o comentario si la guarda las admite). (3) Correr `cobertura` y `mutantes` de db: ≥ 90 % por archivo y ≥ 80 % de mutantes muertos; equivalentes justificados en `resultados.md`
Hecho cuando: `test:pg` de db y de tests-aislamiento 100 % en verde; `pnpm --filter @regalos/db mutantes` corre completo; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si una variante mala pasa la guarda, o una legítima la rechaza, lo reporta sin tocar `src/`

### T18 · Verificación final (tester)
Contexto: `spec.md` (Criterios); `docs/specs/004-aislamiento-tiendas/holdout/`; `docs/specs/004-aislamiento-tiendas/resultados.md`
Hacer: correr los ocultos y toda la suite contra Postgres real (`pnpm dev:docker` y CI 2), volver a correr cobertura y mutantes de db (con B-4 ya verde), verificar cada CA con evidencia (incluido `/api/salud` y el worker con `prueba.eco`), pasar los ocultos a la suite como regresión
Hecho cuando: cada CA con evidencia en `resultados.md`; ocultos en verde (si fallan con visibles en verde, hallazgo de sobreajuste)
Escalamientos: —

### T19 · Revisión final (arquitecto, paso 9)
Contexto: `spec.md`; `plan.md`; `docs/adr/0019-roles-postgres-y-envoltorios.md`; el diff de la rama contra `main`
Hacer: revisar el cambio completo contra el ADR (roles, políticas, envoltorios, reglas, CI 2 con mutantes reales)
Hecho cuando: aprobada, o con tareas nuevas en este archivo para lo que falte
Escalamientos: —

### T19a · `comprobarSesion` alcanzada y supuestos de lectura del SQL (tester)
Contexto: `spec.md` (Riesgos conocidos); `docs/adr/0019-roles-postgres-y-envoltorios.md` (Guarda de SQL final); `packages/db/src/envoltorios.ts`; `packages/db/test/arnes/`; `packages/db/test/guarda-sesion.pg.test.ts`
Hacer: (1) en el fixture (como admin, creada y borrada en la prueba, con `EXECUTE` a `app_*`) funciones SQL que llamen `set_config(…, true)` sobre `app.tienda_id`, `app.ambito` y `role` sin restaurarlos; cada una dentro de `enTienda`/`enPlataforma`/`enPublico` → `ContextoAlterado` con mensaje fijo, nada confirmado, conexión destruida (mata los mutantes de `comprobarSesion`); (2) la guarda rechaza `SET [LOCAL|SESSION] client_encoding …` y `SET NAMES …`; (3) como `regalos_app`, `standard_conforming_strings` es `on`
Hecho cuando: (1) y (3) en verde; (2) en rojo porque la guarda aún las deja pasar; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si (1) no llega a `comprobarSesion` por otra causa, lo reporta sin tocar `src/`

### T19b · Vedar `client_encoding` y `NAMES` en la guarda (backend)
Contexto: `docs/adr/0019-roles-postgres-y-envoltorios.md` (Guarda de SQL final); `packages/db/src/envoltorios.ts` (`PARAMETROS_VEDADOS`, `setVedado`); pruebas de T19a
Hacer: agregar `client_encoding` y `names` a los parámetros vedados (cambian cómo Postgres lee el texto que la guarda ya fichó, igual que `standard_conforming_strings`)
Hecho cuando: T19a y el resto de `test:pg` de db y de tests-aislamiento en verde; `pnpm --filter @regalos/db mutantes` corre completo y ≥ 80 %; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si una prueba o código legítimo usa esas sentencias, lo reporta

### T19c · Tiempo del job `mutantes` (devops)
Contexto: `.github/workflows/ci-completo.yml` (job `mutantes`); `scripts/ci-mutantes.sh`; `docs/specs/004-aislamiento-tiendas/plan.md` (Mutation testing)
Hacer: el job tiene `timeout-minutes: 30`, pero los mutantes de db tardaron 58 min en local (777, `concurrency: 1`) y en 004 corren también los de config y las dos coberturas: subir el límite con margen (p. ej. 150) o partir el job por paquete con su propio límite, sin bajar umbrales ni saltar paquetes
Hecho cuando: `actionlint` (o revisión) sin errores; el límite cubre el doble de lo medido; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si el tiempo en CI pasa de 6 h, lo reporta (límite de GitHub)

### T20a · El job `mutantes` falla en el PR #4 por herramientas faltantes (devops)
Contexto: `.github/workflows/ci-completo.yml` (job `mutantes`); `.github/workflows/ci-liviano.yml` (pasos «Instalar Python (para semgrep)» e «Instalar semgrep y gitleaks»); `scripts/ci-mutantes.sh`; log del PR #4 (`gh api repos/brayanAndy1996/regalos/actions/jobs/141885963818/logs`)
Hacer: el paso «Cobertura y mutantes» salió en 38 s con «gitleaks no está instalado y estamos en CI» y «semgrep no está instalado y estamos en CI» (las pruebas de `@regalos/config` corren en `cobertura`). Instalar semgrep y gitleaks en ese job igual que en `ci-liviano.yml` (misma versión de gitleaks, `gitleaks` en el PATH), sin saltar pruebas ni bajar umbrales. Antes de subir, reproducir lo que se pueda en local con `CI=true` y Postgres propio: `cobertura` de `@regalos/config` y de `@regalos/db` (los mutantes de db ya se midieron en 59 min; no los repitas) y revisar el log por otros pasos que fallen después de ese. Revisar también el aviso `password authentication failed for user "runner"` del log de Postgres y decir si es relevante
Hecho cuando: las dos coberturas pasan en local con `CI=true`; el job `mutantes` no falla por herramientas; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si aparece otro fallo que exija cambiar código fuera de `.github/`, `scripts/` o `infra/`, lo reporta sin tocarlo

### T20 · Cierre (devops, paso 10)
Contexto: `docs/specs/_plantilla/cierre.md`; `docs/specs/METRICAS.md`; `docs/specs/ESTADO.md`
Hacer: PR a `main` en español, CI completo en verde (con los jobs `aislamiento-e2e` y `mutantes` corriendo de verdad; su duración y los porcentajes de mutantes y cobertura de db van a `cierre.md`, porque `resultados.md` no tiene la corrida posterior a T19b), `cierre.md` con métricas (incluye `pnpm dev:docker:limpiar` una vez por volúmenes viejos); fusión según la regla del paso 10
Hecho cuando: PR fusionado o motivo de no fusión reportado
Escalamientos: —

### T21 · Ajustar la fábrica (arquitecto, paso 11, si hubo hallazgos medios o altos)
Contexto: `docs/specs/HALLAZGOS.md` (hallazgos de 004, incluido el job `mutantes` que nunca corrió); `docs/specs/ATAQUES.md`
Hacer: un cambio en la fábrica por hallazgo medio o alto (plantilla, agente, regla o spec D); ataques nuevos a `ATAQUES.md`; spec D al backlog para un semgrep que prohíba `set_config`, `SET ROLE` y `SET SESSION AUTHORIZATION` en migraciones (spec, Riesgos conocidos (a))
Hecho cuando: cada hallazgo medio o alto con su cambio o su spec D en el backlog
Escalamientos: —
