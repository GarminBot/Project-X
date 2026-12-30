-- Das Aenderungsprotokoll des Plans (Auftrag «Stabilisierung nach Audit», 22.12.2026).
--
-- Jede Aenderung an einer geplanten Einheit bekommt eine Zeile: Quelle, Stufe in der Rangfolge,
-- Grund, vorher und nachher (lib/planProtokoll.ts). gemeldet_am ist leer, solange der Athlet von
-- einer Aenderung, die ohne ihn geschah, noch nichts weiss (lib/planMeldung.ts).
--
-- Nur HINZUFUEGEN — also zuerst gegen Produktion, dann der Code. Fehlt die Tabelle, laeuft der
-- Plan weiter und nur das Protokoll fehlt. Von Hand geschrieben wie 0112-0127 (der Snapshot liegt
-- hinter dem Schema). Das when liegt nach dem von 0127 (1797963310101); am 23.12.2026 wartete auf
-- keinem Zweig eine andere Migration.
CREATE TABLE IF NOT EXISTS "plan_aenderungen" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "quelle" text NOT NULL,
  "stufe" integer NOT NULL,
  "grund" text NOT NULL,
  "konflikt" text,
  "art" text NOT NULL,
  "datum" text NOT NULL,
  "slot" text NOT NULL,
  "vorher" jsonb,
  "nachher" jsonb,
  "gemeldet_am" timestamp with time zone
);--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "plan_aenderungen" ADD CONSTRAINT "plan_aenderungen_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "plan_aenderungen_datum" ON "plan_aenderungen" USING btree ("user_id","datum");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "plan_aenderungen_offen" ON "plan_aenderungen" USING btree ("user_id") WHERE "gemeldet_am" IS NULL;--> statement-breakpoint
-- ── RLS wie in 0075_rls_riegel ───────────────────────────────────────────────
DO $$
DECLARE
  r text;
BEGIN
  ALTER TABLE "plan_aenderungen" ENABLE ROW LEVEL SECURITY;
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON TABLE "plan_aenderungen" FROM %I', r);
    END IF;
  END LOOP;
END $$;
