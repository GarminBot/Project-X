ALTER TABLE "athlete_profiles" ADD COLUMN "watch_orphans" jsonb;--> statement-breakpoint
ALTER TABLE "planned_workouts" ADD COLUMN "watch_push_attempts" integer DEFAULT 0 NOT NULL;