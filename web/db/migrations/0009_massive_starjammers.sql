ALTER TABLE "planned_workouts" ADD COLUMN "watch_eligible" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "planned_workouts" ADD COLUMN "watch_plan" jsonb;--> statement-breakpoint
ALTER TABLE "planned_workouts" ADD COLUMN "watch_status" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "planned_workouts" ADD COLUMN "garmin_workout_id" text;--> statement-breakpoint
ALTER TABLE "planned_workouts" ADD COLUMN "garmin_schedule_id" text;--> statement-breakpoint
ALTER TABLE "planned_workouts" ADD COLUMN "watch_push_error" text;