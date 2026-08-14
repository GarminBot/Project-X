CREATE INDEX "coach_messages_user_created_idx" ON "coach_messages" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "meals_user_created_idx" ON "meals" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "memory_entries_user_created_idx" ON "memory_entries" USING btree ("user_id","created_at");