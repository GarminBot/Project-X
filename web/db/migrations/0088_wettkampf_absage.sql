ALTER TABLE "races" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "races" ADD COLUMN "cancel_note" text;