-- Einwilligung und AGB mit Nachweis (24.09.2026, RELEASE-CHECKLISTE.md 6).
--
-- Die Datenschutzerklaerung behauptete eine Einwilligung in die Verarbeitung
-- von Gesundheitsdaten "mit dem Verbinden eines Geraets"; die App holte sie
-- nirgends ein und speicherte nichts. Die Registrierung fragte weder AGB noch
-- Alter ab, und das AGB-Haekchen an der Kasse wurde geprueft, aber nicht
-- gespeichert. Entschieden am 24.09.: EIN Schritt (/einwilligung) vor der
-- Einrichtung, auch fuer bestehende Konten, und Kunden in der EU werden
-- ausdruecklich angesprochen (Widerrufsrecht an der Kasse).
--
--   einwilligung_am       Gesundheitsdaten samt KI-Auswertung, AGB, Alter 16
--   einwilligung_fassung  welche Texte galten (Stand von AGB und Datenschutz)
--   kasse_bestaetigt_am   AGB und sofortiger Beginn beim Abschluss eines Abos
--   kasse_fassung         welche AGB galten
--
-- NUMMER UND `when`: 0110, `when` 1790189860793 — nach 0109 (…840793), der
-- juengsten angewendeten. Am 24.09. geprueft: kein Worktree unter
-- ~/dev/aicoach und kein Arbeitsbaum unter .claude/worktrees hat eine
-- wartende Migration nach 0109.
--
-- Von Hand geschrieben wie 0104-0109. Rein additiv, alle Spalten nullable
-- ohne Vorgabe: also ZUERST gegen Produktion, dann Code.

ALTER TABLE "athlete_profiles" ADD COLUMN IF NOT EXISTS "einwilligung_am" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "athlete_profiles" ADD COLUMN IF NOT EXISTS "einwilligung_fassung" text;--> statement-breakpoint
ALTER TABLE "athlete_profiles" ADD COLUMN IF NOT EXISTS "kasse_bestaetigt_am" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "athlete_profiles" ADD COLUMN IF NOT EXISTS "kasse_fassung" text;
