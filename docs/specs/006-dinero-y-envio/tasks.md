# 006 · Tareas

<!-- Cada tarea en 6 líneas o menos. Contexto = rutas exactas (y sección) que el agente lee; nada más. -->
<!-- Todo «Hecho cuando» de una tarea que escribe código incluye `pnpm lint` y `pnpm typecheck` en verde (Kaizen 002, H-7), sin tocar reglas ni ampliar exenciones (CA-22). -->
<!-- `packages/dominio` prueba contra `packages/contracts` compilado: `pnpm build` antes de sus pruebas. -->
<!-- Rutas por rol (`.claude/hooks/limites-rol.mjs`): `packages/contracts` y `docs/`, arquitecto; `packages/dominio`, backend; `.github/`, `scripts/` y `pnpm-lock.yaml`, devops; `**/test/**`, `tests/**` y los ocultos, tester (y adversario en sus pruebas); `resultados.md`, tester; `cierre.md` y `METRICAS.md`, devops. Arquitecto y backend no hacen commit de `pnpm-lock.yaml`: lo regenera devops (T3). -->
<!-- Commits: de un solo rol, `git commit --only -- <rutas>` (nunca `git add .`), con `git add -N <ruta>` antes si el archivo es nuevo; `Rol:`, `Co-Authored-By:` y `Claude-Session:` seguidos en el último párrafo, copiados del aviso de la sesión (005, H-56, H-59, H-61). -->
<!-- Solo el tester lee los ocultos. En comandos y mensajes de commit se escribe «ocultos», nunca el nombre de la carpeta (028, H-63). -->
<!-- Propiedades: semilla fija e impresa, la prueba afirma que el caso buscado ocurre (H-41) y, si pasa de 1 s con `--coverage`, lleva tiempo propio ≥ 6 × lo medido, también con la CPU cargada (H-64). Nada depende de la hora real ni del azar. -->
<!-- Toda corrección de un hallazgo busca la misma clase en el módulo y lista las funciones revisadas (005, H-42). -->
<!-- La guarda de tiempos se prueba con una copia local y con la corrida del PR: esta spec no crea ramas desechables (028, H-65). -->
<!-- Una tarea larga escribe su log a disco con `tee` en el scratchpad y commitea cada avance (005, H-60). -->

| ID | Rol | Modelo · esfuerzo | Depende de | TDD | ADV | ∥ | Estado |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T1 | arquitecto | Opus · high | — | — | — | — | pendiente |
| T2 | backend | Sonnet · medium | T1 | — | — | — | pendiente |
| T3 | devops | Haiku · medium | T2 | — | — | — | pendiente |
| T4 | tester | Opus · high | T3 | sí | — | T5 a T7 | pendiente |
| T5 | tester | Opus · high | T3 | sí | — | T4, T6, T7 | pendiente |
| T6 | tester | Sonnet · medium | T3 | sí | — | T4, T5, T7 | pendiente |
| T7 | tester | Opus · high | T3 | sí | — | T4 a T6 | pendiente |
| T8 | arquitecto | Opus · high | T4, T6, T7 | — | — | — | pendiente |
| T9 | backend | Opus · high | T5, T8 | — | — | — | pendiente |
| T10 | devops | Haiku · medium | T9 | — | — | — | pendiente |
| T11 | adversario | Opus · high | T10 | — | sí | — | pendiente |
| T12 | backend / arquitecto | Opus · high | T11 | — | — | un rol por carpeta | pendiente |
| T13 | adversario | Opus · high | T12 | — | sí | — | pendiente |
| T14 | backend / arquitecto | Opus · high | T13 | — | — | un rol por carpeta | pendiente |
| T15 | tester | Opus · high | T14 | — | — | — | pendiente |
| T16 | devops | Sonnet · medium | T15 | — | — | — | pendiente |
| T17 | tester | Sonnet · medium | T16 | — | — | — | pendiente |
| T18 | tester | Opus · high | T17 | — | — | — | pendiente |
| T19 | arquitecto | Opus · high | T18 | — | — | — | pendiente |
| T20 | tester | Haiku · medium | T19, PR en verde | — | — | — | pendiente |
| T21 | devops | Haiku · medium | T20 | — | — | — | pendiente |
| T22 | arquitecto | Opus · high | T21 | — | — | — | pendiente |

T4 a T7 escriben en carpetas distintas: T4 `packages/contracts/test`; T5 `packages/dominio/test`; T6 `apps/{panel,marketplace}/test` y `tests/e2e`; T7 los ocultos y `resultados.md`. Entre T1 y T16 no se abre el PR: `cambios` de CI 2 pediría las filas de mutantes que aún no existen.

### T1 · Contrato: tipos, firmas y configuración (arquitecto)
Contexto: `plan.md` (Contratos; Decisiones); `docs/adr/0024-conversion-a-lima-y-textos-para-personas.md`; `packages/contracts/{package.json,tsconfig.test.json}`, `src/{index,errores}.ts`; `packages/aplicacion/{package.json,stryker.config.mjs}` (versiones y forma)
Hacer: los cuatro archivos de `src` con tipos, esquemas con marca y la lista de `ErrorValor`; las funciones y las reglas de calendario lanzan `no implementado`. Scripts `test` (tipos y `vitest.zonas.config.ts`), `cobertura` y `mutantes`; configs de Vitest y Stryker; `fast-check`, `@vitest/coverage-v8` y Stryker como dependencias de desarrollo con versión fija
Hecho cuando: `pnpm build`, `pnpm lint` y `pnpm typecheck` en verde (sin commit de `pnpm-lock.yaml`); las pruebas de 005 del paquete pasan en las dos zonas
Escalamientos: —

### T2 · Esqueleto de `dominio` (backend)
Contexto: `plan.md` (Archivos; Contratos: `@regalos/dominio`; Decisiones: dos zonas); `packages/dominio/{package.json,tsconfig.json}`, `src/index.ts`; de `packages/contracts`: `package.json`, `tsconfig.test.json` y las configs de T1 como modelo
Hacer: firmas que lanzan `no implementado` en los cinco archivos del plan, exportadas en `index.ts`; `tsconfig.test.json`, configs de Vitest (una y dos zonas) y Stryker, scripts `test`, `cobertura` y `mutantes`, y las mismas dependencias de desarrollo que en T1
Hecho cuando: `pnpm build`, `pnpm lint` y `pnpm typecheck` en verde (sin commit de `pnpm-lock.yaml`)
Escalamientos: —

### T3 · Lockfile (devops)
Contexto: `packages/{contracts,dominio}/package.json`; `.gitignore`
Hacer: `pnpm-lock.yaml` con lo de T1 y T2; comprobar que `.stryker-tmp` y `coverage` de los dos paquetes quedan fuera de git y de ESLint
Hecho cuando: `pnpm install --frozen-lockfile`, `pnpm build`, `pnpm test`, `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T4 · Pruebas rojas del contrato (tester)
Contexto: `spec.md` (CA-1 a CA-3, CA-13 a CA-18, CA-20, CA-21); `plan.md` (Contratos: `@regalos/contracts`; Decisiones); `packages/contracts/src/{errores-valor,dinero,tiempo,textos}.ts`; `packages/contracts/vitest*.config.ts`; `packages/contracts/test/contrato.tipos.test.ts` (forma)
Hacer: pruebas de rango y mensaje fijo sin eco, prueba de tipos con `@ts-expect-error` (CA-3), texto y lectura de montos con todos los casos de la spec, ida y vuelta por propiedades (CA-16), desfase (también 1994 y años extremos) y texto de fechas, y zona pedida con `inject('zona')` (CA-21)
Hecho cuando: todo corre en las dos zonas y falla por `no implementado`, salvo tipos y zona; duración de cada propiedad anotada; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si el contrato no permite expresar un CA, lo reporta al arquitecto

### T5 · Pruebas rojas de `dominio` (tester)
Contexto: `spec.md` (CA-3 a CA-12, CA-17 a CA-19, CA-21; Mutantes previstos); `plan.md` (Contratos; Decisiones); `packages/dominio/src/**`, `vitest*.config.ts`, `tsconfig.test.json`
Hacer: aritmética, porcentajes, envío, reparto (CO-01, CO-03 y CO-10; orden y entrada sin modificar), propiedades de CA-12 con semilla fija que afirman que hubo redondeo y varios subpedidos, día y vigencia de Lima (también las horas inexistentes y repetidas de 1994), prueba de tipos y prueba de zona
Hecho cuando: todo corre en las dos zonas y falla por `no implementado`, salvo tipos y zona; cada mutante previsto tiene una prueba que lo mataría; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T6 · Uso en las apps y en el navegador (tester)
Contexto: `spec.md` (CA-13, CA-20, CA-22); `plan.md` (Decisiones: mismo texto en navegador); `apps/{panel,marketplace}/{package.json,test/arranque.test.ts}`; `tests/e2e/{package.json,playwright.config.ts}`; `packages/contracts/src/textos.ts`
Hacer: `test/textos.test.ts` en las dos apps, que importa `@regalos/contracts` como una app, compara un monto y una fecha y recorre las importaciones compiladas sin hallar `node:` ni librerías de servidor; `tests/e2e/textos-navegador.spec.ts`, que carga `textos` compilado en Chromium y compara cada caso con el mismo texto de Node y con el literal de la spec
Hecho cuando: las comparaciones de texto fallan por `no implementado` y la de importaciones pasa; job que las corre: `liviano` (apps) e `integracion-docker` (Chromium); `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si la raíz de `contracts` arrastra algo de servidor, lo reporta al arquitecto (subruta propia en `exports`)

### T7 · Escenarios ocultos (tester)
Contexto: `spec.md` completa; `plan.md` (Contratos; Decisiones); `docs/01-definiciones-base.md` (reglas de dinero y tiempo); casos CO-01, CO-03, CO-04 y CO-10 en `docs/02-requerimientos.md`; `packages/{contracts,dominio}/src/index.ts`
Hacer: de 3 a 6 archivos `EO-<n>-*.test.ts` en `docs/specs/006-dinero-y-envio/holdout/`, según «Escenarios ocultos» de la spec, con su `holdout/tsconfig.json`; crear `resultados.md` con la revisión de cada EO contra **todos** los CA, una línea `EO-<n> ↔ CA-<m>: sin contradicción` por EO (con los CA que toca)
Hecho cuando: cada EO corre y falla por `no implementado`, no por una aserción mal escrita; las aserciones de texto usan el literal de la spec o el mensaje fijo del contrato; `node scripts/ci-ocultos.mjs --indice` y `--tipos` en verde; `pnpm lint` en verde; congelados con este commit
Escalamientos: un CA ambiguo se escala antes de congelar

### T8 · Implementar el contrato (arquitecto)
Contexto: `plan.md` (Contratos; Decisiones); ADR 0024 (Decisión); `packages/contracts/src/{errores-valor,dinero,tiempo,textos}.ts`; salida de `pnpm --filter @regalos/contracts test` (no se editan las pruebas)
Hacer: el código mínimo hasta verde y luego refactor; `textos.ts` sin importar paquetes
Hecho cuando: pruebas de T4 y las de las apps de T6 en verde en las dos zonas; `pnpm build`, `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: una prueba que parezca mal se escala al tester

### T9 · Implementar `dominio` (backend)
Contexto: `plan.md` (Contratos: `@regalos/dominio`; Decisiones); `docs/adr/0016-convenciones-criticas.md` (Decisión: Dinero, Tiempo); ADR 0024 (Decisión); `packages/dominio/src/**`; `packages/contracts/src/{errores-valor,dinero,tiempo,textos}.ts`; salida de `pnpm --filter @regalos/dominio test`
Hacer: el código mínimo hasta verde y luego refactor; ningún valor de negocio fijo; `* / %` solo en `src/dinero`
Hecho cuando: pruebas de T5 en verde en las dos zonas; `pnpm build`, `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: si falta algo en el contrato, lo reporta y no lo agrega en `dominio`

### T10 · Todo en verde (devops)
Contexto: salida de los comandos
Hacer: correr la suite completa sin exenciones nuevas, y `textos-navegador.spec.ts` en Chromium
Hecho cuando: `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm reglas`, `pnpm build`, `pnpm test`, `pnpm test:hooks` y la prueba de Chromium en verde, con su salida final; lo que falle vuelve al rol dueño del archivo
Escalamientos: —

### T11 · Ronda adversarial 1 (adversario)
Contexto: `spec.md`; `plan.md` (Contratos; Decisiones; Riesgos); `docs/specs/ATAQUES.md` (Motor de precios, Liquidación, Entrada al contrato, Config y logger); luego (caja blanca) `packages/dominio/src/**` y los cuatro archivos de `packages/contracts/src` de esta spec
Hacer: unas 15 pruebas `*.adv.test.ts` en `packages/{contracts,dominio}/test`: redondeo en el límite y acumulado, desbordes, −0, tipos forzados desde JavaScript, listas dispersas o con getters que lanzan, `Date` con métodos cambiados, texto enorme o con dígitos y espacios de otros alfabetos, eco de la entrada en el error, cruces de día, 29 de febrero, años extremos y horas de 1994
Hecho cuando: cada falla con severidad y causa raíz (vía orquestador en `HALLAZGOS.md`); las que pasan quedan como regresión; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T12 · Correcciones de la ronda 1 (backend en `dominio`, arquitecto en `contracts`)
Contexto: hallazgos de T11; los archivos que nombra cada uno
Hacer: corregir, buscar la misma clase en todos los archivos de la spec y listar las funciones revisadas; un commit por rol
Hecho cuando: pruebas de T4, T5, T6 y T11 en verde; `pnpm lint` y `pnpm typecheck` en verde. Sin hallazgos: se marca «no hizo falta»
Escalamientos: si una prueba adversarial parece mal, se escala; no se edita

### T13 · Ronda adversarial 2 (adversario)
Contexto: hallazgos y correcciones de T11 y T12; los archivos de T11
Hacer: unas 15 pruebas `*.adv2.test.ts`: la clase de cada hallazgo de la ronda 1 en las demás funciones, y composiciones completas (texto del precio → descuento → reparto → texto). Se omite si la ronda 1 no dejó hallazgos medios ni altos (`docs/04-metodologia.md`, Pruebas adversariales), y se anota
Hecho cuando: como T11
Escalamientos: —

### T14 · Correcciones de la ronda 2 (backend / arquitecto)
Contexto: hallazgos de T13; los archivos que nombra cada uno
Hacer: como T12; si T13 se omitió o no dejó hallazgos, se marca «no hizo falta»
Hecho cuando: pruebas de T13 en verde y nada anterior en rojo; `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —

### T15 · Cobertura y mutantes (tester)
Contexto: `spec.md` (Mutantes previstos; CA-23); `plan.md` (Mutantes y tiempos); `packages/{contracts,dominio}/{stryker,vitest}.config.*`; los archivos que mutan
Hacer: `cobertura` y `mutantes --force` de los dos paquetes; matar sobrevivientes con pruebas nuevas; justificar en una línea cada equivalente; medir las propiedades con `--coverage` y con la CPU cargada, y darles tiempo propio si pasan de 1 s (H-64); anotar porcentajes y duración en `resultados.md`
Hecho cuando: cobertura ≥ 90 % por archivo (líneas y ramas) y mutantes muertos ≥ 80 % en los dos, con los mutantes previstos muertos; `pnpm lint` y `pnpm typecheck` en verde después de correr Stryker
Escalamientos: si un mutante solo muere cambiando producción, lo reporta

### T16 · Medir y sumar las dos filas de mutantes (devops)
Contexto: `plan.md` (Mutantes y tiempos); `docs/adr/0023-respaldo-mecanico-de-tiempos-ci-y-ocultos.md` (Decisión: Tiempos); `.github/workflows/ci-completo.yml` (job `mutantes`); `.github/medidas-ci.json`; `scripts/ci-mutantes.sh`
Hacer: en un clon limpio en el scratchpad, con `CI=true`, correr y cronometrar **el job completo** (instalar, semgrep y gitleaks, compilar, Postgres, script con `--paquete`) para `packages/dominio` y `packages/contracts`, con Stryker sin reutilizar resultados (`--force`). Con esa medida, y no antes, agregar las dos filas de la matriz (`timeout` = 2 × la medida, redondeado al múltiplo de 5 superior; nunca menos de 1,5 ×) y sus medidas (`forzado: true`, evidencia `docs/specs/006-dinero-y-envio/resultados.md`). En otra copia sin las pruebas de comisión, el mismo script sale en rojo (CA-23)
Hecho cuando: `scripts/ci-matriz-mutantes.sh` completa; `node scripts/ci-tiempos.mjs` imprime `8 de 8`; `actionlint` sin errores; `pnpm lint` y `pnpm typecheck` en verde; el reporte trae comando, salida final, código y duración de las tres corridas (el rojo de `test:hooks` por «6 de 6» lo resuelve T17)
Escalamientos: si no hay Docker o semgrep para medir el job completo, para y avisa; no estima

### T17 · Evidencia de la medida y guarda de ocho filas (tester)
Contexto: reporte de T16; `scripts/test/ci-tiempos.test.mjs` (pruebas CA-1 sobre el repositorio real); `docs/specs/006-dinero-y-envio/resultados.md`
Hacer: sección «Medidas de CI (T16)» en `resultados.md` con las dos medidas y el rojo de CA-23, tal como vienen; en la prueba de la guarda, ocho filas en vez de seis, con los dos paquetes nuevos
Hecho cuando: `pnpm test:hooks` y `pnpm lint` en verde; cada medida de `medidas-ci.json` coincide con su línea en `resultados.md`
Escalamientos: —

### T18 · Verificación (tester, paso 8)
Contexto: `spec.md` (CA); los ocultos de T7; `resultados.md`; reportes de T10 y T16
Hacer: correr los ocultos y la suite completa; evidencia de cada CA; pasar los ocultos a `packages/dominio/test/regresion-006/` como regresión, sin borrar los originales congelados
Hecho cuando: CA-1 a CA-22 con evidencia y CA-23 salvo el enlace del PR (T20); ocultos en verde (si fallan con las visibles en verde, hallazgo de sobreajuste); los dos modos de `ci-ocultos.mjs` y `pnpm lint` en verde
Escalamientos: —

### T19 · Revisión final (arquitecto, paso 9)
Contexto: `spec.md`; `plan.md`; ADR 0016 y 0024; el diff de la rama contra `main`, sin los ocultos
Hacer: revisar el cambio completo: una sola consulta a la zona de Lima, aritmética solo en `dominio/dinero`, mensajes sin eco, ninguna regla ni exención tocada, medidas reales en CI 2
Hecho cuando: aprobada, o con tareas nuevas en este archivo para lo que falte
Escalamientos: —

### T20 · Evidencia del PR (tester)
Contexto: enlace de la corrida del PR (lo pasa el orquestador, que abre el PR tras T19 con CI 1 en verde); `resultados.md`
Hacer: enlace, duración y puntaje de «Mutantes · dominio» y «Mutantes · contratos», y el enlace de `integracion-docker` con la prueba de Chromium. Va con los documentos de cierre, después de fusionar: un commit en el PR volvería a correr el CI completo (≈ 2 h)
Hecho cuando: CA-23 con los enlaces en `resultados.md`; ningún job pasó el 80 % de su `timeout`
Escalamientos: si alguno pasó el 80 %, vuelve a T16 (se mide de nuevo; no se sube el número a ojo)

### T21 · Cierre (devops, paso 10)
Contexto: `docs/specs/_plantilla/cierre.md`; `docs/specs/METRICAS.md`; `docs/specs/ESTADO.md`; `resultados.md` (solo los porcentajes y duraciones)
Hacer: `cierre.md` con métricas y la duración de cada job contra su `timeout`, fila de métricas y línea de ESTADO (sigue 007-tiendas-y-terminos)
Hecho cuando: «Rutas por rol» en verde; la fusión la hace el orquestador
Escalamientos: —

### T22 · Ajustar la fábrica (arquitecto, paso 11, si hubo hallazgos)
Contexto: `docs/specs/HALLAZGOS.md` (hallazgos de 006); `docs/specs/ATAQUES.md`
Hacer: un cambio en la fábrica por hallazgo medio o alto (plantilla, agente, regla o spec D); ataques nuevos que funcionaron a `ATAQUES.md` (Motor de precios, tiempo)
Hecho cuando: cada hallazgo medio o alto con su cambio o su spec D en el backlog
Escalamientos: —
