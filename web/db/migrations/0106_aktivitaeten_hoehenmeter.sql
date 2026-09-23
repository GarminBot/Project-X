-- Hoehenmeter je Einheit als EINE Spalte fuer alle Quellen
-- (AUFTRAG-STRECKE-UND-HOEHENMETER.md, Phase 1). Vorbild ist 0091 (Kalorien).
--
-- Strava lieferte `total_elevation_gain` in jeder Liste, die wir abrufen, und
-- der Wert wurde weggeworfen. In Produktion hatte am 23.09.2026 ein Athlet mit
-- reinem Strava-Konto 28 Laeufe und Wanderungen in 8 Wochen, alle ohne
-- Hoehenmeter — vor einem Trailrennen. Garmin, Apple Health und COROS tragen
-- den Wert im jsonb (garmin_detail.hoehenmeter); die Spalte ist ab jetzt die
-- Stelle, die alle Leser nehmen.
--
-- Rein additiv: Migration ZUERST gegen Produktion, dann Code.
--
-- ZUM `when` IM JOURNAL: bewusst 60 s VOR 0106_ernaehrungsplan aus dem
-- Worktree essplan (1790189850793), der am 23.09. noch nicht auf main und
-- nicht in Produktion war. Der Migrator wendet nur an, was juenger ist als die
-- zuletzt angewendete Migration. Diese hier geht zuerst in Produktion; laege
-- ihr Zeitstempel hinter dem von essplan, wuerde dessen Migration danach
-- lautlos uebersprungen.
ALTER TABLE "activities" ADD COLUMN IF NOT EXISTS "elevation_gain_m" integer;--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN IF NOT EXISTS "elevation_loss_m" integer;--> statement-breakpoint
-- Altbestand: was im jsonb steht, in die Spalte. Plausibel heisst 0 bis 9000 m
-- — dieselbe Grenze wie ELE_MAX in lib/gpx.ts; ein Messfehler darueber waere
-- ein Phantom-Berg in jeder Wochensumme.
UPDATE "activities"
SET "elevation_gain_m" = round(("garmin_detail"->>'hoehenmeter')::numeric)::integer
WHERE "elevation_gain_m" IS NULL
  AND "garmin_detail" IS NOT NULL
  AND jsonb_typeof("garmin_detail"->'hoehenmeter') = 'number'
  AND ("garmin_detail"->>'hoehenmeter')::numeric BETWEEN 0 AND 9000;
