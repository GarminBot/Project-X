ALTER TABLE "athlete_profiles" ADD COLUMN "setup_schritt" text;--> statement-breakpoint
ALTER TABLE "athlete_profiles" ADD COLUMN "setup_completed_at" timestamp with time zone;--> statement-breakpoint
-- Bestandskonten: die Einrichtung gilt als abgeschlossen, seit es das Konto
-- gibt. Ohne diesen Nachtrag wuerde lib/sync.ts (Rueckmeldung nach dem
-- Training nur fuer Einheiten NACH dem Abschluss) bei ihnen alles
-- ausschliessen — das Flag coach_intro_completed steht dort laengst auf true.
UPDATE "athlete_profiles" p
SET "setup_completed_at" = u."created_at"
FROM "users" u
WHERE u."id" = p."user_id"
  AND p."coach_intro_completed" = true
  AND p."setup_completed_at" IS NULL;
