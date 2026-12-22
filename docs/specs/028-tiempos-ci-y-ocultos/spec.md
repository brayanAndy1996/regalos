# 028 · Tiempos de CI medidos y control de ocultos
Nivel: D · Estado: aprobada (2026-12-21) · Requerimientos: H-23, H-35, H-37, H-49, H-54 (tiempos); H-50 y 004/T18 (ocultos) · ADR: 0023 (`docs/adr/0023-respaldo-mecanico-de-tiempos-ci-y-ocultos.md`)

## Objetivo

Parar la línea tras 005: dos causas raíz de 004 y 005 que hoy solo cubre texto en plantillas y agentes pasan a guardas de CI: (1) ningún `timeout` de CI 2 sin medida registrada, y una corrida que se come el margen sale en rojo; (2) ningún oculto congelado sin su fila «EO-x ↔ CA-y» ni sin compilar, comprobado sin que nadie lea su contenido.

## Alcance

1. **Medidas** `.github/medidas-ci.json` (de devops): una entrada por job de `ci-completo.yml` y por fila de la matriz `mutantes`, con `job`, `paquete` (solo mutantes), `minutos` (job completo: instalar, compilar, preparar y correr), `fecha`, `forzado` (solo mutantes: medido con `--force`, H-49) y `evidencia` (ruta a un `resultados.md` o URL de una corrida de Actions).
2. **Guarda estática** `scripts/ci-tiempos.mjs` (Node sin dependencias, vale en Windows), en el mismo paso que `ci-matriz-mutantes.sh` del job `cambios` (corre en todo push, también de solo docs). Sale en rojo si: un job o fila no tiene medida, o una medida no tiene job o fila (huérfana); `timeout < 1,5 × minutos`; `1,5 × minutos > 360` (límite de GitHub: hay que partir el job); una medida de mutantes tiene `forzado: false`; la `evidencia` es una ruta que no existe. Exentos por una lista nombrada en el script con su motivo: `cambios` y `verificacion-final`.
3. **Guarda de la corrida** (`ci-tiempos.mjs --corrida <jobs.json>`) en «Verificación final», con `permissions: actions: read` solo en ese job: lee la duración real de cada job de la corrida (`gh api …/runs/{id}/attempts/{n}/jobs`) y sale en rojo si alguno usó más del 80 % de su `timeout` (medida vieja, H-54). Ignora jobs saltados o cancelados.
4. **Guarda de ocultos** `scripts/ci-ocultos.mjs` (Node), para cada `docs/specs/NNN-*/` con archivos `holdout/EO-<n>-*.test.ts`, salvo `_plantilla` y las specs de una lista nombrada con su motivo (003, 004 y 005: congelados antes de la regla y ya en la suite de regresión):
   a. **Índice** (job «Rutas por rol», todo push): cada `EO-<n>` tiene en `resultados.md` al menos una línea `EO-<n> ↔ CA-<m>[, CA-<k>…]: sin contradicción`; cada CA citado existe en `spec.md` (`**CA-<m>**`); ninguna línea cita un `EO` sin archivo. Solo mira nombres de archivo, nunca su contenido.
   b. **Tipos** (job `liviano`): existe `holdout/tsconfig.json` y `tsc --noEmit -p` sobre él sale con 0. La salida dice solo `NNN: EO-<n> · <k> errores de tipos`, sin texto del archivo ni del mensaje del compilador. El filtro `cambios` de `ci-liviano.yml` cuenta `docs/specs/*/holdout/**` como código, para que `liviano` no se salte.
5. **Documentación**: `_plantilla/tasks.md`, `devops.md`, `tester.md`, `04-metodologia.md` y §3 de `03-arquitectura.md` nombran las guardas; ADR 0023.

## Fuera de alcance

- `ci-liviano.yml`: corre en todo push; un `timeout` corto se ve al primer push.
- Una huella de los pasos del job que obligue a medir de nuevo: la guarda de la corrida mide en cada PR sin costo extra.
- Contradicciones de fondo entre un oculto y un CA (Riesgos conocidos) y migrar los ocultos de 003–005.

## Nivel de riesgo

1. Dinero o stock: no · scripts de CI y documentación.
2. Datos ajenos: no · no toca datos de tiendas ni clientes; los ocultos son de la fábrica.
3. Invisible: no · una guarda en rojo se ve en el PR.
4. Combinaciones o concurrencia: no · sin lógica de negocio.
5. Costo externo o cliente real: no · no envía mensajes.

Resultado → **D**; las pruebas de los dos scripts (`scripts/test/`, en `pnpm test:hooks`) son la evidencia de los CA.

## Criterios de aceptación

Datos inventados. «Rojo» = el script sale con 1 y un `::error::` que nombra el job, la fila o el EO; «verde» = sale con 0.

- **CA-1**: `medidas-ci.json` respalda los seis tiempos de hoy (aplicación, API, db, config, `integracion-docker`, `aislamiento-e2e`); los dos jobs sin medida registrada se miden con `CI=true` y la corrida completa, con log y duración en `resultados.md`; `ci-tiempos.mjs` sale verde e imprime `Tiempos de CI respaldados: 6 de 6`.
- **CA-2**: Con un flujo de prueba con la fila `{ etiqueta: prueba, paquete: packages/prueba, timeout: 30 }` y medida de 25,0 min: rojo, `packages/prueba: timeout 30 < 1,5 × 25,0 = 37,5`. Con `timeout: 38`: verde.
- **CA-3**: Rojo con: una fila sin medida; una medida sin fila; un job nuevo `pruebas-lentas` con `timeout-minutes: 20` sin medida; una medida de mutantes con `forzado: false`; `evidencia: docs/specs/999-nada/resultados.md`; medida de 250,0 min (`375 > 360`, el mensaje dice «parte el job»). `cambios` y `verificacion-final` sin medida: verde.
- **CA-4**: Con un `jobs.json` de prueba donde «Mutantes · db» va de 10:00:00 a 13:20:00 (200,0 min, timeout 240): rojo, `Mutantes · db: 200,0 de 240 min (83 %)` y «vuelve a medir con la corrida completa». Con 150,0 min: verde. Un job `skipped` o `cancelled`: no cuenta.
- **CA-5**: Con `docs/specs/090-prueba/` temporal: `holdout/EO-1-alta.test.ts` y `EO-2-baja.test.ts`, `spec.md` con CA-1 a CA-3 y `resultados.md` con solo `EO-1 ↔ CA-1, CA-3: sin contradicción`: rojo, `090: EO-2 sin fila «EO-2 ↔ CA-…» en resultados.md`. Al agregar `EO-2 ↔ CA-2: sin contradicción`: verde.
- **CA-6**: Rojo con: `EO-1 ↔ CA-7: sin contradicción` (CA-7 no existe); `EO-3 ↔ CA-1: sin contradicción` sin archivo EO-3; `EO-1 ↔ CA-1` sin «: sin contradicción». Las specs de la lista de exentas, `_plantilla` y una carpeta sin archivos `EO-*` (como 002): verde sin revisarlas.
- **CA-7**: En 090, con `EO-1` que contiene `const n: number = 'CANARIO-028'`: rojo, `090: EO-1 · 1 errores de tipos`. Sin `holdout/tsconfig.json`: rojo. Corregido: verde.
- **CA-8**: En ningún caso de CA-5 a CA-7 la salida (stdout y stderr) de `ci-ocultos.mjs` contiene `CANARIO-028` ni el texto del mensaje de `tsc`.
- **CA-9**: Con el repositorio real, `ci-ocultos.mjs` sale verde y lista las specs revisadas y las exentas con su motivo.
- **CA-10** (real, lo hace el orquestador): la rama desechable `prueba/028-timeout-sin-medida` (db con `timeout: 200`) deja rojo `cambios` de CI completo (lanzado a mano) y `prueba/028-oculto-sin-fila` (la 090 de CA-5) deja rojo «Rutas por rol»; enlaces en `resultados.md` y se borran las ramas. En el PR de 028, «Verificación final» en verde muestra cada duración real contra su `timeout`.
- **CA-11**: Documentación de Alcance 5 al día; H-35, H-49, H-50 y H-54 con el commit del ajuste; `pnpm test:hooks`, `pnpm lint` y `pnpm typecheck` en verde.

## Casos de oro que aplican

Ninguno.

## Riesgos conocidos

- Ninguna guarda ve si un oculto contradice un CA en el fondo: EO-3 y EO-5 de 005 (H-50) habrían pasado las dos. Lo mecánico es que la revisión quede escrita por EO y que compile; la barrera sigue siendo el tester y el paso 8.
- La guarda estática no sabe si la medida es cierta; la de la corrida la contrasta con la realidad en cada PR.
- Un error de tipos en un oculto le dice a quien implementa el número del EO afectado; se acepta frente a enterarse en el paso 8.

## Preguntas abiertas

Ninguna. La del 80 % quedó resuelta el 2026-12-21 (abajo).

## Decisiones del usuario

- 2026-12-01: «Spec D primero, luego 006» (parar la línea tras 005).
- 2026-12-21: spec aprobada. Si una corrida real termina en verde pero un job usó más del 80 % de su `timeout`, opción (a): «Verificación final» sale en rojo y no se fusiona hasta volver a medir y actualizar `.github/medidas-ci.json` (subiendo el `timeout` si hace falta). Descartado (b), solo un aviso: se ignora, como pasó con H-54.
