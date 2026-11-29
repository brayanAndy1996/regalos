# ADR 0017 · Aislamiento de roles: hook sobre Bash y check de rutas por commit

- Estado: **aceptado** (spec 002 aprobada por el usuario, 2026-11-29)
- Fecha: 2026-11-29 · Spec: 002-bash-por-rol · Cierra: H-3

## Contexto

El hook `PreToolUse` (`.claude/hooks/limites-rol.mjs`) limita por rol lo que se escribe con Write/Edit y lo que se lee de `docs/specs/*/holdout/` con Read/Grep/Glob, pero no ve Bash. Con la terminal, backend puede escribir una prueba (`cp`, `>`, `sed -i`) y cualquier rol puede leer `holdout/` (`cat`, `rg`). Eso rompe dos garantías de la fábrica: las pruebas definen qué es correcto y nadie que implemente ve los escenarios ocultos.

Según la documentación vigente de Claude Code: las reglas sobre Bash miran el texto del comando y no son un límite de seguridad; `disallowedTools` del agente solo quita herramientas enteras (`Bash(git push *)` quita Bash); `permissions.deny` filtra por comando pero para toda la sesión, no por rol; el sandbox del sistema no se configura por subagente y no corre en Windows nativo. PowerShell y Monitor ejecutan comandos que el hook no examina.

## Opciones

| Opción | Pros | Contras |
| --- | --- | --- |
| 1. Quitar Bash a los roles que implementan | Cierra todo | No pueden correr `pnpm test` ni `git`: inviable |
| 2. `permissions.deny` por comando | Nativo | Aplica a la sesión entera, también al tester y al orquestador |
| 3. Sandbox del sistema | Límite real del sistema operativo | No es por subagente; no corre en Windows nativo |
| 4. Solo CI por commit | Ve todo lo escrito, aunque venga de `node -e` | Se entera tarde; no ve lecturas |
| 5. **Hook que analiza el texto de Bash + check de CI por commit con la misma tabla** | Bloqueo al instante en el caso común; red de seguridad para escrituras que el texto no muestra | El análisis de texto es heurístico; las lecturas por intérprete no se detectan |

Para saber el rol de un commit: autor de git (descartado: todos los commits salen de la misma cuenta), nombre de rama (descartado: una rama mezcla roles), **trailer `Rol: <rol>`** (elegido: explícito, uno por commit, se lee con `git interpret-trailers`).

## Decisión

Opción 5.

- **Hook**: el matcher suma `Bash`. Para un rol de la tabla y salvo tester: bloquea todo comando que contenga `holdout` (sin distinguir mayúsculas) y toda búsqueda recursiva (`grep -r`, `rg`, `git grep`, `find`, herramienta Grep) sin ruta o con una ruta ancestro de `docs/specs/*/holdout/`. Extrae los destinos de escritura de redirecciones y de `tee`, `sed -i`, `perl -i`, `cp`, `mv`, `rm`, `touch`, `mkdir`, `ln`, `truncate` y `dd of=`, y evalúa cada uno dentro del proyecto con la misma regla de Write. Si el analizador falla, permite (el CI respalda); la regla de `holdout` es una expresión sobre el texto y no puede fallar.
- **Una sola tabla**: la evaluación de una ruta para un rol vive en `razonRuta(rol, ruta)` del hook; `evaluar` (Write, Edit y Bash) y `scripts/verificar-rutas-rol.mjs` la importan junto con `REGLAS`. El script no tiene lista propia de carpetas.
- **CI «Rutas por rol»** en `ci-liviano.yml`: cada commit sin merge del rango lleva exactamente un trailer `Rol:`; cada ruta tocada (también borradas y ambos lados de un renombre) debe estar permitida para ese rol. `Rol: usuario` omite el control y queda listado en el resumen. El push a `main` se omite (ya pasó por PR).
- Para que ese job corra también en pushes de solo documentación, `ci-liviano.yml` deja `paths-ignore` y salta el job pesado con un job de detección de cambios, como `ci-completo.yml`.
- Rol `orquestador` en la tabla, solo para el check: `docs/specs/ESTADO.md`, `docs/specs/HALLAZGOS.md`, `docs/specs/*/tasks.md`.
- Los 7 agentes llevan `disallowedTools: PowerShell, Monitor`; en Windows nativo se exige Git Bash.
- Cada archivo lo escribe el rol al que la tabla se lo permite: el hook (en `.claude/`) lo implementa arquitecto y el script (en `scripts/`) devops; no se amplía la tabla de backend.

## Consecuencias

- Todo commit, también los del usuario, necesita `Rol:`; devops hace un commit por rol y no mezcla roles. Los commits anteriores de una rama se reescriben con el trailer antes del PR.
- Quedan sin cubrir las lecturas de `holdout/` por intérprete (`node -e`, `sh -c '…'`, `cd` seguido de una ruta relativa) y por subagentes fuera de la tabla (p. ej. Explore). Las escrituras equivalentes las atrapa el CI.
- Falsos positivos posibles: la palabra `holdout` en un mensaje de commit o en `git add` con esa ruta (se usa `git add <carpeta de la spec>` o `-A`), y búsquedas sin ruta, que ahora exigen una ruta explícita. Se miden como hallazgos, no se desactiva la regla.
- `ci-liviano.yml` corre en todo push; en uno de solo documentación solo trabaja «Rutas por rol» (≤ 1 min).
- Cambiar `.claude/settings.json` exige sesión nueva (o recargar hooks) para que el matcher con Bash tome efecto.
