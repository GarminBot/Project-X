-- Wann zuletzt EINE Woche umgeplant wurde (lib/umplanung.ts, lib/umplanungAblauf.ts).
--
-- Getrennt von plan_last_regenerated_at, dem Stand des letzten vollen Neuaufbaus: die kleine Umplanung
-- sieht nur die laufende Woche und darf einen wartenden Neuaufbau nicht als erledigt erscheinen lassen.
-- NULL heisst: noch nie.
-- Nur HINZUFUEGEN — also zuerst gegen Produktion, dann der Code: getAthleteProfile waehlt die Spalte
-- aus. Von Hand geschrieben wie 0112-0134; das when liegt nach dem von 0134 (1798072800000).
ALTER TABLE "athlete_profiles" ADD COLUMN IF NOT EXISTS "plan_umgeplant_am" timestamp with time zone;
