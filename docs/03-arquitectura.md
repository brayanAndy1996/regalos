# 03 · Arquitectura

Estado: **aprobado** (puerta humana 2, 2026-11-29) · Requerimientos: `02-requerimientos.md`

## Riesgo del dominio (paso 0.2)

### Las cinco preguntas, adaptadas a este negocio

1. **Dinero o stock**: ¿un error produce un precio, descuento, envío, comisión, liquidación o stock incorrecto?
2. **Datos ajenos**: ¿un error puede exponer datos de otra tienda, o datos personales de clientes y destinatarios (nombre, celular, dirección, dedicatoria, captura de pago)?
3. **Invisible**: ¿el error sería difícil de notar a simple vista? Por ejemplo, un céntimo de redondeo acumulado, una comisión mal sumada en la semana o un stock fantasma.
4. **Combinaciones o concurrencia**: ¿hay muchas combinaciones (promociones × combos × variantes × tiendas) o acciones simultáneas (venta en local y marketplace, reservas que vencen)?
5. **Costo externo o cliente real**: ¿un error puede generar mensajes pagados de WhatsApp o publicidad, o escribirle a un cliente real?

Regla de nivel (de `04-metodologia.md`): **A** si hay sí a (1) o (2) y al menos otro sí; **B** con 2 o más sí en otras combinaciones (o (5) con otro sí); **C** con un sí; **D** sin ninguno.

### Mapa de módulos del MVP

| Módulo | 1 | 2 | 3 | 4 | 5 | Nivel | Nota |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Montaje de la fábrica (spec 001) | — | — | — | — | — | **D** | Repositorio, Docker, agentes, hooks, CI |
| Tiendas, usuarios y acceso | — | sí | sí | — | — | **A** | Aislamiento entre tiendas, sesiones revocables, roles |
| Inventario y reservas | sí | — | sí | sí | — | **A** | Stock nunca negativo, reservas que vencen, dos canales |
| Motor de precios (promociones, combos, redondeo) | sí | — | sí | sí | — | **A** | Núcleo en `packages/dominio`, sin base de datos |
| Pedidos y subpedidos (envío, estados, rechazo parcial) | sí | sí | sí | sí | — | **A** | Recalcular envío y devolución cuando una tienda rechaza |
| Pagos (captura Yape/Plin, contra entrega) | sí | sí | sí | — | — | **A** | Las capturas son datos personales |
| Liquidación y comisiones | sí | sí | sí | — | — | **A** | Una tienda nunca ve la liquidación de otra |
| Seguimiento del pedido por enlace público | — | sí | sí | — | — | **A** | El enlace no debe ser adivinable ni exponer más de lo necesario |
| Ventas en local | sí | — | — | sí | — | **B** | Usa el motor de precios y las reservas, que ya son A |
| Marketplace (catálogo público agregado) | — | sí | sí | — | — | **A** | Solo productos publicados de tiendas activas; nada de datos internos |
| Delivery (zonas, franjas, asignación, vista del repartidor) | sí | sí | — | — | — | **A** | El repartidor solo ve direcciones de sus entregas asignadas |
| Catálogo (productos, variantes, fotos, historial de precios) | — | sí | — | — | — | **C** | El aislamiento lo garantiza el envoltorio de tienda, probado en el módulo de acceso |
| Pantallas de combos y promociones (formularios) | — | — | — | — | — | **D** | La lógica vive en el motor de precios |
| Enlaces `wa.me` para compartir | — | — | — | — | — | **D** | Solo arma un enlace |

**Módulos posteriores al MVP** (nivel tentativo, se recalcula al especificarlos):

| Módulo | Nivel | Por qué |
| --- | --- | --- |
| Bot de WhatsApp | **A** | (2) datos personales, (3), (4) y (5) costo y mensajes a clientes reales |
| Sincronización del catálogo con Meta | **B** | (1) precio o stock desactualizado en redes, (3) |
| App del repartidor | **B** | (2) direcciones, (4) modo sin conexión |
| Facturación electrónica SUNAT | **A** | (1) documento legal, (3) |
| Pasarela de pago con tarjeta | **A** | (1), (2), (4) |

### Casos de oro por módulo

| Módulo | Casos de oro |
| --- | --- |
| Motor de precios | CO-02, CO-03, CO-04, CO-05 |
| Inventario y reservas | CO-06, CO-07, CO-08 |
| Tiendas, usuarios y acceso | CO-09 |
| Pedidos y subpedidos | CO-01, CO-10 |
| Liquidación | CO-01, CO-02, CO-03, CO-10 |

El catálogo inicial de ataques está en `docs/specs/ATAQUES.md`.

---

## Arquitectura y stack (paso 0.3)

Diagrama: `docs/diagramas/arquitectura.drawio` (3 páginas) · Decisiones: `docs/adr/0001` a `0016`.

**En cinco líneas**

- Una **API en NestJS** atiende a las dos webs en Next.js, a la futura app del repartidor y a los webhooks. Un **worker** ejecuta trabajos en segundo plano con la misma lógica.
- **Una sola base PostgreSQL**. Cada tienda queda aislada por la propia base de datos (seguridad por filas, RLS), no por la buena memoria del programa.
- El **contrato** (zod + oRPC) se escribe antes que el código; backend y pantallas se verifican contra él al compilar.
- La **cola vive en Postgres** (pg-boss): un contenedor menos y ningún trabajo perdido entre «guardar» y «encolar».
- Todo corre con **Docker Compose en un VPS de 4 GB**; fotos y respaldos van a un almacenamiento externo. Costo estimado: US$ 8–25 al mes.

### 1. Vista general

| Componente | Tecnología | Qué hace | Con quién habla |
| --- | --- | --- | --- |
| `apps/marketplace` | Next.js 16 | Catálogo público, carrito, pedido como invitado, seguimiento | API (HTTP, cliente del contrato) |
| `apps/panel` | Next.js 16, PWA | Pantallas con sesión: tienda, delivery (operador y repartidor web) y plataforma | API |
| `apps/repartidor` | Expo (posterior al MVP) | App nativa del repartidor | API |
| `apps/api` | NestJS 12 | Cáscara HTTP: implementa el contrato, valida sesión y rol, llama a los casos de uso | Postgres, almacén de archivos, integraciones |
| `apps/worker` | Node + pg-boss | Vence reservas, avisa pedidos nuevos, liquida cada semana, genera miniaturas | Postgres, almacén de archivos, integraciones |
| `packages/aplicacion` | TypeScript | Casos de uso compartidos por API y worker (crear pedido, servicio de reservas, confirmar pago…) | `dominio`, `db`, `integraciones` |
| `packages/dominio` | TypeScript puro | Dinero, precios, promociones, combos, envío, comisión, estados. Sin base de datos | — |
| PostgreSQL 18 | Contenedor con volumen | Datos, sesiones y cola de trabajos | — |
| Caddy | Contenedor | HTTPS automático y enrutamiento | Internet |
| Almacén de archivos | Cloudflare R2 (disco local en desarrollo) | Fotos públicas, capturas privadas, respaldos | — |
| Integraciones | Puertos con simulador | Meta (WhatsApp, catálogos), SUNAT, pasarela: posteriores al MVP | Simulador por defecto |

**Cómo se comunican**

- Navegador → Caddy → `marketplace` o `panel`. Las rutas `/api/*` de cada dominio van directo a la API: mismo origen, sin CORS.
- Las apps Next **nunca tocan la base**: usan el cliente tipado que exporta `packages/contracts`, tanto en el servidor como en el navegador.
- API y worker no se llaman entre sí: comparten casos de uso y se coordinan por la cola en Postgres.
- La API encola trabajos **dentro de la misma transacción** que el cambio de negocio.
- Aviso de pedido nuevo a la tienda: consulta periódica del panel + Web Push. Sin WebSockets en el MVP.
- Catálogo del marketplace: caché corta con revalidación cuando cambia un producto; la disponibilidad se vuelve a comprobar al agregar al carrito y al confirmar.
- El cliente sigue su pedido con un enlace que lleva un token aleatorio largo, distinto del identificador del pedido. Muestra solo estado, franja y zona.

**Versiones** (consultadas en npm el 2026-11-29; se fijan en la spec 001)

| Pieza | Versión | Nota |
| --- | --- | --- |
| Node.js | 26 LTS | |
| TypeScript | 6.0.x | No la 7: `typescript-eslint` aún no la admite y de él dependen las reglas propias |
| pnpm · Turborepo | 10 · 2.x | |
| Next.js · NestJS | 16.4 · 12.6 | |
| zod · oRPC | 4.6 · 1.16 | oRPC 2.0 está en beta: no se usa |
| Drizzle ORM | 0.45 | La 1.0 está en beta: no se usa |
| pg-boss | 12.x | |
| Vitest · Playwright · Stryker | 5 · 1.65 · 10 | fast-check para pruebas por propiedades |
| ESLint · typescript-eslint | 10 · 8.x | Más semgrep y gitleaks |
| Expo SDK | 58 | Posterior al MVP |

**Aptitud para agentes del stack recomendado**

| Criterio de la metodología | Cómo se cumple |
| --- | --- |
| Tipado estático estricto | TypeScript `strict` en todo; contrato, esquema de base y dinero con tipos de marca |
| Popular y estable | Next, Nest, Postgres, zod, Vitest y Playwright son muy conocidos. Piezas jóvenes, acotadas a un paquete: oRPC, Drizzle, pg-boss |
| Generadores por CLI | `nest g`, `drizzle-kit generate`, `shadcn add`, y plantillas propias con `turbo gen` (módulo = contrato + caso de uso + controlador + pruebas) |
| Pruebas rápidas y filtrables | `pnpm --filter <paquete> test`; `dominio` no necesita base de datos |
| Monorepo con límites por carpeta | Una carpeta por rol; dependencias entre paquetes comprobadas por lint |
| Contratos generables | zod + oRPC → cliente tipado y `openapi.json` |
| Lint extensible y mutantes | ESLint con reglas propias, semgrep, Stryker con Vitest |
| Adaptadores con simulador | `packages/integraciones`: puerto + simulador por defecto + adaptador real |

### 2. Decisiones: opciones y recomendación

Las tablas completas, con todos los criterios, están en cada ADR.

**2.1 Backend** · ADR 0007

| Opción | Varios clientes | Worker | Aptitud para agentes |
| --- | --- | --- | --- |
| **NestJS, API separada** ✔ | Una API para todos | Proceso aparte, misma lógica | Muy conocido, generadores, inyección de adaptadores |
| Todo en Next.js | ¿Cuál de las dos webs atiende a la app y a los webhooks? | Next no tiene procesos de fondo | Mezcla backend y frontend en una carpeta: el hook por rol no los separa |
| Fastify + oRPC | Una API para todos | Igual que Nest | Más liviano, pero la estructura habría que inventarla y documentarla |

Recomendación: **NestJS como cáscara HTTP, con la lógica en `packages/dominio` y `packages/aplicacion`**. Razón: da convenciones conocidas a los agentes y deja la lógica probada fuera del framework.

**2.2 Aislamiento entre tiendas** · ADR 0008

| Opción | Catálogo de todas las tiendas | Pedido de 2 tiendas | Migraciones | Costo en el VPS |
| --- | --- | --- | --- | --- |
| BD por tienda | N consultas o una copia que se atrasa | Sin transacción común: no es «todo o nada» | N veces | Alto |
| Esquema por tienda | Unir N esquemas | Posible | N veces | Medio |
| **Base compartida + `tienda_id` + RLS** ✔ | Una consulta sobre vistas públicas | Una transacción | Una vez | Bajo |

Recomendación: **base compartida con RLS forzada, tres roles de base de datos y tres envoltorios** (`enTienda`, `enPublico`, `enPlataforma`). Razón: es la única opción que permite el marketplace y los pedidos multitienda sin copias ni operaciones a medias.

Por qué cumple lo que pidió el usuario («cada uno con su propia BD»): lo que se buscaba es que ninguna tienda vea ni toque datos de otra. Aquí quien separa es Postgres, que revisa cada fila en cada consulta; si el programa se equivoca u olvida el envoltorio, la consulta **falla** en vez de devolver datos ajenos. Y como cada fila lleva su `tienda_id`, una tienda se puede extraer a una base propia más adelante.

**2.3 ORM** · ADR 0009

| Opción | RLS en el esquema | SQL fino para stock | Migraciones SQL | Estado |
| --- | --- | --- | --- | --- |
| Prisma | No (a mano en cada migración) | Parcial; lo fino va sin tipos | Sí | `latest` en npm es hoy una versión candidata (8.0-rc) |
| **Drizzle** ✔ | Sí: políticas junto a cada tabla | Nativo y tipado | Sí | 0.45 estable; 1.0 en beta |
| Kysely | No tiene esquema | Nativo y tipado | A mano | Estable, menos usado |

Recomendación: **Drizzle 0.45**. Razón: las políticas de aislamiento salen solas en la migración y el SQL de stock queda tipado.

**2.4 Contratos** · ADR 0010

| Opción | Fuente de verdad | Backend verificado | Cliente (panel, marketplace, Expo) |
| --- | --- | --- | --- |
| **zod + oRPC** ✔ | Archivo de contrato, antes del código | Al compilar | Tipado, sin generar código |
| zod + Swagger de Nest → `openapi-typescript` | Los controladores (después del código) | En ejecución | Generado; puede desfasarse |
| tRPC | El servidor | Al compilar | Tipado, sin REST ni OpenAPI |
| ts-rest | Archivo de contrato | Al compilar | Sin versiones desde junio de 2025: descartado |

Recomendación: **contrato primero con zod + oRPC; `openapi.json` generado y guardado en el repositorio**. Razón: el arquitecto fija el contrato y todos los roles trabajan en paralelo contra él, con el compilador de árbitro. Riesgo: librería joven; la spec 001 la valida con un endpoint de punta a punta y hay plan B sin reescribir los esquemas.

**2.5 Autenticación** · ADR 0011

| Opción | Revocar al instante (RF-004) | Encaje con contrato y envoltorios | Costo |
| --- | --- | --- | --- |
| **Sesiones propias en Postgres** ✔ | Sí: se borra la fila | Total | ~300 líneas de nivel A |
| Better Auth | Sí, con ajuste | Parcial: rutas y tablas propias | Muchas funciones que no se usan |
| JWT | No, sin lista de revocados | Total | — |
| Servicio externo | Depende | No | Pago o mucha RAM |

Recomendación: **sesiones opacas en Postgres con argon2id**; cookie para las webs y `Authorization` para la app; roles en la sesión. Razón: el alcance es pequeño (usuario y contraseña) y así la sesión obedece las mismas reglas y pruebas que el resto.

**2.6 Colas** · ADR 0012

| Opción | Servicios extra | ¿Encola en la misma transacción? | Rendimiento |
| --- | --- | --- | --- |
| BullMQ + Redis | Redis | No: un trabajo se puede perder si el proceso muere | Miles por segundo |
| **pg-boss** ✔ | Ninguno | Sí | Cientos por segundo: sobra |

Recomendación: **pg-boss**. Razón: un contenedor menos y el pedido y su trabajo se guardan juntos o no se guardan.

**2.7 Concurrencia de stock** · ADR 0013

| Opción | Evaluación |
| --- | --- |
| **Actualización condicional atómica** ✔ | Una sentencia; imposible olvidar el bloqueo |
| `SELECT … FOR UPDATE` y luego escribir | Correcto, pero en dos pasos |
| `SERIALIZABLE` u optimista con versión | Correcto, con reintentos por todas partes |

Recomendación:

- Reservar = `UPDATE existencias SET reservado = reservado + n WHERE stock_fisico − reservado >= n`. Cero filas afectadas = «sin stock» y se deshace todo el pedido.
- Restricción `CHECK` en la base como última barrera; confirmar y liberar son transiciones condicionales (no se procesan dos veces).
- Combos descompuestos y reservados en orden fijo; todo el pedido multitienda en una transacción.
- Vencimiento (CO-08): trabajo diferido a los 30 minutos encolado con el pedido + barrido cada minuto; ambos llaman al mismo caso de uso idempotente. Confirmar pago y vencer compiten por la misma fila: gana uno.

Razón: la base de datos garantiza el invariante aunque el código falle.

**2.8 Archivos** · ADR 0014

| Opción | Fotos rápidas en 4G | Respaldo | Costo |
| --- | --- | --- | --- |
| Disco del VPS | Las sirve el VPS, lejos del Perú | Hay que copiarlas fuera | 0 |
| **S3 compatible (Cloudflare R2)** ✔ | Red de distribución | Ya están fuera del VPS | 10 GB gratis |
| MinIO en el VPS | Las sirve el VPS | Hay que copiarlas fuera | RAM |

Recomendación: **puerto `AlmacenArchivos` con disco local en desarrollo y R2 en producción**; depósito público para fotos y privado para capturas. Razón: los respaldos igual necesitan un almacenamiento externo, y así el VPS no guarda nada irreemplazable salvo la base.

Capturas de Yape (datos personales): entran por la API, se vuelven a codificar (sin metadatos), se guardan con nombre aleatorio en el depósito privado, solo las abre el operador con un enlace de 5 minutos, y se borran a los 90 días.

**2.9 Despliegue** · ADR 0015

| Tema | Opciones | Recomendación |
| --- | --- | --- |
| Proxy con HTTPS | Caddy · Traefik · Nginx + certbot | **Caddy**: certificados automáticos y configuración mínima |
| Despliegue desde `main` | GitHub Actions + GHCR + SSH · plataforma autoalojada · Kamal · construir en el VPS | **GitHub Actions construye, GHCR guarda, SSH actualiza Compose**: el VPS no compila y volver atrás es desplegar la etiqueta anterior |
| Respaldos (RNF-07) | `pg_dump` diario cifrado a R2 · archivado continuo · copias del proveedor | **`pg_dump` diario + antes de cada migración**, cifrado, retención 7/4/6, restauración probada cada mes de forma automática |

### 3. Convenciones críticas y su mecanismo

Entrada del paso 0.4. Detalle de representación en el ADR 0016; config y log, en el ADR 0018.

| Convención | Regla | Mecanismo automático | Dónde falla |
| --- | --- | --- | --- |
| **Dinero** | Entero en céntimos con tipo `Centimos`; porcentajes en puntos básicos | Tipo de marca: el resultado de una operación suelta no es `Centimos` | Compilación |
| | Sin flotantes ni aritmética fuera de `dominio/dinero` | ESLint `regalos/dinero-sin-flotantes`: prohíbe `parseFloat`, `toFixed`, `as Centimos` y `* / %` sobre `Centimos` fuera de ese módulo | CI 1 |
| | Columnas `integer` terminadas en `_centimos` | semgrep en migraciones: prohíbe `real`, `double precision`, `numeric`, `decimal`, `money` | CI 1 |
| | Redondeos correctos | Casos de oro CO-01 a CO-05 y CO-10, pruebas por propiedades y mutantes | CI 1 y 2 |
| **Aislamiento** | Toda consulta dentro de un envoltorio | ESLint: el cliente de base solo se importa dentro de `packages/db`; `pgTable` directo prohibido (se usa `tablaDeTienda` o `tablaGlobal`) | CI 1 |
| | | Roles de Postgres: la conexión sin envoltorio no tiene permisos | En ejecución (cualquier prueba) |
| | `enPlataforma` solo en módulos autorizados | ESLint con lista cerrada de carpetas | CI 1 |
| | La tienda sale de la sesión | `ContextoTienda` solo lo construye el guard | Compilación |
| | Ingreso y sesiones solo con `enAcceso` (rol `app_acceso`, ADR 0020) | ESLint: `enAcceso` y sus constructores solo en `aplicacion/src/acceso`; permisos por columna y RLS de `app_acceso` | CI 1 y en ejecución |
| | Nunca desactivar RLS | semgrep en migraciones: `DISABLE ROW LEVEL SECURITY`, `NO FORCE`, `BYPASSRLS`, `DROP POLICY`, `SECURITY DEFINER`, permisos a `regalos_app` | CI 1 |
| | Toda tabla nueva queda protegida | Prueba que lee el catálogo de Postgres: RLS forzada o lista de globales | CI 2 |
| | Recurso ajeno = 404 | `tests/aislamiento` generadas desde el contrato (CO-09) | CI 2 |
| **Secretos** | Nada secreto en el repositorio | gitleaks en pre-commit y CI | CI 1 |
| | Variables de entorno solo en `packages/config` | ESLint prohíbe `process.env` fuera; zod valida al arrancar api, worker, migraciones y `next start` (`instrumentation.ts`); si falla, una línea `config.invalida` con solo nombres y salida 1 (ADR 0018) | CI 1 y arranque |
| | Los clientes web no ven config de servidor | ESLint prohíbe a `apps/panel` y `apps/marketplace` importar `@regalos/config`; solo `@regalos/config/web` (sin pino ni variables de servidor) | CI 1 |
| | Sin secretos ni datos personales en logs | ESLint `no-console`; logger único con lista cerrada de campos permitidos y errores solo con tipo y código (ADR 0018), con pruebas, ocultos y mutantes que lo verifican | CI 1 |
| **Zona horaria** | Se guarda en UTC | semgrep en migraciones: prohíbe `timestamp` sin zona | CI 1 |
| | La hora actual llega por `Reloj` | ESLint prohíbe `new Date()` y `Date.now()` fuera del adaptador del reloj | CI 1 |
| | El desfase de America/Lima sale de una sola función (`desfaseDeLima`, en `packages/contracts/src/textos.ts`, junto a los textos para personas); decidir con hora de Lima (día, vigencia) solo en `dominio/tiempo` (ADR 0024) | ESLint prohíbe métodos de hora local de `Date` fuera de `dominio/tiempo` (no ve `Intl` con otra zona: revisión final); las pruebas de `dominio` y `contracts` corren con `TZ=UTC` y `TZ=Asia/Tokyo` | CI 1 |
| | Límite de vigencia | CO-04 como prueba | CI 1 |
| **WhatsApp** | Todo envío pasa por `enviarWhatsApp()` | ESLint: el cliente de Meta solo se importa desde ese archivo; semgrep prohíbe la URL de la API de Meta en otro lugar | CI 1 |
| **Meta simulado** | Simulador por defecto; real solo con `META_ENVIO_REAL=si` | Prueba que arranca sin variables y verifica que no sale ninguna petición; en todas las pruebas la red externa está bloqueada | CI 1 |
| **Stock** | Solo el servicio de reservas escribe stock | semgrep: prohíbe escribir en `existencias`, `reservas` y `movimientos_stock` fuera de `aplicacion/inventario` | CI 1 |
| | Nunca negativo | `CHECK` en la base; CO-06 con transacciones simultáneas; conciliación de movimientos | CI 2 |
| **Contrato** | Los clientes no inventan endpoints ni tocan la base | Cliente tipado del contrato; ESLint prohíbe a `apps/panel`, `apps/marketplace` y `apps/repartidor` importar `db`, `aplicacion`, `dominio` e `integraciones` | Compilación y CI 1 |
| **Roles** | Quien implementa no edita pruebas; tester y adversario no tocan producción; nadie salvo tester lee `holdout/` | Hook `PreToolUse` por ruta sobre Write, Edit, Read, Grep, Glob y Bash (el texto del comando, heurístico); `disallowedTools: PowerShell, Monitor` en los 7 agentes, que no pasan por el hook. Respaldo: check de CI «Rutas por rol» sobre el trailer `Rol:` de cada commit, con la misma tabla (ADR 0017) | Al instante y CI 1 |
| **Tiempos de CI** | Todo `timeout-minutes` de `ci-completo.yml` sale de una medida con evidencia y margen ≥ 1,5× | `scripts/ci-tiempos.mjs` contra `.github/medidas-ci.json` en el job `cambios`; con `--corrida`, en «Verificación final», rojo si un job usó más del 80 % de su `timeout` (ADR 0023) | CI 2 |
| **Escenarios ocultos** | Cada EO revisado por escrito contra los CA y compilando antes de congelarse | `scripts/ci-ocultos.mjs`: `--indice` en «Rutas por rol» (línea `EO-<n> ↔ CA-<m>: sin contradicción` por EO, solo nombres de archivo) y `--tipos` en `liviano` (`holdout/tsconfig.json` y `tsc --noEmit`). Solo comprueba que la revisión existe y que compila; la contradicción de fondo queda al tester y al paso 8 (ADR 0023, H-50) | CI 1 |

Cada regla propia lleva una prueba con un ejemplo que debe fallar.

### 4. Estructura de carpetas definitiva

Es la propuesta aprobada, con un agregado: `packages/aplicacion` (ver 2.1).

| Carpeta | Contenido | Escribe |
| --- | --- | --- |
| `apps/api` | NestJS: controladores del contrato, guards, filtros, cableado de adaptadores | Backend |
| `apps/worker` | Manejadores de la cola y tareas programadas | Backend |
| `apps/panel` | Next.js PWA: grupos de rutas `tienda`, `delivery`, `plataforma` | Frontend |
| `apps/marketplace` | Next.js: catálogo, carrito, pedido, seguimiento | Frontend |
| `apps/repartidor` | Expo (posterior al MVP) | Móvil |
| `packages/contracts` | Contrato por módulo (zod + oRPC), tipos comunes, cliente, `openapi.json` | Arquitecto |
| `packages/dominio` | Reglas puras: `dinero`, `tiempo`, `precios`, `combos`, `envio`, `comision`, `pedidos` (estados) | Backend |
| `packages/aplicacion` | Casos de uso: `inventario` (servicio de reservas), `pedidos`, `pagos`, `delivery`, `liquidacion`, `catalogo`, `acceso`, `mensajeria` | Backend |
| `packages/db` | Esquema Drizzle, `migraciones/*.sql`, envoltorios, roles, `colas` | Backend |
| `packages/integraciones` | Puertos, simuladores y adaptadores reales: archivos, Meta, reloj, Web Push | Backend |
| `packages/ui` | Componentes web compartidos (Tailwind + shadcn/ui) | Frontend |
| `packages/config` | `tsconfig`, ESLint con reglas propias, semgrep, validación de variables de entorno, logger y su subruta `web` para los clientes (ADR 0018) | Devops (revisa el arquitecto) |
| `**/*.test.ts` junto al código | Pruebas unitarias y de integración | Tester |
| `**/*.adv.test.ts` | Pruebas adversariales | Adversario |
| `tests/e2e` | Playwright | Tester |
| `tests/e2e-movil` | Maestro | Tester, con el rol móvil |
| `tests/aislamiento` | Pruebas entre tiendas | Tester |
| `docs/specs/NNN/holdout` | Escenarios ocultos | Solo tester |
| `infra/` | Dockerfiles, Compose, Caddy, respaldos, despliegue | Devops |
| `.github/workflows` | CI de dos niveles y despliegue | Devops |
| `docs/`, `.claude/` | Specs, ADR, tableros, agentes y hooks | Arquitecto (tableros y métricas: devops) |

**Dependencias permitidas** (una sola dirección; lo comprueba el lint)

```text
apps/panel, apps/marketplace  →  contracts, ui, config/web (solo la subruta)
apps/repartidor               →  contracts
apps/api, apps/worker         →  aplicacion, contracts, config
aplicacion                    →  dominio, db, integraciones, contracts
dominio, ui                   →  contracts
db, integraciones             →  contracts, config
contracts                     →  (nada del repositorio)
```

### 5. Modelo de datos de alto nivel

```mermaid
erDiagram
  TIENDA ||--o{ USUARIO : "dueño y vendedor"
  TIENDA ||--o{ PRODUCTO : publica
  PRODUCTO ||--|{ VARIANTE : tiene
  VARIANTE ||--|| EXISTENCIA : "stock"
  EXISTENCIA ||--o{ MOVIMIENTO_STOCK : registra
  TIENDA ||--o{ COMBO : arma
  COMBO ||--|{ COMBO_COMPONENTE : incluye
  COMBO_COMPONENTE }o--|| VARIANTE : usa
  TIENDA ||--o{ PROMOCION : define
  TIENDA ||--o{ VENTA_LOCAL : registra
  PEDIDO ||--|{ SUBPEDIDO : "se divide en"
  TIENDA ||--o{ SUBPEDIDO : atiende
  SUBPEDIDO ||--|{ LINEA : contiene
  LINEA ||--o{ RESERVA : bloquea
  RESERVA }o--|| EXISTENCIA : sobre
  PEDIDO ||--o{ PAGO : recibe
  PEDIDO ||--o| ENTREGA : genera
  ENTREGA }o--|| USUARIO : repartidor
  PEDIDO }o--|| ZONA_ENVIO : "se envía a"
  PEDIDO }o--|| FRANJA : "se entrega en"
  LIQUIDACION ||--|{ LIQUIDACION_TIENDA : detalla
  LIQUIDACION_TIENDA }o--|| TIENDA : "paga a"
  SUBPEDIDO }o--o| LIQUIDACION_TIENDA : "entra en"
```

| Grupo | Entidades | Quién las ve |
| --- | --- | --- |
| **De tienda** (`tienda_id` + RLS) | Productos, variantes, fotos, existencias, reservas, movimientos de stock, historial de precios, combos y componentes, promociones y usos, ventas en local, subpedidos y sus líneas, liquidación por tienda | Solo su tienda; la plataforma, en sus casos de uso |
| **De plataforma** | Pedidos (datos del cliente y del destinatario), pagos, entregas, historial de estados, liquidaciones, archivos, auditoría, claves de idempotencia | Solo roles de plataforma |
| **Globales** | Tiendas, usuarios, sesiones, zonas de envío, franjas y cupos, categorías, ocasiones, configuración (comisión, recargo), versiones de términos | Según rol; los usuarios de una tienda solo ven los de su tienda |
| **Vistas públicas** | Catálogo publicado, combos publicados, tiendas activas, zonas y franjas | Marketplace, solo lectura, sin columnas internas |
| **Cola** | Trabajos de pg-boss | API y worker |

Reglas del modelo:

- Todo producto tiene al menos una variante; el stock siempre es de la variante. Un combo no tiene stock.
- El pedido guarda los datos personales; el subpedido lleva solo lo que la tienda necesita para preparar (productos, cantidades, franja). Qué más ve la tienda se define en la spec de pedidos.
- Cada línea guarda una foto de nombre, precio, descuento y porcentaje de comisión al confirmar. La liquidación usa esa foto.
- Historiales (precios, stock, estados) solo admiten inserciones.
- Identificadores UUID v7; el seguimiento público usa un token aparte.

### 6. Flujo de un pedido multitienda (CO-10)

Ramo de 12 rosas (T1, S/ 60.00) + oso de 1 m (T2, S/ 120.00), zona centro, pago con Yape. Página 2 del diagrama.

1. **Catálogo**: el marketplace pide productos a la API, que lee las vistas públicas con `enPublico`.
2. **Carrito**: vive en el navegador (solo identificadores y cantidades). El marketplace pide una **cotización**; la API calcula con `dominio`: productos S/ 180.00, envío S/ 5.00 + S/ 3.00, total S/ 188.00.
3. **Confirmar**: `POST /api/pedidos` con clave de idempotencia. En **una transacción** (`enPlataforma`) la API:
   - vuelve a leer precios y promociones con la hora actual de Lima (RF-033) y valida tiendas activas, zona y cupo de la franja;
   - crea el pedido y **dos subpedidos** (T1 y T2) con sus líneas y la foto de precios;
   - **reserva el stock** de ambas tiendas con actualizaciones condicionales, en orden fijo;
   - encola el vencimiento a 30 minutos y los avisos a las tiendas.
   Si falta stock en cualquier línea, no queda nada guardado y el cliente ve qué producto se agotó.
4. **Respuesta**: enlace de seguimiento con token, datos de Yape del delivery y botón `wa.me`. Estado: *pago pendiente*.
5. **Captura**: el cliente la sube; la API la vuelve a codificar y la guarda en el depósito privado.
6. **Pago**: el operador abre la captura y confirma. Transición condicional *pago pendiente → confirmado*; las reservas pasan a descuento definitivo y se registran los movimientos. Si el vencimiento ganó la carrera, el operador ve «el pedido ya venció».
7. **Tiendas**: T1 y T2 reciben el aviso, cada una ve **solo su subpedido** (`enTienda`), lo confirma y lo marca listo.
8. **Si T2 rechaza** (RF-074): se devuelve su stock, el envío baja a S/ 5.00 y queda registrada la devolución al cliente (S/ 123.00). El resto del pedido sigue.
9. **Entrega**: con todos los subpedidos listos, el operador asigna repartidor. El repartidor ve solo sus entregas, recoge en T1 y T2, entrega y marca *entregado*.
10. **Liquidación semanal** (worker): por cada subpedido entregado, comisión del 10 % sobre productos. T1: comisión S/ 6.00, recibe S/ 54.00. T2: comisión S/ 12.00, recibe S/ 108.00. Delivery: S/ 18.00 + S/ 8.00 de envío.

Si nadie paga: a los 30 minutos el worker pasa el pedido a *vencido* y libera las reservas (CO-08).

### 7. Despliegue y costos

**Flujo**: PR con CI completo en verde → fusión a `main` → GitHub Actions construye las imágenes y las publica en GHCR → por SSH: respaldo, migraciones, `docker compose up -d`, comprobación de salud → si falla, vuelve a la versión anterior. Página 1 del diagrama.

**Contenedores en el VPS y memoria estimada**

| Contenedor | RAM |
| --- | --- |
| `postgres` | 700 MB |
| `api` | 200 MB |
| `worker` | 150 MB |
| `panel` | 250 MB |
| `marketplace` | 250 MB |
| `caddy` + `respaldo` | 60 MB |
| Sistema y Docker | 400 MB |
| **Total** | **≈ 2 GB** → VPS de **4 GB** con margen para picos |

**Costo mensual estimado** (precios referenciales; se confirman al contratar)

| Concepto | US$ al mes |
| --- | --- |
| VPS de 2 vCPU, 4 GB y 40 GB o más | 6 – 24 según proveedor |
| Dominio | 1 – 4 |
| Cloudflare: DNS, red de distribución y R2 hasta 10 GB | 0 |
| Certificados HTTPS | 0 |
| GHCR y GitHub Actions (minutos gratis limitados si el repositorio es privado) | 0 – 5 |
| Monitoreo de disponibilidad y errores (planes gratis) | 0 |
| **Total** | **≈ 8 – 25**, dentro de RNF-06 |

El costo de los agentes (tokens) no es infraestructura y se mide en `METRICAS.md`.

### 8. Riesgos de esta arquitectura y cómo se vigilan

| Riesgo | Mitigación |
| --- | --- |
| oRPC y Drizzle son jóvenes o aún sin 1.0 | Versión fijada; uso concentrado en `contracts` y `db`; prueba de humo en la spec 001; plan B descrito en los ADR |
| `enPlataforma` ve todas las tiendas | Lista cerrada de módulos, todos de nivel A, con ataque adversarial |
| Un solo VPS | Respaldo diario externo, restauración probada cada mes, imágenes versionadas |
| TypeScript 6 fijado por las reglas de lint | Se pasa a la 7 en una spec D cuando `typescript-eslint` la admita |
| Datos personales fuera del Perú (VPS y R2) | Declararlo en la política de privacidad; capturas privadas con retención de 90 días |

**Bot de WhatsApp** (posterior al MVP; pendiente de `00-notas-planificacion.md`): desde el 15 de enero de 2026 Meta prohíbe en la API de WhatsApp Business los asistentes de IA de propósito general; los bots de atención del propio negocio siguen permitidos. Un bot de reglas para catálogo, stock y estado del pedido queda dentro de lo permitido. Se confirma en los términos oficiales al especificar ese módulo. Fuente: [TechCrunch, 2025-10-18](https://techcrunch.com/2025/10/18/whatssapp-changes-its-terms-to-bar-general-purpose-chatbots-from-its-platform/).

### 9. Decisiones para la puerta humana 2

La opción **(a)** es la recomendada en todas.

**A. Decisiones de fondo**

| N.º | Pregunta | Opciones |
| --- | --- | --- |
| P1 | ¿Cómo se aíslan las tiendas? | **(a)** Base compartida con seguridad por filas (RLS): Postgres impide que una tienda lea a otra · (b) Un esquema por tienda · (c) Una base por tienda (el pedido de dos tiendas deja de ser «todo o nada») |
| P2 | ¿Backend? | **(a)** API separada en NestJS con la lógica en paquetes · (b) Fastify + oRPC · (c) Todo dentro de Next.js |
| P3 | ¿Se agrega `packages/aplicacion` a la estructura aprobada? | **(a)** Sí: casos de uso compartidos por API y worker · (b) No: van en `apps/api` y el worker los importa |
| P4 | ¿Autenticación? | **(a)** Sesiones propias en Postgres · (b) Librería Better Auth |
| P5 | ¿Dónde van fotos y capturas? | **(a)** Cloudflare R2 (cuenta gratis; el dominio se administra en Cloudflare) · (b) Disco del VPS |
| P6 | ¿Apruebas en bloque los cambios al stack tentativo? Drizzle en vez de Prisma · pg-boss en vez de BullMQ + Redis · contrato con zod + oRPC · Caddy + GitHub Actions + GHCR · estrategia de stock del ADR 0013 | **(a)** Sí, las cinco · (b) Quiero revisar alguna (indica cuál) |

**B. Negocio y operación**

| N.º | Pregunta | Opciones |
| --- | --- | --- |
| P7 | El cliente subió su captura, pero el operador no la revisó en 30 minutos. ¿Qué pasa? | **(a)** Subir la captura pausa el vencimiento: queda «pago en revisión» hasta que el operador decida · (b) Vence igual y se libera el stock |
| P8 | ¿Con qué inician sesión las tiendas y el personal? | **(a)** Celular + contraseña (se recupera con un enlace que envía el administrador por WhatsApp) · (b) Correo + contraseña |
| P9 | ¿Un solo panel para tienda, delivery y plataforma? | **(a)** Sí, `apps/panel` con secciones por rol · (b) Panel de plataforma y delivery en otra app |
| P10 | ¿Cuánto se guardan las capturas de pago? | **(a)** 90 días después de cerrar el pedido · (b) 30 días · (c) 1 año |
| P11 | ¿Ambiente de pruebas permanente antes de producción? | **(a)** No por ahora: el CI prueba con el mismo Compose · (b) Sí, en el mismo VPS · (c) Sí, en otro VPS |

**C. Datos que necesito del usuario**

| N.º | Pregunta | Opciones |
| --- | --- | --- |
| P12 | ¿Qué VPS contratamos? | **(a)** 4 GB en un proveedor económico (≈ US$ 6–12; servidores en EE. UU. o Europa) · (b) 4 GB en un proveedor con servidores en Sudamérica (≈ US$ 20–24; responde algo más rápido) |
| P13 | ¿Qué dominio usamos? | **(a)** Comprar uno `.pe` (≈ US$ 30–50 al año) · (b) Comprar uno `.com` (≈ US$ 12–15 al año) · (c) Ya tengo uno |

### Decisiones del usuario (puerta humana 2)

- 2026-11-29: P1 a (base compartida con RLS) · P2 a (NestJS) · P3 a (`packages/aplicacion`) · P4 a (sesiones propias) · P5 a (Cloudflare R2) · P6 a (Drizzle, pg-boss, zod + oRPC, Caddy + Actions + GHCR, estrategia de stock del ADR 0013).
- 2026-11-29: P7 a (subir la captura pausa el vencimiento: «pago en revisión») · P8 a (celular + contraseña) · P10 a (capturas 90 días) · P11 a (sin ambiente de pruebas permanente) · P12 a (VPS económico de 4 GB) · P13 a (dominio `.pe`).
- 2026-11-29: **P9 a** (confirmada en la puerta humana 3): un solo `apps/panel` con secciones por rol.
- 2026-11-29: **Desarrollo en la PC local**: el proyecto debe levantarse en la computadora del usuario (Windows con WSL2, macOS o Linux) con Docker Desktop y un solo comando, sin credenciales externas. Queda como RNF-13 y como criterio de la spec 001.
