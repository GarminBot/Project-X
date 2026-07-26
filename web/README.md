# AI-Coach â€” Web-App

AI-Trainingsbegleiter fÃ¼r Ausdauer- und Fitness-Sportarten (siehe [KONZEPT.md](../KONZEPT.md)
im Hauptordner). MehrbenutzerfÃ¤hig: jede Person registriert ein eigenes Konto,
wÃ¤hlt Sportart & Level und verbindet ihre eigenen GerÃ¤te/Konten.

## Lokal starten

Voraussetzung: eine Postgres-Datenbank (lokal installiert oder gehostet, z.B. [Neon](https://neon.tech)).

```bash
npm install
cp .env.example .env.local   # dann ausfÃ¼llen, siehe unten
npm run db:migrate           # legt alle Tabellen an
npm run dev
```

Dann http://localhost:3000 Ã¶ffnen, Konto registrieren.

## `.env.local` ausfÃ¼llen

Alle Variablen sind in [`.env.example`](.env.example) dokumentiert. Minimum fÃ¼r den Start:

| Variable | WofÃ¼r | Pflicht? |
|---|---|---|
| `DATABASE_URL` | Postgres-Verbindung | Ja |
| `APP_URL` | Basis-URL (lokal: `http://localhost:3000`) | Ja |
| `SESSION_SECRET` / `ENCRYPTION_KEY` | Login-Sessions & verschlÃ¼sselte Tokens | Ja (zufÃ¤llig generieren) |
| `ANTHROPIC_API_KEY` | Echter Coach statt Demo-Antworten | Nein â€” ohne Key lÃ¤uft Demo-Modus |
| `STRAVA_CLIENT_ID`/`SECRET` | Strava-Anbindung | Nein â€” Button zeigt sonst "nicht konfiguriert" |
| `GARMIN_CLIENT_ID`/`SECRET` | Garmin-Anbindung | Nein â€” erfordert zusÃ¤tzlich eine genehmigte Garmin-Bewerbung |
| `WHOOP_CLIENT_ID`/`SECRET` | Whoop-Anbindung (Recovery/HRV/Schlaf) | Nein |
| `OURA_CLIENT_ID`/`SECRET` | Oura-Anbindung (Schlaf/HRV/Readiness) | Nein |
| `TELEGRAM_BOT_TOKEN` (+`_USERNAME`) | Coach per Telegram, Ein-Klick-Link | Nein |
| `WHATSAPP_TOKEN`/`PHONE_NUMBER_ID`/`VERIFY_TOKEN` (+`_DISPLAY_NUMBER`) | Coach per WhatsApp, Ein-Klick-Link | Nein |
| `CRON_SECRET` | SchÃ¼tzt das proaktive Morgen-Briefing | Nein â€” ohne Wert bleibt der Endpoint deaktiviert |

Apple Health braucht keine Variablen â€” der Zugangstoken wird direkt in der App erzeugt.

FÃ¼r produktives Hosting (Vercel o.Ã¤.): siehe [`../DEPLOYMENT.md`](../DEPLOYMENT.md).

## Sportart & Level wÃ¤hlen

Auf `/profil` wÃ¤hlt jede Person ihre Sportart (Laufsport, Rad, MTB, Triathlon,
Hyrox, Fitness, Fussball, MX, Ski) und ihr Level (Einsteiger/Amateur/Elite).
Das steuert direkt, welche Trainingsinhalte, Zonen, Tapering-Regeln und
ErnÃ¤hrungshinweise der Coach verwendet â€” siehe
[`docs/TRAININGSWISSENSCHAFT.md`](docs/TRAININGSWISSENSCHAFT.md) fÃ¼r die
wissenschaftliche Herleitung und `lib/framework.ts` fÃ¼r die Umsetzung. Der
Trainingsplan (`/plan`) wird daraus live generiert (`lib/planner.ts`), nicht
aus einer festen Liste.

## GerÃ¤te & Messenger verbinden

Auf `/verbindungen`:

- **Strava** â€” OAuth, "Jetzt synchronisieren" holt AktivitÃ¤ten der letzten 90 Tage.
- **Garmin** â€” OAuth2/PKCE, Code ist fertig, aber ungetestet â€” erfordert eine
  genehmigte Bewerbung im [Garmin Connect Developer Program](https://developer.garmin.com/gc-developer-program/).
  Gesundheitsdaten-Sync ist noch nicht verdrahtet: Garmins Health API ist
  Push-/Webhook-basiert (Garmin schickt Daten an eine von dir registrierte
  URL), kein simples Abrufen wie bei Strava/Whoop/Oura â€” folgt, sobald die
  Bewerbung durch ist und der Webhook gebaut werden kann.
- **Whoop** â€” OAuth2, "Jetzt synchronisieren" holt Recovery/HRV/Ruhepuls/Schlaf
  der letzten 25 Tage. Wie Garmin nach bestem Wissen implementiert, aber
  **ungetestet** (kein eigener Whoop-Entwicklerzugang) â€” Endpunkte/Feldnamen vor
  produktivem Einsatz gegen [developer.whoop.com](https://developer.whoop.com) prÃ¼fen.
- **Oura Ring** â€” OAuth2, "Jetzt synchronisieren" holt Schlaf/HRV/Readiness.
  Ebenfalls **ungetestet**, gegen [cloud.ouraring.com/docs](https://cloud.ouraring.com/docs) prÃ¼fen.
- **Apple Health** â€” HealthKit hat keine Web-API. Stattdessen erzeugt "Verbinden"
  ein persÃ¶nliches Zugriffstoken; eine iOS-Kurzbefehle-Automatisierung schickt
  damit tÃ¤glich Schlaf/Ruhepuls/HRV an `app/api/connections/apple-health/ingest`.
  Anleitung erscheint direkt nach dem Klick.
- **Telegram** â€” "Verbinden" zeigt einen Ein-Klick-Link (`t.me/<bot>?start=CODE`), der den
  Bot direkt Ã¶ffnet â€” auf dem Handy reicht Antippen von "Start", kein Eintippen von `/link`
  nÃ¶tig. Setzt `TELEGRAM_BOT_USERNAME` voraus; ohne das fÃ¤llt die Seite auf den manuellen
  `/link CODE`-Weg zurÃ¼ck.
- **WhatsApp** â€” gleiches Prinzip als Ein-Klick-`wa.me`-Link (braucht `WHATSAPP_DISPLAY_NUMBER`),
  sonst manuell `LINK CODE` an die verbundene Nummer. Erfordert eine Meta-App mit WhatsApp Cloud API.
- **Weitere Anbieter** (Polar, Suunto, COROS, TrainingPeaks, Intervals.icu,
  MyFitnessPal/Cronometer, Withings, Google Kalender) stehen als ehrlich
  markierte "geplant"-EintrÃ¤ge auf der Seite â€” keine vorgetÃ¤uschte Funktion,
  aber mit Hinweis, was fÃ¼r eine echte Anbindung nÃ¶tig wÃ¤re.

**iMessage wird bewusst nicht unterstÃ¼tzt** â€” es gibt keine offizielle API dafÃ¼r;
inoffizielle Bridges verletzen Apples Nutzungsbedingungen.

Mehrere Gesundheitsquellen kÃ¶nnen gleichzeitig verbunden sein (z.B. Garmin +
Whoop) â€” Dashboard und Trainingsplan zeigen einen Umschalter, welche Quelle
gerade angezeigt wird (`lib/repo.ts` `getHealthMetricSources`/`getActivitySources`,
je Quelle eigene Zeilen dank `source`-Spalte).

### Telegram lokal testen ohne Ã¶ffentliche URL

```bash
npm run bot
```

Nutzt Long-Polling (`scripts/telegram-bot.ts`) mit derselben Logik wie der
Produktions-Webhook (`lib/telegram.ts` / `lib/chatbot.ts`). FÃ¼r produktives
Hosting lÃ¤uft Telegram stattdessen Ã¼ber den Webhook (`app/api/telegram/webhook`),
da serverlose Hosts wie Vercel keine Dauerprozesse erlauben.

## Proaktives Morgen-Briefing

Der Coach kann sich jeden Morgen von selbst melden (Telegram/WhatsApp), statt
dass du das Dashboard Ã¶ffnen musst â€” auf `/profil` aktivierbar, mit
Wunschuhrzeit. Technisch: `app/api/cron/morning-briefing` wird periodisch
aufgerufen (geschÃ¼tzt durch `CRON_SECRET`), prÃ¼ft pro Nutzer, ob die Wunschzeit
erreicht ist und heute noch nichts verschickt wurde, und schickt dann eine
kurze Coach-Nachricht.

Zwei Wege, das periodische Aufrufen einzurichten:

1. **Vercel Cron** (`vercel.json`, schon enthalten) â€” auf dem Hobby-Tier nur
   **einmal tÃ¤glich**, deshalb als grober Standard auf 06:00 UTC gestellt. Trifft
   individuelle Wunschzeiten damit nur ungefÃ¤hr.
2. **GitHub Actions** (`.github/workflows/morning-briefing.yml`, **empfohlen**) â€”
   lÃ¤uft stÃ¼ndlich, unabhÃ¤ngig vom Hosting-Tarif. Braucht zwei Repo-Secrets:
   `APP_URL` und `CRON_SECRET` (Settings â†’ Secrets and variables â†’ Actions).

## Was ist echt, was ist noch offen?

| Bereich | Status |
|---|---|
| Login/Registrierung, Mehrbenutzer | **Echt** â€” Postgres, bcrypt, JWT-Session-Cookie |
| Sport-/Level-Auswahl, Trainingsplan-Generator | **Echt** â€” fÃ¼r alle 9 Sportarten, aus dem Framework hergeleitet |
| Coach-Chat, Essens-Analyse | **Echt** mit `ANTHROPIC_API_KEY` (Claude Opus 4.8) â€” sonst Demo-Antworten |
| Strava | **Echt** â€” OAuth + Sync, sobald `STRAVA_CLIENT_ID`/`SECRET` gesetzt sind |
| Telegram, WhatsApp | **Echt** â€” sobald Bot-Token bzw. Meta-App-Token gesetzt sind, inkl. Ein-Klick-VerknÃ¼pfung |
| Proaktives Morgen-Briefing | **Echt**, sobald `CRON_SECRET` gesetzt und ein Trigger (Vercel Cron oder GitHub Actions) eingerichtet ist |
| Garmin | Code fertig, aber **ungetestet** â€” wartet auf Freigabe der Entwickler-Bewerbung; Gesundheitsdaten-Sync noch nicht gebaut (Push-Modell) |
| Whoop, Oura | OAuth + Sync code-fertig, aber **ungetestet** (kein eigener Entwicklerzugang) |
| Apple Health | **Echt**, sobald die iOS-Kurzbefehle-Automatisierung eingerichtet ist |
| Wetter im Briefing | **Echt** (Open-Meteo, geocodiert den eingetragenen Wohnort) |
| Readiness-Score & Dashboard-Trends | **Echt berechnet**, aber ohne verbundene GerÃ¤te/manuelle EintrÃ¤ge bleiben die Werte leer (kein erfundener Ersatz) |
| Gesundheitsdaten (Schlaf/HRV/Ruhepuls) | Kommen aus Whoop/Oura/Apple Health (Garmin folgt) â€” bis dahin leer |

Es gibt **keine Mock-/Demo-Daten mehr** im Programmfluss â€” neue Konten starten
leer und fÃ¼llen sich ausschliesslich Ã¼ber echte Verbindungen oder manuelle Eingaben.

## Struktur

```
app/
  login/               Login & Registrierung
  profil/               Sport-/Level-Auswahl, Onboarding, Morgen-Briefing-Einstellung
  coach/                 Coach-Chat (persistiert in coach_messages)
  plan/                  Generierter Trainingsplan + Saisonkalender
  ernaehrung/            Essens-Foto-Analyse
  tools/                 Pace/Zonen/Riegel-Rechner
  verbindungen/          Strava/Garmin/Whoop/Oura/Apple Health/Telegram/WhatsApp verbinden
  api/
    auth/                Signup/Login/Logout
    coach/, meal/        Claude-Endpunkte
    connections/         OAuth (authorize/callback) je Anbieter + Apple-Health-Ingest
    telegram/, whatsapp/ Webhooks
    cron/                Proaktives Morgen-Briefing

db/
  schema.ts              Drizzle-Schema (10 Tabellen)
  migrations/             SQL-Migrationen
  migrate.ts               Migrations-Runner (npm run db:migrate)

lib/
  auth.ts                 Passwort-Hashing, JWT-Sessions
  vault.ts                 AES-256-GCM-VerschlÃ¼sselung fÃ¼r OAuth-Tokens
  repo.ts                   Daten-Zugriffsschicht (alles nach userId gescoped, Quellen-Filter)
  framework.ts              Trainings-Wissenschafts-Framework als Code
  planner.ts                Trainingsplan-Generator
  coach.ts                   Coach-PersÃ¶nlichkeit + Athletenkontext
  chatbot.ts                  Geteilte Coach-Logik (Telegram + WhatsApp + Cron-Briefing)
  strava.ts, garmin.ts, whoop.ts, oura.ts   Provider-spezifische OAuth-/API-Clients
  telegram.ts, whatsapp.ts        Messenger-Anbindung
  readiness.ts                     Readiness-Score aus Gesundheitsdaten
  weather.ts                        Open-Meteo inkl. Geocoding
  actions.ts                         Server Functions (Formulare, Sync, VerknÃ¼pfung)

components/
  Nav.tsx                 Desktop-Nav + Mobile-Bottom-Tab-Bar
  AppleHealthConnect.tsx   Zeigt das Apple-Health-Token einmalig (useActionState)

proxy.ts                SchÃ¼tzt alle Seiten ausser Login/Auth-APIs/Webhooks
scripts/telegram-bot.ts  Lokales Polling fÃ¼r Telegram (Alternative zum Webhook)
vercel.json              Vercel-Cron-Konfiguration fÃ¼rs Morgen-Briefing
.github/workflows/       GitHub-Actions-Cron (empfohlener, tarifunabhÃ¤ngiger Trigger)
```

