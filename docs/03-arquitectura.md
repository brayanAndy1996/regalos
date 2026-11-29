# 03 · Arquitectura

Estado: en elaboración (paso 0.2 listo; paso 0.3 pendiente) · Requerimientos: `02-requerimientos.md`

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
