ALTER TABLE "athlete_profiles" ADD COLUMN "coach_style" text DEFAULT 'partner' NOT NULL;--> statement-breakpoint
ALTER TABLE "athlete_profiles" ADD COLUMN "reply_length" text DEFAULT 'mittel' NOT NULL;--> statement-breakpoint
ALTER TABLE "athlete_profiles" ADD COLUMN "training_approach" text DEFAULT 'balanced' NOT NULL;