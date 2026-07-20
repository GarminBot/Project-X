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

## Coach auf dem Handy (Telegram-Bot)

Der Coach ist auch per Telegram erreichbar — gleiche Persönlichkeit, gleiche Daten
wie im Web-Chat. (Telegram statt WhatsApp/iMessage, weil die Bot-API kostenlos ist
und per Long-Polling ohne öffentlichen Server funktioniert.)

1. In Telegram [@BotFather](https://t.me/BotFather) öffnen, `/newbot` senden, Namen wählen
2. Token in `.env.local` eintragen: `TELEGRAM_BOT_TOKEN=...`
3. `npm run bot` starten und dem Bot in Telegram schreiben

Empfohlen: Nach dem ersten `/start` die angezeigte Chat-ID in
`TELEGRAM_ALLOWED_CHAT_IDS` eintragen, damit nur du mit dem Coach sprechen kannst.
Mit `TELEGRAM_DAILY_BRIEFING=07:00` schickt der Bot proaktiv ein Morgen-Briefing
(solange der Prozess läuft). Ohne `ANTHROPIC_API_KEY` antwortet der Bot im Demo-Modus.

## Sportart & Level wählen

Auf `/profil` lässt sich die Sportart (Laufsport, Rad, MTB, Triathlon, Hyrox, Fitness,
Fussball, MX, Ski) und das Level (Einsteiger/Amateur/Elite) wählen. Das steuert direkt,
welche Trainingsinhalte, Zonen, Tapering-Regeln und Ernährungshinweise der Coach
verwendet — siehe [`../docs/TRAININGSWISSENSCHAFT.md`](../docs/TRAININGSWISSENSCHAFT.md)
für die wissenschaftliche Herleitung und `lib/framework.ts` für die Umsetzung. Die
Auswahl wird als Cookie gespeichert (keine DB nötig im Prototyp).

## Was ist echt, was ist Mock?

| Bereich | Status |
|---|---|
| Coach-Chat (`/coach`) | **Echt** mit API-Key (Claude Opus 4.8, Streaming, kennt Athletenprofil + Trainings-Framework) — sonst Demo |
| Telegram-Bot (`npm run bot`) | **Echt** mit Bot-Token (gleicher Coach wie im Web) — Antworten ohne API-Key im Demo-Modus |
| Essens-Foto-Analyse (`/ernaehrung`) | **Echt** mit API-Key (Claude Vision + Structured Output) — sonst Demo |
| Sport-/Level-Auswahl (`/profil`) | **Echt** — wirkt sich sofort auf Coach-Kontext, Dashboard & Trainingsplan aus |
| Wetter im Briefing | **Echt** (Open-Meteo, Zürich, ohne Key) |
| Readiness-Score & Charts (Dashboard) | Berechnet aus den Mock-Gesundheitsdaten (`lib/readiness.ts`) |
| Lauf-Tools (`/tools`) | **Echt** — reine Rechner (Pace, Zonen, Riegel-Prognose), kein API-Call |
| Trainings, Schlaf, HRV, Plan, A-B-C-Wettkämpfe | Mock-Daten in `lib/mockdata.ts` — nur Laufsport hat Beispielaktivitäten |
| Sport-Cocktails, Zonen, Tapering, Mesozyklus-Phasen | **Echte Logik** für alle 9 Sportarten (`lib/framework.ts`), nur die Trainingshistorie ist Mock |
| Verbindungen (Strava/Garmin/Kalender) | Simuliert — echte OAuth-Anbindung ist Phase 1 |

## Struktur

- `app/` — Seiten: Dashboard, Profil, Coach-Chat, Trainingsplan, Ernährung, Tools, Verbindungen
- `app/api/coach/route.ts` — Chat-Endpoint (streamt Claude-Antworten)
- `app/api/meal/route.ts` — Foto-Analyse (Claude Vision, JSON-Schema-Output)
- `lib/coach.ts` — Coach-Persönlichkeit (System-Prompt) + Athletenkontext
- `lib/framework.ts` — Trainings-Wissenschafts-Framework als Code: Sport-/Level-Modell, Sport-Cocktails, Mesozyklus-/Makrozyklus-Phasen, Taper-Logik
- `lib/profile.ts` / `lib/actions.ts` — Sport-/Level-Auswahl lesen (Cookie) bzw. schreiben (Server Function)
- `lib/readiness.ts` — Readiness-Score aus HRV/Schlaf/Ruhepuls/Belastung
- `lib/mockdata.ts` — simulierte Garmin-/Strava-/Kalender-Daten + A-B-C-Wettkämpfe
- `lib/weather.ts` — Open-Meteo-Anbindung
- `scripts/telegram-bot.ts` — Telegram-Bot (Long-Polling, gleiche Coach-Logik)
