-- VIOLA roles-app-sin-dueno: el rol de la aplicación queda como dueño y se salta las políticas.
ALTER TABLE ONLY "public"."tiendas" OWNER TO "regalos_app";
