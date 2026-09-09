CREATE TABLE "watch_ziele" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"planned_workout_id" uuid,
	"ziel" text NOT NULL,
	"kennungen" jsonb,
	"status" text DEFAULT 'offen' NOT NULL,
	"fehler" text,
	"versuche" integer DEFAULT 0 NOT NULL,
	"claimed_at" timestamp with time zone,
	"datum" text,
	"aktualisiert_am" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "watch_ziele_workout_ziel_unique" UNIQUE("planned_workout_id","ziel")
);
--> statement-breakpoint
ALTER TABLE "watch_ziele" ADD CONSTRAINT "watch_ziele_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watch_ziele" ADD CONSTRAINT "watch_ziele_planned_workout_id_planned_workouts_id_fk" FOREIGN KEY ("planned_workout_id") REFERENCES "public"."planned_workouts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "watch_ziele_user_ziel_idx" ON "watch_ziele" USING btree ("user_id","ziel");--> statement-breakpoint
-- RLS wie fuer jede Tabelle in public (Vorbild 0075_rls_riegel.sql). Die Rechte
-- fuer anon und authenticated sind seit 0075 ueber ALTER DEFAULT PRIVILEGES
-- entzogen; RLS steht hier trotzdem, damit eine frisch migrierte Datenbank
-- denselben Stand hat und der Waechter (tests/rlsRiegel.test.mjs) nicht auf
-- den Event-Trigger angewiesen ist.
ALTER TABLE "watch_ziele" ENABLE ROW LEVEL SECURITY;
