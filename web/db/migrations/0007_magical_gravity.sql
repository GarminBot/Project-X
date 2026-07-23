ALTER TABLE "athlete_profiles" ADD COLUMN "plan_last_regenerated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "athlete_profiles" ADD COLUMN "plan_last_regeneration_error" text;