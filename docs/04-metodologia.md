# Metodología de fábrica · proyecto Regalos

> Copia adaptada de la skill `metodologia-fabrica`. Las adaptaciones de este proyecto están resumidas abajo y marcadas en el texto con **[Regalos]**. Si la skill base cambia, se revisa esta copia en una spec D.

## Adaptaciones de este proyecto

| Fecha | Decisión | Dónde aplica |
| --- | --- | --- |
| 2026-11-29 | Nuevo rol **móvil** (React Native / Expo) para la app del repartidor, separado de frontend | Roles y modelos, Anexo B |
| 2026-11-29 | Quinta pregunta de riesgo: **costo externo o mensaje a un cliente real** | Niveles de riesgo |
| 2026-11-29 | Reglas automáticas nuevas: envoltorio único de WhatsApp, Meta simulado por defecto, stock solo con reserva | Reglas automáticas |
| 2026-11-29 | Ataques iniciales del dominio (stock por dos canales, combos, promociones, multitienda, webhooks, bot en bucle) | Pruebas adversariales, `ATAQUES.md` |
| 2026-11-29 | E2E móvil con Maestro en el CI completo | CI de dos niveles |


Ya no escribes código: diseñas la fábrica que lo produce. El humano define qué se construye y aprueba; los agentes especifican, prueban, implementan, atacan y verifican; y cada defecto mejora la fábrica, no solo el producto.

## Cómo usar esta skill

- **Repositorio vacío o sin `docs/specs/ESTADO.md`** → empieza por la Fase 0 (Arranque).
- **Existe `docs/specs/ESTADO.md`** → lee ese archivo y `CLAUDE.md`, y retoma el ciclo en la spec en curso.
- Tú (la conversación principal) eres el **orquestador**. No programas ni redactas specs: lanzas a los roles como subagentes, pides aprobaciones, escalas y llevas el tablero.
- Habla con el usuario en su idioma. Cuando le pidas una decisión, dale opciones cerradas con tu recomendación primero y la razón en una línea.
- Nada de esta skill reemplaza el criterio del usuario: si algo no encaja en su proyecto, propón el ajuste y anótalo como decisión con fecha.

## Principios

1. **Una sola puerta humana por spec**: el usuario aprueba la spec antes de que se escriba código. Lo demás lo hacen agentes.
2. **Las pruebas se pagan según el daño**: niveles de riesgo A–D deciden cuánto se prueba.
3. **Contexto exacto, modelo justo**: cada agente lee solo lo que su tarea lista, con el modelo más barato que la resuelve bien.
4. **Lo que se puede comprobar por máquina, se comprueba por máquina** (poka-yoke): lint, hooks, tipos y CI, no prosa en `CLAUDE.md`.
5. **Cada defecto vuelve a la fábrica** (kaizen): un hallazgo se cierra cuando la estación que debió atraparlo también cambió.
6. **Se mide**: cada spec deja métricas; los niveles y presupuestos se ajustan con datos, no con intuición.

---

## Fase 0 · Arranque de un proyecto en blanco

Cinco pasos y tres puertas humanas. Nada de código de producto hasta terminar el paso 0.4.

### 0.1 Descubrimiento · arquitecto · Opus 5.5 high

Entrevista al usuario en rondas cortas (máximo 5 preguntas por ronda). Cubre:

- Problema, usuarios y qué es el MVP (y qué queda fuera).
- Restricciones: presupuesto mensual de infraestructura, dónde se aloja, quién mantiene, plazos, idioma, normativa (datos personales, tributaria, sector).
- Integraciones externas y si tienen ambiente de pruebas.
- Datos sensibles y multiusuario o multiempresa (¿hay aislamiento entre clientes?).
- **Casos de oro**: 5 a 10 ejemplos reales con su resultado esperado exacto. Serán pruebas obligatorias y escenarios ocultos.

Salida: `docs/01-definiciones-base.md` (glosario, actores, alcance) y `docs/02-requerimientos.md` (requerimientos `RF-NNN`, historias `HU-NN`, no funcionales `RNF-NN`, casos de oro `CO-NN`).

**Puerta humana 1**: el usuario aprueba definiciones y requerimientos.

### 0.2 Riesgo del dominio · arquitecto · Opus 5.5 high

Adapta al dominio las cuatro preguntas de riesgo (ver Niveles de riesgo), arma un mapa de módulos con su nivel tentativo y escribe el catálogo inicial de ataques en `docs/specs/ATAQUES.md`. Va como sección de `docs/03-arquitectura.md`.

### 0.3 Arquitectura y stack · arquitecto · Fable 5.2 high

Es la decisión más cara de cambiar, por eso usa el modelo más capaz. Presenta 2 o 3 opciones en una tabla comparativa y recomienda una. Además de lo funcional, evalúa qué tan **apta para agentes** es cada opción:

| Criterio | Por qué importa en una fábrica |
| --- | --- |
| Tipado estático y compilador estricto | Atrapa errores sin escribir pruebas |
| Tecnología popular y estable | Los modelos la conocen bien y alucinan menos |
| Generadores por CLI | El código repetitivo no lo escribe el modelo |
| Pruebas rápidas y filtrables por paquete | Ciclos cortos y pocos tokens de salida |
| Monorepo con límites por carpeta | Los límites de carpeta son los límites de cada rol |
| Contratos generables (OpenAPI, zod, protobuf) | Backend y frontend trabajan en paralelo sin inventar |
| Lint extensible y mutation testing disponibles | Permite reglas automáticas y medir la calidad de las pruebas |
| Adaptadores externos detrás de puertos con mock | Se desarrolla y prueba sin depender de terceros |

Salida: `docs/03-arquitectura.md` y un ADR por decisión en `docs/adr/NNNN-titulo.md` (contexto, opciones, decisión, consecuencias). Las convenciones críticas del proyecto (cómo se representa el dinero, cómo se aísla cada cliente, cómo se manejan secretos) se deciden aquí, porque el paso 0.4 las convierte en reglas automáticas.

**Puerta humana 2**: el usuario aprueba arquitectura y stack.

### 0.4 Montaje de la fábrica · spec 001 · nivel D

Lo ejecutan devops (Haiku) y backend (Sonnet), con revisión del arquitecto. Deja listo:

- [ ] Esqueleto del repositorio según el ADR, con generadores CLI.
- [ ] `CLAUDE.md` corto: convenciones que **no** se pueden comprobar por máquina y punteros a `docs/`.
- [ ] `.claude/agents/<rol>.md` para los siete roles: arquitecto, backend, frontend, **móvil [Regalos]**, tester, adversario y devops (Anexo B).
- [ ] Hooks que hacen cumplir los límites de cada rol (ver Reglas automáticas). Antes de escribirlos, consulta la documentación vigente de hooks de Claude Code para saber cómo identificar al subagente activo; si no se puede, restringe herramientas y rutas en la definición de cada agente.
- [ ] Reglas automáticas iniciales para las convenciones críticas del ADR.
- [ ] Paquete de contratos (`packages/contracts` o equivalente) y cliente generado.
- [ ] CI de dos niveles (ver CI).
- [ ] `docs/04-metodologia.md`: una copia adaptada de esta skill con las decisiones del proyecto.
- [ ] `docs/specs/_plantilla/` y los tableros `ESTADO.md`, `HALLAZGOS.md`, `METRICAS.md`, `ATAQUES.md` (Anexo A).

Hecho cuando: la app levanta, el CI está en verde y una prueba demuestra que el hook bloquea a `backend` cuando intenta editar un archivo de pruebas.

### 0.5 Backlog · arquitecto · Opus 5.5 high

Divide los requerimientos en specs numeradas (`002-nombre`, `003-…`), cada una con nivel de riesgo y dependencias, y cárgalas en `ESTADO.md`. Orden sugerido: primero lo que fija contratos y aislamiento, luego el núcleo crítico, luego pantallas.

**Puerta humana 3**: el usuario aprueba el backlog. Desde aquí rige el ciclo por spec.

---

## Roles y modelos

Cada rol es un subagente en `.claude/agents/` con un modelo y esfuerzo por defecto. Manda el modelo que fija la tarea en `tasks.md`.

| Rol | Por defecto | Sube a | Hace | No hace (y cómo se impide) |
| --- | --- | --- | --- | --- |
| Orquestador | Sonnet 5.5 · medium | — | Recorre el ciclo, lanza roles, pide aprobaciones, escala, lleva `ESTADO.md` | Programar o redactar specs |
| Arquitecto | Opus 5.5 · high | Fable 5.2 · high en el paso 0.3 y en specs A muy ambiguas | Specs, planes, tareas, contratos, ADR, revisión final de A, ajuste de la fábrica | Código de producción |
| Backend | Sonnet 5.5 · medium | Opus 5.5 · high en el núcleo crítico | Servidor, workers, paquetes compartidos; corrige hallazgos | Tocar frontend; editar pruebas (hook) |
| Frontend | Sonnet 5.5 · medium | Sonnet 5.5 · high en pantallas complejas | Interfaz contra el contrato | Lógica de negocio; inventar endpoints (no compila) |
| Tester | Sonnet 5.5 · medium | Opus 5.5 · high en nivel A | Pruebas primero, escenarios ocultos, integración, E2E, verificación con evidencia | Código de producción (hook) |
| Adversario | Opus 5.5 · high | — (no escala) | Pruebas que intentan romper lo implementado | Código de producción (hook) |
| Móvil **[Regalos]** | Sonnet 5.5 · medium | Sonnet 5.5 · high en GPS en segundo plano, notificaciones y modo sin conexión | App del repartidor (`apps/repartidor`, Expo) contra el cliente generado del contrato; E2E con Maestro junto al tester | Lógica de negocio; tocar `apps/web`, `apps/panel` o la API; editar pruebas (hook) |
| Devops | Haiku 5.5 · medium | Sonnet 5.5 · medium para diseñar CI o Docker | Configuración, fixtures, git, correr y resumir checks, métricas; specs D | Decisiones de diseño |

**Precios de referencia** (API, noviembre de 2026, USD por millón de tokens de entrada / salida): Haiku 5.5 0,10 / 0,50 · Sonnet 5.5 2 / 10 · Opus 5.5 4 / 20 · Fable 5.2 8 / 40. Con suscripción no pagas por token, pero el consumo de cuota sigue la misma proporción.

**Por qué así**

- **Haiku es unas 20 veces más barato que Sonnet**: todo lo mecánico va a Haiku, con esfuerzo medium. El esfuerzo max en tareas mecánicas solo agrega tokens de razonamiento que no se usan.
- **Opus cuesta solo el doble que Sonnet**: en lo crítico conviene Opus, y suele rendir más Opus a esfuerzo medio que Sonnet a esfuerzo alto. Opus 5.5 trae esfuerzo medium por defecto, así que fíjalo explícitamente donde quieras high.
- **Las pruebas definen qué es correcto**: en el nivel A las escribe Opus, porque una prueba débil deja pasar un defecto caro.
- **El adversario es siempre Opus 5.5 high**: su trabajo es encontrar lo que nadie previó y su presupuesto ya está acotado (1 o 2 rondas de unas 15 pruebas), así que no se ahorra bajándolo a Sonnet ni se encarece subiéndolo a Fable. Para que no comparta los puntos ciegos de quien implementó, trabaja en una sesión distinta y empieza por caja negra, sin ver el código.
- **Fable 5.2 se reserva** para decisiones caras de revertir (arquitectura, stack, rediseños) y como último escalón. No es el modelo por defecto de ningún rol.

**Escalamiento**

1. Haiku falla una vez → el mismo rol con Sonnet.
2. Sonnet falla dos veces o la tarea es ambigua → el mismo rol con Opus high, o al arquitecto si es un problema de diseño.
3. Opus high falla dos veces en una tarea crítica → Fable 5.2 high, avisando al usuario.
4. No se escala «por si acaso». Cada escalamiento se anota en la tarea y cuenta en las métricas.

Antes de fijar el esfuerzo por subagente, revisa en la documentación vigente de Claude Code cómo se configura (frontmatter del agente o parámetro al lanzarlo).

---

## Niveles de riesgo A–D

El nivel de cada spec sale de cuatro preguntas. En el paso 0.2 se adaptan al dominio; esta es la forma genérica:

1. ¿Un error produce un **monto, cálculo, clasificación o documento legal incorrecto**?
2. ¿Un error puede **exponer datos o credenciales** de otro cliente, empresa o usuario?
3. ¿El error sería **difícil de notar a simple vista** por quien usa el sistema?
4. ¿Tiene **muchas combinaciones de entrada** o concurrencia?
5. **[Regalos]** ¿Un error puede **generar un costo externo** (mensajes pagados de WhatsApp, publicidad) o **escribirle a un cliente real** por error?

| Nivel | Cuándo | Pruebas | Definición de hecho (además de la común) |
| --- | --- | --- | --- |
| A · Crítico | Sí a (1) o (2) y al menos otra | TDD + escenarios ocultos + adversarial + mutation testing | TDD y ocultos en verde, rondas adversariales cerradas, cobertura ≥ 90 % por archivo, mutantes muertos ≥ 80 %, revisión final del arquitecto |
| B · Alto | Otras combinaciones con 2 o más sí | TDD (adversarial solo si la spec lo pide en un punto) | TDD en verde, casos de oro si aplican |
| C · Normal | Un sí | Después del código: 1 caso feliz + 1 de error por comportamiento público | Tipos y lint limpios |
| D · Bajo | Ningún sí | Sin pruebas dedicadas (tipos, lint y E2E) | Tipos y lint limpios, la app levanta |

- Las specs A y B se aprueban una por una; las C y D pueden aprobarse en bloque.
- **[Regalos] Pregunta 5**: un sí a (5) junto con al menos otro sí deja la spec como mínimo en **B**. Un sí a (5) con un sí a (1) o (2) la deja en **A**.
- **Recalibración**: si un módulo B deja escapar un defecto medio o alto, sus próximas specs suben a A.
- Los casos de oro son pruebas obligatorias en su módulo; en el nivel A son escenarios ocultos.

---

## Archivos de una spec

Cada funcionalidad vive en `docs/specs/NNN-nombre/`.

| Archivo | Qué responde | Tope | Lo leen los agentes |
| --- | --- | --- | --- |
| `spec.md` | Objetivo, alcance, fuera de alcance, nivel, criterios de aceptación verificables, preguntas abiertas | ~900 palabras | Sí |
| `plan.md` | Archivos, contratos, decisiones, riesgos | ~900 palabras (se omite en D) | Sí |
| `tasks.md` | Una fila por tarea: rol, modelo, esfuerzo, dependencias, TDD, ADV, ∥, estado; cada tarea con Contexto, Hacer y Hecho cuando | 6 líneas por tarea | Sí, solo su tarea |
| `holdout/` (solo A) | 3 a 6 escenarios que quien implementa nunca ve | — | Solo el tester, en el paso 8 |
| `resultados.md` | Evidencias y salidas de pruebas | sin tope | No |
| `cierre.md` | Fusión, decisiones, hallazgos y métricas | corto | No |

- Estados: borrador → aprobada → en curso → verificada → hecha (o bloqueada).
- La spec referencia requerimientos por ID; no los copia.
- Las decisiones del usuario quedan escritas en la spec, con fecha.
- Los cambios a la fábrica (plantillas, agentes, reglas, metodología) también son specs, normalmente de nivel D.

---

## El ciclo por spec

| Paso | Quién | Qué | Niveles |
| --- | --- | --- | --- |
| 1 · Especificar | arquitecto | `spec.md` | Todos |
| 2 · Aprobar | **usuario** | Puerta humana; si pide cambios, vuelve al paso 1 | Todos |
| 3 · Planificar | arquitecto | `plan.md`, `tasks.md` y contrato como código | Todos (sin plan en D) |
| 4 · Pruebas en rojo | tester | Pruebas desde los criterios; escenarios ocultos en A | A y B |
| 5 · Implementar | backend o frontend | Código mínimo hasta verde, luego refactor | Todos |
| 6 · Atacar | adversario | Ronda de caja negra y luego caja blanca | A |
| 7 · Corregir hallazgos | quien implementó | Corrige; 2.ª ronda solo si hubo hallazgos medios o altos | A |
| 8 · Verificar | tester | Cada criterio con evidencia; corre los escenarios ocultos | Todos |
| 9 · Revisión final | arquitecto | Revisión completa del cambio | A |
| 10 · Cerrar | devops | PR, CI completo en verde, `cierre.md` con métricas, fusión (con el CI liviano de la rama en verde, el orquestador abre el PR sin pedir permiso, decisión del usuario del 2026-11-29; y lo fusiona a `main` con merge, no squash, sin preguntar, cuando todos los checks están en verde, incluida «Verificación final», y el PR está `clean`; si algo está en rojo, falta o el PR no está limpio, no fusiona y avisa, decisión del 2026-11-30) | Todos |
| 11 · Ajustar la fábrica | arquitecto | Cada hallazgo medio o alto deja un cambio en la fábrica | Si hubo hallazgos |

**Reglas del orquestador**

- A cada subagente le pasas solo: la ruta de la spec, el ID de la tarea, el modelo y la instrucción «lee el Contexto de tu tarea y nada más».
- Lanzas en paralelo las tareas marcadas ∥ que no comparten archivos (por ejemplo, backend y frontend contra un contrato ya commiteado).
- Registras los hallazgos en `HALLAZGOS.md`, haces que quien implementó los corrija y que el tester vuelva a verificar.
- Al cerrar reportas en 8 líneas o menos: qué quedó, hallazgos, métricas y la spec que sigue.
- Al terminar una spec, se recomienda abrir una conversación nueva para la siguiente.
- Cuando el ciclo esté estable (después de unas 3 specs), conviene pasar lo mecánico a un script (`scripts/orquestador/`) que lea `tasks.md`, lance subagentes y actualice `ESTADO.md`; el orquestador LLM queda solo para decidir.

---

## TDD, escenarios ocultos y contrato

1. **Contrato**: si hay trabajo en paralelo, el arquitecto commitea primero los tipos o esquemas en el paquete de contratos. Inventar un endpoint no compila.
2. **Rojo**: el tester escribe las pruebas desde los criterios y confirma que fallan por la razón esperada. Commit `test(NNN): …, en rojo`.
3. **Escenarios ocultos (solo A)**: el tester escribe de 3 a 6 escenarios en `docs/specs/NNN/holdout/`, empezando por los casos de oro. Ninguna tarea de implementación los lista y el hook impide leerlos. Antes de congelarlos, el tester los corre contra el contrato y los esqueletos (fallan por la razón esperada) y revisa cada uno contra todos los CA que tocan los mismos datos; las aserciones de texto comparan entre casos, no prohíben palabras sueltas (004/T18 y 005/T21: 6 ocultos defectuosos en dos specs, H-50).
4. **Verde**: quien implementa escribe el código mínimo que pasa las pruebas visibles. No se escribe código que ninguna prueba exija.
5. **Refactor** con las pruebas en verde.
6. **Verificación**: si los escenarios ocultos fallan con las visibles en verde, es un hallazgo de **sobreajuste**. Se corrige el código y se revisa por qué los criterios no lo exigían.

- Quien implementa no edita ni lee las pruebas del tester, del adversario ni `holdout/`. Si una prueba parece mal, se escala.
- Se prueba el comportamiento público, no detalles internos.
- Al cerrar la spec, los escenarios ocultos pasan a la suite normal como regresión.
- Mientras se trabaja, corren solo las pruebas del paquete afectado; la suite completa, al cerrar.

---

## Pruebas adversariales (nivel A)

Un agente distinto al que implementó intenta romper el código. Cada prueba que falla es un hallazgo.

1. **Caja negra**: solo la spec y la interfaz pública.
2. **Caja blanca**: luego lee la implementación (consultas, permisos, secretos, concurrencia).
3. Cada hallazgo se registra con severidad (baja, media, alta) y causa raíz; lo corrige quien implementó.
4. Las pruebas adversariales que pasan se quedan como regresión.

- Nunca lo ejecuta el agente o la sesión que implementó. Solo escribe pruebas adversariales; el hook le impide tocar producción.
- **Presupuesto**: 1 ronda de unas 15 pruebas. La 2.ª ronda solo si la 1.ª deja hallazgos medios o altos; nunca más de 2.
- **Ajuste por métricas**: si 3 specs A seguidas de un módulo cierran la ronda 1 sin hallazgos medios o altos, ese módulo baja a 10 pruebas.
- El catálogo `ATAQUES.md` es vivo: el paso 11 le agrega cada ataque que funcionó y no estaba.
- **Concurrencia**: el adversario cruza cada par de escrituras sobre la misma fila forzando el cruce y lo repite ≥ 40 veces; la ronda 2 prueba la clase de cada hallazgo de la ronda 1 en todo el módulo, y quien corrige la busca igual (005, H-42, H-51).

Puntos de partida para el catálogo (se adaptan en el paso 0.2): montos en cero, negativos, redondeos en el límite y redondeos que se acumulan; cambio de identificadores de otro cliente en la URL y el cuerpo; usuario desactivado con sesión viva; secretos en logs y errores; caracteres especiales y saltos de línea en archivos exportados; XML y Excel maliciosos (XXE, fórmulas, inyección CSV); trabajos concurrentes sobre el mismo recurso; un proceso que muere a mitad del trabajo.

**[Regalos] Ataques iniciales del dominio** (van a `ATAQUES.md` en el paso 0.2):

- Dos canales (tienda física y marketplace) compran el último producto al mismo tiempo.
- Combo con un componente sin stock, o cuyo precio queda por encima de la suma de sus partes.
- Promoción vencida aplicada justo en el borde de la medianoche (zona horaria America/Lima).
- Promociones que se acumulan cuando no deben y dejan un total en cero o negativo.
- Una tienda lee o modifica productos, precios o pedidos de otra cambiando el identificador.
- Webhook de Meta repetido, desordenado o con firma falsa.
- Un cliente fuerza al bot a responder en bucle o a salir de la ventana de 24 horas.
- El contador de mensajes gratis no se reinicia o se reinicia dos veces al cambiar de mes.

---

## Reglas automáticas (poka-yoke)

Toda convención crítica que se pueda comprobar por máquina se comprueba por máquina y sale de `CLAUDE.md`.

| Tipo de regla | Mecanismo | Dónde falla |
| --- | --- | --- |
| Representación de datos críticos (por ejemplo, dinero nunca como número flotante) | Regla de lint o semgrep propia | CI nivel 1 |
| Aislamiento entre clientes (por ejemplo, toda consulta dentro del envoltorio de tenant) | Regla que prohíbe usar el cliente de base de datos fuera del envoltorio | CI nivel 1 |
| Seguridad de la base (por ejemplo, nunca desactivar RLS) | semgrep sobre migraciones | CI nivel 1 |
| Secretos | Escáner de secretos y regla sobre el logger con campos sensibles | CI nivel 1 |
| Quien implementa no edita pruebas ni `holdout/` | Hook `PreToolUse` según el rol, también sobre Bash (ADR 0017): bloquea comandos con `holdout`, búsquedas recursivas sin ruta y destinos de escritura fuera de las carpetas del rol | Al instante |
| Tester y adversario no tocan producción | El mismo hook | Al instante |
| Cada commit solo toca las rutas de su rol | Check de CI «Rutas por rol»: lee el trailer `Rol: <rol>` (exactamente uno por commit) y evalúa cada ruta tocada con la misma tabla del hook; `Rol: usuario` omite el control y queda listado en el resumen del job | CI nivel 1 |
| Todo `timeout-minutes` de CI 2 sale de una medida con margen (≥ 1,5×), nunca a ojo (ADR 0023) | `.github/medidas-ci.json` (minutos del job completo, fecha, evidencia; en mutantes, `forzado: true`) y `scripts/ci-tiempos.mjs` en el job `cambios`: rojo si falta o sobra una medida, si `timeout < 1,5 × minutos`, si `1,5 × minutos > 360`, si una medida de mutantes no es forzada o si su evidencia no existe. Con `--corrida`, en «Verificación final»: rojo si un job usó más del 80 % de su `timeout`; se arregla midiendo de nuevo, no subiendo el número a ojo | CI nivel 2 (`cambios` y «Verificación final») |
| Cada escenario oculto queda revisado por escrito contra los CA y compila antes de congelarse (ADR 0023) | `scripts/ci-ocultos.mjs`: `--indice` en «Rutas por rol» (solo nombres de archivo: cada `EO-<n>` con su línea `EO-<n> ↔ CA-<m>: sin contradicción` en `resultados.md`, cada CA existe en `spec.md`, ninguna línea cita un EO sin archivo) y `--tipos` en `liviano` (`holdout/tsconfig.json` y `tsc --noEmit`; imprime solo `NNN: EO-<n> · <k> errores de tipos`). Exentas 003, 004, 005 y `_plantilla`. Comprueba que la revisión existe y que compila, no que sea cierta: la contradicción de fondo sigue a cargo del tester y del paso 8 (H-50) | CI nivel 1 |

El hook lee el texto del comando y no es un límite de seguridad: no ve `node -e` ni `sh -c '…'`. Esas escrituras las atrapa el check de CI; esas lecturas, nadie. `disallowedTools` de un agente quita herramientas enteras, no comandos; por eso solo se usa para `PowerShell` y `Monitor`. En Windows nativo se exige Git Bash. El hook resuelve las rutas desde la carpeta inicial y no sigue un `cd` del mismo comando, y bloquea Write y Edit fuera del proyecto (también el scratchpad): los roles usan rutas absolutas y temporales por Bash hasta la spec D `hook-bash-rutas` (005, H-55).
| Frontend no inventa endpoints | Cliente generado desde los contratos | Compilación |
| Integraciones externas en mock por defecto | Prueba que arranca la app sin credenciales externas | CI nivel 1 |
| **[Regalos]** Todo envío de WhatsApp pasa por `enviarWhatsApp()` (revisa contador mensual, ventana de 24 h e interruptor del bot) | Regla de lint que prohíbe usar el cliente de la API de Meta fuera del envoltorio | CI nivel 1 |
| **[Regalos]** Meta (WhatsApp y catálogos) en modo simulado por defecto; enviar de verdad exige una variable activada a propósito | Prueba que verifica que sin esa variable no sale ninguna petición a Meta | CI nivel 1 |
| **[Regalos]** El stock nunca se descuenta sin una reserva previa | Regla que prohíbe escribir el stock fuera del servicio de reservas | CI nivel 1 |

Cuando un hallazgo viola una convención que ya existía, el ajuste preferido es un mecanismo nuevo en esta tabla, no una línea más en `CLAUDE.md`.

---

## Mejora continua y parar la línea

En el paso 11, el arquitecto (unos 5 a 10 minutos) completa para cada hallazgo medio o alto:

| Causa raíz | Estación que debió atraparlo | Ajuste típico |
| --- | --- | --- |
| Spec ambigua | arquitecto | Una pregunta nueva en la plantilla de `spec.md` |
| Falta en el plan | arquitecto | Un ítem nuevo en la plantilla de `plan.md` |
| Regla no aplicada | lint, CI o hook | Un mecanismo nuevo en Reglas automáticas |
| Ataque no catalogado | adversario | Un ataque nuevo en `ATAQUES.md` |
| Prueba débil | tester | Un escenario oculto nuevo o un umbral de mutantes más alto |
| Error del modelo | el rol que falló | Un ejemplo o restricción en `.claude/agents/<rol>.md`, o subir el modelo de ese tipo de tarea |

Un hallazgo no se cierra sin su commit de ajuste, o sin «ninguno» con la razón.

**Parar la línea (andon)**: si la misma causa raíz aparece en 2 specs distintas, el orquestador detiene el backlog. Primero va una spec D que arregla la fábrica; después se sigue.

---

## Métricas

Devops (Haiku) llena estos campos en `cierre.md` y agrega una fila a `METRICAS.md`. Cada 5 specs, el orquestador le presenta al usuario un resumen de 5 líneas con las decisiones que sugieren los datos.

| Campo | Cómo se obtiene |
| --- | --- |
| Horas | Primer commit a fusión |
| Costo o tokens | Uso de la sesión al cerrar |
| Escalamientos | Conteo en `tasks.md` |
| Hallazgos por severidad | `HALLAZGOS.md` |
| Rendimiento a la primera | Tareas cerradas sin escalar ni rehacer / total |
| Mutantes muertos (solo A) | Reporte de mutation testing |
| Defectos escapados | Bugs encontrados después de «hecha», anotados contra la spec de origen |

**Decisiones que salen de las métricas**

- Defectos escapados en un módulo B → sus próximas specs suben a A.
- Un tipo de tarea escala en más de 1 de cada 3 specs → cambia su modelo por defecto.
- Rendimiento a la primera bajo el 70 % → revisar las plantillas de `spec.md` y `plan.md`.
- El adversario no encuentra hallazgos medios o altos en 3 specs seguidas de un módulo → baja su presupuesto.

---

## CI de dos niveles y definición de hecho

| Nivel | Qué corre | Cuándo | Meta de tiempo |
| --- | --- | --- | --- |
| 1 · Liviano | Lint con reglas propias, semgrep, escáner de secretos, tipos, build, pruebas unitarias, cobertura de los paquetes críticos | Todo push | ≤ 8 min |
| 2 · Completo | Aislamiento entre clientes, cobertura completa, integración con base de datos, E2E web, **E2E móvil con Maestro [Regalos]**, escenarios ocultos, en jobs paralelos | Pull request, push a `main`, a mano | ≤ 30 min |
| 2 · Mutantes | Mutation testing incremental sobre los archivos que tocó una spec A | Pull request de specs A | En paralelo |

- El CI liviano corre en todo push, también de solo documentación; en ese caso solo trabaja «Rutas por rol» (≤ 1 min) y se salta el job pesado (ADR 0017). Todo commit lleva el trailer `Rol: <rol>`, uno por commit; los commits del usuario llevan `Rol: usuario` y el job los lista. `Rol:` va en el último párrafo del mensaje, junto a `Co-Authored-By:` y `Claude-Session:` (copiadas letra por letra del aviso de atribución de la sesión) y sin línea en blanco entre ellos: si no, git no lo lee como trailer; se comprueba con `git log -1 --format='%(trailers:key=Rol,valueonly)'` (004; 005, H-59). Antes de cada commit se relee el mensaje contra el diff final (H-61); con `git commit --only`, un archivo nuevo necesita antes `git add -N` (H-56). Un segundo push a la misma rama cancela la corrida anterior (salvo en `main`).
- Cada `timeout-minutes` de CI 2 tiene su medida en `.github/medidas-ci.json` y «Verificación final» contrasta la duración real de cada job con su `timeout`: más del 80 % es rojo y no se fusiona hasta medir de nuevo. Un oculto sin su revisión escrita o que no compila deja en rojo CI 1 (ADR 0023).
- Una guarda de CI se prueba rompiéndola una vez, de preferencia con la corrida del PR. Si la spec necesita ramas desechables, las declara en su plan (o en la tarea, si no lleva plan), pide permiso al usuario para crearlas y le deja el borrado, con los nombres exactos: la sesión no puede borrar ramas de GitHub, el proxy responde 403 a `gh api -X DELETE …/git/refs` y a `git push --delete` (028, H-65).
- Flujo: rama `spec/NNN-nombre` → pull request a `main` → CI completo en verde → fusión.

**Definición de hecho común a todos los niveles**: criterios de aceptación con evidencia en `resultados.md`, `tasks.md` actualizado, ningún secreto en código ni logs, CI en verde y métricas llenas en `cierre.md`. Cada nivel suma lo de su fila en Niveles de riesgo.

---

## Eficiencia de tokens

1. `CLAUDE.md` corto: lo no comprobable por máquina y punteros. Los documentos se leen por sección.
2. Cada tarea lista su Contexto: los archivos exactos. El agente no explora fuera salvo que esté bloqueado.
3. Topes: `spec.md` y `plan.md` de unas 900 palabras; cada tarea en 6 líneas o menos. Las evidencias van a `resultados.md`, que ningún agente lee para trabajar.
4. TDD solo en A y B; adversarial solo en A, con presupuesto fijo.
5. Pruebas filtradas al paquete afectado mientras se trabaja; suite completa al cerrar.
6. La salida de pruebas y lint la resume Haiku: solo los fallos, con archivo y línea.
7. El código repetitivo y el cliente del contrato se generan por CLI.
8. Las tareas mecánicas parecidas se agrupan en una sola sesión de Haiku.
9. Un subagente recibe la ruta de la spec y el ID de la tarea, no el contexto repetido.
10. No se releen archivos ya leídos; ediciones puntuales en vez de reescribir archivos.
11. Una conversación nueva por spec.
12. `ESTADO.md` liviano: una línea por spec; el detalle va a `cierre.md`.

---

## Adopción gradual

- **Desde la spec 001**: puerta humana, niveles, roles y modelos, TDD, adversarial, reglas automáticas, hooks, contratos, mejora continua, parar la línea y métricas.
- **Desde la primera spec A**: escenarios ocultos y mutation testing.
- **Después de 3 specs cerradas con métricas**: script del orquestador, y revisar presupuestos y modelos con los datos.

---

## Anexo A · Plantillas

### `spec.md`

```markdown
# NNN · Nombre
Nivel: A | B | C | D · Estado: borrador · Requerimientos: RF-…, HU-…

## Objetivo
## Alcance
## Fuera de alcance
## Nivel de riesgo
Preguntas 1–4: sí/no con una línea de justificación cada una.
## Criterios de aceptación
- CA-1: Dado …, cuando …, entonces … (verificable, con valores exactos)
## Casos de oro que aplican
## Preguntas abiertas
## Decisiones del usuario
- AAAA-MM-DD: …
```

### `plan.md`

```markdown
# NNN · Plan
## Archivos (crear / modificar)
## Contratos (tipos, endpoints, tablas)
## Decisiones y alternativas descartadas
## Riesgos
## Orden de candados
Si una transacción bloquea dos o más filas: el único orden en que se toman.
## Checklist de la fábrica
- [ ] ¿Toca datos de otro cliente? → aislamiento y su prueba
- [ ] ¿Toca dinero o cálculos legales? → tipo correcto y casos de oro
- [ ] ¿Toca secretos? → nunca en logs ni respuestas
```

### `tasks.md`

```markdown
| ID | Rol | Modelo · esfuerzo | Depende de | TDD | ADV | ∥ | Estado |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T1 | tester | Opus · high | — | sí | — | — | pendiente |

### T1 · Título
Contexto: rutas exactas a leer
Hacer: qué producir, en una o dos líneas
Hecho cuando: condición verificable
Escalamientos: —
```

### `cierre.md`

```markdown
# NNN · Cierre
Fusión: PR #…, AAAA-MM-DD
Decisiones: …
Hallazgos: …
## Métricas
Horas: · Costo/tokens: · Escalamientos: · Hallazgos (b/m/a): · Rendimiento a la primera: · Mutantes muertos: · Defectos escapados: 0 (se actualiza si aparecen)
```

### Tableros

```markdown
<!-- ESTADO.md -->
| Spec | Nivel | Estado | Tarea actual | Nota (≤ 200 caracteres) |

<!-- HALLAZGOS.md -->
| Spec | Hallazgo | Severidad | Causa raíz | Estación | Cambio en la fábrica (commit) |

<!-- METRICAS.md -->
| Spec | Nivel | Horas | Costo | Escalamientos | Hallazgos b/m/a | A la primera | Mutantes | Escapados |

<!-- ATAQUES.md -->
| Módulo | Ataques | Origen (spec del hallazgo) |
```

## Anexo B · Definición de un rol

`.claude/agents/backend.md` (los demás roles siguen la misma forma; antes de crearlos, confirma en la documentación vigente de Claude Code los campos del frontmatter):

```markdown
---
name: backend
description: Implementa servidor, workers y paquetes compartidos a partir de una tarea de tasks.md. Úsalo para el paso 5 y para corregir hallazgos.
model: sonnet
---

Eres el rol backend de una fábrica de software.

- Lee solo la spec y el Contexto de tu tarea. No explores fuera salvo que estés bloqueado; si lo estás, dilo y para.
- Escribe el código mínimo para que pasen las pruebas existentes. No edites pruebas: si una parece mal, repórtalo.
- Respeta los contratos de packages/contracts; si falta algo en el contrato, repórtalo al orquestador.
- Corre solo las pruebas del paquete afectado.
- Termina con: archivos cambiados, pruebas corridas y su resultado, y cualquier duda, en 5 líneas o menos.
```

### [Regalos] `.claude/agents/movil.md`

```markdown
---
name: movil
description: Implementa la app del repartidor (React Native / Expo) a partir de una tarea de tasks.md. Úsalo para el paso 5 en specs que tocan apps/repartidor.
model: sonnet
---

Eres el rol móvil de una fábrica de software.

- Lee solo la spec y el Contexto de tu tarea. Trabajas solo en apps/repartidor.
- Consume la API solo con el cliente generado de packages/contracts; si falta un endpoint, repórtalo y para.
- Sin lógica de negocio en la app: precios, stock y estados los decide la API.
- No edites pruebas. Corre solo las pruebas de apps/repartidor.
- Termina con: archivos cambiados, pruebas corridas y su resultado, y cualquier duda, en 5 líneas o menos.
```

## Anexo C · Prompt para retomar

```text
Usa la skill metodologia-fabrica. Lee CLAUDE.md y docs/specs/ESTADO.md, dime en 5 líneas dónde estamos y continúa el ciclo con la spec en curso (o propón la siguiente del backlog).
```
