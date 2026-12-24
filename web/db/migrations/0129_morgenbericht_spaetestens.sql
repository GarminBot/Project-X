-- Spaetester Zeitpunkt des Morgenberichts je Athlet (Auftrag «Gespraech und Glaubwuerdigkeit», R-143).
--
-- HH:MM in seiner Zeitzone; NULL heisst wie bisher (lib/engines/wake.ts: kurz vor Fensterende,
-- bei einer Wunschzeit bis 08:00 ist das 11:00). Nur HINZUFUEGEN — also zuerst gegen Produktion,
-- dann der Code: das Profil liest alle Spalten. Von Hand geschrieben wie 0112-0128; das when liegt
-- nach dem von 0128 (1798038172810), und am 23.12.2026 wartete auf keinem Zweig eine andere 0129.
ALTER TABLE "athlete_profiles" ADD COLUMN IF NOT EXISTS "morning_briefing_latest" text;
