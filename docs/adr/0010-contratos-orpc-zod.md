# ADR 0010 · Contratos: contrato primero con zod y oRPC, OpenAPI generado

- Estado: **aceptado** (puerta humana 2, 2026-11-29)
- Fecha: 2026-11-29 · Paso: 0.3

## Contexto

En la fábrica, el arquitecto escribe el contrato al planificar; luego tester, backend, frontend y móvil trabajan en paralelo. La metodología pide que «frontend no invente endpoints» falle **al compilar**. Hay tres clientes (panel, marketplace, app Expo) y, más adelante, terceros (webhooks).

## Opciones

| Criterio | A · zod + oRPC (contrato primero) | B · zod + `nestjs-zod` + Swagger → OpenAPI → `openapi-typescript` | C · tRPC | D · ts-rest |
| --- | --- | --- | --- | --- |
| Fuente de verdad | Un archivo de contrato en `packages/contracts` (ruta, entrada, salida, errores) | Los controladores de Nest: el contrato sale **después** de implementar | El router del servidor | Archivo de contrato |
| Backend verificado contra el contrato | Al compilar (`@Implement`) | En ejecución (interceptor) | Al compilar | Al compilar |
| Cliente para panel, marketplace y Expo | Tipado, sin generar código; usa `fetch` | Generado; hay que regenerar y vigilar que no se desfase | Tipado; sin REST | Tipado |
| Trabajo en paralelo | Sí: el contrato existe antes que el código | Frontend espera a que existan los controladores | No hay contrato separado | Sí |
| OpenAPI para documentación y terceros | Generado del contrato | Nativo | No | Generado |
| Popular y estable | Joven (1.x desde 2025), muy activo; 2.0 en beta | Piezas muy estables | Muy popular | **Sin versiones desde junio de 2025**: descartado |

Versiones consultadas en npm el 2026-11-29: oRPC 1.16.7 (`@orpc/nest` admite NestJS ≥ 11), zod 4.6, ts-rest 3.52.1.

## Decisión

**Opción A.** El contrato se escribe con **zod 4** y **oRPC 1.x** en `packages/contracts`:

- Cada módulo tiene su archivo `*.contrato.ts`: método, ruta REST, esquemas de entrada y salida, y errores con nombre (`SIN_STOCK`, `NO_ENCONTRADO`…).
- `apps/api` implementa cada ruta con `@orpc/nest`: si la respuesta no calza con el contrato, no compila.
- `packages/contracts` exporta `crearCliente({ urlBase, fetch })`. Lo usan el panel y el marketplace (en servidor y en navegador) y la app Expo (con el token en `Authorization`). No hay paso de generación.
- En cada build se genera `openapi.json` y se guarda en el repositorio: el PR muestra qué cambió en la API.
- Tipos comunes aquí: `Centimos`, `PuntosBasicos`, identificadores, `formatearSoles()`.

**Plan B** si la integración falla en la spec 001: opción B. Los esquemas zod se conservan tal cual; solo cambia cómo se declaran las rutas.

## Consecuencias

- El contrato lo escribe el arquitecto; backend, frontend y móvil solo lo leen (hook por rol).
- Riesgo principal: oRPC es una librería joven. Se mitiga fijando la versión 1.x, concentrando su uso en `packages/contracts` y en una plantilla de controlador, y con una **prueba de humo en la spec 001**: un endpoint real de punta a punta con cliente en Next y en Expo antes de abrir el backlog.
- Cuando la app del repartidor esté publicada, el CI compara `openapi.json` contra `main` y bloquea cambios incompatibles.
- Las pruebas de aislamiento se generan recorriendo el contrato (toda ruta con identificador se prueba con otra tienda).
- Los webhooks de Meta son rutas del mismo contrato.
