CREATE TABLE "user_model_settings" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"chat_model" text,
	"plan_model" text,
	"bild_model" text,
	"proaktiv_model" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid
);
--> statement-breakpoint
ALTER TABLE "user_model_settings" ADD CONSTRAINT "user_model_settings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_model_settings" ADD CONSTRAINT "user_model_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;