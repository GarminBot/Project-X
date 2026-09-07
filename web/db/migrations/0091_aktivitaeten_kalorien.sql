ALTER TABLE "activities" ADD COLUMN "calories" integer;--> statement-breakpoint
-- Altbestand: Garmins Detailabruf traegt die Kalorien seit dem 03.08.2026 im
-- jsonb (garmin_detail.kalorien). Die neue Spalte ist die EINE Stelle fuer
-- alle Quellen (siehe db/schema.ts) — ohne den Nachtrag rechnete jeder
-- Garmin-Athlet bis zum naechsten Detailabruf weiter ueber das jsonb, und die
-- Spalte behauptete "kein Wert", obwohl einer da war.
UPDATE "activities"
SET "calories" = round(("garmin_detail"->>'kalorien')::numeric)::integer
WHERE "calories" IS NULL
  AND "garmin_detail" IS NOT NULL
  AND jsonb_typeof("garmin_detail"->'kalorien') = 'number'
  AND ("garmin_detail"->>'kalorien')::numeric BETWEEN 1 AND 20000;
