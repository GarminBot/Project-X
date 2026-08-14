ALTER TABLE "api_usage" ADD COLUMN "provider" text;--> statement-breakpoint
ALTER TABLE "api_usage" ADD COLUMN "duration_ms" integer;--> statement-breakpoint
ALTER TABLE "api_usage" ADD COLUMN "reasoning_tokens" integer;