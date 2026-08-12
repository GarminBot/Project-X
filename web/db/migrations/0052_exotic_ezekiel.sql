CREATE TABLE "deleted_activities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"external_id" text NOT NULL,
	"source" text,
	"deleted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deleted_activities_user_external_unique" UNIQUE("user_id","external_id")
);
--> statement-breakpoint
ALTER TABLE "deleted_activities" ADD CONSTRAINT "deleted_activities_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;