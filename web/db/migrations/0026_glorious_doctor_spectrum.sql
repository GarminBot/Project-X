CREATE TABLE "garmin_metrics" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"date" text NOT NULL,
	"payload" jsonb NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "garmin_metrics_user_date_unique" UNIQUE("user_id","date")
);
--> statement-breakpoint
ALTER TABLE "garmin_metrics" ADD CONSTRAINT "garmin_metrics_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;