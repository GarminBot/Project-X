# Deployment — vom GitHub-Repo zur laufenden App

Der Code ist so gebaut, dass er auf jedem Next.js-fähigen Host läuft (Vercel,
Railway, Fly.io, eigener Server) — nichts ist auf `localhost` fest verdrahtet,
alles läuft über Umgebungsvariablen. Diese Anleitung nutzt **Vercel** (der
naheliegende Next.js-Host, kostenloser Tier reicht für den Start) + **Neon**
(kostenlose gehostete Postgres-DB) als Beispiel — andere Kombinationen
funktionieren genauso.

## Was du brauchst

| Schritt | Wofür | Kosten |
|---|---|---|
| Postgres-Hosting (z.B. [Neon](https://neon.tech)) | Nutzerdaten, Trainings, Verbindungen | Kostenlos für den Start |
| Vercel-Account | App hosten | Kostenlos für den Start |
| Claude API-Key | Coach-Chat & Essens-Analyse | Nutzungsbasiert (~1–3 CHF/Nutzer/Monat laut KONZEPT.md) |
| Strava-App | Trainingsdaten-Import | Kostenlos, sofort |
| Telegram-Bot | Coach-Chat per Messenger | Kostenlos, sofort |
| Garmin-Entwickler-Zugang | Gesundheitsdaten | Kostenlos, aber Bewerbung + Prüfung durch Garmin (Vorlauf einplanen) |
| WhatsApp (Meta Cloud API) | Coach-Chat per WhatsApp | Kostenlos im Test-Tier, Business-Verifizierung für den produktiven Einsatz |

## 1. Datenbank hosten (Neon, Beispiel)

1. Auf [neon.tech](https://neon.tech) ein kostenloses Projekt anlegen.
2. Die angezeigte Connection-String kopieren (Format `postgresql://user:pass@host/db?sslmode=require`).
3. Das ist deine `DATABASE_URL` für Schritt 3.

## 2. App auf Vercel deployen

1. Auf [vercel.com](https://vercel.com) einloggen, **"Add New… → Project"**.
2. Das GitHub-Repo `GarminBot/Project-X` importieren.
3. **Root Directory** auf `web` setzen (die Next.js-App liegt im Unterordner).
4. Framework wird automatisch als Next.js erkannt — Build-Einstellungen unverändert lassen.
5. Noch **nicht** deployen — zuerst die Umgebungsvariablen eintragen (Schritt 3).

## 3. Umgebungsvariablen eintragen

In den Vercel-Projekteinstellungen unter **Environment Variables** alle Werte aus
[`web/.env.example`](web/.env.example) eintragen. Die wichtigsten:

| Variable | Wert |
|---|---|
| `DATABASE_URL` | Connection-String aus Schritt 1 |
| `APP_URL` | Deine Vercel-Domain, z.B. `https://mein-coach.vercel.app` (nach dem ersten Deploy bekannt — danach eintragen und neu deployen) |
| `SESSION_SECRET` | Neu generieren: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `ENCRYPTION_KEY` | Gleich generieren wie `SESSION_SECRET`, aber **anderer** Wert |
| `ANTHROPIC_API_KEY` | Dein Claude API-Key |

Die Provider-Variablen (Strava/Garmin/Telegram/WhatsApp) folgen in Schritt 5 —
ohne sie läuft die App bereits (Login, Sportart-/Level-Auswahl, Coach-Chat,
Essens-Analyse funktionieren sofort; die "Verbinden"-Buttons zeigen bis dahin
"nicht konfiguriert").

Danach **Deploy** klicken.

## 4. Datenbank-Migration ausführen

Einmalig, von deinem Rechner aus, mit der **Produktions-`DATABASE_URL`**:

```bash
cd web
DATABASE_URL="<Neon-Connection-String>" npm run db:migrate
```

(Unter Windows PowerShell: `$env:DATABASE_URL="..."; npm run db:migrate`)

Das legt alle Tabellen in der gehosteten DB an — danach kannst du dich auf der
gehosteten App registrieren.

## 5. Strava verbinden

1. [strava.com/settings/api](https://www.strava.com/settings/api) → App anlegen.
2. **Authorization Callback Domain**: nur die Domain ohne `https://`, z.B. `mein-coach.vercel.app`.
3. `Client ID` und `Client Secret` als `STRAVA_CLIENT_ID` / `STRAVA_CLIENT_SECRET` in Vercel eintragen, neu deployen.
4. Auf `/verbindungen` funktioniert "Verbinden" jetzt für jeden registrierten Nutzer.

## 6. Telegram verbinden

1. In Telegram `@BotFather` öffnen, `/newbot` senden, Namen wählen.
2. Token als `TELEGRAM_BOT_TOKEN` eintragen, Bot-Username (ohne @) als `TELEGRAM_BOT_USERNAME`. Neu deployen.
3. Webhook einmalig registrieren (ersetze TOKEN und APP_URL):
   ```bash
   curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=<APP_URL>/api/telegram/webhook"
   ```
4. Jeder Nutzer verknüpft seinen eigenen Chat über `/verbindungen` → Telegram → "Verbinden" —
   dank `TELEGRAM_BOT_USERNAME` erscheint dort ein Ein-Klick-Link, der den Bot direkt öffnet
   (auf dem Handy: antippen, "Start" antippen, fertig — kein `/link CODE` mehr nötig).

## 7. WhatsApp verbinden (optional)

1. Auf [developers.facebook.com](https://developers.facebook.com) eine App anlegen, Produkt **WhatsApp** hinzufügen.
2. Ein permanentes System-User-Token erzeugen (dauerhaft statt der 24h-Test-Tokens) → `WHATSAPP_TOKEN`.
3. Die Telefonnummer-ID aus dem Dashboard → `WHATSAPP_PHONE_NUMBER_ID`.
4. Ein beliebiges eigenes Token wählen → `WHATSAPP_VERIFY_TOKEN`. Neu deployen.
5. Im Meta-Dashboard unter **Webhooks**: URL `<APP_URL>/api/whatsapp/webhook`, Verify-Token = derselbe Wert wie oben.
6. Für den produktiven Einsatz über den Test-Kreis hinaus verlangt Meta eine Business-Verifizierung — das kann ich nicht stellvertretend erledigen.

## 8. Garmin verbinden (sobald genehmigt)

1. Bewerbung stellen: [developer.garmin.com/gc-developer-program](https://developer.garmin.com/gc-developer-program/) — kostenlos, aber Prüfung durch Garmin (Vorlauf einplanen, siehe KONZEPT.md §6).
2. Nach Freigabe: `Client ID`/`Client Secret` als `GARMIN_CLIENT_ID`/`GARMIN_CLIENT_SECRET` eintragen.
3. **Wichtig:** Die Endpunkt-URLs in `web/lib/garmin.ts` sind nach bestem Wissen vorbereitet, aber ungetestet (kein eigener Zugang vorhanden) — bei der Freigabe unbedingt gegen die dann im Garmin-Entwicklerportal angezeigte aktuelle Dokumentation prüfen.

## Mehrbenutzer-Test

Sobald Schritte 1–4 erledigt sind, ist die App bereit für mehrere Personen:

1. Jede Person ruft die Vercel-URL auf und registriert ein eigenes Konto.
2. Auf `/profil` wählt jede Person ihre Sportart, ihr Level und trägt ihr Ziel ein.
3. Auf `/verbindungen` verbindet jede Person ihre eigenen Konten (Strava/Telegram/etc.) — alle Daten sind pro Konto getrennt (siehe KONZEPT.md §3.2, "Vault"-Prinzip) und verschlüsselt gespeichert.
4. Coach-Chat, Trainingsplan und Dashboard sind sofort personalisiert nutzbar.
