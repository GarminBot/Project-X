CREATE TABLE "healthkit_samples" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"hk_uuid" text NOT NULL,
	"family" text NOT NULL,
	"type" text NOT NULL,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone NOT NULL,
	"tz_offset_min" integer,
	"value" double precision,
	"unit" text,
	"category_value" integer,
	"source_bundle" text,
	"source_name" text,
	"device" text,
	"metadata" jsonb,
	"skip_reason" text,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "healthkit_samples_user_uuid_unique" UNIQUE("user_id","hk_uuid")
);
--> statement-breakpoint
CREATE TABLE "healthkit_series" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"hour_start" timestamp with time zone NOT NULL,
	"min" double precision,
	"max" double precision,
	"avg" double precision,
	"sum" double precision,
	"count" integer DEFAULT 0 NOT NULL,
	"unit" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "healthkit_series_user_type_hour_unique" UNIQUE("user_id","type","hour_start")
);
--> statement-breakpoint
CREATE TABLE "healthkit_sync_state" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"last_seen_at" timestamp with time zone,
	"last_run_at" timestamp with time zone,
	"last_trigger" text,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "healthkit_sync_state_user_type_unique" UNIQUE("user_id","type")
);
--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "workout_series" jsonb;--> statement-breakpoint
ALTER TABLE "health_metrics" ADD COLUMN "origin" text;--> statement-breakpoint
ALTER TABLE "healthkit_samples" ADD CONSTRAINT "healthkit_samples_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "healthkit_series" ADD CONSTRAINT "healthkit_series_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "healthkit_sync_state" ADD CONSTRAINT "healthkit_sync_state_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "healthkit_samples_user_type_end_idx" ON "healthkit_samples" USING btree ("user_id","type","end_at");--> statement-breakpoint
CREATE INDEX "healthkit_samples_type_end_idx" ON "healthkit_samples" USING btree ("type","end_at");--> statement-breakpoint
CREATE INDEX "healthkit_series_user_type_idx" ON "healthkit_series" USING btree ("user_id","type");--> statement-breakpoint
-- RLS fuer die drei neuen Tabellen, wie fuer jede Tabelle in public (Vorbild
-- 0075_rls_riegel.sql, 0085_rls_tagesbloecke.sql). Die Rechte fuer anon und
-- authenticated sind seit 0075 ueber ALTER DEFAULT PRIVILEGES entzogen; RLS
-- steht hier trotzdem, damit der Waechter (tests/rlsRiegel.test.mjs) nicht
-- auf den Event-Trigger der Produktion angewiesen ist.
ALTER TABLE "healthkit_samples" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "healthkit_series" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "healthkit_sync_state" ENABLE ROW LEVEL SECURITY;
