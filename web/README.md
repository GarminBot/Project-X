# AI-Coach — Web-App

AI-Trainingsbegleiter für Ausdauer- und Fitness-Sportarten (siehe [KONZEPT.md](../KONZEPT.md)
im Hauptordner). Mehrbenutzerfähig: jede Person registriert ein eigenes Konto,
wählt Sportart & Level und verbindet ihre eigenen Geräte/Konten.

## Lokal starten

Voraussetzung: eine Postgres-Datenbank (lokal installiert oder gehostet, z.B. [Neon](https://neon.tech)).

```bash
npm install
cp .env.example .env.local   # dann ausfüllen, siehe unten
npm run db:migrate           # legt alle Tabellen an
npm run dev
```

Dann http://localhost:3000 öffnen, Konto registrieren.

## `.env.local` ausfüllen

Alle Variablen sind in [`.env.example`](.env.example) dokumentiert. Minimum für den Start:

| Variable | Wofür | Pflicht? |
|---|---|---|
| `DATABASE_URL` | Postgres-Verbindung | Ja |
| `APP_URL` | Basis-URL (lokal: `http://localhost:3000`) | Ja |
| `SESSION_SECRET` / `ENCRYPTION_KEY` | Login-Sessions & verschlüsselte Tokens | Ja (zufällig generieren) |
| `ANTHROPIC_API_KEY` | Echter Coach statt Demo-Antworten | Nein — ohne Key läuft Demo-Modus |
| `STRAVA_CLIENT_ID`/`SECRET` | Strava-Anbindung | Nein — Button zeigt sonst "nicht konfiguriert" |
| `GARMIN_CLIENT_ID`/`SECRET` | Garmin-Anbindung | Nein — erfordert zusätzlich eine genehmigte Garmin-Bewerbung |
| `TELEGRAM_BOT_TOKEN` | Coach per Telegram | Nein |
| `WHATSAPP_TOKEN`/`PHONE_NUMBER_ID`/`VERIFY_TOKEN` | Coach per WhatsApp | Nein |

Für produktives Hosting (Vercel o.ä.): siehe [`../DEPLOYMENT.md`](../DEPLOYMENT.md).

## Sportart & Level wählen

Auf `/profil` wählt jede Person ihre Sportart (Laufsport, Rad, MTB, Triathlon,
Hyrox, Fitness, Fussball, MX, Ski) und ihr Level (Einsteiger/Amateur/Elite).
Das steuert direkt, welche Trainingsinhalte, Zonen, Tapering-Regeln und
Ernährungshinweise der Coach verwendet — siehe
[`../docs/TRAININGSWISSENSCHAFT.md`](../docs/TRAININGSWISSENSCHAFT.md) für die
wissenschaftliche Herleitung und `lib/framework.ts` für die Umsetzung. Der
Trainingsplan (`/plan`) wird daraus live generiert (`lib/planner.ts`), nicht
aus einer festen Liste.

## Geräte & Messenger verbinden

Auf `/verbindungen`:

- **Strava** — OAuth, "Jetzt synchronisieren" holt Aktivitäten der letzten 90 Tage.
- **Garmin** — OAuth2/PKCE, Code ist fertig, aber ungetestet — erfordert eine
  genehmigte Bewerbung im [Garmin Connect Developer Program](https://developer.garmin.com/gc-developer-program/).
- **Telegram** — "Verbinden" zeigt einen Ein-Klick-Link (`t.me/<bot>?start=CODE`), der den
  Bot direkt öffnet — auf dem Handy reicht Antippen von "Start", kein Eintippen von `/link`
  nötig. Setzt `TELEGRAM_BOT_USERNAME` voraus; ohne das fällt die Seite auf den manuellen
  `/link CODE`-Weg zurück.
- **WhatsApp** — gleiches Prinzip, Nachricht `LINK CODE` an die verbundene Nummer.
  Erfordert eine Meta-App mit WhatsApp Cloud API.

**iMessage wird bewusst nicht unterstützt** — es gibt keine offizielle API dafür;
inoffizielle Bridges verletzen Apples Nutzungsbedingungen.

### Telegram lokal testen ohne öffentliche URL

```bash
npm run bot
```

Nutzt Long-Polling (`scripts/telegram-bot.ts`) mit derselben Logik wie der
Produktions-Webhook (`lib/telegram.ts` / `lib/chatbot.ts`). Für produktives
Hosting läuft Telegram stattdessen über den Webhook (`app/api/telegram/webhook`),
da serverlose Hosts wie Vercel keine Dauerprozesse erlauben.

## Was ist echt, was ist noch offen?

| Bereich | Status |
|---|---|
| Login/Registrierung, Mehrbenutzer | **Echt** — Postgres, bcrypt, JWT-Session-Cookie |
| Sport-/Level-Auswahl, Trainingsplan-Generator | **Echt** — für alle 9 Sportarten, aus dem Framework hergeleitet |
| Coach-Chat, Essens-Analyse | **Echt** mit `ANTHROPIC_API_KEY` (Claude Opus 4.8) — sonst Demo-Antworten |
| Strava | **Echt** — OAuth + Sync, sobald `STRAVA_CLIENT_ID`/`SECRET` gesetzt sind |
| Telegram, WhatsApp | **Echt** — sobald Bot-Token bzw. Meta-App-Token gesetzt sind |
| Garmin | Code fertig, aber **ungetestet** — wartet auf Freigabe der Entwickler-Bewerbung |
| Wetter im Briefing | **Echt** (Open-Meteo, geocodiert den eingetragenen Wohnort) |
| Readiness-Score | **Echt berechnet**, aber ohne Garmin/manuelle Einträge bleiben die Werte leer (kein erfundener Ersatz) |
| Gesundheitsdaten (Schlaf/HRV/Ruhepuls) | Kommen aus Garmin — bis dahin leer |

Es gibt **keine Mock-/Demo-Daten mehr** im Programmfluss — neue Konten starten
leer und füllen sich ausschliesslich über echte Verbindungen oder manuelle Eingaben.

## Struktur

```
app/
  login/               Login & Registrierung
  profil/               Sport-/Level-Auswahl, Onboarding
  coach/                 Coach-Chat (persistiert in coach_messages)
  plan/                  Generierter Trainingsplan + Saisonkalender
  ernaehrung/            Essens-Foto-Analyse
  tools/                 Pace/Zonen/Riegel-Rechner
  verbindungen/          Strava/Garmin/Telegram/WhatsApp verbinden
  api/
    auth/                Signup/Login/Logout
    coach/, meal/        Claude-Endpunkte
    connections/         Strava-/Garmin-OAuth (authorize/callback)
    telegram/, whatsapp/ Webhooks

db/
  schema.ts              Drizzle-Schema (10 Tabellen)
  migrations/             SQL-Migrationen
  migrate.ts               Migrations-Runner (npm run db:migrate)

lib/
  auth.ts                 Passwort-Hashing, JWT-Sessions
  vault.ts                 AES-256-GCM-Verschlüsselung für OAuth-Tokens
  repo.ts                   Daten-Zugriffsschicht (alles nach userId gescoped)
  framework.ts              Trainings-Wissenschafts-Framework als Code
  planner.ts                Trainingsplan-Generator
  coach.ts                   Coach-Persönlichkeit + Athletenkontext
  chatbot.ts                  Geteilte Coach-Logik (Telegram + WhatsApp)
  strava.ts, garmin.ts          Provider-spezifische OAuth-/API-Clients
  telegram.ts, whatsapp.ts        Messenger-Anbindung
  readiness.ts                     Readiness-Score aus Gesundheitsdaten
  weather.ts                        Open-Meteo inkl. Geocoding
  actions.ts                         Server Functions (Formulare, Sync, Verknüpfung)

proxy.ts                Schützt alle Seiten ausser Login/Auth-APIs/Webhooks
scripts/telegram-bot.ts  Lokales Polling für Telegram (Alternative zum Webhook)
```
