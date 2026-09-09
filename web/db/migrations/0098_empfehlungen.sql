-- Empfehlungsprogramm: die zwei Seiten einer Werbung, und die Buchfuehrung darueber.
--
-- Von Hand geschrieben, nicht ueber drizzle-kit generate: parallel laufende
-- Worktrees haben 0096 und 0097 belegt, und generate kennt sie nicht — es hat
-- in diesem Projekt schon einmal einen Drop vorgeschlagen (05.09.2026).
--
-- Rein additiv: keine Spalte faellt weg, keine wird enger. Damit gilt die
-- einfache Richtung der Migrationsregel — ZUERST gegen Produktion, dann Code.
ALTER TABLE "athlete_profiles" ADD COLUMN IF NOT EXISTS "probezeit_bonus_tage" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "athlete_profiles" ADD COLUMN IF NOT EXISTS "empfehlungs_guthaben_rappen" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "invite_codes" ADD COLUMN IF NOT EXISTS "art" text DEFAULT 'admin' NOT NULL;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "empfehlungen" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"werber_id" uuid,
	"geworbener_id" uuid,
	"code" text NOT NULL,
	"status" text DEFAULT 'offen' NOT NULL,
	"erste_zahlung_am" timestamp with time zone,
	"faellig_am" timestamp with time zone,
	"ausgeschuettet_am" timestamp with time zone,
	"betrag_rappen" integer DEFAULT 0 NOT NULL,
	"stripe_referenz" text,
	"grund" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "empfehlungen_geworbener" UNIQUE("geworbener_id")
);--> statement-breakpoint
ALTER TABLE "empfehlungen" ADD CONSTRAINT "empfehlungen_werber_id_users_id_fk" FOREIGN KEY ("werber_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "empfehlungen" ADD CONSTRAINT "empfehlungen_geworbener_id_users_id_fk" FOREIGN KEY ("geworbener_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "empfehlungen_werber" ON "empfehlungen" USING btree ("werber_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "empfehlungen_status" ON "empfehlungen" USING btree ("status");--> statement-breakpoint
-- RLS wie in 0075_rls_riegel: die Tabelle wird verriegelt, und anon/authenticated
-- bekommen KEINE Rechte. RLS allein reichte nicht — TRUNCATE unterliegt der
-- Policy-Pruefung nicht, deshalb der ausdrueckliche Entzug.
ALTER TABLE "empfehlungen" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Bedingt, weil die LOKALE Datenbank die Supabase-Rollen gar nicht kennt:
-- ein unbedingtes REVOKE laesst die Migration dort scheitern (gemessen), und
-- eine Migration, die nur gegen Produktion laeuft, ist keine.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON TABLE "empfehlungen" FROM anon';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL ON TABLE "empfehlungen" FROM authenticated';
  END IF;
END $$;
