# NNN · Tareas

<!-- Cada tarea en 6 líneas o menos. Contexto = rutas exactas (y sección) que el agente lee; nada más. -->
<!-- Todo «Hecho cuando» de una tarea que escribe código incluye `pnpm lint` y `pnpm typecheck` en verde (Kaizen 002, H-7). -->
<!-- Las pruebas de bloqueo de rol (hook o CI) las ejecuta el orquestador desde la sesión principal, porque ningún rol puede hacer el commit de prueba. El borrado de ramas remotas desechables queda al usuario si la sesión no tiene permiso (Kaizen 002, H-9). -->

| ID | Rol | Modelo · esfuerzo | Depende de | TDD | ADV | ∥ | Estado |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T1 | tester | Opus · high | — | sí | — | — | pendiente |

### T1 · Título
Contexto: rutas exactas a leer (con sección)
Hacer: qué producir, en una o dos líneas
Hecho cuando: condición verificable (CA-x); si escribe código, `pnpm lint` y `pnpm typecheck` en verde
Escalamientos: —
