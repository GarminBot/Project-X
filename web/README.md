# AI-Coach — Web-Prototyp

Prototyp des AI-Laufcoaches (siehe [KONZEPT.md](../KONZEPT.md) im Hauptordner).

## Starten

```bash
npm install
npm run dev
```

Dann http://localhost:3000 öffnen.

## Claude aktivieren (echter Coach statt Demo-Antworten)

1. `.env.example` nach `.env.local` kopieren
2. `ANTHROPIC_API_KEY` eintragen (Key erstellen auf https://platform.claude.com/)
3. Dev-Server neu starten

Ohne Key läuft alles im **Demo-Modus**: Coach-Chat und Essens-Analyse geben
vordefinierte Beispielantworten zurück.

## Was ist echt, was ist Mock?

| Bereich | Status |
|---|---|
| Coach-Chat (`/coach`) | **Echt** mit API-Key (Claude Opus 4.8, Streaming, kennt das Athletenprofil) — sonst Demo |
| Essens-Foto-Analyse (`/ernaehrung`) | **Echt** mit API-Key (Claude Vision + Structured Output) — sonst Demo |
| Wetter im Briefing | **Echt** (Open-Meteo, Zürich, ohne Key) |
| Trainings, Schlaf, HRV, Plan | Mock-Daten in `lib/mockdata.ts` |
| Verbindungen (Strava/Garmin/Kalender) | Simuliert — echte OAuth-Anbindung ist Phase 1 |

## Struktur

- `app/` — Seiten: Dashboard, Coach-Chat, Trainingsplan, Ernährung, Verbindungen
- `app/api/coach/route.ts` — Chat-Endpoint (streamt Claude-Antworten)
- `app/api/meal/route.ts` — Foto-Analyse (Claude Vision, JSON-Schema-Output)
- `lib/coach.ts` — Coach-Persönlichkeit (System-Prompt) + Athletenkontext
- `lib/mockdata.ts` — simulierte Garmin-/Strava-/Kalender-Daten
- `lib/weather.ts` — Open-Meteo-Anbindung
