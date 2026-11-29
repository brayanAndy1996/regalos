# 01 · Definiciones base

Estado: borrador para la puerta humana 1 · Fecha: 2026-11-29

## Problema

En Huánuco hay tiendas de regalos para parejas (flores, peluches, pulseras, chocolates, combos) que no usan ningún software: llevan el stock y los precios a mano y venden por WhatsApp y redes. El dueño del proyecto tiene un negocio de **delivery** y quiere vender los productos de esas tiendas por sus propios canales.

## Propuesta

1. Un sistema **gratis** para que cada tienda gestione catálogo, combos, promociones, inventario y ventas.
2. A cambio, la tienda **comparte su catálogo, precios y stock** con un **marketplace** del delivery.
3. El delivery vende esos productos al **mismo precio de la tienda** y gana una **comisión** más el **envío**.
4. Más adelante, un **plan pago** con funciones adicionales para las tiendas.

## Actores

| Actor | Quién es | Dónde trabaja |
| --- | --- | --- |
| Dueño de tienda | Administra su tienda: catálogo, precios, promociones, usuarios | Panel de tienda |
| Vendedor de tienda | Registra ventas en el local y confirma pedidos | Panel de tienda |
| Administrador de plataforma | El dueño del proyecto: da de alta tiendas, configura zonas, tarifas y comisión, ve liquidaciones | Panel de plataforma |
| Operador de delivery | Confirma pagos, coordina pedidos y asigna repartidores | Panel de delivery |
| Repartidor | Recoge en las tiendas, entrega y cobra contra entrega | Vista web móvil del panel de delivery (la app nativa es posterior al MVP) |
| Cliente | Compra un regalo como invitado; no crea cuenta | Marketplace |
| Destinatario | Recibe el regalo; puede ser distinto del cliente | — |

## Glosario

| Término | Definición |
| --- | --- |
| Tienda | Negocio que usa el sistema. Sus datos están aislados de las demás tiendas. |
| Producto | Artículo que vende una tienda, con precio y stock. |
| Variante | Versión de un producto que cambia precio o stock: tamaño, color, cantidad. Ejemplo: oso de 30 cm y de 1 m. |
| Combo | Paquete de varios productos de **una misma tienda** con un precio propio. No tiene stock propio: su disponibilidad depende del stock de sus componentes. |
| Promoción | Regla de descuento con vigencia (porcentaje, monto fijo, 2x1, cupón). No se acumula, salvo que la tienda la marque como acumulable. |
| Stock disponible | Stock físico menos las reservas activas. |
| Reserva | Bloqueo temporal de stock por un pedido. Se confirma o se libera; nunca deja el stock en negativo. |
| Venta en local | Venta presencial que la tienda registra en su panel. Descuenta stock al instante. |
| Pedido | Compra del cliente en el marketplace. Puede incluir productos de varias tiendas. |
| Subpedido | Parte de un pedido que corresponde a una sola tienda. Cada tienda confirma solo su subpedido. |
| Zona de envío | Área de entrega con tarifa fija (por ejemplo, Huánuco centro, Amarilis, Pillco Marca). |
| Recargo por tienda adicional | Monto extra de envío por cada tienda más en un mismo pedido. |
| Comisión | Porcentaje que gana el delivery sobre los productos de cada subpedido, después de descuentos. No se aplica al envío. |
| Liquidación | Resumen de cuánto le corresponde a cada tienda y a la plataforma en un periodo. |
| Franja de entrega | Fecha y rango horario en que se entrega el pedido. |
| Dedicatoria | Mensaje para la tarjeta del regalo. |
| Entrega anónima | El destinatario no sabe quién envía el regalo. |

## Reglas de dinero y tiempo

- Moneda: soles (PEN). Se guarda como **entero en céntimos**; nunca como número flotante.
- Los precios publicados **incluyen IGV**.
- Un descuento porcentual se redondea al céntimo **a favor del cliente**: el monto del descuento se redondea hacia arriba.
- La comisión se calcula por subpedido y se redondea al céntimo (mitad hacia arriba).
- El precio en el marketplace es **el mismo** que el de la tienda.
- Zona horaria única: **America/Lima**. Las promociones se evalúan en el momento en que se **confirma** el pedido, no cuando se arma el carrito.

## Alcance del MVP

**Entra:**

- Multitienda con aislamiento de datos; alta de tiendas por el administrador; aceptación de términos para compartir catálogo.
- Catálogo: productos, variantes, categorías y fotos; la tienda elige qué publica en el marketplace.
- Combos y promociones.
- Inventario con reservas, ventas en local e historial de movimientos.
- Marketplace: catálogo de todas las tiendas, carrito, compra como invitado, franja de entrega, dedicatoria y entrega anónima.
- Pedidos multitienda divididos en subpedidos; confirmación de cada tienda.
- Pagos: Yape o Plin con captura que se confirma a mano, y pago contra entrega.
- Delivery: zonas y tarifas, asignación de repartidor y estados de entrega.
- Liquidación: comisión y monto por tienda.
- Enlaces de WhatsApp sin costo (`wa.me`) para compartir productos y el resumen del pedido.

**Queda fuera del MVP** (va al backlog posterior):

- Bot de WhatsApp con la API de Meta.
- Sincronización del catálogo con WhatsApp, Facebook e Instagram.
- App nativa del repartidor (React Native).
- Plan pago: facturación electrónica SUNAT, tienda web propia, más usuarios, reportes avanzados.
- Pasarela de pago con tarjeta.
- Cuentas de cliente.

## Restricciones

| Tema | Restricción |
| --- | --- |
| Infraestructura | VPS con Docker Compose, US$ 10–25 al mes |
| Usuarios por tienda (plan gratis) | 1 dueño + 1 vendedor |
| Dispositivos | Pensado primero para el celular; el panel de tienda se instala como PWA |
| Idioma | Español (Perú) |
| Datos personales | Ley 29733 de Protección de Datos Personales: consentimiento, finalidad y seguridad de los datos de clientes y destinatarios |
| Integraciones | Todas detrás de puertos con simulador; el MVP no necesita credenciales externas |
| Mantenimiento | Lo construye una fábrica de agentes con un solo humano que aprueba |
