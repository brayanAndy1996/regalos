# NNN · Tareas

<!-- Cada tarea en 6 líneas o menos. Contexto = rutas exactas (y sección) que el agente lee; nada más. -->
<!-- Todo «Hecho cuando» de una tarea que escribe código incluye `pnpm lint` y `pnpm typecheck` en verde (Kaizen 002, H-7). -->
<!-- Las pruebas de bloqueo de rol (hook o CI) las ejecuta el orquestador desde la sesión principal, porque ningún rol puede hacer el commit de prueba. El borrado de ramas remotas desechables queda al usuario si la sesión no tiene permiso (Kaizen 002, H-9). -->
<!-- Las tareas de pruebas visibles del tester piden una prueba por cada punto de entrada de una regla de seguridad (importar y llamar, build y arranque), no solo la del CA literal (003, H-19). -->
<!-- El código de producción no se acomoda a un fixture: si una prueba necesita algo del entorno (p. ej. que el proceso siga vivo), lo da el fixture (003, T15). -->
<!-- Toda tarea que crea o toca un job de CI lo ejecuta una vez antes de reportar: en el PR o, si no se puede, su equivalente local con `CI=true`, los mismos comandos, servicios y herramientas del job (Postgres, semgrep, gitleaks). Deja el log como evidencia en `resultados.md` (comando, salida final, código de salida) y anota la duración medida; `timeout-minutes` se fija con esa medida más un margen (≥ 1.5×), nunca a ojo. Leer el workflow no cuenta como corrida (004, H-23, H-35, H-37). -->
<!-- Un job de CI que hace cumplir un umbral (cobertura, mutantes, tiempo, «no hay archivos sin X») se prueba rompiéndolo una vez: con el umbral violado sale en rojo, y con la guarda de «omitido» se comprueba que no se salta cuando hay config (004, H-23). -->
<!-- Una tarea que agrega una herramienta que deja archivos temporales o reportes (Stryker `.stryker-tmp`, cobertura) pide en «Hecho cuando» su carpeta en `.gitignore` y en los ignorados de ESLint, y `pnpm lint` en verde después de correrla. Los mutantes exigen línea base en verde: su tarea va después de la que deja todas las pruebas pasando (004, H-34). -->

| ID | Rol | Modelo · esfuerzo | Depende de | TDD | ADV | ∥ | Estado |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T1 | tester | Opus · high | — | sí | — | — | pendiente |

### T1 · Título
Contexto: rutas exactas a leer (con sección)
Hacer: qué producir, en una o dos líneas
Hecho cuando: condición verificable (CA-x); si escribe código, `pnpm lint` y `pnpm typecheck` en verde; si toca un job de CI, corrida real (o local con `CI=true`) con log y duración en `resultados.md`
Escalamientos: —
