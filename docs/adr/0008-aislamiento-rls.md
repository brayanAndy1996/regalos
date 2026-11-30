# ADR 0008 · Aislamiento entre tiendas: base compartida con `tienda_id` y seguridad por filas (RLS)

- Estado: **aceptado** (puerta humana 2, 2026-11-29) · Complementado por el ADR 0019 (roles, envoltorios y pruebas, 2026-11-30)
- Fecha: 2026-11-29 · Paso: 0.3

## Contexto

Los datos de cada tienda deben estar aislados (RF-003, RNF-01, CO-09). El usuario pidió al inicio «cada uno con su propia BD». A la vez, el negocio central es un marketplace que **lee el catálogo de todas las tiendas** y crea **pedidos que reservan stock en varias tiendas a la vez** (CO-10). Todo corre en un VPS pequeño.

## Opciones

| Criterio | A · Una base por tienda | B · Un esquema por tienda | C · Base compartida + `tienda_id` + RLS |
| --- | --- | --- | --- |
| Aislamiento | Máximo (físico) | Alto (permisos por esquema) | Alto: Postgres filtra fila por fila; depende de políticas bien escritas, que se prueban solas |
| Marketplace lee todas las tiendas | Consultar N bases y unir en el programa, o mantener una copia central (copia atrasada = precio o stock viejo) | Unir N esquemas o mantener una copia | Una consulta sobre vistas públicas |
| Pedido de 2 tiendas (CO-10) | **No hay transacción entre bases**: reservar en T1 y T2 no puede ser «todo o nada» | Posible | Una sola transacción |
| Migraciones | N veces; un fallo a medias deja tiendas en versiones distintas | N veces | Una vez |
| Respaldos | N volcados; restaurar una tienda es fácil | Un volcado; restaurar una tienda es fácil | Un volcado; restaurar una sola tienda exige restaurar a una base temporal y copiar sus filas |
| Costo en un VPS pequeño | Alto: un grupo de conexiones por base; 50 tiendas agotan el límite | Medio: miles de tablas | Bajo: un grupo de conexiones, un juego de tablas |
| «Toda consulta dentro del envoltorio» | El envoltorio elige la base | El envoltorio fija el esquema; el ORM tipa mal esquemas dinámicos | El envoltorio abre la transacción y fija rol y tienda; fuera de él la conexión no tiene permisos |
| «Nunca desactivar RLS» | No aplica | No aplica | semgrep en migraciones + prueba que revisa todas las tablas |
| Alta de una tienda | Crear base y migrar | Crear esquema y migrar | Insertar una fila |
| Liquidación y panel de plataforma | N consultas | N consultas | Una consulta |

## Decisión

**Opción C: una base compartida, `tienda_id` en cada tabla de tienda y RLS forzada**, con tres roles de base de datos y tres envoltorios:

| Envoltorio (`packages/db`) | Rol de Postgres | Qué puede ver | Quién lo usa |
| --- | --- | --- | --- |
| `enTienda(ctx, fn)` | `app_tienda` | Solo filas con `tienda_id` = tienda de la sesión | Panel de tienda |
| `enPublico(fn)` | `app_publico` | Solo vistas del esquema `publico`: productos publicados de tiendas activas, sin columnas internas; solo lectura | Marketplace |
| `enPlataforma(ctx, fn)` | `app_plataforma` | Pedidos, pagos, entregas, liquidación y tablas de tienda necesarias | Casos de uso de plataforma (lista cerrada) y worker |

Reglas:

- La aplicación se conecta con un usuario (`regalos_app`) **sin permisos propios**. Cada envoltorio abre una transacción y hace `SET LOCAL ROLE` + `set_config('app.tienda_id', …, true)`. Una consulta fuera de un envoltorio **falla**; no devuelve datos.
- Las políticas usan `current_setting('app.tienda_id')` sin valor por defecto: si falta, error.
- `ctx` es un tipo que solo el guard de sesión puede construir: el identificador de tienda sale de la sesión, nunca de la URL ni del cuerpo.
- Las tablas se declaran con `tablaDeTienda()` (agrega `tienda_id`, índice y políticas) o `tablaGlobal()` (lista explícita). Usar `pgTable` directo está prohibido por lint.
- Las migraciones corren con otro usuario (`regalos_migrador`), que la aplicación nunca usa.
- Un recurso de otra tienda responde 404, igual que uno inexistente.

### Por qué esto cumple lo que pidió el usuario

La intención era que **ninguna tienda pueda ver ni tocar datos de otra**. Eso se cumple: quien separa los datos no es el programa sino la propia base de datos, que revisa cada fila en cada consulta. Es un edificio con un departamento por tienda donde el portero (Postgres) pide la llave siempre; aunque un programador se equivoque, la puerta no abre.

Una base por tienda sería una casa por tienda: suena más seguro, pero el marketplace tendría que ir casa por casa para armar el catálogo, y no se podría reservar el stock de un pedido con productos de dos tiendas en una sola operación. Además costaría más y cada cambio habría que repetirlo en todas.

Queda la puerta abierta: como cada fila lleva su `tienda_id`, si una tienda del plan pago exige base propia, sus datos se pueden extraer.

## Consecuencias

- Mecanismos automáticos (paso 0.4): lint que prohíbe el cliente de base de datos fuera de `packages/db`; lint que limita `enPlataforma` a una lista de carpetas; semgrep sobre migraciones (`DISABLE ROW LEVEL SECURITY`, `NO FORCE`, `BYPASSRLS`, `DROP POLICY`, `SECURITY DEFINER`, `GRANT … TO regalos_app`); prueba que recorre el catálogo de Postgres y exige RLS forzada en toda tabla que no esté en la lista de globales; pruebas de aislamiento generadas desde el contrato (T2 pide recursos de T1 → 404).
- Toda tabla de tienda lleva índice que empieza por `tienda_id`.
- Todas las consultas van en transacción (lo exige `SET LOCAL`). A esta escala no afecta.
- `enPlataforma` ve varias tiendas: es la parte más sensible; solo lo usan módulos de nivel A.
- Restaurar o exportar una sola tienda necesita un script (`exportar-tienda`), que también sirve para el borrado a pedido (RNF-08).
- Defensa en profundidad, no única barrera: si alguien lograra inyectar SQL podría cambiar de rol; por eso se prohíbe SQL armado con texto (lint).
