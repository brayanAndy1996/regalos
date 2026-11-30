-- Correcto: roles sin atributos y membresía no heredable.
CREATE ROLE app_tienda NOLOGIN NOSUPERUSER NOCREATEROLE NOCREATEDB NOBYPASSRLS;
GRANT app_tienda TO regalos_app WITH INHERIT FALSE;
