# Regalos

Sistema gratis para tiendas de regalos de Huánuco (catálogo, combos, promociones, stock, ventas) que comparten su catálogo con el marketplace de un delivery, que vende al mismo precio y gana comisión más envío. Monorepo pnpm + Turborepo: NestJS, Next.js, Expo, PostgreSQL con RLS, Drizzle, oRPC + zod, pg-boss.
Se construye con la metodología de fábrica: specs con puerta humana, subagentes por rol y niveles de riesgo A–D.

## Retomar

Lee `docs/specs/ESTADO.md` (una línea por spec). Prompt para retomar:
`Usa la skill metodologia-fabrica. Lee CLAUDE.md y docs/specs/ESTADO.md, dime en 5 líneas dónde estamos y continúa el ciclo con la spec en curso (o propón la siguiente del backlog).`

## Qué leer y cuándo (por sección, nunca entero)

- `docs/04-metodologia.md`: ciclo por spec, roles y modelos, niveles A–D, plantillas (Anexo A). Orquestador y arquitecto.
- `docs/01-definiciones-base.md`: glosario y reglas de dinero y tiempo, al redactar una spec.
- `docs/02-requerimientos.md`: RF, HU, RNF y casos de oro (CO-xx), cuando la spec los cite por ID.
- `docs/03-arquitectura.md`: §1 vista general, §3 convenciones y su mecanismo, §4 carpetas y dependencias, §5 modelo de datos, §6 pedido multitienda.
- `docs/adr/NNNN-*.md`: solo el ADR que cite tu tarea (0008 RLS, 0010 contratos, 0012 colas, 0013 stock, 0016 convenciones).
- `docs/specs/NNN-nombre/`: `spec.md` y solo tu tarea en `tasks.md`. Nadie lee `resultados.md` para trabajar.
- `docs/specs/_plantilla/`: punto de partida de cada spec nueva.
- Tableros: `ESTADO.md`, `HALLAZGOS.md`, `METRICAS.md`, `ATAQUES.md` en `docs/specs/`.

## Convenciones (las que ninguna máquina comprueba)

- Español de Perú en interfaz, mensajes, docs, commits y PR. Montos como `S/ 12.50`; fechas para personas en hora de Lima.
- Nombres de dominio en español (`pedido`, `tienda`, `existencias`, `enviarWhatsApp`); lo técnico genérico puede ir en inglés (`handler`, `config`).
- Términos según el glosario de `01-definiciones-base.md`; no inventar sinónimos.
- `main` es producción: nadie hace push directo. Cada spec en `spec/NNN-nombre`, fusión solo por PR con CI 2 en verde.
- Cuando el CI liviano de la rama de la spec está en verde, el orquestador abre el PR a `main` sin pedir permiso (mirando la plantilla de PR si existe y con la descripción en español); también lo fusiona a `main` (merge, no squash) cuando todos los checks del PR están en verde, incluida «Verificación final», y el PR está `clean`, sin preguntar; si algo está en rojo, falta o el PR no está limpio, no fusiona y avisa (decisiones del 2026-11-29 y 2026-11-30).
- Migraciones compatibles con la versión anterior del código (expandir primero, contraer después).
- Ningún código sin spec aprobada por el usuario. Los cambios a la fábrica también son specs (normalmente D).
- Una conversación por spec. El orquestador no programa ni redacta specs: lanza roles.
- Cada subagente lee solo la spec y el Contexto de su tarea; si está bloqueado, lo dice y para.
- Responde corto: al terminar una tarea, 5 líneas o menos (archivos, pruebas y resultado, dudas).
- Ante una duda de negocio, pregunta al usuario con opciones cerradas y tu recomendación primero; no supongas.
- Datos personales (Ley 29733): nunca reales en pruebas, fixtures ni capturas; usa datos inventados.
- Si una regla automática estorba, no la desactives: repórtalo como hallazgo.

## Reglas automáticas (no se repiten aquí)

Lint con reglas propias (`packages/config/eslint-plugin-regalos`), semgrep (`packages/config/semgrep/`), gitleaks, tipos del contrato y hooks de rol (`.claude/settings.json`, `.claude/agents/`). Mapa completo: `docs/03-arquitectura.md` §3.

## Comandos

- `pnpm install` · `pnpm build` · `pnpm typecheck` · `pnpm lint` · `pnpm test`
- `pnpm --filter <paquete> test`: mientras trabajas, solo el paquete afectado; suite completa al cerrar.
- `pnpm dev:docker`: levanta postgres, api (:3000), panel (:3001), marketplace (:3002) y worker.
- En sesiones en la nube, si `docker info` falla, enciende Docker con `nohup dockerd > /tmp/dockerd.log 2>&1 &` antes de `pnpm dev:docker`.
