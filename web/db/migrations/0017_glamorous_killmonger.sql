ALTER TABLE "athlete_profiles" ALTER COLUMN "morning_briefing_enabled" SET DEFAULT true;--> statement-breakpoint
-- Bestandskonten mitziehen: der alte Default war false, deshalb stand die
-- Einstellung bei praktisch jedem bestehenden Konto auf aus — genau das war
-- die Ursache der Meldung "ich habe noch nie eine gute Morgen-Nachricht
-- bekommen". Wer sie nicht will, schaltet sie auf /profil mit einem Klick ab.
UPDATE "athlete_profiles" SET "morning_briefing_enabled" = true WHERE "morning_briefing_enabled" = false;
