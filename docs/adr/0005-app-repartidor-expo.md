# ADR 0005 · App del repartidor en React Native con Expo (posterior al MVP)

- Estado: **aceptado** (decisión del usuario, 2026-11-29)
- Paso: 0.3 · formaliza `00-notas-planificacion.md`

## Contexto

En el MVP el repartidor usa una vista web móvil del panel. Después se necesita una app nativa (GPS en segundo plano, notificaciones, foto de entrega obligatoria, tolerancia a mala señal). Primero solo Android.

## Opciones

| Opción | A favor | En contra |
| --- | --- | --- |
| **React Native con Expo** | TypeScript y React como el resto; reutiliza el contrato y sus tipos; compilación en la nube (EAS); rol móvil ya definido | Otra cadena de compilación y pruebas (Maestro) |
| Solo PWA | Sin tiendas de apps | GPS en segundo plano y notificaciones poco confiables |
| Flutter o nativo (Kotlin) | Rendimiento | Otro lenguaje: no reutiliza contratos ni tipos; los agentes cambian de stack |

## Decisión

`apps/repartidor` con **React Native + Expo**, después del MVP. Consume la API solo con el cliente del contrato (`packages/contracts`). Sin lógica de negocio en la app.

## Consecuencias

- Desde ahora la API se diseña para tres clientes: sesiones por cookie (webs) **y** por encabezado `Authorization` (app), ver ADR 0011.
- Cuando la app esté publicada habrá versiones antiguas instaladas: los cambios del contrato deben ser compatibles hacia atrás (se revisa en el CI comparando el OpenAPI generado).
- `packages/ui` es web; la app tiene sus propios componentes.
- E2E con Maestro en el CI completo (metodología).
