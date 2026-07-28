CREATE TABLE "sent_notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"dedup_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sent_notifications_user_kind_key_unique" UNIQUE("user_id","kind","dedup_key")
);
--> statement-breakpoint
ALTER TABLE "athlete_profiles" ADD COLUMN "wake_state" jsonb;--> statement-breakpoint
ALTER TABLE "athlete_profiles" ADD COLUMN "role" text DEFAULT 'user' NOT NULL;--> statement-breakpoint
ALTER TABLE "sent_notifications" ADD CONSTRAINT "sent_notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Das Konto des Betreibers wird Admin. Bewusst hier und nicht im Code:
-- die Rolle gehoert zu den Daten, nicht zu einer Umgebungsvariable, die man
-- beim naechsten Hosting-Wechsel vergisst.
UPDATE "athlete_profiles" SET "role" = 'admin'
WHERE "user_id" IN (SELECT "id" FROM "users" WHERE lower("email") = 'fynn.zumstein@icloud.com');
