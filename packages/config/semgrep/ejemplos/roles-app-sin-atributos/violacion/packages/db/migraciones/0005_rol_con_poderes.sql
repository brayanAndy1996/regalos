-- VIOLA roles-app-sin-atributos: un rol de la aplicación que puede crear roles y administrar otro.
CREATE ROLE app_tienda NOLOGIN CREATEROLE;
GRANT app_tienda TO app_publico WITH ADMIN OPTION;
