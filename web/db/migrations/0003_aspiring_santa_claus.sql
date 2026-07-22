ALTER TABLE "athlete_profiles" ADD COLUMN "training_history_notes" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "athlete_profiles" ADD COLUMN "methodology_preference" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "athlete_profiles" ADD COLUMN "coach_intro_completed" boolean DEFAULT false NOT NULL;