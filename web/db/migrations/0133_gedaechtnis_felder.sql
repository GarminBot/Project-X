-- Das Gedaechtnis mit Feldern, die Messreihen als Tabelle, die Textvorlieben im Profil
-- (R-131, Auftrag «Stabilisierung nach Audit», Phase 2).
--
-- memory_entries: art (abmachung, angabe, ausruestung, messwert, verlauf, pruefpunkt), urheber
-- (athlet, trainer, coach, arzt), thema («Doppeltage»: dazu gilt nur EIN Stand), gueltig_bis und
-- ersetzt_am als Tag (YYYY-MM-DD), ersetzt_durch zeigt auf den Nachfolger. Alles leer heisst:
-- Eintrag von frueher, lib/engines/gedaechtnisStruktur.ts leitet Art und Urheber aus dem Text ab.
--
-- messwerte: eine Zahl je Groesse und Tag (Magermasse, Bauchumfang), was health_metrics nicht
-- kennt. athlete_profiles.text_vorlieben: was jeder Text an ihn beachten muss, ist ein Feld und
-- kein Gedaechtnistext. Was der Plan beachten muss (Ausruestung, Ausschluesse, Zeitfenster), steht
-- als feste Regel im Wochenskelett (jsonb) und braucht keine Spalte.
--
-- Nur HINZUFUEGEN — also zuerst gegen Produktion, dann der Code: getMemoryEntries und
-- getAthleteProfile waehlen die Spalten aus. Bestehende Zeilen bleiben, wie sie sind. Von Hand
-- geschrieben wie 0112-0132; das when liegt nach dem von 0132 (1798065600000), und am 25.12.2026
-- wartete auf keinem Zweig eine andere 0133.
ALTER TABLE "memory_entries" ADD COLUMN IF NOT EXISTS "art" text;--> statement-breakpoint
ALTER TABLE "memory_entries" ADD COLUMN IF NOT EXISTS "urheber" text;--> statement-breakpoint
ALTER TABLE "memory_entries" ADD COLUMN IF NOT EXISTS "thema" text;--> statement-breakpoint
ALTER TABLE "memory_entries" ADD COLUMN IF NOT EXISTS "gueltig_bis" text;--> statement-breakpoint
ALTER TABLE "memory_entries" ADD COLUMN IF NOT EXISTS "ersetzt_am" text;--> statement-breakpoint
ALTER TABLE "memory_entries" ADD COLUMN IF NOT EXISTS "ersetzt_durch" uuid;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "memory_entries" ADD CONSTRAINT "memory_entries_ersetzt_durch_fk" FOREIGN KEY ("ersetzt_durch") REFERENCES "public"."memory_entries"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "memory_entries_ersetzt_durch_idx" ON "memory_entries" USING btree ("ersetzt_durch") WHERE "ersetzt_durch" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "athlete_profiles" ADD COLUMN IF NOT EXISTS "text_vorlieben" jsonb;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "messwerte" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "datum" text NOT NULL,
  "groesse" text NOT NULL,
  "wert" double precision NOT NULL,
  "einheit" text DEFAULT '' NOT NULL,
  "quelle" text DEFAULT 'gespraech' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "messwerte" ADD CONSTRAINT "messwerte_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "messwerte_user_groesse_datum" ON "messwerte" USING btree ("user_id","groesse","datum");--> statement-breakpoint
-- ── RLS wie in 0075_rls_riegel ───────────────────────────────────────────────
DO $$
DECLARE
  r text;
BEGIN
  ALTER TABLE "messwerte" ENABLE ROW LEVEL SECURITY;
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON TABLE "messwerte" FROM %I', r);
    END IF;
  END LOOP;
END $$;
