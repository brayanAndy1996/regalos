# 006 · Dinero y envío
Nivel: A · Estado: aprobada (2026-12-22) · Requerimientos: RNF-02, RNF-04, RNF-11, RF-091, RF-100 (cálculo) · ADR: 0016 (dinero y tiempo), 0010 (contratos), 0024 (conversión a Lima)

## Objetivo

Tener un solo lugar, sin base de datos ni red, que calcule dinero en céntimos (envío, comisión y reparto), convierta entre UTC y hora de Lima y escriba montos y fechas para personas. Todo lo que venga después (catálogo, promociones, pedidos, pagos, liquidación) lo usa en vez de calcular por su cuenta.

## Alcance

1. **Dinero**: tipos `Centimos` y `PuntosBasicos`; sumar, restar, multiplicar por cantidad y descuento porcentual (hacia arriba, a favor del cliente).
2. **Envío**: tarifa de la zona + recargo × (tiendas − 1).
3. **Comisión y reparto**: comisión por subpedido (mitad hacia arriba) y reparto del pedido: cuánto recibe cada tienda, cuánto el delivery y el total.
4. **Texto de montos**: `formatearSoles` y `parsearSoles`.
5. **Tiempo**: tipo `FechaLima` (día de calendario), conversión UTC ↔ Lima, inicio y fin de un día de Lima, vigencia `[inicio, fin)` y texto de fecha y hora para personas.
6. **Fábrica**: `dominio` (y `contracts`, si recibe lógica) entra en cobertura y mutantes de CI 2; sus pruebas corren en dos zonas horarias.

Tarifas, recargo y porcentaje llegan siempre como parámetro: ningún valor de negocio queda fijo en el código.

## Fuera de alcance

- Promociones, combos, mejor descuento y «nunca en cero» (RF-032, RF-034, CO-02, CO-04 completo, CO-05): 012.
- Guardar y validar la configuración de tarifas, recargo y comisión, y sus topes: 008. Topes de precio: 009.
- Endpoints, tablas y pantallas. Pedido, foto por línea y recálculo por rechazo (RF-074): 017 y 021. Semana de liquidación: 025.

## Nivel de riesgo

1. Dinero o stock: sí · envío, comisión y reparto salen de aquí.
2. Datos ajenos: no · funciones puras, sin datos de tiendas ni de personas.
3. Invisible: sí · un céntimo de redondeo o un día corrido por la zona horaria no se ven.
4. Combinaciones o concurrencia: sí · montos × porcentajes × tiendas; sin concurrencia (no hay estado ni candados).
5. Costo externo o cliente real: no · no envía nada.

Resultado → **A**: TDD, ocultos, adversarial, cobertura ≥ 90 % por archivo y mutantes muertos ≥ 80 %.

## Criterios de aceptación

Datos inventados. Montos en céntimos salvo que lleven «S/». «Error» = la operación falla sin devolver un monto o fecha, con un mensaje fijo que no repite la entrada. Los CA marcados (PA-n) salen de la respuesta del usuario a esa pregunta (Decisiones del usuario).

**Dinero**

- **CA-1**: `Centimos` acepta 0, 1 y 2147483647 (tope de la columna `integer`: S/ 21,474,836.47). Error con −1, 12.5, 2147483648, `NaN`, `Infinity` y el texto `"1250"`.
- **CA-2**: `PuntosBasicos` acepta enteros de 0 a 10000 (10 % = 1000; 8.5 % = 850). Error con −1, 10001 y 0.1.
- **CA-3**: No compila: usar un `number` o el resultado de `a + b` donde se pide `Centimos`, ni pasar `PuntosBasicos` donde se pide `Centimos` o al revés. Lo comprueba una prueba de tipos que falla si alguno compila.
- **CA-4**: 450 × 3 = 1350; 450 × 0 = 0; sumar una lista vacía = 0; 500 − 500 = 0. Error: 500 − 501 (nunca se recorta a 0), cantidad −1 o 1.5, y toda suma o producto que pase de 2147483647.
- **CA-5**: Descuento porcentual: 1350 al 15 % → 203; 1000 al 15 % → 150; 1 al 1 % → 1; 100 al 33.33 % → 34; 2147483647 al 100 % → 2147483647; cualquier monto al 0 % → 0. Nunca es mayor que el monto.
- **CA-6**: Comisión al 10 %: 6000 → 600; 1147 → 115; 4 → 0; 5 → 1; 25 → 3 (no redondeo bancario); 0 → 0. Al 8.5 %: 1147 → 97.
- **CA-7**: La comisión sale del total del subpedido, no de la suma por línea: tres líneas de 5 céntimos al 10 % → comisión 2 (no 3).

**Envío y reparto**

- **CA-8**: Con recargo 300: zona centro (500) y 1 tienda → 500; 2 tiendas → 800; Amarilis (700) y 3 tiendas → 1300. Con tarifa 0 y 1 tienda → 0. Error con 0, −1 o 1.5 tiendas.
- **CA-9** (CO-01): productos 6000, envío 500, comisión 10 % → total 6500, comisión 600, tienda 5400, delivery 1100.
- **CA-10** (CO-10): subpedidos T1 6000 y T2 12000, centro, 2 tiendas → envío 800, total 18800, comisiones 600 y 1200, T1 recibe 5400, T2 recibe 10800, delivery 2600.
- **CA-11** (CO-03): 3 rosas de 450 con 15 % → descuento 203, productos 1147, comisión 115, tienda 1032.
- **CA-12**: Para cualquier pedido válido (pruebas por propiedades, semilla fija e impresa): lo que reciben las tiendas + lo del delivery = total, y comisión + tienda = productos en cada subpedido. El reparto conserva el orden de los subpedidos y no modifica su entrada. Error si no hay subpedidos.

**Texto de montos**

- **CA-13** (PA-1): `formatearSoles`: 0 → `S/ 0.00`; 5 → `S/ 0.05`; 1250 → `S/ 12.50`; 125000 → `S/ 1,250.00`; 2147483647 → `S/ 21,474,836.47`. Espacio común (U+0020) y el mismo texto en Node y en navegadores.
- **CA-14** (PA-2): `parsearSoles` lee `12`, `12.5`, `12.50`, `S/ 12.50`, `s/12.50`, `S/. 12.50` y con espacios alrededor (también U+00A0). `1,250.00` y `1,250` → 125000. `4.35` → 435 y `19.99` → 1999 (con flotantes darían 434 y 1998).
- **CA-15** (PA-2): Error con: vacío, `S/`, `-5`, `+5`, `12.505`, `12.`, `.50`, `12,50`, `1,25.00`, `1250,000`, `1e3`, `0x10`, `1 250`, `１２` (dígitos no ASCII), `21474836.48`, un texto de 10 000 dígitos y uno con un sustituto UTF-16 suelto.
- **CA-16**: Para todo monto válido, `parsearSoles(formatearSoles(m)) = m` (propiedad, semilla fija).

**Tiempo**

- **CA-17**: Día de Lima: `2027-05-11T04:59:59.999Z` → `2027-05-10`; `2027-05-11T05:00:00.000Z` → `2027-05-11`; `2027-01-01T03:00:00Z` → `2026-12-31`. Día y hora de Lima a UTC: `2027-02-14` `15:30` → `2027-02-14T20:30:00.000Z`. La diferencia sale de la base de zonas horarias, no de un «−5» fijo: `1994-01-15T04:30:00Z` → `1994-01-15` (ese verano Lima estuvo en UTC−4).
- **CA-18**: `FechaLima` acepta `2028-02-29`; error con `2027-02-29`, `2027-13-01`, `14/02/2027`, `2027-2-4` y un texto con hora. Hora: error con `24:00`, `9:5` y `15:60`. Error con un `Date` inválido en toda función de tiempo.
- **CA-19**: «Hasta el 2027-05-10» termina en `2027-05-11T05:00:00.000Z`, sin incluirlo. Con los instantes de CO-04: 23:59:30 del 10 → vigente; 00:00:05 del 11 → no vigente. En el inicio exacto → vigente; en el fin exacto → no. Error si el fin no es posterior al inicio.
- **CA-20** (PA-3): Para personas: `2027-02-14T20:30:00Z` → `14/02/2027, 3:30 p. m.`; 05:00Z del 11/05/2027 → `11/05/2027, 12:00 a. m.`; 17:00Z → `12:00 p. m.`. `FechaLima` `2027-02-14` → `14/02/2027`, sin pasar por UTC. Espacios comunes y el mismo texto en Node y en navegadores.
- **CA-21**: Las pruebas de `dominio` y `contracts` pasan con `TZ=UTC` y `TZ=Asia/Tokyo` en CI 1, y una prueba comprueba que la zona del proceso es la pedida.

**Uso y fábrica**

- **CA-22**: `apps/panel` y `apps/marketplace` pueden usar los textos de montos y fechas sin importar `dominio` y sin traer librerías de servidor; una prueba lo importa como lo haría una app. `pnpm lint` y `pnpm typecheck` en verde sin tocar reglas ni ampliar exenciones.
- **CA-23**: Todo archivo con lógica de esta spec entra en «Mutantes · …» de CI 2, con `timeout` respaldado por una medida con `--force` (ADR 0023). El job corre de verdad en el PR (enlace en `resultados.md`), y el mismo script, en local con las pruebas de comisión quitadas en una copia, sale en rojo.

## Casos de oro que aplican

CO-01 (CA-9), CO-03 (CA-11) y CO-10, solo montos (CA-10). CO-04 completo es de 012; aquí solo su límite de tiempo (CA-19).

## Escenarios ocultos y mutantes previstos

Ocultos (tester, de 3 a 6; antes de congelarlos, cada uno revisado contra **todos** los CA y con su línea `EO-<n> ↔ CA-<m>: sin contradicción`): (1) CO-01, CO-03 y CO-10 encadenados desde el texto del precio hasta el texto del reparto; (2) redondeo en el límite y muchos subpedidos pequeños, sin céntimos perdidos ni creados; (3) montos en los extremos y desbordes; (4) textos de monto ambiguos o maliciosos; (5) fin de mes, fin de año y 29 de febrero en el cruce de día Lima/UTC.

Mutantes que deben morir: quitar o cambiar el `+ 9999` y el `+ 5000`; `tiendas − 1` por `tiendas`; `<` por `<=` en la vigencia; comisión sobre productos más envío; comisión por línea; «−5» fijo; `12:00 a. m.` por `0:00`; tope de 2147483647.

Las propiedades fijan la semilla y afirman que el caso buscado ocurre (H-41); si una pasa de 1 s con cobertura, lleva tiempo propio ≥ 6 × lo medido (H-64).

## Riesgos conocidos

- La regla de lint reconoce el dinero por el nombre (`…Centimos`): una multiplicación sobre una variable llamada `precio` no la ve. La barrera real es el tipo (CA-3): ese resultado no entra donde se pide `Centimos`.
- ADR 0016 dice que `dominio` es el único que convierte a Lima, pero las apps web no pueden importarlo y necesitan mostrar fechas. Lo resuelve el ADR 0024; CA-22 fija el resultado.
- El tope de S/ 21,474,836.47 es técnico y vale también para una suma: un reporte que lo pase falla con error, no con un monto falso. Se revisa en 025.

## Preguntas abiertas

Ninguna. PA-1 a PA-4 quedaron respondidas el 2026-12-22.

## Decisiones del usuario

- 2026-11-29 (`02-requerimientos.md`): comisión del 10 % sobre productos después de descuentos; el envío es íntegro para el delivery; recargo por tienda adicional.
- 2026-12-22: «Empieza con la 006». Spec aprobada, con `dominio` en los mutantes del CI completo.
- 2026-12-22, **PA-1 · Miles al mostrar**: `S/ 1,250.00`. Descartado: `S/ 1250.00`.
- 2026-12-22, **PA-2 · Coma al escribir un precio**: el punto separa los céntimos y la coma solo miles bien puestos; `12,50` se rechaza con un mensaje que sugiere `12.50`. Descartado: leer `12,50` como S/ 12.50.
- 2026-12-22, **PA-3 · Hora para personas**: 12 horas, `14/02/2027, 3:30 p. m.`, siempre en hora de Lima. Descartado: 24 horas.
- 2026-12-22, **PA-4 · Cobro en efectivo**: 006 calcula siempre el monto exacto (CO-03 da S/ 11.47); el redondeo del efectivo se decide en la spec 018. Descartado: redondear aquí a S/ 0.10.
