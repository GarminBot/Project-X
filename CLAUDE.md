# AI-Coach — Projektkontext für Claude

## Was das ist
AI-Trainingsbegleiter für Ausdauer- und Fitness-Sportarten (Arbeitstitel "AI-Coach"), mehrbenutzerfähig. Vision, Zielgruppen, Architektur und Roadmap stehen in [KONZEPT.md](KONZEPT.md) — zuerst lesen. Die lauffähige Web-App liegt in [web/](web/README.md) (Next.js 16, TypeScript, Tailwind, Postgres/Drizzle, Anthropic SDK). Hosting-Anleitung: [DEPLOYMENT.md](DEPLOYMENT.md).

## Getroffene Entscheidungen (nicht neu aufrollen)
- Web-App zuerst; Mobile App später über dieselbe API
- Mehrere Sportarten von Anfang an wählbar (Laufsport, Rad, MTB, Triathlon, Hyrox, Fitness, Fussball, MX, Ski) — für alle 9 ist die Trainingslogik (Zonen/Cocktails/Tapering) real, nicht nur simuliert
- Trainingslogik ist NICHT Modellwissen, sondern hergeleitet aus [docs/TRAININGSWISSENSCHAFT.md](docs/TRAININGSWISSENSCHAFT.md) (3:1-Periodisierung, Makrozyklus, Zonen, Sport-Cocktails, adaptive Steuerung, RED-S, Tapering, A-B-C-Wettkämpfe, Ernährung/Hydration) — operationalisiert in `web/lib/framework.ts`, eingespeist in `web/lib/coach.ts`. Trainingspläne werden generiert (`web/lib/planner.ts`), nicht fest hinterlegt.
- **Echtes Mehrbenutzer-System:** Postgres + Drizzle ORM, eigenes Auth (bcrypt-Passwort-Hash + JWT-Session-Cookie, kein Auth.js) statt Cookie-Prototyp. Jede Person registriert sich, wählt Sportart/Level, verbindet eigene Konten — Daten sind pro `userId` isoliert (Row-Level-Trennung).
- **Keine Mock-Daten mehr im Programmfluss** — `lib/mockdata.ts` wurde gelöscht. Neue Konten starten leer; Dashboard/Plan zeigen ehrliche Leerzustände statt erfundener Werte.
- **Vault-Prinzip real umgesetzt:** OAuth-Tokens (Strava/Garmin) werden AES-256-GCM-verschlüsselt gespeichert (`web/lib/vault.ts`, Schlüssel via `ENCRYPTION_KEY`), nicht nur dokumentiert.
- Coach-AI: Claude (Opus 4.8); Coach-Persönlichkeit/System-Prompt in `web/lib/coach.ts`
- Next.js 16: "Middleware" heisst jetzt "Proxy" (`web/proxy.ts`, nicht `middleware.ts`) — beim Arbeiten mit Routing/Auth-Gating beachten.
- Gesundheitsdaten (`health_metrics`) haben jetzt eine `source`-Spalte (Unique-Key `userId+date+source` statt `userId+date`) — mehrere Geräte (Garmin, Whoop, Oura, Apple Health) können gleichzeitig Daten liefern, ohne sich zu überschreiben; Dashboard/Plan wählen per Umschalter, welche Quelle angezeigt wird (`lib/repo.ts` `getHealthMetricSources`/`getPrimaryHealthSource`).
- Eigenes Design-System statt Tailwind-Standardfarben: CSS-Variablen `--brand`/`--surface`/etc. in `web/app/globals.css`, Display-Schrift Space Grotesk für Überschriften/Kennzahlen (`--font-display`) — bewusst kein Cream/Serif/Terrakotta-Look (das ist der bekannte "generische AI-App"-Default, siehe Anti-Slop-Hinweise), sondern kühlere Töne + ein Moos-Grün als Akzent. Bestehende `emerald-*`-Klassen in älteren Seiten wurden NICHT durchgängig umbenannt (zu riskant/aufwändig in einer Session) — neue/überarbeitete Seiten nutzen die `brand`/`surface`-Tokens, alte Seiten bleiben bei `emerald-*` (beide sind dieselbe Farbfamilie, kein Bruch).

## Stand (zuletzt aktualisiert: 2026-07-21)
- **Phase 1 grösstenteils umgesetzt** (vorgezogen aus der Roadmap, da über Nacht ohne Rückfragen gebaut — siehe Git-Historie für Details):
  - Login/Registrierung, Mehrbenutzer-Datenmodell (10 Tabellen: users, athlete_profiles, connections, activities, health_metrics, races, planned_workouts, coach_messages, meals, link_codes)
  - Sport-/Level-Auswahl auf `/profil` schreibt in die DB (nicht mehr Cookie), inkl. Ziel/Wohnort/Wochenziel/Rahmenbedingungen
  - **Strava-OAuth ist echt** (Connect-Flow + "Jetzt synchronisieren") — braucht `STRAVA_CLIENT_ID`/`SECRET` (Nutzer muss App auf strava.com/settings/api anlegen)
  - **Garmin-OAuth2/PKCE ist code-fertig, aber ungetestet** (`web/lib/garmin.ts`) — Endpunkt-URLs vor Produktivnutzung gegen Garmins aktuelle Doku prüfen, sobald die Entwickler-Bewerbung genehmigt ist
  - **Telegram & WhatsApp sind echt**, Webhook-basiert (funktioniert auf jedem Host inkl. Vercel), Account-Verknüpfung per Code über `/verbindungen`; `npm run bot` bleibt als lokale Polling-Alternative für Tests ohne öffentliche URL
  - iMessage bewusst NICHT gebaut (keine offizielle API, inoffizielle Bridges verletzen Apples ToS)
  - Coach-Chat-Verlauf und Essens-Analysen werden persistiert (`coach_messages`, `meals`)
  - Trainingswissenschafts-Framework um 6 Abschnitte erweitert (Makrozyklus, Return-to-Training, Wettkampf-Fueling, Peri-Workout-Nutrition, Hydration/Elektrolyte + Overreaching/Übertrainingssyndrom, A-B-C-Wettkämpfe)
  - Alles über Umgebungsvariablen konfigurierbar (`APP_URL`, `DATABASE_URL` etc.) — funktioniert unverändert nach dem Hosten, siehe DEPLOYMENT.md
- **Offen/geprüft, aber nicht abschliessend verifizierbar** (fehlende externe Zugänge):
  - Garmin: keine eigene Bewerbung genehmigt → Endpunkte nicht live getestet
  - Strava: kein `STRAVA_CLIENT_ID`/`SECRET` hinterlegt → OAuth-Flow nicht live getestet (Code-Pfad ist aber typecheck-sauber und die Route-Logik wurde manuell durchgegangen)
  - WhatsApp: kein Meta-App-Token → nur Webhook-Grundgerüst (GET-Verifizierung + POST-Handling) getestet, kein echter Nachrichtenversand
  - Coach-Chat mit echtem `ANTHROPIC_API_KEY` getestet — Anfrage kam korrekt an, scheiterte an zu niedrigem Guthaben auf dem Anthropic-Account (Rechnung/Guthaben ist Sache des Nutzers, nicht behebbar durch Code)

**Zweite Session, gleicher Tag — grosser Feature-Ausbau (autonom, User war nicht da, alle Rückfragen als "erlauben" behandelt):**
- **UI-Überarbeitung + Mobile:** neues Design-System (siehe oben), Nav.tsx hat jetzt eine Bottom-Tab-Bar auf Mobile (Dashboard/Coach/Plan/Geräte/Mehr) statt nur horizontal scrollender Pills, Dashboard zeigt jetzt HRV-/Belastungs-Mini-Trendcharts (7 Tage) und einen Quellen-Umschalter, wenn mehrere Geräte gleichzeitig Aktivitäten/Gesundheitsdaten liefern.
- **Whoop- und Oura-Integration neu gebaut** (`web/lib/whoop.ts`, `web/lib/oura.ts`, OAuth2 + Sync-Button auf `/verbindungen`) — nach demselben Muster wie Garmin: **code-fertig, aber ungetestet** (kein eigener Entwicklerzugang bei beiden). Beide sind aber, anders als Garmin, sofortige Selbstregistrierung ohne Bewerbungsprozess (developer-dashboard.whoop.com, cloud.ouraring.com/oauth/applications) — DEPLOYMENT.md Schritte 9/10.
- **Apple Health neu gebaut** — da HealthKit keine Web-API hat, läuft es über ein selbst erzeugtes persönliches Zugriffstoken + eine iOS-Kurzbefehle-Automatisierung, die an `app/api/connections/apple-health/ingest` postet (Token-Hash in `connections.externalId`, Klartext nur einmalig via `useActionState` gezeigt, nie in der URL). Das ist **funktional echt**, aber noch nicht mit einem echten iPhone durchgetestet.
- **WhatsApp-Ein-Klick-Link** (`wa.me/<nummer>?text=LINK CODE`) ergänzt, analog zum bereits bestehenden Telegram-Deep-Link — braucht zusätzlich `WHATSAPP_DISPLAY_NUMBER` (die öffentliche Nummer, nicht zu verwechseln mit `WHATSAPP_PHONE_NUMBER_ID`).
- **Weitere Anbieter von athletedata.health** (Polar, Suunto, COROS, TrainingPeaks, Intervals.icu, MyFitnessPal/Cronometer, Withings, Google Kalender) als ehrlich markierte "geplant"-Einträge auf `/verbindungen` — bewusst KEINE vorgetäuschten Buttons ohne Funktion.
- **Proaktives Morgen-Briefing** (`app/api/cron/morning-briefing`, Einstellung auf `/profil`) — sendet automatisch eine Coach-Nachricht per Telegram/WhatsApp, ohne dass der Nutzer die Website öffnen muss. Zwei Trigger-Wege im Repo: `web/vercel.json` (Vercel Cron, auf Hobby-Tier nur 1×/Tag → trifft Wunschzeiten nur grob) und `.github/workflows/morning-briefing.yml` (**empfohlen**, stündlich, tarifunabhängig, braucht die Repo-Secrets `APP_URL`+`CRON_SECRET`). Beides ist Code-seitig fertig, aber **nicht live getestet** (kein `CRON_SECRET` gesetzt, kein Trigger eingerichtet).
- DB-Migration `0002_loose_skullbuster.sql` generiert (health_metrics.source + Morgen-Briefing-Felder auf athlete_profiles) — **noch nicht angewendet**, da diese Session keinen `DATABASE_URL`-Zugriff hatte. **Muss vor dem nächsten Nutzen von `npm run db:migrate` ausgeführt werden** (lokal und/oder produktiv), sonst schlagen alle neuen Provider-Verbindungen und das Morgen-Briefing mit einem DB-Fehler fehl.
- Nächste Schritte: **zuerst `npm run db:migrate` gegen die echte DB laufen lassen** (sonst crasht alles Neue); Garmin-Bewilligung abwarten & Endpunkte verifizieren; Strava-App anlegen & Sync live testen; Whoop-/Oura-App anlegen & Sync live testen (Feldnamen prüfen); Guthaben auf Anthropic-Account aufladen; `CRON_SECRET` setzen + GitHub-Actions-Secrets eintragen fürs Morgen-Briefing; produktiv hosten (siehe DEPLOYMENT.md); danach echte Mehrbenutzer-Tests

## Arbeitsweise
- Deutsch (Schweiz: "ss" statt "ß"), User entwickelt mit — Entscheidungen kurz begründen
- Dev-Server: `cd web && npm run dev` (Port 3000). Vor dem ersten Start: lokale Postgres-DB + `npm run db:migrate` (siehe web/README.md). Secrets in `web/.env.local` (nie committen)
- Bei Session-Ende committen & pushen, bei Session-Start pullen (Projekt läuft auf mehreren Rechnern)
- Bei grösseren autonomen Bau-Sessions (z.B. über Nacht ohne Rückfragen): ehrlich zwischen "gebaut & getestet" und "gebaut, aber durch fehlenden externen Zugang nicht verifizierbar" unterscheiden — nicht als gleichwertig "fertig" darstellen
