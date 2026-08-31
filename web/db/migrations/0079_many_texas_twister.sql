ALTER TABLE "activities" ADD COLUMN "started_at" text;--> statement-breakpoint
-- Bestand uebernehmen: die Startzeit lag bisher NUR im Garmin-Detail-jsonb
-- (garmin_detail.startZeit) und nur fuer Garmin-Einheiten. Ohne diesen
-- Backfill braeuchte lib/plan.ts einen Rueckfall auf das jsonb-Feld — und
-- damit zwei Leser fuer denselben Fakt. So gibt es ab sofort genau einen.
--
-- In Produktion betrifft das 411 von 414 Garmin-Zeilen. Strava-Zeilen (391)
-- bleiben leer, bis sie das naechste Mal synchronisiert werden; das Feld ist
-- optional, ein leerer Wert verhaelt sich wie bisher.
UPDATE "activities"
SET "started_at" = "garmin_detail"->>'startZeit'
WHERE "started_at" IS NULL AND "garmin_detail"->>'startZeit' IS NOT NULL;
