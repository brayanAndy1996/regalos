# syntax=docker/dockerfile:1
# Dockerfile compartido de la fábrica. Se elige la app con --build-arg APP=<api|worker|panel|marketplace|db>
# y el destino con --target (servicio para api/worker/db, web para panel/marketplace).
FROM node:26-alpine AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
# Secreto opcional "ca": CA extra para redes con proxy corporativo (no se usa normalmente).
RUN --mount=type=secret,id=ca,required=false,target=/etc/ssl/ca-extra.crt NODE_EXTRA_CA_CERTS=/etc/ssl/ca-extra.crt npm install -g pnpm@10.28.0
WORKDIR /app

# 1) Poda del monorepo: solo lo que la app necesita (mejor caché).
FROM base AS poda
ARG APP
RUN --mount=type=secret,id=ca,required=false,target=/etc/ssl/ca-extra.crt NODE_EXTRA_CA_CERTS=/etc/ssl/ca-extra.crt npm install -g turbo@2.11.13
COPY . .
RUN turbo prune @regalos/${APP} --docker

# 2) Instala dependencias (capa cacheada mientras no cambie el lockfile) y compila.
FROM base AS construccion
ARG APP
# Los rewrites de Next se resuelven en `next build`: se pasa la URL interna como build arg.
ARG API_URL_INTERNA=http://api:3000/api
ENV API_URL_INTERNA=${API_URL_INTERNA} NEXT_TELEMETRY_DISABLED=1
COPY --from=poda /app/out/json/ .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store --mount=type=secret,id=ca,required=false,target=/etc/ssl/ca-extra.crt NODE_EXTRA_CA_CERTS=/etc/ssl/ca-extra.crt pnpm install --frozen-lockfile
COPY --from=poda /app/out/full/ .
RUN pnpm --filter @regalos/${APP}... build

# Destino: api, worker y migrador (db). Conserva node_modules del workspace.
FROM base AS servicio
ARG APP
ENV NODE_ENV=production APP_DIR=/app/apps/${APP}
COPY --from=construccion --chown=node:node /app /app
USER node
CMD ["sh", "-c", "cd \"$APP_DIR\" && exec node dist/main.js"]

# Destino: panel y marketplace (Next standalone).
FROM base AS web
ARG APP
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 APP=${APP}
COPY --from=construccion --chown=node:node /app/apps/${APP}/.next/standalone ./
COPY --from=construccion --chown=node:node /app/apps/${APP}/.next/static ./apps/${APP}/.next/static
COPY --from=construccion --chown=node:node /app/apps/${APP}/public ./apps/${APP}/public
USER node
CMD ["sh", "-c", "exec node apps/${APP}/server.js"]
