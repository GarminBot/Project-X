-- Der Eingang fuer Garmins Pushes (22.12.2026, offizielle Garmin-Anbindung).
--
-- Garmin schickt Daten nur EINMAL von selbst und wiederholt bloss, wenn wir nicht mit
-- 200 antworten. Die Antwort muss vor der Verarbeitung raus. Ohne eine Ablage dazwischen
-- waere jede Einheit weg, deren Verarbeitung scheitert (Deploy mittendrin, Datenbank kurz
-- weg) — nachholen koennen wir sie nicht, der offizielle Weg kennt keinen Abruf.
--
-- Eine Zeile wird geloescht, sobald sie verarbeitet ist (lib/garminPush.ts); was nicht
-- verarbeitet werden kann, faellt nach 14 Tagen weg. `datei` haelt die Aufzeichnung
-- (FIT), weil Garmin jede nur ein einziges Mal herausgibt.
--
-- Nur HINZUFUEGEN — also zuerst gegen Produktion, dann der Code. Von Hand geschrieben wie
-- 0112-0126 (der Snapshot liegt hinter dem Schema). Das when liegt nach dem von 0126
-- (1796850975943); am 22.12. wartete auf keinem Zweig eine andere Migration.
CREATE TABLE IF NOT EXISTS "garmin_push_eingang" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "art" text NOT NULL,
  "inhalt" jsonb NOT NULL,
  "kennung" text,
  "datei" bytea,
  "empfangen_am" timestamp with time zone DEFAULT now() NOT NULL,
  "versuche" integer DEFAULT 0 NOT NULL,
  "naechster_versuch_am" timestamp with time zone DEFAULT now() NOT NULL,
  "beansprucht_am" timestamp with time zone,
  "fehler" text
);--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "garmin_push_eingang" ADD CONSTRAINT "garmin_push_eingang_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "garmin_push_eingang_offen" ON "garmin_push_eingang" USING btree ("user_id","naechster_versuch_am");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "garmin_push_eingang_alter" ON "garmin_push_eingang" USING btree ("empfangen_am");--> statement-breakpoint
-- ── RLS wie in 0075_rls_riegel ───────────────────────────────────────────────
DO $$
DECLARE
  r text;
BEGIN
  ALTER TABLE "garmin_push_eingang" ENABLE ROW LEVEL SECURITY;
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON TABLE "garmin_push_eingang" FROM %I', r);
    END IF;
  END LOOP;
END $$;
