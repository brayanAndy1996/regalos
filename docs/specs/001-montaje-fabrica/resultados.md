# 001 · Resultados (T9 · Verificación)

Fecha: 2026-11-29. Rama `claude/vibrant-albattani-w17iup`. Verificado por el rol tester ejecutando los comandos.

| CA | Cómo se verificó | Resultado | Evidencia |
| --- | --- | --- | --- |
| CA-1 | Clon limpio + `pnpm install` + `docker compose -f infra/compose.dev.yml up --build -d` | ✅ tras corregir H-1 (re-verificado por el orquestador) | Clon limpio sin `.env`: 54 s hasta API, panel y marketplace sanos |
| CA-2 | Sin `.env` en el clon; búsqueda de URLs/clientes de Meta | ✅ | Arrancó sin `.env`; Meta solo aparece en ejemplos de reglas |
| CA-3 | `node dist/eco.js` en el contenedor api; logs del worker; tabla `pgboss.job` | ✅ | 1 procesado, 1 `completed`; `--fallar` no encola |
| CA-4 | `packages/contracts/test/contrato.tipos.test.ts` vía `pnpm --filter @regalos/contracts test` | ✅ | Pasa; falla con TS2339 al quitar `@ts-expect-error` |
| CA-5 | `pnpm lint`, `pnpm --filter @regalos/config test`, `pnpm reglas`, 2 reglas con violador real | ✅ | exit 0 los tres; 2 violaciones detectadas con exit 1 |
| CA-6 | `pnpm test:hooks` | ✅ | 13/13 |
| CA-7 | CI 1 en push y CI 2 en el PR #1 a `main` | ✅ | CI 1 en 77 s; CI 2 en ≈ 2,5 min (integración Docker, aislamiento/E2E, «Verificación final») |
| CA-8 | `wc -l CLAUDE.md`; `grep model:` en `.claude/agents/` | ✅ | 45 líneas (≤60); 7 agentes con modelo |
| CA-9 | pendiente: lo verifica el usuario en su PC con Windows | pendiente | Seguir `README.md` |

## Hallazgos

- **H-1 (alta, CA-1)**: en un clon limpio `docker compose up --build` falla en el destino `marketplace`: `"/app/apps/marketplace/public": not found`. Causa: `apps/marketplace/public/` existe solo como carpeta vacía en el árbol de trabajo y git no rastrea carpetas vacías; el `Dockerfile` hace `COPY .../apps/${APP}/public`. `apps/panel/public` sí está rastreada (tiene los iconos). Corregido con `apps/marketplace/public/.gitkeep` y re-verificado en clon limpio.
- **H-2 (baja, CA-4)**: se añadió una prueba y se tocó la configuración del paquete (ver «Archivos»), porque `tsc -p tsconfig.json` solo incluye `src` y `vitest` no comprueba `@ts-expect-error`.
- Particularidad del entorno: no hizo falta el override `ov.yml` (el build no tuvo error de TLS). El tiempo de CA-1 se midió con capas de Docker en caché; un primer build sin caché no se midió y puede tardar más, aunque el resultado de 34 s deja mucho margen frente a los 5 minutos.

## Evidencias

### CA-1
```text
$ git clone /home/user/regalos clon && cd clon && ls .env      -> No such file or directory
$ pnpm install --frozen-lockfile                               -> Done in 1.1s (caché del almacén)
$ docker compose -f infra/compose.dev.yml up --build -d
target marketplace: failed to solve: ... "/app/apps/marketplace/public": not found     (exit=1)   <- H-1
# Solo en el clon: mkdir -p apps/marketplace/public, y se repite:
exit=0; Container regalos-api-1 Healthy
$ curl localhost:3000/api/salud   -> 200 {"estado":"ok","base":"ok"}
$ curl localhost:3001 | grep "Sistema en línea"  -> Sistema en línea
$ curl localhost:3002 | grep "Sistema en línea"  -> Sistema en línea
Tiempo desde `up --build` hasta los tres OK: 34 s (con capas en caché)
$ docker compose ... down -v ; rm -rf clon   -> contenedores y volumen eliminados
```

**Re-verificación tras H-1** (orquestador, 2026-11-29): se agregó `apps/marketplace/public/.gitkeep`; nuevo clon limpio de la rama, sin `.env`, `docker compose -f infra/compose.dev.yml up --build -d` → exit 0; a los 54 s `/api/salud` = `{"estado":"ok","base":"ok"}` y panel y marketplace muestran «Sistema en línea». ✅

### CA-2
```text
$ ls .env (en el clon)  -> no existe; el sistema arrancó igual (CA-1).
$ grep -rniE "graph.facebook|api.whatsapp|meta.com|facebook.com" apps packages infra .github
 -> solo packages/config/semgrep/ejemplos/whatsapp-url-meta-fuera-de-envoltorio/{violacion,correcto}/... (ejemplos de la regla)
$ grep -rn enviarWhatsApp apps packages -> solo esos mismos ejemplos. No hay cliente ni URL de Meta activos.
```

### CA-3
```text
$ docker exec regalos-api-1 sh -c 'cd apps/api && node dist/eco.js'
{"evento":"eco.encolado","trabajoId":"6bff951a-..."}
$ docker logs regalos-worker-1 | grep eco
{"nivel":"info","evento":"prueba.eco.procesado","trabajoId":"6bff951a-..."}
$ ... node dist/eco.js --fallar
{"evento":"eco.revertido","mensaje":"rollback solicitado"}
$ logs del worker: sigue 1 sola línea de eco (el rollback no encoló nada)
$ psql: select name,state,count(*) from pgboss.job group by 1,2 -> prueba.eco | completed | 1
```

### CA-4
```text
$ pnpm --filter @regalos/contracts test
 tsc -p tsconfig.test.json && vitest run  ->  Test Files 1 passed, Tests 2 passed
Prueba negativa (sin la línea @ts-expect-error):
 test/contrato.tipos.test.ts(14,33): error TS2339: Property 'pedidos' does not exist on type '{ salud: Client<...> }'.
Restaurada: vuelve a pasar. `pnpm typecheck` raíz: 18 successful.
```

### CA-5
```text
$ pnpm lint                                  -> exit 0
$ pnpm --filter @regalos/config test         -> Test Files 7 passed; Tests 68 passed
$ pnpm reglas                                -> semgrep: sin violaciones. gitleaks: no leaks found. exit 0
Violadores copiados a carpetas reales y luego borrados:
 - ejemplos/stock-solo-servicio-de-reservas/violacion -> packages/aplicacion/src/pedidos/confirmar.ts
 - ejemplos/rls-nunca-desactivar/violacion            -> packages/db/migraciones/0001_desactiva_rls.sql
$ pnpm reglas --solo-semgrep -> reglas stock-solo-servicio-de-reservas y rls-nunca-desactivar "Blocking", exit 1
Tras borrar las copias: "semgrep: sin violaciones." y `git status` sin rastro.
```

### CA-6
```text
$ pnpm test:hooks -> tests 13, pass 13, fail 0
Casos: backend no edita pruebas; tester no edita producción; backend no lee holdout; backend no busca en holdout con Grep;
backend no escribe fuera de sus carpetas; adversario y arquitecto no escriben producción; backend edita su carpeta;
tester lee holdout; tester escribe pruebas y resultados; arquitecto escribe spec/contratos; devops escribe infra/config;
sesión principal edita cualquier cosa.
```

### CA-7
Pendiente: lo verifica el orquestador en GitHub. Debe comprobar: (1) tras el push, CI 1 en verde y con duración ≤ 8 min; (2) en el PR a `main`, CI 2 en verde; (3) un push que solo toque `docs/` no dispara CI; (4) que CI 1 corra la nueva prueba de tipos de contracts (`pnpm test`) y que no falle por H-1 si construye imágenes.

Verificado por el orquestador (2026-11-29): CI liviano corrida 1 en verde en 77 s; en el PR #1, todos los checks en verde: «Lint, reglas, tipos, build y pruebas» 1 min 9 s, «Integración con Docker» 2 min 22 s, «Aislamiento, E2E y escenarios ocultos», «Mutation testing incremental (specs A)» (se salta hasta tener Stryker) y «Verificación final». ✅

### CA-8
```text
$ wc -l CLAUDE.md -> 45
adversario: opus | arquitecto: opus | backend: sonnet | devops: haiku | frontend: sonnet | movil: sonnet | tester: sonnet   (7 archivos)
```

### CA-9
Pendiente: lo verifica el usuario en su PC con Windows.

## Archivos creados o cambiados por el tester
- `docs/specs/001-montaje-fabrica/resultados.md` (este archivo).
- `packages/contracts/test/contrato.tipos.test.ts` (nuevo).
- `packages/contracts/tsconfig.test.json` (nuevo; incluye `src` y `test` sin emitir).
- `packages/contracts/package.json`: el script `test` ahora es `tsc -p tsconfig.test.json && vitest run --passWithNoTests`.
