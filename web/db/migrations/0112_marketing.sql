-- Marketing-Zentrale (AUFTRAG-MARKETING-AGENTUR.md): neun neue Tabellen, nichts
-- an bestehenden geaendert. Nur HINZUFUEGEN — also zuerst gegen Produktion,
-- dann der Code. Von Hand aus dem generierten Entwurf gezogen: der Snapshot lag
-- hinter dem Schema, und drizzle-kit wollte bereits angewendete Spalten ein
-- zweites Mal anlegen.
CREATE TABLE IF NOT EXISTS "marketing_aktionen" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rolle" text NOT NULL,
	"lauf_id" uuid,
	"typ" text NOT NULL,
	"nutzlast" jsonb NOT NULL,
	"titel" text NOT NULL,
	"begruendung" text NOT NULL,
	"erwartung" text,
	"stufe" integer NOT NULL,
	"status" text NOT NULL,
	"pruefung" jsonb,
	"entschieden_von" text,
	"entschieden_am" timestamp with time zone,
	"aenderungswunsch" text,
	"faellig_bis" timestamp with time zone,
	"ausfuehren_ab" timestamp with time zone,
	"ausgefuehrt_am" timestamp with time zone,
	"ergebnis" jsonb,
	"rueckgaengig" jsonb,
	"telegram" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "marketing_herkunft" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"kanal" text NOT NULL,
	"kampagne" text,
	"erster" jsonb,
	"letzter" jsonb,
	"selbstauskunft" text,
	"selbstauskunft_text" text,
	"empfohlen" boolean DEFAULT false NOT NULL,
	"werbe_einwilligung" boolean DEFAULT false NOT NULL,
	"einwilligung_am" timestamp with time zone,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "marketing_inhalte" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rolle" text NOT NULL,
	"art" text NOT NULL,
	"kanal" text NOT NULL,
	"titel" text NOT NULL,
	"text" text NOT NULL,
	"daten" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'entwurf' NOT NULL,
	"geplant_fuer" timestamp with time zone,
	"veroeffentlicht_am" timestamp with time zone,
	"externe_id" text,
	"externe_url" text,
	"leistung" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "marketing_kosten" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"datum" date NOT NULL,
	"plattform" text NOT NULL,
	"kampagne_id" text DEFAULT '' NOT NULL,
	"kampagne_name" text,
	"kosten_rappen" integer DEFAULT 0 NOT NULL,
	"impressionen" integer DEFAULT 0 NOT NULL,
	"klicks" integer DEFAULT 0 NOT NULL,
	"conversions" double precision DEFAULT 0 NOT NULL,
	"notiz" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "marketing_kosten_tag" UNIQUE("datum","plattform","kampagne_id")
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "marketing_laeufe" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rolle" text NOT NULL,
	"anlass" text NOT NULL,
	"status" text DEFAULT 'laeuft' NOT NULL,
	"zusammenfassung" text,
	"fehler" text,
	"schritte" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"kosten_usd" double precision DEFAULT 0 NOT NULL,
	"start_am" timestamp with time zone DEFAULT now() NOT NULL,
	"ende_am" timestamp with time zone
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "marketing_nachrichten" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"von" text NOT NULL,
	"text" text NOT NULL,
	"lauf_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "marketing_rueckmeldungen" (
	"schluessel" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"plattform" text NOT NULL,
	"ereignis" text NOT NULL,
	"wert_rappen" integer,
	"ereignis_am" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'wartet' NOT NULL,
	"versuche" integer DEFAULT 0 NOT NULL,
	"antwort" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"gesendet_am" timestamp with time zone
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "marketing_wissen" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"art" text NOT NULL,
	"titel" text NOT NULL,
	"text" text NOT NULL,
	"quelle" text,
	"daten" jsonb,
	"von" text NOT NULL,
	"aktiv" boolean DEFAULT true NOT NULL,
	"gueltig_bis" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "marketing_zahlungen" (
	"id" text PRIMARY KEY NOT NULL,
	"zahler_id" uuid,
	"kanal" text NOT NULL,
	"kampagne" text,
	"registriert_am" timestamp with time zone,
	"art" text NOT NULL,
	"plan" text,
	"betrag_rappen" integer NOT NULL,
	"waehrung" text DEFAULT 'chf' NOT NULL,
	"bezahlt_am" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
DO $$
BEGIN
  ALTER TABLE "marketing_aktionen" ADD CONSTRAINT "marketing_aktionen_lauf_id_marketing_laeufe_id_fk" FOREIGN KEY ("lauf_id") REFERENCES "public"."marketing_laeufe"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$
BEGIN
  ALTER TABLE "marketing_herkunft" ADD CONSTRAINT "marketing_herkunft_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$
BEGIN
  ALTER TABLE "marketing_nachrichten" ADD CONSTRAINT "marketing_nachrichten_lauf_id_marketing_laeufe_id_fk" FOREIGN KEY ("lauf_id") REFERENCES "public"."marketing_laeufe"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$
BEGIN
  ALTER TABLE "marketing_rueckmeldungen" ADD CONSTRAINT "marketing_rueckmeldungen_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$
BEGIN
  ALTER TABLE "marketing_zahlungen" ADD CONSTRAINT "marketing_zahlungen_zahler_id_users_id_fk" FOREIGN KEY ("zahler_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "marketing_aktionen_status" ON "marketing_aktionen" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "marketing_aktionen_rolle" ON "marketing_aktionen" USING btree ("rolle","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "marketing_herkunft_kanal" ON "marketing_herkunft" USING btree ("kanal");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "marketing_inhalte_status" ON "marketing_inhalte" USING btree ("status","geplant_fuer");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "marketing_laeufe_rolle" ON "marketing_laeufe" USING btree ("rolle","start_am");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "marketing_laeufe_start" ON "marketing_laeufe" USING btree ("start_am");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "marketing_nachrichten_zeit" ON "marketing_nachrichten" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "marketing_rueckmeldungen_status" ON "marketing_rueckmeldungen" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "marketing_wissen_art" ON "marketing_wissen" USING btree ("art","aktiv");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "marketing_zahlungen_bezahlt" ON "marketing_zahlungen" USING btree ("bezahlt_am");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "marketing_zahlungen_kanal" ON "marketing_zahlungen" USING btree ("kanal");--> statement-breakpoint
-- ── RLS wie in 0075_rls_riegel ───────────────────────────────────────────────
DO $$
DECLARE
  t text;
  r text;
BEGIN
  FOREACH t IN ARRAY ARRAY['marketing_aktionen', 'marketing_herkunft', 'marketing_inhalte', 'marketing_kosten', 'marketing_laeufe', 'marketing_nachrichten', 'marketing_rueckmeldungen', 'marketing_wissen', 'marketing_zahlungen'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE ALL ON TABLE %I FROM %I', t, r);
      END IF;
    END LOOP;
  END LOOP;
END $$;
