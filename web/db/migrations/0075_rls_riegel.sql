-- Riegel gegen Supabases Data API (PostgREST).
--
-- GEMESSENER AUSGANGSZUSTAND (28.08.2026, gegen die Produktion):
--   * RLS war auf allen 25 public-Tabellen bereits aktiv — aber gesetzt von
--     aussen (Dashboard/Skript), NICHT aus diesem Repo. Die lokale Datenbank
--     hatte es auf 0 von 25. Der Schutz war damit weder reproduzierbar noch
--     ueberpruefbar.
--   * anon und authenticated hatten trotzdem VOLLE Tabellenrechte, inklusive
--     TRUNCATE. Und TRUNCATE unterliegt in Postgres NICHT der RLS-Pruefung:
--     RLS filtert SELECT/INSERT/UPDATE/DELETE, TRUNCATE laeuft daran vorbei.
--     An einer Wegwerf-Tabelle in der Produktion belegt: mit exakt dem
--     damaligen Zustand (RLS an, 0 Policies) war `set role anon; truncate ...`
--     erfolgreich. Jede der 25 Tabellen — Gesundheitsdaten, Chatverlaeufe,
--     verschluesselte Geraete-Tokens — war ueber diesen Weg komplett loeschbar.
--   * Die Data API ist oeffentlich erreichbar (HTTP 401 "No API key found"),
--     wartet also nur auf den anon key. Der ist per Design ein OEFFENTLICHER
--     Schluessel, der in Frontends ausgeliefert wird.
--
-- WARUM "ALLES VERBOTEN" UND KEINE POLICIES:
-- Diese App braucht anon/authenticated ueberhaupt nicht. Sie spricht die
-- Datenbank ausschliesslich serverseitig als "postgres" an (BYPASSRLS), die
-- Autorisierung macht der Anwendungscode (requireUser() plus userId-Filter in
-- jeder repo-Funktion). Eine Policy wuerde Zugriff ERLAUBEN — wir wollen hier
-- gar keinen. Deshalb: RLS an, null Policies, Rechte entzogen.
--
-- WAS BEWUSST UNANGETASTET BLEIBT:
--   * service_role. Sein Schluessel ist geheim (nur serverseitig), er hat
--     ohnehin BYPASSRLS, und das Supabase-Dashboard haengt daran.
--   * FORCE ROW LEVEL SECURITY. Es waere wirkungslos: die App-Rolle "postgres"
--     hat rolbypassrls, und BYPASSRLS sticht FORCE. Es zu setzen wuerde einen
--     Schutz vortaeuschen, den es hier nicht gibt.
--
-- Die App ist von alledem nicht betroffen — gegengeprueft: als "postgres"
-- bleiben alle Zeilen sicht- und schreibbar.
DO $$
DECLARE
  t record;
  r text;
BEGIN
  -- 1) RLS auf jeder Tabelle in public. Idempotent: in der Produktion bereits
  --    gesetzt, lokal und in jedem neu aufgesetzten Projekt nicht.
  FOR t IN
    SELECT c.oid::regclass AS ident
    FROM pg_class c
    WHERE c.relnamespace = 'public'::regnamespace
      AND c.relkind IN ('r', 'p')
      AND NOT c.relrowsecurity
  LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', t.ident);
  END LOOP;

  -- 2) Rechte entziehen. Das ist die einzige Ebene, die TRUNCATE abdeckt —
  --    ohne sie ist RLS gegen den beschriebenen Angriff wirkungslos.
  --    Nur wenn die Rolle existiert: lokal gibt es sie nicht.
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM %I', r);

      -- 3) Und fuer alles Kuenftige. Ohne diesen Schritt haette die naechste
      --    Migration die Luecke sofort wieder aufgerissen: Supabase vergibt per
      --    Default-Privileg an jede NEUE Tabelle in public wieder volle Rechte
      --    an anon und authenticated, TRUNCATE eingeschlossen.
      EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public REVOKE ALL ON TABLES FROM %I', current_user, r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', current_user, r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM %I', current_user, r);
    END IF;
  END LOOP;

  -- 4) PUBLIC ist keine Rolle, sondern "jede Rolle" — und Postgres vergibt
  --    EXECUTE auf neue Funktionen standardmaessig daran. Ohne diesen Schritt
  --    waere Schritt 2 fuer Funktionen wirkungslos: anon ist Teil von PUBLIC.
  --    Nicht ueber %I, PUBLIC ist ein Schluesselwort und darf nicht gequotet
  --    werden.
  EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC';
  EXECUTE 'REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC';
  EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM PUBLIC', current_user);
END $$;
