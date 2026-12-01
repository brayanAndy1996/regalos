# Backlog del MVP (paso 0.5)

Estado: **borrador** para la puerta humana 3 · Arquitecto · 2026-11-29 · Fuentes: `02-requerimientos.md`, `03-arquitectura.md` (mapa de riesgo, §4–§7), `HALLAZGOS.md`.

Cada spec es del tamaño de una conversación (3–8 tareas). Se referencian RF, RNF y CO por ID; los criterios de aceptación se escriben en el `spec.md` de cada una. Orden: fábrica → contratos y aislamiento → núcleo crítico → pantallas, intercalando pantallas en cuanto hay algo que mostrar (columna «Hito» = después de esa spec el usuario prueba algo con valor en su PC).

## Resumen

| # | Spec | Objetivo | Cubre | Nivel | Depende de | Fija | Hito |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 002 | `002-bash-por-rol` | Limitar Bash por rol y verificar en CI las rutas que toca cada rol | H-3 | D | 001 | Aislamiento de la fábrica | — |
| 003 | `003-config-y-logger` | Config de entorno validada y logger estructurado sin datos personales | RNF-08, RNF-10, RNF-12, RNF-13, H-6 | A | 002 | Contrato de config y de log | — |
| 004 | `004-aislamiento-tiendas` | Envoltorios `enTienda`/`enPlataforma`/`enPublico`, roles de Postgres y RLS | RF-003, RNF-01, CO-09, H-6 | A | 003 | Aislamiento de datos | — |
| 005 | `005-acceso-y-sesiones` | Ingreso con celular y contraseña, sesiones revocables y roles | RF-002, RF-004, RF-006, RNF-12, CO-09 | A | 004 | Contrato `acceso`, guards | — |
| 006 | `006-dinero-y-envio` | Dinero en céntimos, hora de Lima, envío y comisión en `dominio` | RNF-02, RNF-04, RNF-11, RF-091, RF-100, CO-01, CO-03, CO-10 | A | 002 | Tipos `Centimos` y fecha Lima | — |
| 007 | `007-tiendas-y-terminos` | Alta, suspensión y reactivación de tiendas; aceptación de términos; seed base | RF-001, RF-005, HU-12, RNF-13 | C | 005 | Contrato `tiendas` | H1 |
| 008 | `008-config-plataforma` | Zonas, recargo, franjas y cupos, comisión, categorías y ocasiones | RF-090, RF-093, RF-100 | C | 006, 007 | Contrato `configuracion` | — |
| 009 | `009-catalogo` | Productos, variantes, fotos, publicación e historial de precios (API) | RF-010–RF-013, RNF-09, RNF-10 | C | 005, 006, 008 | Contrato `catalogo` | — |
| 010 | `010-inventario-y-reservas` | Existencias, movimientos, reservas condicionales y vencimiento | RF-040–RF-043, RNF-03, RNF-09, CO-06, CO-08 | A | 009 | Servicio de reservas (ADR 0013) | — |
| 011 | `011-panel-catalogo` | Pantallas de productos, fotos, publicación y ajuste de stock | HU-01, RF-010–RF-012, RF-043, RNF-05 | D | 009, 010 | — | H2 |
| 012 | `012-motor-promos-combos` | Promociones, combos, ahorro y disponibilidad en `dominio` | RF-020, RF-021, RF-023, RF-030–RF-034, CO-02–CO-05, CO-07 | A | 006 | Contrato de cotización | — |
| 013 | `013-combos-y-promos-tienda` | Guardar y administrar combos y promociones desde el panel | HU-02, HU-03, RF-020, RF-030, RF-031 | C | 010, 012 | Contratos `combos`, `promociones` | — |
| 014 | `014-ventas-en-local` | Venta presencial rápida que descuenta stock al instante | HU-04, RF-050, RF-051, RF-042, CO-06 | B | 010, 012, 013 | — | H3 |
| 015 | `015-catalogo-publico` | Vistas públicas, búsqueda, filtros y agotados | RF-060, RF-061, CO-07 | A | 007, 010, 012 | Vistas públicas | — |
| 016 | `016-marketplace-catalogo` | Pantallas del catálogo y botón `wa.me` por producto | HU-06, RF-060, RF-061, RF-064, RNF-05 | D | 015 | — | H4 |
| 017 | `017-pedido-multitienda` | Cotizar y confirmar un pedido con subpedidos, reservas y cupos | RF-033, RF-041, RF-062, RF-063, RF-070, RF-072, RF-022, CO-01, CO-04, CO-06, CO-10 | A | 008, 010, 012, 015 | Contrato `pedidos`, estados | — |
| 018 | `018-pagos` | Captura Yape/Plin, revisión del operador y contra entrega | RF-080, RF-081, RF-083, CO-08 | A | 017 | Contrato `pagos` | — |
| 019 | `019-seguimiento-publico` | Enlace de seguimiento no adivinable y `wa.me` del pedido | RF-065, RF-064, RNF-08 | A | 017 | Token público | — |
| 020 | `020-marketplace-checkout` | Carrito, formulario de pedido, subida de captura y seguimiento | HU-06–HU-08, RF-062, RF-063, RNF-05 | D | 017, 018, 019 | — | H5 |
| 021 | `021-subpedidos-tienda` | Confirmar, rechazar y marcar listo; rechazo parcial; avisos | HU-05, RF-071, RF-073, RF-074, CO-10 | A | 017, 018 | Contrato `subpedidos` | — |
| 022 | `022-panel-pedidos-tienda` | Pantallas de subpedidos y avisos de pedido nuevo | HU-05, RF-071 | D | 021 | — | — |
| 023 | `023-entregas` | Asignar repartidor, recogido/entregado, cobro contra entrega | RF-092, RF-073, RF-082, RF-094 | A | 021 | Contrato `delivery` | — |
| 024 | `024-panel-delivery` | Panel del operador y vista web móvil del repartidor | HU-09, HU-10, RF-081, RF-092 | D | 018, 023 | — | H6 |
| 025 | `025-liquidacion` | Liquidación semanal por tienda y comisiones | HU-11, RF-100–RF-103, CO-01–CO-03, CO-10 | A | 023 | Contrato `liquidacion` | H7 |
| 026 | `026-datos-personales` | Ley 29733: borrado a pedido, retención de capturas y acceso | RNF-08, RF-062 | A | 018, 019, 023 | — | Listo para abrir |
| 027 | `027-despliegue-vps` (acción del usuario) | VPS, dominio `.pe`, Caddy, Actions + GHCR, respaldos a R2 | RNF-06, RNF-07, RNF-12 | A | 026 | Flujo de despliegue | Apertura |

**Totales**: 26 specs · A: 15 · B: 1 · C: 4 · D: 6.

**Adopción gradual**: 003 es la primera A (estrena escenarios ocultos y mutation testing con un módulo chico). Al cerrar 003 ya hay 3 specs con métricas (001–003): toca el script del orquestador y revisar presupuestos y modelos.

## Hitos de prueba para el usuario (RNF-13, en su PC, un solo comando)

- **H1 (tras 007)**: levantas todo, entras como administrador, ves Florería Rosa y Peluches Amor, das de alta una tienda y su dueño acepta los términos.
- **H2 (tras 011)**: Florería Rosa carga desde el celular sus productos con fotos, variantes, precio y stock (HU-01).
- **H3 (tras 014)**: la tienda arma el combo San Valentín y ve el ahorro de S/ 18.00; el vendedor registra una venta en el local y el stock baja (HU-02, HU-04).
- **H4 (tras 016)**: un cliente ve en el celular los regalos de T1 y T2 en el marketplace, con agotados y botón de WhatsApp (HU-06).
- **H5 (tras 020)**: un cliente hace el pedido de dos tiendas de CO-10 (total S/ 188.00), sube su captura y lo sigue por el enlace.
- **H6 (tras 024)**: pedido de punta a punta: pago confirmado, tiendas confirman, repartidor recoge y entrega.
- **H7 (tras 025)**: el administrador ve cuánto debe a cada tienda en la semana y cuánto ganó en comisiones (HU-11).
- **Listo para abrir (tras 026)**: todo el MVP probado en tu PC.
- **Apertura (tras 027)**: el sistema queda en internet con el dominio `.pe` y se abre a tiendas y clientes reales.

## Fichas

### 002 · bash-por-rol · D
- **Objetivo**: cada rol tiene `tools`/`disallowedTools` que restringen Bash, y un check de CI compara las rutas tocadas por cada commit de rol con sus carpetas (§4).
- **Cubre**: H-3. **Depende de**: 001. **Fija**: aislamiento de la fábrica (quién escribe y quién lee qué).
- **Nivel D**: ningún sí; es un cambio de la fábrica.
- **Va primera** (antes de la primera A): 003 estrena escenarios ocultos, y sin limitar Bash quien implementa podría leer `holdout/` con `cat` o escribir fuera de sus carpetas.

### 003 · config-y-logger · A
- **Objetivo**: esquema zod de variables de entorno validado al arrancar (api, worker, panel, marketplace, migraciones) y logger estructurado con lista de campos permitidos que nunca emite datos de clientes.
- **Cubre**: RNF-08 (logs), RNF-10 (arranca sin credenciales externas), RNF-12 (secretos fuera del código), RNF-13. **Depende de**: 002. **Fija**: contrato de config y de log que usan todas las specs.
- **Nivel A**: (2) un dato personal en logs o en el monitoreo externo de errores y (3) no se nota. La config sola sería D; va junta porque son 1–2 tareas y el logger la necesita; toma el nivel más alto.
- **H-6**: `apps/api/src/main.ts`, `apps/worker/src/main.ts`, las dos `page.tsx`, `packages/db/src/migrar.ts` y `drizzle.config.ts` pasan a cumplir `sin-process-env` y `no-console`.

### 004 · aislamiento-tiendas · A
- **Objetivo**: implementar `enTienda`, `enPlataforma` y `enPublico` (ADR 0008), roles de Postgres, RLS en tablas de tienda, tabla `tiendas` y el arnés de `tests/aislamiento`.
- **Cubre**: RF-003, RNF-01, CO-09 (a nivel de base). **Depende de**: 003. **Fija**: aislamiento de datos para todo el backlog.
- **Nivel A**: (2), (3) y (4) según el mapa (módulo de acceso).
- **H-6**: resuelve `aislamiento-db` en `conexion.ts`, retira o migra `eco.ts` y **borra el bloque de exenciones** de `eslint.config.mjs`.

### 005 · acceso-y-sesiones · A
- **Objetivo**: ingreso con celular y contraseña (P8), hash robusto, sesiones revocables que caen al suspender o eliminar, roles de tienda (dueño, vendedor; 1 + 1) y de plataforma, guards en la API.
- **Cubre**: RF-002, RF-004, RF-006, RNF-12, CO-09 (vía API). **Depende de**: 004. **Fija**: contrato `acceso`.
- **Nivel A**: (2) y (3) según el mapa.

### 006 · dinero-y-envio · A
- **Objetivo**: en `packages/dominio`, `dinero` (céntimos, redondeo, formato `S/ 0.00`), `tiempo` (UTC ↔ Lima), `envio` y `comision`, sin base de datos.
- **Cubre**: RNF-02, RNF-04, RNF-11, RF-091, RF-100 (cálculo), CO-01, CO-03 (redondeo), CO-10 (montos). **Depende de**: 002 (puede ir en paralelo con 004–005). **Fija**: tipos `Centimos` y fecha Lima en `contracts`.
- **Nivel A**: (1), (3) y (4) según el mapa (motor de precios). Va antes del catálogo porque el precio ya se guarda en céntimos.

### 007 · tiendas-y-terminos · C
- **Objetivo**: el administrador da de alta, suspende y reactiva tiendas; la tienda acepta términos versionados; pantallas de ingreso y de tiendas en el panel; comando de seed integrado al arranque.
- **Cubre**: RF-001, RF-005, HU-12, RNF-13. **Depende de**: 005. **Fija**: contrato `tiendas`.
- **Nivel C**: solo (3) (versión de términos mal guardada); el corte de acceso al suspender ya es de 005 y el aislamiento de 004.
- **Seed**: administrador, operador, repartidor, T1 Florería Rosa y T2 Peluches Amor con dueño y vendedor. **Hito H1**.

### 008 · config-plataforma · C
- **Objetivo**: el administrador configura zonas con tarifa, recargo por tienda adicional, franjas con cupo, porcentaje de comisión, categorías y ocasiones (pantallas de plataforma incluidas).
- **Cubre**: RF-090, RF-093, RF-100 (configurable). **Depende de**: 006, 007. **Fija**: contrato `configuracion`.
- **Nivel C**: solo (1) (una tarifa mal guardada), que se ve en pantalla; el consumo del cupo es de 017.
- **Seed**: zonas de los casos de oro (S/ 5.00, 7.00, 8.00), recargo S/ 3.00, comisión 10 %, franjas de ejemplo.

### 009 · catalogo · C
- **Objetivo**: API de productos, variantes, fotos (puerto de archivos con simulador local, R2 en producción), publicación en el marketplace e historial de precios solo de inserción.
- **Cubre**: RF-010–RF-013, RNF-09 (precios), RNF-10. **Depende de**: 005, 006, 008. **Fija**: contrato `catalogo`.
- **Nivel C**: solo (2), garantizado por el envoltorio de 004 (como dice el mapa). El stock no se toca aquí: es de 010.

### 010 · inventario-y-reservas · A
- **Objetivo**: existencias por variante, movimientos con motivo y usuario, ajuste manual, servicio de reservas con actualizaciones condicionales y vencimiento a 30 minutos en el worker.
- **Cubre**: RF-040–RF-043, RNF-03, RNF-09 (stock), CO-06 y CO-08 (a nivel de servicio). **Depende de**: 009. **Fija**: servicio de reservas (ADR 0013) que usan 014 y 017.
- **Nivel A**: (1), (3) y (4) según el mapa.
- **Seed**: los seis productos de los casos de oro con stock.

### 011 · panel-catalogo · D
- **Objetivo**: pantallas del panel de tienda para productos, variantes, fotos, publicar y ajustar stock, en celular.
- **Cubre**: HU-01, RF-010–RF-012, RF-043, RNF-05. **Depende de**: 009, 010.
- **Nivel D**: la lógica y el aislamiento viven en 009 y 010; E2E con Playwright. **Hito H2**.

### 012 · motor-promos-combos · A
- **Objetivo**: en `dominio`, promociones (porcentaje, monto fijo, N×M, cupón; vigencia en Lima; no acumulables salvo marca; mejor para el cliente; nunca en cero), precio y ahorro de combos y disponibilidad por componentes; cotización pura.
- **Cubre**: RF-020, RF-021, RF-023, RF-030–RF-034, CO-02–CO-05, CO-07 (cálculo). **Depende de**: 006. **Fija**: contrato de cotización que consumen 014, 015 y 017.
- **Nivel A**: (1), (3) y (4) según el mapa.

### 013 · combos-y-promos-tienda · C
- **Objetivo**: guardar y administrar combos y promociones de la tienda (tablas, contrato, API y formularios del panel), validando con el motor.
- **Cubre**: HU-02, HU-03, RF-020, RF-030, RF-031 (configuración). **Depende de**: 010, 012. **Fija**: contratos `combos` y `promociones`.
- **Nivel C**: la API es como el catálogo (solo (2), cubierto por 004); los formularios son D según el mapa; los cálculos y la conversión a Lima son de 006 y 012. CO-04 entra como prueba de punta a punta.
- **Seed**: combo San Valentín (S/ 105.00) y las promociones de CO-03, CO-04 y CO-05.

### 014 · ventas-en-local · B
- **Objetivo**: el vendedor registra una venta presencial desde el celular en segundos; se descuenta el stock al instante y se aplican promociones si la tienda lo permite.
- **Cubre**: HU-04, RF-050, RF-051, RF-042, CO-06 (lado local). **Depende de**: 010, 012, 013.
- **Nivel B**: (1) y (4) según el mapa; usa el motor y las reservas, que ya son A. Incluye su pantalla. **Hito H3**.

### 015 · catalogo-publico · A
- **Objetivo**: vistas públicas de solo lectura (`enPublico`) con productos y combos publicados de tiendas activas, búsqueda, filtros por categoría, precio, tienda y ocasión, y agotados.
- **Cubre**: RF-060, RF-061, CO-07 (visible). **Depende de**: 007, 010, 012. **Fija**: columnas de las vistas públicas.
- **Nivel A**: (2) y (3) según el mapa (nada de columnas internas ni tiendas suspendidas).

### 016 · marketplace-catalogo · D
- **Objetivo**: pantallas del marketplace (inicio, búsqueda, filtros, ficha de producto y combo, agotados) y botón `wa.me` por producto; carga < 3 s en 4G.
- **Cubre**: HU-06, RF-060, RF-061, RF-064 (producto), RNF-05. **Depende de**: 015.
- **Nivel D**: los datos y filtros vienen de 015; `wa.me` es D según el mapa. **Hito H4**.

### 017 · pedido-multitienda · A
- **Objetivo**: cotización y confirmación en una transacción con idempotencia: precios y promociones a la hora de Lima, subpedidos por tienda, foto de precios por línea, reservas en orden fijo, cupo de franja, consentimiento, estados del pedido en `dominio`.
- **Cubre**: RF-022, RF-033, RF-041, RF-062, RF-063, RF-070, RF-072, CO-01, CO-04, CO-06 (lado marketplace), CO-10. **Depende de**: 008, 010, 012, 015. **Fija**: contrato `pedidos` y máquina de estados.
- **Nivel A**: (1)–(4) según el mapa.

### 018 · pagos · A
- **Objetivo**: subir captura (recodificada, depósito privado), pausa del vencimiento en «pago en revisión» (P7), confirmación o rechazo del operador que convierte reservas en descuento definitivo; contra entrega.
- **Cubre**: RF-080, RF-081, RF-083, CO-08 (con pago). **Depende de**: 017. **Fija**: contrato `pagos`.
- **Nivel A**: (1), (2) y (3) según el mapa (las capturas son datos personales).

### 019 · seguimiento-publico · A
- **Objetivo**: enlace de seguimiento con token aparte, no adivinable, que muestra lo mínimo; botón `wa.me` del pedido.
- **Cubre**: RF-065, RF-064 (pedido), RNF-08. **Depende de**: 017. **Fija**: formato del token y datos expuestos.
- **Nivel A**: (2) y (3) según el mapa.

### 020 · marketplace-checkout · D
- **Objetivo**: carrito en el navegador, formulario de pedido (destinatario, zona, fecha, franja, dedicatoria, anónimo, consentimiento), subida de captura y página de seguimiento.
- **Cubre**: HU-06, HU-07, HU-08, RF-062, RF-063, RNF-05. **Depende de**: 017, 018, 019.
- **Nivel D**: precios, validaciones y consentimiento se deciden en la API (017–019); E2E con el flujo de CO-10. **Hito H5**.

### 021 · subpedidos-tienda · A
- **Objetivo**: la tienda ve solo su subpedido, lo confirma, rechaza o marca listo; el rechazo libera su stock, recalcula el envío y registra la devolución (RF-074); avisos a la tienda por un puerto con simulador.
- **Cubre**: HU-05, RF-071, RF-073 (listo), RF-074, CO-10 (con rechazo). **Depende de**: 017, 018. **Fija**: contrato `subpedidos`.
- **Nivel A**: (1)–(4) según el mapa (pedidos y subpedidos).

### 022 · panel-pedidos-tienda · D
- **Objetivo**: pantallas del panel de tienda para subpedidos (lista, detalle, confirmar, rechazar, listo) y aviso de pedido nuevo.
- **Cubre**: HU-05, RF-071. **Depende de**: 021.
- **Nivel D**: lo que ve la tienda lo decide la API de 021.

### 023 · entregas · A
- **Objetivo**: el operador asigna repartidor; el repartidor ve solo sus entregas, marca recogido y entregado, registra el cobro contra entrega y opcionalmente una foto; «en camino» solo con todo listo.
- **Cubre**: RF-073, RF-082, RF-092, RF-094. **Depende de**: 021. **Fija**: contrato `delivery`.
- **Nivel A**: (1) y (2) según el mapa (direcciones solo de entregas asignadas).

### 024 · panel-delivery · D
- **Objetivo**: panel del operador (pedidos, revisión de capturas, asignación) y vista web móvil del repartidor.
- **Cubre**: HU-09, HU-10, RF-081, RF-092. **Depende de**: 018, 023.
- **Nivel D**: permisos y visibilidad en la API de 018 y 023. **Hito H6**.

### 025 · liquidacion · A
- **Objetivo**: tarea semanal del worker que liquida los subpedidos entregados con la foto de la línea; vista por periodo y tienda para el administrador y vista propia para la tienda.
- **Cubre**: HU-11, RF-100–RF-103, CO-01, CO-02, CO-03, CO-10 (liquidación). **Depende de**: 023. **Fija**: contrato `liquidacion`.
- **Nivel A**: (1), (2) y (3) según el mapa. Incluye sus dos pantallas (chicas); toma el nivel de la API. **Hito H7**.

### 026 · datos-personales · A
- **Objetivo**: borrado o anonimización a pedido, borrado de capturas a los 90 días (P10), revisión de finalidad y de quién accede a cada dato personal.
- **Cubre**: RNF-08, RF-062 (consentimiento). **Depende de**: 018, 019, 023.
- **Nivel A**: (2) y (3). Condición para abrir la compra al público.


### 027 · despliegue-vps · A · requiere acción del usuario
- **Objetivo**: VPS de 4 GB (P12), dominio `.pe` (P13), Caddy con HTTPS, GitHub Actions + GHCR, despliegue por SSH con migración, salud y vuelta atrás, respaldo diario cifrado a R2 con restauración probada.
- **Cubre**: RNF-06, RNF-07, RNF-12. **Depende de**: 026 (todo el MVP). **Acción del usuario**: contratar VPS, dominio y cuenta de Cloudflare, y cargar los secretos.
- **Nivel A**: (2) un puerto o un respaldo expuesto filtra la base y (3) no se nota. Propuesta: ocultos y adversarial sobre la superficie expuesta; mutation solo sobre los scripts de respaldo y restauración.
- **Ubicación**: al final, por decisión del usuario (puerta 3, 2026-11-29): se sale a producción con el MVP completo. **Apertura**.

## Fábrica: specs D pendientes (sin numerar)

Cambios a la fábrica que salen del paso 11; el orquestador les da número al tomarlas, intercaladas entre specs del MVP.

### semgrep-sesion-en-migraciones · D
- **Objetivo**: reglas de semgrep sobre `packages/db/migraciones/**` que prohíben `set_config`, `SET ROLE`, `RESET ROLE`, `SET SESSION AUTHORIZATION`, `SECURITY DEFINER` y la cláusula `SET` de `CREATE/ALTER FUNCTION` (`proconfig`), sin importar mayúsculas, comillas, `U&"…"`, `E'…'` ni comentarios entre palabras; los comentarios SQL no cuentan como violación (hoy `cola/0003` menciona `SET ROLE` en un comentario). Toda excepción va en una lista nombrada en la regla con su motivo, revisada por el arquitecto. Ejemplos `violacion/` con las evasiones de la fila «Reglas de texto» de `ATAQUES.md` y `correcto/`.
- **Cubre**: H-36, H-32 (004, Riesgos conocidos (a)). **Depende de**: 004. **Barrera real**: las pruebas de catálogo de 004 (`tests/aislamiento`: políticas y funciones `SECURITY DEFINER`) y `comprobarSesion`; la regla es aviso temprano en el PR.
- **Nivel D**: cambio de reglas de la fábrica; no toca datos ni código de producción.

### hook-bash-rutas · D
- **Objetivo**: el hook de rol (`.claude/hooks/limites-rol.mjs`) resuelve bien las rutas de los subagentes: (1) sigue los `cd` de un mismo comando (`cd <ruta> && …`, `;`) al resolver destinos relativos de `sed -i`, `rm`, `mv`, `cp` y redirecciones; si el `cd` no se puede resolver (`$VAR`, `-`, `~`), sigue como hoy (lo respalda el CI «Rutas por rol»); (2) Write y Edit fuera del proyecto se permiten en el scratchpad de la sesión (hoy `relativa()` da `../..` y cuenta como «fuera de sus carpetas», H-8), igual que Bash ya permite escribir fuera del proyecto; (3) un rol puede borrar lo que dejan sus propias herramientas (`.stryker-tmp`). Pruebas en `.claude/hooks/test/` con cada caso reproducido y su inverso (el `cd ..` que hoy es falso negativo pasa a bloquearse).
- **Cubre**: H-55 y H-58 (005), H-8 (002) y el falso positivo de 004 (T21: con la carpeta inicial en `packages/db`, `cd <raíz> && cat >> docs/specs/004-…/resultados.md` se resolvía como `packages/db/docs/…`). Reemplaza a la ficha `hook-bash-sigue-cd`. **Depende de**: 002.
- **Nivel D**: cambio del hook. Mientras tanto, la viñeta «En Bash, rutas absolutas…» de cada `.claude/agents/<rol>.md` (rutas absolutas, sin `cd`, temporales por Bash, lo que no se puede borrar se reporta).

### contrato-texto-libre-obligatorio · D
- **Objetivo**: regla de lint propia sobre `packages/contracts/src/**` que marca `z.string()` sin `textoLibre`, `Contrasena` o un esquema de la lista de exenciones nombrada en la regla con su motivo (token, celular de `ingresar`), y `z.uuid()` fuera de `Uuid`; ejemplos `violacion/` y `correcto/`.
- **Cubre**: H-39, H-40 y H-46 (005): ADR 0021 dice que ninguna regla automática comprueba que el texto nuevo del contrato use `textoLibre` ni que los ids usen `Uuid`. La validación (`\p{Cc}` y `\p{Cs}`, que equivale a `isWellFormed` sin exigir ES2024) ya está en el contrato. **Depende de**: 005. **Barrera real**: las pruebas del contrato con NUL, sustitutos sueltos y mayúsculas.
- **Nivel D**: regla de la fábrica; se adelanta a la primera spec que agregue texto libre al contrato (007 o 009).

### pruebas-db-puerto-propio · D
- **Objetivo**: `packages/db/test/migrar.test.ts` (y toda prueba que arme su propia URL de Postgres) no depende de que :5432 sea el Postgres de pruebas: toma el puerto y la clave de la config de pruebas, y ante `28P01` falla con un mensaje que dice que hay otro Postgres en ese puerto.
- **Cubre**: H-57 (005): con un Postgres local con otra contraseña en :5432, la prueba falla con `28P01` aunque el código esté bien. **Depende de**: 004. **Prioridad**: baja; no afecta a CI.
- **Nivel D**: ajuste del arnés de pruebas.

### dev-docker-secreto-ca · D
- **Objetivo**: `pnpm dev:docker` construye en sesiones en la nube: el compose pasa el secreto `ca` que exige el Dockerfile (o se documenta el `--secret` y el comando lo agrega solo cuando existe el bundle del proxy), sin romper el arranque en la PC del usuario sin proxy.
- **Cubre**: H-20 (003). **Depende de**: 001. **Verificación**: desde un clon limpio, en la nube y sin la variable del proxy.
- **Nivel D**: infraestructura de desarrollo.

### next-edge-validacion-config · D
- **Objetivo**: `instrumentation.ts` de panel y marketplace importa la validación de config solo en el runtime `nodejs` con un `import()` dinámico, para que `next build` deje de avisar «Edge Runtime: `process.stderr`» desde `packages/config/dist/web.js`.
- **Cubre**: H-22 (003). **Depende de**: 003. **Hecho cuando**: `next build` de las dos apps sin el aviso y CA-11 de 003 sigue en verde.
- **Nivel D**: ajuste de build sin cambio de comportamiento; se adelanta si Next convierte el aviso en error.

## Posteriores al MVP (nivel tentativo, sin numerar)

- Bot de WhatsApp · **A** · (2), (3), (4) y (5).
- Sincronización del catálogo con Meta · **B** · (1) y (3).
- App del repartidor (Expo) · **B** · (2) y (4) sin conexión; foto de entrega obligatoria (RF-094).
- Plan pago y facturación electrónica SUNAT · **A** · (1) documento legal y (3).
- Pasarela de pago con tarjeta · **A** · (1), (2) y (4).
- Cuentas de cliente · **A** · (2) y (3): datos personales e historial de pedidos.

## Decisiones del usuario (puerta humana 3)

- 2026-11-29: **1c** el despliegue al VPS va al final (027), después de todo el MVP; las specs 018–027 originales se renumeraron a 017–026.
- 2026-11-29: **2a** ventas en local (014) antes del marketplace.
- 2026-11-29: **3a** (P9) un solo `apps/panel` con secciones por rol.

## Preguntas de la puerta humana 3 (respondidas)

1. **¿Cuándo se despliega al VPS?** (a) **Recomendado**: después de 016, como piloto para que tiendas reales carguen su catálogo, con la compra oculta hasta 026 · (b) después de 020, cuando ya se puede pedir · (c) al final, después de 026.
2. **¿Ventas en local (014) antes del marketplace?** (a) **Recomendado**: sí, valida reservas y motor con un flujo simple y da valor a las tiendas antes · (b) no, pasarla después de 020 para llegar antes al pedido del cliente.
3. **P9 pendiente de la puerta 2: ¿un solo `apps/panel` con secciones por rol (tienda, delivery, plataforma)?** (a) **Recomendado**: sí, como en la estructura aprobada (afecta 007, 011, 022 y 024) · (b) separar el panel de delivery y plataforma en otra app.
