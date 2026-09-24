-- Uebungsvideos, gemeinsam gewaehlt (24.09.2026, lib/uebungVideoWahl.ts).
--
-- Gemeldet: beim Nordic Hamstring Curl kam ein Rugby-Video. Ein Athlet soll
-- ein unpassendes Video sperren und ein neues waehlen koennen — und das gilt
-- danach fuer ALLE bei dieser Uebung. Was angesehen und nicht ersetzt wird,
-- gilt mit der Zeit als geprueft.
--
-- NUMMER UND `when`: 0109, `when` 1790189840793 — nach 0107 (…820793), dem
-- juengsten angewendeten. Am 24.09. geprueft: kein Worktree unter
-- ~/dev/aicoach hat eine wartende Migration nach 0108.
--
-- Von Hand geschrieben wie 0104-0108. Rein additiv: zwei neue Tabellen, nichts
-- faellt weg. Also ZUERST gegen Produktion, dann Code (/plan liest die
-- Tabellen; der Lader faellt bei einem Fehler zwar auf die Liste zurueck, aber
-- darauf verlassen wir uns nicht).
--
--   uebung_videos          je Uebung und Video eine Zeile, OHNE Personenbezug:
--                          gewaehlt_am (juengste Wahl gewinnt), gesperrt_am
--                          (zeigt es niemandem mehr) — die Sperre ueberlebt
--                          jede Kontoloeschung
--   uebung_video_urteile   je Athlet, Uebung, Video und Urteil hoechstens eine
--                          Zeile: "gesehen", "abgelehnt", "gewaehlt"; geht mit
--                          dem Konto (CASCADE)

CREATE TABLE IF NOT EXISTS "uebung_videos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"schluessel" text NOT NULL,
	"video_id" text NOT NULL,
	"titel" text NOT NULL,
	"kanal" text DEFAULT '' NOT NULL,
	"gewaehlt_am" timestamp with time zone,
	"gesperrt_am" timestamp with time zone,
	"sperr_grund" text,
	"erstellt_am" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uebung_videos_einmal" UNIQUE("schluessel","video_id")
);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "uebung_video_urteile" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"schluessel" text NOT NULL,
	"video_id" text NOT NULL,
	"urteil" text NOT NULL,
	"grund" text,
	"erstellt_am" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uebung_video_urteile_einmal" UNIQUE("user_id","schluessel","video_id","urteil")
);--> statement-breakpoint
DO $$
BEGIN
  ALTER TABLE "uebung_video_urteile" ADD CONSTRAINT "uebung_video_urteile_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "uebung_video_urteile_schluessel_idx" ON "uebung_video_urteile" USING btree ("schluessel");--> statement-breakpoint

-- ── RLS wie in 0075_rls_riegel ───────────────────────────────────────────────
-- Verriegelt, und anon/authenticated bekommen KEINE Rechte (TRUNCATE unterliegt
-- der Policy-Pruefung nicht). Bedingt, weil die LOKALE Datenbank die
-- Supabase-Rollen nicht kennt.
DO $$
DECLARE
  t text;
  r text;
BEGIN
  FOREACH t IN ARRAY ARRAY['uebung_videos', 'uebung_video_urteile'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE ALL ON TABLE %I FROM %I', t, r);
      END IF;
    END LOOP;
  END LOOP;
END $$;
