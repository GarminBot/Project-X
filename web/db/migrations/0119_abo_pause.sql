-- Die Pause des Abos (03.11.2026, lib/aboPause.ts): von wann bis wann der
-- Coach ruht. Anlass: Fynn wollte ein Abo „pausieren können, zum Beispiel
-- über den Winter“ — in der Pause synchronisiert die App weiter, aber kein
-- Modellaufruf kostet Geld. Die Wahrheit steht als Metadatum an der
-- Stripe-Subscription (pause_ab, pause_bis); hier liegt die Kopie, die der
-- Webhook schreibt und die Gates ohne Stripe-Aufruf lesen.
--
-- Nur HINZUFUEGEN, beide Spalten ohne Default und nullable — also zuerst gegen
-- Produktion, dann der Code. Von Hand geschrieben wie 0112–0118 (der Snapshot
-- liegt hinter dem Schema).
ALTER TABLE "athlete_profiles" ADD COLUMN IF NOT EXISTS "abo_pause_ab" timestamp with time zone;
ALTER TABLE "athlete_profiles" ADD COLUMN IF NOT EXISTS "abo_pause_bis" timestamp with time zone;
