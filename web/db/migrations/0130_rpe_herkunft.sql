-- Woher das RPE einer Einheit stammt (Auftrag «Gespraech und Glaubwuerdigkeit», R-146/R-130).
--
-- 'chat' (im Gespraech genannt), 'knopf' (auf der Skala getippt), 'uhr' (auf dem Geraet eingegeben),
-- 'app' (ueber eine KI-App des Athleten), 'bestaetigt' (auf Rueckfrage nochmals genannt). NULL heisst
-- unbekannt: alles von vor dieser Spalte. Nur HINZUFUEGEN — also zuerst gegen Produktion, dann der
-- Code: getActivities waehlt die Spalte aus. Von Hand geschrieben wie 0112-0129; das when liegt nach
-- dem von 0129 (1798054800000), und am 23.12.2026 wartete auf keinem Zweig eine andere 0130.
ALTER TABLE "activities" ADD COLUMN IF NOT EXISTS "rpe_source" text;
