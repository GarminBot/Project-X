-- R-55 / R-56 (16.4.6, 16.4.8): Griffkraft, RPE-Subscores und gefahrener
-- Baustein einer MX-Einheit. Rein additiv.
ALTER TABLE "activities" ADD COLUMN IF NOT EXISTS "mx_messung" jsonb;
