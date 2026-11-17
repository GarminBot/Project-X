-- Zwei Spalten fuer Etappe 6 des Framework-Deltas vom 14.11.2026 (17.11.2026).
--
-- activities.gesamt_min: Stravas elapsed_time in Minuten. duration_min bleibt die
-- Bewegungszeit (moving_time). Der Wochenumfang zaehlt Stopps bis zu einem Viertel der
-- Bewegungszeit mit (lib/wochenumfang.ts umfangsMinuten): die Planzeile meint die ganze
-- Dauer, und mit der reinen Bewegungszeit sank der Plan eines Stadtfahrers Woche fuer
-- Woche (Pruefer-Befund zu Etappe 2).
--
-- athlete_profiles.plan_phase_woche: der Montag der Woche, die das Phasen-Label des
-- letzten gelungenen Neuaufbaus meint (seine erste ganze Woche). Daran pruefen /plan, das
-- Edit-Werkzeug und das Netz eine "Entlastungswoche" wie der Neuaufbau.
--
-- Nur HINZUFUEGEN, beide ohne Default und nullable — also zuerst gegen Produktion, dann
-- der Code. Von Hand geschrieben wie 0112-0122 (der Snapshot liegt hinter dem Schema).
-- Nummer 0124, weil 0123 auf dem MCP-Zweig wartet; das when liegt vor dessen when.
ALTER TABLE "activities" ADD COLUMN IF NOT EXISTS "gesamt_min" integer;
ALTER TABLE "athlete_profiles" ADD COLUMN IF NOT EXISTS "plan_phase_woche" text;
