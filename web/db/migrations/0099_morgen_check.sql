-- R-59 / Abschnitt 5.8: die vier subjektiven Kurz-Items des Morgenberichts.
-- Rein additiv. IF NOT EXISTS, siehe db/migrations-Kommentar im Commit.
ALTER TABLE "health_metrics" ADD COLUMN IF NOT EXISTS "morgen_check" jsonb;
