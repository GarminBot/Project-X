ALTER TABLE "athlete_profiles" ADD COLUMN "stripe_customer_id" text;--> statement-breakpoint
ALTER TABLE "athlete_profiles" ADD COLUMN "abo_status" text;--> statement-breakpoint
ALTER TABLE "athlete_profiles" ADD COLUMN "abo_bis" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "athlete_profiles" ADD COLUMN "abo_plan" text;--> statement-breakpoint
ALTER TABLE "athlete_profiles" ADD COLUMN "abo_kuendigt" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "athlete_profiles" ADD COLUMN "abo_subscription_id" text;--> statement-breakpoint
ALTER TABLE "athlete_profiles" ADD COLUMN "abo_aktualisiert_am" timestamp with time zone;