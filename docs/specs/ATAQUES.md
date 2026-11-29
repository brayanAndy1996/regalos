# Catálogo de ataques

Catálogo vivo: el paso 11 de cada spec agrega aquí cada ataque que funcionó y no estaba. El adversario parte de esta lista en su ronda de caja negra.

| Módulo | Ataques | Origen (spec del hallazgo) |
| --- | --- | --- |
| Tiendas, usuarios y acceso | Cambiar el identificador de tienda o de recurso en la URL, el cuerpo o los parámetros de búsqueda · usuario suspendido con sesión viva · vendedor que intenta acciones de dueño · tercer usuario en plan gratis · reutilizar un token de otra tienda · respuestas que distinguen «prohibido» de «no existe» · enumeración de identificadores secuenciales | Inicial (0.2) |
| Inventario y reservas | Dos canales compran la última unidad al mismo tiempo · reserva que vence mientras se confirma el pago · confirmar dos veces el mismo pago · ajuste manual negativo mayor al stock · liberar una reserva ya liberada · el proceso muere entre reservar y descontar · variante con stock pero producto desactivado | Inicial (0.2) |
| Motor de precios | Montos en cero, negativos y enormes · redondeo en el límite (x.xx5) y redondeos acumulados en muchas líneas · promociones que se acumulan sin marca · 2x1 con cantidad impar · combo cuyo precio supera la suma de sus partes · combo con un componente agotado · promoción que vence justo a medianoche (America/Lima) y cambio de día en UTC · cupón usado más veces que su límite · cupón de otra tienda | Inicial (0.2) |
| Pedidos y subpedidos | Pedido con una tienda suspendida · rechazo de un subpedido y recálculo del envío · cliente que manipula el precio o el envío en la petición · cantidades negativas o con decimales · pedido a una zona inexistente · franja llena · saltar estados (de creado a entregado) · dedicatoria con HTML, emojis y saltos de línea | Inicial (0.2) |
| Pagos | Captura reutilizada para dos pedidos · archivo que no es imagen o es enorme · confirmar el pago de un pedido vencido · monto cobrado contra entrega distinto del total | Inicial (0.2) |
| Liquidación | Una tienda ve la liquidación de otra · pedido devuelto o rechazado contado dos veces · semana que cruza fin de mes y cambio de hora UTC · cambio de porcentaje de comisión en medio de la semana | Inicial (0.2) |
| Seguimiento público | Adivinar o enumerar el enlace de seguimiento · enlace que muestra la dirección o el celular completos · enlace de un pedido anónimo que revela al remitente | Inicial (0.2) |
| Marketplace | Ver productos no publicados o de tiendas suspendidas · datos internos (costo, stock exacto si se decide ocultarlo) en la respuesta · inyección en la búsqueda | Inicial (0.2) |
| Delivery | Repartidor que ve entregas no asignadas · repartidor que marca entregado un pedido de otro · cambio de tarifa de zona con pedidos en curso | Inicial (0.2) |
| Integraciones (posterior al MVP) | Webhook de Meta repetido, desordenado o con firma falsa · cliente que fuerza al bot a responder en bucle · salir de la ventana de 24 horas · contador de mensajes gratis que no se reinicia o se reinicia dos veces al cambiar de mes · envío real sin la variable explícita | Inicial (0.2) |
| General | Secretos o datos personales en logs y mensajes de error · exportaciones CSV con fórmulas (inyección CSV) · archivos subidos maliciosos | Inicial (0.2) |
