-- Gemeldete Beschwerden (15.11.2026, lib/beschwerden.ts).
--
-- athlete_profiles.beschwerden: Schmerz, Verletzung oder ein Warnzeichen, das der
-- Athlet dem Coach meldet, als Struktur mit Stufe und betroffenen Sportarten
-- (jsonb, Beschwerde[]). Bis dahin stand eine Verletzung nur als Notiz im
-- Gedaechtnis, und der Plan lief weiter, als gaebe es sie nicht.
--
-- Nur HINZUFUEGEN, ohne Default und nullable — also zuerst gegen Produktion, dann
-- der Code. Von Hand geschrieben wie 0112-0120 (der Snapshot liegt hinter dem Schema).
ALTER TABLE "athlete_profiles" ADD COLUMN IF NOT EXISTS "beschwerden" jsonb;
