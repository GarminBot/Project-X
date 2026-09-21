-- Runclub ist kein Freund (Rueckmeldung des Betreibers, 21.09.2026): ein Club ist
-- eine INFORMATION fuer Laeufer und Coach. Der Beitritt bringt nichts in den
-- Plan; der Laeufer traegt sich pro Lauf ein — fuer eine ganze Regel ("jede
-- Woche") oder fuer einen einzelnen Tag.
--
-- Dafuer traegt runclub_teilnahmen ein Datum: '' = die ganze Regel bzw. der
-- Einzellauf, sonst der eine Tag einer Regel. Ein leerer Text statt NULL, damit
-- das Unique ueber alle drei Spalten auch ohne NULLS NOT DISTINCT greift.
--
-- Dazu die Felder, die einem Club-Profil gefehlt haben (Instagram, Kontakt,
-- Ansprechperson, Niveau/Tempogruppen, Kosten). Rein additiv: Migration ZUERST
-- gegen Produktion, dann Code — dieselbe Richtung wie 0104. In Produktion gibt
-- es noch keine Zeile in diesen Tabellen.
ALTER TABLE "runclub_teilnahmen" ADD COLUMN IF NOT EXISTS "datum" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "runclub_teilnahmen" DROP CONSTRAINT IF EXISTS "runclub_teilnahmen_einmal";--> statement-breakpoint
ALTER TABLE "runclub_teilnahmen" ADD CONSTRAINT "runclub_teilnahmen_einmal" UNIQUE("user_id","lauf_id","datum");--> statement-breakpoint
ALTER TABLE "runclubs" ADD COLUMN IF NOT EXISTS "instagram" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "runclubs" ADD COLUMN IF NOT EXISTS "kontakt" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "runclubs" ADD COLUMN IF NOT EXISTS "ansprechperson" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "runclubs" ADD COLUMN IF NOT EXISTS "niveau" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "runclubs" ADD COLUMN IF NOT EXISTS "kosten" text DEFAULT '' NOT NULL;
