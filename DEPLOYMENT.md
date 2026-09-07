# Deployment — vom GitHub-Repo zur laufenden App

Der Code ist so gebaut, dass er auf jedem Next.js-fähigen Host läuft (Vercel,
Railway, Fly.io, eigener Server) — nichts ist auf `localhost` fest verdrahtet,
alles läuft über Umgebungsvariablen. Diese Anleitung nutzt **Vercel** (der
naheliegende Next.js-Host, kostenloser Tier reicht für den Start) + **Supabase**
(kostenlose gehostete Postgres-DB) als Beispiel — genau die Kombination, auf der
das Projekt tatsächlich läuft. Andere Kombinationen (Neon, Railway, eigener
Server) funktionieren genauso; nur die Verbindungsstrings sehen anders aus.

## Was du brauchst

| Schritt | Wofür | Kosten |
|---|---|---|
| Postgres-Hosting ([Supabase](https://supabase.com) oder [Neon](https://neon.tech)) | Nutzerdaten, Trainings, Verbindungen | Kostenlos für den Start |
| Vercel-Account | App hosten | Kostenlos für den Start |
| OpenRouter-Account | Alle Modell-Aufrufe (Chat: DeepSeek V4 Flash, alles andere: GLM 5.3 Flash) | Nutzungsbasiert (~$4–6/Monat gesamt, siehe 12d) |
| Claude API-Key | Nur noch der manuelle Not-Schalter (siehe 12d) | Optional, bis 11.09.2026 |
| Strava-App | Trainingsdaten-Import | Kostenlos, sofort |
| Telegram-Bot | Coach-Chat per Messenger | Kostenlos, sofort |
| Garmin-Entwickler-Zugang | Gesundheitsdaten | Kostenlos, aber Bewerbung + Prüfung durch Garmin (Vorlauf einplanen) |
| Whoop-/Oura-Entwickler-App | Recovery/HRV/Schlaf | Kostenlos, sofortige Selbstregistrierung (kein Bewerbungsprozess wie Garmin) |
| WhatsApp (Meta Cloud API) | Coach-Chat per WhatsApp | Kostenlos im Test-Tier, Business-Verifizierung für den produktiven Einsatz |
| Externer Cron-Dienst (z.B. cron-job.org) | Hintergrund-Takt: Sync, Morgengruss, Rückmeldung nach dem Training | Kostenlos — siehe Abschnitt 13, **die einzige harte Taktgarantie** |

## 1. Datenbank hosten

Jede Postgres-Datenbank ab Version 15 funktioniert — die App nutzt `pg` und
Drizzle, also Standard-Postgres ohne providerspezifischen Treiber.

**Supabase (empfohlen, hier im Einsatz):** auf [supabase.com](https://supabase.com) ein Projekt anlegen
(Region in Europa wählen), das Datenbank-Passwort beim Anlegen notieren
— es wird danach nicht wieder angezeigt. Unter **Connect** stehen drei
Verbindungsstrings, und die Wahl ist entscheidend:

| Zweck | Host | Port |
|---|---|---|
| **App auf Vercel** | `aws-<region>.pooler.supabase.com` | **6543** (Transaction) |
| **Migrationen, Umzug, Wartung** | `aws-<region>.pooler.supabase.com` | **5432** (Session) |
| ~~Direktverbindung~~ | `db.<projekt>.supabase.co` | 5432 — **meist unbrauchbar** |

Die direkte Adresse ist **IPv6-only**. Vercel spricht IPv4, und die meisten
Heim- und Firmenanschlüsse ebenfalls — hier scheiterte sie mit `ENOTFOUND`.
Beide Wege laufen deshalb über den Pooler; er ist IPv4-erreichbar. Der
Unterschied liegt nur im Port: 6543 gibt eine Verbindung nach jeder Transaktion
zurück (richtig für kurzlebige Vercel-Aufrufe), 5432 hält sie für die ganze
Sitzung (nötig für Migrationen, die über mehrere Anweisungen laufen).

Prepared Statements sind auf 6543 nicht möglich; das betrifft uns nicht (siehe
Begründung in `web/db/index.ts`).

**Die Region steht nicht im Projektnamen.** `eu-central-2` kann zu
`aws-0-eu-central-2` gehören oder zu einer anderen Nummer — den String immer aus
dem **Connect**-Dialog kopieren. Stimmt sie nicht, antwortet Supabase mit
`Tenant or user not found`, was wie ein Passwortfehler aussieht.

**Sonderzeichen im Passwort URL-kodieren.** Ein `?` im Passwort beendet sonst
den Verbindungsstring und alles danach wird als Query gelesen (`?` → `%3F`,
`#` → `%23`, `@` → `%40`, `/` → `%2F`).

**Neon als Alternative:** auf [neon.tech](https://neon.tech) ein kostenloses
Projekt anlegen und den Connection-String kopieren
(`postgresql://user:pass@host/db?sslmode=require`). Dort gibt es keine
Pooler-Unterscheidung — derselbe String funktioniert für App und Migrationen.

Vor dem Umstellen prüfen, ob die Verbindung taugt. `.env.supabase` ist dabei
eine **Wegwerf-Datei nur für den Umzug** — sie enthält den String des ZIELS,
solange die App noch auf der alten Datenbank läuft. **Nach dem Umzug löschen:**
danach ist das Ziel die Produktion, steht in `.env.production.local`, und eine
zweite Datei mit denselben Zugangsdaten veraltet unbemerkt. (Genau das ist
passiert — nach dem Supabase-Umzug lag sie mit altem Passwort UND altem Port
noch monatelang herum.)

```bash
cd web && npm run db:check -- .env.supabase
```

Das meldet Port, Postgres-Version, Schreibrechte, `gen_random_uuid()` und den
Migrationsstand — und warnt, wenn die falsche der drei Adressen eingetragen ist.

### Von einer bestehenden Datenbank umziehen

Kein `pg_dump`: Quelle und Ziel können unterschiedliche Postgres-Hauptversionen
haben (Neon läuft auf 18, Supabase auf 15/17), und ein Dump abwärts ist nicht
unterstützt. Stattdessen wird das Schema aus den Migrationen neu gebaut und nur
die Daten kopiert.

```bash
cd web && npm run db:migrate -- .env.supabase
```
```bash
cd web && npm run db:umzug -- .env.production.local .env.supabase
```
```bash
cd web && npm run db:umzug -- .env.production.local .env.supabase --schreiben
```

Der mittlere Aufruf ist eine Trockenübung und schreibt nichts. Der letzte
kopiert und zählt danach beide Seiten gegeneinander. Geschrieben wird nur in
leere Tabellen — ein zweiter Lauf bricht ab, statt Duplikate anzulegen.

> **`ENCRYPTION_KEY` muss unverändert bleiben.** Alle Geräte-Tokens (Garmin,
> Strava, Polar, Kalender) liegen AES-verschlüsselt in der Datenbank. Ein
> anderer Schlüssel macht sämtliche Verbindungen unbrauchbar, und jeder Athlet
> müsste sie neu verbinden.

Danach in Vercel `DATABASE_URL` auf die Pooler-Adresse (6543) ändern und neu
deployen. Die alte Datenbank bleibt unangetastet — geht etwas schief, stellt man
die Variable einfach zurück.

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
| `OPENROUTER_API_KEY` | Schlüssel von openrouter.ai — seit dem GLM-Umbau (28.08.2026) läuft **alles** darüber (Chat auf DeepSeek Flash, alles andere auf GLM 5.3 Flash), siehe Schritt 12d |
| `ENABLE_OPENROUTER` | **`1` = Pflicht im Normalbetrieb.** Ohne die Variable fallen alle Aufgaben auf die Anthropic-Not-Schalter-Vorgaben zurück |
| `ANTHROPIC_API_KEY` | Nur noch der manuelle **Not-Schalter** (bis 11.09.2026 in Vercel belassen, danach entfernbar) — automatisch wird Anthropic nie mehr gerufen |
| `USDA_API_KEY` | Nährwert-Datenbank für die Essensfoto-Analyse (optional, kostenlos — siehe Schritt 12b) |
| `CRON_SECRET` | Zufallswert, schützt die Cron-Routen (`/api/cron/*`), die der externe Takt per URL aufruft — siehe Schritt 13 |
| `INTERNAL_SECRET` | ZWEITER, anderer Zufallswert für die internen Routen (`/api/internal/*`), **für Production UND Preview** — siehe Schritt 12 |
| `COACH_PROBEZEIT_AKTIV` | **Standard: nicht gesetzt = aus.** `1` schaltet die Probezeit scharf (Onboarding D3a/D4a): nach Tag 30 ab Abschluss der Einrichtung ruhen Coach und proaktive Nachrichten, der Sync läuft 14 Tage weiter, ab Tag 23 zeigt das Dashboard die Restlaufzeit. **Erst mit der Bezahlschranke setzen** — die Bestandskonten wären sonst sofort "abgelaufen" (`lib/probezeit.ts`; die Lage steht ohne Wirkung schon auf `/admin`) |

Die Provider-Variablen (Strava/Garmin/Whoop/Oura/Polar/Suunto/Kalender/Telegram/WhatsApp) folgen in
den Schritten weiter unten — ohne sie läuft die App bereits (Login,
Sportart-/Level-Auswahl, Coach-Chat, Essens-Analyse funktionieren sofort; die
"Verbinden"-Buttons zeigen bis dahin "nicht konfiguriert").

Danach **Deploy** klicken.

## 4. Datenbank-Migration ausführen

Einmalig, von deinem Rechner aus, mit der **Produktions-`DATABASE_URL`**:

```bash
cd web
npm run db:migrate -- .env.production.local
```

`web/.env.production.local` enthält dafür die Produktions-`DATABASE_URL` (die
Session-Pooler-Adresse, Port 5432). Die Datei ist gitignored und darf es
bleiben. Alternativ direkt: `DATABASE_URL="..." npm run db:migrate` (Windows
PowerShell: `$env:DATABASE_URL="..."; npm run db:migrate`).

Das legt alle Tabellen in der gehosteten DB an — danach kannst du dich auf der
gehosteten App registrieren.

## 4b. Zugriffsriegel gegen die Data API (Supabase) — läuft mit der Migration mit

Supabase stellt jedes Projekt automatisch über eine öffentliche HTTP-Schnittstelle
bereit (die **Data API**, PostgREST). Sie ist im Internet erreichbar und wartet nur
auf den **anon key** — und der ist per Design ein *öffentlicher* Schlüssel, den man
normalerweise in ein Frontend einbaut. Diese App benutzt ihn nirgends, aber der Weg
steht trotzdem offen.

**Row Level Security allein genügt dort nicht.** Am 28.08.2026 gegen die Produktion
gemessen: RLS war auf allen 25 Tabellen aktiv — und die Rolle `anon` konnte trotzdem
jede davon per `TRUNCATE` komplett leeren. RLS filtert `SELECT/INSERT/UPDATE/DELETE`;
**`TRUNCATE` läuft an der RLS-Prüfung vorbei**, solange die Rolle noch Tabellenrechte
hat. Supabase vergibt die per Voreinstellung an jede neue Tabelle.

Migration `0075_rls_riegel` schliesst das: RLS auf allen Tabellen, alle Rechte für
`anon` und `authenticated` entzogen, und die Voreinstellung so geändert, dass auch
**künftige** Tabellen nichts mehr bekommen. Du musst dafür nichts tun — Schritt 4
wendet sie mit an.

**Prüfen kannst du es jederzeit:**

```bash
npm run db:check .env.production.local
```

Erwartet werden diese drei Zeilen:

```
OK  RLS auf allen Tabellen in public aktiv
OK  anon/authenticated haben keinerlei Rechte auf public
OK  Neue Tabellen in public geben anon/authenticated nichts
```

Steht dort stattdessen ein **FEHLER** mit „Tabellenrechte für anon/authenticated
offen", hat ein Eingriff über das Supabase-Dashboard die Rechte neu vergeben. Dann
genügt ein erneutes `npm run db:migrate -- .env.production.local`.

**Empfohlen zusätzlich (1 Minute, Dashboard):** die Data API ganz abschalten, weil
diese App sie nicht braucht — Supabase → *Project Settings* → *Data API* → bei
*Exposed schemas* `public` entfernen. Das nimmt den Weg weg, statt ihn nur zu
verriegeln. Der Riegel in der Datenbank bleibt trotzdem sinnvoll: er gilt auch dann
noch, wenn die Einstellung jemand zurückdreht.

> Die App selbst ist davon nicht betroffen. Sie spricht die Datenbank ausschliesslich
> serverseitig als `postgres` an (die Rolle umgeht RLS), und wer was sehen darf,
> entscheidet weiterhin der Anwendungscode über `requireUser()` und den
> `userId`-Filter in jeder Repo-Funktion.

## 5. Strava verbinden

1. [strava.com/settings/api](https://www.strava.com/settings/api) → App anlegen.
2. **Authorization Callback Domain**: nur die Domain ohne `https://`, z.B. `mein-coach.vercel.app`.
3. `Client ID` und `Client Secret` als `STRAVA_CLIENT_ID` / `STRAVA_CLIENT_SECRET` in Vercel eintragen, neu deployen.
4. Auf `/verbindungen` funktioniert "Verbinden" jetzt für jeden registrierten Nutzer.

### Bestehende Verbindungen einmal erneuern (seit 28.08.2026)

Die App fragt Strava seit dem 28.08. zusätzlich um `profile:read_all`. Ohne
diesen Scope können zwei Coach-Werkzeuge nichts liefern:

- **`get_strava_gear`** (Schuhkilometer, Materialverschleiss) — `bikes`/`shoes`
  stehen nur in der *detaillierten* Athletenansicht, und die gibt es laut
  Strava-Doku nur mit diesem Scope.
- **`get_strava_zones`** (die in Strava eingestellten Puls- und Wattzonen) —
  `/athlete/zones` verlangt ihn ausdrücklich („Requires `profile:read_all`").

**Strava schreibt den Scope beim Verbinden fest.** Eine bestehende Freigabe
lässt sich nicht nachträglich erweitern — wer schon verbunden ist, muss auf
`/verbindungen` **einmal auf „Verbinden" klicken** (Trennen ist nicht nötig,
die neue Freigabe ersetzt die alte). Bis dahin melden die beiden Werkzeuge
jetzt im Klartext, dass die Profil-Freigabe fehlt — vorher sah das aus wie
„keine Ausrüstung hinterlegt", also wie ein normaler Leerzustand.

Alles andere (Aktivitäts-Sync, Segmente, Webhook) läuft unverändert weiter,
auch ohne Erneuerung.

## 6. Telegram verbinden

1. In Telegram `@BotFather` öffnen, `/newbot` senden, Namen wählen.
2. Token als `TELEGRAM_BOT_TOKEN` eintragen, Bot-Username (ohne @) als `TELEGRAM_BOT_USERNAME`. Neu deployen.
3. **Webhook-Geheimnis setzen** (wichtig, siehe Kasten unten): eine beliebige zufällige
   Zeichenkette als `TELEGRAM_WEBHOOK_SECRET` in Vercel eintragen, neu deployen.
4. Webhook einmalig registrieren (ersetze TOKEN, APP_URL und GEHEIMNIS):
   ```bash
   curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=<APP_URL>/api/telegram/webhook&secret_token=<GEHEIMNIS>"
   ```

   > **Warum das Geheimnis nötig ist.** Ohne `secret_token` ist die Webhook-Adresse für jeden
   > erreichbar, der sie kennt — und ein gefälschter Aufruf wird wie eine echte Nachricht des
   > Athleten behandelt. Der Coach führt daraufhin Werkzeuge aus: er kann Trainings ändern oder
   > löschen und Gedächtnis-Einträge entfernen. Ausserdem kostet jeder gefälschte Aufruf einen
   > bezahlten Modellaufruf. Solange `TELEGRAM_WEBHOOK_SECRET` nicht gesetzt ist, läuft der
   > Webhook weiter (damit nichts abrupt abreisst), schreibt aber bei jedem Aufruf eine Warnung
   > ins Log. Ist die Variable gesetzt, werden Aufrufe ohne passenden Header mit 401 abgewiesen.
5. Jeder Nutzer verknüpft seinen eigenen Chat über `/verbindungen` → Telegram → "Verbinden" —
   dank `TELEGRAM_BOT_USERNAME` erscheint dort ein Ein-Klick-Link, der den Bot direkt öffnet
   (auf dem Handy: antippen, "Start" antippen, fertig — kein `/link CODE` mehr nötig).

## 7. WhatsApp verbinden (optional)

1. Auf [developers.facebook.com](https://developers.facebook.com) eine App anlegen, Produkt **WhatsApp** hinzufügen.
2. Ein permanentes System-User-Token erzeugen (dauerhaft statt der 24h-Test-Tokens) → `WHATSAPP_TOKEN`.
3. Die Telefonnummer-ID aus dem Dashboard → `WHATSAPP_PHONE_NUMBER_ID`.
4. Ein beliebiges eigenes Token wählen → `WHATSAPP_VERIFY_TOKEN`. Neu deployen.
5. **App-Geheimnis** (App-Einstellungen → Grundlegendes → „Anzeigen") → `WHATSAPP_APP_SECRET`. **Pflicht**: der Webhook prüft damit Metas Signatur (`X-Hub-Signature-256`) und lehnt ohne gesetztes Geheimnis JEDEN eingehenden Aufruf ab. Das ist Absicht — ohne Prüfung könnte jeder, der die URL kennt, Nachrichten im Namen eines verknüpften Athleten einschleusen, und der Coach hat Werkzeuge mit Schreibzugriff (Plan ändern, Mahlzeiten erfassen).
6. Im Meta-Dashboard unter **Webhooks**: URL `<APP_URL>/api/whatsapp/webhook`, Verify-Token = derselbe Wert wie oben.
7. Für den produktiven Einsatz über den Test-Kreis hinaus verlangt Meta eine Business-Verifizierung — das kann ich nicht stellvertretend erledigen.

## 8. Garmin verbinden (sobald genehmigt)

1. Bewerbung stellen: [developer.garmin.com/gc-developer-program](https://developer.garmin.com/gc-developer-program/) — kostenlos, aber Prüfung durch Garmin (Vorlauf einplanen, siehe KONZEPT.md §6).
2. Nach Freigabe: `Client ID`/`Client Secret` als `GARMIN_CLIENT_ID`/`GARMIN_CLIENT_SECRET` eintragen.
3. **Wichtig:** Die Endpunkt-URLs in `web/lib/garmin.ts` sind nach bestem Wissen vorbereitet, aber ungetestet (kein eigener Zugang vorhanden) — bei der Freigabe unbedingt gegen die dann im Garmin-Entwicklerportal angezeigte aktuelle Dokumentation prüfen. Der eigentliche Gesundheitsdaten-Sync (Schlaf/HRV) ist zusätzlich noch nicht gebaut, da Garmins Health API push-/webhook-basiert ist (keine simple Abruf-API wie bei Strava/Whoop/Oura).

## 9. Whoop verbinden

1. App anlegen auf [developer-dashboard.whoop.com](https://developer-dashboard.whoop.com). **Wichtig:** der Login ist das normale WHOOP-Konto, und WHOOP verlangt vom App-Ersteller eine aktive Mitgliedschaft — sie muss aber NICHT dem Betreiber gehören: ein Tester, der bereits WHOOP nutzt, kann die App in ~5 Minuten anlegen und Client ID/Secret weitergeben. Die API selbst ist kostenlos. Ohne Freigabeprozess dürfen bis zu 10 WHOOP-Mitglieder verbinden; darüber hinaus braucht es die (ebenfalls kostenlose) App-Freigabe (developer.whoop.com → App Approval).
2. Redirect-URI eintragen: `<APP_URL>/api/connections/whoop/callback`. Benötigte Scopes (werden beim Verbinden angefragt): `offline read:recovery read:cycles read:sleep read:workout read:profile read:body_measurement`.
3. `Client ID`/`Client Secret` als `WHOOP_CLIENT_ID`/`WHOOP_CLIENT_SECRET` eintragen, neu deployen.
4. **Empfohlen — Webhook für Sofort-Updates:** in der App-Konfiguration unter "Webhooks" die URL `<APP_URL>/api/webhooks/whoop` eintragen und **Modellversion v2** wählen (kein API-Aufruf nötig, nur das Dashboard-Feld). Damit kommen neue Trainings (Coach-Rückmeldung) und die fertig gewertete Nacht (Morgen-Nachricht) sofort statt erst mit dem 10-Minuten-Cron. Die Events sind mit dem Client-Secret HMAC-signiert; die Route weist alles Unsignierte ab.
5. Synchronisiert werden Workouts (als Aktivitäten, beim ersten Sync 90 Tage rückwirkend), Recovery (HRV, Ruhepuls, Recovery-Score — auf dem Dashboard als "Recovery" beschriftet), Schlaf (echte Schlafzeit = Bett minus Wachzeit, Nächte zählen zum Aufwach-Tag; solange WHOOP die Nacht noch auswertet, gilt sie wie bei Garmin als vorläufig und die Morgen-Nachricht wartet) und das aktuelle Körpergewicht.
6. **Hinweis:** `web/lib/whoop.ts` ist gegen die offizielle OpenAPI-Spezifikation (v2) gebaut, aber ohne eigenen WHOOP-Account nicht live getestet — nach dem ersten echten Verbinden prüfen, ob "Jetzt synchronisieren" plausible Werte liefert.

## 10. Oura verbinden

1. App anlegen auf [cloud.ouraring.com/oauth/applications](https://cloud.ouraring.com/oauth/applications) — ebenfalls sofortige Selbstregistrierung.
2. Redirect-URI eintragen: `<APP_URL>/api/connections/oura/callback`.
3. `Client ID`/`Client Secret` als `OURA_CLIENT_ID`/`OURA_CLIENT_SECRET` eintragen, neu deployen.
4. Gleicher Hinweis wie bei Whoop: `web/lib/oura.ts` ist ungetestet — nach dem ersten Sync die Werte plausibilisieren.
5. Synchronisiert werden: Schlaf (nur die Nacht, keine Nickerchen), Ruhepuls und HRV aus der Nacht, der Readiness-Score, das Gewicht aus dem Profil, die Schritte je Tag (`daily_activity`) und Ouras VO2max-Schätzung (`vO2_max`) — alles unter den Scopes `daily` und `personal`, die der Verbinden-Knopf ohnehin anfordert. Ein 403 auf einer dieser Routen steht im Server-Log ("Oura: … nicht abrufbar"), die übrigen Werte kommen trotzdem an.

## 10b. Polar verbinden

1. Client anlegen auf [admin.polaraccesslink.com](https://admin.polaraccesslink.com) — Login ist das normale Polar-Flow-Konto. Ob Polar dafür ein Freigabeverfahren verlangt oder Gebühren erhebt, ist in der offiziellen Dokumentation **nicht** dokumentiert; nach fünf Minuten im Portal weisst du es. Es gilt die [Polar AccessLink Limited License Agreement](https://www.polar.com/en/legal/polar-api-agreement); Support: `b2bhelpdesk@polar.com`.
2. Redirect-URI eintragen: `<APP_URL>/api/connections/polar/callback`.
3. `Client ID`/`Client Secret` als `POLAR_CLIENT_ID`/`POLAR_CLIENT_SECRET` eintragen, neu deployen.
4. Der Athlet muss in seinem Polar-Konto ([account.polar.com](https://account.polar.com)) **alle Pflicht-Zustimmungen erteilt haben** — sonst antwortet Polar auf jeden Abruf mit einer Fehlermeldung, die auf `/verbindungen` im Klartext erscheint.
5. Synchronisiert werden: Trainings (letzte 30 Tage), Schlaf inkl. Phasen und Schlafscore, Nightly Recharge (HRV als RMSSD, Nachtpuls, Atemfrequenz), die Schritte je Tag (`/v3/users/activities`, nicht-transaktional) sowie aus den Körperdaten das Gewicht und die VO2max — das Gewicht nur, wenn Polar es als gemessen oder selbst eingetragen ausweist, nicht bei einer Polar-Schätzung; die VO2max im plausiblen Band, auf dem Dashboard als "laut Polar".
6. **Drei Dinge, die bei Polar anders sind als bei Garmin/WHOOP — beide auch in der App sichtbar:**
   - **Keine Historie.** Polar liefert ausschliesslich Daten, die **nach** dem Verbinden hochgeladen wurden. Die Trainingslast (CTL braucht 42 Tage) baut sich also erst ab dem Verbindungszeitpunkt auf. Eine anfangs leere Analyse ist kein Fehler.
   - **Kein Ruhepuls im üblichen Sinn.** Polars Nightly Recharge liefert den Durchschnittspuls über vier Stunden ab 30 Minuten nach dem Einschlafen. Der Wert wird mit eigener Methodenkennung gespeichert und deshalb **nie** gegen Garmin-Tage verglichen (sonst entstünde derselbe Messreihen-Bruch, der schon einmal eine Trainingsbereitschaft von 8/100 erzeugt hat). Polars `resting_heart_rate` aus dem Profil wird bewusst nicht verwendet — das ist eine Einstellung, kein Tagesmesswert.
   - **Keine Body Battery.** Polar hat keine Entsprechung auf der 0-100-Skala; das Feld bleibt für Polar leer, statt eine erfundene Umrechnung anzuzeigen.
7. **Tokens laufen nicht ab** (Polar stellt kein Refresh-Token aus). Ein Fehler "Zugriff wurde widerrufen" heisst deshalb wirklich Widerruf und ist nur durch erneutes Verbinden zu heilen. Beim Trennen meldet die App den Athleten bei Polar ab — das ist wichtig, sonst liesse sich später kein anderes Polar-Konto mehr verbinden.
8. **Hinweis:** `web/lib/polar.ts` ist gegen Polars offizielle OpenAPI-Spezifikation (AccessLink v3) gebaut, aber ohne eigenes Polar-Konto nicht live getestet — nach dem ersten echten Verbinden prüfen, ob "Jetzt synchronisieren" plausible Werte liefert.
9. **Nicht gebaut, aber möglich:** Polar-Webhooks (sofortige Meldung neuer Trainings und fertig gewerteter Nächte, statt im 10-Minuten-Takt) und Polars eigene Trainingslast "Cardio Load".

## 10c. Suunto verbinden

**Zuerst das Wichtigste: Suunto ist der einzige Anbieter hier ohne Selbstregistrierung.** Es gibt keinen Weg, sich einfach ein Client-ID-Paar zu holen wie bei Strava, Polar, WHOOP oder Oura.

1. **Partnerprogramm beantragen.** Formular auf suunto.com ausfüllen. Suuntos FAQ: Antwort *"within two weeks"* nach Annahme — und ausdrücklich nur für Organisationen, die ein kommerzielles oder nicht-kommerzielles Werkzeug bauen; **Privatnutzung ist ausgeschlossen**. Das ist derselbe Weg, an dem die Garmin-Anbindung dieses Projekts gescheitert ist (dort wurde am Ende die inoffizielle Route gewählt).
2. Nach der Freigabe auf [apizone.suunto.com](https://apizone.suunto.com) die **Development API** abonnieren (voller Funktionsumfang, kleinere Kontingente). Die Produktions-API kommt später über einen zweiten Antrag im Profil.
3. Redirect-URI in den OAuth-Einstellungen eintragen: `<APP_URL>/api/connections/suunto/callback`.
4. **Drei** Werte setzen, nicht zwei: `SUUNTO_CLIENT_ID`, `SUUNTO_CLIENT_SECRET` und `SUUNTO_SUBSCRIPTION_KEY` (Profil → *Subscriptions* → Primary Key). Suunto betreibt die API hinter Azure API Management; ohne den Abonnement-Schlüssel im Header `Ocp-Apim-Subscription-Key` antwortet das Gateway auf **jeden** Abruf mit 403, auch mit völlig gültigem Token. Fehlt einer der drei, blockiert die App das Verbinden bereits vorher, statt eine tote Verbindung anzulegen.
5. **Synchronisiert werden Trainings UND Schlaf** (letzterer über `GET /247samples/sleep` mit Phasen, Schlafscore, HRV und Nacht-Ruhepuls). **Achtung, Suuntos FAQ ist an dieser Stelle veraltet:** dort steht noch *"The Suunto Cloud API doesn't yet support the sleep data fetch/push"* — der Endpunkt existiert aber nachweislich. Am Gateway gemessen: `/247samples/sleep?from=..&to=..` antwortet mit 401 *missing subscription key* (also registriert), ein frei erfundener Pfad mit 404 *Resource not found*. **Methoden-Falle dabei:** ohne die Pflicht-Parameter `from`/`to` antwortet auch der echte Pfad mit 404, weil Azure API Management Vorgänge inklusive Pflicht-Query-Parameter abgleicht — wer Endpunkte ohne sie prüft, misst systematisch falsch-negativ.
6. **Zwei Suunto-Eigenheiten, beide auch in der App sichtbar:**
   - **Ruhepuls ist ein Nacht-MINIMUM** (`HRMin`), nicht Garmins gerechneter Tageswert und nicht Polars 4-Stunden-Mittel. Er wird mit eigener Methodenkennung gespeichert und deshalb **nie** gegen Garmin-Tage verglichen.
   - **Keine Body Battery.** Suuntos `Balance`/`StressState` haben keine dokumentierten Wertebereiche; das Feld bleibt leer, statt eine erfundene Umrechnung anzuzeigen.
7. **Tokens laufen nach 24 Stunden ab**, dafür gibt es Refresh-Tokens (genau umgekehrt zu Polar). Der Sync erneuert selbstständig; ein neu ausgestelltes Refresh-Token wird sofort gespeichert.
8. **Hinweis:** `web/lib/suunto.ts` ist gegen Suuntos eigene Dokumentation gebaut, aber ohne Partner-Zugang **nicht live getestet**. Die Feldnamen (`workoutKey`, `startTime` in Millisekunden, `totalTime` in Sekunden, `totalDistance` in Metern; beim Schlaf `DeepSleepDuration`/`LightSleepDuration`/`REMSleepDuration` in Sekunden, `HRMin`, `AvgHRV`) werden deshalb tolerant gelesen, und unbekannte Sportart-IDs landen sichtbar als "Training" im Log statt geraten zu werden.
9. **Nicht gebaut, aber möglich:** Erholung (`/247samples/recovery` — erst sinnvoll, wenn die Wertebereiche von `Balance`/`StressState` bekannt sind), Tagesaktivität (`/247samples/activity`, Schritte/Kalorien — hat im Projekt keinen Leser), Suunto-Webhooks (HMAC-SHA256-signiert, sofortige Meldung statt 10-Minuten-Takt) und der FIT-Datei-Download für Rundenzeiten.

## 10d. Zwift und MyWhoosh (Indoor-Plattformen)

**Keine Vercel-Konfiguration nötig** — kein API-Schlüssel, kein Partnerprogramm. Beide
laufen über E-Mail und Passwort, wie Garmin. Der Athlet trägt sie auf `/verbindungen`
selbst ein; das Passwort wird **nicht gespeichert**, nur das zurückkommende Token
(verschlüsselt im Vault).

**Bevor du das anbietest, drei Dinge, die belegt sind:**

1. **Die meisten Athleten brauchen es nicht.** Beide Plattformen laden jede Fahrt
   automatisch zu Strava hoch — mit Watt, normalisierter Leistung, Maximalwatt und
   Ø-Puls. An echten Produktionsdaten gemessen wurden **42 von 42** Indoor-Paaren
   korrekt zusammengeführt. Wer Strava oder Garmin verbunden hat, sieht seine
   Zwift-Fahrten längst.
2. **Zwifts Nutzungsbedingungen verlangen eine vorherige schriftliche Genehmigung**
   für Anwendungen, die mit der Plattform sprechen. Es gibt dafür eine dokumentierte
   Adresse: `five-o@zwift.com`, laut Zwifts eigener ToS-FAQ fallweise erteilt. Für
   Athleten in der Schweiz, dem UK und dem EWR gilt die mildere Europa-Fassung
   (Sperre nur bei „materially or repeatedly", höchstens 90 Tage, **keine
   Abo-Belastung während der Sperre**). Eine Sperre träfe das **Konto des Athleten**,
   nicht den Betreiber — deshalb steht die Aufklärung dazu über dem Passwortfeld.
3. **MyWhoosh hat keine Token-Erneuerung.** Der Login gibt zwar ein `RefreshToken`
   zurück, aber es gibt keinen Endpunkt, um es einzulösen. Läuft der Zugang ab,
   verbindet der Athlet einmal neu. Die Lebensdauer wird aus dem JWT gelesen, nicht
   geschätzt — sie steht nach dem ersten Verbinden in `connections.expires_at`.

**Was beide in der App sind:** *Zusatzquellen* (`ZUSATZ_QUELLEN` in
`lib/sourcePriority.ts`). Sie decken nur Rollentrainer-Fahrten ab und werden deshalb
**nie** die geltende Quelle — sonst verschwänden alle Läufe und Aussenfahrten. Sie
zählen statt dessen immer zusätzlich mit, und die Duplikat-Erkennung führt sie mit der
Strava-Kopie zusammen. Im Quellen-Umschalter erscheinen sie bewusst nicht.

**Wenn nach dem Verbinden nichts ankommt:** auf `/verbindungen` steht unter der Karte
die Sync-Spur mit dem Grund im Klartext. Ändert ein Anbieter seine Feldnamen, meldet
das Log die **tatsächlichen** Schlüssel der Antwort (`kein Feld lesbar. Schluessel:
…`) — dann ist die Korrektur eine Zeile in der Kandidatenliste in `lib/zwift.ts` bzw.
`lib/mywhoosh.ts` und keine Rateaufgabe.

## 10d. Wahoo verbinden

**Wie Suunto: keine Selbstregistrierung.** Wahoos Dokumentation verlangt ein Konto im Developer-Portal, und produktive Apps *"will have to go through a review process with Wahoo Fitness"*.

1. Konto auf [developers.wahooligan.com](https://developers.wahooligan.com) anlegen, App eintragen, Freigabe abwarten.
2. Redirect-URI eintragen: `<APP_URL>/api/connections/wahoo/callback`.
3. `WAHOO_CLIENT_ID` und `WAHOO_CLIENT_SECRET` setzen. Fehlt einer der beiden, blockiert die App das Verbinden vorher, statt eine tote Verbindung anzulegen.
4. **Wahoo ist ein Trainings-, kein Gesundheitsanbieter.** Die Cloud API liefert abgeschlossene Einheiten mit ihrer Zusammenfassung — kein Schlaf, keine HRV, keinen Ruhepuls, keine Rundenliste. Deshalb schreibt der Sync nur in `activities` und nichts in `health_metrics`.
5. **Der eigentliche Gewinn ist Normalized Power.** Wahoo liefert sie bei Rad-Einheiten direkt mit (`power_bike_np_last`); über den Umweg Strava fehlt sie ohne Premium-Konto. Wer sein ELEMNT ohnehin zu Strava oder Garmin hochlädt, bekommt sonst keine neuen Felder — dieselbe Einheit kommt dann über zwei Wege, und die Duplikat-Zusammenführung räumt das auf.
6. **Der Zugriff läuft nach zwei Stunden ab.** Die Erneuerung ist deshalb Pflicht und passiert automatisch; sie hängt am Scope `offline_data`. Stellt Wahoo beim Verbinden kein Erneuerungs-Token aus, legt die App die Verbindung **gar nicht erst an** und sagt warum — sonst hörte sie am selben Nachmittag auf zu liefern, ohne dass jemand etwas falsch gemacht hätte.
7. **Webhook (optional, empfohlen):** im Portal `<APP_URL>/api/webhooks/wahoo` eintragen und denselben Token wie in `WAHOO_WEBHOOK_TOKEN` hinterlegen. Dann kommt die Einordnung sofort nach dem Training statt im 10-Minuten-Takt. **Sicherheitlich schwächer als bei WHOOP, und das gehört gesagt:** Wahoo signiert seine Events nicht, der Token im Rumpf ist der einzige Schutz. Deshalb liest die Route die Nutzlast ausschliesslich als Auslöser — was gespeichert wird, holt der anschliessende Sync mit dem eigenen Athleten-Token. Selbst mit geleaktem Token lässt sich damit kein erfundenes Training einschleusen.
8. **Was ohne Zugang trotzdem gemessen wurde** (alle Aufrufe unauthentifiziert bzw. mit erfundenen Zugangsdaten, also ohne Wirkung): `GET /v1/workouts` und `GET /v1/user` antworten mit **401 `Invalid access token`** — die Adressen existieren; ein frei erfundener Pfad antwortet dagegen mit 404, die Gegenprobe trägt also. Und der Token-Endpunkt liest die Zugangsdaten nachweislich aus dem **Rumpf**, obwohl Wahoos Beispiele sie als Query zeigen: ohne `redirect_uri` kommt `400 invalid_request "Missing required parameter: redirect_uri."`, mit ihm `401 invalid_client`, und der Erneuerungs-Rumpf ergibt `400 invalid_grant` statt einer Parameter-Beschwerde. Beide Grant-Typen sind damit vollständig. Genau diese Messung hätte bei Suunto einen toten Host (`cloudapi.suunto.comv3`) sofort aufgedeckt.
9. **Hinweis:** `web/lib/wahoo.ts` ist im Übrigen gegen Wahoos eigene Dokumentation gebaut, aber ohne Freigabe **nicht live getestet** — es gab nie eine echte Antwort mit Daten. Drei Eigenheiten sind deshalb ausdrücklich abgesichert und geprüft (`web/tests/wahoo.test.mjs`): alle Dezimalwerte kommen als Zeichenkette (ein stumpfer Cast machte aus einem fehlenden Wert eine gemessene Null), `starts` ist UTC während die Zeitzone in der Zusammenfassung steht (sonst rutscht jede Abendeinheit auf den Folgetag), und die Liste hat keinen Datumsfilter — der Abruf verlässt sich auf Wahoos Zusage, immer absteigend nach `starts` zu sortieren.
10. **Nicht gebaut, aber möglich:** der FIT-Datei-Download (`workout_summary.file.url`) für Runden und Zeitreihen, Wahoos eigene Trainingslast `power_bike_tss_last`, und Trainingspläne (Scope `workouts_write` — diese Anbindung liest bewusst nur).

## 11. Apple Health verbinden (inkl. Cronometer-Ernährung)

**Keine Vercel-Konfiguration nötig**, kein API-Schlüssel — läuft rein über `APP_URL`,
das schon gesetzt ist.

**Warum es keinen "Verbinden"-Knopf wie bei Strava gibt:** Apple bietet für HealthKit
keine Web-, REST- oder OAuth-Schnittstelle
([developer.apple.com/documentation/healthkit](https://developer.apple.com/documentation/healthkit)).
Gesundheitsdaten verlassen das iPhone ausschliesslich, wenn eine App **auf dem Gerät**
sie verschickt. Ein serverseitiger Login ist damit prinzipiell unmöglich — unabhängig
von jedem Schlüssel.

**Zwei Wege, beide auf `/verbindungen` fertig verdrahtet:**

**Weg A — der fertige Kurzbefehl (kostenlos, für immer).** Der Betreiber erstellt ihn
EINMAL (Anleitung unten) und teilt ihn als iCloud-Link. Danach ist es für jeden
Athleten: Kurzbefehl hinzufügen (1 Tipp) → "Verbinden" (1 Tipp — der Knopf führt den
Kurzbefehl über Apples `shortcuts://run-shortcut`-Schema einmal aus und übergibt die
persönliche Adresse als Eingabe, nichts wird abgetippt) → tägliche Automation anlegen
(~30 Sekunden von Hand). **Weiter lässt es sich prinzipiell nicht automatisieren:**
unsignierte Kurzbefehl-Dateien importiert iOS seit Version 15 gar nicht mehr (signieren
kann nur `shortcuts sign` auf einem Mac), und persönliche Automationen lassen sich
weder teilen noch exportieren noch programmatisch anlegen — das ist Apples Grenze,
keine unsere.

**Weg B — Health Auto Export (bequemer, aber kostenpflichtig).** Die REST-Übertragung
ist dort eine Premium-Funktion: 7 Tage Test, danach einmalig 24.99 $ (Lifetime, kein
Abo — help.healthyapps.dev/en/health-auto-export/faq). Nach Ablauf des Tests hört die
Übertragung KOMMENTARLOS auf; auf `/verbindungen` sieht man das nur an "Letzter Eingang
… seither ist nichts mehr gekommen". Eine dauerhaft kostenlose App für genau diese
Funktion existiert nicht (geprüft am 28.08.2026: auch HealthSave und Health Export Pro
verkaufen den Hintergrund-Push, jeweils ~25 $ einmalig; Open Wearables ist nur ein
SDK). Einrichtung:

1. Auf `/verbindungen` bei Apple Health auf "Verbinden" klicken → die persönliche
   Adresse erscheint (enthält das Token, wird nur einmal angezeigt).
2. Auf dem iPhone **Health Auto Export** aus dem App Store laden und den Zugriff auf
   Apple Health erlauben.
3. Dieselbe Seite **auf dem iPhone** öffnen und die zwei Knöpfe antippen. Sie öffnen einen
   Deep-Link (`com.HealthExport://automation?...`, offiziell dokumentiert unter
   help.healthyapps.dev/en/health-auto-export/automations/deep-link), der die
   REST-API-Automatisierung fertig eingerichtet ANLEGT — Adresse und Token sind schon
   drin. Zwei Knöpfe, weil eine Automatisierung genau einen Datentyp hat:
   `healthMetrics` und `workouts`.
4. Nur falls das nichts tut: in der App **Automations → + → REST API**, Adresse einsetzen,
   Format **JSON**, Period **Today**. Daten auswählen: **Sleep Analysis, Resting Heart
   Rate, Heart Rate Variability**, dazu **Workouts** (Apple Watch) und für die Ernährung
   **Dietary Energy, Carbohydrates, Protein, Total Fat**.
5. **Run Now** antippen — kommt `"ok": true` zurück, steht die Verbindung. Die Antwort
   listet unter `erkannt` auf, welche Werte tatsächlich ankamen, und unter `ignoriert`,
   was mitgeschickt, aber nicht verwertet wurde.

### Den "AI-Coach Sync"-Kurzbefehl einmalig erstellen (Betreiber, ~15 Minuten)

Auf einem iPhone in der Kurzbefehle-App einen neuen Kurzbefehl anlegen. **Name exakt
`AI-Coach Sync`** — der Verbinden-Knopf auf `/verbindungen` findet ihn ausschliesslich
über diesen Namen (`web/lib/appleShortcutLink.ts`). Aktionen in dieser Reihenfolge:

Zwei Namens-Fallen vorweg (beide auf echten Geräten aufgeschlagen): die Health-App
heisst auch auf Deutsch **"Health"** — die Lese-Aktion findet man deshalb nur mit dem
Suchbegriff `Health` und sie heisst **"Healthwerte suchen"** (nicht "Gesundheitsdaten
…"; "Healthwert protokollieren" ist die falsche, die schreibt). Und "Datei abrufen"
wurde von Apple aufgeteilt — die richtige Aktion heisst **"Datei aus Ordner abrufen"**.
Health-Aktionen gibt es nur auf dem iPhone (nicht am Mac, iPad nur mit neuerem iPadOS).

1. **Wenn** — Eingabe: *Kurzbefehl-Eingabe*, Bedingung: *hat einen Wert*.
2. **Im Wenn-Zweig** (läuft nur beim Verbinden-Knopf): **Datei sichern** — Inhalt:
   *Kurzbefehl-Eingabe*, "Beim Sichern fragen" AUS, Zielpfad `AI-Coach/adresse.txt`
   (ohne führenden Schrägstrich), "Überschreiben, falls Datei vorhanden" EIN. Danach
   **Benachrichtigung anzeigen** ("AI-Coach verbunden ✓").
3. **Im Sonst-Zweig** (der tägliche Lauf):
   1. **Datei aus Ordner abrufen** — Ordner: **Shortcuts** (der Standard; genau dorthin
      schreibt auch "Datei sichern"), Dateipfad `AI-Coach/adresse.txt` — Zeichen für
      Zeichen derselbe wie beim Sichern. (Scheitert der Lauf genau hier, wurde der
      Verbinden-Knopf nie angetippt — das gehört so.)
   2. **Healthwerte suchen**: Typ **Ruheherzfrequenz**, sortiert nach Startdatum,
      neueste zuerst, Limit 1.
   3. Dasselbe für **Herzfrequenzvariabilität** und **Gewicht/Körpermasse**.
   4. **Healthwerte suchen**: Typ **Schlafanalyse**, Filtermodus "Alle Filter" mit drei
      Bedingungen: *Wert ist nicht "Im Bett"*, *Wert ist nicht "Wach"*, *Startdatum in
      den letzten 18 Stunden*; kein Limit → danach **Statistik berechnen: Summe**.
      (Bewusst "ist nicht" statt *Wert ist "Im Schlaf"*: die Apple Watch schreibt
      Kernschlaf/Tiefschlaf/REM als einzelne Werte — ein "Im Schlaf"-Filter fände bei
      ihr NICHTS, und ganz ohne Filter zählen "Im Bett"-Segmente doppelt. Beim Test
      unten die Stundenzahl auf Plausibilität prüfen; kommt sie als Minuten oder als
      "7 Std. 24 Min.", eine Aktion **Masseinheit umwandeln → Stunden** dahintersetzen.)
   5. **Text**-Aktion:
      `[Datei]&sleepHours=[Statistik]&restingHr=[Ruhepuls]&hrv=[HRV]&weightKg=[Gewicht]`
      — alles per "Variable auswählen" einsetzen; `[Datei]` ist die gespeicherte
      Adresse, und beim Schlaf gehört das STATISTIK-Ergebnis hinein, nicht die rohe
      Schlaf-Suche. Tipp gegen Verwechslung (vier gleich aussehende
      "Healthwerte"-Bausteine): die eingesetzten Bausteine antippen → "Umbenennen"
      (RUHEPULS, HRV, GEWICHT, SCHLAF). Eine leere Variable ist harmlos (der Server
      liest leere Parameter als "kein Wert").
   6. **Inhalte von URL abrufen** mit diesem Text (Methode GET, nichts weiter). Beim
      ersten Test ein **Ergebnis anzeigen** dahintersetzen, um die Antwort zu sehen
      (`"ok": true`, `gespeichert`, ggf. `verworfen`) — danach kann diese Anzeige weg.
4. **Testen:** auf `/verbindungen` "Verbinden" → den Knopf "Verbinden (1 Tipp)" antippen
   (er steht auch schon, BEVOR `APPLE_HEALTH_SHORTCUT_URL` gesetzt ist — genau für
   diesen Test) → Benachrichtigung "verbunden" → den Kurzbefehl einmal von Hand
   ausführen → auf `/verbindungen` erscheint "Letzter Eingang … gespeichert".
5. **Teilen:** Kurzbefehl gedrückt halten → **Teilen** → **iCloud-Link kopieren** → den
   Link in Vercel als `APPLE_HEALTH_SHORTCUT_URL` eintragen, neu deployen. Der Link ist
   ein SCHNAPPSCHUSS: nach jeder Änderung am Kurzbefehl einen neuen Link erzeugen und
   die Variable aktualisieren — der alte Link verteilt sonst die alte Fassung weiter.

Die Athleten-Automation (Kurzbefehle → Automation → + → Tageszeit, täglich, "Sofort
ausführen", Kurzbefehl "AI-Coach Sync") steht als Schritt 3 direkt auf `/verbindungen`.
Hinweis zur Verlässlichkeit: iOS führt Tageszeit-Automationen nur bei entsperrtem bzw.
kürzlich benutztem Gerät pünktlich aus — der genaue Zeitpunkt schwankt, und ein
verpasster Lauf holt am Folgetag nach (der Ingest nimmt jeden Tag einzeln entgegen).

**Erweiterung im selben Kurzbefehl: Cronometer-Ernährung (kostenlos).** Cronometer
schreibt seine Tagessummen nach Apple Health; der Kurzbefehl liest sie dort wie den
Ruhepuls. Vier weitere "Health-Messungen suchen" + je "Summe berechnen": Typen
**Dietary Energy** (Einheit zwingend **kcal** — der Kurzbefehl-Weg rechnet kJ NICHT um,
anders als der App-Weg), **Carbohydrates**, **Protein**, **Total Fat** (je **g**);
Filter jeweils *Startdatum ist heute*, kein Limit. Die Text-Aktion um
`&calories=…&carbs=…&protein=…&fat=…` ergänzen. Dazu eine **zweite Automation am
Abend** (z.B. 21:30, gleicher Kurzbefehl): morgens ist der Ess-Tag noch leer — der
Morgenlauf schickt leere Ernährungsfelder (harmlos, es entsteht keine Null-Bilanz),
der Abendlauf liefert die volle Tagessumme, und der Nährstoff-Check bekommt den
frischen Eingang, den seine 150-Minuten-Sperre verlangt. **Erst erweitern, dann
teilen** — der iCloud-Link ist ein Schnappschuss.

**Erweiterung: Schritte, VO2max und Schlafphasen (kostenlos, seit 28.08.2026).**
Drei weitere Werte mit echtem Abnehmer in der Engine — Schritte wählen die
Alltagsaktivität im Tagesenergiebedarf (lib/tdee.ts, PAL-Stufe; vorher nur aus
Garmin), VO2max erscheint im Coach-Kontext, die Phasen unter dem Schlaf wie bei
Garmin/Polar/WHOOP:

- **Schritte:** "Healthwerte suchen" Typ **Step Count**, *Startdatum ist heute*,
  kein Limit → **Summe** → Text: `&steps=…`. ACHTUNG Doppelzählung: iPhone UND
  Watch schreiben Schritte — mit Watch einen Quelle-Filter setzen (Quelle ist
  die Watch), sonst zählt beides zusammen. Gehört in die ABEND-Automation
  (morgens wäre der Tagesstand fast null; ein späterer Push überschreibt den
  früheren desselben Tages).
- **VO2max:** Typ **VO2 Max** (bzw. "Cardio Fitness"), *letzte 90 Tage*,
  Neueste zuerst, Limit 1 → Text: `&vo2max=…`. Einheit ml/kg·min.
- **Schlafphasen** (nur sinnvoll mit Watch): drei weitere Schlaf-Suchen wie die
  bestehende, aber Filter *Wert ist "Tiefschlaf"* / *"REM-Schlaf"* /
  *"Kernschlaf"* → je **Summe** (Stunden) → Text: `&sleepDeepHours=…`
  `&sleepRemHours=…` `&sleepCoreHours=…` (optional `&sleepAwakeHours=…` mit
  *Wert ist "Wach"*). Der Server speichert Minuten unter denselben Feldnamen
  wie Garmin — Apples Kernschlaf zählt als Leichtschlaf.

Der App-Weg (Health Auto Export) liefert alle drei automatisch mit, sobald in
"Select Health Metrics" zusätzlich **Step Count** und **VO2 Max** angehakt sind
(die Phasen stecken in Sleep Analysis). Unplausibles wird sichtbar verworfen
(`verworfen` in der Antwort): Schritte 0–100'000, VO2max 15–95.

**Trainings der Apple Watch gehen NICHT per Kurzbefehl** — "Health-Messungen suchen"
liest Messwerte, aber keine Trainings-Objekte (genau wegen dieser Apple-Lücke gibt es
einen Markt an Zusatz-Apps dafür). Zwei echte Wege: mit der **Strava-App auf der
Watch** aufzeichnen (kostenlos — läuft über den bestehenden Strava-Weg inkl.
Sofort-Webhook und voller Auswertung), oder **Health Auto Export** mit der
Workouts-Automation (24.99 $ einmalig — der Parser verarbeitet die Trainings längst).

**Cronometer:** dort einmalig **Mehr → Apps & Geräte verbinden → Apple Health**
aktivieren. Cronometer schreibt seine Tagessummen dann nach Apple Health und sie kommen
über denselben Weg hier an — als *eine* Tagesbilanz (Quelle `Cronometer`), die die
geschätzten Foto-/Chat-Einträge desselben Tages in der Bilanz **ersetzt** statt sich zu
ihnen zu addieren.

Der Parser (`web/lib/appleHealthPayload.ts`) liest bewusst tolerant (Namens-Präfixe,
Einheiten-Umrechnung kJ→kcal / lb→kg / min→h) und funktioniert deshalb auch mit den
konkurrierenden Export-Apps (Health Export Pro, Health Data Export). Wer den fertigen
Kurzbefehl nicht nutzen will, findet auf `/verbindungen` zusätzlich die
Selbstbau-Variante (Platzhalter-Adresse) aufklappbar beschrieben.

### 11a. Zyklusdaten (optional, ausdrückliche Einwilligung nötig)

Zuerst auf `/profil` im Abschnitt **Zyklusdaten** zustimmen. Ohne das werden die
Werte **verworfen**, nicht gespeichert — egal auf welchem Weg sie ankommen. Der
Grund und was dafür/dagegen spricht steht dort im Klartext.

**Der einfachste Weg braucht gar keinen Kurzbefehl:** es dem Coach im Chat
sagen („Periode hat heute angefangen"). Er trägt es über `log_health_metric`
ein. Für Zyklusdaten ist das ohnehin passender als eine tägliche
Automatisierung — es ist ein Eintrag im Monat, kein Messwert.

**Über den Kurzbefehl geht es auch, aber nur per POST.** Der bestehende
GET-Weg (alles im Adressfeld) nimmt sie ausdrücklich **nicht** an und antwortet
mit einer Erklärung. Das ist Absicht: dort stünden besonders geschützte Daten
neben dem Token in Server-Protokollen, Zwischenstationen und Referrern — für
Trainingsdaten ein bewusster Handel gegen eine einfache Einrichtung, für
Art.-9-Daten nicht vertretbar.

Wer es trotzdem automatisieren will, legt eine **eigene** Automatisierung an
(nicht die bestehende umbauen):

1. Aktion **„Healthwerte suchen"** → Kategorie *Menstruation* bzw. *Menstrual
   Flow*. Kurzbefehle kann diese Kategorie lesen; nur die *Symptome* fehlen dort.
2. Aktion **„Inhalt von URL abrufen"** auf `<APP_URL>/api/connections/apple-health/ingest`,
   Methode **POST**, Anfragetext **JSON**:

   ```json
   { "token": "DEIN-TOKEN", "date": "2026-08-31", "menstrualFlow": "mittel" }
   ```

Der Wert darf deutsch oder englisch sein (`leicht`/`light`, `mittel`/`medium`,
`stark`/`heavy`, `keine`/`none`). **Zahlen werden bewusst nicht gedeutet:**
HealthKit zählt `unspecified(1) … none(5)`, Health Connect
`UNKNOWN(0) … HEAVY(3)` — die Skalen widersprechen sich, eine „2" zu deuten
hiesse raten.

**Wofür es verwendet wird:** ausschliesslich als *ein* Signal im
RED-S-Screening (Abschnitt 6) — eine ausbleibende Periode ist das bekannteste
Zeichen zu geringer Energieverfügbarkeit. **Nicht** für Trainingssteuerung nach
Zyklusphase; dazu steht im Referenzdokument nichts.

Mit erteilter Einwilligung laufen alle Coach-Anfragen dieses Athleten
zusätzlich über **einen festen** KI-Anbieter statt über eine wechselnde Liste.
Das kostet gelegentlich einen Versuch mehr (gemessen 3/5 statt 5/5, wenn dieser
Anbieter gerade drosselt), macht den Empfänger dafür vorhersehbar.

### 11b. Android — was fehlt wirklich, und was heute schon geht

**Zuerst die häufigste Fehlannahme, auch meine:** Android-Athleten sind *nicht*
abgeschnitten. Garmin, Strava, WHOOP, Oura, Polar, Suunto und die Kalender sind alles
**serverseitige Abrufe** (`SYNCERS` in `web/lib/sync.ts`) — sie laufen über OAuth bzw.
Login und wissen gar nicht, welches Telefon der Athlet hat. Ein Garmin-Nutzer auf
Android bekommt Schlaf, Ruhepuls und HRV exakt wie auf dem iPhone.

Die Android-Lücke ist deshalb schmal und betrifft nur Daten, die **ausschliesslich im
Telefon** liegen: Samsung Health / Galaxy Watch, Zepp/Amazfit, Fitbit bzw. Google
Health, Huawei, die Schrittzahl des Telefons — und **Cronometer** (das auf iOS über
Apple Health läuft und auf Android nach Health Connect schreibt).

**Der Endpunkt braucht dafür keinen neuen Parser.** `/api/connections/apple-health/ingest`
nimmt neben dem Health-Auto-Export-Format auch eine **flache, anbieterneutrale Form**
entgegen — ein Objekt oder `{"items": [...]}`:

```json
{ "date": "2026-08-31", "sleepHours": 7.4, "restingHr": 48, "hrv": 62,
  "weightKg": 72.5, "steps": 9843,
  "calories": 2400, "carbs": 300, "protein": 140, "fat": 80 }
```

Dieselben Werte gehen auch als Query-Parameter (`?token=…&date=…&sleepHours=…`).
Ein Android-Tester kann damit **heute schon** liefern, etwa über Tasker mit dem
`TaskerHealthConnect`-Plugin — ohne dass an dieser App eine Zeile geändert wird.

**Eine fertige Export-App gibt es auch** — geprüft am 31.08.2026: *HC Webhook*
(`com.hcwebhook.app`, Play Store, regional CHF 3.70 bis 14.99 $; der FOSS-APK auf
GitHub ist gratis, das `LICENSE.ADDENDUM` behält die Store-Verbreitung aber dem Autor
vor). Sie liest Health Connect, postet an eine frei wählbare URL und erlaubt eigene
HTTP-Header, also ein Bearer-Token.

**Sie ist trotzdem bewusst NICHT angebunden**, aus vier Gründen:

1. **Ihr Format ist nicht unseres.** Sie schickt Record-Arrays über ein rollendes
   48-Stunden-Fenster, inkrementell ab dem letzten Sync — `health_metrics` ist dagegen
   *eine Zeile pro (Athlet, Tag, Quelle)* mit Skalarwerten. Schritte kämen als
   **Deltas**: zwei Batches am selben Tag ergäben 5'000 statt 9'000. Das ist kein
   zweiter Parser-Zweig, das ist Aggregation, die der iOS-Weg nie brauchte.
2. **Ihre Ausfälle sind lautlos.** Issue #40 des Projekts beschreibt genau das: 47
   Syncs in 24 h, und die Nutzlast enthält dauerhaft nur noch einen einzigen Record.
   Bei uns sähe das aus wie „Daten kommen ja an". Genau diese Fehlerklasse hat hier
   schon einmal wochenlang gekostet.
3. **Ihre Vorgabe verpasst den Morgengruss.** Der geplante Modus läuft 08:00 und 21:00.
   Wer um 09:00 aufsteht, dessen Schlafdaten kämen um 21:00 — das Morgenfenster
   (`wakeMorgenEndeStunde`, 12:00) ist dann längst zu.
4. **Es gibt heute keinen Athleten, der sie bräuchte.** Alle vier Produktionskonten
   haben Garmin.

**Falls ein Android-Tester mit passendem Gerät dazukommt**, in dieser Reihenfolge:
zuerst in der Health-Connect-App unter *Daten und Zugriff* nachsehen, ob überhaupt
etwas drinsteht (bei einem Garmin-Nutzer lohnt der Weg nicht); dann HC Webhook aus dem
Play Store; **Intervall-Modus 15–30 Min statt der 08:00/21:00-Vorgabe**; Parser mit
Aggregation statt Überschreiben; und eine Eingangs-Spur wie bei Apple Health plus eine
Warnung, wenn ein Tag plötzlich nur noch einen Record liefert.

## 12. Proaktives Morgen-Briefing einrichten

1. Zufallswert erzeugen (z.B. `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"`) und als `CRON_SECRET` in Vercel eintragen, neu deployen.
   **Dazu ein ZWEITER, anderer Zufallswert als `INTERNAL_SECRET`** — er sichert die internen Routen (`/api/internal/*`: Plan-Neuerstellung, proaktiver Lauf, Fan-out). Getrennt, weil `CRON_SECRET` in den Cron-URLs steht (also in Vercel- und cron-job.org-Logs), die internen Routen aber eine fremde `userId` annehmen. Solange `INTERNAL_SECRET` fehlt, gilt `CRON_SECRET` weiter; die Trennung wirkt erst mit der gesetzten Variable. **In Vercel für Production UND Preview setzen** (gleicher Wert): Vorschau-Deployments rufen über `publicAppUrl()` die Produktion — fehlt die Variable dort, schicken sie den `CRON_SECRET`-Rückfall an eine Produktion, die `INTERNAL_SECRET` erwartet, und Plan-Anstoss wie Nachhol-Lauf scheitern still mit 401.
2. **Der Takt kommt aus Abschnitt 13** — ein externer Cron-Dienst alle 10 Minuten auf
   `/api/cron/activity-check`. Das genügt für ALLES: diese eine Route synchronisiert zuerst und ruft
   danach `runDueProactiveWork()` auf, worin Morgengruss, Gesundheitsalarm, Nährstoff-Hinweis,
   geplante Erinnerungen, das Abholen fertiger Plan-Batches und das Aufhol-Netz für den Uhr-Push
   stecken. Ein eigener Zeitplan pro Nachrichtenart ist nicht nötig.
3. **Vercel Cron** (`web/vercel.json`, schon enthalten) läuft automatisch als Netz darunter, auf dem
   Hobby-Tier aber nur einmal täglich je Eintrag — deshalb liegen dort drei Morgengruss-Zeiten
   (06:00, 09:00, 10:00 UTC). Das deckt zusätzlich den Fall ab, den Abschnitt 13 nicht erreicht:
   einen Athleten mit eingeschaltetem Morgengruss und **gar keiner** Geräteverbindung.
4. Jede Person aktiviert das Briefing selbst auf `/profil` (Checkbox + Wunschuhrzeit) — vorausgesetzt,
   sie hat Telegram oder WhatsApp verbunden.

## 12b. Genaue Nährwerte (USDA-Datenbank, 1 Minute, kostenlos)

Beim Essensfoto erkennt Claude, WAS auf dem Teller liegt und WIE VIEL — die
Nährwerte rechnet dann eine echte Lebensmittel-Datenbank statt sie zu schätzen.

**Warum nicht Cronometer:** Cronometer hat für Endnutzer keine öffentliche API
(live geprüft: 404). Die Genauigkeit, um die es geht, kommt ohnehin von der
Datenbank dahinter — **USDA FoodData Central**, dieselbe Quelle, aus der auch
Cronometer den Grossteil seiner Werte bezieht. Die ist offiziell, öffentlich
und kostenlos.

1. API-Key holen: [fdc.nal.usda.gov/api-key-signup](https://fdc.nal.usda.gov/api-key-signup.html) —
   Name + E-Mail, der Key kommt sofort per Mail. Kein Konto, keine Kosten,
   1000 Anfragen pro Stunde.
2. Als `USDA_API_KEY` in Vercel eintragen (und lokal in `web/.env.local`), neu deployen.
3. Fertig. **Ohne Key funktioniert alles weiter** — dann bleibt es bei Claudes
   Schätzung, wie bisher. Der Key macht die Werte nur genauer.

**Wie die Genauigkeit abgesichert ist:** Die USDA-Suche versteht nur Englisch und
liefert manchmal plausibel aussehenden Unsinn ("spaghetti cooked" → *Spaghetti­kürbis*,
49 statt 158 kcal). Deshalb liefert Claude zu jeder Zutat auch seine eigene
Schätzung, und es wird unter mehreren Datenbank-Kandidaten der genommen, der
dazu passt — passt keiner, gewinnt die Schätzung. Die Datenbank kann das
Ergebnis also nur verbessern, nie verschlechtern. Auf /ernaehrung steht unter
jeder Analyse aufklappbar, welche Zutat aus der Datenbank kam und welche
geschätzt ist.

## 12c. Kalender verbinden (Google, Outlook, Apple/CalDAV, ICS-Abo)

Der Coach plant Einheiten in freie Fenster statt auf einen ganztägig belegten
Tag, erkennt mehrtägige Abwesenheiten und erinnert an die Laufschuhe. Optional
schreibt er die geplanten Trainings zurück in einen Kalender deiner Wahl.

**Das Wichtigste vorweg — die Freigabe:** Nach dem Verbinden ist **kein**
Kalender freigegeben. Auf `/verbindungen` schaltest du pro Kalender einzeln
frei, was der Coach sehen darf. Gesperrte Kalender werden nie abgerufen, und
beim Sperren werden ihre bereits gespeicherten Termine sofort gelöscht.
Titel und Orte sind ein **zweiter, eigener** Schalter — standardmässig sieht
der Coach nur, DASS eine Zeit belegt ist, nicht womit.

**Ehrlich dazu:** Google und Microsoft erteilen den Zugriff technisch für
*alle* Kalender des Kontos auf einmal. Die Auswahl pro Kalender ist eine Sperre
in dieser App, keine beim Anbieter. Wer das nicht möchte, nimmt das ICS-Abo
(unten) — dort gibst du buchstäblich nur einen einzelnen Kalender heraus.

### ICS-Abo — braucht gar nichts (empfohlen zum Ausprobieren)

Weder Registrierung noch Passwort noch Umgebungsvariablen. In der
Kalender-Karte auf `/verbindungen` die iCal-Adresse einfügen:

- Google: Kalendereinstellungen → „Geheime Adresse im iCal-Format"
- iCloud: Kalender freigeben → „Öffentlicher Kalender"
- Outlook: „Kalender veröffentlichen" → ICS-Link

Nur lesen — Schreiben geht darüber nicht.

### Google Kalender

1. Projekt auf [console.cloud.google.com](https://console.cloud.google.com) anlegen, **Google Calendar API** aktivieren.
2. OAuth-Client (Typ „Webanwendung") mit Redirect-URI `<APP_URL>/api/connections/google-calendar/callback`.
3. `GOOGLE_CLIENT_ID` und `GOOGLE_CLIENT_SECRET` in Vercel eintragen.
4. **Wichtig:** Veröffentlichungsstatus auf **„In production"** setzen. Bleibt das
   Projekt im Testmodus, laufen die Zugänge nach **7 Tagen** ab und jeder müsste
   wöchentlich neu verbinden. Ohne abgeschlossene Google-Prüfung erscheint
   zusätzlich ein Warnbildschirm („Erweitert" → fortfahren) und es gilt ein
   Deckel von 100 Nutzern — für einen Freundeskreis-Test unkritisch.

### Outlook / Microsoft 365

1. App registrieren auf [entra.microsoft.com](https://entra.microsoft.com) → App-Registrierungen → Neue Registrierung.
2. Kontotyp: **„Beliebiges Organisationsverzeichnis UND persönliche Microsoft-Konten"** — sonst können private Outlook-Konten sich nicht verbinden.
3. Redirect-URI (Web): `<APP_URL>/api/connections/microsoft-calendar/callback`.
4. API-Berechtigungen → Microsoft Graph → **Delegiert** → `Calendars.Read` und `offline_access`.
5. Zertifikate & Geheimnisse → neues Client-Secret. `MICROSOFT_CLIENT_ID` und `MICROSOFT_CLIENT_SECRET` in Vercel eintragen.
6. Bei einem **Firmenkonto** kann die IT-Abteilung eine Freigabe verlangen — dann
   erscheint beim Verbinden ein Hinweis statt des Zustimmungsbildschirms. Das ist
   eine Richtlinie des Arbeitgebers, nichts, was diese App umgehen kann.

### Apple iCloud / CalDAV — der einzige Weg, der auch SCHREIBEN kann

Keine Umgebungsvariablen nötig, kein OAuth (CalDAV kennt keins).

1. Auf [account.apple.com](https://account.apple.com) → Anmeldung & Sicherheit →
   **App-spezifische Passwörter** ein neues Passwort erzeugen. Das normale
   Kennwort funktioniert mit Zwei-Faktor-Anmeldung nicht.
2. Auf `/verbindungen` in der Kalender-Karte „Apple iCloud oder anderen
   CalDAV-Kalender verbinden" aufklappen, Apple-ID und das app-spezifische
   Passwort eintragen.
3. Danach unten den Zielkalender auf „Trainings hierhin schreiben" stellen.

**Sicherheitshinweis, bewusst genannt:** Ein app-spezifisches Apple-Passwort
öffnet neben dem Kalender auch Mail und Kontakte — Apple staffelt das nicht
feiner. Es liegt verschlüsselt im selben Vault wie alle anderen Zugänge und
lässt sich bei Apple jederzeit einzeln widerrufen. Wer das nicht will, nutzt
das ICS-Abo (nur lesen) oder Google/Microsoft.

Fastmail, mailbox.org, Nextcloud und Synology gehen über dieselbe Maske
(„Anderer CalDAV-Server" plus Server-Adresse).

### Wie oft wird abgerufen?

Über denselben Takt wie alle Geräte (siehe Schritt 13), pro Kalender höchstens
alle 15 Minuten. **Bewusst keine Webhooks:** Googles Kanäle und Microsofts
Subscriptions laufen ab und müssten erneuert werden — Google schreibt selbst,
es gebe keinen automatischen Weg dafür. Eine ausgefallene Erneuerung wäre
unsichtbar, und der Kalender veraltete still.

## 12d. Modell-Betrieb über OpenRouter (Normalbetrieb seit 28.08.2026)

Seit dem GLM-Umbau (Phasen 0-5, AUFTRAG-GLM-FLASH-UMBAU.md) läuft **alles** über
OpenRouter: der **Chat auf DeepSeek V4 Flash**, **alles andere** (Trainingsplan,
rollender Plantag, Morgengruss, Post-Workout, Gesundheitsalarm, Nährstoff-Hinweis,
Bilder, PDF-Auswertung, interne Ableitungen) auf **GLM 5.3 Flash** — gemessen rund
ein Fünfzehntel des Sonnet-Preises bei höherem AA-Index (57 gegen 53-55). Die Wahl
bleibt **pro Konto und pro Aufgabe** einstellbar unter `/admin` → "Modellwahl".

| Variable | Bedeutung |
| --- | --- |
| `OPENROUTER_API_KEY` | Pflicht. Ohne ihn laufen die OpenRouter-Vorgaben ins Leere. |
| `ENABLE_OPENROUTER` | **`1` = Pflicht im Normalbetrieb.** Ohne die Variable fallen alle Aufgaben auf die Anthropic-Vorgaben zurück (Chat Haiku, Plan Sonnet über Batch) — das ist der eingebaute Rückweg, kein Fehler. |
| `OPENROUTER_FRIST_MS` | Optional, Vorgabe 120000 (Betreiber-Entscheid: lieber warten als teuer). |
| `OPENROUTER_PROVIDER` | Optional, normalerweise **leer lassen**. Überstimmt die je Modell gepinnte Anbieterliste **global** (Komma-Liste) — Notausgang, wenn ein Anbieter dauerhaft schlecht liefert, ohne zu fehlschlagen (langsam, gepufferte Streams); bei echten Fehlern weicht `allow_fallbacks` innerhalb der Liste schon selbst aus. **Achtung:** gilt für ALLE Modelle gleichzeitig — nur Anbieter eintragen, die das Chat-Modell UND GLM führen (Schnittmenge heute: `deepinfra`) und structured_outputs+tools können, sonst brechen die Schema-Pfade bzw. springt der Kreuz-Rückfall-Anteil auf ~100 % und macht den Messwert der Beobachtungswoche unbrauchbar. Die gepinnten Listen je Modell stehen in `web/lib/llm/modelle.ts` (`anbieterListe`). |

**Rückfall-Verhalten (Phase 4):** Fällt ein OpenRouter-Modell aus (Fehler, Frist),
übernimmt automatisch das **Gegenmodell** (GLM ↔ Flash) — anderes Labor, andere
Anbieter, gleichwertig stark. Auf **Anthropic wird nie automatisch gewechselt**;
fällt auch das Gegenmodell, gibt es einen ehrlichen Fehler (im Chat sichtbar,
proaktiv wiederholt der nächste Tick). Ein Foto fällt nie auf Flash (kein
Bildverständnis) — dann lieber der Fehler als eine erfundene Analyse.

**Not-Schalter (manuell, ohne Deploy):** `/admin` → "Modellwahl" → betroffene
Aufgabe auf ein Claude-Modell stellen (für den Chat zusätzlich per
`COACH_CHAT_MODEL`-Umgebungsvariable). Dafür muss `ANTHROPIC_API_KEY` gesetzt
sein — er bleibt bis **11.09.2026** in Vercel und kann danach entfernt werden,
wenn die Beobachtungswoche ohne Rückgriff verlief. Es gibt damit **zwei
verschiedene Notausgänge**: das *Modell* tauschen (dieser Absatz — braucht den
Anthropic-Schlüssel) und den *Anbieter* tauschen (`OPENROUTER_PROVIDER`, siehe
Tabelle — funktioniert auch nach dem 11.09. ohne Anthropic-Schlüssel); beide
wirken ohne Deploy, die Env-Varianten nach einem Redeploy der Variablen.

**Beobachtungswoche (nach dem Umbau):** täglich `/admin` → "Kosten und
Modellverteilung" (Erwartung ~$0.15-0.25/Tag gesamt statt ~$0.95; Haiku-Anteil 0)
und "Letzter Hintergrund-Lauf"; Morgennachrichten auf Namens-/Rechtschreib-Wackler
prüfen. Rückfall-Anteil ablesbar in `api_usage` an `fallback_from` (Erwartung:
unter ~10 % der Chat-Zeilen). Beim ersten echten **Essensfoto** und
**Fremdplan-PDF** nach dem Deploy die Qualität prüfen — beides konnte autonom nur
mit synthetischen Proben getestet werden.

**Prüfen, ob es wirkt:** `/admin` → "Kosten und Modellverteilung". Steht dort nach
dem nächsten Morgengruss ein `claude-*`-Modell, fehlt `ENABLE_OPENROUTER=1`.

**Notausgang für Einstellungen:** `/admin` → "Alle zurück auf die Code-Vorgabe"
setzt sämtliche Konten und die globale Vorgabe in einem Schritt zurück.

---

## 12e. Mailversand (Resend) — Bestätigung, Passwort-Reset, Einladung

**Ohne diesen Schritt läuft alles wie bisher weiter.** Der Code prüft `RESEND_API_KEY`: fehlt er, werden Konten wie zuvor sofort bestätigt angelegt, es gibt kein „Passwort vergessen"-Formular (nur den Hinweis auf dich als Betreiber), und Einladungen entstehen wie gehabt nur als Code auf `/admin`.

**Warum das wichtig ist:** der Schalter `Confirm email` in Supabase ist bereits AN (gemessen — eine Anmeldung mit unbestätigter Adresse antwortet mit `email_not_confirmed`). Er wirkt sofort und unabhängig von unserem Code. Würde die App Konten unbestätigt anlegen, ohne dass eine Mail rausgeht, könnte sich **niemand mehr registrieren**. Genau deshalb hängt die Bestätigungspflicht am Mailversand und nicht an einem eigenen Schalter.

### Einrichten (15 Minuten, kostenlos bis 3'000 Mails/Monat)

1. **Konto bei resend.com** anlegen.
2. **Domain verifizieren** (Domains → Add Domain → `sniixx.com`). Resend zeigt drei DNS-Einträge: SPF, DKIM, DMARC. Die trägst du beim Domain-Anbieter ein; die Prüfung dauert meist Minuten. **Ohne verifizierte Domain landet jede Mail im Spam** oder wird gar nicht erst angenommen.
3. **API-Schlüssel** erzeugen (API Keys → Create, Berechtigung „Sending access" reicht) und in Vercel als `RESEND_API_KEY` eintragen — **für Production UND Preview**.
4. **Absender setzen:** `MAIL_ABSENDER` in Vercel, z. B. `Sniixx <coach@sniixx.com>`. Die Adresse muss zur verifizierten Domain gehören. Ohne die Variable gilt genau dieser Wert als Vorgabe.
5. **Neu deployen.** Erst damit greift der Schlüssel.

### Danach prüfen (5 Minuten)

- Registrier ein Wegwerf-Konto mit einer Adresse, die du liest. Erwartung: die Seite sagt „Schau in dein Postfach", **keine** Anmeldung.
- Klick den Link in der Mail. Erwartung: du landest direkt in der Einrichtung, angemeldet.
- Klick denselben Link ein zweites Mal. Erwartung: „Dieser Bestätigungslink gilt nicht mehr" auf `/login`.
- Auf `/login` „Passwort vergessen?" mit derselben Adresse. Erwartung: Mail mit Reset-Link, der einmal funktioniert.
- Lösch das Wegwerf-Konto auf `/admin` wieder.

### Grenzen, die man kennen muss

| | Wert |
|---|---|
| Resend Gratis-Tarif | 3'000 Mails/Monat, **höchstens 100 pro Tag** |
| Resend API | 10 Anfragen pro Sekunde, sonst 429 |
| Unser Zähler für „Passwort vergessen" | 6 Anfragen pro Stunde und IP (`RESET_MAIL_REGEL`) |

Das Tageslimit ist der Grund für den eigenen Zähler: ein offenes Formular ohne Decke wäre in Minuten damit fertig, und danach käme **weder eine Bestätigung noch ein Reset** mehr durch — für niemanden.

### Optional: Supabase-Mails über denselben Absender

Supabase verschickt eigene Mails (Magic Link, Adressänderung). Ohne eigenen SMTP sind das **2 pro Stunde**, was für den Betrieb nicht reicht. Unter *Authentication → Emails → SMTP Settings* Resends SMTP-Zugangsdaten eintragen; danach sind es 30 pro Stunde (in *Authentication → Rate Limits* änderbar).

**Für den hier gebauten Weg ist das nicht nötig:** die Bestätigungsmail verschickt unsere App selbst über die Resend-API, nicht Supabase. Der Link zeigt deshalb auf `sniixx.com` und nicht auf `supabase.co`, und er funktioniert auch dann, wenn die Mail auf einem anderen Gerät geöffnet wird als dem, auf dem registriert wurde.

## 13. Hintergrund-Takt (PFLICHT, 2 Minuten)

Das war einmal optional, weil GitHub Actions die Workflows im Repo ausführte. Die sind entfernt:
GitHub führt Zeitpläne nur **best effort** aus (live belegt: 46 Minuten Lücke bei 10-Minuten-Takt,
einmal sogar vier Stunden), und das Freikontingent ist endlich. Was bleibt, sind drei Wege — der
Strava-/WHOOP-Webhook bei einem neuen Training, jeder App- und Telegram-Kontakt, und Vercels
Tages-Crons. Für Zeiten ganz ohne Besuche ist ein externer Cron-Dienst die einzige harte Garantie
und damit **kein Extra mehr, sondern Teil der Einrichtung**:

1. Kostenloses Konto bei [cron-job.org](https://cron-job.org) anlegen (Alternative: UptimeRobot,
   dort als "HTTP-Monitor" alle 5 Minuten).
2. Neuen Cronjob anlegen mit der URL
   `https://<deine-Domain>/api/cron/activity-check?secret=<CRON_SECRET>`
   (das `?secret=` akzeptiert der Endpunkt genau für solche Dienste, die keine Header setzen können)
   — Intervall **alle 10 Minuten**.
3. Fertig. Der Server drosselt selbst (höchstens ein echter Sync pro Verbindung alle 4 Minuten),
   ein zusätzlicher Auslöser durch Vercels Tages-Cron oder einen App-Besuch ist also unbedenklich.
4. **Fehlerbenachrichtigung einschalten** (Job → Benachrichtigungen → bei Fehlschlag UND bei
   Deaktivierung). Der Gratis-Tarif schaltet einen Job nach wiederholten Fehlern von selbst ab —
   das ist der wahrscheinlichste und zugleich dauerhafteste Ausfall, und diese Mail ist die einzige
   Lage, die auch einen Vercel-Totalausfall überlebt.
5. Kontrolle: `/verbindungen` → "Automatische Prüfung im Hintergrund" sollte dauerhaft grün sein
   ("zuletzt vor ≤10 Minuten").
6. **Zweiter Cronjob für die Planpflege**, URL
   `https://<deine-Domain>/api/cron/plan-review?secret=<CRON_SECRET>`, Intervall **alle 4–8
   Stunden**. Daran hängt zweierlei: der tägliche Rollvorgang, der jeden Plan einen Tag
   weiterschreibt (ohne ihn schrumpft der Horizont täglich), und der vollständige Neuaufbau,
   von dem pro Lauf bewusst nur EINER läuft — ein Modellaufruf allein hat live 58 Sekunden
   gebraucht, zwei passen nicht in eine Invocation.
   Doppelläufe sind unbedenklich: gerollt wird höchstens einmal pro Tag und Athlet, abgesichert
   durch dieselbe atomare Tagesreservierung wie bei den ungefragten Nachrichten.
   Ohne diesen Job bleibt es bei Vercels drei Tages-Ticks (03:30/11:30/19:30 UTC) — bei vier
   Konten reicht das, bei mehr Athleten trägt sich ein Rückstand an Neuaufbauten über Tage.
7. **Dritter Cronjob für den Verfall der HealthKit-Rohwerte** (nur nötig, sobald jemand die
   iOS-Sync-App nutzt), URL
   `https://<deine-Domain>/api/cron/healthkit-compact?secret=<CRON_SECRET>`, Intervall
   **einmal täglich** (z.B. 04:00). Er löscht Hochfrequenz-Rohwerte (Puls, Schritte, Energie,
   Distanzen, Leistung) nach 30 Tagen — nachdem ihre Stunde als Stundenwert verdichtet ist —
   und lässt Tageswerte, Schlaf, Zyklus und Workouts unangetastet
   (`AUFTRAG-IOS-SYNC-APP.md`, Abschnitt 2.1). Ohne den Job wächst der Tresor um rund 1 MB
   pro Tag und Athlet mit Apple Watch; es geht nichts kaputt, es wird nur voll. Das Ergebnis
   steht auf `/admin` unter den Cron-Läufen.

**Vercels eigene Crons (seit dem Pro-Tarif, 07.09.2026):** `web/vercel.json` führt fünf Einträge
mit echten Intervallen — Morgengruss (06/09/10 UTC), Planpflege (03:30/11:30/19:30 UTC),
Nährstoff-Check (18 UTC), der Wächter **stündlich** und `activity-check-vercel` **alle 30
Minuten** als Netz unter dem externen 10-Minuten-Takt. Die sechs Attrappen-Routen aus der
Hobby-Zeit (`-2`, `-3`, `-daily`), die dieselbe Funktion nur unter einem zweiten Pfad
re-exportierten, sind weg. Der externe Cron-Dienst bleibt trotzdem das erste Bein: nur er ist
der Takt, den der Wächter überwacht (`activity-check` unterscheidet am Pfad, wer anklopft).
`maxDuration` des vollständigen Plan-Neuaufbaus (`plan-regenerate`, `plan-review`) steht auf
800 s, Vercels Obergrenze mit Fluid compute auf Pro — **auf einem Hobby-Projekt schlägt der
Build damit fehl**, das ist beabsichtigt (lieber rot als still auf 300 gedeckelt).

## 13a. Schutz gegen Missbrauch und Sicherheitsheader (seit 05.09.2026)

**Drossel auf allen Wegen zum Modell** (`web/lib/rateLimit.ts`, gezählt in der Datenbank, je Athlet): Chat 30 Nachrichten in 10 Minuten (Web und Messenger zusammen), Essensfoto 20 in 10 Minuten, PDF-Auswertung 5 pro Stunde (Web-Anhang, Telegram und `/profil` teilen sich den Zähler; auf `/profil` höchstens 5 Dateien à 10 MB je Anfrage), Sprachnachricht 30 in 10 Minuten, Nährwert-Ableitung 5 in 10 Minuten, Plan-Neuerstellung einmal je 90 Sekunden (atomar in der Datenbank, über Vercel-Instanzen hinweg). Eine Nachricht hat höchstens 8'000 Zeichen. Wer eine Grenze reisst, liest „Kurze Pause …" und ist nach 10 Minuten (PDF: 60) wieder frei. Die Zahlen treffen niemanden, der tippt — gemessen sind 8.4 Nachrichten je Athlet und **Tag**. Meldet ein Tester diese Nachricht, ist das der Grund. Die Grenzen gelten für JEDES Konto, auch die vom Abo-Modell freigeschalteten: Missbrauchsschutz ist keine Sparstufe.

**Zwei Notbremsen dahinter, keine Drosselung** (`web/lib/budget.ts`, Entscheid 07.09.2026): je Athlet stoppt der Coach ab dem Zehnfachen des Monatsbudgets (`COACH_BUDGET_USD`, Standard 5 $, mal `COACH_NOTBREMSE_FAKTOR`, Standard 10, also 50 $ im Monat) — danach eine Antwort am Tag, keine ungefragten Nachrichten. Für die ganze Installation stoppt ab `COACH_GESAMT_BUDGET_USD` (Standard 100 $ im Monat) JEDER Modellaufruf auf jedem Weg — Chat, Nachrichten, Bilder, Recherche, Plan; die drei Modell-Transporte in `web/lib/llm` prüfen das selbst. Beide gelten für alle Konten, auch das des Betreibers (bis zum 07.09.2026 waren drei Konten über `ohne_budgetlimit` ausgenommen). Es gibt keine Sparstufen dazwischen: entweder läuft alles normal, oder es steht. Was die Notbremsen NICHT können: einen gestohlenen API-Schlüssel schützen — wer `OPENROUTER_API_KEY` besitzt, ruft OpenRouter direkt. Dagegen helfen nur das Ausgabenlimit beim Anbieter (bei OpenRouter gesetzt; für den Anthropic-Not-Schalter in der Console setzen oder den Schlüssel am 11.09.2026 entfernen), die serverseitige Ablage (kein `NEXT_PUBLIC_`) und Rotation bei Verdacht. Der Stand beider Grenzen steht auf `/admin` unter „Kosten und Modellverteilung“.

**Sicherheitsheader** (`web/lib/sicherheitsHeader.ts`, auf jeder Antwort): HSTS zwei Jahre mit `includeSubDomains`, `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` (nur Mikrofon, für die Sprachaufnahme). **Vor dem Umzug auf eine eigene Domain** entscheiden, ob alle künftigen Unterdomänen HTTPS können — `includeSubDomains` bindet jeden Browser, der die App einmal gesehen hat, zwei Jahre lang daran; sonst dort weglassen. **Nach jedem Deploy einmal messen** (Vercel setzt die Header über seine eigene Routing-Schicht, nicht über Nexts Server — offline nicht belegbar): `curl -sI https://<domain>/login`, `curl -sI https://<domain>/api/coach` (401) und ein `/_next/static/…`-Chunk müssen alle sechs Header tragen.

## 13b. Wächter über den Takt (läuft von selbst)

Ohne Zutun eingerichtet, hier nur zur Erklärung — und mit **einer Voraussetzung**.

**Was er prüft:** ob der externe Cron-Dienst aus Schritt 13 noch liefert. Grenze: 60 Minuten
(der Takt ist 10 Minuten, es dürfen also fünf Läufe ausfallen, bevor gemeldet wird).

**Wann:** einmal täglich um 12:00 UTC über Vercel Cron. Bewusst weit weg vom Tages-Sync um
05:30 — sonst könnte Vercels eigener Lauf den Ausfall des externen Dienstes verdecken.

**Wohin die Meldung geht:** per Telegram an jedes Konto mit `role = admin` und verknüpftem
Telegram. **VORAUSSETZUNG: du musst selbst Telegram verknüpft haben** (`/verbindungen`), sonst
gibt es nur das Banner auf `/admin`. Höchstens eine Meldung pro Art und Tag.

**Gegenseitig:** der Wächter prüft den 10-Minuten-Takt, und der 10-Minuten-Takt prüft den Wächter
(Grenze 36 Stunden). Stirbt einer von beiden, meldet die andere Seite es — auch der Ausfall von
Vercels Cron, den sonst niemand bemerken würde.

**Von Hand prüfen:** `https://<deine-Domain>/api/cron/watchdog?secret=<CRON_SECRET>` im Browser
öffnen. Die Antwort nennt `verdikt` ("ok"/"alarm"), wann der letzte externe Tick war und wie alt
der älteste Athleten-Check ist. Alarm gibt es nur, wenn **beide** Werte alt sind — sonst wäre der
erste Lauf nach einem Deploy ein Fehlalarm.

**Die Grenze, ehrlich:** sterben beide Cron-Systeme gleichzeitig, meldet niemand mehr etwas. Dann
bleibt die Morgennachricht aus, und das fällt binnen eines Tages auf.

## 13c. Fehlerberichte (Sentry, optional, 5 Minuten)

Heute merkt man einen 500er in Produktion nur, wenn sich ein Athlet beschwert — Vercels Logs
sind von hier aus nicht einsehbar. Die Anbindung ist vorbereitet und **ohne Schlüssel aus**:

1. Konto bei [sentry.io](https://sentry.io) (Gratis-Tarif: 5'000 Fehler/Monat), Projekt vom Typ
   Next.js anlegen, den DSN kopieren.
2. In Vercel `SENTRY_DSN` eintragen — **Production UND Preview** —, neu deployen. Fertig.

Was dann rausgeht: Fehlermeldung, Stapelspur, Route, Methode, Commit, Nutzer-**Kennung**. Was nie
rausgeht (`web/lib/sentryFilter.ts`, geprüft in `tests/sentry.test.mjs`): Anfragekörper, Cookies,
Authorization, Query-Parameter (dort stehen `?secret=` und das Apple-Health-Token), Mail, IP, und jedes
Feld, dessen Name nach Gesundheit oder Chat klingt (Schlaf, Puls, HRV, Gewicht, Zyklus, Nährwerte,
Nachrichten). Kein Tracing. **Nur der Server** ist angebunden — dort liegen die Gesundheitsdaten, dort
muss der Filter zuerst sitzen. Der Browser-Teil (`NEXT_PUBLIC_SENTRY_DSN`, `withSentryConfig`,
Quellkarten-Upload mit `SENTRY_AUTH_TOKEN`) ist ein eigener, späterer Schritt.

## Mehrbenutzer-Test

Sobald Schritte 1–4 erledigt sind, ist die App bereit für mehrere Personen:

1. Jede Person ruft die Vercel-URL auf und registriert ein eigenes Konto.
2. Auf `/profil` wählt jede Person ihre Sportart, ihr Level und trägt ihr Ziel ein.
3. Auf `/verbindungen` verbindet jede Person ihre eigenen Konten (Strava/Telegram/etc.) — alle Daten sind pro Konto getrennt (siehe KONZEPT.md §3.2, "Vault"-Prinzip) und verschlüsselt gespeichert.
4. Coach-Chat, Trainingsplan und Dashboard sind sofort personalisiert nutzbar.
