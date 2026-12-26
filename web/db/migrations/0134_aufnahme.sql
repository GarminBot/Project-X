-- Die Aufnahme neuer Athleten (lib/aufnahme.ts, lib/kalibrierung.ts, Phase 3).
--
-- Die Antworten der Einrichtung, die sonst nirgends hingehoeren (Rolle der Zweitsportart, Trainer ja
-- oder nein, Beschwerden der letzten sechs Monate als ja/nein ohne Text, erfragter Umfang), dazu seit
-- wann das Konto unter die Aufnahme faellt (`ab`), was nachgefragt wurde und was in der Kalibrierphase
-- schon geschah. NULL oder ohne `ab` heisst: eingerichtet, bevor es das gab. Solche Konten verlieren
-- keinen Plan und bekommen keine neuen Fragen.
-- Nur HINZUFUEGEN — also zuerst gegen Produktion, dann der Code: getAthleteProfile waehlt die Spalte
-- aus. Von Hand geschrieben wie 0112-0133; das when liegt nach dem von 0133 (1798069200000).
ALTER TABLE "athlete_profiles" ADD COLUMN IF NOT EXISTS "aufnahme" jsonb;
