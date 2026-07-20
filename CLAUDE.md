# AI-Coach — Projektkontext für Claude

## Was das ist
AI-Trainingsbegleiter für Lauf-Einsteiger (Arbeitstitel "AI-Coach"). Vision, Zielgruppen, Architektur und Roadmap stehen in [KONZEPT.md](KONZEPT.md) — zuerst lesen. Der lauffähige Web-Prototyp liegt in [web/](web/README.md) (Next.js 16, TypeScript, Tailwind, Anthropic SDK).

## Getroffene Entscheidungen (nicht neu aufrollen)
- Web-App zuerst; Mobile App später über dieselbe API
- Laufen als erste Sportart, andere später
- Coach-AI: Claude (Opus 4.8 im Prototyp); Coach-Persönlichkeit/System-Prompt in `web/lib/coach.ts`
- "Vault" = Row-Level-Security + Feld-Verschlüsselung, bewusst keine E2E-Verschlüsselung (Coach muss Daten lesen können)

## Stand (zuletzt aktualisiert: 2026-07-20)
- Phase 0 (Prototyp) fertig: Dashboard mit Tages-Briefing (echtes Wetter via Open-Meteo), Coach-Chat (Claude, Streaming, Demo-Fallback ohne API-Key), Trainingsplan mit Kalender-Anpassungs-Szenario, Essens-Foto-Analyse (Claude Vision + JSON-Schema), Verbindungs-Seite (simuliert)
- Neu (inspiriert von athletedata.health): Readiness-Score mit HRV-Trend & Belastungs-Charts auf dem Dashboard (`web/lib/readiness.ts`, fliesst auch in den Coach-Kontext), Lauf-Tools-Seite (`/tools`: Pace, Zonen, Riegel-Prognose), Telegram-Bot (`web/scripts/telegram-bot.ts`, `npm run bot`, optionales tägliches Briefing) — Telegram gewählt, weil WhatsApp die Meta Business API bräuchte und iMessage keine offizielle API hat
- Trainings-/Gesundheitsdaten sind Mocks in `web/lib/mockdata.ts`
- Nächste Schritte (Phase 1): Onboarding-Gespräch → echtes Athletenprofil, Strava-OAuth als erste echte Integration, Postgres + Auth
- Früh klären: Garmin-Developer-Bewerbung (Vorlauf!), Strava-API-Bedingungen bzgl. AI prüfen

## Arbeitsweise
- Deutsch (Schweiz: "ss" statt "ß"), User entwickelt mit — Entscheidungen kurz begründen
- Dev-Server: `cd web && npm run dev` (Port 3000). API-Key in `web/.env.local` (nie committen)
- Bei Session-Ende committen & pushen, bei Session-Start pullen (Projekt läuft auf mehreren Rechnern)
