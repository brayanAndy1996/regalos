# ADR 0016 · Convenciones críticas: dinero, tiempo, secretos y envoltorios únicos

- Estado: **aceptado** (puerta humana 2, 2026-11-29)
- Fecha: 2026-11-29 · Paso: 0.3
- Enmienda 2026-11-29 (spec 003, ADR 0018): el logger pasa de «censura por nombre» a «lista de campos permitidos».
- Enmienda 2026-12-22 (spec 006, ADR 0024): el desfase UTC ↔ Lima y los textos para personas viven en `packages/contracts`; las decisiones de tiempo siguen solo en `dominio/tiempo`. Se usa `Intl`, no `@date-fns/tz`.

## Contexto

La metodología pide fijar aquí las convenciones críticas, porque el paso 0.4 las convierte en reglas automáticas. `01-definiciones-base.md` ya fija las reglas de negocio (céntimos enteros, redondeos, America/Lima). Este ADR decide **cómo se representan en el código y en la base**.

## Opciones

| Tema | Opción elegida | Alternativas descartadas |
| --- | --- | --- |
| Dinero en el código | Tipo de marca `Centimos` sobre entero | `number` suelto (nada impide un flotante); librería de decimales (innecesaria: todo es entero) |
| Dinero en la base | `integer` con sufijo `_centimos` y `CHECK (>= 0)` | `numeric(10,2)` (llega como texto o flotante); `money` (depende de la configuración regional) |
| Porcentajes | Entero en puntos básicos (`PuntosBasicos`, 10 % = 1000) | Flotante 0.10 |
| Tiempo en la base | `timestamptz` (UTC); `date` solo para días de calendario de Lima (fecha de entrega) | `timestamp` sin zona |
| Tiempo en el código | Puerto `Reloj` + módulo único de conversión a America/Lima | `new Date()` repartido por el código (no se puede probar el límite de CO-04) |
| Secretos | Variables de entorno validadas al arrancar en un solo paquete | `process.env` leído en cualquier parte |

## Decisión

**Dinero**

- `Centimos` y `PuntosBasicos` se definen en `packages/contracts` (zod con marca). Solo se crean con `centimos(n)`, que exige entero seguro no negativo.
- Toda la aritmética vive en `packages/dominio/src/dinero/`: `sumar`, `restar`, `porCantidad`, `descuentoPorcentual` (redondea **hacia arriba**, a favor del cliente) y `comision` (mitad **hacia arriba**). Internamente solo enteros: `(monto × pb + 9999) ÷ 10000` y `(monto × pb + 5000) ÷ 10000` con división entera.
- Verificado con los casos de oro: CO-03 → descuento 203, productos 1147, comisión 115, tienda 1032 céntimos.
- La API envía y recibe enteros en céntimos. Solo `formatearSoles()` produce `S/ 0.00` y solo `parsearSoles()` lee lo que escribe una persona (sin pasar por flotante).
- Los frontends y la app **no calculan** totales: piden una cotización a la API.
- Cada línea de pedido guarda una foto del precio, el descuento y el porcentaje de comisión del momento de la confirmación; la liquidación no recalcula con valores actuales.

**Tiempo**

- La base y los contenedores trabajan en UTC. `packages/dominio/src/tiempo/` es el único lugar que convierte a America/Lima (sin fijar «−5» a mano; la enmienda del ADR 0024 cambia `@date-fns/tz` por `Intl` y pone el desfase y los textos en `packages/contracts`).
- La hora actual siempre llega por el puerto `Reloj`.
- Vigencias con intervalo semiabierto `[inicio, fin)`; «hasta 23:59:59» se guarda como fin = 00:00:00 del día siguiente en Lima.
- Las promociones se evalúan con la hora de confirmación del pedido (RF-033).

**Secretos y datos personales**

- `packages/config` es el único que lee variables de entorno; las valida con zod y la app no arranca si falta alguna.
- Logger único (pino) con **lista cerrada de campos permitidos**: cada campo tiene su validación y lo demás se descarta y se cuenta; los errores se registran solo con tipo y código (enmienda del 2026-11-29, ADR 0018).
- Nada secreto en variables `NEXT_PUBLIC_*`.

**Envoltorios únicos**

- Base de datos: `enTienda`, `enPublico`, `enPlataforma` (ADR 0008).
- Stock: servicio de reservas (ADR 0013).
- WhatsApp: `enviarWhatsApp()` en `packages/aplicacion/src/mensajeria/`; revisa interruptor, ventana de 24 horas y contador mensual antes de enviar. Es el único que puede importar el cliente de Meta.
- Meta: adaptador simulado por defecto; el real solo se activa con `META_ENVIO_REAL=si` y credenciales presentes.
- Hora: `Reloj`. Archivos: `AlmacenArchivos` (ADR 0014). Colas: `encolar()` (ADR 0012).

## Consecuencias

- La tabla con el **mecanismo automático** de cada convención (regla de ESLint, semgrep o prueba, y dónde falla) está en `03-arquitectura.md`, sección «Convenciones críticas». Es la entrada del paso 0.4.
- Las reglas de ESLint propias viven en `packages/config/eslint-plugin-regalos`; las de semgrep, en `packages/config/semgrep/`. Cada regla tiene su prueba con un ejemplo que debe fallar.
- `CLAUDE.md` solo conserva lo que no se puede comprobar por máquina.
