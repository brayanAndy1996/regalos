# 003 · Resultados

<!-- Evidencias de cada criterio. Sin tope. Ningún agente lo lee para trabajar. -->

T14 (tester), 2026-11-29/30, sobre HEAD `547845d`. Node 22.23.5, pnpm 10.28.0. Procesos con entorno limpio (`env -i PATH HOME`) y datos inventados de la spec.

| CA | Cómo se verificó | Resultado | Evidencia |
| --- | --- | --- | --- |
| CA-1 | `node dist/main.js` (api, worker) y `node dist/migrar.js` con `ENTORNO=produccion` sin `DATABASE_URL`; pruebas de arranque de api, worker y db | pasa | [CA-1](#ca-1) |
| CA-2 | api con `DATABASE_URL` de clave inventada y puerto 99999 y `PORT=abc`; prueba de arranque | pasa | [CA-2](#ca-2) |
| CA-3 | defectos con fuente vacía; prueba «escucha en 3000»; stack de `infra/compose.dev.yml` con 5 servicios | pasa (con nota) | [CA-3](#ca-3) |
| CA-4 | `Object.isFrozen` y bordes de `PORT` contra `dist` | pasa | [CA-4](#ca-4) |
| CA-5 | `log.info("pedido.creado", …)` contra `dist` | pasa | [CA-5](#ca-5-a-ca-7) |
| CA-6 | evento con dígitos, `*Id` no UUID, objeto, arreglo, saltos de línea | pasa | [CA-6](#ca-5-a-ca-7) |
| CA-7 | `Error` con celular y `code` SQLSTATE, de Node y el celular | pasa | [CA-7](#ca-5-a-ca-7) |
| CA-8 | prueba de arranque de api (proceso real, handler que lanza) y logs del contenedor api | pasa | [CA-8 a CA-10](#ca-8-a-ca-10) |
| CA-9 | pruebas de arranque de api y worker (rechazo y excepción no controlados) | pasa | [CA-8 a CA-10](#ca-8-a-ca-10) |
| CA-10 | prueba del worker; prueba de migraciones con Postgres levantado; logs de los contenedores | pasa | [CA-8 a CA-10](#ca-8-a-ca-10) |
| CA-11 | `next start` de panel y marketplace con `API_URL_INTERNA=no-es-url`; búsqueda en `.next/static` | pasa (con nota) | [CA-11](#ca-11) |
| CA-12 | `eslint.config.mjs` y `git grep process.env` | pasa | [CA-12](#ca-12) |
| CA-13 | lint, typecheck, build, test, cobertura, mutantes y ocultos | **falla**: 1 de 40 ocultos en rojo | [CA-13](#ca-13) |

## Hallazgos de la verificación

1. **Oculto EO-5, caso «con `window` definido, `validarConfigWebAlArrancar` lanza y no sale del proceso»: falla.** La implementación lanza al *evaluar el módulo* `@regalos/config/web` con `window` definido (lo comprueba una prueba visible), pero si `window` aparece después de importarlo, la función no lanza. El plan dice «Lanza si se evalúa con `window` definido», lo que admite ambas lecturas. No hay fuga: verifiqué que importar el `dist` con `window` definido lanza sin llamar a `exit` (ver [CA-13](#ca-13)). No es sobreajuste a las visibles en sentido estricto, sino una ambigüedad del contrato: decide el arquitecto (T15) si se agrega la guarda también dentro de la función (devops) o si el oculto se ajusta a la lectura «al evaluar el módulo».
2. **CA-11, nota:** con la URL inválida, `next start` falla primero al cargar `next.config.ts` (que llama a `cargarConfigWeb()`), no en `instrumentation.ts`. Por eso la salida es texto de Next con una pila de `ErrorConfig` y no la línea JSON de `validarConfigWebAlArrancar`. Cumple CA-11 (código ≠ 0, `config.invalida`, sin el valor), pero el camino de `instrumentation.ts` no se ejerce con `next start` real. Lo puede revisar el arquitecto.
3. **CA-3, nota de entorno:** en esta sesión en la nube, `pnpm dev:docker` falla al construir (`SELF_SIGNED_CERT_IN_CHAIN` al instalar pnpm) porque `infra/compose.dev.yml` no le pasa al build el secreto opcional `ca` que el `Dockerfile` admite. Construí las 5 imágenes con `docker build --secret id=ca,src=<CA del proxy>` y las mismas etiquetas, y luego corrí `docker compose -f infra/compose.dev.yml up -d --no-build --wait`. Esto no es del código de la spec, pero conviene un hallazgo de fábrica (cómo pasar la CA en la nube).
4. **Hook de rol:** el hook no deja al tester escribir en el scratchpad de la sesión (fuera del repo), así que los guiones de verificación se corrieron en línea con `node --input-type=module`. Hallazgo menor de fábrica.

## Evidencias

### Comandos del repositorio
```text
$ pnpm install --frozen-lockfile        → exit 0 · "Lockfile is up to date … Already up to date"
$ pnpm lint                             → exit 0 · sin avisos ni errores
$ pnpm typecheck --force                → exit 0 · Tasks: 18 successful, 18 total (0 cached)
$ pnpm build --force                    → exit 0 · Tasks: 11 successful, 11 total (0 cached)
$ pnpm test --force                     → exit 0 · Tasks: 21 successful, 21 total
  @regalos/config       25 archivos · 528 pruebas pasan
  @regalos/api           2 archivos ·   8 pasan
  @regalos/worker        2 archivos ·   5 pasan
  @regalos/db            2 archivos ·   2 pasan, 1 omitida (CA-10 de migraciones requiere Postgres; ver abajo, pasa con Postgres)
  @regalos/panel         1 archivo  ·   2 pasan
  @regalos/marketplace   1 archivo  ·   2 pasan
  @regalos/contracts     1 archivo  ·   2 pasan
```

### CA-1
```text
api         → exit=1 · 1 línea · {"nivel":"error","hora":"…","servicio":"api","evento":"config.invalida","variables":["DATABASE_URL"]}
worker      → exit=1 · 1 línea · {"nivel":"error","hora":"…","servicio":"worker","evento":"config.invalida","variables":["DATABASE_URL"]}
migraciones → exit=1 · 1 línea · {"nivel":"error","hora":"…","servicio":"migraciones","evento":"config.invalida","variables":["DATABASE_URL"]}
Pruebas: api, worker y db «CA-1: ENTORNO=produccion sin DATABASE_URL sale con 1 y una línea config.invalida» ✓
```

### CA-2
```text
DATABASE_URL=postgres://u:clave-INVENTADA-123@localhost:99999/x PORT=abc node dist/main.js
→ exit=1 · {"nivel":"error","hora":"…","servicio":"api","evento":"config.invalida","variables":["DATABASE_URL","PORT"]}
  sin clave-INVENTADA-123 · sin postgres:// · sin abc
Prueba: «CA-2: DATABASE_URL y PORT inválidos: sale con 1, variables en orden alfabético y sin filtrar valores» ✓
```

### CA-3
```text
cargarConfig(esquemaApi, {})  → {"entorno":"desarrollo","baseDatosUrl":"postgres://regalos:regalos_dev@localhost:5432/regalos","puerto":3000}
cargarConfigWeb({})           → {"entorno":"desarrollo","apiUrlInterna":"http://localhost:3000/api"}
Prueba api: «CA-3: sin .env ni ENTORNO escucha en el puerto 3000» ✓

docker compose -f infra/compose.dev.yml up -d --no-build --wait → exit 0 (imágenes construidas con el secreto ca, ver hallazgo 3)
SERVICE       STATE     STATUS
api           running   Up (healthy)   0.0.0.0:3000->3000
marketplace   running   Up             0.0.0.0:3002->3002
migrador      exited    Exited (0)
panel         running   Up             0.0.0.0:3001->3001
postgres      running   Up (healthy)   0.0.0.0:5432->5432
worker        running   Up
curl /api/salud → 200 · panel :3001 → 200 · marketplace :3002 → 200
Detenido al final con `docker compose … down` y dockerd apagado.
```

### CA-4
```text
Object.isFrozen: api true · worker true · web true
PORT "1" → 1 · "65535" → 65535
PORT "0", "65536", "3.5", "-1", " 80", "1e3" → ErrorConfig ["PORT"]
```

### CA-5 a CA-7
```text
CA-5  {"nivel":"info","hora":"…","servicio":"api","evento":"pedido.creado","pedidoId":"3f2b8c1e-…","duracionMs":12,"descartados":3}
      claves: nivel,hora,servicio,evento,pedidoId,duracionMs,descartados · sin celular, dirección ni dedicatoria
CA-6  log.info("pedido.987654321") → "evento":"evento.invalido"
      { pedidoId:"987654321", tiendaId:{…}, contexto:["x"], variables:["DATABASE_URL"] } → solo "variables":["DATABASE_URL"], "descartados":3
      evento y contexto con "\n" → una sola línea, "evento.invalido", "descartados":1, 0 saltos internos
CA-7  Error("falló para 987654321") con code "23505" → "error":{"tipo":"Error","codigo":"23505"} · sin mensaje, sin stack, sin celular
      code "ECONNRESET" → "codigo":"ECONNRESET" · code "987654321" → "codigo":"desconocido"
```

### CA-8 a CA-10
```text
api    «CA-8: los logs de Nest salen como nest.<nivel> con contexto; un handler que lanza responde 500 sin filtrar el celular» ✓
api    «CA-9: un unhandledRejection …» ✓ · «CA-9: un uncaughtException …» ✓
worker «CA-9: un unhandledRejection …» ✓ · «CA-9: un uncaughtException …» ✓
worker «CA-10: emite worker.listo, prueba.eco.procesado, boss.error, worker.cerrando y worker.cerrado con el formato del logger» ✓
db     «CA-10: emite migraciones.aplicadas con el formato del logger (requiere Postgres en localhost:5432)» ✓ (corrida con el Postgres del stack: 3 de 3 pasan)
Contenedores: api → {"…","evento":"nest.log","contexto":"NestApplication"} · worker → "worker.listo" · migrador → "migraciones.aplicadas"
Líneas que no son JSON en los logs de api, worker y migrador: 0, 0, 0
```

### CA-11
```text
API_URL_INTERNA=no-es-url next start -p 3901
panel        → exit=1 · contiene config.invalida · 0 apariciones de no-es-url
marketplace  → exit=1 · contiene config.invalida · 0 apariciones de no-es-url
  (salida: "Failed to load next.config.ts … ErrorConfig: config.invalida: API_URL_INTERNA … variables: [ 'API_URL_INTERNA' ]"; ver hallazgo 2)
.next/static tras `next build` con ENTORNO=produccion y una URL interna inventada: 0 archivos con el valor, 0 con "API_URL_INTERNA" (panel y marketplace)
Pruebas panel y marketplace «next start con API_URL_INTERNA=no-es-url sale con código ≠ 0, con config.invalida y sin el valor» ✓
```

### CA-12
```text
eslint.config.mjs, exenciones de sin-process-env/no-console: ['apps/api/src/eco.ts', 'packages/db/src/conexion.ts']
git grep "process.env" fuera de packages/config y docs, sin *.config.*:
  apps/api/src/eco.ts · packages/db/src/conexion.ts
  .claude/hooks/** (herramientas de la fábrica; exentos en eslint-base.mjs con '.claude/**' desde antes de esta spec, igual que en main)
```

### CA-13
```text
lint, typecheck, build, test: verde (arriba).

$ pnpm --filter @regalos/config cobertura → exit 0 · 25 archivos, 528 pruebas · umbral perFile 90 líneas/ramas
Archivo              líneas          ramas
src/cargar.ts        100 (16/16)     100 (6/6)
src/entorno.ts       100 (13/13)     100 (17/17)
src/esquemas.ts      100 (16/16)     100 (6/6)
src/index.ts         sin líneas ejecutables (solo reexporta)
src/web.ts           100 (15/15)     100 (8/8)
src/log/campos.ts    100 (47/47)     100 (49/49)
src/log/errores.ts   100 (24/24)     100 (21/21)
src/log/logger.ts    100 (15/15)     100 (10/10)
src/log/nest.ts      100 (13/13)     100 (6/6)
src/log/proceso.ts   100 (6/6)       100 (1/1)
Total                100 (165/165)   100 (124/124)   → confirma la cifra de T13

$ pnpm --filter @regalos/config mutantes → exit 0
All files 97.45 · muertos 453 · timeout 6 · sobreviven 12 · sin cobertura 0 · errores 1
campos.ts 95.88 (7 sobreviven) · errores.ts 100 · logger.ts 100 · nest.ts 90.91 (3) · proceso.ts 100
cargar.ts 100 · entorno.ts 100 · esquemas.ts 98.11 (1) · web.ts 97.30 (1, 1 error)
"Final mutation score of 97.45 is greater than or equal to break threshold 80" → confirma la cifra de T13

Escenarios ocultos (holdout/, solo el tester): 5 archivos, 40 casos → 39 pasan, 1 falla
  EO-1 · dato personal en un log             pasa
  EO-2 · dato personal en un error           pasa
  EO-3 · secreto impreso al validar          pasa
  EO-4 · línea falsa inyectada               pasa
  EO-5 · valor del servidor en el cliente    1 caso falla («con window definido, la función lanza y no sale»), resto pasa
         (incluye `next build` de panel y marketplace con 0 marcas del servidor en .next/static)
  Contraprueba: con window definido, importar packages/config/dist/web.js lanza Error y exit no se llama → sin fuga (hallazgo 1)
```

---

## T20 · Reverificación tras T17 a T19

T20 (tester), 2026-11-30, sobre HEAD `ce51d4e` (T17 `7bb6a45`, T18 `29cd721`, T19 `ce51d4e`). Node 22.23.5, pnpm 10.28.0. Sin cambios de código ni de pruebas.

| CA | Cómo se verificó | Resultado |
| --- | --- | --- |
| CA-10 (worker sin latido) | `apps/worker/dist/main.js` recién compilado contra el Postgres real de `infra/compose.dev.yml`, 62 s tras `worker.listo` y luego SIGTERM | pasa: sigue vivo, cierra con 0 |
| CA-11a | pruebas visibles de T17 en `web.test.ts` y el caso de EO-5 que fallaba en T14 | pasa |
| CA-13 | install, lint, typecheck, build (dos veces), test, cobertura, mutantes y 40 ocultos | **pasa** |

### Escenarios ocultos
```text
$ pnpm --filter @regalos/config exec vitest run --config ../../docs/specs/003-config-y-logger/holdout/vitest.config.mjs
→ exit 0 · Test Files 5 passed (5) · Tests 40 passed (40)
  EO-1  7/7 · EO-2 13/13 · EO-3 10/10 · EO-4 4/4 · EO-5 6/6
  El caso de EO-5 que fallaba en T14 (hallazgo 1, H-19) ahora pasa: 39 → 40.
```

### Worker sin latido contra Postgres real
```text
$ docker compose -f infra/compose.dev.yml up -d --no-build --wait postgres   → postgres Up (healthy)
  (solo la base: las imágenes locales del worker eran de T14, con latido; se corrió el dist actual,
   en el que src/main.ts y dist/main.js tienen 0 apariciones de setInterval)
$ env -i PATH HOME node apps/worker/dist/main.js    (config del repositorio: ENTORNO=desarrollo y DATABASE_URL por defecto → localhost:5432)
  worker.listo a ~1 s · a los 62 s tras worker.listo: VIVO (kill -0) · kill -TERM → exit 0
  {"nivel":"info","hora":"…","servicio":"worker","evento":"worker.listo"}
  {"nivel":"info","hora":"…","servicio":"worker","evento":"worker.cerrando","senal":"SIGTERM"}
  {"nivel":"info","hora":"…","servicio":"worker","evento":"worker.cerrado"}
  3 líneas, 0 que no son JSON · esquema pgboss creado en la base (conexión real)
$ docker compose -f infra/compose.dev.yml down · dockerd apagado
→ pg-boss real mantiene vivo el proceso: no hace falta reponer el latido (T19 se queda).
```

### Comandos del repositorio
```text
$ pnpm install --frozen-lockfile   → exit 0 · "Lockfile is up to date … Already up to date"
$ pnpm lint                        → exit 0 · sin avisos ni errores
$ pnpm typecheck --force           → exit 0 · Tasks: 18 successful, 18 total
$ pnpm build --force  (1.ª)        → exit 0 · Tasks: 11 successful, 11 total
$ pnpm build --force  (2.ª)        → exit 0 · Tasks: 11 successful, 11 total
$ pnpm test --force                → exit 0 · Tasks: 21 successful, 21 total
  @regalos/config 25 archivos · 553 pasan (528 en T14 + las de CA-11a) · api 8 · worker 5 · panel 2 · marketplace 2 · contracts 2
  @regalos/db 2 pasan, 1 omitida (CA-10 de migraciones requiere Postgres; pasó en T14)
```

Advertencia de Next en el build (reproducible, no intermitente): en las **dos** corridas y en las **dos** apps (panel y marketplace),
Turbopack imprime «Turbopack build encountered 1 warning: ./packages/config/dist/web.js:39:9 · A Node.js API is used
(process.stderr …) which is not supported in the Edge Runtime», con la traza «Edge Instrumentation: dist/web.js ← src/instrumentation.ts».
Ninguna de las dos corridas falló (exit 0, 11/11). La llamada a `process.stderr` en `validarConfigWebAlArrancar` ya estaba antes
de T18 (no la introdujo la guarda). El fallo del build intermedio que reportó el orquestador **no se reprodujo**; la advertencia sí, siempre.

### Cobertura y mutantes
```text
$ pnpm --filter @regalos/config cobertura → exit 0 · 553 pruebas · "9 files fully covered, 1 empty file skipped"
  Statements 100 % (190/190) · Branches 100 % (124/124) · Functions 100 % (50/50) · Lines 100 % (168/168)
  web.ts 100 (18/18) · ramas 100 (8/8)   (T14: 15/15 y 8/8)
  cargar, entorno, esquemas, campos, errores, logger, nest, proceso: 100 / 100, igual que T14; index.ts sin líneas ejecutables

$ pnpm --filter @regalos/config mutantes → exit 0
  All files 97.47 · muertos 459 · timeout 4 · sobreviven 12 · sin cobertura 0 · errores 1
  web.ts 97.56 (40 muertos, 1 sobrevive en web.ts:25, 1 error) · campos.ts 95.88 (7) · nest.ts 90.91 (3) · esquemas.ts 98.11 (1)
  errores, logger, proceso, cargar, entorno: 100
  "Final mutation score of 97.47 is greater than or equal to break threshold 80"
```
