ALTER TABLE "calendars" ADD COLUMN "race_source" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "calendars" ADD COLUMN "race_priority" text DEFAULT 'C' NOT NULL;--> statement-breakpoint
ALTER TABLE "races" ADD COLUMN "source_calendar_id" uuid;--> statement-breakpoint
ALTER TABLE "races" ADD COLUMN "source_event_id" text;--> statement-breakpoint
ALTER TABLE "races" ADD CONSTRAINT "races_source_calendar_id_calendars_id_fk" FOREIGN KEY ("source_calendar_id") REFERENCES "public"."calendars"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "races" ADD CONSTRAINT "races_source_event_unique" UNIQUE("user_id","source_calendar_id","source_event_id");