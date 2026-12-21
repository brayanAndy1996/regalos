# NNN · Tareas

<!-- Cada tarea en 6 líneas o menos. Contexto = rutas exactas (y sección) que el agente lee; nada más. -->
<!-- Todo «Hecho cuando» de una tarea que escribe código incluye `pnpm lint` y `pnpm typecheck` en verde (Kaizen 002, H-7). -->
<!-- Las pruebas de bloqueo de rol (hook o CI) las ejecuta el orquestador desde la sesión principal, porque ningún rol puede hacer el commit de prueba. El borrado de ramas remotas desechables queda al usuario si la sesión no tiene permiso (Kaizen 002, H-9). -->
<!-- Las tareas de pruebas visibles del tester piden una prueba por cada punto de entrada de una regla de seguridad (importar y llamar, build y arranque), no solo la del CA literal (003, H-19). -->
<!-- El código de producción no se acomoda a un fixture: si una prueba necesita algo del entorno (p. ej. que el proceso siga vivo), lo da el fixture (003, T15). -->
<!-- Toda tarea que crea o toca un job de CI lo ejecuta una vez antes de reportar: en el PR o, si no se puede, su equivalente local con `CI=true`, los mismos comandos, servicios y herramientas del job (Postgres, semgrep, gitleaks). Deja el log como evidencia en `resultados.md` (comando, salida final, código de salida) y anota la duración medida; `timeout-minutes` se fija con esa medida más un margen (≥ 1.5×), nunca a ojo. Leer el workflow no cuenta como corrida (004, H-23, H-35, H-37). Todo `timeout` nuevo o cambiado en `ci-completo.yml` lleva en el mismo PR su fila en `.github/medidas-ci.json` (`scripts/ci-tiempos.mjs` la exige); un rojo de «Verificación final» por pasar el 80 % del `timeout` se arregla midiendo de nuevo y actualizando la fila, nunca subiendo el número sin medir (ADR 0023). -->
<!-- La medida se rehace cuando una tarea suma pruebas lentas (repeticiones, pausas) a un paquete de la matriz o pasos a un job, y la tarea de CI mide todos los paquetes de la matriz con la corrida completa antes de fijar ningún tiempo. Stryker `--incremental` reutiliza resultados guardados: una medida de duración se hace con `--force`, igual que toda corrida tras cambiar constantes, config o fixtures fuera del archivo mutado, que el modo incremental no ve (005, H-49, H-54). -->
<!-- Una lista escrita a mano que reemplaza un descubrimiento automático (matriz de paquetes, rutas, archivos) lleva una guarda que la compara con los archivos y sale en rojo si falta una fila o hay una comentada (005, H-52). Toda tarea que agrega pruebas de un tipo nuevo nombra en «Hecho cuando» el job de CI que las corre (005, H-53). -->
<!-- Una tarea de corrección de un hallazgo pide buscar la misma clase de defecto en todo el módulo, no solo el caso reportado, y listar en el reporte las funciones revisadas (005, H-42, H-51). -->
<!-- Las pruebas del tester no dependen del azar: si alteran un valor aleatorio (token, id), fuerzan la alteración y comprueban que el valor cambió; si prueban concurrencia, fuerzan el cruce (esperan el bloqueo) y su «Hecho cuando» las repite ≥ 40 veces (005, H-41, H-48). -->
<!-- La tarea de escenarios ocultos pide, antes de congelarlos: correrlos contra el contrato y los esqueletos (fallan por la razón esperada, no por una aserción mal escrita), revisar cada uno contra todos los CA que tocan los mismos datos (una línea «EO-x ↔ CA-y: sin contradicción» en `resultados.md`), y que las aserciones de texto comparen entre casos (mismo mensaje con cuenta existente e inexistente) o contra el mensaje fijo del contrato, nunca prohíban palabras sueltas (004/T18, 005, H-50). Su «Hecho cuando» pide `holdout/tsconfig.json` y una fila `EO-x ↔ CA-y: sin contradicción` por cada EO: `scripts/ci-ocultos.mjs` exige ambas, pero solo comprueba que la revisión existe y que compila, no que sea cierta (ADR 0023). -->
<!-- Una tarea larga (mediciones, mutantes, repeticiones) escribe su log a disco con `tee` y commitea cada avance que le toca: un contenedor reiniciado corta al agente y se pierde lo que solo estaba en la terminal (005, T22f). -->

<!-- Un job de CI que hace cumplir un umbral (cobertura, mutantes, tiempo, «no hay archivos sin X») se prueba rompiéndolo una vez: con el umbral violado sale en rojo, y con la guarda de «omitido» se comprueba que no se salta cuando hay config (004, H-23). -->
<!-- Una tarea que agrega una herramienta que deja archivos temporales o reportes (Stryker `.stryker-tmp`, cobertura) pide en «Hecho cuando» su carpeta en `.gitignore` y en los ignorados de ESLint, y `pnpm lint` en verde después de correrla. Los mutantes exigen línea base en verde: su tarea va después de la que deja todas las pruebas pasando (004, H-34). -->

| ID | Rol | Modelo · esfuerzo | Depende de | TDD | ADV | ∥ | Estado |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T1 | tester | Opus · high | — | sí | — | — | pendiente |

### T1 · Título
Contexto: rutas exactas a leer (con sección)
Hacer: qué producir, en una o dos líneas
Hecho cuando: condición verificable (CA-x); si escribe código, `pnpm lint` y `pnpm typecheck` en verde; si toca un job de CI, corrida real (o local con `CI=true`) con log y duración en `resultados.md`; si prueba concurrencia, ≥ 40 repeticiones seguidas en verde
Escalamientos: —
