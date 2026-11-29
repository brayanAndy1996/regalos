# 02 · Requerimientos

Estado: **aprobado** (puerta humana 1, 2026-11-29) · Términos según `01-definiciones-base.md`.

## Requerimientos funcionales

### Tiendas, usuarios y acceso

- **RF-001** El administrador de plataforma da de alta, suspende y reactiva tiendas.
- **RF-002** Cada tienda tiene como máximo 1 dueño y 1 vendedor en el plan gratis.
- **RF-003** Un usuario solo ve y modifica datos de su propia tienda. Un recurso de otra tienda responde «no encontrado».
- **RF-004** Un usuario suspendido o eliminado pierde el acceso de inmediato, aunque tenga una sesión abierta.
- **RF-005** Al activarse, la tienda acepta términos que autorizan compartir su catálogo, precios y stock con el marketplace. Se guardan la versión de los términos y la fecha de aceptación.
- **RF-006** Roles de plataforma: administrador, operador de delivery y repartidor, cada uno con sus permisos.

### Catálogo

- **RF-010** La tienda crea, edita y desactiva productos con nombre, descripción, categoría, fotos, precio y stock.
- **RF-011** Un producto puede tener variantes; cada variante tiene su propio precio y stock.
- **RF-012** La tienda decide qué productos publica en el marketplace.
- **RF-013** Todo cambio de precio queda en un historial (quién, cuándo, antes y después).

### Combos

- **RF-020** La tienda arma combos con productos o variantes propios, en cantidades, con un precio propio.
- **RF-021** La disponibilidad de un combo se calcula con el stock de sus componentes: si falta uno, el combo está agotado.
- **RF-022** Vender un combo reserva y descuenta el stock de cada componente.
- **RF-023** El sistema muestra cuánto ahorra el cliente frente a comprar los componentes por separado.

### Promociones

- **RF-030** Tipos de promoción: porcentaje, monto fijo, 2x1 (o «lleva N, paga M») y cupón con código.
- **RF-031** Cada promoción tiene inicio y fin en hora de Lima, y opcionalmente un límite de usos.
- **RF-032** Las promociones no se acumulan: por línea se aplica la mejor para el cliente, salvo que la tienda marque una como acumulable.
- **RF-033** La promoción se evalúa al confirmar el pedido; si venció entre el carrito y la confirmación, no se aplica y el cliente ve el precio actualizado antes de confirmar.
- **RF-034** Ninguna combinación de promociones deja una línea en cero o en negativo.

### Inventario y reservas

- **RF-040** Stock disponible = stock físico − reservas activas. Nunca es negativo.
- **RF-041** Crear un pedido reserva el stock. La reserva vence a los 30 minutos si el pago por Yape o Plin no se confirma; con pago contra entrega dura hasta que la tienda confirma o rechaza.
- **RF-042** Si dos ventas compiten por la última unidad (local y marketplace), solo una se concreta; la otra recibe «sin stock».
- **RF-043** Cada movimiento de stock (venta, reserva, liberación, ajuste manual, devolución) queda registrado con su motivo y usuario.

### Ventas en local

- **RF-050** La tienda registra ventas presenciales desde el celular; el stock se descuenta al instante.
- **RF-051** Las ventas en local aplican las mismas promociones que el marketplace, si la tienda lo permite.

### Marketplace

- **RF-060** El cliente ve el catálogo publicado de todas las tiendas activas, con búsqueda y filtros por categoría, precio, tienda y ocasión.
- **RF-061** Los productos y combos agotados se muestran como agotados y no se pueden agregar al carrito.
- **RF-062** El cliente compra como invitado con nombre, celular (WhatsApp) y aceptación de la política de datos.
- **RF-063** En el pedido indica destinatario, dirección, zona, fecha y franja de entrega, dedicatoria y si la entrega es anónima.
- **RF-064** Cada producto y cada pedido tiene un botón para compartir por WhatsApp con un enlace `wa.me` (sin la API de Meta).
- **RF-065** El cliente consulta el estado de su pedido con un enlace único, sin cuenta.

### Pedidos

- **RF-070** Un pedido puede incluir productos de varias tiendas; se divide en un subpedido por tienda.
- **RF-071** Cada tienda confirma o rechaza su subpedido. Si rechaza, se libera su reserva y el operador avisa al cliente.
- **RF-072** Estados del pedido: creado → pago pendiente → confirmado → en preparación → en camino → entregado; además cancelado y vencido. Cada cambio guarda fecha y usuario.
- **RF-073** Un pedido solo pasa a «en camino» cuando todos sus subpedidos confirmados están listos para recoger.

### Pagos

- **RF-080** Medios del MVP: Yape o Plin (el cliente sube la captura) y pago contra entrega.
- **RF-081** El operador de delivery confirma o rechaza la captura. Confirmar el pago convierte las reservas en descuento definitivo de stock.
- **RF-082** En pago contra entrega, el repartidor registra el monto cobrado al entregar.

### Delivery

- **RF-090** El administrador configura zonas de envío con su tarifa y el recargo por tienda adicional.
- **RF-091** Envío = tarifa de la zona + recargo × (número de tiendas − 1).
- **RF-092** El operador asigna un repartidor a cada pedido; el repartidor ve sus entregas en una vista web móvil y marca recogido y entregado.
- **RF-093** El administrador configura las franjas de entrega disponibles y cuántos pedidos acepta cada franja.

### Liquidación

- **RF-100** Comisión de la plataforma: 10 % de los productos de cada subpedido después de descuentos, configurable por el administrador. El envío es íntegro para el delivery.
- **RF-101** El sistema muestra por periodo y por tienda: ventas, descuentos, comisión y monto a pagar a la tienda.
- **RF-102** La tienda ve su propia liquidación; no ve la de otras tiendas.

## Historias de usuario

- **HU-01** Como dueño de tienda, quiero cargar mis productos desde el celular para empezar a vender sin una computadora. (RF-010, RF-011)
- **HU-02** Como dueño de tienda, quiero armar un combo San Valentín y ver si alcanza el stock para ofrecerlo sin quedar mal. (RF-020, RF-021)
- **HU-03** Como dueño de tienda, quiero programar una promoción para el Día de la Madre que se active y venza sola. (RF-030, RF-031)
- **HU-04** Como vendedor, quiero registrar una venta en el local en segundos para que el stock del marketplace no quede desactualizado. (RF-050, RF-042)
- **HU-05** Como vendedor, quiero que me avisen cuando entra un pedido del marketplace para confirmarlo rápido. (RF-071)
- **HU-06** Como cliente, quiero ver los regalos de varias tiendas de Huánuco en un solo lugar y pedir sin registrarme. (RF-060, RF-062)
- **HU-07** Como cliente, quiero elegir fecha y hora de entrega, escribir una dedicatoria y enviar el regalo de forma anónima. (RF-063)
- **HU-08** Como cliente, quiero pagar con Yape o al recibir el pedido. (RF-080)
- **HU-09** Como operador de delivery, quiero confirmar las capturas de Yape y asignar repartidores desde un solo panel. (RF-081, RF-092)
- **HU-10** Como repartidor, quiero ver en el celular qué recoger, en qué tiendas y a dónde llevarlo. (RF-092)
- **HU-11** Como administrador de plataforma, quiero saber cuánto le debo a cada tienda y cuánto gané en comisiones. (RF-100, RF-101)
- **HU-12** Como administrador de plataforma, quiero dar de alta una tienda nueva y que acepte los términos antes de publicar su catálogo. (RF-001, RF-005)

## Requerimientos no funcionales

- **RNF-01 Aislamiento**: ninguna consulta de datos de tienda corre fuera del envoltorio de tienda; hay pruebas automáticas de aislamiento entre tiendas.
- **RNF-02 Dinero**: montos en céntimos enteros; prohibido usar números flotantes para dinero (regla automática).
- **RNF-03 Concurrencia**: el stock nunca queda negativo con ventas simultáneas por distintos canales.
- **RNF-04 Tiempo**: toda fecha se guarda en UTC y se evalúa en America/Lima.
- **RNF-05 Celular primero**: todas las pantallas funcionan en un celular de gama media; el catálogo carga en menos de 3 segundos con 4G.
- **RNF-06 Costo**: la infraestructura del MVP cuesta como máximo US$ 25 al mes en un VPS con Docker Compose.
- **RNF-07 Respaldo**: copia diaria de la base de datos fuera del VPS, con prueba de restauración documentada.
- **RNF-08 Datos personales**: cumplimiento de la Ley 29733: consentimiento, finalidad, acceso restringido y borrado a pedido. Los datos de clientes no salen en logs.
- **RNF-09 Auditoría**: cambios de precio, de stock y de estado de pedidos quedan registrados.
- **RNF-10 Integraciones**: todas detrás de puertos con simulador; la app arranca sin credenciales externas.
- **RNF-11 Idioma**: interfaz en español (Perú), formato de moneda `S/ 0.00`.
- **RNF-12 Seguridad**: secretos fuera del código, contraseñas con hash robusto, sesiones que se pueden revocar.
- **RNF-13 Desarrollo local** (2026-11-29): todo el sistema se levanta en la PC del usuario (Windows con WSL2, macOS o Linux) con Docker Desktop y un solo comando, con datos de prueba (los de los casos de oro) y sin credenciales externas.

## Casos de oro

Datos de prueba. Tiendas: **T1 Florería Rosa** y **T2 Peluches Amor**.

| Tienda | Producto | Precio |
| --- | --- | --- |
| T1 | Ramo de 12 rosas | S/ 60.00 |
| T1 | Rosa individual | S/ 4.50 |
| T1 | Peluche oso de 30 cm | S/ 35.00 |
| T1 | Caja de chocolates | S/ 28.00 |
| T1 | Globo de corazón | S/ 8.00 |
| T2 | Peluche oso de 1 m | S/ 120.00 |

Zonas: Huánuco centro S/ 5.00 · Amarilis S/ 7.00 · Pillco Marca S/ 8.00 · Recargo por tienda adicional S/ 3.00 · Comisión 10 %.

| ID | Caso | Entrada | Resultado esperado exacto |
| --- | --- | --- | --- |
| CO-01 | Venta simple | 1 ramo de 12 rosas, zona centro | Productos S/ 60.00 · envío S/ 5.00 · total S/ 65.00 · comisión S/ 6.00 · tienda S/ 54.00 · delivery S/ 11.00 |
| CO-02 | Combo | Combo San Valentín (ramo + oso 30 cm + chocolates; por separado S/ 123.00) a S/ 105.00, zona Amarilis | Ahorro mostrado S/ 18.00 · total S/ 112.00 · comisión S/ 10.50 · tienda S/ 94.50 · stock: −1 ramo, −1 oso 30 cm, −1 chocolates |
| CO-03 | Descuento con redondeo | 3 rosas (S/ 13.50) con 15 % | Descuento 2.025 → S/ 2.03 · productos S/ 11.47 · comisión S/ 1.15 · tienda S/ 10.32 |
| CO-04 | Promoción en el límite | Promo 20 % vigente hasta 2027-05-10 23:59:59 (Lima) | Pedido confirmado a las 23:59:30 → aplica · confirmado 2027-05-11 00:00:05 → no aplica, aunque el carrito sea anterior |
| CO-05 | Promociones no acumulables | 2 globos (S/ 16.00) con 2x1 y cupón 10 % no acumulable | Se aplica el 2x1 (−S/ 8.00), no el cupón (−S/ 1.60) · productos S/ 8.00 |
| CO-06 | Última unidad por dos canales | Oso 1 m con stock 1; venta en local y pedido en marketplace simultáneos | Exactamente una venta se concreta; la otra recibe «sin stock» · stock final 0 |
| CO-07 | Combo con componente agotado | Chocolates con stock 0 | Combo San Valentín agotado y no se puede agregar · ramo y oso 30 cm siguen disponibles |
| CO-08 | Reserva que vence | Pedido con oso 30 cm (stock 1), pago Yape sin confirmar | A los 30 min el pedido pasa a «vencido», la reserva se libera y el stock disponible vuelve a 1 |
| CO-09 | Aislamiento | Usuario de T2 consulta un producto de T1 por su identificador | Respuesta «no encontrado»; no revela que existe |
| CO-10 | Pedido de dos tiendas | Ramo (T1) + oso 1 m (T2), zona centro | 2 subpedidos · envío S/ 5.00 + S/ 3.00 = S/ 8.00 · total S/ 188.00 · comisión T1 S/ 6.00 · comisión T2 S/ 12.00 · T1 recibe S/ 54.00 · T2 recibe S/ 108.00 |

## Decisiones del usuario

- 2026-11-29: MVP = panel de tienda + marketplace con pedidos + panel de delivery; bot, Meta, app nativa, plan pago y pasarela quedan fuera.
- 2026-11-29: el cliente compra como invitado.
- 2026-11-29: VPS con Docker Compose, US$ 10–25 al mes.
- 2026-11-29: pagos con Yape o Plin (captura confirmada a mano) y contra entrega.
- 2026-11-29: comisión del 10 % sobre productos después de descuentos; el envío es íntegro para el delivery.
- 2026-11-29: pedidos multitienda permitidos, con recargo por tienda adicional.
- 2026-11-29: reserva de 30 minutos para Yape o Plin; con contra entrega dura hasta que la tienda confirma.
- 2026-11-29: promociones no acumulables salvo marca explícita; se aplica la mejor para el cliente.
- 2026-11-29: plan gratis con 1 dueño + 1 vendedor por tienda; roles de plataforma: administrador, operador de delivery y repartidor.
- 2026-11-29: **RF-083** el cliente siempre paga al delivery (Yape o Plin del delivery, o al repartidor); el delivery liquida a cada tienda.
- 2026-11-29: **RF-103** la liquidación a las tiendas es semanal.
- 2026-11-29: **RF-074** si una tienda rechaza su subpedido, el resto del pedido sigue, el envío se recalcula y se devuelve la diferencia al cliente.
- 2026-11-29: **RF-094** foto de entrega opcional en el MVP; obligatoria en la app nativa.
