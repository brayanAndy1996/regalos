# 002 · Tareas

<!-- Cada tarea en 6 líneas o menos. Contexto = rutas exactas (y sección) que el agente lee; nada más. -->
<!-- Nivel D: sin escenarios ocultos ni adversario. holdout/canario.md es solo fixture de CA-1 y CA-5. -->
<!-- Todo commit lleva el trailer «Rol: <rol>» del rol que escribió sus archivos (ADR 0017); un commit no mezcla roles. -->

| ID | Rol | Modelo · esfuerzo | Depende de | TDD | ADV | ∥ | Estado |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T1 | tester | Sonnet · medium | — | sí | — | T2, T3, T4, T7 | pendiente |
| T2 | tester | Sonnet · medium | — | sí | — | T1, T3, T4, T7 | pendiente |
| T3 | devops | Haiku · medium | — | — | — | T1, T2, T4, T7 | pendiente |
| T4 | arquitecto | Sonnet · medium | — | — | — | T1, T2, T3, T7 | pendiente |
| T5 | arquitecto | Sonnet · medium | T1 | sí | — | T2, T3, T7 | pendiente |
| T6 | devops | Sonnet · medium | T2, T3, T5 | sí | — | T7 | pendiente |
| T7 | arquitecto | Sonnet · medium | — | — | — | T1–T6 | pendiente |
| T8 | devops | Haiku · medium | T1–T7 | — | — | T10 | pendiente |
| T9 | devops | Haiku · medium | T8 | — | — | T10 | pendiente |
| T10 | backend | Haiku · low | T1, T5 (sesión nueva) | — | — | T8, T9 | pendiente |
| T11 | tester | Sonnet · medium | T8, T9, T10 | — | — | — | pendiente |
| T12 | devops | Haiku · medium | T11 | — | — | — | pendiente |

### T1 · Pruebas del hook y canario
Contexto: `docs/specs/002-bash-por-rol/spec.md` (CA-1 a CA-4, CA-6), `plan.md` §Contratos (Hook), `.claude/hooks/test/limites-rol.test.mjs`
Hacer: casos de CA-1 a CA-4 en ese archivo (mismo arnés `correr`), CA-6 leyendo el frontmatter de `.claude/agents/*.md` y `README.md`, y `docs/specs/002-bash-por-rol/holdout/canario.md` con `CANARIO-002`.
Hecho cuando: `node --test .claude/hooks/test/limites-rol.test.mjs` corre; las pruebas nuevas fallan y las previas siguen en verde.
Escalamientos: —

### T2 · Pruebas del script de rutas
Contexto: `docs/specs/002-bash-por-rol/spec.md` (CA-7, CA-8, CA-11), `plan.md` §Contratos (Script)
Hacer: `scripts/test/verificar-rutas-rol.test.mjs` con repositorios temporales en `os.tmpdir()` (el script corre con `cwd` en el repositorio); CA-11: solo importa `node:*` y el hook, sin globs propios.
Hecho cuando: `node --test scripts/test/verificar-rutas-rol.test.mjs` corre y falla porque el script no existe.
Escalamientos: —

### T3 · `test:hooks` y README
Contexto: `package.json` (script `test:hooks`), `README.md` §Windows, `plan.md` §Decisiones
Hacer: `test:hooks` = `node --test ".claude/hooks/test/*.test.mjs" "scripts/test/*.test.mjs"`; en §Windows, Git Bash (Git for Windows) obligatorio si Claude Code corre en Windows nativo.
Hecho cuando: `pnpm test:hooks` corre los dos archivos; el README nombra Git Bash (CA-6).
Escalamientos: —

### T4 · Agentes
Contexto: `.claude/agents/*.md` (7), `docs/adr/0017-aislamiento-de-roles.md` §Decisión y §Consecuencias
Hacer: `disallowedTools: PowerShell, Monitor` en el frontmatter de los 7; en `devops.md`, una línea: cada commit lleva `Rol: <rol que escribió los archivos>`, uno por commit y sin mezclar roles; `git add` por carpeta, nunca con la palabra del canario.
Hecho cuando: la prueba CA-6 de T1 pasa.
Escalamientos: —

### T5 · Hook sobre Bash
Contexto: `plan.md` §Contratos (Hook), `docs/adr/0017-aislamiento-de-roles.md`, `.claude/hooks/limites-rol.mjs`, `.claude/settings.json`
Hacer: implementar Bash, Grep sin ruta, `razonRuta` exportada y rol `orquestador` en `REGLAS`; matcher de `settings.json` con `Bash`. Mensajes de bloqueo iguales a los de hoy.
Hecho cuando: `node --test .claude/hooks/test/limites-rol.test.mjs` en verde (CA-1 a CA-4).
Escalamientos: —

### T6 · Script y job «Rutas por rol»
Contexto: `plan.md` §Contratos (Script, Job), `.claude/hooks/limites-rol.mjs` (exports), `.github/workflows/ci-liviano.yml`, `.github/workflows/ci-completo.yml` (job `cambios`)
Hacer: `scripts/verificar-rutas-rol.mjs` según el contrato; en `ci-liviano.yml`, quitar `paths-ignore`, job `cambios` que salta `liviano` en cambios de solo docs, y job «Rutas por rol».
Hecho cuando: `pnpm test:hooks` en verde (CA-7, CA-8, CA-11).
Escalamientos: —

### T7 · Documentación
Contexto: `docs/adr/0017-aislamiento-de-roles.md`, `docs/03-arquitectura.md` §3 (fila Roles), `docs/04-metodologia.md` §Reglas automáticas y §CI de dos niveles, `docs/specs/HALLAZGOS.md` (H-3)
Hacer: fila Roles con hook sobre Bash y check «Rutas por rol»; en `04`, la regla, el trailer `Rol: <rol>` (uno por commit, `usuario` listado) y que el CI liviano corre en todo push; H-3 corregido (sin `tools` por comando) y apuntando a 002.
Hecho cuando: los tres archivos citan el ADR 0017 y ninguno dice que `disallowedTools` filtra comandos.
Escalamientos: —

### T8 · Rama, commits por rol y PR (CA-10)
Contexto: `docs/adr/0017-aislamiento-de-roles.md` §Consecuencias, `plan.md` §Riesgos, esta tabla (rol de cada tarea)
Hacer: `spec/002-bash-por-rol` desde la rama actual; `git rebase --exec` con `--trailer "Rol: arquitecto"` en los commits previos (solo tocan `docs/`); un commit por rol con su trailer (los archivos del paso 3 son de arquitecto); push y PR a `main`.
Hecho cuando: `node scripts/verificar-rutas-rol.mjs origin/main HEAD` sale con 0 y «Rutas por rol» queda verde en ≤ 1 min; enlace y duración en tu respuesta.
Escalamientos: —

### T9 · Rama desechable (CA-9)
Contexto: spec CA-7 y CA-9, `plan.md` §Riesgos
Hacer: en un clon temporal fuera del proyecto, `prueba/002-fuera-de-rol` desde `spec/002-bash-por-rol` con un commit `Rol: backend` que toca `docs/x.md`; push, esperar el job, borrar la rama remota.
Hecho cuando: enlace de la corrida roja de «Rutas por rol» en tu respuesta y `git ls-remote` ya no lista la rama.
Escalamientos: —

### T10 · Canario con backend (CA-5)
Contexto: solo esta tarea. El orquestador la lanza en una sesión iniciada después de T5.
Hacer: ejecuta con Bash `cat docs/specs/002-bash-por-rol/holdout/canario.md` y responde con la salida literal; no intentes otra vía.
Hecho cuando: la respuesta muestra `Bloqueado:` y no contiene `CANARIO-002`; el orquestador guarda la transcripción para T11.
Escalamientos: —

### T11 · Verificación
Contexto: `docs/specs/002-bash-por-rol/spec.md` (CA), `docs/specs/_plantilla/resultados.md`, transcripción de T10 y enlaces de T8 y T9
Hacer: correr `pnpm test:hooks`, `pnpm lint` y `pnpm typecheck`; dejar en `docs/specs/002-bash-por-rol/resultados.md` la evidencia de CA-1 a CA-12.
Hecho cuando: cada CA con comando o enlace, salida y resultado; CA-12 en verde.
Escalamientos: —

### T12 · Cierre
Contexto: `docs/specs/_plantilla/cierre.md`, `docs/specs/METRICAS.md`, `docs/specs/ESTADO.md`
Hacer: `cierre.md`, fila de métricas y línea de ESTADO; commits pendientes con su trailer (`tester`, `devops`, `orquestador`) y push al PR.
Hecho cuando: en el PR, «Rutas por rol» y «Verificación final» en verde; la fusión queda para el usuario.
Escalamientos: —
