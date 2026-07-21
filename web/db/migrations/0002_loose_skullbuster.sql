ALTER TABLE "health_metrics" DROP CONSTRAINT "health_metrics_user_date_unique";--> statement-breakpoint
ALTER TABLE "athlete_profiles" ADD COLUMN "morning_briefing_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "athlete_profiles" ADD COLUMN "morning_briefing_time" text DEFAULT '07:00' NOT NULL;--> statement-breakpoint
ALTER TABLE "athlete_profiles" ADD COLUMN "morning_briefing_last_sent_date" text;--> statement-breakpoint
ALTER TABLE "health_metrics" ADD COLUMN "source" text DEFAULT 'Manuell' NOT NULL;--> statement-breakpoint
ALTER TABLE "health_metrics" ADD CONSTRAINT "health_metrics_user_date_source_unique" UNIQUE("user_id","date","source");