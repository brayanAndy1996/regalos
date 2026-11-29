# Notas de planificación

Decisiones y ideas tomadas antes del paso 0.1. Son la entrada del descubrimiento: en 0.1 se convierten en `01-definiciones-base.md` y `02-requerimientos.md`, y en 0.3 las técnicas se formalizan con ADR.

## Modelo de negocio (2026-11-29)

- Software para tiendas de regalos para parejas en Huánuco: flores, peluches, pulseras, combos y promociones.
- Multitienda: los datos de cada tienda están aislados. La forma de aislar (BD por tienda, esquema por tienda o RLS) se decide en 0.3.
- **Plan gratis**: la tienda usa el sistema y, a cambio, comparte su stock y precios con el marketplace del delivery.
- **Plan pago (alquiler)**: suma funciones (por ejemplo facturación SUNAT, tienda propia, varios usuarios). También comparte stock.
- El negocio principal del dueño del proyecto es el **delivery**: vende los productos de las tiendas por su web, WhatsApp, Facebook e Instagram, con stock y precios actualizados.

## Bot de WhatsApp (2026-11-29)

- Solo responde; nunca escribe primero. Así se mantiene dentro de los 1,000 mensajes de servicio gratis al mes por número, y dentro de la ventana de 24 horas.
- Contador mensual en vivo: aviso cerca del límite (por ejemplo, 900) y apagado automático al llegar a 1,000, pasando la conversación a un humano.
- Interruptor en tres niveles: general, por horario y por conversación (cuando un humano responde, el bot se calla en ese chat).
- Bot de reglas primero (catálogo, precios, stock, estado del pedido, «hablar con una persona»), no de IA. Revisar la política de Meta sobre bots de IA en 0.3.
- Pendiente para 0.1: ¿el bot usa el número del delivery, el de cada tienda, o ambos según el plan?

## Plan de esta conversación (2026-11-29)

Aquí se completa la **Fase 0** (pasos 0.1 a 0.5, con sus 3 puertas humanas). Desde la spec 002, cada spec se desarrolla en una conversación nueva con el prompt del Anexo C de la metodología.

## Stack tentativo (se formaliza en 0.3)

- Next.js (panel de tienda como PWA y marketplace), API en NestJS, PostgreSQL con Prisma, cola de trabajos con BullMQ y Redis.
- App del repartidor en React Native con Expo, primero solo Android. Sin app para clientes ni para tiendas.
- **Docker** (2026-11-29): desarrollo con docker compose (Postgres, Redis, api, worker, panel, marketplace) y despliegue en contenedores.
- **Estructura de carpetas** (2026-11-29, aprobada como propuesta): monorepo pnpm + Turborepo con `apps/{api,worker,panel,marketplace,repartidor}`, `packages/{contracts,dominio,db,integraciones,ui,config}`, `tests/{e2e,e2e-movil,aislamiento}`, `infra/`, `docs/`, `.claude/`. Se formaliza en 0.3.

## Flujo de ramas (2026-11-29)

- `main` es la rama de producción. Nadie hace push directo a `main`.
- Cada conversación trabaja en su propia rama y entra a `main` solo por pull request con el CI en verde.
- Para las specs, la rama es `spec/NNN-nombre`, como indica la metodología.

## Precios de referencia de Meta (noviembre 2026, Perú, fuentes de terceros)

- WhatsApp marketing ~US$ 0.070 por mensaje; utilidad y autenticación ~US$ 0.030.
- Respuestas a mensajes del cliente: 1,000 gratis al mes por número, luego tarifa de utilidad.
- Catálogo y tienda de Facebook e Instagram: gratis; sin pago dentro de la app (la compra se cierra en la web). Solo se paga publicidad.
- Confirmar en la tabla oficial de Meta antes de fijar presupuestos.
