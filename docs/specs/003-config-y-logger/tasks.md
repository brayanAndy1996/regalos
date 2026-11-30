# 003 · Tareas

<!-- Cada tarea en 6 líneas o menos. Contexto = rutas exactas (y sección) que el agente lee; nada más. -->
<!-- Todo «Hecho cuando» de una tarea que escribe código incluye `pnpm lint` y `pnpm typecheck` en verde (Kaizen 002, H-7). -->
<!-- Las pruebas de bloqueo de rol (hook o CI) las ejecuta el orquestador desde la sesión principal, porque ningún rol puede hacer el commit de prueba. El borrado de ramas remotas desechables queda al usuario si la sesión no tiene permiso (Kaizen 002, H-9). -->
<!-- Cada commit lleva `Rol: <rol de la tarea>` y no mezcla roles. `packages/config`, `eslint.config.mjs` y `pnpm-lock.yaml` solo los escribe devops (§4 y hook): por eso el núcleo del logger es de devops y no de backend. -->

| ID | Rol | Modelo · esfuerzo | Depende de | TDD | ADV | ∥ | Estado |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T1 | devops | Sonnet · medium | — | — | — | — | hecha |
| T2 | tester | Opus · high | T1 | sí | — | T3, T4, T5 | hecha |
| T3 | tester | Opus · high | T1 | sí | — | T2, T4, T5 | hecha |
| T4 | tester | Opus · high | T1 | — | — | T2, T3, T5 | hecha |
| T5 | tester | Opus · high | T1 | sí | — | T2, T3, T4 | hecha |
| T6 | devops | Opus · high | T3 | — | — | — | hecha |
| T7 | devops | Sonnet · medium | T2, T6 | — | — | — | hecha |
| T8 | backend | Sonnet · medium | T5, T6, T7 | — | — | T9 | hecha |
| T9 | frontend | Sonnet · medium | T5, T7 | — | — | T8 | hecha |
| T10 | devops | Sonnet · medium | T8, T9 | — | — | — | hecha |
| T11 | adversario | Opus · high | T10 | — | sí | — | hecha |
| T12 | devops / backend / frontend | según el archivo | T11 | — | — | — | hecha |
| T13 | tester | Opus · high | T12 | — | — | — | pendiente |
| T14 | tester | Opus · high | T13 | — | — | — | pendiente |
| T15 | arquitecto | Opus · high | T14 | — | — | — | hecha (con cambios: T17 a T20) |
| T16 | devops | Sonnet · medium | T20 | — | — | — | pendiente |
| T17 | tester | Opus · high | T15 | sí | — | — | pendiente |
| T18 | devops | Sonnet · medium | T17 | — | — | T19 | pendiente |
| T19 | backend | Sonnet · medium | T17 | — | — | T18 | pendiente |
| T20 | tester | Opus · high | T18, T19 | — | — | — | pendiente |

T6 y T7 no van en paralelo: ambos son devops y comparten `packages/config/src/index.ts`.

### T1 · Esqueleto de `packages/config` (devops)
Contexto: `docs/specs/003-config-y-logger/plan.md` (Archivos, Contratos); `packages/config/package.json`; `packages/config/src/index.ts`
Hacer: export `./web`; dependencia `pino`; firmas y tipos del plan en `src/{entorno,esquemas,cargar,web}.ts` y `src/log/{campos,errores,logger,nest,proceso}.ts` que lanzan `no implementado`; `vitest.config.ts` con cobertura por archivo (líneas y ramas ≥ 90) en el script `cobertura`; `stryker.config.mjs` sobre `src/**` sin pruebas, `break: 80`, script `mutantes`; `pnpm-lock.yaml`
Hecho cuando: `pnpm --filter @regalos/config build` en verde; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T2 · Pruebas de config en rojo (tester)
Contexto: `docs/specs/003-config-y-logger/spec.md` (CA-1, CA-2, CA-4, CA-11, CA-12); `plan.md` (Contratos: config de servidor y web); `packages/config/src/{entorno,esquemas,cargar,web}.ts`; `packages/config/test/ayuda-eslint.mjs`
Hacer: `packages/config/src/{cargar,web}.test.ts` (esquemas, defectos por `ENTORNO`, congelada, `ErrorConfig` sin valores ni `cause`, orden de `variables`, salida con proceso falso) y `packages/config/test/config-web-clientes.test.mjs` (clientes: raíz prohibida, `/web` permitida); datos inventados de la spec
Hecho cuando: las pruebas fallan por `no implementado` o por la regla ausente, no por errores de tipos; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T3 · Pruebas del logger en rojo (tester)
Contexto: `spec.md` (CA-5 a CA-9); `plan.md` (Contratos: logger); `packages/config/src/log/{campos,errores,logger,nest,proceso}.ts`
Hacer: `packages/config/src/log/*.test.ts` con destino y `hora` inyectados: claves exactas, `descartados`, cada validación de `campos.ts`, `evento.invalido`, sin `\n`, `serializarError` (sin `message`, `stack`, `detail`, `cause`), adaptador de Nest, handlers con proceso falso; incluye propiedades con fast-check
Hecho cuando: las pruebas fallan por `no implementado`; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T4 · Escenarios ocultos (tester)
Contexto: `spec.md` (Escenarios ocultos, CA); `plan.md` (Contratos)
Hacer: 3 a 6 escenarios ejecutables en la carpeta de ocultos de esta spec, uno por riesgo, del más dañino al menos; ninguna otra tarea la lista ni la lee
Hecho cuando: cada escenario dice cómo correrlo y qué observa en la salida; fallan hoy por `no implementado`
Escalamientos: —

### T5 · Pruebas de arranque de procesos en rojo (tester)
Contexto: `spec.md` (CA-1 a CA-3, CA-8 a CA-11); `apps/api/src/main.ts`; `apps/worker/src/main.ts`; `packages/db/src/migrar.ts`; `apps/{panel,marketplace}/package.json`
Hacer: `apps/api/test/arranque.test.ts` (procesos reales: CA-1, CA-2, puerto de CA-3, CA-8 con un módulo de prueba que lanza, CA-9), `apps/worker/test/arranque.test.ts` (CA-1, CA-9, CA-10), `packages/db/test/migrar.test.ts` (CA-1, CA-10), `apps/{panel,marketplace}/test/arranque.test.ts` (CA-11)
Hecho cuando: fallan por el comportamiento actual, no por tipos; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si un paquete no puede correr procesos en sus pruebas, lo dice y para

### T6 · Núcleo del logger y serialización de errores (devops)
Contexto: `plan.md` (Contratos: logger); `docs/adr/0018-config-y-log.md` (Decisión: Log); `packages/config/src/log/*`
Hacer: `campos.ts`, `errores.ts`, `logger.ts`, `nest.ts`, `proceso.ts` hasta que pasen las pruebas de T3; sin tocar pruebas
Hecho cuando: `pnpm --filter @regalos/config test` en verde en `src/log`; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si una prueba contradice el plan, para y lo reporta

### T7 · Config de servidor y web (devops)
Contexto: `plan.md` (Contratos: config de servidor y web); `docs/adr/0018-config-y-log.md` (Decisión: Config); `infra/compose.dev.yml` (solo defectos); `packages/config/src/{entorno,esquemas,cargar,web,index}.ts`; `packages/config/eslint-base.mjs`
Hacer: esquemas, carga, `cargarConfigOSalir`, `@regalos/config/web` y la restricción de importación de clientes en `eslint-base.mjs` hasta que pasen las pruebas de T2
Hecho cuando: `pnpm --filter @regalos/config test` en verde; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T8 · Migrar api, worker y migraciones (backend)
Contexto: `plan.md` (Contratos); `apps/api/src/main.ts`; `apps/worker/src/main.ts`; `packages/db/src/migrar.ts`; `packages/db/drizzle.config.ts`
Hacer: `cargarConfigOSalir` + `crearLogger` + `instalarManejadoresProceso`; Nest con `crearLoggerNest` y `bufferLogs`; eventos de CA-10; sin `process.env` ni `console` en esos cuatro archivos
Hecho cuando: pruebas de T5 de api, worker y db en verde; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T9 · Panel y marketplace con `@regalos/config/web` (frontend)
Contexto: `plan.md` (Contratos: config web); `apps/{panel,marketplace}/src/app/page.tsx`; `apps/{panel,marketplace}/next.config.ts`; `apps/{panel,marketplace}/package.json`
Hacer: dependencia `@regalos/config` (el lockfile lo sube T10); `src/instrumentation.ts` con `validarConfigWebAlArrancar`; `page.tsx` (servidor) y `next.config.ts` con `cargarConfigWeb()`
Hecho cuando: pruebas de T5 de panel y marketplace en verde; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T10 · Exenciones y lockfile (devops)
Contexto: `spec.md` (CA-12); `eslint.config.mjs`; `pnpm-lock.yaml`
Hacer: la lista de exenciones queda con `apps/api/src/eco.ts` y `packages/db/src/conexion.ts`; `pnpm install` y commit del lockfile de T9
Hecho cuando: CA-12; `pnpm install --frozen-lockfile`, `pnpm test`, `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T11 · Ronda adversarial (adversario, sesión distinta)
Contexto: caja negra: `spec.md` y los procesos construidos; luego caja blanca: `packages/config/src/**` y los archivos de T8 y T9
Hacer: ~15 pruebas `*.adv.test.ts` junto al código atacado que intenten sacar datos inventados o secretos a la salida, inyectar líneas o romper el arranque; primero caja negra, después caja blanca
Hecho cuando: cada prueba pasa o falla con un hallazgo descrito en una línea; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T12 · Correcciones de la ronda adversarial (rol dueño del archivo)
Contexto: pruebas fallidas de T11 y el archivo de producción que señalan
Hacer: corregir sin tocar pruebas; un commit por rol (devops en `packages/config`, backend en api, worker y db, frontend en panel y marketplace); se omite si T11 no encontró nada
Hecho cuando: pruebas de T11 en verde; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si corregir exige cambiar el plan o el ADR, para y vuelve al arquitecto

### T13 · Mutation testing y cobertura (tester)
Contexto: `spec.md` (Escenarios ocultos y mutation testing); `packages/config/src/**`; `packages/config/stryker.config.mjs`
Hacer: correr `pnpm --filter @regalos/config cobertura` y `mutantes`; matar sobrevivientes con pruebas nuevas; justificar en una línea cada equivalente
Hecho cuando: cobertura ≥ 90 % por archivo (líneas y ramas) y mutantes muertos ≥ 80 %; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si un mutante solo muere cambiando producción, lo reporta

### T14 · Verificación (tester)
Contexto: `spec.md` (CA-1 a CA-13); escenarios ocultos de T4
Hacer: suite completa, ocultos, `pnpm dev:docker` con los 5 servicios (CA-3) y registro por CA en `docs/specs/003-config-y-logger/resultados.md`
Hecho cuando: CA-1 a CA-13 en verde con evidencia en `resultados.md`
Escalamientos: —

### T15 · Revisión final (arquitecto)
Contexto: `plan.md`; `docs/adr/0018-config-y-log.md`; diff de la rama `spec/003-config-y-logger` contra `main`
Hacer: revisar que el código cumple plan y ADR (campos permitidos, errores, subruta web, exenciones); registrar la ronda en `docs/specs/ATAQUES.md`
Hecho cuando: aprobado o lista de cambios con archivo y motivo
Escalamientos: —

### T17 · Pruebas visibles de CA-11a y fixture del worker (tester)
Contexto: `spec.md` (Aclaraciones: CA-11a); `plan.md` (Contratos: config web; Decisiones: latido del worker); `packages/config/src/web.test.ts`; `apps/worker/test/fixtures/boss-simulado.mjs`
Hacer: en `web.test.ts`, con `window` definido después de importar: `cargarConfigWeb()` y `validarConfigWebAlArrancar()` lanzan, con `NEXT_RUNTIME=nodejs` y sin él, sin escribir en stderr ni llamar a `exit` (en rojo); `boss-simulado.mjs` abre un temporizador en `start` y lo cierra en `stop`, como el pg-boss real
Hecho cuando: las nuevas de `web.test.ts` fallan por la guarda ausente; `pnpm --filter @regalos/worker test` sigue en verde; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T18 · Guarda de `window` en cada función de `/web` (devops)
Contexto: `plan.md` (Contratos: config web, guarda de navegador); `packages/config/src/web.ts`; `eslint.config.mjs` (solo el comentario de exenciones)
Hacer: la misma guarda del módulo como primera instrucción de `cargarConfigWeb` y de `validarConfigWebAlArrancar`; corregir el comentario de `eslint.config.mjs`, que aún nombra el arranque del worker y las migraciones
Hecho cuando: pruebas de T17 en verde; cobertura y mutantes de `web.ts` en el umbral; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T19 · Quitar el latido del worker (backend)
Contexto: `plan.md` (Decisiones: latido del worker); `apps/worker/src/main.ts`
Hacer: quitar `setInterval` y `clearInterval` del latido
Hecho cuando: `pnpm --filter @regalos/worker test` en verde con el fixture de T17; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si el worker sale solo con pg-boss real (T20), se repone con el comentario del motivo

### T20 · Reverificación (tester)
Contexto: `spec.md` (CA-10, CA-11a, CA-13); escenarios ocultos de T4
Hacer: suite completa y ocultos; el worker con Postgres real (stack de `infra/compose.dev.yml` o `dist/main.js` contra él) sigue vivo 60 s tras `worker.listo` y cierra con 0 tras SIGTERM; anexar a `resultados.md`
Hecho cuando: CA-13 en verde con los 40 ocultos, y el worker sin latido sigue vivo
Escalamientos: si el worker sale solo, lo reporta (vuelve T19)

### T16 · Cierre (devops)
Contexto: `docs/specs/_plantilla/cierre.md`; `docs/specs/METRICAS.md`; `docs/specs/ESTADO.md`
Hacer: `cierre.md`, métricas, estado y PR a `main` con CI 2 en verde
Hecho cuando: PR abierto con CI 2 en verde y fusión pedida al usuario
Escalamientos: —
