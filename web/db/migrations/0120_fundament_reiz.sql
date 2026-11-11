-- Fundamentphase und Mindestdosis (11.11.2026, lib/fundament.ts und lib/reiz.ts,
-- Fynns Trainingsdokument 11.4 und 4.2 Punkt 4).
--
-- planned_workouts.arbeit_min: die echte Arbeitszeit einer harten Einheit im
-- Zielband, Pausen nicht mitgezaehlt. Daran haengt, ob sie als Reiz zaehlt
-- (Schwelle ab 15, VO2max ab 12 Minuten).
-- athlete_profiles.fundament: die Vorsichtsphase eines Einsteigers oder
-- Wiedereinsteigers mit Anfang, Verlaengerungen und Ende (jsonb, FundamentEintrag).
--
-- Nur HINZUFUEGEN, beide Spalten ohne Default und nullable — also zuerst gegen
-- Produktion, dann der Code. Von Hand geschrieben wie 0112-0119 (der Snapshot
-- liegt hinter dem Schema).
ALTER TABLE "planned_workouts" ADD COLUMN IF NOT EXISTS "arbeit_min" integer;
ALTER TABLE "athlete_profiles" ADD COLUMN IF NOT EXISTS "fundament" jsonb;
