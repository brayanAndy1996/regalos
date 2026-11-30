-- Correcto: el dueño es el migrador.
ALTER TABLE ONLY "public"."tiendas" OWNER TO "regalos_migrador";
ALTER VIEW publico.tiendas_activas OWNER TO regalos_migrador;
