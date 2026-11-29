# ADR 0015 · Despliegue: Caddy, imágenes construidas en el CI y respaldos diarios fuera del VPS

- Estado: **aceptado** (puerta humana 2, 2026-11-29)
- Fecha: 2026-11-29 · Paso: 0.3

## Contexto

Un VPS con Docker Compose (ADR 0002), `main` es producción (ADR 0004), presupuesto de US$ 10–25 al mes y un solo humano. RNF-07 pide respaldo diario fuera del VPS con restauración probada.

## Opciones

**Proxy inverso con HTTPS**

| Opción | A favor | En contra |
| --- | --- | --- |
| **Caddy** | HTTPS automático; configuración de ~15 líneas; HTTP/3 | Menos extensiones que Nginx |
| Traefik | Descubre contenedores por etiquetas | Configuración repartida y más conceptos |
| Nginx + certbot | El más conocido | Certificados y renovación a mano |

**Cómo se despliega desde `main`**

| Opción | A favor | En contra |
| --- | --- | --- |
| **GitHub Actions construye, publica en GHCR y actualiza el VPS por SSH** | Sin software extra en el VPS; el VPS no compila; volver atrás = desplegar la etiqueta anterior | Corte de segundos al reiniciar |
| Plataforma autoalojada (Coolify, Dokploy) | Interfaz web | 1–2 GB de RAM y otra superficie que mantener |
| Kamal | Sin corte | Otra herramienta además de Compose |
| Construir en el VPS | Simple | Compilar Next.js puede agotar la memoria con la app en marcha |

**Respaldos**

| Opción | A favor | En contra |
| --- | --- | --- |
| **`pg_dump` diario, cifrado, a un depósito externo** | Simple; fácil de restaurar y de probar | Se puede perder hasta un día |
| Archivado continuo (pgBackRest, WAL-G) | Recupera a cualquier minuto | Más operación; se deja para cuando el volumen lo pida |
| Copias del proveedor del VPS | Un clic | Quedan con el mismo proveedor; no prueban la restauración |

## Decisión

- **Caddy** como único punto de entrada (puertos 80 y 443). Rutas:
  - `<dominio>` → marketplace · `<dominio>/api/*` → API
  - `panel.<dominio>` → panel · `panel.<dominio>/api/*` → API
  - Postgres no se expone a internet.
- **Despliegue**: al fusionar a `main`, GitHub Actions construye las imágenes (una por app, multietapa, `turbo prune`, usuario sin privilegios), las publica en GHCR con la etiqueta del commit y, por SSH con una llave restringida: respaldo previo → migraciones (contenedor de un solo uso con `regalos_migrador`) → `docker compose up -d` → comprobación de salud. Si falla, vuelve a la etiqueta anterior.
- **Respaldos**: contenedor `respaldo` con `pg_dump` en formato comprimido cada día a las 03:00 (hora de Lima) y antes de cada despliegue con migraciones; cifrado con `age`; subido a un depósito R2 separado. Retención: 7 diarios, 4 semanales, 6 mensuales.
- **Prueba de restauración**: tarea mensual en GitHub Actions que baja el último respaldo, lo restaura en un Postgres temporal y corre verificaciones. El procedimiento manual queda en `infra/respaldos/README.md`.
- **Ambientes**: desarrollo (Compose local) y producción. Sin ambiente intermedio permanente en el MVP: el CI completo levanta el mismo Compose de producción con las imágenes del PR y corre los E2E.
- **Servidor**: cortafuegos (22, 80, 443), SSH solo con llave, actualizaciones de seguridad automáticas, 2 GB de intercambio, logs con rotación.
- **Secretos**: archivo `.env` en el VPS (permiso 600) y secretos de GitHub Actions; nunca en el repositorio.
- **Monitoreo**: verificación externa de `/api/salud` (plan gratis) y reporte de errores; alertas al correo del administrador.

## Consecuencias

- Pérdida máxima de datos: 24 horas. Se acepta para el MVP; se revisa cuando haya ventas diarias.
- Corte de unos segundos en cada despliegue: aceptado; se despliega fuera de horas pico.
- Las migraciones deben ser compatibles con la versión anterior del código (ADR 0004).
- Si el repositorio es privado, GitHub Actions tiene minutos gratis limitados: el CI completo solo corre en PR y en `main`.
- El proveedor del VPS y el dominio los elige el usuario (puerta humana 2).
