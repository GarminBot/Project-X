-- Bewertungen von 1 bis 5 (18.10.2026): nach zwei Wochen einmal gefragt, mit
-- freiwilligem Text und der Zustimmung zur Veroeffentlichung; der Inhaber gibt
-- jede einzelne Stimme frei (lib/bewertungAblauf.ts). Nur HINZUFUEGEN — also
-- zuerst gegen Produktion, dann der Code. Von Hand geschrieben wie 0112/0113
-- (der Snapshot liegt hinter dem Schema).
CREATE TABLE IF NOT EXISTS "bewertungen" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"angefragt_am" timestamp with time zone DEFAULT now() NOT NULL,
	"anfrage_kanal" text,
	"wert" integer,
	"bewertet_am" timestamp with time zone,
	"text" text,
	"text_am" timestamp with time zone,
	"zustimmung" text,
	"zustimmung_am" timestamp with time zone,
	"freigabe" text,
	"freigabe_am" timestamp with time zone,
	"gemeldet_am" timestamp with time zone,
	"telegram" jsonb,
	CONSTRAINT "bewertungen_wert_bereich" CHECK ("wert" IS NULL OR ("wert" >= 1 AND "wert" <= 5)),
	CONSTRAINT "bewertungen_zustimmung_werte" CHECK ("zustimmung" IS NULL OR "zustimmung" IN ('vorname', 'anonym', 'nein')),
	CONSTRAINT "bewertungen_freigabe_werte" CHECK ("freigabe" IS NULL OR "freigabe" IN ('frei', 'nicht')),
	CONSTRAINT "bewertungen_text_laenge" CHECK ("text" IS NULL OR char_length("text") <= 600)
);--> statement-breakpoint
DO $$
BEGIN
  ALTER TABLE "bewertungen" ADD CONSTRAINT "bewertungen_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
-- Eine Zeile je Konto: die Zeile entsteht beim Fragen und ist die Reservierung.
CREATE UNIQUE INDEX IF NOT EXISTS "bewertungen_konto" ON "bewertungen" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bewertungen_offen" ON "bewertungen" USING btree ("gemeldet_am");--> statement-breakpoint
-- ── RLS wie in 0075_rls_riegel ───────────────────────────────────────────────
DO $$
DECLARE
  r text;
BEGIN
  EXECUTE 'ALTER TABLE "bewertungen" ENABLE ROW LEVEL SECURITY';
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON TABLE "bewertungen" FROM %I', r);
    END IF;
  END LOOP;
END $$;
