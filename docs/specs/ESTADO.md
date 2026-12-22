# Estado de las specs

Una línea por spec; el detalle va en su `cierre.md`. Estados: borrador → aprobada → en curso → verificada → hecha (o bloqueada).

| Spec | Nivel | Estado | Tarea actual | Nota (≤ 200 caracteres) |
| --- | --- | --- | --- | --- |
| 001-montaje-fabrica | D | hecha | — | Fusionada a main por el PR #1. CA-9 (prueba del usuario en Windows) confirmado por el usuario el 2026-11-29 |
| 002-bash-por-rol | D | hecha | — | Fusionada a main por el PR #2. Hook sobre Bash y check «Rutas por rol»; todo commit lleva trailer `Rol:`. Sigue 003-config-y-logger (A) |
| 003-config-y-logger | A | hecha | — | Fusionada a main por el PR #3. Config validada y logger con campos permitidos; 40 ocultos, mutantes 97,47 %. Sigue 004-aislamiento-tiendas (A) |
| 004-aislamiento-tiendas | A | hecha | — | Fusionada a main por el PR #4. Envoltorios, RLS y cola por tienda; 75 ocultos, mutantes de db 89,09 %, 2 rondas adversariales. Sigue 005-acceso-y-sesiones (A) |
| 005-acceso-y-sesiones | A | hecha | — | Fusionada a main por el PR #6. Acceso, sesiones y cookie; 65 ocultos, mutantes db 87,49 %, 2 rondas adversariales. Sigue 006-dinero-y-envio (A) |
| 028-tiempos-ci-y-ocultos | D | hecha | — | Fusionada a main por el PR #8. Guardas de tiempos de CI (medidas, 80 %) y de ocultos (revisión escrita); 51 pruebas de hooks. Sigue 006-dinero-y-envio (A) |
| 006-dinero-y-envio | A | en curso | T2 | Aprobada el 2026-12-22 con PA-1 a PA-4 respondidas; plan, tareas y ADR 0024 listos |
| 007-tiendas-y-terminos | C | pendiente | — | Inicia el seed; hito H1 |
| 008-config-plataforma | C | pendiente | — | — |
| 009-catalogo | C | pendiente | — | — |
| 010-inventario-y-reservas | A | pendiente | — | — |
| 011-panel-catalogo | D | pendiente | — | Hito H2 |
| 012-motor-promos-combos | A | pendiente | — | — |
| 013-combos-y-promos-tienda | C | pendiente | — | — |
| 014-ventas-en-local | B | pendiente | — | Hito H3 |
| 015-catalogo-publico | A | pendiente | — | — |
| 016-marketplace-catalogo | D | pendiente | — | Hito H4 |
| 017-pedido-multitienda | A | pendiente | — | — |
| 018-pagos | A | pendiente | — | — |
| 019-seguimiento-publico | A | pendiente | — | — |
| 020-marketplace-checkout | D | pendiente | — | Hito H5 |
| 021-subpedidos-tienda | A | pendiente | — | — |
| 022-panel-pedidos-tienda | D | pendiente | — | — |
| 023-entregas | A | pendiente | — | — |
| 024-panel-delivery | D | pendiente | — | Hito H6 |
| 025-liquidacion | A | pendiente | — | Hito H7 |
| 026-datos-personales | A | pendiente | — | Condición para abrir la compra al público |
| 027-despliegue-vps | A | pendiente | — | Requiere acción del usuario: VPS, dominio .pe y Cloudflare; piloto |
