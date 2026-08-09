ALTER TABLE "races" ADD COLUMN "kind" text DEFAULT 'wettkampf' NOT NULL;--> statement-breakpoint
ALTER TABLE "races" ADD COLUMN "end_date" text;