-- Sniixx als MCP-Server fuer Claude, ChatGPT und andere KI-Apps (16.11.2026,
-- lib/mcp/). Fynn: „bau den mcp als eigenes produkt. mach es praktisch gleich
-- wie athlete data.“
--
-- Fuenf NEUE Tabellen, keine neue Spalte an einer bestehenden. Das ist Absicht:
-- jede Abfrage `select … from athlete_profiles` waehlt ihre Spalten einzeln,
-- und eine neue Spalte dort haette die ganze App mitgerissen, solange die
-- Migration in der Produktion fehlt (Session 3 und 18). Fehlen diese Tabellen,
-- faellt nur der MCP aus — die Seiten, die ihn zeigen, fangen das ab.
--
--   mcp_clients       die KI-Apps, die sich bei uns registriert haben (RFC 7591)
--   mcp_codes         Autorisierungscodes, 10 Minuten, genau einmal einloesbar
--   mcp_verbindungen  eine erteilte Zustimmung: dieses Konto, diese App, diese Rechte
--   mcp_tokens        Zugangs- und Erneuerungs-Tokens, nur als SHA-256
--   mcp_konten        das MCP-Abo und die Probezeit je Konto (Kopie von Stripe)
--
-- Nur HINZUFUEGEN — also zuerst gegen Produktion, dann der Code. Von Hand
-- geschrieben wie 0112–0120 (der Snapshot liegt hinter dem Schema).
CREATE TABLE IF NOT EXISTS "mcp_clients" (
	"client_id" text PRIMARY KEY NOT NULL,
	"art" text DEFAULT 'dcr' NOT NULL,
	"name" text NOT NULL,
	"redirect_uris" jsonb NOT NULL,
	"auth_methode" text DEFAULT 'none' NOT NULL,
	"secret_hash" text,
	"client_uri" text,
	"software_id" text,
	"software_version" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"zuletzt_genutzt_am" timestamp with time zone,
	CONSTRAINT "mcp_clients_art_werte" CHECK ("art" IN ('dcr')),
	CONSTRAINT "mcp_clients_auth_werte" CHECK ("auth_methode" IN ('none', 'client_secret_post', 'client_secret_basic')),
	CONSTRAINT "mcp_clients_secret_noetig" CHECK (("auth_methode" = 'none') = ("secret_hash" IS NULL)),
	CONSTRAINT "mcp_clients_name_laenge" CHECK (char_length("name") BETWEEN 1 AND 200)
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "mcp_codes" (
	"code_hash" text PRIMARY KEY NOT NULL,
	"client_id" text NOT NULL,
	"user_id" uuid NOT NULL,
	"redirect_uri" text NOT NULL,
	"code_challenge" text NOT NULL,
	"scope" text NOT NULL,
	"resource" text NOT NULL,
	"gueltig_bis" timestamp with time zone NOT NULL,
	"eingeloest_am" timestamp with time zone,
	"verbindung_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "mcp_verbindungen" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"client_name" text NOT NULL,
	"scope" text NOT NULL,
	"resource" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"zuletzt_genutzt_am" timestamp with time zone,
	"aufrufe" integer DEFAULT 0 NOT NULL,
	"widerrufen_am" timestamp with time zone,
	"widerruf_grund" text
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "mcp_tokens" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"verbindung_id" uuid NOT NULL,
	"art" text NOT NULL,
	"gueltig_bis" timestamp with time zone NOT NULL,
	"ersetzt_am" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mcp_tokens_art_werte" CHECK ("art" IN ('access', 'refresh'))
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "mcp_konten" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"probe_ab" timestamp with time zone,
	"abo_status" text,
	"abo_bis" timestamp with time zone,
	"abo_plan" text,
	"abo_kuendigt" boolean DEFAULT false NOT NULL,
	"abo_subscription_id" text,
	"abo_aktualisiert_am" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mcp_konten_plan_werte" CHECK ("abo_plan" IS NULL OR "abo_plan" IN ('monat', 'jahr'))
);--> statement-breakpoint
DO $$
BEGIN
  ALTER TABLE "mcp_codes" ADD CONSTRAINT "mcp_codes_client_id_mcp_clients_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."mcp_clients"("client_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$
BEGIN
  ALTER TABLE "mcp_codes" ADD CONSTRAINT "mcp_codes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$
BEGIN
  ALTER TABLE "mcp_verbindungen" ADD CONSTRAINT "mcp_verbindungen_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$
BEGIN
  ALTER TABLE "mcp_verbindungen" ADD CONSTRAINT "mcp_verbindungen_client_id_mcp_clients_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."mcp_clients"("client_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$
BEGIN
  ALTER TABLE "mcp_tokens" ADD CONSTRAINT "mcp_tokens_verbindung_id_mcp_verbindungen_id_fk" FOREIGN KEY ("verbindung_id") REFERENCES "public"."mcp_verbindungen"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$
BEGIN
  ALTER TABLE "mcp_konten" ADD CONSTRAINT "mcp_konten_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "mcp_codes_user" ON "mcp_codes" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "mcp_codes_gueltig" ON "mcp_codes" USING btree ("gueltig_bis");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "mcp_verbindungen_user" ON "mcp_verbindungen" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "mcp_verbindungen_client" ON "mcp_verbindungen" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "mcp_tokens_verbindung" ON "mcp_tokens" USING btree ("verbindung_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "mcp_tokens_gueltig" ON "mcp_tokens" USING btree ("gueltig_bis");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "mcp_konten_subscription" ON "mcp_konten" USING btree ("abo_subscription_id") WHERE "abo_subscription_id" IS NOT NULL;--> statement-breakpoint
-- ── RLS wie in 0075_rls_riegel ───────────────────────────────────────────────
DO $$
DECLARE
  t text;
  r text;
BEGIN
  FOREACH t IN ARRAY ARRAY['mcp_clients', 'mcp_codes', 'mcp_verbindungen', 'mcp_tokens', 'mcp_konten'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE ALL ON TABLE %I FROM %I', t, r);
      END IF;
    END LOOP;
  END LOOP;
END $$;
