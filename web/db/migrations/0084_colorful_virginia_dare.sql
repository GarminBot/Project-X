CREATE TABLE "tagesbloecke" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"date" text,
	"weekdays" jsonb,
	"regel_id" uuid,
	"entfaellt" boolean DEFAULT false NOT NULL,
	"start_time" text,
	"end_time" text,
	"all_day" boolean DEFAULT false NOT NULL,
	"title" text NOT NULL,
	"quelle" text DEFAULT 'chat' NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tagesbloecke" ADD CONSTRAINT "tagesbloecke_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tagesbloecke" ADD CONSTRAINT "tagesbloecke_regel_id_tagesbloecke_id_fk" FOREIGN KEY ("regel_id") REFERENCES "public"."tagesbloecke"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tagesbloecke_user_date_idx" ON "tagesbloecke" USING btree ("user_id","date");--> statement-breakpoint
CREATE INDEX "tagesbloecke_user_idx" ON "tagesbloecke" USING btree ("user_id");
