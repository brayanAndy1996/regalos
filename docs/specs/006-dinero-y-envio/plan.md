# 006 · Plan

## Archivos (crear / modificar)

| Ruta | Rol | Qué |
| --- | --- | --- |
| `packages/contracts/src/{errores-valor,dinero,tiempo,textos}.ts`, `index.ts` | arquitecto | Tipos con marca, lectura y texto de montos, desfase de Lima y texto de fechas |
| `packages/contracts/{package.json,vitest.config.ts,vitest.zonas.config.ts,stryker.config.mjs}` | arquitecto | Dos zonas, cobertura y mutantes |
| `packages/dominio/src/dinero/{operaciones,porcentajes}.ts`, `envio/envio.ts`, `comision/reparto.ts`, `tiempo/lima.ts`, `index.ts` | backend | Aritmética, envío, reparto y decisiones de tiempo |
| `packages/dominio/{package.json,tsconfig.test.json,vitest.config.ts,vitest.zonas.config.ts,stryker.config.mjs}` | backend | Igual que en `contracts` |
| `pnpm-lock.yaml`, `.github/workflows/ci-completo.yml` (matriz `mutantes`), `.github/medidas-ci.json` | devops | Dependencias de prueba y dos filas medidas |
| `packages/{contracts,dominio}/test/**`, `apps/{panel,marketplace}/test/textos.test.ts`, `tests/e2e/textos-navegador.spec.ts`, `scripts/test/ci-tiempos.test.mjs` | tester | Pruebas visibles; la última pasa de 6 a 8 filas |

## Contratos (tipos, endpoints, tablas)

Sin endpoints ni tablas. Toda falla lanza `ErrorValor { codigo, message }` con mensaje fijo de una lista cerrada, sin la entrada.

**`@regalos/contracts`**

| Archivo | Exporta |
| --- | --- |
| `errores-valor.ts` | `ErrorValor`; códigos `MONTO_INVALIDO`, `PORCENTAJE_INVALIDO`, `CANTIDAD_INVALIDA`, `TIENDAS_INVALIDAS`, `PEDIDO_SIN_SUBPEDIDOS`, `TEXTO_DE_MONTO_INVALIDO`, `COMA_DECIMAL`, `FECHA_INVALIDA`, `HORA_INVALIDA`, `INSTANTE_INVALIDO`, `VIGENCIA_INVALIDA` |
| `dinero.ts` | esquemas y tipos `Centimos`, `PuntosBasicos`; `centimos(valor: unknown)`, `puntosBasicos(valor: unknown)`; `MONTO_MAXIMO`; `parsearSoles(texto: string): Centimos` |
| `tiempo.ts` | esquemas y tipos `FechaLima` (`AAAA-MM-DD`, de 1900 a 9999) y `HoraLima` (`HH:mm`); `fechaLima(valor: unknown)`, `horaLima(valor: unknown)` |
| `textos.ts` | `desfaseDeLima(instante: Date): number` (milisegundos que se suman a UTC), `formatearSoles(monto: Centimos)`, `formatearFechaHora(instante: Date)`, `formatearFecha(fecha: FechaLima)`; no importa paquetes |

**`@regalos/dominio`**

- `sumar(montos: readonly Centimos[])`, `restar(a, b)`, `porCantidad(precio, cantidad: number)`, `descuentoPorcentual(monto, porcentaje: PuntosBasicos)`, `comision(productos, porcentaje: PuntosBasicos)` → `Centimos`.
- `costoEnvio({ tarifaZona, recargoPorTienda, tiendas })` → `Centimos`.
- `repartir({ productosPorTienda: readonly Centimos[], envio, porcentajeComision })` → `{ productos, envio, total, comision, delivery, subpedidos: { productos, comision, tienda }[] }`, en el mismo orden.
- `diaDeLima(instante): FechaLima`, `instanteDeLima(fecha, hora): Date`, `inicioDelDia(fecha)`, `finDelDia(fecha)` (excluido), `Vigencia = { inicio, fin }`, `vigencia(inicio, fin)`, `vigenciaPorDias(desde, hasta)`, `estaVigente(vigencia, instante)`.

## Decisiones y alternativas descartadas

- **Una sola conversión a Lima**, compartida desde `contracts`; `dominio/tiempo` decide: ADR 0024. Se usa `Intl` y no `@date-fns/tz`.
- **Redondeos** (ADR 0016): `(monto × pb + 9999) ÷ 10000` y `(monto × pb + 5000) ÷ 10000` con división entera. El producto máximo (≈ 2,1 × 10¹³) cabe exacto en un `number`: `BigInt` no hace falta.
- **Desbordes**: todo resultado se crea con `centimos()`; pasar de `MONTO_MAXIMO` o bajar de 0 da `MONTO_INVALIDO`. Un −0 cuenta como 0 y ninguna función lo devuelve.
- **`parsearSoles`**: acota a 64 caracteres antes de analizar; los espacios admitidos son U+0020 y U+00A0; arma el entero juntando dígitos, sin flotantes ni multiplicar. Con comas, el primer grupo no empieza en 0; sin comas, los ceros a la izquierda valen (`012` = S/ 12.00). Una sola coma seguida de 1 o 2 dígitos finales da `COMA_DECIMAL`: «Usa punto para los céntimos, por ejemplo 12.50.» (PA-2). El mensaje es fijo, como pide «Error».
- **`formatearSoles`** corta el texto del entero: `% 100` sobre un `…centimos` lo prohíbe la regla de lint, que no se toca.
- **Horas de los veranos viejos de Lima** (hasta 1994): inexistente → `HORA_INVALIDA`; repetida → la primera; `inicioDelDia` es el primer instante real del día.
- **Fechas mutables**: las funciones copian los `Date` que reciben y devuelven.
- **Dos zonas (CA-21)**: `vitest.zonas.config.ts` con dos `projects` (`env: { TZ }`, `provide: { zona }`, `pool: 'forks'`), que corre `pnpm test`; no depende de la consola, así que sirve en Windows. Comprobado al planificar: con `threads` la zona no cambia. Stryker impone su propio `pool`: cobertura y mutantes van con `vitest.config.ts`, sin la prueba de zona. La prueba lee la zona pedida con `inject('zona')`, no con `process.env`.
- **Propiedades** con `fast-check` (solo desarrollo, versión fija), semilla fija e impresa. Descartado: generador propio, porque no reduce el caso que falla.
- **Mismo texto en navegador**: `tests/e2e/textos-navegador.spec.ts` sirve los `.js` compilados de `textos` a Chromium con `page.route` y compara; corre en `integracion-docker` (H-53).

## Mutantes y tiempos de CI 2

Stryker con `break: 80` y cobertura ≥ 90 % por archivo (líneas y ramas) sobre los archivos de esta spec: en `contracts`, `errores-valor`, `dinero`, `tiempo` y `textos`; en `dominio`, `src/**` sin `index.ts`. Dos filas en la matriz (`packages/dominio` y `packages/contracts`), cada una con su medida del job completo y `--force` en `.github/medidas-ci.json`. Entre T1 y T16, `cambios` de CI 2 quedaría en rojo por la fila que falta: el PR se abre después.

La guarda se prueba rompiéndola en una copia local (CA-23) y en verde con la corrida del PR. **No hacen falta ramas desechables en GitHub** (H-65).

## Riesgos

- **Cobertura de `ErrorValor` y tipos**: si un archivo queda sin ramas que medir, se informa; no se excluye en silencio.
- **`@regalos/contracts` en el navegador**: la raíz trae oRPC y zod, que ya usan las apps; CA-22 comprueba que nada de `node:` ni de servidor entra.
- **`dominio` prueba contra `contracts` compilado**: hay que correr `pnpm build` antes; en CI ya se hace.
- **Lockfile**: solo devops lo escribe. Tocarlo hace correr todos los paquetes de `mutantes` en el PR (db ≈ 110 a 140 min).

## Orden de candados

Ninguna transacción bloquea más de una fila: no hay base de datos.

## Checklist de la fábrica

- [ ] Datos de otra tienda, stock, WhatsApp o Meta, datos personales, permisos, conexiones, envoltorios, siembra, ruta pública, variables, base, colas, archivos → no
- [x] Dinero → tipos con marca; aritmética solo en `dominio/dinero`; CO-01, CO-03 y CO-10
- [x] Fechas → UTC, `[inicio, fin)`, el instante llega como parámetro
- [x] Entrada de afuera → `parsearSoles`, `fechaLima` y `horaLima` acotan antes de analizar y no repiten la entrada; ronda adversarial
- [x] Regla de texto (lint de dinero) → es aviso; la barrera es el tipo (CA-3)
- [x] Texto en el contrato → `parsearSoles` solo admite dígitos ASCII, así que no pasan controles ni sustitutos sueltos (ADR 0021)
- [x] Pruebas de un tipo nuevo → zonas y uso en apps en `liviano`; Chromium en `integracion-docker`; mutantes en dos filas nuevas
- [x] Guarda de CI → con copia local y con el PR; sin ramas desechables
