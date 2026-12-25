-- Der Langzeitwert fuer Ruhepuls und HRV (R-129, lib/langzeitBasis.ts).
--
-- Neben der Norm der letzten 60 Tage, die mitwandert, der beste Vier-Wochen-Schnitt des letzten halben
-- Jahres als fester Bezug, dazu die eine Nachricht, die deswegen hinausging.
-- {am, ruhepuls: {jetzt, basis}, hrv: {jetzt, basis}, gemeldet: {am, …}}; NULL heisst: nie gerechnet.
-- Nur HINZUFUEGEN — also zuerst gegen Produktion, dann der Code: getAthleteProfile waehlt die Spalte
-- aus. Von Hand geschrieben wie 0112-0131; das when liegt nach dem von 0131 (1798062000000), und am
-- 25.12.2026 wartete auf keinem Zweig eine andere 0132.
ALTER TABLE "athlete_profiles" ADD COLUMN IF NOT EXISTS "langzeit_basis" jsonb;
