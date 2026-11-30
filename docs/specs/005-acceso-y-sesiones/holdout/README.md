# 005 · Escenarios ocultos

**Solo el tester lee y escribe esta carpeta.** Quien implementa nunca la ve. Del más dañino al menos:

1. `EO-1-sesion-que-sobrevive.md`: sesión que sirve tras suspender, eliminar, salir, restablecer, cambiar contraseña o vencer, por cualquier ruta.
2. `EO-2-escalada-de-privilegios.md`: un rol que hace lo de otro; `rol` y `tiendaId` inyectados.
3. `EO-3-otra-tienda-por-http.md`: CO-09 por HTTP en toda ruta con identificador.
4. `EO-4-enumeracion-y-fuerza-bruta.md`: respuestas, tiempos, formatos del celular, IP falsificada.
5. `EO-5-tokens-y-enlaces.md`: tokens y enlaces forjados, truncados, reusados, vencidos o simultáneos.
6. `EO-6-cupo-celular-y-ultimo-administrador.md`: RF-002, celular único y último administrador con llamadas simultáneas.

Correr (desde la raíz, con un Postgres de `infra/compose.dev.yml` arriba y las migraciones aplicadas; `POSTGRES_PUERTO` si no es 5432):
`POSTGRES_PUERTO=55439 pnpm --filter @regalos/api exec vitest run --config ../../docs/specs/005-acceso-y-sesiones/holdout/vitest.config.ts [EO-n]`.
`preparar.mjs` compila la API y sus paquetes (`HOLDOUT_SIN_COMPILAR=1` lo omite). `comun.ts` monta `apps/api/dist` con un reloj
simulado propio, siembra T1, T2 y los seis usuarios por SQL como admin y habla por HTTP; sin Postgres los escenarios fallan, no se omiten.

Al cerrar la verificación pasan a regresión (metodología), como en la 004.
