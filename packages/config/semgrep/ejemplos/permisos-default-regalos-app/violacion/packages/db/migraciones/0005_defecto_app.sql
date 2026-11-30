-- VIOLA permisos-default-regalos-app: toda tabla nueva quedaría legible por regalos_app sin envoltorio.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO regalos_app;
