CREATE TABLE "invite_codes" (
	"code" text PRIMARY KEY NOT NULL,
	"notiz" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"used_by" uuid,
	"used_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"bucket" text NOT NULL,
	"schluessel" text NOT NULL,
	"fenster_start" timestamp with time zone DEFAULT now() NOT NULL,
	"treffer" integer DEFAULT 0 NOT NULL,
	"gesperrt_bis" timestamp with time zone,
	CONSTRAINT "rate_limits_bucket_schluessel" UNIQUE("bucket","schluessel")
);
--> statement-breakpoint
ALTER TABLE "invite_codes" ADD CONSTRAINT "invite_codes_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invite_codes" ADD CONSTRAINT "invite_codes_used_by_users_id_fk" FOREIGN KEY ("used_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;