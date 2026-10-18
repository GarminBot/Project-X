# AI-Coach — Web-App

AI-Trainingsbegleiter für Ausdauer- und Fitness-Sportarten (siehe [KONZEPT.md](../KONZEPT.md)
im Hauptordner). Mehrbenutzerfähig: jede Person registriert ein eigenes Konto,
wählt Sportart & Level und verbindet ihre eigenen Geräte/Konten.

## Lokal starten

Voraussetzung: eine Postgres-Datenbank ab Version 15 (lokal installiert oder gehostet, z.B. [Supabase](https://supabase.com) oder [Neon](https://neon.tech)).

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
| `WHOOP_CLIENT_ID`/`SECRET` | Whoop-Anbindung (Recovery/HRV/Schlaf) | Nein |
| `OURA_CLIENT_ID`/`SECRET` | Oura-Anbindung (Schlaf/HRV/Readiness) | Nein |
| `TELEGRAM_BOT_TOKEN` (+`_USERNAME`) | Coach per Telegram, Ein-Klick-Link | Nein |
| `WHATSAPP_TOKEN`/`PHONE_NUMBER_ID`/`VERIFY_TOKEN` (+`_DISPLAY_NUMBER`) | Coach per WhatsApp, Ein-Klick-Link | Nein |
| `CRON_SECRET` | Schützt die Cron-Routen (`/api/cron/*`), die ein externer Dienst per URL aufruft | Nein — ohne Wert bleiben die Endpunkte deaktiviert |
| `INTERNAL_SECRET` | Eigenes Geheimnis der internen Routen (`/api/internal/*`); fehlt es, gilt `CRON_SECRET` weiter | Nein |

Apple Health braucht keine Variablen — der Zugangstoken wird direkt in der App erzeugt.

Für produktives Hosting (Vercel o.ä.): siehe [`../DEPLOYMENT.md`](../DEPLOYMENT.md).

## Sportart & Level wählen

Auf `/profil` wählt jede Person ihre Sportart (Laufsport, Rad, MTB, Triathlon,
Hyrox, Fitness, Fussball, MX, Ski) und ihr Level (Einsteiger/Amateur/Elite).
Das steuert direkt, welche Trainingsinhalte, Zonen, Tapering-Regeln und
Ernährungshinweise der Coach verwendet — siehe
[`docs/TRAININGSWISSENSCHAFT.md`](docs/TRAININGSWISSENSCHAFT.md) für die
wissenschaftliche Herleitung und `lib/framework.ts` für die Umsetzung. Der
Trainingsplan (`/plan`) wird daraus live generiert (`lib/planner.ts`), nicht
aus einer festen Liste.

## Geräte & Messenger verbinden

Auf `/verbindungen`:

- **Strava** — OAuth, "Jetzt synchronisieren" holt Aktivitäten der letzten 90 Tage.
- **Garmin** — OAuth2/PKCE, Code ist fertig, aber ungetestet — erfordert eine
  genehmigte Bewerbung im [Garmin Connect Developer Program](https://developer.garmin.com/gc-developer-program/).
  Gesundheitsdaten-Sync ist noch nicht verdrahtet: Garmins Health API ist
  Push-/Webhook-basiert (Garmin schickt Daten an eine von dir registrierte
  URL), kein simples Abrufen wie bei Strava/Whoop/Oura — folgt, sobald die
  Bewerbung durch ist und der Webhook gebaut werden kann.
- **Whoop** — OAuth2, "Jetzt synchronisieren" holt Recovery/HRV/Ruhepuls/Schlaf
  der letzten 25 Tage. Wie Garmin nach bestem Wissen implementiert, aber
  **ungetestet** (kein eigener Whoop-Entwicklerzugang) — Endpunkte/Feldnamen vor
  produktivem Einsatz gegen [developer.whoop.com](https://developer.whoop.com) prüfen.
- **Oura Ring** — OAuth2, "Jetzt synchronisieren" holt Schlaf/HRV/Readiness.
  Ebenfalls **ungetestet**, gegen [cloud.ouraring.com/docs](https://cloud.ouraring.com/docs) prüfen.
- **Apple Health** — HealthKit hat keine Web-API. Der Weg ist die eigene
  Sync-App (`ios-sync/`, TestFlight), gekoppelt per QR-Code oder Ein-Tipp-Link;
  welche Typen sie liest, bestimmt der Server (`lib/healthkit/typen.ts`). Sie
  bringt auch mit, was andere Apps in Apple Health ablegen: Ernährung aus
  Cronometer, MyFitnessPal und Yazio (Tagesbilanz), Gewicht und Körperfett von
  der Withings-Waage. Der Kurzbefehl von früher wird nicht mehr angeboten.
- **Telegram** — "Verbinden" zeigt einen Ein-Klick-Link (`t.me/<bot>?start=CODE`), der den
  Bot direkt öffnet — auf dem Handy reicht Antippen von "Start", kein Eintippen von `/link`
  nötig. Setzt `TELEGRAM_BOT_USERNAME` voraus; ohne das fällt die Seite auf den manuellen
  `/link CODE`-Weg zurück.
- **WhatsApp** — gleiches Prinzip als Ein-Klick-`wa.me`-Link (braucht `WHATSAPP_DISPLAY_NUMBER`),
  sonst manuell `LINK CODE` an die verbundene Nummer. Erfordert eine Meta-App mit WhatsApp Cloud API.
- **Google Health** (seit 21.09.2026) — die Nachfolgerin der Fitbit Web API:
  Fitbit und Pixel Watch direkt, und über die Google-Health-App mit Health
  Connect alles, was ein Android-Telefon sonst sammelt (Zepp/Amazfit, Samsung,
  Xiaomi). Google-OAuth über ein eigenes Cloud-Projekt, alle Scopes nur lesend,
  Herkunft je Tag in `health_metrics.origin`. Einrichtung: DEPLOYMENT.md 10h.
- **Keine "geplant"-Liste mehr** (seit 18.10.2026): "Noch nicht verfügbar"
  auf `/verbindungen` zeigt nur, was aus fehlenden Zugangsdaten folgt. Die
  frühere Handliste (TrainingPeaks, Intervals.icu, MyFitnessPal/Cronometer,
  Withings) war veraltet — zwei davon liefen längst über Apple Health.

**iMessage wird bewusst nicht unterstützt** — es gibt keine offizielle API dafür;
inoffizielle Bridges verletzen Apples Nutzungsbedingungen.

Mehrere Gesundheitsquellen können gleichzeitig verbunden sein (z.B. Garmin +
Whoop) — Dashboard und Trainingsplan zeigen einen Umschalter, welche Quelle
gerade angezeigt wird (`lib/repo.ts` `getHealthMetricSources`/`getActivitySources`,
je Quelle eigene Zeilen dank `source`-Spalte).

### Telegram lokal testen ohne öffentliche URL

```bash
npm run bot
```

Nutzt Long-Polling (`scripts/telegram-bot.ts`) mit derselben Logik wie der
Produktions-Webhook (`lib/telegram.ts` / `lib/chatbot.ts`). Für produktives
Hosting läuft Telegram stattdessen über den Webhook (`app/api/telegram/webhook`),
da serverlose Hosts wie Vercel keine Dauerprozesse erlauben.

## Proaktives Morgen-Briefing

Der Coach kann sich jeden Morgen von selbst melden (Telegram/WhatsApp), statt
dass du das Dashboard öffnen musst — auf `/profil` aktivierbar, mit
Wunschuhrzeit. Technisch: `app/api/cron/morning-briefing` wird periodisch
aufgerufen (geschützt durch `CRON_SECRET`), prüft pro Nutzer, ob die Wunschzeit
erreicht ist und heute noch nichts verschickt wurde, und schickt dann eine
kurze Coach-Nachricht.

Zwei Wege, das periodische Aufrufen einzurichten:

1. **Externer Cron-Dienst** (z.B. das kostenlose cron-job.org, **der eigentliche
   Takt**) — alle 10 Minuten auf `/api/cron/activity-check?secret=<CRON_SECRET>`.
   Diese eine Route genügt für alles: sie synchronisiert und ruft danach
   `runDueProactiveWork()` auf, worin Morgengruss, Gesundheitsalarm,
   Nährstoff-Hinweis und geplante Erinnerungen stecken. Siehe DEPLOYMENT.md
   Abschnitt 13.
2. **Vercel Cron** (`vercel.json`, schon enthalten) — läuft automatisch als Netz
   darunter, auf dem Hobby-Tier aber nur **einmal täglich je Eintrag**.

Die früheren GitHub-Actions-Workflows sind entfernt: ihr Zeitplan ist nur
"best effort" (in diesem Projekt mit bis zu vier Stunden Lücke beobachtet) und
das Freikontingent ist endlich.

## Was ist echt, was ist noch offen?

| Bereich | Status |
|---|---|
| Login/Registrierung, Mehrbenutzer | **Echt** — Postgres, bcrypt, JWT-Session-Cookie |
| Sport-/Level-Auswahl, Trainingsplan-Generator | **Echt** — für alle 9 Sportarten, aus dem Framework hergeleitet |
| Coach-Chat, Essens-Analyse | **Echt** mit `ANTHROPIC_API_KEY` (Claude Opus 4.8) — sonst Demo-Antworten |
| Strava | **Echt** — OAuth + Sync, sobald `STRAVA_CLIENT_ID`/`SECRET` gesetzt sind |
| Telegram, WhatsApp | **Echt** — sobald Bot-Token bzw. Meta-App-Token gesetzt sind, inkl. Ein-Klick-Verknüpfung |
| Proaktives Morgen-Briefing | **Echt**, sobald `CRON_SECRET` gesetzt und ein Trigger (externer Cron-Dienst oder Vercel Cron) eingerichtet ist |
| Garmin | Code fertig, aber **ungetestet** — wartet auf Freigabe der Entwickler-Bewerbung; Gesundheitsdaten-Sync noch nicht gebaut (Push-Modell) |
| Whoop, Oura | OAuth + Sync code-fertig, aber **ungetestet** (kein eigener Entwicklerzugang) |
| Apple Health | **Echt**, sobald die iOS-Kurzbefehle-Automatisierung eingerichtet ist |
| Wetter im Briefing | **Echt** (Open-Meteo, geocodiert den eingetragenen Wohnort) |
| Readiness-Score & Dashboard-Trends | **Echt berechnet**, aber ohne verbundene Geräte/manuelle Einträge bleiben die Werte leer (kein erfundener Ersatz) |
| Gesundheitsdaten (Schlaf/HRV/Ruhepuls) | Kommen aus Whoop/Oura/Apple Health (Garmin folgt) — bis dahin leer |

Es gibt **keine Mock-/Demo-Daten mehr** im Programmfluss — neue Konten starten
leer und füllen sich ausschliesslich über echte Verbindungen oder manuelle Eingaben.

## Als App installieren (PWA)

Sniixx ist eine installierbare Web-App: Chrome und Edge (Windows, macOS, Android)
bieten „Installieren" an, Safari auf dem Mac „Zum Dock hinzufügen", auf dem iPhone
geht es in Safari über Teilen → „Zum Home-Bildschirm". Danach läuft dieselbe Seite
in einem eigenen Fenster mit eigenem Symbol — kein Store, kein Download, keine
zweite Codebasis. Der Athlet findet Knopf bzw. Anleitung unter `/profil` („Sniixx
als App") und im Menü.

Was dazugehört:

- `app/manifest.ts` — Name, Icons, Startadresse (`/`), Farben; Next liefert es
  unter `/manifest.webmanifest` und verlinkt es selbst.
- `app/layout.tsx` — Apple-Meta-Tags (iOS liest das Manifest nur halb),
  `theme-color` je Farbschema, und das Kopf-Skript, das Chromiums
  Install-Aufforderung festhält, bevor React hydriert ist.
- `app/icon.png`, `app/apple-icon.png`, `app/favicon.ico`, `public/marke/*.png` —
  alle aus der einen Quelle `public/marke/sniixx.svg`, erzeugt mit `npm run marke`.
  iOS und Android-maskable bekommen die bis in die Ecken gefüllte Fassung
  (sonst schwarze Ecken auf dem iPhone).
- `public/sw.js` — Service Worker, der NUR die Offline-Seite (`public/offline.html`)
  liefert; keine Seite, kein Skript, keine Daten werden zwischengespeichert.
  Registriert nur in Produktion (`npm run build && npm start`), im Dev-Server nie —
  ein Worker bleibt für `localhost:3000` registriert und würde jedes andere
  Projekt dort stören.
- `lib/pwa.ts` (Erkennung je Plattform, Texte, Install-Aufruf),
  `components/AppInstallieren.tsx` (Abschnitt auf `/profil`),
  `components/InstallMenueEintrag.tsx` (Menü), `components/PwaStart.tsx`.

`proxy.ts` lässt Manifest, Worker und Offline-Seite ohne Anmeldung durch —
`tests/pwa.test.mjs` hält das fest und prüft den Worker gegen sein Verhalten.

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
  freunde/               Trainingspartner: Einladungslink, Verfuegbarkeit, Vergleich, Verabredungen
  runclubs/              Runclubs beitreten, Laeufe waehlen (angelegt auf /admin/runclubs)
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
  vault.ts                 AES-256-GCM-Verschlüsselung für OAuth-Tokens
  repo.ts                   Daten-Zugriffsschicht (alles nach userId gescoped, Quellen-Filter)
  framework.ts              Trainings-Wissenschafts-Framework als Code
  planner.ts                Trainingsplan-Generator
  coach.ts                   Coach-Persönlichkeit + Athletenkontext
  chatbot.ts                  Geteilte Coach-Logik (Telegram + WhatsApp + Cron-Briefing)
  strava.ts, garmin.ts, whoop.ts, oura.ts   Provider-spezifische OAuth-/API-Clients
  telegram.ts, whatsapp.ts        Messenger-Anbindung
  readiness.ts                     Readiness-Score aus Gesundheitsdaten
  weather.ts                        Open-Meteo inkl. Geocoding
  actions.ts                         Server Functions (Formulare, Sync, Verknüpfung)
  partnerTermine.ts, partnerMatch.ts, partnerCheck.ts   Trainingspartner: Aufloesung, Vergleich, Eigen-Check (rein, ohne DB)
  partnerRepo.ts, runclubRepo.ts, partner.ts            Datenschicht und Handlungen (einladen, annehmen, vergleichen, Status)

components/
  Nav.tsx                 Desktop-Nav + Mobile-Bottom-Tab-Bar
  AppleHealthConnect.tsx   Zeigt das Apple-Health-Token einmalig (useActionState)

proxy.ts                Schützt alle Seiten ausser Login/Auth-APIs/Webhooks
scripts/telegram-bot.ts  Lokales Polling für Telegram (Alternative zum Webhook)
vercel.json              Vercel-Cron-Konfiguration fürs Morgen-Briefing
.github/workflows/       GitHub-Actions-Cron (empfohlener, tarifunabhängiger Trigger)
```

