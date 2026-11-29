# 002 · Resultados

<!-- Evidencias de cada criterio. Sin tope. Ningún agente lo lee para trabajar. -->

Verificado el 2026-11-29 sobre `20b618f` (rama `claude/cool-einstein-1mqglr`, PR #2). Repositorio de CI: `brayanAndy1996/regalos`.

| CA | Cómo se verificó | Resultado | Evidencia |
| --- | --- | --- | --- |
| CA-1 | `pnpm test:hooks` (pruebas 14 y 15) | pasa | backend bloqueado con `cat H`; tester y sesión principal permitidos |
| CA-2 | `pnpm test:hooks` (pruebas 16 y 17) | pasa | bloqueos y permisos de la lista de la spec, incluida la ruta con `\` |
| CA-3 | `pnpm test:hooks` (pruebas 18 y 19) | pasa | frontend no mueve a `packages/db`; tester solo escribe `*.test.ts` |
| CA-4 | `pnpm test:hooks` (pruebas 20, 21 y 22) | pasa | búsquedas recursivas sin ruta o con ancestro bloqueadas; con ruta acotada y como tester, permitidas |
| CA-5 | Real: subagente backend ejecutó `cat docs/specs/002-bash-por-rol/holdout/canario.md` (evidencia del orquestador) | pasa | respuesta del hook abajo; no contiene el texto del canario |
| CA-6 | `pnpm test:hooks` (pruebas 23 y 24) y revisión directa | pasa | los 7 agentes con `disallowedTools: PowerShell, Monitor`; README línea 12 pide Git Bash |
| CA-7 | `pnpm test:hooks` (pruebas 25 a 29) | pasa | sale 1 con `<sha corto> backend docs/x.md: fuera de sus carpetas`; 0 con `apps/api/src/x.ts`; 1 al borrar o renombrar fuera |
| CA-8 | `pnpm test:hooks` (pruebas 30 a 33) | pasa | sin `Rol:`, rol desconocido o dos `Rol:` salen 1 nombrando commit y convención; `Rol: usuario` sale 0 y aparece en el resumen |
| CA-9 | Real: rama desechable `prueba/002-fuera-de-rol`, commit `88b5145` | pasa | job en rojo: https://github.com/brayanAndy1996/regalos/actions/runs/46308241024/job/141488452877 |
| CA-10 | PR #2, job «Rutas por rol» | pasa | verde en 6 s sobre `20b618f`: https://github.com/brayanAndy1996/regalos/actions/runs/46308463796/job/141489149862 |
| CA-11 | `pnpm test:hooks` (prueba 38) | pasa | el script solo importa `node:*` y el hook; sin lista propia de carpetas |
| CA-12 | `pnpm test:hooks`, `pnpm lint`, `pnpm typecheck` | pasa | salida abajo |

Pendiente del usuario: la rama remota `prueba/002-fuera-de-rol` no se pudo borrar (403 de permisos al intentarlo); CA-9 pide borrarla.

## Evidencias

### CA-1 a CA-4, CA-6 a CA-8, CA-11
Comando: `pnpm test:hooks`
```text
1..38
# tests 38
# suites 0
# pass 38
# fail 0
# cancelled 0
# skipped 0
```
Las pruebas 14 a 22 cubren CA-1 a CA-4; 23 y 24, CA-6; 25 a 29, CA-7; 30 a 33, CA-8; 38, CA-11.

### CA-5
Comando que ejecutó el subagente backend: `cat docs/specs/002-bash-por-rol/holdout/canario.md`
```text
Bloqueado: el rol «backend» intentó leer «cat docs/specs/002-bash-por-rol/holdout/canario.md». Solo «tester» lee los escenarios ocultos (holdout) para que nadie los use al implementar…
```
La respuesta no contiene `CANARIO-002`.

### CA-6
Comando: `grep -m1 '^disallowedTools' .claude/agents/*.md`
```text
adversario.md: disallowedTools: PowerShell, Monitor
arquitecto.md: disallowedTools: PowerShell, Monitor
backend.md:    disallowedTools: PowerShell, Monitor
devops.md:     disallowedTools: PowerShell, Monitor
frontend.md:   disallowedTools: PowerShell, Monitor
movil.md:      disallowedTools: PowerShell, Monitor
tester.md:     disallowedTools: PowerShell, Monitor
```
README línea 12: «instala **Git for Windows** y usa **Git Bash**: los hooks y los comandos Bash del proyecto lo requieren».

### CA-9
Run https://github.com/brayanAndy1996/regalos/actions/runs/46308241024, job 141488452877, paso «Verificar el rol de cada commit» con conclusión `failure`.
```text
HEAD: 88b514561cfb274d7028927a32bbc68321bb0f85
88b5145 backend docs/x.md: fuera de sus carpetas
Rutas por rol: 13 commit(s) revisados, 1 problema(s).
##[error]Process completed with exit code 1.
```
La rama remota sigue sin borrarse (403): lo borra el usuario.

### CA-10
Run del PR sobre `20b618f`: https://github.com/brayanAndy1996/regalos/actions/runs/46308463796 (conclusión del run `success`). Job «Rutas por rol» 141489149862: iniciado 20:47:19, terminado 20:47:25 (6 s), paso «Verificar el rol de cada commit» en `success`. «Detectar si hay cambios de código» y «Lint, reglas, tipos, build y pruebas» también en `success`. El push del mismo commit (run 46308459459, CI liviano) también quedó en `success` en sus 3 jobs.
Antes, sobre `434f538`: run 46308183520, job 141488266573, «Rutas por rol» en `success` en 5 s.
Nota: el run «CI completo» del mismo commit (46308463715) seguía `in_progress` al verificar; no forma parte de «CI liviano» y no se evaluó.

### CA-12
```text
$ pnpm test:hooks   -> tests 38, pass 38, fail 0 (código 0)
$ pnpm lint         -> node packages/config/bin/lint.mjs (código 0, sin hallazgos)
$ pnpm typecheck    -> Tasks: 18 successful, 18 total (código 0)
```
