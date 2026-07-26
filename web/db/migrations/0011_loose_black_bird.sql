ALTER TABLE "athlete_profiles" ADD COLUMN "coach_brain" text;--> statement-breakpoint
ALTER TABLE "athlete_profiles" ADD COLUMN "coach_brain_updated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "athlete_profiles" ADD COLUMN "coach_brain_source_hash" text;--> statement-breakpoint
ALTER TABLE "athlete_profiles" ADD COLUMN "nutrition_targets" jsonb;