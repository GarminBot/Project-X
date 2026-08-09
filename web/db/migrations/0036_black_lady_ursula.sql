ALTER TABLE "activities" ADD COLUMN "strava_segments" jsonb;--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "strava_segments_at" timestamp with time zone;