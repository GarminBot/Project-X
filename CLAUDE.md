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
- Nächste Schritte: Garmin-Bewilligung abwarten & Endpunkte verifizieren; Strava-App anlegen & Sync live testen; Guthaben auf Anthropic-Account aufladen; produktiv hosten (siehe DEPLOYMENT.md); danach echte Mehrbenutzer-Tests

## Arbeitsweise
- Deutsch (Schweiz: "ss" statt "ß"), User entwickelt mit — Entscheidungen kurz begründen
- Dev-Server: `cd web && npm run dev` (Port 3000). Vor dem ersten Start: lokale Postgres-DB + `npm run db:migrate` (siehe web/README.md). Secrets in `web/.env.local` (nie committen)
- Bei Session-Ende committen & pushen, bei Session-Start pullen (Projekt läuft auf mehreren Rechnern)
- Bei grösseren autonomen Bau-Sessions (z.B. über Nacht ohne Rückfragen): ehrlich zwischen "gebaut & getestet" und "gebaut, aber durch fehlenden externen Zugang nicht verifizierbar" unterscheiden — nicht als gleichwertig "fertig" darstellen
