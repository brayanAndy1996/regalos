# 005 · Tareas

<!-- Cada tarea en 6 líneas o menos. Contexto = rutas exactas (y sección) que el agente lee; nada más. -->
<!-- Todo «Hecho cuando» de una tarea que escribe código incluye `pnpm lint` y `pnpm typecheck` en verde (Kaizen 002, H-7). -->
<!-- Las pruebas de bloqueo de rol (hook o CI) las ejecuta el orquestador desde la sesión principal, porque ningún rol puede hacer el commit de prueba (Kaizen 002, H-9). -->
<!-- Las tareas de pruebas visibles del tester piden una prueba por cada punto de entrada de una regla de seguridad (importar y llamar, app montada, build y arranque), no solo la del CA literal (003, H-19). -->
<!-- El código de producción no se acomoda a un fixture: si una prueba necesita algo del entorno, lo da el fixture (003, T15). -->
<!-- Toda tarea que crea o toca un job de CI lo ejecuta una vez antes de reportar: en el PR o, si no se puede, su equivalente local con `CI=true`, los mismos comandos, servicios y herramientas del job. Deja el log (comando, salida final, código de salida y duración) en su reporte; el tester lo pasa a `resultados.md` en T20. `timeout-minutes` sale de esa medida (≥ 1.5×), nunca a ojo (004, H-23, H-35, H-37). -->
<!-- Cada commit lleva `Rol: <rol de la tarea>` y no mezcla roles. Según §4 y `.claude/hooks/limites-rol.mjs`: `packages/contracts` y `docs/` los escribe arquitecto; `packages/{dominio,aplicacion,db,integraciones}`, `apps/api` y `apps/worker`, backend; `packages/config`, `infra/`, `.github/`, `scripts/`, `turbo.json`, `package.json` raíz y `pnpm-lock.yaml`, devops; `tests/**`, `**/test/**` y `**/*.test.*`, solo tester y adversario; `resultados.md`, solo tester; `cierre.md`, `METRICAS.md` y `ESTADO.md`, devops. Backend y tester no hacen commit de `pnpm-lock.yaml`: lo regenera devops (T3). -->

| ID | Rol | Modelo · esfuerzo | Depende de | TDD | ADV | ∥ | Estado |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T1 | arquitecto | Opus · high | — | — | — | — | hecha |
| T2 | backend | Sonnet · medium | T1 | — | — | — | hecha |
| T3 | devops | Sonnet · medium | T2 | — | — | — | hecha |
| T4 | devops | Sonnet · medium | T3 | — | — | T5 a T9 | hecha |
| T5 | tester | Opus · high | T3 | sí | — | T4, T6 a T9 | hecha |
| T6 | tester | Opus · high | T3 | sí | — | T4, T5, T7 a T9 | hecha |
| T7 | tester | Opus · high | T3 | sí | — | T4 a T6, T8, T9 | hecha |
| T8 | tester | Opus · high | T3 | sí | — | T4 a T7, T9 | hecha |
| T9 | tester | Opus · high | T3 | sí | — | T4 a T8 | hecha |
| T5b | tester | Opus · high | T5 | — | — | T9 | hecha |
| T9b | tester | Opus · high | T5b, T9 | — | — | — | hecha |
| T10 | backend | Opus · high | T9b | — | — | — | hecha |
| T10b | tester | Opus · high | T10 | — | — | — | hecha |
| T11 | backend | Opus · high | T6, T10b | — | — | — | hecha |
| T11b | devops | Haiku · medium | T11 | — | — | T11c | hecha |
| T11c | tester | Opus · high | T11 | — | — | T11b | hecha |
| T12 | backend | Opus · high | T7, T8, T11b, T11c | — | — | T13 | hecha |
| T13 | devops | Sonnet · medium | T8 | — | — | T12 | hecha |
| T12b | tester | Opus · high | T12 | — | — | T12c | hecha |
| T12c | devops | Haiku · medium | T12 | — | — | T12b | hecha |
| T14 | devops | Sonnet · medium | T4, T12b, T12c, T13 | — | — | — | hecha |
| T14a | backend | Opus · high | T14 | — | — | T14b | hecha: la prueba es inestable, pasa a T14c |
| T14b | devops | Sonnet · medium | T14 | — | — | T14a | hecha |
| T14c | tester | Opus · high | T14a | — | — | — | hecha |
| T15 | adversario | Opus · high | T14b, T14c | — | sí | — | hecha |
| T16a | arquitecto | Opus · high | T15 | — | — | T16b | hecha |
| T16b | backend | Opus · high | T15 | — | — | T16a | hecha |
| T16 | backend / devops | según el archivo | T16a, T16b | — | — | — | hecha |
| T17 | adversario | Opus · high | T16 | — | sí | — | hecha |
| T18a | backend | Opus · high | T17 | — | — | T18b | hecha |
| T18b | arquitecto | Opus · high | T17 | — | — | T18a | hecha |
| T18c | adversario | Opus · high | T18a, T18b | — | — | — | hecha |
| T18 | backend / devops | según el archivo | T18c | — | — | — | hecha |
| T19 | tester | Opus · high | T16 (o T18) | — | — | — | hecha |
| T19c | backend | Opus · high | T19 | — | — | — | hecha |
| T20 | devops | Sonnet · medium | T19, T19c | — | — | — | hecha |
| T20b | backend | Sonnet · medium | T20 | — | — | — | hecha |
| T21 | tester | Opus · high | T20 | — | — | — | hecha |
| T22 | arquitecto | Opus · high | T21 | — | — | — | hecha: cambios pedidos (`revision.md`; H-51 a H-53) |
| T22a | tester | Opus · high | T22 | sí | — | T22c | hecha |
| T22b | backend | Opus · high | T22a | — | — | T22c | hecha |
| T22e | tester | Opus · high | T22b | — | — | — | hecha |
| T22c | devops | Sonnet · medium | T22 | — | — | T22a, T22b | hecha |
| T22d | arquitecto | Opus · high | T22e, T22c | — | — | — | hecha: código aprobado; CI con T22f (`revision.md`) |
| T22f | devops | Sonnet · medium | T22d | — | — | — | hecha: `integracion-docker` (timeout 25 y Chromium con `--with-deps`) se mide en el runner del PR |
| T23 | devops | Sonnet · medium | T22f | — | — | — | pendiente |
| T24 | arquitecto | Opus · high | T23 | — | — | — | pendiente |

T5 a T9 van en paralelo: cada una escribe en carpetas de prueba distintas (T5 `packages/db/test` y `tests/aislamiento/test/{catalogo,roles}*`; T6 `packages/aplicacion/test`; T7 `apps/api/test`; T8 `tests/aislamiento/test/http*`, `packages/contracts/test`, `packages/config/test`, `tests/e2e`; T9 `holdout/`). T12 y T13 no comparten archivos.

Avisos de T2 y T3 para el tester: T5 actualiza la lista exacta de `tests/aislamiento/test/exportaciones.test.ts` (CA-12 de 004: `@regalos/db` ahora exporta `enAcceso`, `crearContextoAccesoGlobal` y `contextoAccesoDeTienda`); T8 actualiza las 12 pruebas rojas de `packages/config/test/cargar.test.ts` y `cargar.mut.test.ts` (forma nueva de `ConfigApi` con `panelUrl` y `proxyConfiable`; las variables de error ahora incluyen `PANEL_URL`). Como T4 a T9 corren en paralelo sobre el mismo árbol, cada agente hace el commit solo de sus rutas con `git commit --only -- <rutas>` (nunca `git add .`).

### T1 · Contrato `acceso` como código (arquitecto)
Contexto: `spec.md` (Alcance; CA-1, CA-10, CA-13 a CA-17); `plan.md` (Contratos; Decisiones: acceso declarado); `docs/adr/0010-contratos-orpc-zod.md` (Decisión); `packages/contracts/src/*.ts`; `packages/contracts/test/contrato.tipos.test.ts`
Hacer: `meta.ts` (`MetaAcceso`, `rutaPublica`, `rutaPara`), `errores.ts` (los 11 con estado), `acceso.ts` (rutas, `Celular`, `normalizarCelular`, `Contrasena`, `Usuario`, `UsuarioSesion`, `Rol`), `salud` con `rutaPublica()`, `contrato.acceso` en `index.ts`; `openapi.json` si el build lo genera
Hecho cuando: `pnpm --filter @regalos/contracts build` y la API compilan; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si oRPC 1.16.7 no admite la meta o los errores con estado como dice el plan, lo reporta y propone el ajuste

### T2 · Esqueleto de db, aplicación y API (backend)
Contexto: `plan.md` (Archivos, Contratos, Decisiones, Riesgos: leer la meta); `docs/adr/0020-rol-postgres-acceso.md` (Decisión: Envoltorio); `packages/db/src/{contexto,envoltorios,index}.ts`; `packages/db/package.json`, `stryker.config.mjs`; `packages/aplicacion/package.json`; `apps/api/src/*.ts`, `apps/api/package.json`
Hacer: firmas que lanzan `no implementado` para `reloj.ts`, `enAcceso` y sus constructores, tablas Drizzle de `acceso.ts`, casos de uso de `aplicacion/src/acceso` y controladores que implementan el contrato; `crearApp({ config, reloj, log })` usado por `main.ts`; scripts `test`, `test:pg`, `cobertura`, `mutantes` y configs de Vitest y Stryker en aplicación y API, y `acceso.ts` en el Stryker de db; dependencia `@node-rs/argon2`. Comprueba primero que el guard global puede leer la meta del procedimiento montado
Hecho cuando: `pnpm build` en verde; `pnpm lint` y `pnpm typecheck` en verde (sin commit de `pnpm-lock.yaml`)
Escalamientos: si la meta no se puede leer desde el guard global, lo escala al arquitecto antes de seguir (plan B del plan)

### T3 · Lockfile, config y `test:pg` (devops)
Contexto: `plan.md` (Archivos; Contratos: Variables; Decisiones: Logs); `packages/config/src/esquemas.ts`, `src/index.ts` y el archivo de campos permitidos del logger; `turbo.json`; `package.json`; `infra/compose.dev.yml`
Hacer: `pnpm-lock.yaml` con lo de T2; en `esquemaApi`, `panelUrl` (`PANEL_URL`, origen sin ruta, local `http://localhost:3001`, obligatoria en producción) y `proxyConfiable` (`API_PROXY_CONFIABLE`, IP o CIDR, vacía por defecto); campos `usuarioId`, `rol` y `motivo` permitidos; `PANEL_URL` en el servicio `api` de Compose; `test:pg` de aplicación y API en turbo
Hecho cuando: `pnpm install --frozen-lockfile`, `pnpm build` y `pnpm dev:docker` (API sana) en verde; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T4 · CI 2 con los paquetes nuevos (devops)
Contexto: `plan.md` (Mutation testing); `.github/workflows/ci-completo.yml` (jobs `aislamiento-e2e` y `mutantes`); `scripts/ci-mutantes.sh`
Hacer: `aislamiento-e2e` corre `test:pg` de `@regalos/aplicacion`, `@regalos/api` y `tests/aislamiento` con `PANEL_URL`; `mutantes` encuentra los tres `stryker.config.mjs` de 005 (sin bajar umbrales ni saltar paquetes)
Hecho cuando: corrida local con `CI=true`, Postgres propio y los mismos comandos del job (las pruebas aún pueden estar en rojo: se mira que corran y fallen por eso, no por el job); log y duración en el reporte; `actionlint` sin errores; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si un paso exige cambiar código fuera de `.github/`, `scripts/` o `infra/`, lo reporta

### T5 · Pruebas de base en rojo (tester)
Contexto: `spec.md` (CA-4, CA-14 cupo, CA-18; datos inventados); `plan.md` (Contratos: Tablas; Checklist); `docs/adr/0020-rol-postgres-acceso.md`; `packages/db/src/*.ts`; `packages/db/test/arnes/`; `tests/aislamiento/test/{catalogo,roles}*.test.ts`
Hacer: `packages/db/test/acceso*.pg.test.ts`: `enAcceso` global y de tienda (éxito, error, `tx` que escapa, conexión contaminada, `ContextoAlterado` por ámbito), cada permiso de ADR 0020 y una prueba `42501` por columna fuera de la lista, políticas de tienda (solo su vendedor), `CHECK` 23514, cupo e índice de celular con altas simultáneas; en `tests/aislamiento`, `app_acceso` en roles y las cuatro tablas en el catálogo
Hecho cuando: fallan por `no implementado` o por faltar la migración, no por el arnés; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T5b · Pruebas de base al día con la decisión de las marcas (tester)
Contexto: `docs/adr/0020-rol-postgres-acceso.md` (tabla «Quién escribe cada columna al insertar»); `packages/db/test/acceso-permisos.pg.test.ts`; `packages/db/test/acceso-tablas.pg.test.ts`
Hacer: el INSERT de `app_acceso` en `usuarios` es `(tienda_id, rol, nombre, celular, creado_en, actualizado_en)`: las marcas las pone la aplicación con la hora del Reloj y ninguna marca de las 4 tablas tiene `DEFAULT` (si falta, 23502); la base pone `id` (`uuidv7()`), `estado` (`DEFAULT 'activo'`) y `hash_contrasena` (NULL). Ajustar `acceso-permisos` (L53, L91-92, L102, L239-253, L361) y `acceso-tablas` (L217, L264; probar `column_default` de `usuarios` y que un alta sin `creado_en` da 23502)
Hecho cuando: siguen en rojo por la razón correcta (migración 0003 o `no implementado`); `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si otra prueba contradice la decisión, la lista con archivo y línea

### T6 · Pruebas de los casos de uso en rojo (tester)
Contexto: `spec.md` (CA-2, CA-3, CA-6, CA-7, CA-10 a CA-15, CA-19); `plan.md` (Contratos; Decisiones); `packages/aplicacion/src/acceso/**` (firmas); `packages/dominio/src/tiempo/reloj.ts`; `packages/db/test/arnes/`
Hacer: `packages/aplicacion/test/acceso/*.pg.test.ts` con `relojSimulado`: orden de `ingresar` (429 sin argon2, hash ficticio, mediana de tiempos), argon2 y reglas de contraseña, intentos por celular e IP con ventana y simultáneos, enlaces (24 h, anterior, dos usos simultáneos), cupo, último administrador simultáneo, a uno mismo, borrado de sesiones en la misma transacción, logs sin datos personales (logger de 003)
Hecho cuando: fallan por `no implementado`; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T7 · Pruebas HTTP de la API en rojo (tester)
Contexto: `spec.md` (CA-1, CA-4 a CA-9, CA-12 IP y reinicio, CA-15, CA-17, CA-19 400); `plan.md` (Contratos; Decisiones: acceso declarado, cookie, `Origin`, intentos); `apps/api/src/app.ts` (`crearApp`); `packages/db/test/arnes/`
Hacer: `apps/api/test/*.pg.test.ts` con la app montada por `crearApp` y `fetch` real: cookie y sus atributos, cada vía de CA-6 en `sesion` y `usuarios.listar`, CA-7 con reloj simulado, `Origin`, matriz de CA-15 por rol × ruta, recorrido de todas las rutas montadas (CA-17, una ruta sin meta impide arrancar), `X-Forwarded-For`, reinicio de la app con el conteo vivo, 400 sin eco
Hecho cuando: fallan por `no implementado`; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T8 · CO-09 por HTTP, contrato, config y cookie en navegador en rojo (tester)
Contexto: `spec.md` (CA-1, CA-10 largo, CA-16, CA-17); `plan.md` (Contratos; Riesgos: `__Host-`); `packages/contracts/src/{acceso,meta}.ts`; `packages/config/src/esquemas.ts`; `packages/config/test/aislamiento-db.test.mjs`; `tests/aislamiento/package.json`
Hacer: `tests/aislamiento/test/http*.pg.test.ts` que recorre el contrato y prueba toda ruta con `{id}` con la otra tienda (404 igual a inexistente, Beto intacto, `listar` solo T2); `packages/contracts/test`: toda ruta con meta, `Celular`, `Contrasena`; `packages/config/test`: `panelUrl`, `proxyConfiable` y lint de `enAcceso` y sus constructores fuera de `aplicacion/src/acceso`; `tests/e2e/acceso-cookie.spec.ts` en Chromium por el panel
Hecho cuando: fallan por la razón esperada (las de config pueden salir en verde por T3); `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T9 · Escenarios ocultos (tester)
Contexto: `spec.md` (Escenarios ocultos y mutation testing; Criterios); `plan.md` (Contratos, Riesgos); `packages/db/test/arnes/`; `apps/api/src/app.ts`
Hacer: de 3 a 6 escenarios en `docs/specs/005-acceso-y-sesiones/holdout/`, del más dañino al menos (sesión que sobrevive primero), por HTTP contra Postgres real; ninguna otra tarea los lista ni los lee
Hecho cuando: cada escenario corre y falla hoy por falta de implementación
Escalamientos: —

### T9b · Lint verde y marcas en pruebas y ocultos (tester)
Contexto: `docs/adr/0020-rol-postgres-acceso.md` (tabla «Quién escribe cada columna al insertar»); `packages/db/test/acceso-politicas.pg.test.ts` (L73, L180, L195); `docs/specs/005-acceso-y-sesiones/holdout/` (`comun.ts`, `preparar.mjs`, EO-1, EO-4)
Hacer: (1) `acceso-politicas`: los INSERT en `usuarios` llevan `creado_en` y `actualizado_en` (hora fija), L73 y L180 seguro, y revisar L195; (2) los ocultos: la siembra por SQL de `comun.ts` incluye las marcas de las 4 tablas (sin `DEFAULT` en la base, 23502 si faltan); (3) `pnpm lint` queda en verde sin desactivar reglas: sin `toFixed` ni `process.env` en `holdout/` (usa lo que las reglas permiten: variables por argumento o el fixture, como hacen los ocultos de 004)
Hecho cuando: `pnpm lint` y `pnpm typecheck` en verde; pruebas y ocultos siguen en rojo solo por la razón correcta (migración 0003 o `no implementado`)
Escalamientos: si una regla de lint impide una comprobación legítima de los ocultos, lo reporta como hallazgo; no la desactiva

### T10 · Migración y `enAcceso` (backend)
Contexto: `plan.md` (Contratos: Tablas); `docs/adr/0020-rol-postgres-acceso.md` (Decisión); `docs/adr/0019-roles-postgres-y-envoltorios.md` (Envoltorios, Guarda de SQL final); `packages/db/src/*.ts`; `packages/db/migraciones/`
Hacer: `0003_acceso.sql` (rol, membresía `INHERIT FALSE`, tablas, `CHECK`, índices, `ENABLE` + `FORCE`, políticas y permisos por columna de ADR 0020); `acceso.ts`, `contexto.ts` y `enAcceso` con el ámbito en la comprobación antes del `COMMIT`
Hecho cuando: pruebas de T5 en verde con `test:pg`; `pnpm reglas` sin hallazgos en la migración; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si un permiso o política exige más de lo que lista ADR 0020, lo reporta antes de concederlo

### T10b · Pruebas al día con la migración 0003 (tester)
Contexto: `docs/adr/0020-rol-postgres-acceso.md` (Decisión, permisos por columna); `packages/db/test/acceso-envoltorio.pg.test.ts` (L245-251), `acceso-permisos.pg.test.ts` (L54, L159, L182-185), `packages/db/test/arnes/migraciones.ts` (`ROLES`); `tests/aislamiento/test/politicas.pg.test.ts`, `regresion/04-permisos-de-mas.pg.test.ts`, `regresion/05-tabla-o-politica-que-escapa.pg.test.ts`; `docs/specs/005-acceso-y-sesiones/holdout/EO-5-tokens-y-enlaces.test.ts` (L218)
Hacer: (1) `acceso-envoltorio` L245: `intentos_ingreso` no se lee ni escribe dentro de `enAcceso(deTienda(…))` (42501, ADR 0020 y `acceso-politicas`): corregir la prueba, no la migración; (2) `acceso-permisos`: comparar `update` sin depender del orden, y la consulta de `has_sequence_privilege` filtra `relkind = 'S'` en una subconsulta que no dependa del plan; (3) `ROLES` del arnés incluye `app_acceso`; (4) pruebas de 004 al día con el diseño nuevo, sin debilitar lo que protegen: `politicas` (rol y tabla global `usuarios`), `regresion/04` (4 roles `app_*`), `regresion/05` (las diez políticas de acceso en la lista conocida); (5) gitleaks marca `holdout/EO-5…:218` (generic-api-key): cambiar el valor inventado para que no parezca una clave, sin allowlist
Hecho cuando: `test:pg` de `packages/db` y de `tests/aislamiento` en verde salvo `http-co09` (500 en `ingresar`, esperado hasta T11/T12); `pnpm reglas`, `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si una prueba de 004 protege algo que el diseño nuevo realmente rompe, lo reporta y no la cambia

### T11 · Casos de uso del acceso (backend)
Contexto: `plan.md` (Contratos; Decisiones); `docs/adr/0020-rol-postgres-acceso.md` (Validación de cada petición); `packages/aplicacion/src/**`; `packages/db/src/index.ts`; `packages/dominio/src/tiempo/reloj.ts`
Hacer: `reloj.ts`; en `aplicacion/src/acceso`: reglas (contraseña, comunes, política de sesión, intentos), tokens, argon2 con hash ficticio, `validarSesion` en una sentencia y los casos de uso de cada ruta con `enAcceso` según el alcance; eventos de log de CA-19
Hecho cuando: pruebas de T6 en verde; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si una prueba exige algo que contradice el plan, lo escala sin editarla

### T11b · Lockfile con `drizzle-orm` en aplicación (devops)
Contexto: `packages/aplicacion/package.json` (suma `drizzle-orm` 0.45.4, la misma versión que `packages/db`); `pnpm-lock.yaml`
Hacer: regenerar `pnpm-lock.yaml` (solo ese cambio) para que `pnpm install --frozen-lockfile` pase
Hecho cuando: `pnpm install --frozen-lockfile`, `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T11c · Prueba de 429 sin argon2 con hash real (tester)
Contexto: `packages/aplicacion/test/acceso/intentos.pg.test.ts` (L200, «el 429 no calcula argon2…»); `packages/aplicacion/test/acceso/ayuda.ts` (`hashBarato`, `hashReal`)
Hacer: con el hash barato de siembra (m=1024, t=1) argon2 cuesta ~1 ms, menos que una transacción, y la prueba es inviable; sembrar a Ana con `hashReal` en esa prueba (el código ya hace salir el 429 antes de argon2) y comprobar que la mediana del 429 es mucho menor que la del fallo
Hecho cuando: `test:pg` de aplicación 179 de 179 en verde sin flaky (3 corridas seguidas); `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si sigue inestable, propone otra forma de comprobar «no calcula argon2» (p. ej. espía del módulo) y lo reporta

### T12 · Guard, cookie y controladores (backend)
Contexto: `plan.md` (Contratos; Decisiones: acceso declarado, `Origin`, cookie, intentos); `apps/api/src/**`; `packages/aplicacion/src/acceso/index.ts`; `packages/config/src/esquemas.ts` (`esquemaApi`)
Hacer: en `apps/api/src/acceso`: guard global (meta del contrato, arranque que falla sin meta, `ContextoTienda` o `ContextoPlataforma` según el rol), `Origin`, cookie, `trust proxy` con `proxyConfiable`, filtro de errores sin eco; controladores de las 14 rutas
Hecho cuando: pruebas de T7 y T8 (salvo lint y config) en verde y la E2E de cookie en verde con `pnpm dev:docker`; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T12b · Pruebas al día con el guard y el arranque (tester)
Contexto: `apps/api/test/matriz-roles.pg.test.ts` (L108-113, L147-155); `apps/api/test/arranque.test.ts` (L55 y los casos CA-3, CA-8 y CA-9) y `apps/api/test/fixtures/modulo-que-lanza.mjs` (spec 003); `apps/api/src/acceso/` (solo para entender la meta); `plan.md` (Decisiones: acceso declarado)
Hacer: (1) `matriz-roles`: el `preparar` de `usuarios.reactivar` suspende a BETO, que es el actor del caso «vendedor»: su sesión muere y da 401, no 403; usar otro usuario como objetivo para que el caso pruebe el 403; (2) `arranque.test.ts`: `PANEL_URL` ya es obligatoria en producción (L55 espera `['DATABASE_URL']`: poner las variables que faltan en la fixture o ajustar la lista según el orden alfabético de CA-2 de 003), y `PruebaController` de la fixture declara su acceso con la meta (lo no declarado se niega) o usa una ruta del contrato, sin debilitar lo que protege la 003
Hecho cuando: `test:pg` de `apps/api` 203 de 203 y las pruebas de arranque de la 003 en verde; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si una prueba protege algo que el guard realmente rompe, lo reporta y no la cambia

### T12c · Ignorar los resultados de Playwright (devops)
Contexto: `.gitignore`; `tests/e2e/playwright.config.ts`; `packages/config/eslint-base.mjs`
Hacer: ignorar `tests/e2e/test-results/` y `tests/e2e/playwright-report/` en git y en ESLint, sin tocar reglas
Hecho cuando: con una carpeta `test-results` de ejemplo, `git status` no la lista y `pnpm lint` no la mira; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T13 · Lint de `enAcceso` (devops)
Contexto: `docs/adr/0020-rol-postgres-acceso.md` (Envoltorio: ESLint); `packages/config/eslint-plugin-regalos/reglas/aislamiento-db.mjs`; pruebas de lint de T8
Hacer: `enAcceso`, `crearContextoAccesoGlobal` y `contextoAccesoDeTienda` solo en `packages/aplicacion/src/acceso`, `packages/db` y pruebas, con los mismos accesos indirectos que ya revisa la regla (B-6 de 004)
Hecho cuando: pruebas de lint de T8 y `packages/config/test` en verde; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T14 · Todo en verde (devops)
Contexto: `eslint.config.mjs`; salida de los comandos
Hacer: correr la suite completa sin exenciones nuevas
Hecho cuando: `pnpm lint`, `pnpm typecheck`, `pnpm reglas`, `pnpm build`, `pnpm test` y `pnpm test:pg` en verde; lo que falle vuelve al rol dueño del archivo sin desactivar reglas
Escalamientos: —

### T14a · CA-5 con cookie alterada (backend)
Contexto: `packages/aplicacion/test/acceso/sesiones.pg.test.ts` (L99, CA-5: cookie con un carácter cambiado, otro formato o desconocida debe dar `NO_AUTENTICADO`); `packages/aplicacion/src/acceso/{validar-sesion,tokens}.ts`; `spec.md` (CA-5)
Hacer: reproducir con base limpia (1 fallo de 179); si es un defecto del código, corregirlo; si la prueba es incorrecta o inestable, no editarla: escalar con archivo y línea
Hecho cuando: `test:pg` de `packages/aplicacion` 179 de 179 en 3 corridas seguidas; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: prueba incorrecta o inestable

### T14b · `test:pg` de la raíz sin carreras entre paquetes (devops)
Contexto: `turbo.json` (`@regalos/tests-aislamiento#test:pg`, `@regalos/aplicacion#test:pg`, `@regalos/api#test:pg`; `passThroughEnv`); `package.json` (`test:pg`); `.github/workflows/ci-completo.yml` (job `aislamiento-e2e`)
Hacer: `pnpm test:pg` de la raíz da 70 fallos 401 en `tests/aislamiento/test/http-co09.pg.test.ts` porque corre en paralelo con aplicación y API sobre la misma base (con la base limpia y solo aislamiento pasa). Hacer que los `test:pg` de db, aplicación, API y tests-aislamiento corran en serie (dependencias de turbo o `--concurrency=1`), y revisar que `PANEL_URL` llegue por `passThroughEnv`; que CI 2 y local usen lo mismo
Hecho cuando: `pnpm test:pg` de la raíz con `CI=true` y Postgres propio en verde (salvo lo de T14a), y el job `aislamiento-e2e` ejecutado en local con los mismos comandos; `pnpm lint` y `pnpm typecheck` en verde; log y duración en el reporte
Escalamientos: si algún paquete no se puede serializar sin tocar código, lo reporta

### T14c · Prueba inestable de CA-5 (tester)
Contexto: `packages/aplicacion/test/acceso/sesiones.pg.test.ts` (L94-99); `packages/aplicacion/test/acceso/enlaces.pg.test.ts` (L152-160, `alterar`); informe de T14a
Hacer: `s.token.replaceAll('-', '+')` solo altera el token si contiene `-` (un token de 32 bytes en base64url no lo contiene en ~52 % de los casos) y entonces el candidato es el token válido. Forzar la alteración (p. ej. cambiar el primer o último carácter por otro que garantice ser distinto) en CA-5, y buscar el mismo patrón en `apps/api/test/`, `tests/aislamiento/test/` y `docs/specs/005-acceso-y-sesiones/holdout/` (EO-5 y otros) y corregirlo donde aparezca
Hecho cuando: `test:pg` de `packages/aplicacion` 179 de 179 en 10 corridas seguidas de la prueba de CA-5 (bucle); `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si el patrón aparece en una prueba que no es tuya, lo reporta

### T15 · Ronda adversarial 1 (adversario)
Contexto: `spec.md`; `plan.md` (Contratos, Riesgos); `docs/specs/ATAQUES.md`; luego (caja blanca) `packages/aplicacion/src/acceso/**`, `apps/api/src/acceso/**`, `packages/db/migraciones/0003_acceso.sql`, `packages/db/src/envoltorios.ts`
Hacer: unas 15 pruebas `*.adv.test.ts` en las carpetas de prueba de esos paquetes o en `tests/aislamiento`: sesión que sobrevive, escalada de rol o tienda, CO-09 por HTTP, enumeración por tiempo, tokens y enlaces forjados o simultáneos, cookie y `Origin` hostiles, entrada hostil, fuga en logs; cada falla con severidad y causa raíz
Hecho cuando: hallazgos registrados (vía orquestador en `HALLAZGOS.md`); las que pasan quedan como regresión
Escalamientos: —

### T16a · Contrato: NUL en `nombre` e identificadores en minúsculas (arquitecto)
Contexto: `packages/contracts/src/acceso.ts`; `apps/api/test/ronda1.adv.pg.test.ts` (ADV-15 y ADV-17); `HALLAZGOS.md` (H-39 y H-40)
Hacer: `nombre` (y todo texto libre del contrato `acceso`) rechaza NUL y caracteres de control (400 de zod); los identificadores `Uuid` del contrato se normalizan a minúsculas al validar
Hecho cuando: ADV-17 da 400 y `pnpm --filter @regalos/contracts test` en verde; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si normalizar cambia el tipo exportado de forma incompatible, lo reporta

### T16b · Ingreso con revalidación del hash (backend)
Contexto: `packages/aplicacion/src/acceso/{ingresar,usuarios}.ts`; `apps/api/test/ronda1.adv.pg.test.ts` (ADV-15 y ADV-16); `HALLAZGOS.md` (H-38 y H-39)
Hacer: al insertar la sesión, `ingresar` revalida en la misma transacción que el hash de la contraseña sigue siendo el que verificó (si cambió, falla como credenciales inválidas, sin sesión); `cambiarEstado` compara ids normalizados (el actor no se suspende ni se elimina a sí mismo en ninguna grafía)
Hecho cuando: ADV-15 y ADV-16 en verde (ADV-16 en 10 corridas seguidas); `test:pg` de aplicación y API en verde; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si la revalidación exige otra columna o permiso de `app_acceso`, lo reporta antes de tocar la migración

### T16 · Correcciones de la ronda 1 (backend / devops)
Contexto: hallazgos de T15 en `docs/specs/HALLAZGOS.md`; los archivos que nombra cada hallazgo
Hacer: corregir cada hallazgo en su carpeta; un commit por rol
Hecho cuando: pruebas de T15 en verde y nada de T5 a T8 en rojo; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si una prueba adversarial parece mal, se escala; no se edita

### T17 · Ronda adversarial 2 (adversario, solo si T15 dejó hallazgos medios o altos)
Contexto: el de T15 y los hallazgos de T15
Hacer: hasta 15 pruebas sobre las correcciones y sus alrededores; es la última ronda
Hecho cuando: hallazgos registrados; las que pasan quedan como regresión
Escalamientos: —

### T18a · Correcciones de la ronda 2 en aplicación y API (backend)
Contexto: `apps/api/test/ronda2.adv2.pg.test.ts` (ADV2-1, 2, 3, 4, 14); `HALLAZGOS.md` (H-42 a H-45); `packages/aplicacion/src/acceso/{ingresar,sesiones,intentos}.ts`; `apps/api/src/**` (parser y límite de cuerpo)
Hacer: (1) ADV2-2: `cambiarContrasena` revalida en la misma transacción que el hash sigue siendo el verificado, y se revisa toda función que comprueba una credencial y luego escribe en otra transacción; (2) ADV2-3/4: orden de bloqueo fijo (IP y celular en el mismo orden al reservar y al crear la sesión; documentarlo en el código) y que `reservarIntento` no tome como bloqueo la fila que otro ingreso correcto borró; (3) ADV2-14: límite de cuerpo de 100 KB y tipo de contenido aceptado (solo JSON) antes de leer el cuerpo, para toda ruta pública (413 o 415 sin leerlo entero); (4) ADV2-1 en parte: la revalidación de `ingresar` mira también `estado = 'activo'`
Hecho cuando: las pruebas ADV2-2, 3, 4 y 14 en verde (las de concurrencia en 10 corridas seguidas) y la parte de estado de ADV2-1; `test:pg` de aplicación y API en verde; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si algo exige tocar la migración o los permisos de `app_acceso`, lo reporta antes

### T18b · Contrato y riesgos conocidos (arquitecto)
Contexto: `packages/contracts/src/acceso.ts` (`textoLibre`, `Contrasena`); ADR 0021; `spec.md` (Riesgos conocidos); `HALLAZGOS.md` (H-45 a H-47)
Hacer: (1) ADV2-6: `textoLibre` y `Contrasena` rechazan cadenas con sustitutos UTF-16 sueltos (`isWellFormed`), con mensaje que no repite la entrada, y el ADR 0021 lo recoge; (2) en «Riesgos conocidos» de la spec: `cerrarSesiones` durante un ingreso en curso deja una sesión hasta su vigencia o hasta el siguiente cierre (ADV2-1), y el formato de `celular` solo lo garantiza la aplicación (ADV2-10)
Hecho cuando: ADV2-6 en verde; `pnpm --filter @regalos/contracts test` en verde; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T18c · Riesgos aceptados como pruebas de caracterización (adversario)
Contexto: `apps/api/test/ronda2.adv2.pg.test.ts` (ADV2-1 L108 y ADV2-10 L268); `spec.md` (Riesgos conocidos: ADV2-1 y ADV2-10)
Hacer: dos pruebas siguen en rojo por riesgos que la spec acepta y documenta (`cerrarSesiones` durante un ingreso en curso; `listar` con un celular guardado sin normalizar). Convertirlas en pruebas de caracterización que verifiquen el comportamiento documentado y apunten al riesgo conocido en un comentario (si cambia, la prueba avisa); los casos de `suspender` de ADV2-1, que ya se corrigieron, quedan como regresión normal; no se desactiva ninguna prueba
Hecho cuando: `test:pg` de `apps/api` 235 de 235; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T18 · Correcciones de la ronda 2 (backend / devops, si T17 dejó hallazgos)
Contexto: hallazgos de T17; los archivos que nombra cada uno
Hacer: como T16
Hecho cuando: pruebas de T17 en verde; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T19 · Cobertura y mutantes (tester)
Contexto: `spec.md` (Escenarios ocultos y mutation testing); `plan.md` (Mutation testing); `packages/aplicacion/src/acceso/**`; `apps/api/src/acceso/**`; `packages/db/src/{acceso,contexto,envoltorios}.ts`; los tres `stryker.config.mjs`
Hacer: con Postgres de `pnpm dev:docker`, `cobertura` y `mutantes` de `@regalos/aplicacion`, `@regalos/api` y `@regalos/db`; matar sobrevivientes con pruebas nuevas; justificar en una línea cada equivalente; anotar la duración de cada corrida
Hecho cuando: cobertura ≥ 90 % por archivo (líneas y ramas) y mutantes muertos ≥ 80 % en los tres; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si un mutante solo muere cambiando producción, lo reporta

### T19c · Bloqueo mortal en `exigirOtroAdministrador` (backend)
Contexto: `spec.md` (CA de bajas simultáneas de administradores: «nunca 500»); `packages/aplicacion/src/acceso/usuarios.ts` (`cambiarEstado`, `buscarGestionable`, `exigirOtroAdministrador`); `docs/specs/005-acceso-y-sesiones/resultados.md` (H-T19-2); `apps/api/test/ronda2.adv2.pg.test.ts` (ADV2-11)
Hacer: eliminar el 40P01 intermitente (candados en un orden único: administradores activos por `id` antes de tocar al objetivo, o equivalente; no vale solo reintentar sin explicar la causa). Sin cambiar el contrato ni las reglas de negocio. Si hace falta una prueba nueva, la pide al tester; la existente ADV2-11 repetida debe quedar estable
Hecho cuando: ADV2-11 repetida 40 veces seguidas sin un solo 500 (comando y salida en el reporte); `pnpm --filter @regalos/aplicacion test:pg`, `pnpm --filter @regalos/api test:pg`, `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si el orden de candados exige tocar el contrato o la migración, para y lo reporta

### T20 · Tiempo del job `mutantes` y CA-20 (devops)
Contexto: `.github/workflows/ci-completo.yml` (job `mutantes`); `scripts/ci-mutantes.sh`; duraciones de T19
Hacer: `apps/api/stryker.config.mjs` con `tempDirName: '../../.stryker-tmp'` (H-T19-1); `packages/db/vitest.pg.config.ts` con `acceso.ts` en `coverage.include` (H-T19-3); `timeout-minutes` = tiempo medido en T19 (aplicación 26 min, API 22 min, db 155 min con contención) × ≥ 1.5, mejor un job por paquete con su límite, o `ignoreStatic` en db (H-T19-5); `--force` donde se use `--incremental` (H-T19-6); comprobar CA-20 una vez: con el umbral subido por línea de comando, el script sale en rojo y muestra el puntaje
Hecho cuando: corrida local de `scripts/ci-mutantes.sh` con `CI=true` y Postgres propio: en verde con los umbrales reales y en rojo con el subido; logs y duración en el reporte; `actionlint` sin errores; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si el tiempo pasa de 6 h, lo reporta (límite de GitHub)

### T21 · Verificación final (tester)
Contexto: `spec.md` (Criterios; Lista de verificación de sesiones); `docs/specs/005-acceso-y-sesiones/holdout/`; `docs/specs/005-acceso-y-sesiones/resultados.md`; reportes de T4 y T20
Hacer: correr los ocultos y toda la suite contra Postgres real (`pnpm dev:docker` y CI 2), la E2E de cookie, cobertura y mutantes; cada CA y cada punto ASVS con evidencia; pasar los logs de T4 y T20 a `resultados.md`; pasar los ocultos a la suite como regresión
Hecho cuando: cada CA con evidencia en `resultados.md`; ocultos en verde (si fallan con visibles en verde, hallazgo de sobreajuste)
Escalamientos: —

### T22 · Revisión final (arquitecto, paso 9)
Contexto: `spec.md`; `plan.md`; `docs/adr/0020-rol-postgres-acceso.md`; el diff de la rama contra `main`
Hacer: revisar el cambio completo contra el plan y el ADR (permisos por columna, políticas, guard, cookie, intentos, mutantes reales en CI 2)
Hecho cuando: aprobada, o con tareas nuevas en este archivo para lo que falte
Escalamientos: —

### T22a · Prueba roja: interbloqueos de enlaces frente a `eliminar` (tester)
Contexto: `docs/specs/005-acceso-y-sesiones/revision.md` (H-51); `packages/aplicacion/src/acceso/{restablecer,usuarios,datos}.ts`; `packages/aplicacion/test/acceso/ayuda.ts` (`duranteCambio`, `esperarBloqueo`); `apps/api/test/ronda2.adv2.pg.test.ts` (ADV2-11, como modelo de repetición)
Hacer: pruebas en `packages/aplicacion/test/acceso/` que fuercen el cruce, no que lo esperen al azar: (a) `restablecer` del enlace de Beto mientras Ana lo elimina; (b) `generarEnlace` de Dante sobre Beto, que ya tiene un enlace, mientras Ana lo elimina. En los dos casos, ninguna llamada termina en un error que no sea con nombre (nunca `40P01` ni 500). Si `eliminar` gana, `restablecer` da `ENLACE_INVALIDO` y no queda enlace de Beto. Si gana `restablecer`, la eliminación termina después y Beto queda eliminado, sin sesiones ni enlaces. Cada caso se repite ≥ 40 veces. Una de las dos también por HTTP en `apps/api/test/`
Hecho cuando: las pruebas fallan hoy con `40P01` en al menos un caso (salida en el reporte) y no fallan por otra causa; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si no se puede forzar el cruce sin tocar producción, lo reporta con la prueba más cercana que consiga

### T22b · Orden único de candados en el acceso (backend)
Contexto: `revision.md` (H-51); `packages/aplicacion/src/acceso/{restablecer,usuarios,datos}.ts`; pruebas de T22a
Hacer: toda transacción que toque sesiones, enlaces o intentos de un usuario toma primero su fila de `usuarios` (`FOR UPDATE` o `FOR NO KEY UPDATE`), igual que `cambiarEstado`. En `restablecer`: ubicar el enlace sin bloquearlo, bloquear al usuario, y recién entonces `DELETE … RETURNING` con el mismo `usuario_id`, el `UPDATE` y lo demás; se sugiere calcular argon2 fuera de la transacción, después de comprobar que el enlace vale, sin gastarlo antes. En `generarEnlace`: bloquear al objetivo (y comprobar que sigue gestionable) antes de borrar o crear enlaces. Sin cambiar el contrato, la migración ni las reglas de negocio: un enlace sigue siendo de un solo uso (dos usos simultáneos → exactamente uno) y no se gasta si algo falla. Documentar el orden en el comentario de `bloquearObjetivoYAdministradores` o en `datos.ts`
Hecho cuando: T22a en verde repetida 40 veces (comando y salida en el reporte); `pnpm --filter @regalos/aplicacion test:pg`, `pnpm --filter @regalos/api test:pg` y `pnpm --filter @regalos/tests-aislamiento test:pg` en verde; `stryker run --mutate` de los archivos cambiados con `--force` ≥ 80 % y cobertura ≥ 90 % por archivo; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si el orden exige tocar el contrato o la migración, para y lo reporta

### T22c · `packages/config` en la matriz de mutantes y E2E de la cookie en CI 2 (devops)
Contexto: `revision.md` (H-52, H-53); `.github/workflows/ci-completo.yml` (jobs `mutantes`, `integracion-docker` y `aislamiento-e2e`); `scripts/ci-mutantes.sh`; `packages/config/stryker.config.mjs`; `tests/e2e/{package.json,playwright.config.ts,acceso-cookie.spec.ts}`
Hacer: (1) sumar `packages/config` a la matriz de `mutantes`, con `timeout` = la duración medida en local × ≥ 1,5. (2) Una guarda que falle si algún `stryker.config.mjs` de `apps/*` o `packages/*` no tiene su fila en la matriz (matriz generada desde los archivos, o un paso que compare las dos listas), para que no vuelva a salir un paquete sin aviso. (3) Correr `test:e2e` (Chromium) en CI contra la pila de `docker compose` (sugerido: en `integracion-docker`, que ya la levanta), con `timeout-minutes` ajustado. (4) Quitar el comentario «tests/e2e aún no tiene pruebas». Sin bajar umbrales ni saltar paquetes
Hecho cuando: corrida local de `scripts/ci-mutantes.sh "" --paquete packages/config` con `CI=true`, en verde con el umbral real (puntaje y duración en el reporte; si queda bajo 80, lo reporta y no baja el umbral); la guarda en rojo con una fila borrada y en verde con todas; `test:e2e` en verde con la pila levantada desde un clon limpio; `actionlint` sin errores; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si config queda bajo el umbral, lo reporta para una tarea del tester; si Playwright no puede correr en el runner, lo reporta con el error

### T22e · Ajustar el control de `mutantes-t19` al nuevo `restablecer` (tester)
Contexto: reporte de T22b (el control «un token bien formado sí llega a la tabla de enlaces», `packages/aplicacion/test/acceso/mutantes-t19.pg.test.ts:280`, espera un `DELETE` sobre `enlaces_acceso` aunque no haya enlace; ahora `restablecer` solo hace un `SELECT` antes de bloquear al usuario); `packages/aplicacion/src/acceso/restablecer.ts`
Hacer: cambiar el disparador a `SELECT` o comprobar otra cosa que el código sí haga, sin perder lo que la prueba protege (que un token mal formado no llegue a la tabla y uno bien formado sí). Revisar que los 8 casos de token mal formado sigan matando el mutante de la guarda; si no lo hacen, ajustarlos. Volver a medir `restablecer.ts` con `stryker --mutate src/acceso/restablecer.ts --force`
Hecho cuando: `pnpm --filter @regalos/aplicacion test:pg` 300/300; `restablecer.ts` ≥ 80 % de mutantes y ≥ 90 % de cobertura; `pnpm lint` y `pnpm typecheck` en verde; anotar en `resultados.md` los puntajes finales de los 4 archivos de T22b (datos 100, restablecer, sesiones 100, usuarios 95,88)
Escalamientos: si algo solo se arregla en producción, lo reporta

### T22d · Revisión de T22a a T22e (arquitecto)
Contexto: `revision.md`; el diff de T22a a T22c
Hacer: comprobar el orden de candados en todo el módulo de acceso (no solo en los dos casos de H-51), la guarda de la matriz y la E2E en CI; actualizar `revision.md` con el veredicto
Hecho cuando: aprobada, o con tareas nuevas en este archivo
Escalamientos: —

### T22f · Tiempos de CI 2 medidos de nuevo y guarda sin filas comentadas (devops)
Contexto: `revision.md` (sección «Segunda vuelta (T22d)»); `.github/workflows/ci-completo.yml` (jobs `mutantes` e `integracion-docker`); `scripts/ci-matriz-mutantes.sh`; `scripts/ci-mutantes.sh`
Hacer: (1) volver a medir con `CI=true` y Postgres propio `scripts/ci-mutantes.sh "" --paquete packages/aplicacion` y `--paquete apps/api`: T22a, T22b y T22e sumaron pruebas de 40 repeticiones con pausas, y los 40 y 35 min salen de T19. Medir también instalar, compilar y preparar Postgres. `timeout` = (script + preparación) × ≥ 1,5, también en config. (2) Medir `integracion-docker` completo, con la pila desde un clon limpio, `playwright install --with-deps chromium` y `test:e2e`, y fijar su `timeout-minutes` con la misma regla (hoy 25, sin medir con la E2E). (3) `runs-on: ubuntu-24.04` en `integracion-docker`, para que `--with-deps` no dependa de cuándo cambie `ubuntu-latest`. (4) La guarda ignora las líneas comentadas: hoy una fila `# - { … paquete: packages/config … }` pasa como presente
Hecho cuando: logs con comando, salida final, código de salida y duración de cada medida; la guarda en rojo con la fila de config comentada y en verde con todas; `actionlint` sin errores; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si aplicación o API pasan de 120 min, lo reporta antes de subir el límite; si Chromium no se instala en el contenedor, lo dice y deja el paso (3) para que T23 lo vea en el runner

### T23 · Cierre (devops, paso 10)
Contexto: `docs/specs/_plantilla/cierre.md`; `docs/specs/METRICAS.md`; `docs/specs/ESTADO.md`
Hacer: PR a `main` en español, CI completo en verde (con `aislamiento-e2e` y `mutantes` corriendo de verdad; su duración y los porcentajes van a `cierre.md`), `cierre.md` con métricas; fusión según la regla del paso 10
Hecho cuando: PR fusionado o motivo de no fusión reportado
Escalamientos: —

### T24 · Ajustar la fábrica (arquitecto, paso 11, si hubo hallazgos medios o altos)
Contexto: `docs/specs/HALLAZGOS.md` (hallazgos de 005); `docs/specs/ATAQUES.md`
Hacer: un cambio en la fábrica por hallazgo medio o alto (plantilla, agente, regla o spec D); ataques nuevos a `ATAQUES.md` (sesiones, cookies, enumeración)
Hecho cuando: cada hallazgo medio o alto con su cambio o su spec D en el backlog
Escalamientos: —
