# @regalos/api

Variables de entorno usadas: `DATABASE_URL` (obligatoria para base, worker y eco), `PORT` (por defecto 3000).

- API: `pnpm --filter @regalos/api start` (tras `pnpm build`); `GET /api/salud`.
- Migración: `pnpm --filter @regalos/db migrar`.
- Worker: `pnpm --filter @regalos/worker start`.
- Eco (CA-3): `pnpm --filter @regalos/api eco` (`-- --fallar` para probar el rollback).
