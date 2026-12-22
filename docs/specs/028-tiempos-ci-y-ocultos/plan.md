# 028 · Plan

Diseño y alternativas en el ADR 0023 (`docs/adr/0023-respaldo-mecanico-de-tiempos-ci-y-ocultos.md`).

## Archivos (crear / modificar)

| Archivo | Cambio | Rol |
| --- | --- | --- |
| `scripts/test/ci-tiempos.test.mjs` | CA-1 a CA-4 | tester |
| `scripts/test/ci-ocultos.test.mjs` | CA-5 a CA-9 | tester |
| `.github/medidas-ci.json` | nuevo: seis medidas | devops |
| `scripts/ci-tiempos.mjs` | nuevo | devops |
| `scripts/ci-ocultos.mjs` | nuevo | devops |
| `.github/workflows/ci-completo.yml` | paso estático en `cambios`; paso de corrida y `permissions: actions: read` en `verificacion-final` | devops |
| `.github/workflows/ci-liviano.yml` | índice en «Rutas por rol»; tipos en `liviano`; filtro `cambios` con `docs/specs/*/holdout/**` como código | devops |
| `_plantilla/tasks.md`, `agents/devops.md` y `tester.md`, `04-metodologia.md`, `03-arquitectura.md` §3 | nombran las guardas | arquitecto |
| `docs/specs/HALLAZGOS.md` (H-35, H-49, H-50, H-54) | commit del ajuste | arquitecto |
| `docs/specs/028-tiempos-ci-y-ocultos/resultados.md` | medidas y evidencia de los CA | tester |

`test:hooks` ya corre `scripts/test/*.test.mjs`: no cambia.

## Contratos (tipos, endpoints, tablas)

Ambos scripts: Node sin dependencias (solo `node:*`), `process.stdout.write`, sin `process.env` (`regalos/sin-process-env`), rutas con `node:path`, sin shell (vale en Windows). Salida 0 verde, 1 rojo (cada problema en una línea `::error::…`), 2 uso o archivo ilegible. `--raiz <dir>` (por defecto `cwd`) para que las pruebas usen un árbol en `os.tmpdir()`; `--resumen <archivo>` añade el resumen (el job pasa `$GITHUB_STEP_SUMMARY`).

**`medidas-ci.json`**: `{ "medidas": [ { "job", "paquete"?, "minutos", "fecha", "forzado"?, "evidencia" } ] }`. `job` es la clave del job en el YAML (`mutantes`, `integracion-docker`, `aislamiento-e2e`); `paquete` y `forzado` solo y siempre en `mutantes`. Nombre de una fila en mensajes: el `paquete` en mutantes, el `job` en los demás.

**`ci-tiempos.mjs`** (`[--flujo <yml>] [--medidas <json>]`, por defecto `.github/workflows/ci-completo.yml` y `.github/medidas-ci.json`)

- Lee el YAML sin biblioteca y solo en estas formas: claves de job a 2 espacios bajo `jobs:`; `name:` y `timeout-minutes:` a 4; `timeout-minutes` entero o `${{ matrix.timeout }}`, con filas `- { etiqueta: …, paquete: …, timeout: N }` bajo `include:`. Líneas que empiezan con `#` no cuentan (una fila comentada deja su medida huérfana). Otra forma → 2 con `::error::` que nombra el job.
- Exentos: `EXENTOS = { cambios: '…', 'verificacion-final': '…' }`, con motivo.
- Rojo (CA-2, CA-3): `<fila>: sin medida en .github/medidas-ci.json` · `<fila>: medida huérfana, sin job ni fila en el flujo` · `<job>: sin timeout-minutes` · `<fila>: timeout 30 < 1,5 × 25,0 = 37,5` · `<fila>: 1,5 × 250,0 = 375,0 > 360 (límite de GitHub): parte el job` · `<fila>: medida de mutantes sin forzado: true (mide con --force, H-49)` · `<fila>: la evidencia <ruta> no existe` (una URL `https://` no se comprueba). Números con coma decimal y un decimal.
- Última línea: `Tiempos de CI respaldados: <k> de <n>` (`n` = jobs y filas no exentos).
- `--corrida <jobs.json>`: respuesta de `GET /repos/{r}/actions/runs/{id}/attempts/{n}/jobs?per_page=100`. Nombre visible de cada job desde `name:` (en la matriz, `${{ matrix.etiqueta }}` por la etiqueta de cada fila). Cuenta los `completed` con `conclusion` distinta de `skipped` y `cancelled`; duración = `completed_at − started_at`. Imprime `<nombre>: 139,2 de 240 min (58 %)` por job (CA-10); rojo si la duración pasa el 80 % del `timeout` (estricto): `Mutantes · db: 200,0 de 240 min (83 %): vuelve a medir con la corrida completa y actualiza .github/medidas-ci.json`. Un job terminado que no se pueda emparejar y no sea exento → rojo.

**`ci-ocultos.mjs`** (`--indice` o `--tipos`; sin ninguno → 2)

- Specs: carpetas `docs/specs/NNN-*` con algún archivo `holdout/EO-<n>-*.test.ts` (solo `readdir`). Fuera: `_plantilla` y `EXENTAS = { '003': …, '004': …, '005': … }`, con motivo.
- `--indice` lee solo `spec.md` y `resultados.md`. Toda línea con `EO-<n> ↔` debe cumplir `EO-<n> ↔ CA-<m>[, CA-<k>…]: sin contradicción`. Rojo: `090: EO-2 sin fila «EO-2 ↔ CA-…» en resultados.md` · `090: EO-1 ↔ CA-7: CA-7 no existe en spec.md` (busca `**CA-7**`) · `090: EO-3 citado en resultados.md sin archivo` · `090: resultados.md línea <l>: falta «: sin contradicción»`.
- `--tipos`: falta `holdout/tsconfig.json` → rojo. Si no, `process.execPath` con `typescript/bin/tsc` resuelto desde el script (`createRequire`), `--noEmit --pretty false -p`; cuenta líneas `archivo(l,c): error TS…` por EO del nombre del archivo y nunca imprime la salida del compilador ni el código `TS…`: `090: EO-1 · 1 errores de tipos`, `090: otros archivos · <k> errores de tipos`, o `090: tsc salió con <c> sin errores por EO (revisa holdout/tsconfig.json)`.
- Última línea (CA-9): `Ocultos revisados: <NNN, …|ninguno> · exentas: 003 (<motivo>), 004 (…), 005 (…)`.

**Jobs**: estático en el paso de `ci-matriz-mutantes.sh` de `cambios` (con `setup-node` según `.nvmrc`); corrida en `verificacion-final` con `actions/checkout` (`.github` y `scripts`), `permissions: actions: read` solo ahí y `gh api … > jobs.json` con `GH_TOKEN`; índice en «Rutas por rol» (sin `pnpm install`); tipos en `liviano` después de Build.

## Decisiones y alternativas descartadas

En el ADR 0023: medidas en un JSON aparte (no en comentarios del YAML); lector de YAML restringido sin dependencias (una forma nueva sale en 2 y obliga a ampliarlo); rojo y no aviso al pasar el 80 % (usuario, 2026-12-21); el índice no abre los ocultos y de `tsc` sale solo una cuenta por EO; descartado correr los ocultos en CI antes de implementar (fallan por diseño).

## Riesgos

- **H-50 no se habría atrapado**: EO-3 y EO-5 de 005 compilaban y tenían una revisión posible. La guarda exige que la revisión quede escrita por EO y que compile; la contradicción de fondo sigue a cargo del tester y del paso 8 (spec, «Riesgos conocidos»).
- **Medida falsa**: la guarda estática no la ve; la de la corrida la contrasta en cada PR, pero solo para los jobs que corrieron (una fila de mutantes saltada no se mide).
- **Hook y `holdout`**: el hook bloquea a devops todo Bash con la palabra `holdout`. Devops no lista ni lee esas carpetas: prueba con `pnpm test:hooks` y `node scripts/ci-ocultos.mjs --indice`, y hace `git add` por archivo. Si un comando suyo queda bloqueado, hallazgo; no se esquiva.
- **Fuga del número de EO** por los errores de tipos: aceptada (spec).

## Orden de candados

Ninguna transacción bloquea más de una fila: no hay base.

## Checklist de la fábrica

- [x] ¿Toca datos de otra tienda, dinero, stock, WhatsApp, fechas o datos personales? → no
- [x] ¿Una lista escrita a mano reemplaza un descubrimiento automático? → sí, las medidas y las exentas: la guarda las compara con el flujo y con las carpetas, y una fila sobrante o faltante sale en rojo (H-52)
- [x] ¿Una guarda hace cumplir un umbral? → se rompe una vez en una rama desechable (CA-10, H-23)
- [x] ¿Toca secretos? → solo `GITHUB_TOKEN` con `actions: read` en un job
- [x] ¿Cambia la base o encola trabajos? → no
