-- Correcto: los permisos por defecto van al rol de lectura pública.
ALTER DEFAULT PRIVILEGES IN SCHEMA publico GRANT SELECT ON TABLES TO app_publico;
