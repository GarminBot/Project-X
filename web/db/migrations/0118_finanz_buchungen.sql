-- Eigene Buchungen fuer /admin/marketing/finanzen (02.11.2026): Fixkosten und
-- einmalige Kosten oder Einnahmen, die keine Schnittstelle kennt (Vercel,
-- Supabase, Domain, Apple, Treuhand …). Was die App selbst weiss — Stripe,
-- Modelle, Marketing-Agenten, Werbung, WhatsApp —, steht NICHT hier, das
-- liest lib/finanzenLaden.ts aus den bestehenden Tabellen. Keine Spalte zeigt
-- auf users: die Zeilen sind Buchfuehrung des Betriebs, nicht eines Kontos.
-- Nur HINZUFUEGEN — also zuerst gegen Produktion, dann der Code. Von Hand
-- geschrieben wie 0112–0115 (der Snapshot liegt hinter dem Schema).
CREATE TABLE IF NOT EXISTS "finanz_buchungen" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"richtung" text NOT NULL,
	"name" text NOT NULL,
	"kategorie" text NOT NULL,
	"betrag_rappen" integer NOT NULL,
	"waehrung" text DEFAULT 'chf' NOT NULL,
	"rhythmus" text DEFAULT 'einmalig' NOT NULL,
	"datum" date NOT NULL,
	"bis" date,
	"notiz" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "finanz_buchungen_richtung_werte" CHECK ("richtung" IN ('einnahme', 'ausgabe')),
	CONSTRAINT "finanz_buchungen_waehrung_werte" CHECK ("waehrung" IN ('chf', 'usd', 'eur')),
	CONSTRAINT "finanz_buchungen_rhythmus_werte" CHECK ("rhythmus" IN ('einmalig', 'monatlich', 'jaehrlich')),
	CONSTRAINT "finanz_buchungen_betrag_positiv" CHECK ("betrag_rappen" > 0),
	CONSTRAINT "finanz_buchungen_bis_nach_datum" CHECK ("bis" IS NULL OR "bis" >= "datum"),
	CONSTRAINT "finanz_buchungen_name_laenge" CHECK (char_length("name") BETWEEN 1 AND 120),
	CONSTRAINT "finanz_buchungen_notiz_laenge" CHECK ("notiz" IS NULL OR char_length("notiz") <= 300)
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "finanz_buchungen_datum" ON "finanz_buchungen" USING btree ("datum");--> statement-breakpoint
-- ── RLS wie in 0075_rls_riegel ───────────────────────────────────────────────
DO $$
DECLARE
  r text;
BEGIN
  EXECUTE 'ALTER TABLE "finanz_buchungen" ENABLE ROW LEVEL SECURITY';
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON TABLE "finanz_buchungen" FROM %I', r);
    END IF;
  END LOOP;
END $$;
