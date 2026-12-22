# ADR 0024 · Conversión a hora de Lima y textos para personas

- Estado: **aceptado** (plan de la spec 006, arquitecto)
- Fecha: 2026-12-22 · Spec: 006-dinero-y-envio · Enmienda: ADR 0016 (Tiempo) · Complementa: ADR 0010

## Contexto

El ADR 0016 dice que `packages/dominio/src/tiempo` es el único lugar que convierte a America/Lima. Pero el panel, el marketplace y la app del repartidor muestran fechas y montos y no pueden importar `dominio`: lo prohíben la dirección de dependencias (`03-arquitectura.md` §4) y ESLint. Sin una salida, cada app convertiría por su cuenta, que es lo que el ADR 0016 quería evitar.

Restricciones: la spec 006 no toca reglas ni amplía exenciones (CA-22), el texto es idéntico en Node y en navegadores (CA-13, CA-20), y `dominio` depende de `contracts`, nunca al revés.

## Opciones

| Opción | A favor | En contra |
| --- | --- | --- |
| **A · El desfase de Lima y los textos en `packages/contracts`; `dominio/tiempo` usa ese desfase para decidir** | Una sola conversión; la usan API, worker, webs y app del repartidor; no cambia reglas ni dependencias | `contracts` recibe lógica: necesita cobertura y mutantes |
| B · Permitir a las apps importar una subruta de `dominio` | La conversión no se mueve | Cambia la regla de lint y la dirección de dependencias; abre la puerta a calcular en el cliente |
| C · La API devuelve los textos ya armados | Las apps no convierten nada | El panel igual necesita leer y mostrar montos en formularios; ensucia cada respuesta del contrato |
| D · Textos en `packages/ui` | Es de las apps web | `ui` no convierte sin duplicar; no la importan el repartidor, la API ni el worker (mensajes) |
| E · Cada capa con su conversión y una prueba que las compara | Nada que mover | Dos implementaciones de una regla crítica |

Para el desfase: `Intl.DateTimeFormat` con `America/Lima` (sin dependencias, en Node y en navegadores) o `@date-fns/tz` (lo que preveía el ADR 0016; por dentro también usa `Intl`).

## Decisión

**Opción A con `Intl`.**

1. `packages/contracts/src/textos.ts` tiene `desfaseDeLima(instante)`, la **única** función que consulta la zona `America/Lima`, y los textos `formatearSoles`, `formatearFechaHora` y `formatearFecha`. El archivo no importa ningún paquete: así corre igual en Node, en el navegador y en Expo.
2. Los textos se arman a mano con los números que da el desfase. Nunca se copia el texto que produce `Intl` o `toLocaleString`: cambia de espacios y de «p. m.» según la versión.
3. `packages/dominio/src/tiempo/lima.ts` es el único que **decide** con hora de Lima: día, inicio y fin del día, hora de Lima a UTC y vigencias. Usa `desfaseDeLima` y métodos `getUTC*`.
4. Las apps muestran; no deciden. Si una pantalla necesita saber si algo está vigente, lo responde la API.
5. `Centimos`, `PuntosBasicos`, `FechaLima` y `HoraLima` son esquemas zod con marca en `contracts`. `parsearSoles` también vive ahí, porque el panel lee precios escritos por personas. La aritmética sigue solo en `dominio/dinero`.
6. Horas que no existieron o se repitieron (veranos de Lima hasta 1994): convertir una hora inexistente da error, una repetida toma la primera, y el inicio del día es su primer instante real.

## Consecuencias

- `packages/contracts` entra en cobertura y mutantes de CI 2 solo con los archivos de esta spec; el resto del contrato sigue como estaba.
- Lo que implementa `contracts` lo escribe el arquitecto (tabla de rutas del ADR 0017), con las pruebas del tester ya en rojo.
- ESLint no detecta un `Intl.DateTimeFormat` con zona en otro archivo. La barrera es que la función existe y es cómoda, más la revisión final; si aparece un caso, se agrega la regla en una spec D.
- La app del repartidor (Expo) depende de que su motor traiga zonas horarias en `Intl`; se comprueba en la spec que la construya.
- `@date-fns/tz` no se instala.
