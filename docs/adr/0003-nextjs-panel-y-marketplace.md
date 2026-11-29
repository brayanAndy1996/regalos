# ADR 0003 · Next.js para el panel (PWA) y el marketplace

- Estado: **aceptado** (decisión del usuario, 2026-11-29)
- Paso: 0.3 · formaliza `00-notas-planificacion.md`

## Contexto

Hay dos webs con necesidades distintas: el **marketplace** es público, debe cargar rápido en 4G (RNF-05) y ser encontrable en buscadores; el **panel** es privado, se usa desde el celular y se instala como PWA.

## Opciones

| Opción | A favor | En contra |
| --- | --- | --- |
| **Next.js (App Router) en ambas** | Render en servidor para el marketplace; muy conocido por los modelos; un solo stack de frontend | Dos procesos Node en el VPS (~200 MB cada uno) |
| SPA con Vite para el panel + Next.js para el marketplace | Panel más liviano | Dos formas de hacer frontend; menos código compartido |
| Astro para el marketplace | Muy rápido para contenido | Otro framework que aprender y mantener |

## Decisión

**Next.js 16 (App Router)** en `apps/marketplace` y `apps/panel`, con `output: 'standalone'` para imágenes pequeñas.

- `apps/panel` aloja **todas las pantallas con sesión**, separadas por grupos de rutas: tienda (dueño, vendedor), delivery (operador y vista móvil del repartidor) y plataforma (administrador).
- El panel es PWA (manifest + service worker con Serwist). Sin escritura sin conexión en el MVP: vender exige stock en línea.
- Ninguna app Next accede a la base de datos: solo hablan con la API mediante el cliente del contrato (ADR 0010).

## Consecuencias

- Componentes compartidos en `packages/ui` (Tailwind + shadcn/ui, que se agregan por CLI).
- El catálogo del marketplace se sirve con caché corta y revalidación por evento; la disponibilidad se vuelve a comprobar al agregar al carrito y al confirmar.
- Avisos de pedido nuevo al panel: consulta periódica + Web Push (sin WebSockets en el MVP).
