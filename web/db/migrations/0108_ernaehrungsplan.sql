-- Wochen-Ernaehrungsplan (23.09.2026, lib/essplan.ts).
--
-- NUMMER UND `when`: 0108, obwohl auf main die letzte 0106 ist. 0107 ist im
-- Worktree hoehenmeter reserviert (0107_wettkampf_eckdaten, when 1790189820793,
-- am 24.09. weder auf main noch in Produktion). Der Migrator wendet nur an, was
-- JUENGER ist als die zuletzt angewendete Migration — deshalb liegt das `when`
-- dieser Datei (1790189800793) bewusst ZWISCHEN 0106 (1790189790793) und 0107:
-- geht diese zuerst in Produktion, bleibt 0107 juenger und wird danach normal
-- angewendet. Dieselbe Ueberlegung wie im Kopf von 0106. Die Nummer ist nur
-- der Dateiname; die Reihenfolge entscheidet das `when`.
--
-- Von Hand geschrieben wie 0104/0105: parallel laufende Worktrees belegen
-- Nummern, die drizzle-kit generate nicht kennt.
--
-- Rein additiv: drei neue Spalten im Profil, eine neue Tabelle, nichts faellt
-- weg und nichts wird enger. Damit gilt die einfache Richtung der
-- Migrationsregel — ZUERST gegen Produktion, dann Code (getAthleteProfile
-- selektiert jede Schema-Spalte; ohne die Spalten waere jede Seite ein 42703).
--
--   essplan_versandtag    "Mo" … "So", "aus" oder NULL (= nie gefragt)
--   ernaehrung_vorlieben  Ernaehrungsform, Allergien, Abneigungen, Budget, Kochzeit
--   essplan_spur          was der letzte Lauf getan hat, wann das Angebot kam
ALTER TABLE "athlete_profiles" ADD COLUMN IF NOT EXISTS "essplan_versandtag" text;--> statement-breakpoint
ALTER TABLE "athlete_profiles" ADD COLUMN IF NOT EXISTS "ernaehrung_vorlieben" jsonb;--> statement-breakpoint
ALTER TABLE "athlete_profiles" ADD COLUMN IF NOT EXISTS "essplan_spur" jsonb;--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "ernaehrungsplaene" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"start_datum" text NOT NULL,
	"inhalt" jsonb NOT NULL,
	"grundlage" jsonb NOT NULL,
	"quelle" text NOT NULL,
	"anweisung" text,
	"erstellt_am" timestamp with time zone DEFAULT now() NOT NULL,
	"geaendert_am" timestamp with time zone,
	CONSTRAINT "ernaehrungsplaene_einmal" UNIQUE("user_id","start_datum")
);--> statement-breakpoint
DO $$
BEGIN
  ALTER TABLE "ernaehrungsplaene" ADD CONSTRAINT "ernaehrungsplaene_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint

-- ── RLS wie in 0075_rls_riegel ───────────────────────────────────────────────
-- Verriegelt, und anon/authenticated bekommen KEINE Rechte (TRUNCATE unterliegt
-- der Policy-Pruefung nicht). Bedingt, weil die LOKALE Datenbank die
-- Supabase-Rollen nicht kennt.
DO $$
DECLARE
  r text;
BEGIN
  ALTER TABLE "ernaehrungsplaene" ENABLE ROW LEVEL SECURITY;
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON TABLE %I FROM %I', 'ernaehrungsplaene', r);
    END IF;
  END LOOP;
END $$;
