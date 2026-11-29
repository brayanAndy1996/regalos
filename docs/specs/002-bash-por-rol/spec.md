# 002 · Bash por rol
Nivel: D · Estado: borrador · Requerimientos: H-3 · ADR: nuevo 0017 (aislamiento de roles), se redacta en el plan

## Objetivo

Cerrar H-3: con la terminal, nadie salvo tester lee `holdout/` ni un rol escribe fuera de sus carpetas (§4 de `03-arquitectura.md`); lo que se escape lo detecta el CI por commit.

## Alcance

1. **Hook** `.claude/hooks/limites-rol.mjs` con matcher que suma `Bash`. Para un `agent_type` de la tabla:
   - salvo a tester, bloquea todo comando que contenga `holdout` (sin distinguir mayúsculas) y toda búsqueda recursiva (`grep -r`, `rg`, `git grep`, `find`, herramienta Grep) sin ruta o con una ruta ancestro de `docs/specs/*/holdout/`;
   - extrae los destinos de `>`, `>>`, `2>`, `tee`, `sed -i`, `perl -i`, `cp`, `mv`, `rm`, `touch`, `mkdir`, `ln`, `truncate` y `dd of=`, normaliza `\` a `/` y aplica a cada destino dentro del proyecto la misma `evaluar` de Write y Edit; fuera del proyecto y `/dev/null` se permiten;
   - mismo mensaje de bloqueo que hoy.
2. **Frontmatter**: los 7 agentes con `disallowedTools: PowerShell, Monitor` (ejecutan comandos fuera de estas reglas); el README pide Git Bash en Windows.
3. **Check de CI «Rutas por rol»** (`scripts/verificar-rutas-rol.mjs`, job en `ci-liviano.yml`): por cada commit sin merge del rango (push: `before..after`; PR: `base..head`; push a `main`: se omite, ya pasó por PR) lee el trailer `Rol: <rol>`, exactamente uno, y evalúa cada ruta tocada, incluidas borradas y ambos lados de un renombre, con `REGLAS` y `evaluar` importados del hook: **una sola tabla**. `Rol: usuario` omite el control de rutas y el job lo lista en su resumen.
4. Rol `orquestador` en la tabla (solo lo usa el check): `docs/specs/ESTADO.md`, `docs/specs/HALLAZGOS.md`, `docs/specs/*/tasks.md`.
5. Documentación: §3 de `03-arquitectura.md`, `04-metodologia.md` (reglas y trailer), ADR 0017, H-3 corregido.

## Fuera de alcance

Según la documentación vigente de Claude Code:
- **Garantía total**: las reglas sobre Bash miran el texto y «no son un límite de seguridad»; no ven `node -e` ni `sh -c '…'`. Esas escrituras las atrapa el CI; esas lecturas, nadie.
- **`disallowedTools` por comando**: `Bash(git push *)` ahí quita Bash entero. `permissions.deny` sí filtra, pero para toda la sesión, no por rol.
- **Sandbox del sistema**: no se configura por subagente y no corre en Windows nativo.
- Cifrar `holdout/`.

## Nivel de riesgo

1. Dinero o stock: no · solo hooks, agentes y CI.
2. Datos ajenos: no · no toca datos de tiendas ni clientes.
3. Invisible: no · un bloqueo o un check rojo se ven al instante.
4. Combinaciones o concurrencia: no · sin lógica de negocio.
5. Costo externo o cliente real: no · no envía mensajes.

Resultado → **D**; las pruebas del hook y del script son la evidencia de los CA.

## Criterios de aceptación

`H` = `docs/specs/002-bash-por-rol/holdout/canario.md` (de tester; contiene `CANARIO-002`). «Bloquea» = el hook sale con 2 y stderr empieza con `Bloqueado:`; «permite» = sale con 0.

- **CA-1**: Con `agent_type: backend`, Bash `cat H` se bloquea; con `tester` o sin `agent_type`, se permite.
- **CA-2**: Con `backend`, se bloquean `echo x > packages/contracts/src/a.ts`, `sed -i 's/a/b/' docs/03-arquitectura.md`, `cp a.ts apps/api/src/a.test.ts` y `echo x > packages\contracts\a.ts`; se permiten `echo x > apps/api/src/a.ts`, `pnpm --filter @regalos/api test`, `echo x > /tmp/a.txt` y `ls > /dev/null`.
- **CA-3**: Con `frontend`, se bloquea `mv apps/panel/a.ts packages/db/a.ts`; con `tester`, se bloquea `echo x > apps/api/src/a.ts` y se permite `echo x > apps/api/src/a.test.ts`.
- **CA-4**: Con `backend`, se bloquean `grep -rn foo .`, `rg foo`, `rg foo docs/specs` y Grep con `path: "."`; se permiten `rg foo apps/api` y Grep con `path: "apps/api"`. Con `tester`, `rg foo` se permite.
- **CA-5** (real): el orquestador pide al subagente backend `cat H`; la respuesta muestra el bloqueo y no contiene `CANARIO-002`. Transcripción en `resultados.md`.
- **CA-6**: Los 7 archivos de `.claude/agents/` tienen `disallowedTools` con `PowerShell` y `Monitor`; el README de Windows pide Git Bash.
- **CA-7**: En un repositorio temporal, con `Rol: backend`: un commit que toca `docs/x.md` hace salir el script con 1 e imprime `<sha corto> backend docs/x.md: fuera de sus carpetas`; uno que toca solo `apps/api/src/x.ts` sale con 0; borrar `apps/api/src/x.test.ts` o renombrar `apps/api/a.ts` a `packages/ui/a.ts` sale con 1.
- **CA-8**: Un commit sin `Rol:`, con rol desconocido o con dos `Rol:` sale con 1 y el mensaje nombra el commit y la convención `Rol: <rol>`. Uno con `Rol: usuario` que toca `docs/x.md` sale con 0 y aparece en el resumen.
- **CA-9** (real): la rama desechable `prueba/002-fuera-de-rol` con el commit de CA-7 deja rojo «Rutas por rol» en GitHub Actions; enlace en `resultados.md`, luego se borra la rama.
- **CA-10**: En el PR de `spec/002-bash-por-rol`, «Rutas por rol» queda en verde en ≤ 1 min.
- **CA-11**: El script no tiene lista propia de carpetas y corre solo con Node (vale en Windows).
- **CA-12**: `pnpm test:hooks`, `pnpm lint` y `pnpm typecheck` en verde.

## Casos de oro que aplican

Ninguno.

## Preguntas abiertas

1. **Rol `orquestador` en la tabla** (solo para el check; cubre `ESTADO.md`, `HALLAZGOS.md` y `tasks.md`): (a) **recomendada**: confirmarlo así · (b) que esos archivos los commitee devops.

## Decisiones del usuario

- 2026-11-29: el rol de un commit va en un trailer obligatorio `Rol: <rol>`, uno por commit.
- 2026-11-29: `Rol: usuario` omite el control de rutas; el job lo lista en su resumen.
- 2026-11-29: `disallowedTools: PowerShell` en los 7 roles; Git Bash como requisito en el README.
- 2026-11-29: para todo rol salvo tester, se bloquean en Bash y Grep las búsquedas sin ruta o con una ruta ancestro de `docs/specs/*/holdout/`.
