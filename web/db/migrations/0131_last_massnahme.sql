-- Die laufende Massnahme aus der Lastpruefung (R-128, lib/massnahmeHorizont.ts).
--
-- Schlaegt die Ueberlastungs-Pruefung an, nimmt der Code EINMAL Umfang heraus, und das gilt sieben
-- Tage. Ohne diesen Stand fiele die Kuerzung jeden Tag neu an, solange die Werte auffaellig sind.
-- {am, bis, grund, was}; NULL heisst: noch nie. Nur HINZUFUEGEN — also zuerst gegen Produktion, dann
-- der Code: getAthleteProfile waehlt die Spalte aus. Von Hand geschrieben wie 0112-0130; das when
-- liegt nach dem von 0130 (1798058400000), und am 25.12.2026 wartete auf keinem Zweig eine andere 0131.
ALTER TABLE "athlete_profiles" ADD COLUMN IF NOT EXISTS "last_massnahme" jsonb;
