CREATE INDEX "activities_user_date_idx" ON "activities" USING btree ("user_id","date");--> statement-breakpoint
CREATE INDEX "api_usage_created_idx" ON "api_usage" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "calendar_events_user_range_idx" ON "calendar_events" USING btree ("user_id","start_date","end_date");--> statement-breakpoint
CREATE INDEX "connections_provider_external_idx" ON "connections" USING btree ("provider","external_id");--> statement-breakpoint
CREATE INDEX "races_user_date_idx" ON "races" USING btree ("user_id","date");--> statement-breakpoint
CREATE INDEX "scheduled_messages_offen_idx" ON "scheduled_messages" USING btree ("send_at") WHERE "scheduled_messages"."sent_at" is null and "scheduled_messages"."canceled_at" is null;--> statement-breakpoint
CREATE INDEX "sent_notifications_user_created_idx" ON "sent_notifications" USING btree ("user_id","created_at");