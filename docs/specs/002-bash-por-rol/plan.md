# 002 · Plan

Diseño y alternativas completas en el ADR 0017 (`docs/adr/0017-aislamiento-de-roles.md`).

## Archivos (crear / modificar)

| Archivo | Cambio | Rol |
| --- | --- | --- |
| `.claude/hooks/limites-rol.mjs` | Bash, Grep sin ruta, `razonRuta`, rol `orquestador` | arquitecto |
| `.claude/settings.json` | matcher suma `Bash` | arquitecto |
| `.claude/agents/*.md` (7) | `disallowedTools: PowerShell, Monitor`; devops: trailer `Rol:` | arquitecto |
| `.claude/hooks/test/limites-rol.test.mjs` | CA-1 a CA-4, CA-6 | tester |
| `docs/specs/002-bash-por-rol/holdout/canario.md` | fixture con `CANARIO-002` | tester |
| `scripts/verificar-rutas-rol.mjs` | nuevo | devops |
| `scripts/test/verificar-rutas-rol.test.mjs` | CA-7, CA-8, CA-11 | tester |
| `.github/workflows/ci-liviano.yml` | job «Rutas por rol»; sin `paths-ignore`, job de cambios | devops |
| `package.json` | `test:hooks` corre ambas carpetas de pruebas | devops |
| `README.md` | Git Bash en Windows nativo | devops |
| `docs/03-arquitectura.md` §3, `docs/04-metodologia.md`, `docs/specs/HALLAZGOS.md` (H-3) | documentación y trailer | arquitecto |

## Contratos (tipos, endpoints, tablas)

**Hook** (`node .claude/hooks/limites-rol.mjs`, JSON `PreToolUse` por stdin)

- Entrada: `agent_type`, `tool_name`, `tool_input` (`command` en Bash; `path` en Grep), `cwd`. Raíz: `CLAUDE_PROJECT_DIR`, si no `cwd`.
- Salida: 0 = permite; 2 = bloquea, stderr empieza con `Bloqueado:` (mismos textos de hoy). JSON inválido o excepción del analizador → 0.
- Exporta `REGLAS`, `evaluar(entrada, raiz)`, `razonRuta(rol, rutaRelativa)` → `null | 'ruta de pruebas' | 'fuera de sus carpetas' | 'solo escribe pruebas'`; `evaluar` arma su mensaje con ella.
- Bash, solo roles de la tabla:
  1. Salvo tester, `/holdout/i` en el texto → bloqueo de lectura.
  2. Salvo tester, búsqueda recursiva sin ruta o con ruta ancestro (`.`, `docs`, `docs/specs`, `docs/specs/<x>`, una carpeta que contiene la raíz, comodines que abarquen alguno de ellos, rutas con `$` o `~` sin resolver) → bloqueo. Grep sin `path` o con ancestro, igual.
  3. Destinos: tokenizador propio con comillas simples y dobles; `\` es literal y se normaliza a `/`; separa por `|`, `;`, `&&`, `||`, `&`, `$(`, `` ` ``, paréntesis y salto de línea; ignora cuerpos de heredoc y `>&n`. `cp`/`ln`: último argumento o `-t`, y si es carpeta, `carpeta/<nombre del origen>`; `mv`: orígenes y destino. Cada destino se resuelve contra `cwd` y, si cae en la raíz, pasa por `razonRuta` con el mensaje de Write. Fuera del proyecto y `/dev/*` → permite.

**Script** (`node scripts/verificar-rutas-rol.mjs <base> <head> [<respaldo>] [--resumen <archivo>]`, sin dependencias)

- Si `<base>` es vacío, ceros o no existe (rama nueva, force-push) → `git merge-base <respaldo> <head>`; respaldo por defecto `origin/main`.
- Commits: `git rev-list --no-merges --reverse base..head`. Trailer: `git interpret-trailers --parse`; exactamente un `Rol:` con un rol de `REGLAS.roles` o `usuario`.
- Rutas: `git diff-tree -r -z --name-status -M --root <sha>`; borradas y ambos lados de un renombre.
- Stdout: `<sha corto> <rol> <ruta>: <razón>` por violación; `<sha corto>: <problema>; cada commit lleva un trailer «Rol: <rol>»` por trailer ausente, desconocido o repetido; al final, resumen con commits revisados y los de `Rol: usuario`, y también añadido al archivo de `--resumen <archivo>` si se pasa. El script escribe con `process.stdout.write` / `process.stderr.write` (no `console`) y no lee variables de entorno (`regalos/sin-process-env`).
- Salida: 0 sin problemas; 1 alguna violación o trailer inválido; 2 uso o error de git.

**Job** «Rutas por rol»: omitido en push a `main`; `fetch-depth: 0`, `setup-node` con `.nvmrc`, sin `pnpm install`; base = `pull_request.base.sha` o `event.before`, head = `pull_request.head.sha` o `github.sha`; pasa el resumen con `--resumen "$GITHUB_STEP_SUMMARY"`; `timeout-minutes: 3`.

## Decisiones y alternativas descartadas

- Hook por texto + CI y rol por trailer (ADR 0017); descartados quitar Bash, `permissions.deny`, sandbox, autor de git y nombre de rama.
- `razonRuta` extraída del hook en lugar de que el script interprete el texto de `evaluar` (frágil) o copie la tabla (CA-11).
- Analizador que, ante error, permite: un falso positivo frena el trabajo; el CI cubre la escritura.
- Quitar `paths-ignore` de `ci-liviano.yml`: si no, un push de solo docs (el caso de CA-9) no corre el check. Descartado un flujo aparte: la spec fija el job en `ci-liviano.yml`.
- Hook a arquitecto y script a devops (ambos con Sonnet), no a backend: la tabla no le da `.claude/` ni `scripts/`, y su commit con `Rol: backend` dejaría rojo el propio check.
- Pruebas del script en `scripts/test/` (junto al código); `test:hooks` corre `node --test ".claude/hooks/test/*.test.mjs" "scripts/test/*.test.mjs"`.

## Riesgos

- **Falsos positivos**: `holdout` en un `git commit -m` o `git add` (devops usa `git add docs/specs/002-bash-por-rol` y `git commit -F` con archivo fuera del proyecto); `grep -r`/`rg` sin ruta ahora se bloquea. Si frena el trabajo, hallazgo; no se desactiva.
- **Falsos negativos**: `node -e`, `sh -c`, `cd x && …`, `xargs`, subagentes fuera de la tabla. Escrituras: CI; lecturas: residuo aceptado.
- **Windows**: rutas `C:\…` se normalizan a `/` y `path` resuelve según la plataforma; sin prueba en Windows en CI (ubuntu). El script solo usa `node` y `git`. PowerShell queda quitado.
- **Historial**: los commits previos de la rama no tienen `Rol:`; devops los reescribe antes del PR o CA-10 queda rojo.
- **Hooks en caliente**: el matcher nuevo exige sesión nueva o recargar hooks antes de CA-5.
- **CA-9** se arma en un clon temporal fuera del proyecto: el hook bloquearía a devops escribir `docs/x.md`.
- **Lint de `scripts/`**: aplica las mismas reglas que el código de producto (`sin-process-env`, `no-console`) y se corre antes de abrir el PR.

## Checklist de la fábrica

- [x] ¿Toca datos de otra tienda? → no
- [x] ¿Toca dinero? → no
- [x] ¿Toca stock? → no
- [x] ¿Envía WhatsApp o llama a Meta? → no
- [x] ¿Toca fechas u horas? → no
- [x] ¿Toca datos personales? → no; el canario es texto inventado
- [x] ¿Toca secretos o variables de entorno? → no; el job solo usa `contents: read`
- [x] ¿Cambia la base? → no
- [x] ¿Encola trabajos? → no
- [x] ¿Sube o sirve archivos? → no
