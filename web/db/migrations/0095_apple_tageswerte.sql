ALTER TABLE "health_metrics" ADD COLUMN "active_kcal" integer;--> statement-breakpoint
ALTER TABLE "health_metrics" ADD COLUMN "exercise_min" integer;--> statement-breakpoint
ALTER TABLE "health_metrics" ADD COLUMN "body_fat_pct" real;--> statement-breakpoint
ALTER TABLE "health_metrics" ADD COLUMN "tages_detail" jsonb;--> statement-breakpoint
ALTER TABLE "meals" ADD COLUMN "naehrstoffe" jsonb;