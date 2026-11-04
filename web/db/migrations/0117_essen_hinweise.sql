-- Wann der Coach Essen und Trinken von sich aus anspricht (01.11.2026, Auswahl
-- auf /coach, lib/essensvorschlag.ts): "aus", "morgens" oder "zaehlt". Anlass:
-- Fynn wollte die Essensvorschlaege "anschaltbar und abschaltbar" haben, "oder
-- auch nur teils (nur in der morgennachricht)". Der Default ist das Verhalten
-- vom 30.10. — jedes bestehende Konto bleibt, wie es ist.
--
-- Nur HINZUFUEGEN — also zuerst gegen Produktion, dann der Code. Von Hand
-- geschrieben wie 0112–0116 (der Snapshot liegt hinter dem Schema).
ALTER TABLE "athlete_profiles" ADD COLUMN IF NOT EXISTS "essen_hinweise" text DEFAULT 'zaehlt' NOT NULL;
