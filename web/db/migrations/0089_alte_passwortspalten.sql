-- Die zwei Spalten aus der Zeit vor Supabase Auth: password_hash (bcrypt) und
-- token_version (Widerrufs-Zaehler des alten Session-Cookies).
--
-- WARUM JETZT. Seit dem Umzug auf Supabase Auth liest sie kein Code mehr —
-- db/schema.ts fuehrt sie nicht, und tests/altePasswortspalten.test.mjs
-- belegt, dass lib/, app/ und db/ sie ausserhalb von Kommentaren nirgends
-- nennen. In Produktion lagen trotzdem vier ECHTE bcrypt-Hashes ($2b$, 60
-- Zeichen, geprueft am 05.09.2026). Bei einem Datenbank-Leck sind das vier
-- Passwort-Hashes ohne jeden Nutzen. Ein Zugangsmittel, das niemand braucht,
-- gehoert nicht aufbewahrt.
--
-- REIHENFOLGE nach CLAUDE.md (Spalte ENTFERNEN): erst der Code, der sie nicht
-- mehr kennt, dann der Drop. Der Live-Stand (system_pulse.version) war am
-- 05.09.2026 cb1d334 — derselbe Commit wie lokal, und er kennt die Spalten
-- nicht. Angewendet zuerst lokal (Probe), dann produktiv.
--
-- IF EXISTS: idempotent — eine Datenbank, die die Spalten nie hatte, laeuft
-- ohne Fehler durch.
ALTER TABLE "users" DROP COLUMN IF EXISTS "password_hash";
ALTER TABLE "users" DROP COLUMN IF EXISTS "token_version";
