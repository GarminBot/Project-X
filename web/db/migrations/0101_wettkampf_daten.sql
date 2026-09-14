-- R-60 / R-65 (16.5.1, 16.6): Rennresultat mit Segmenten, Zeitbudget und
-- vorab fixierte Renntaktik am Wettkampf. Rein additiv. IF NOT EXISTS, weil
-- die Spalte von Hand vor dem Code angelegt wird (Produktion zuerst).
ALTER TABLE "races" ADD COLUMN IF NOT EXISTS "wettkampf_daten" jsonb;
