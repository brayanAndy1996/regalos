# ADR 0007 · Backend: API separada en NestJS con la lógica fuera del framework

- Estado: **aceptado** (puerta humana 2, 2026-11-29)
- Fecha: 2026-11-29 · Paso: 0.3

## Contexto

La API atiende a varios clientes: panel, marketplace, la app del repartidor (posterior al MVP) y webhooks de Meta (posterior al MVP). Además hay un worker que ejecuta trabajos (vencer reservas, avisos, liquidación semanal, miniaturas) con las mismas reglas que la API. Los módulos centrales son de nivel A. Lo construyen agentes, así que pesan los criterios de aptitud de la metodología.

## Opciones

| Criterio | A · NestJS, API separada | B · Todo en Next.js (route handlers) | C · Fastify + oRPC, sin framework de aplicación |
| --- | --- | --- | --- |
| Tipado y compilador estricto | Bueno. La inyección de dependencias falla al arrancar, no al compilar (lo atrapa la prueba «la app levanta») | Bueno | Muy bueno: el cableado es código normal |
| Popular y estable | Muy alto (v12, años de ejemplos) | Muy alto como frontend; como backend de varios clientes es un uso menos común | Fastify sí; la estructura la inventaríamos nosotros |
| Generadores por CLI | `nest g` + plantillas propias con `turbo gen` | No para backend | Solo plantillas propias |
| Pruebas rápidas por paquete | Buenas si la lógica vive fuera de Nest | Difíciles: la lógica queda atada al entorno de Next | Muy buenas |
| Límites por carpeta = límites de rol | Claros: `apps/api` es de backend | Borrosos: backend y frontend en la misma app; el hook por rol no los separa | Claros |
| Contratos generables | Sí (`@orpc/nest`, ADR 0010) | Parcial | Sí (nativo) |
| Lint extensible y mutantes | Sí | Sí | Sí |
| Puertos con simulador | Muy bueno: inyección de dependencias nativa | Manual | Manual |
| Varios clientes (2 webs + app + webhooks) | Una API para todos | ¿Cuál de las dos apps Next atiende a la app móvil y a los webhooks? Acopla despliegues | Una API para todos |
| Worker de colas | Proceso aparte que reutiliza la misma lógica | Next no tiene procesos de fondo: igual hay que crear un worker | Igual que A |
| Memoria en el VPS | ~150 MB | Sin proceso extra | ~70 MB |

## Decisión

**Opción A: API separada en NestJS** (`apps/api`), usada como **cáscara HTTP**: controladores que implementan el contrato, guards de sesión y rol, filtro de errores, límites de peticiones e inyección de adaptadores (simulador o real).

La lógica **no** vive en Nest:

- `packages/dominio`: reglas puras, sin entrada ni salida (dinero, precios, promociones, combos, envío, comisión, estados del pedido).
- `packages/aplicacion` (**paquete nuevo**): casos de uso que combinan dominio + base de datos + integraciones (crear pedido, servicio de reservas, confirmar pago, liquidar). Son funciones normales de TypeScript.
- `apps/api` y `apps/worker` llaman a los mismos casos de uso. El worker es un proceso Node liviano con los manejadores de la cola.

Por qué el paquete nuevo: la API crea reservas y el worker las vence. Sin un lugar común, esa lógica se duplicaría o el worker importaría código de otra app.

## Consecuencias

- La regla «el stock solo se toca en el servicio de reservas» tiene una sola carpeta donde cumplirse.
- Las pruebas de `dominio` no necesitan base de datos ni Nest: son rápidas y aptas para mutation testing.
- Nest exige decoradores: las pruebas de `apps/api` usan Vitest con SWC. Se deja configurado en la spec 001.
- TypeScript se fija en **6.0.x**: `typescript-eslint` (base de las reglas propias) aún no admite TypeScript 7.
- Si Nest diera problemas, cambiar a la opción C solo toca `apps/api`, porque la lógica está fuera.
- Si el usuario no aprueba `packages/aplicacion`: los casos de uso irían en `apps/api` y el worker los importaría desde ahí (funciona, pero una app depende de otra).
