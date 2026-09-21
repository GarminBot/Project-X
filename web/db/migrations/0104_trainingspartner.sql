-- Trainingspartner und Runclubs (AUFTRAG-TRAININGSPARTNER.md).
--
-- Von Hand geschrieben, nicht ueber drizzle-kit generate: parallel laufende
-- Worktrees belegen Nummern, die generate nicht kennt — es hat in diesem
-- Projekt schon einmal einen Drop vorgeschlagen (05.09.2026).
--
-- Rein additiv: neun neue Tabellen, keine Spalte faellt weg, keine wird enger.
-- Damit gilt die einfache Richtung der Migrationsregel — ZUERST gegen
-- Produktion, dann Code.
--
-- Keine Gesundheitsdaten: die Partner-Tabellen tragen ausschliesslich
-- Termindaten (Datum, Uhrzeit, Dauer, Typ, Status). Die Verabredung wird
-- NICHT in die Plaene der beiden kopiert, sondern pro Tag aufgeloest (Weg A wie
-- bei Wettkaempfen, lib/plan.ts ladePlanSicht).

-- ── Trainingspartner ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "trainingspartner" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"a_id" uuid NOT NULL,
	"b_id" uuid NOT NULL,
	"eingeladen_von" uuid NOT NULL,
	"seit" timestamp with time zone DEFAULT now() NOT NULL,
	"beendet_am" timestamp with time zone,
	"beendet_von" uuid,
	CONSTRAINT "trainingspartner_paar" UNIQUE("a_id","b_id")
);--> statement-breakpoint
ALTER TABLE "trainingspartner" ADD CONSTRAINT "trainingspartner_a_id_users_id_fk" FOREIGN KEY ("a_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trainingspartner" ADD CONSTRAINT "trainingspartner_b_id_users_id_fk" FOREIGN KEY ("b_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trainingspartner" ADD CONSTRAINT "trainingspartner_eingeladen_von_users_id_fk" FOREIGN KEY ("eingeladen_von") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trainingspartner" ADD CONSTRAINT "trainingspartner_beendet_von_users_id_fk" FOREIGN KEY ("beendet_von") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "trainingspartner_a_idx" ON "trainingspartner" USING btree ("a_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "trainingspartner_b_idx" ON "trainingspartner" USING btree ("b_id");--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "partner_verfuegbarkeit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"partnerschaft_id" uuid,
	"weekdays" jsonb NOT NULL,
	"start_time" text,
	"end_time" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "partner_verfuegbarkeit" ADD CONSTRAINT "partner_verfuegbarkeit_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_verfuegbarkeit" ADD CONSTRAINT "partner_verfuegbarkeit_partnerschaft_id_trainingspartner_id_fk" FOREIGN KEY ("partnerschaft_id") REFERENCES "public"."trainingspartner"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "partner_verfuegbarkeit_user_idx" ON "partner_verfuegbarkeit" USING btree ("user_id");--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "partner_verabredungen" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"partnerschaft_id" uuid NOT NULL,
	"datum" text,
	"weekdays" jsonb,
	"regel_id" uuid,
	"start_time" text,
	"dauer_min" integer,
	"typ" text DEFAULT 'locker' NOT NULL,
	"status" text,
	"status_von" uuid,
	"erstellt_von" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "partner_verabredungen" ADD CONSTRAINT "partner_verabredungen_partnerschaft_id_trainingspartner_id_fk" FOREIGN KEY ("partnerschaft_id") REFERENCES "public"."trainingspartner"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_verabredungen" ADD CONSTRAINT "partner_verabredungen_regel_id_partner_verabredungen_id_fk" FOREIGN KEY ("regel_id") REFERENCES "public"."partner_verabredungen"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_verabredungen" ADD CONSTRAINT "partner_verabredungen_status_von_users_id_fk" FOREIGN KEY ("status_von") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_verabredungen" ADD CONSTRAINT "partner_verabredungen_erstellt_von_users_id_fk" FOREIGN KEY ("erstellt_von") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "partner_verabredungen_partnerschaft_idx" ON "partner_verabredungen" USING btree ("partnerschaft_id");--> statement-breakpoint

-- ── Runclubs ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "runclubs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"beschreibung" text DEFAULT '' NOT NULL,
	"ort" text DEFAULT '' NOT NULL,
	"treffpunkt" text DEFAULT '' NOT NULL,
	"link" text,
	"sport" text DEFAULT 'laufsport' NOT NULL,
	"aktiv" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "runclub_bilder" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"runclub_id" uuid NOT NULL,
	"mime" text NOT NULL,
	"daten" bytea NOT NULL,
	"breite" integer,
	"hoehe" integer,
	"sortierung" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "runclub_bilder" ADD CONSTRAINT "runclub_bilder_runclub_id_runclubs_id_fk" FOREIGN KEY ("runclub_id") REFERENCES "public"."runclubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "runclub_bilder_club_idx" ON "runclub_bilder" USING btree ("runclub_id");--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "runclub_laeufe" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"runclub_id" uuid NOT NULL,
	"titel" text NOT NULL,
	"beschreibung" text DEFAULT '' NOT NULL,
	"datum" text,
	"weekdays" jsonb,
	"regel_id" uuid,
	"entfaellt" boolean DEFAULT false NOT NULL,
	"start_time" text,
	"dauer_min" integer,
	"typ" text DEFAULT 'locker' NOT NULL,
	"treffpunkt" text,
	"distanz_km" real,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "runclub_laeufe" ADD CONSTRAINT "runclub_laeufe_runclub_id_runclubs_id_fk" FOREIGN KEY ("runclub_id") REFERENCES "public"."runclubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "runclub_laeufe" ADD CONSTRAINT "runclub_laeufe_regel_id_runclub_laeufe_id_fk" FOREIGN KEY ("regel_id") REFERENCES "public"."runclub_laeufe"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "runclub_laeufe_club_idx" ON "runclub_laeufe" USING btree ("runclub_id");--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "runclub_mitglieder" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"runclub_id" uuid NOT NULL,
	"seit" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "runclub_mitglieder_einmal" UNIQUE("user_id","runclub_id")
);--> statement-breakpoint
ALTER TABLE "runclub_mitglieder" ADD CONSTRAINT "runclub_mitglieder_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "runclub_mitglieder" ADD CONSTRAINT "runclub_mitglieder_runclub_id_runclubs_id_fk" FOREIGN KEY ("runclub_id") REFERENCES "public"."runclubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "runclub_teilnahmen" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"lauf_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "runclub_teilnahmen_einmal" UNIQUE("user_id","lauf_id")
);--> statement-breakpoint
ALTER TABLE "runclub_teilnahmen" ADD CONSTRAINT "runclub_teilnahmen_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "runclub_teilnahmen" ADD CONSTRAINT "runclub_teilnahmen_lauf_id_runclub_laeufe_id_fk" FOREIGN KEY ("lauf_id") REFERENCES "public"."runclub_laeufe"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "runclub_absagen" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"lauf_id" uuid NOT NULL,
	"datum" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "runclub_absagen_einmal" UNIQUE("user_id","lauf_id","datum")
);--> statement-breakpoint
ALTER TABLE "runclub_absagen" ADD CONSTRAINT "runclub_absagen_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "runclub_absagen" ADD CONSTRAINT "runclub_absagen_lauf_id_runclub_laeufe_id_fk" FOREIGN KEY ("lauf_id") REFERENCES "public"."runclub_laeufe"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint

-- ── RLS wie in 0075_rls_riegel ───────────────────────────────────────────────
-- Jede neue Tabelle wird verriegelt, und anon/authenticated bekommen KEINE
-- Rechte. RLS allein reicht nicht — TRUNCATE unterliegt der Policy-Pruefung
-- nicht, deshalb der ausdrueckliche Entzug. Bedingt, weil die LOKALE
-- Datenbank die Supabase-Rollen nicht kennt (ein unbedingtes REVOKE liesse
-- die Migration dort scheitern).
DO $$
DECLARE
  t text;
  r text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'trainingspartner', 'partner_verfuegbarkeit', 'partner_verabredungen',
    'runclubs', 'runclub_bilder', 'runclub_laeufe', 'runclub_mitglieder', 'runclub_teilnahmen', 'runclub_absagen'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
        EXECUTE format('REVOKE ALL ON TABLE %I FROM %I', t, r);
      END IF;
    END LOOP;
  END LOOP;
END $$;
