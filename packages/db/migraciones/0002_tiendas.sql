-- Spec 004 · Tabla global `tiendas` (generada por drizzle-kit desde src/schema.ts) y vitrina pública.
CREATE TABLE "tiendas" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"nombre" text NOT NULL,
	"estado" text NOT NULL,
	"creada_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tiendas_estado_check" CHECK ("tiendas"."estado" IN ('activa', 'suspendida'))
);
--> statement-breakpoint
-- RLS de `tiendas` (ADR 0019), escrita a mano: drizzle-kit no emite FORCE. Sin missing_ok: con
-- `app.tienda_id` ausente la consulta falla y con '' falla al convertir a uuid. En 004 solo SELECT.
ALTER TABLE public.tiendas ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.tiendas FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tiendas_tienda ON public.tiendas
  FOR SELECT TO app_tienda
  USING (id = current_setting('app.tienda_id')::uuid);
--> statement-breakpoint
CREATE POLICY tiendas_plataforma ON public.tiendas
  FOR SELECT TO app_plataforma
  USING (current_setting('app.ambito') = 'plataforma');
--> statement-breakpoint
CREATE POLICY tiendas_vistas ON public.tiendas
  FOR SELECT TO regalos_vistas
  USING (estado = 'activa');
--> statement-breakpoint
GRANT SELECT ON public.tiendas TO app_tienda, app_plataforma;
--> statement-breakpoint
GRANT SELECT (id, nombre, estado) ON public.tiendas TO regalos_vistas;
--> statement-breakpoint
-- Vitrina pública: app_publico solo lee `publico` (CA-6).
CREATE SCHEMA publico;
--> statement-breakpoint
GRANT USAGE ON SCHEMA publico TO app_publico;
--> statement-breakpoint
CREATE VIEW publico.tiendas_activas WITH (security_barrier = true) AS
  SELECT id, nombre FROM public.tiendas WHERE estado = 'activa';
--> statement-breakpoint
-- El permiso se concede antes de cambiar de dueña: el migrador no hereda los permisos de regalos_vistas.
GRANT SELECT ON publico.tiendas_activas TO app_publico;
--> statement-breakpoint
-- La nueva dueña necesita CREATE en el esquema solo mientras se le asigna la vista.
GRANT CREATE ON SCHEMA publico TO regalos_vistas;
--> statement-breakpoint
ALTER VIEW publico.tiendas_activas OWNER TO regalos_vistas;
--> statement-breakpoint
REVOKE CREATE ON SCHEMA publico FROM regalos_vistas;
