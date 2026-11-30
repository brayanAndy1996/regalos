#!/bin/sh
# Usuarios de login de Postgres para desarrollo y CI (ADR 0019, spec 004).
# Lo ejecuta el init del contenedor (/docker-entrypoint-initdb.d) con el superusuario del contenedor,
# y el CI 2 lo corre con psql tras levantar el servicio (PGHOST, PGPORT y PGPASSWORD del entorno).
# Los roles app_* y las políticas los crean las migraciones, no este script.
# Contraseñas: solo por variable de entorno, sin valores aquí. Producción (027) usa su propio script.
set -eu

: "${POSTGRES_USER:?falta POSTGRES_USER}"
: "${POSTGRES_DB:?falta POSTGRES_DB}"
: "${REGALOS_CLAVE_APP:?falta REGALOS_CLAVE_APP}"
: "${REGALOS_CLAVE_MIGRADOR:?falta REGALOS_CLAVE_MIGRADOR}"
: "${REGALOS_CLAVE_COLA:?falta REGALOS_CLAVE_COLA}"

psql -v ON_ERROR_STOP=1 --no-psqlrc --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v bd="$POSTGRES_DB" \
  -v clave_app="$REGALOS_CLAVE_APP" \
  -v clave_migrador="$REGALOS_CLAVE_MIGRADOR" \
  -v clave_cola="$REGALOS_CLAVE_COLA" <<'SQL'
-- Nadie recibe CREATE ni TEMPORARY por ser PUBLIC.
REVOKE CREATE, TEMPORARY ON DATABASE :"bd" FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

-- Migrador: crea roles (CREATEROLE), esquemas y tablas; la aplicación nunca lo usa.
CREATE ROLE regalos_migrador LOGIN CREATEROLE PASSWORD :'clave_migrador';
GRANT CREATE ON DATABASE :"bd" TO regalos_migrador;
GRANT CREATE ON SCHEMA public TO regalos_migrador;

-- Aplicación: sin permisos propios; los app_* de las migraciones se le conceden con INHERIT FALSE.
CREATE ROLE regalos_app LOGIN PASSWORD :'clave_app';

-- Cola: dueño del esquema de pg-boss.
CREATE ROLE regalos_cola LOGIN PASSWORD :'clave_cola';
CREATE SCHEMA pgboss AUTHORIZATION regalos_cola;
SQL
