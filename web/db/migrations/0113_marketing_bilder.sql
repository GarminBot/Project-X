-- Marketing-Zentrale: Folien, die eine Claude-Code-Routine selbst gestaltet
-- (lib/marketing/arbeiter.ts), und ein eindeutiger Index fuer laufende Abo-Laeufe. Nur HINZUFUEGEN — also zuerst gegen
-- Produktion, dann der Code. Von Hand geschrieben wie 0112 (der Snapshot liegt
-- hinter dem Schema).
CREATE TABLE IF NOT EXISTS "marketing_bilder" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lauf_id" uuid,
	"rolle" text NOT NULL,
	"format" text NOT NULL,
	"png" bytea NOT NULL,
	"bytes" integer NOT NULL,
	"sha256" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
DO $$
BEGIN
  ALTER TABLE "marketing_bilder" ADD CONSTRAINT "marketing_bilder_lauf_id_marketing_laeufe_id_fk" FOREIGN KEY ("lauf_id") REFERENCES "public"."marketing_laeufe"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "marketing_bilder_zeit" ON "marketing_bilder" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "marketing_bilder_lauf" ON "marketing_bilder" USING btree ("lauf_id");--> statement-breakpoint
-- Hoechstens EIN laufender Abo-Lauf je Rolle — zwei gleichzeitige Starts einer
-- Routine legen sonst zwei an (lib/marketing/arbeiter.ts starteLauf).
CREATE UNIQUE INDEX IF NOT EXISTS "marketing_laeufe_abo_einer" ON "marketing_laeufe" USING btree ("rolle") WHERE "anlass" = 'abo' AND "status" = 'laeuft';--> statement-breakpoint
-- ── RLS wie in 0075_rls_riegel ───────────────────────────────────────────────
DO $$
DECLARE
  r text;
BEGIN
  EXECUTE 'ALTER TABLE "marketing_bilder" ENABLE ROW LEVEL SECURITY';
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON TABLE "marketing_bilder" FROM %I', r);
    END IF;
  END LOOP;
END $$;
