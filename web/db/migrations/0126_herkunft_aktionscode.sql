-- Welcher Aktionscode bei der Registrierung eingeloest wurde (09.12.2026).
--
-- /admin zaehlte die Anmeldungen eines Aktionscodes bisher nur ueber die Kampagne
-- seines Flyers. Die traegt ein Konto aber nur, wenn KEIN Herkunfts-Cookie eine
-- andere Herkunft mitbringt (herkunftAusAktionscode ist der Ersatz). Am 09.12.2026
-- kam ein Konto ueber die Google-Suche und tippte CHLAUSLAUF ein: 30 Tage Probezeit,
-- Kanal google-suche, und der Zaehler blieb bei 0. Die Spalte haelt den Code fest,
-- der Kanal bleibt, wie er war (die Messung des Marketings aendert sich nicht).
--
-- Nur HINZUFUEGEN, ohne Default und nullable — also zuerst gegen Produktion, dann
-- der Code. Von Hand geschrieben wie 0112-0125 (der Snapshot liegt hinter dem Schema).
-- Das when liegt nach dem von 0125 (1794918539810); am 09.12. wartete auf keinem
-- Zweig eine andere Migration.
ALTER TABLE "marketing_herkunft" ADD COLUMN IF NOT EXISTS "aktionscode" text;--> statement-breakpoint
-- Nachtrag fuer die Konten, die vor dieser Spalte einen Aktionscode eingeloest
-- haben. Bonustage bei der Registrierung setzt seit dem Start des Codes
-- (06.11.2026) nur wendeAktionscodeAn; die Empfehlungen, die bis zum 28.11.
-- ebenfalls Bonustage gaben, haben eine Zeile in empfehlungen und bleiben aussen
-- vor. Bis heute gibt es genau einen Aktionscode. In Produktion trifft das am
-- 09.12.2026 genau ein Konto (nur lesend nachgesehen).
UPDATE "marketing_herkunft" h
   SET "aktionscode" = 'CHLAUSLAUF'
  FROM "athlete_profiles" p
 WHERE p."user_id" = h."user_id"
   AND p."probezeit_bonus_tage" > 0
   AND h."created_at" >= '2026-11-06'
   AND h."aktionscode" IS NULL
   AND NOT EXISTS (SELECT 1 FROM "empfehlungen" e WHERE e."geworbener_id" = h."user_id");
