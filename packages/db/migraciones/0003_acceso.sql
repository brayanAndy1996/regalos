-- Spec 005 · Acceso y sesiones (ADR 0020). Las tablas las genera drizzle-kit desde src/acceso.ts; el rol, la RLS,
-- las políticas y los permisos por columna van a mano. Ningún timestamp lleva DEFAULT: la aplicación pasa la hora
-- del Reloj. Los únicos defaults son `id` (uuidv7()) y `usuarios.estado` ('activo').
-- Rol del ingreso y de la validación de cada petición; regalos_app lo asume con SET LOCAL ROLE, sin heredarlo.
CREATE ROLE app_acceso NOLOGIN;
--> statement-breakpoint
GRANT app_acceso TO regalos_app WITH INHERIT FALSE;
--> statement-breakpoint
CREATE TABLE "enlaces_acceso" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"token_hash" "bytea" NOT NULL,
	"tipo" text NOT NULL,
	"creado_en" timestamp with time zone NOT NULL,
	"vence_en" timestamp with time zone NOT NULL,
	CONSTRAINT "enlaces_acceso_tipo_check" CHECK ("enlaces_acceso"."tipo" IN ('activacion', 'restablecimiento'))
);
--> statement-breakpoint
CREATE TABLE "intentos_ingreso" (
	"clave" "bytea" PRIMARY KEY NOT NULL,
	"fallos" integer NOT NULL,
	"ventana_desde" timestamp with time zone NOT NULL,
	"bloqueado_hasta" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "sesiones" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"token_hash" "bytea" NOT NULL,
	"creada_en" timestamp with time zone NOT NULL,
	"ultimo_uso_en" timestamp with time zone NOT NULL,
	"vence_inactividad_en" timestamp with time zone NOT NULL,
	"vence_en" timestamp with time zone NOT NULL,
	CONSTRAINT "sesiones_vence_check" CHECK ("sesiones"."vence_inactividad_en" <= "sesiones"."vence_en")
);
--> statement-breakpoint
CREATE TABLE "usuarios" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tienda_id" uuid,
	"rol" text NOT NULL,
	"nombre" text NOT NULL,
	"celular" text NOT NULL,
	"hash_contrasena" text,
	"estado" text DEFAULT 'activo' NOT NULL,
	"creado_en" timestamp with time zone NOT NULL,
	"actualizado_en" timestamp with time zone NOT NULL,
	CONSTRAINT "usuarios_estado_check" CHECK ("usuarios"."estado" IN ('activo', 'suspendido', 'eliminado')),
	CONSTRAINT "usuarios_rol_tienda_check" CHECK (("usuarios"."rol" IN ('dueno', 'vendedor') AND "usuarios"."tienda_id" IS NOT NULL) OR ("usuarios"."rol" IN ('administrador', 'operador', 'repartidor') AND "usuarios"."tienda_id" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "enlaces_acceso" ADD CONSTRAINT "enlaces_acceso_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sesiones" ADD CONSTRAINT "sesiones_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "enlaces_acceso_token_hash_uq" ON "enlaces_acceso" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "enlaces_acceso_usuario_id_idx" ON "enlaces_acceso" USING btree ("usuario_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sesiones_token_hash_uq" ON "sesiones" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "sesiones_usuario_id_idx" ON "sesiones" USING btree ("usuario_id");--> statement-breakpoint
CREATE UNIQUE INDEX "usuarios_tienda_rol_uq" ON "usuarios" USING btree ("tienda_id","rol") WHERE "usuarios"."estado" <> 'eliminado' AND "usuarios"."tienda_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "usuarios_celular_uq" ON "usuarios" USING btree ("celular") WHERE "usuarios"."estado" <> 'eliminado';--> statement-breakpoint
-- RLS de las cuatro tablas (ADR 0008, 0019 y 0020), escrita a mano: drizzle-kit no emite FORCE. Sin missing_ok.
ALTER TABLE public.usuarios ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.usuarios FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.sesiones ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.sesiones FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.intentos_ingreso ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.intentos_ingreso FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.enlaces_acceso ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.enlaces_acceso FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Alcance global (ingreso, validación, administrador): todo, en las cuatro tablas y en `tiendas`.
CREATE POLICY usuarios_acceso ON public.usuarios
  FOR ALL TO app_acceso
  USING (current_setting('app.ambito') = 'acceso')
  WITH CHECK (current_setting('app.ambito') = 'acceso');
--> statement-breakpoint
CREATE POLICY sesiones_acceso ON public.sesiones
  FOR ALL TO app_acceso
  USING (current_setting('app.ambito') = 'acceso')
  WITH CHECK (current_setting('app.ambito') = 'acceso');
--> statement-breakpoint
CREATE POLICY intentos_ingreso_acceso ON public.intentos_ingreso
  FOR ALL TO app_acceso
  USING (current_setting('app.ambito') = 'acceso')
  WITH CHECK (current_setting('app.ambito') = 'acceso');
--> statement-breakpoint
CREATE POLICY enlaces_acceso_acceso ON public.enlaces_acceso
  FOR ALL TO app_acceso
  USING (current_setting('app.ambito') = 'acceso')
  WITH CHECK (current_setting('app.ambito') = 'acceso');
--> statement-breakpoint
CREATE POLICY tiendas_acceso ON public.tiendas
  FOR SELECT TO app_acceso
  USING (current_setting('app.ambito') = 'acceso');
--> statement-breakpoint
-- Alcance de tienda (el dueño sobre su vendedor): lee a los de su tienda; escribe solo al vendedor, nunca a su dueño.
CREATE POLICY usuarios_acceso_tienda_leer ON public.usuarios
  FOR SELECT TO app_acceso
  USING (current_setting('app.ambito') = 'acceso-tienda' AND tienda_id = current_setting('app.tienda_id')::uuid);
--> statement-breakpoint
CREATE POLICY usuarios_acceso_tienda_crear ON public.usuarios
  FOR INSERT TO app_acceso
  WITH CHECK (current_setting('app.ambito') = 'acceso-tienda' AND tienda_id = current_setting('app.tienda_id')::uuid AND rol = 'vendedor');
--> statement-breakpoint
CREATE POLICY usuarios_acceso_tienda_cambiar ON public.usuarios
  FOR UPDATE TO app_acceso
  USING (current_setting('app.ambito') = 'acceso-tienda' AND tienda_id = current_setting('app.tienda_id')::uuid AND rol = 'vendedor')
  WITH CHECK (current_setting('app.ambito') = 'acceso-tienda' AND tienda_id = current_setting('app.tienda_id')::uuid AND rol = 'vendedor');
--> statement-breakpoint
CREATE POLICY sesiones_acceso_tienda ON public.sesiones
  FOR ALL TO app_acceso
  USING (
    current_setting('app.ambito') = 'acceso-tienda'
    AND EXISTS (
      SELECT 1 FROM public.usuarios u
      WHERE u.id = sesiones.usuario_id AND u.tienda_id = current_setting('app.tienda_id')::uuid AND u.rol = 'vendedor'
    )
  );
--> statement-breakpoint
CREATE POLICY enlaces_acceso_tienda ON public.enlaces_acceso
  FOR ALL TO app_acceso
  USING (
    current_setting('app.ambito') = 'acceso-tienda'
    AND EXISTS (
      SELECT 1 FROM public.usuarios u
      WHERE u.id = enlaces_acceso.usuario_id AND u.tienda_id = current_setting('app.tienda_id')::uuid AND u.rol = 'vendedor'
    )
  );
--> statement-breakpoint
-- Lectura de `usuarios` por los demás roles (solo id, tienda_id, rol, nombre y estado; ver los permisos más abajo).
CREATE POLICY usuarios_tienda ON public.usuarios
  FOR SELECT TO app_tienda
  USING (tienda_id = current_setting('app.tienda_id')::uuid);
--> statement-breakpoint
CREATE POLICY usuarios_plataforma ON public.usuarios
  FOR SELECT TO app_plataforma
  USING (current_setting('app.ambito') = 'plataforma');
--> statement-breakpoint
-- Permisos por columna (ADR 0020): todo INSERT y UPDATE con lista; `id`, `estado` y `hash_contrasena` los pone la base.
GRANT SELECT ON public.usuarios TO app_acceso;
--> statement-breakpoint
GRANT INSERT (tienda_id, rol, nombre, celular, creado_en, actualizado_en) ON public.usuarios TO app_acceso;
--> statement-breakpoint
GRANT UPDATE (estado, hash_contrasena, actualizado_en) ON public.usuarios TO app_acceso;
--> statement-breakpoint
GRANT SELECT, DELETE ON public.sesiones TO app_acceso;
--> statement-breakpoint
GRANT INSERT (usuario_id, token_hash, creada_en, ultimo_uso_en, vence_inactividad_en, vence_en) ON public.sesiones TO app_acceso;
--> statement-breakpoint
GRANT UPDATE (ultimo_uso_en, vence_inactividad_en) ON public.sesiones TO app_acceso;
--> statement-breakpoint
GRANT SELECT, DELETE ON public.intentos_ingreso TO app_acceso;
--> statement-breakpoint
GRANT INSERT (clave, fallos, ventana_desde, bloqueado_hasta) ON public.intentos_ingreso TO app_acceso;
--> statement-breakpoint
GRANT UPDATE (fallos, ventana_desde, bloqueado_hasta) ON public.intentos_ingreso TO app_acceso;
--> statement-breakpoint
GRANT SELECT, DELETE ON public.enlaces_acceso TO app_acceso;
--> statement-breakpoint
GRANT INSERT (usuario_id, token_hash, tipo, creado_en, vence_en) ON public.enlaces_acceso TO app_acceso;
--> statement-breakpoint
GRANT SELECT (id, estado) ON public.tiendas TO app_acceso;
--> statement-breakpoint
GRANT SELECT (id, tienda_id, rol, nombre, estado) ON public.usuarios TO app_tienda, app_plataforma;