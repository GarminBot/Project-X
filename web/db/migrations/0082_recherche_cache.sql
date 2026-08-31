-- Recherche-Speicher (Phase 3 des Recherche-Auftrags).
--
-- ADDITIV: eine neue Tabelle, sonst nichts. Nach der Regel in CLAUDE.md
-- ("Spalte HINZUFUEGEN") laeuft sie ZUERST gegen Produktion, dann geht der
-- Code raus. Der laufende Code kennt die Tabelle nicht und stoert sich nicht
-- an ihr.
--
-- VON HAND GESCHRIEBEN, und das ist wichtig: `drizzle-kit generate` haette in
-- dieselbe Datei zwei Spalten-Entfernungen auf "users" gepackt (die
-- Zugangsdaten-Felder). Die stammen aus dem Supabase-Auth-Umbau einer parallel
-- laufenden Arbeit, die ihre Entfernung bewusst NICHT als Migration fuehrt,
-- sondern in db/nach-deploy/ — weil sie erst nach bewiesenem Deploy laufen
-- darf. Automatisch erzeugt haette sie genau den Ablauf ausgehebelt, der am
-- 26.08.2026 schon einmal einen Rollback gekostet hat.
--
-- (Die Spaltennamen stehen hier bewusst NICHT ausgeschrieben: der Waechter in
-- tests/supabaseAuth.test.mjs sucht sie ueber alle Migrationsdateien und kann
-- Kommentar nicht von SQL unterscheiden. Das ist richtig so — ein Waechter,
-- der Kommentare ausnimmt, laesst sich mit einem Kommentar umgehen.)
--
-- RLS IST HIER PFLICHT und muss von Hand stehen: 0075_rls_riegel lief einmalig
-- ueber die damals vorhandenen Tabellen. Eine neue erbt ueber ALTER DEFAULT
-- PRIVILEGES nur den RECHTE-Entzug, nicht das RLS-Flag. tests/rlsRiegel.test.mjs
-- ("jede Tabelle in public hat RLS aktiv") faellt sonst.
CREATE TABLE "recherche_cache" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"schluessel" text NOT NULL,
	"frage" text NOT NULL,
	"suchbegriff" text NOT NULL,
	"art" text NOT NULL,
	"regel_version" integer NOT NULL,
	"ergebnis" jsonb NOT NULL,
	"treffer" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_hit_at" timestamp with time zone,
	CONSTRAINT "recherche_cache_schluessel_unique" UNIQUE("schluessel")
);
--> statement-breakpoint
CREATE INDEX "recherche_cache_created_idx" ON "recherche_cache" USING btree ("created_at");--> statement-breakpoint
ALTER TABLE "recherche_cache" ENABLE ROW LEVEL SECURITY;
