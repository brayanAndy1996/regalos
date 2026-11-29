# ADR 0002 · Docker Compose en un VPS

- Estado: **aceptado** (decisión del usuario, 2026-11-29)
- Paso: 0.3 · formaliza `00-notas-planificacion.md` y RNF-06

## Contexto

El presupuesto de infraestructura del MVP es de US$ 10–25 al mes. El volumen esperado es bajo (tiendas de una ciudad). Mantiene un solo humano con agentes.

## Opciones

| Opción | A favor | En contra |
| --- | --- | --- |
| **VPS único con Docker Compose** | Costo fijo y bajo; el mismo `compose` en desarrollo, CI y producción; sin dependencia de un proveedor | Un solo servidor (sin alta disponibilidad); hay que operar respaldos y actualizaciones |
| Plataformas administradas (Vercel + base de datos administrada + colas) | Menos operación | Varias facturas que superan el presupuesto al crecer; el worker y la cola quedan en otro servicio |
| Kubernetes | Escala y alta disponibilidad | Costo y complejidad muy por encima de lo que el MVP necesita |

## Decisión

**Docker Compose** en desarrollo y contenedores en producción sobre **un VPS** de 2 vCPU y 4 GB de RAM como mínimo. Los detalles (proxy, respaldos, cómo se despliega) están en el ADR 0015.

## Consecuencias

- Una caída del VPS detiene todo: se mitiga con respaldos diarios fuera del VPS y un procedimiento de restauración probado (RNF-07).
- Las imágenes se construyen en el CI, no en el VPS (compilar Next.js en 4 GB compite con la aplicación en marcha).
- Presupuesto de memoria en `03-arquitectura.md`, «Despliegue y costos».
- Si el negocio crece, el primer paso es subir de plan el VPS; el segundo, sacar Postgres a un servidor propio. Nada del diseño lo impide.
