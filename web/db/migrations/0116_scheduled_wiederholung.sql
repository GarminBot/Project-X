-- Wiederkehrende geplante Nachrichten (31.10.2026, lib/wiederholung.ts): an
-- welchen Wochentagen eine Erinnerung wiederkommt und zu welcher Kette sie
-- gehoert. Anlass: Sabrina wollte jeden Tag vor dem Mittag- und vor dem
-- Abendessen erinnert werden, und schedule_message kannte nur einzelne
-- Nachrichten. NULL = einmalig, wie jede bestehende Zeile.
--
-- Nur HINZUFUEGEN — also zuerst gegen Produktion, dann der Code. Von Hand
-- geschrieben wie 0112–0115 (der Snapshot liegt hinter dem Schema).
ALTER TABLE "scheduled_messages" ADD COLUMN IF NOT EXISTS "wiederholung" jsonb;
