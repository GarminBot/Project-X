-- Drei Spalten fuer die Restpunkte des Framework-Deltas vom 14.11.2026 (17.11.2026).
--
-- athlete_profiles.erholung: die gelernte Erholungsfaehigkeit (lib/erholungsfaehigkeit.ts) —
-- wie schnell HRV und Ruhepuls nach harten Tagen zur eigenen Basis zurueckkehren.
-- Geschrieben von der Planpflege, gelesen von Pruef-Kontext und Coach-Kontext.
--
-- athlete_profiles.verfuegbarkeit: ob die Hauptsportart an einem Datum moeglich ist
-- (lib/verfuegbarkeit.ts), aus der Antwort auf die Rueckfrage vor einem Fahrtag oder vom
-- Werkzeug fuer die Einstellungen.
--
-- activities.leistungskurve: die Bestwerte einer Radeinheit ueber feste Dauern und der
-- Abfall nach 2 Stunden (lib/leistungskurve.ts), fuer das Limiter-Profil.
--
-- Nur HINZUFUEGEN, alle drei ohne Default und nullable — also zuerst gegen Produktion,
-- dann der Code. Von Hand geschrieben wie 0112-0124 (der Snapshot liegt hinter dem Schema).
-- Das when liegt nach dem von 0123_mcp (1794870734697), sonst ueberspraenge es der Migrator.
ALTER TABLE "athlete_profiles" ADD COLUMN IF NOT EXISTS "erholung" jsonb;
ALTER TABLE "athlete_profiles" ADD COLUMN IF NOT EXISTS "verfuegbarkeit" jsonb;
ALTER TABLE "activities" ADD COLUMN IF NOT EXISTS "leistungskurve" jsonb;
