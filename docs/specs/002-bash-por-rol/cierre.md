# 002 · Cierre
Fusión: PR #2 (https://github.com/brayanAndy1996/regalos/pull/2), 2026-11-29, commit a6d055f. La rama `prueba/002-fuera-de-rol` ya se borró
Pendiente del usuario: borrar la rama remota `prueba/002-fuera-de-rol` (la sesión recibió 403 de permisos).
Decisiones:
- 2026-11-29: el rol de un commit va en un trailer obligatorio `Rol: <rol>`, uno por commit.
- 2026-11-29: `Rol: usuario` omite el control de rutas; el job lo lista en su resumen.
- 2026-11-29: `disallowedTools: PowerShell` en los 7 roles; Git Bash como requisito en el README.
- 2026-11-29: para todo rol salvo tester, se bloquean en Bash y Grep las búsquedas sin ruta o con una ruta ancestro de `docs/specs/*/holdout/`.
- 2026-11-29: aprobada la spec por el usuario; rol `orquestador` en la tabla (ESTADO.md, HALLAZGOS.md, tasks.md).
- Hook y script de rutas asignados a arquitecto y devops (no a backend).
- Reescritura de 2 commits sin trailer `Rol:` con force-push en la rama de trabajo.
- No se creó `spec/002-bash-por-rol`: el trabajo quedó en la rama de la spec.
Hallazgos: H-7 (media), H-8 y H-9 (bajas); detalle en `docs/specs/HALLAZGOS.md`.
Ajustes a la fábrica: H-7 y H-9 en `_plantilla/tasks.md` (paso 11, commits del PR #2); H-8 sin cambio por ahora, porque no frena el trabajo.

## Métricas
Horas: 0,45 · Costo/tokens: n/d (se toma del uso de la sesión) · Escalamientos: 0 · Hallazgos (b/m/a): 2/1/0 · Rendimiento a la primera: 10/12 · Mutantes muertos: n/a (nivel D) · Defectos escapados: 0 (se actualiza si aparecen)
