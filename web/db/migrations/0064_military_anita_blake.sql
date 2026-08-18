ALTER TABLE "athlete_profiles" ADD COLUMN "settings_changed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "races" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "races" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;