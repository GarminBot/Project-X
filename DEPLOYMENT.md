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
| OpenRouter-Account | Alle Modell-Aufrufe (Chat und proaktive Nachrichten: DeepSeek V4.1 Flash, Planung, Bilder und PDF: GLM 5.3 Flash) | Nutzungsbasiert (~$12/Monat gesamt gemessen, mit V4.1 gerechnet ~$16, siehe 12d) |
| Claude API-Key | Nur noch der manuelle Not-Schalter (siehe 12d) | Optional, bis 11.09.2026 |
| Strava-App | Trainingsdaten-Import | Kostenlos, sofort |
| Telegram-Bot | Coach-Chat per Messenger | Kostenlos, sofort |
| Garmin-Entwickler-Zugang | Gesundheitsdaten | Kostenlos, aber Bewerbung + Prüfung durch Garmin (Vorlauf einplanen) |
| Whoop-/Oura-Entwickler-App | Recovery/HRV/Schlaf | Kostenlos, sofortige Selbstregistrierung (kein Bewerbungsprozess wie Garmin) |
| WhatsApp (Meta Cloud API) | Coach-Chat per WhatsApp | Keine Grundgebühr: Antworten gratis, nach 24 h Stille eine Vorlage für 0.0142 €. Eigene Nummer (Prepaid-SIM) nötig, Unternehmens-Verifizierung nicht. Siehe [ANLEITUNG-WHATSAPP.md](ANLEITUNG-WHATSAPP.md) |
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
| `COACH_PROBEZEIT_AKTIV` | **Standard: nicht gesetzt = aus.** `1` schaltet die Probezeit scharf (Onboarding D3a/D4a): nach Tag 14 ab Abschluss der Einrichtung (Konten von vor dem 05.11.2026: Tag 30) ruhen Coach und proaktive Nachrichten, der Sync läuft 14 Tage weiter, 3 Tage vor dem Ende (Bestand: 7) zeigt das Dashboard die Restlaufzeit. **Erst zusammen mit den vier Stripe-Variablen setzen** (Schritt 12f) — die Bestandskonten wären sonst sofort "abgelaufen" (`lib/probezeit.ts`; die Lage steht ohne Wirkung schon auf `/admin`) |
| `STRIPE_SECRET_KEY` | Geheimer Schlüssel aus dem Stripe-Dashboard (`sk_live_…`, für Preview `sk_test_…`) — siehe Schritt 12f |
| `STRIPE_WEBHOOK_SECRET` | Signing Secret des Webhook-Endpunkts `/api/webhooks/stripe` (`whsec_…`) — Schritt 12f |
| `STRIPE_PRICE_MONAT` | Preis-ID des Monatsabos, 29 CHF (bis 20.11.2026: 39) (`price_…`) — Schritt 12f |
| `STRIPE_PRICE_JAHR` | Preis-ID des Jahresabos, 299 CHF (bis 20.11.2026: 399) (`price_…`) — Schritt 12f |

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
4. Auf `/verbindungen` funktioniert "Verbinden" jetzt für jeden registrierten Nutzer — bis zur Kapazität.
5. **Kapazität (Strava-API-Policy 3.3, seit 01.06.2026):** ohne Review nimmt Strava **10 Athleten für die ganze App**. `STRAVA_KAPAZITAET` (Vorgabe 10) ist die Zahl, die unter strava.com/settings/api als „Athlete Capacity“ steht. Sind alle Plätze vergeben, zeigt `/verbindungen` statt des Knopfs den Satz aus `STRAVA_VOLL_TEXT` (`lib/stravaKapazitaet.ts`, „Verbinde statt dessen deine Uhr direkt …“); ein 403 beim Token-Tausch heisst dasselbe (Strava zählt auch Konten, die bei uns nie sauber getrennt wurden). Trennen und Konto-Löschen geben den Platz bei Strava frei (`/oauth/deauthorize`, `deauthorizeStrava`). Mehr Plätze gibt es nur über Stravas Review (ANLEITUNG-GERAETE-SCHLUESSEL.md, A1).

### Was die App von Strava braucht (seit 23.12.2026)

Nur zwei Dinge: die eigenen Einheiten der letzten sieben Tage dem Athleten zeigen und nach dem
Training eine Zeile in die Beschreibung schreiben. Dafür fragt sie `read`, `activity:read_all`
(auch private Einheiten) und `activity:write` an. Der Coach, der Plan und die Auswertung sehen
nichts davon (REGELN.md, „Strava ist hart getrennt“).

Wer vorher verbunden hat, behält die alte, weitere Freigabe (`profile:read_all`), bis er neu
verbindet. Die App nutzt sie nicht mehr. Der Takt `activity-check` löscht Strava-Einheiten nach
sieben Tagen; läuft er nicht, bleiben sie liegen.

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

Die ganze Einrichtung mit Klickpfaden steht in **[ANLEITUNG-WHATSAPP.md](ANLEITUNG-WHATSAPP.md)** (13 Schritte, seit 26.09.2026). Sie ersetzt die sieben Zeilen, die hier standen: Die nannten weder die eigene Nummer noch das Zahlungsmittel, die Registrierung, den Live-Modus oder die Vorlage. Ausserdem behaupteten sie, Meta verlange eine Business-Verifizierung; das stimmt bis 250 Empfänger am Tag nicht.

Kurz, was die App erwartet:

| Variable | Wofür |
|---|---|
| `WHATSAPP_TOKEN` | Systembenutzer-Token, läuft nie ab |
| `WHATSAPP_APP_SECRET` | **Pflicht**. Der Webhook prüft damit Metas Signatur (`X-Hub-Signature-256`) und lehnt ohne ihn JEDEN Aufruf ab. Sonst könnte jeder, der die URL kennt, im Namen eines Athleten schreiben, und der Coach hat Werkzeuge mit Schreibzugriff. |
| `WHATSAPP_PHONE_NUMBER_ID` | Metas ID der Absendernummer (nicht die Nummer selbst) |
| `WHATSAPP_WABA_ID` | Das WhatsApp-Business-Konto: für die Vorlagen und die Prüfung auf `/admin/whatsapp` |
| `WHATSAPP_VERIFY_TOKEN` | Selbst gewählt, gleich wie bei Meta. Nur für die Bestätigung der Webhook-Adresse |
| `WHATSAPP_DISPLAY_NUMBER` | Die Nummer als `41791234567`, für den Ein-Klick-Link `wa.me` |
| `WHATSAPP_FREIGEGEBEN` | `1` = alle Athleten können verknüpfen; ohne = nur Admins (zum Testen) |

Webhook: `<APP_URL>/api/whatsapp/webhook`, Feld `messages`.

## 8. Garmin offiziell verbinden (Garmin Connect Developer Program)

Gebaut am 22.12.2026, live seit dem 22.12.2026. **Am echten Garmin bestätigt** (Fynns Konto): verbinden, die
Nacht, die Tageswerte, Trainings nach Garmin Connect. **Noch nicht bestätigt**, nur an nachgebauten Lieferungen
geprüft: Runden, Zonen, Strecke und Sätze aus der Originaldatei, die Arten vom 23.12.2026 (unten «neu») und
Strecken auf die Uhr. Ohne die Schlüssel unten gibt es nur den alten Weg mit Benutzername und Passwort. Die
Reihenfolge zählt.

1. **Migration `0127_garmin_push_eingang` in Produktion**, vorher `scripts/db-sicherung.ts`. Erst danach der Code.
2. **App im Garmin-Portal anlegen.** Rückadresse (Redirect URI): `<APP_URL>/api/connections/garmin/callback`.
3. **Drei Werte in Vercel** (Production), jeder als „Sensitive“:
   - `GARMIN_CLIENT_ID` und `GARMIN_CLIENT_SECRET` aus dem Portal.
   - `GARMIN_PUSH_SECRET`: selbst gewürfelt, 64 Zeichen, nur Ziffern und a–f (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).
     Es ist der letzte Teil der Adresse unten und der einzige Beweis, dass eine Lieferung von Garmin kommt.
   Danach neu deployen: erst ab dann erscheint „Weiter zu Garmin“ auf `/verbindungen`.
4. **Endpunkte in Garmins Endpunkt-Werkzeug** (im Portal verlinkt), überall dieselbe Adresse
   `<APP_URL>/api/webhooks/garmin/<GARMIN_PUSH_SECRET>` und überall **Push**, nicht Ping:
   - Activity: `activities`, `activityFiles`, `manuallyUpdatedActivities`, neu `moveIQActivities`. **Nicht**
     `activityDetails`: Runden, Zonen, Strecke und Verlauf liest `lib/garminFit.ts` aus der Originaldatei der Uhr
     (`activityFiles`). Als Text wäre derselbe Verlauf bei einer langen Einheit grösser, als Vercel annimmt (4.5 MB),
     und Garmin schickte die ganze Lieferung wieder und wieder.
   - Health: `dailies`, `sleeps`, `hrv`, `stressDetails`, `userMetrics`, `bodyComps`, neu `epochs`, `pulseox`,
     `allDayRespiration`, `healthSnapshot`, `bloodPressures`, `skinTemp`, `nutrition`, `hydration`,
     `breathingVariations`.
   - Women's Health: neu `mct`. Ohne die eigene Einwilligung der Athletin (Profil) wird jede Lieferung verworfen,
     bevor etwas gespeichert ist.
   - Common: `deregistrations`, `userPermissionsChange`.
   **Die neuen Arten erst einschalten, wenn der Code dazu live ist und die Datenschutzerklärung sie nennt.** Vorher
   nimmt die App sie an und verwirft sie (`GENUTZTE_ARTEN`, `lib/garminPush.ts`), und Garmin schickt sie nicht nochmals.
   - Strecken und Trainings brauchen keinen Endpunkt, nur die Freigabe des Athleten beim Verbinden. Wer vor dem
     23.12.2026 verbunden hat und «Strecken» nicht erlaubt hat, verbindet einmal neu.
5. **Verlauf:** Daten von vor dem Verbinden gibt Garmin nur mit der Freigabe `HISTORICAL_DATA_EXPORT`, und die hat
   unser Zugang nicht (Stand 22.12.2026). Die App fragt dann nicht danach. Schaltet Garmin sie frei, fordert der
   nächste Lauf die letzten 60 Tage von selbst an.
6. **Prüfen mit dem eigenen Konto:** verbinden → eine Einheit aufzeichnen und synchronisieren → sie steht nach
   ein, zwei Minuten da → eine geplante Einheit auf die Uhr schicken, synchronisieren, auf der Uhr nachsehen →
   die Einheit im Plan verschieben (sie darf auf der Uhr nur einmal liegen) → trennen.
   Ob die App schon für alle freigegeben ist, zeigt das Garmin-Portal.

**`GARMIN_PUSH_SECRET` wechseln:** neuen Wert in Vercel, deployen, sofort die Adressen im Endpunkt-Werkzeug
ändern. Dazwischen antwortet die App mit einem Fehler, und Garmin schickt die Lieferungen später nochmals.

**Garmins Unterlagen sind vertraulich** und gehören nicht ins Repo, auch nicht in Auszügen.

## 9. Whoop verbinden

1. App anlegen auf [developer-dashboard.whoop.com](https://developer-dashboard.whoop.com). **Wichtig:** der Login ist das normale WHOOP-Konto, und WHOOP verlangt vom App-Ersteller eine aktive Mitgliedschaft — sie muss aber NICHT dem Betreiber gehören: ein Tester, der bereits WHOOP nutzt, kann die App in ~5 Minuten anlegen und Client ID/Secret weitergeben. Die API selbst ist kostenlos. Ohne Freigabeprozess dürfen bis zu 10 WHOOP-Mitglieder verbinden; darüber hinaus braucht es die (ebenfalls kostenlose) App-Freigabe (developer.whoop.com → App Approval).
2. Redirect-URI eintragen: `<APP_URL>/api/connections/whoop/callback`. Benötigte Scopes (werden beim Verbinden angefragt): `offline read:recovery read:cycles read:sleep read:workout read:profile read:body_measurement`.
3. `Client ID`/`Client Secret` als `WHOOP_CLIENT_ID`/`WHOOP_CLIENT_SECRET` eintragen, neu deployen.
4. **Empfohlen — Webhook für Sofort-Updates:** in der App-Konfiguration unter "Webhooks" die URL `<APP_URL>/api/webhooks/whoop` eintragen und **Modellversion v2** wählen (kein API-Aufruf nötig, nur das Dashboard-Feld). Damit kommen neue Trainings (Coach-Rückmeldung) und die fertig gewertete Nacht (Morgen-Nachricht) sofort statt erst mit dem 10-Minuten-Cron. Die Events sind mit dem Client-Secret HMAC-signiert; die Route weist alles Unsignierte ab.
5. Synchronisiert werden Workouts (als Aktivitäten, beim ersten Sync 90 Tage rückwirkend), Recovery (HRV, Ruhepuls, Recovery-Score — auf dem Dashboard als "Recovery" beschriftet), Schlaf (echte Schlafzeit = Bett minus Wachzeit, Nächte zählen zum Aufwach-Tag; solange WHOOP die Nacht noch auswertet, gilt sie wie bei Garmin als vorläufig und die Morgen-Nachricht wartet) und das aktuelle Körpergewicht.
6. **Hinweis:** `web/lib/whoop.ts` ist gegen die offizielle OpenAPI-Spezifikation (v2) gebaut, aber ohne eigenen WHOOP-Account nicht live getestet — nach dem ersten echten Verbinden prüfen, ob "Jetzt synchronisieren" plausible Werte liefert.
7. **Vor dem Einschalten der Vertrag (Stand 31.10.2026):** WHOOPs API-Bedingungen vom 06.10.2026 verbieten in 4.2.3, WHOOP-Daten zum Entwickeln oder Trainieren einer KI zu nutzen, und in 4.2.2 dauerhafte Kopien — beides, soweit der Nutzer nichts anderes ausdrücklich erlaubt. Deshalb gehört vor dem ersten echten Verbinden ein ausdrücklicher Einwilligungssatz in den Verbinden-Schritt. Die Stufen: 10 Mitglieder in der Sandbox, die nächste Stufe (100) erst ab 5 verbundenen. Bis dahin kommen WHOOP-Daten über Apple Health (iPhone) bzw. Health Connect (Android, 11b) — ohne HRV.

## 10. Oura verbinden

**Nicht einschalten (Stand 31.10.2026):** Ouras API-Vereinbarung vom 08.06.2026 verbietet in 4(d), Daten aus der API an ein KI-Modell zu geben — nach 4(c) auch mit Einwilligung des Nutzers. Für Sniixx ist der direkte Weg damit vertragswidrig. Oura-Daten kommen über Apple Health (iPhone) und Health Connect (Android, 11b): das ist die Ablage des Athleten, nicht Ouras API. Die Schritte unten bleiben für den Fall, dass Oura das ändert.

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

1. **Wer mit der Garmin-Uhr aufzeichnet, braucht es nicht.** Zwift und MyWhoosh laden
   zwar jede Fahrt zu Strava hoch, aber von Strava bekommt der Coach seit dem 23.12.2026
   nichts mehr. Wer die Fahrt nur dort hat, verbindet Zwift oder MyWhoosh direkt oder
   erzählt sie im Chat.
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
Aufzeichnung der Uhr zusammen. Im Quellen-Umschalter erscheinen sie bewusst nicht.

**Wenn nach dem Verbinden nichts ankommt:** auf `/verbindungen` steht unter der Karte
die Sync-Spur mit dem Grund im Klartext. Ändert ein Anbieter seine Feldnamen, meldet
das Log die **tatsächlichen** Schlüssel der Antwort (`kein Feld lesbar. Schluessel:
…`) — dann ist die Korrektur eine Zeile in der Kandidatenliste in `lib/zwift.ts` bzw.
`lib/mywhoosh.ts` und keine Rateaufgabe.

## 10e. Wahoo verbinden

**Wie Suunto: keine Selbstregistrierung.** Wahoos Dokumentation verlangt ein Konto im Developer-Portal, und produktive Apps *"will have to go through a review process with Wahoo Fitness"*.

1. Konto auf [developers.wahooligan.com](https://developers.wahooligan.com) anlegen, App eintragen, Freigabe abwarten.
2. Redirect-URI eintragen: `<APP_URL>/api/connections/wahoo/callback`.
3. `WAHOO_CLIENT_ID` und `WAHOO_CLIENT_SECRET` setzen. Fehlt einer der beiden, blockiert die App das Verbinden vorher, statt eine tote Verbindung anzulegen.
4. **Wahoo ist ein Trainings-, kein Gesundheitsanbieter.** Die Cloud API liefert abgeschlossene Einheiten mit ihrer Zusammenfassung — kein Schlaf, keine HRV, keinen Ruhepuls, keine Rundenliste. Deshalb schreibt der Sync nur in `activities` und nichts in `health_metrics`.
5. **Der eigentliche Gewinn ist Normalized Power.** Wahoo liefert sie bei Rad-Einheiten direkt mit (`power_bike_np_last`). Wer sein ELEMNT ohnehin zu Garmin hochlädt, bekommt sonst keine neuen Felder — dieselbe Einheit kommt dann über zwei Wege, und die Duplikat-Zusammenführung räumt das auf.
6. **Der Zugriff läuft nach zwei Stunden ab.** Die Erneuerung ist deshalb Pflicht und passiert automatisch; sie hängt am Scope `offline_data`. Stellt Wahoo beim Verbinden kein Erneuerungs-Token aus, legt die App die Verbindung **gar nicht erst an** und sagt warum — sonst hörte sie am selben Nachmittag auf zu liefern, ohne dass jemand etwas falsch gemacht hätte.
7. **Webhook (optional, empfohlen):** im Portal `<APP_URL>/api/webhooks/wahoo` eintragen und denselben Token wie in `WAHOO_WEBHOOK_TOKEN` hinterlegen. Dann kommt die Einordnung sofort nach dem Training statt im 10-Minuten-Takt. **Sicherheitlich schwächer als bei WHOOP, und das gehört gesagt:** Wahoo signiert seine Events nicht, der Token im Rumpf ist der einzige Schutz. Deshalb liest die Route die Nutzlast ausschliesslich als Auslöser — was gespeichert wird, holt der anschliessende Sync mit dem eigenen Athleten-Token. Selbst mit geleaktem Token lässt sich damit kein erfundenes Training einschleusen.
8. **Was ohne Zugang trotzdem gemessen wurde** (alle Aufrufe unauthentifiziert bzw. mit erfundenen Zugangsdaten, also ohne Wirkung): `GET /v1/workouts` und `GET /v1/user` antworten mit **401 `Invalid access token`** — die Adressen existieren; ein frei erfundener Pfad antwortet dagegen mit 404, die Gegenprobe trägt also. Und der Token-Endpunkt liest die Zugangsdaten nachweislich aus dem **Rumpf**, obwohl Wahoos Beispiele sie als Query zeigen: ohne `redirect_uri` kommt `400 invalid_request "Missing required parameter: redirect_uri."`, mit ihm `401 invalid_client`, und der Erneuerungs-Rumpf ergibt `400 invalid_grant` statt einer Parameter-Beschwerde. Beide Grant-Typen sind damit vollständig. Genau diese Messung hätte bei Suunto einen toten Host (`cloudapi.suunto.comv3`) sofort aufgedeckt.
9. **Hinweis:** `web/lib/wahoo.ts` ist im Übrigen gegen Wahoos eigene Dokumentation gebaut, aber ohne Freigabe **nicht live getestet** — es gab nie eine echte Antwort mit Daten. Drei Eigenheiten sind deshalb ausdrücklich abgesichert und geprüft (`web/tests/wahoo.test.mjs`): alle Dezimalwerte kommen als Zeichenkette (ein stumpfer Cast machte aus einem fehlenden Wert eine gemessene Null), `starts` ist UTC während die Zeitzone in der Zusammenfassung steht (sonst rutscht jede Abendeinheit auf den Folgetag), und die Liste hat keinen Datumsfilter — der Abruf verlässt sich auf Wahoos Zusage, immer absteigend nach `starts` zu sortieren.
10. **Nicht gebaut, aber möglich:** der FIT-Datei-Download (`workout_summary.file.url`) für Runden und Zeitreihen und Wahoos eigene Trainingslast `power_bike_tss_last`.
11. **Seit dem 09.09.2026 schreibt diese Anbindung auch** — geplante Einheiten landen als Plan plus Termin auf ELEMNT und RIVAL. Dafür sind die Scopes erweitert: `user_read workouts_read workouts_write plans_read plans_write offline_data`. **Zwei Dinge, die dabei überraschen:**
    - **Sandbox und Produktion sind GETRENNTE Anwendungen** und lassen sich nicht ineinander umwandeln. Wer nur eine beantragt, muss die zweite später von vorn anlegen — also gleich beide.
    - **Wer schon verbunden ist, muss einmal neu verbinden.** Ein Token trägt die Rechte, die beim Erteilen galten; ein altes Token bekommt beim Schreiben einen 403. Die App sagt genau das im Klartext, statt eine Statuszahl zu zeigen.
    - Sichtbar wird eine Einheit auf dem Gerät nur im Fenster **heute bis heute+6** („the plan must be attached to a workout that is scheduled for the current day through six days from the current day"). Weiter vorn Angelegtes wäre hochgeladen und unsichtbar — deshalb pusht der Adapter genau dieses Fenster.

## 10f. Intervals.icu verbinden — der Weg auf COROS, Suunto und Zwift

**Der einzige Anbieter ohne Betreiberarbeit: hier ist nichts zu konfigurieren.** Keine
Umgebungsvariable, kein Antrag, keine Freigabe. Der Athlet erzeugt seinen API-Schlüssel
selbst (Intervals.icu → Settings → Developer Settings) und trägt ihn auf `/verbindungen`
ein; wir prüfen ihn beim Speichern gegen die echte API, bevor er gespeichert wird.

**Warum das der wertvollste der drei Wege ist:** Intervals.icu reicht geplante Einheiten
an Garmin, Wahoo, Suunto, COROS und Zwift weiter. Für COROS und Suunto gibt es sonst
überhaupt keinen Weg (beide verlangen Partnerstatus), und Polar hat gar keine
Schreib-API. Ein Adapter, fünf Geräte.

**Zwei Einstellungen macht der Athlet in Intervals, nicht wir** — und ohne sie kommt bei
uns alles gut an und auf der Uhr nichts, also die schlimmste Sorte Fehler:

1. **„Upload planned workouts"** muss für sein Gerät angehakt sein (Intervals → Settings).
   Wir lesen den Zustand beim Verbinden aus und zeigen ihn an.
2. **Die Schwellenwerte müssen in Intervals gesetzt sein.** Fehlt dort die Schwellenpace,
   lässt Intervals beim Garmin-Export die Tempo-Vorgaben weg und die Schritte landen als
   „No Target" auf der Uhr (vom Moderator im Forum als beabsichtigt bestätigt).

**Ehrliche Grenze:** belegt ist, dass Intervals geplante Einheiten weiterreicht — die
nächsten sieben Tage, Zitat des Betreibers. NICHT belegt ist, dass ein über die API
angelegtes Event denselben Weg nimmt. Auf `/plan` steht deshalb „Auch bei Intervals.icu"
— was stimmt: sie liegt dort. Ob sie auf der Uhr ankommt, sagt erst der erste Athlet,
der es ausprobiert.

## 10g. COROS verbinden (Partnerprogramm; Code vollständig seit 15.09.2026)

**Kein Selbstservice.** Die COROS Open API (Referenz V2.1.1, September 2026) verlangt einen Partner-Antrag: Formular mit Firmenname, Logo (144/102/120/300 px — `npm run marke` erzeugt sie), Callback-Domain, Workout-Push-Adresse und Status-Adresse. Eingetragen am 07.09.2026: `https://sniixx.com`, `https://sniixx.com/api/webhooks/coros`, `https://sniixx.com/api/webhooks/coros/status`. Die Adresse für den Tagesdaten-Push ist `https://sniixx.com/api/webhooks/coros/daily` — COROS fragt sie ab, wenn der Daily-Push freigeschaltet wird.

1. Nach der Freigabe `COROS_CLIENT_ID` und `COROS_CLIENT_SECRET` setzen (Production UND Preview). Fehlt eines, blockiert `/api/connections/coros/authorize` das Verbinden vorher, statt eine tote Verbindung anzulegen.
2. Die `redirect_url` bei COROS ist `<APP_URL>/api/connections/coros/callback` — sie muss zur Callback-Domain aus dem Antrag passen.
3. **Testsystem zuerst.** COROS prüft die Anbindung auf `opentest.coros.com`, bevor Produktion freigegeben wird. `COROS_TEST_UMGEBUNG=1` schaltet alle Aufrufe dorthin (im Preview-Deploy); in Production leer lassen.
4. **Push:** COROS vergibt für den Push eigene `client`/`secret`-Werte → `COROS_PUSH_CLIENT` / `COROS_PUSH_SECRET`. Fehlen sie, nimmt die App die OAuth-Zugangsdaten (die Referenz lässt offen, ob es dieselben sind). Stimmen sie nicht, antwortet der Webhook mit 401, COROS wiederholt zweimal und meldet den Ausfall nach 24 Stunden — Trainings kommen dann nur noch per Abruf im Cron-Takt. Beide Empfangsadressen lesen die Nutzlast NUR als Auslöser (welche openId); die Daten holt der eigene Sync mit dem Athleten-Token — wie bei Strava und Wahoo.
5. **Was der Sync holt:** Trainings (höchstens 30 Tage je Abfrage, nie älter als 90 Tage — der Erst-Sync holt genau diese 90 Tage in drei Fenstern), dazu je Lauf für die drei neuesten Einheiten die `.fit`-Datei (Puls, Max-Puls, Runden, Zonen, Leistung, Kalorien, Höhenmeter — die Liste selbst trägt keinen Puls), und Tagesdaten (Schlaf als Start/Ende in Ortszeit, Ruhepuls als Gerätewert, nächtliche HRV `ppgHrv`, Schritte). **Keine** Schlafphasen, kein Trainingsstatus, keine Body Battery — die Open API hat sie nicht; nichts davon wird geraten.
6. **Vier Eigenheiten, die sonst falsche Zahlen ergeben** (alle im Kopf von `lib/coros.ts` mit Beleg): die Token-Erneuerung gibt KEIN neues Token aus, sondern verlängert das bestehende um 30 Tage (deshalb erneuert die App zwei Tage vor Ablauf, nicht in der letzten Minute); `avgSpeed` ist eine Pace in s/km, keine Geschwindigkeit; Kalorien kommen in Kleinkalorien (Referenzbeispiel: 748 m Schwimmen in 15 Minuten = 117'738) — die App prüft über die Rate je Minute, welche Einheit vorliegt; Zeitzonen kommen in Viertelstunden (32 = UTC+8).
7. **Push auf die Uhr:** geplante Einheiten gehen über `POST /coros/tp/workout/push` (neu in V2.1.1: legt an ODER aktualisiert, adressiert über unsere aus der Planzeile abgeleitete Id) in den COROS-Kalender, 14 Tage voraus, mit absoluten Zielen (bpm, Watt, m/s). Nur run/bike/swim/strength/trailRun; Kraft und Schwimmen nehmen keine Puls-/Watt-/Pace-Ziele an — der Verlust steht auf /plan unter der Uhr-Zeile. Vergangene Tage nimmt COROS nicht an, das fängt der Adapter vorab ab. Beim Trennen räumt die App ihre Einträge ab und zieht danach die Freigabe zurück (`/oauth2/deauthorize`).
8. **Was NICHT geprüft ist:** kein einziger echter Aufruf gegen COROS (kein Partner-Zugang) — die Feldnamen stammen aus der Referenz, nicht aus einer Antwort. Beim ersten echten Sync die Sync-Spur auf /verbindungen lesen; COROS-Ergebniscodes stehen dort im Klartext (5006 Freigabe ungültig, 30009 Funktion nicht freigeschaltet). Die Signatur des Tagesdaten-Push (`signature`/`nonce`/`timestamp`) ist in V2.1.1 NICHT dokumentiert und wird deshalb nicht geprüft — geprüft werden client/secret in konstanter Zeit und der Zeitstempel gegen Wiedereinspielung. `pruefeSignatur` in `lib/corosWebhook.ts` ist die eine Stelle, an die der Algorithmus kommt, sobald COROS ihn nennt.
9. **Nicht gebaut, bewusst:** der GPX-Routen-Push (Abschnitt 7 der Referenz — wir speichern kein GPX) und das Hochladen eigener Aktivitäten zu COROS (Abschnitt 8 — wir schreiben keine Trainings zurück).

## 10h. Google Health verbinden (Fitbit, Pixel Watch — und Android-Fremdgeräte)

**Was das ist.** Die Google Health API ist die Nachfolgerin der Fitbit Web API (die alte wird im September 2026 abgeschaltet, Tokens lassen sich nicht übertragen). Sie liefert, was im Google-Health-Konto des Athleten liegt: Fitbit und Pixel Watch direkt, und über die Google-Health-App (die bisherige Fitbit-App) mit Health Connect alles, was ein Android-Telefon sonst sammelt — Amazfit über Zepp, Xiaomi über Mi Fitness, Samsung Health. Jeder Messpunkt trägt sein Gerät als Herkunft (`health_metrics.origin`). **Auf dem iPhone bringt sie nichts**, was die Sync-App (Schritt 11) nicht schon holt.

**Selbstregistrierung, aber mit Verifizierungspflicht ab 100 Nutzern.** Einrichtung (rund 15 Minuten):

1. **Eigenes Projekt** auf [console.cloud.google.com](https://console.cloud.google.com) anlegen, z.B. "sniixx Google Health" — bewusst NICHT das Projekt des Google-Kalenders: die spätere Sicherheitsprüfung gilt pro Projekt.
2. **API aktivieren:** [console.developers.google.com/apis/library/health.googleapis.com](https://console.developers.google.com/apis/library/health.googleapis.com) → "Google Health API". Keine Warteliste, kein Antragsformular.
3. **Branding** (Google Auth Platform): App-Name "Sniixx Coach" (Entscheid vom 24.09.2026), Support-Mail `info@sniixx.com`, Startseite `https://sniixx.com`, Datenschutz `https://sniixx.com/datenschutz`, autorisierte Domain `sniixx.com`.
4. **Zielgruppe:** Nutzertyp "Extern". Googles Anleitung sagt Status "Testing" — **nicht tun:** im Testmodus stellt Google Refresh-Tokens aus, die nach 7 Tagen ablaufen, jeder Athlet müsste wöchentlich neu verbinden (dieselbe Falle wie beim Kalender, 12c). Stattdessen "App veröffentlichen" → "In Produktion". Ohne Verifizierung zeigt Google dann beim Verbinden "Google hat diese App nicht überprüft" (weiter über "Erweitert"), und es gilt ein Deckel von 100 Nutzern.
5. **Scopes** ([console.developers.google.com/auth/scopes](https://console.developers.google.com/auth/scopes), nach "Google Health API" filtern), **genau diese vier**, alle `readonly`: `activity_and_fitness` (Trainings, Schritte, VO2max), `health_metrics_and_measurements` (Puls, Ruhepuls, HRV, SpO2, Atmung, Gewicht, Körperfett), `sleep` (Nächte mit Phasen), `settings` (Geräteliste für das Coach-Werkzeug). **Nicht** dazunehmen: `profile` (die Identität kommt über jeden der vier), `location` (kein TCX-Export gebaut), `nutrition` (Ernährung kommt aus der eigenen Foto-Analyse) und keine `writeonly`-Scopes — die App schreibt nichts zurück. Jeder Health-Scope ist "restricted": in der Verifizierung braucht jeder eine eigene Begründung und muss im Demovideo in Verwendung zu sehen sein; ein Scope ohne Verwendung ist ein Ablehnungsgrund. Die Liste steht wortgleich in `lib/googleHealth.ts` (`GOOGLE_HEALTH_SCOPES`); der Callback prüft, dass der Athlet alle Haken gesetzt hat, und nennt sonst die fehlenden.
6. **OAuth-Client** ([console.developers.google.com/apis/credentials](https://console.developers.google.com/apis/credentials)): Typ "Webanwendung", Redirect-URIs `https://sniixx.com/api/connections/google-health/callback`, `https://app.sniixx.com/api/connections/google-health/callback` und `http://localhost:3000/api/connections/google-health/callback`.
7. `GOOGLE_HEALTH_CLIENT_ID` / `GOOGLE_HEALTH_CLIENT_SECRET` auf Vercel (Production UND Preview) und lokal in `.env.local`, neu deployen. Fehlt eines, blockiert `/api/connections/google-health/authorize` das Verbinden, statt eine tote Verbindung anzulegen.
8. **Der Athlet:** Google-Health-App installieren, mit demselben Google-Konto anmelden; auf Android in der App Health Connect verbinden und dort Zepp/Samsung/Mi Fitness freigeben. Ohne diesen Schritt kommt für Fremdgeräte nichts — und Google schreibt selbst, dass z.B. Garmin HRV und SpO2 nicht an Google Health weitergibt: es kommt nur, was das Gerät freigibt.

**Was der Sync holt** (`lib/googleHealth.ts`, Erst-Sync 90 Tage, danach 14 Tage Trainings und 25 Tage Tageswerte): Trainings als Sessions (Sportart, Dauer ohne Pausen, Distanz, Ø-Puls, Kalorien, Ortszeit aus der zivilen Zeit), Schlaf mit Phasen (Tief/Leicht/REM/Wach; bei "CLASSIC"-Schlaf nur Wach), Ruhepuls (Gerätewert, `RHR_DEVICE`), HRV (RMSSD in ms), SpO2 und Atemfrequenz (ins Schlafdetail), VO2max, Gewicht (Gramm → kg), Körperfett, Schritte je Tag (`dailyRollUp`). **Keine** Body Battery, kein Trainingsstatus — Google hat sie nicht. Puls mit 5-Sekunden-Auflösung gäbe es ohne Sonderantrag, wird aber nicht abgelegt (kein Leser).

**Drei Eigenheiten, alle im Kopf von `lib/googleHealth.ts`:** int64-Felder kommen als Zeichenketten, Distanz in MILLIMETERN, Gewicht in GRAMM, Dauern als `"1234.5s"`; die Erneuerung gibt KEIN neues Refresh-Token aus (das alte bleibt gültig); Filter sind AIP-160-Ausdrücke je Datentyp (`exercise.interval.civil_start_time >= "…"`).

**Webhook (optional, sonst Cron-Takt):** Google schickt "bei Nutzer X gibt es neue Daten" an `<APP_URL>/api/webhooks/google-health`. Der Subscriber wird EINMAL vom Betreiber über die API angelegt (`POST https://health.googleapis.com/v4/projects/<Projektnummer>/subscribers`, mit den Cloud-Zugangsdaten des Projekts — Scope `cloud-platform`, IAM `health.subscribers.create` —, nicht mit einem Athleten-Token): `endpointUri`, `endpointAuthorization.secret` = ein selbst gewähltes `GOOGLE_HEALTH_WEBHOOK_SECRET`, `subscriberConfigs` mit `subscriptionCreatePolicy: AUTOMATIC` für `exercise`, `sleep`, `daily-resting-heart-rate`, `daily-heart-rate-variability`, `weight`, `steps`. Google prüft die Adresse beim Anlegen. Die Route prüft das Geheimnis im Authorization-Header in konstanter Zeit, liest aus der Nutzlast nur die healthUserId und lässt den eigenen Sync laufen — wie bei Strava, WHOOP und COROS.

**Später, vor dem öffentlichen Start:** Verifizierung im Verification Center beantragen. Google verlangt für alle Health-Scopes eine CASA-Sicherheitsprüfung durch einen Drittanbieter (laut Google 500 bis 4500 USD, 2 bis 6 Wochen) und eine Datenschutz-Offenlegung in der App selbst (steht seit dem 21.09.2026 auf der Google-Health-Karte von `/verbindungen`, vor dem Verbinden sichtbar). Kein Code, sondern Geld und Zeit.

**Die Verifizierung selbst, in dieser Reihenfolge (Stand 21.09.2026):**
1. **Domain bestätigen:** Search Console, Property vom Typ „Domain" für `sniixx.com`, TXT-Eintrag `google-site-verification=…` in der Vercel-DNS-Zone (Name leer, Typ TXT), „Bestätigen" — mit demselben Google-Konto, das Inhaber des Cloud-Projekts ist. Den Eintrag danach stehen lassen, Google prüft ihn erneut.
2. **Datenzugriff:** genau die vier Scopes von oben; jeder braucht eine eigene, konkrete englische Begründung (warum kein engerer Scope reicht, welche Funktion sonst ausfällt), die vorgesehene Datennutzung (nur „Funktionen der App bereitstellen", kein Werbe- oder Modelltrainingszweck; der KI-Anbieter als Auftragsverarbeiter wie in der Datenschutzerklärung) und ein Demovideo.
3. **Demovideo** (ein Video für alle vier, nicht gelisteter YouTube-Link, Bildschirmaufnahme mit sichtbarer Adresszeile, z.B. Windows-Snipping-Tool Win+Shift+S → Aufnehmen): auf `sniixx.com/verbindungen` bei Google Health auf Verbinden → Google-Login → den **ganzen** Zustimmungsbildschirm mit **genau den vier Scopes**, Sprachwahl unten links auf **English** → zurück auf `/verbindungen` mit „Jetzt abrufen" und der Sync-Spur (Trainings, Schlaf, Ruhepuls/HRV/SpO2, Gewicht, Schritte) → Dashboard mit `?healthSource=Google%20Health` (Schlaf, Ruhepuls, HRV) → `/analytics` mit den Trainings → im Coach-Chat die Frage nach den gekoppelten Geräten (Werkzeug `get_google_health_devices`, belegt den `settings`-Scope). Jeder Scope muss einmal in Verwendung zu sehen sein. Vorher braucht das Testkonto Daten in Google Health: die Google-Health-App auf dem Handy mit demselben Google-Konto, auf dem iPhone mit Apple-Health-Freigabe (dann kommen die Garmin-Werte über Apple Health hinein), auf Android über Health Connect.
4. Einreichen; danach meldet sich Google wegen der CASA-Prüfung.

**Was NICHT geprüft ist (Stand 21.09.2026):** kein einziger echter Aufruf gegen Google — die Feldnamen stammen aus der REST-Referenz, nicht aus einer Antwort. Beim ersten echten Sync die Sync-Spur auf /verbindungen lesen. Drei Stellen sind ausdrücklich tolerant gebaut, weil die Referenz sie nicht ausbuchstabiert: die Feldnamen des Schritte-Rollups (`count_sum`, `count`, `total`, … — passt keiner, bleibt der Tag ohne Schritte und das Log warnt einmal), die Form der Webhook-Nutzlast (jede healthUserId an bekannten Stellen) und Googles Prüf-Handshake beim Anlegen des Subscribers (GET mit Challenge-Parameter wird beantwortet). Die ECDSA-Signatur der Benachrichtigungen (`GOOGLE-HEALTH-API-SIGNATURE`) wird NICHT geprüft — der öffentliche Schlüssel ist nicht dokumentiert; `pruefeGeheimnis` in `lib/googleHealthWebhook.ts` ist die Stelle, an die es kommt.

## 10i. Videosuche in der App (YouTube Data API, 5 Minuten, kostenlos)

Seit dem 24.09.2026 wählen die Athleten die Übungsvideos gemeinsam (`lib/uebungVideoWahl.ts`): ein unpassendes markieren, ein neues wählen. **Ohne diesen Schlüssel geht das schon** — über einen eingefügten YouTube-Link (geprüft per oEmbed, braucht keinen Schlüssel). Mit dem Schlüssel kommt die Suche direkt in der Karte dazu.

1. Google Cloud Console → ein Projekt (das von 10h geht, ein eigenes auch) → „APIs & Dienste" → Bibliothek → **YouTube Data API v3** aktivieren.
2. „Anmeldedaten" → „Anmeldedaten erstellen" → **API-Schlüssel**. Danach „Schlüssel einschränken": unter API-Einschränkungen nur **YouTube Data API v3**. Keine Einschränkung nach Website — der Schlüssel wird nur vom Server benutzt und verlässt ihn nie.
3. In Vercel (Production) als `YOUTUBE_API_KEY` setzen und neu bereitstellen.

**Kontingent:** 10 000 Einheiten am Tag, eine Suche kostet 100 — also rund **100 Suchen am Tag für alle zusammen**, kostenlos. Ist es aufgebraucht, sagt die Karte das und bietet „Link einfügen" an. Erhöhen lässt es sich nur über einen Antrag bei Google (Formular „YouTube API Services — Audit and Quota Extension").

**Stand 24.09.2026: eingerichtet und in Produktion bestätigt.** Der Betreiber hat den Schlüssel gesetzt, die Suche lief; die erste Wahl (bei „Plyometrie Stufe 1") steht in `uebung_videos` mit Titel und Kanal aus oEmbed. Die Fehlergründe (`quotaExceeded`, `keyInvalid`) sind weiterhin nur in `tests/youtube.test.mjs` gestellt, nicht echt ausgelöst. Kommt auf der Karte „Die Suche geht gerade nicht", steht im Vercel-Log `YouTube-Suche: der API-Schluessel wird abgelehnt`; „für heute ausgeschöpft" heisst: das Tageskontingent ist aufgebraucht.

**Seit dem 23.11.2026 sucht auch der Coach im Chat damit** (Werkzeug `find_exercise_video`, `lib/uebungVideoTool.ts`): nur, wenn es bei der Übung kein Video aus dem Plan gibt oder der Athlet ein anderes will. Je Suche kommen 100 Einheiten dazu und eine für die Dauer der Treffer (`videos.list`, ebenfalls YouTube Data API v3, die Einschränkung des Schlüssels reicht). Je Athlet höchstens 20 Suchen am Tag. Ohne Schlüssel, bei leerem Kontingent oder ohne passenden Treffer hängt der Coach einen Link auf die YouTube-Suche an. Wird der Schlüssel abgelehnt, steht im Vercel-Log `find_exercise_video: der API-Schluessel wird abgelehnt`.

## 11. Apple Health verbinden (inkl. Cronometer-Ernährung)

**Keine Vercel-Konfiguration nötig**, kein API-Schlüssel — läuft rein über `APP_URL`,
das schon gesetzt ist.

**Warum es keinen "Verbinden"-Knopf wie bei Strava gibt:** Apple bietet für HealthKit
keine Web-, REST- oder OAuth-Schnittstelle
([developer.apple.com/documentation/healthkit](https://developer.apple.com/documentation/healthkit)).
Gesundheitsdaten verlassen das iPhone ausschliesslich, wenn eine App **auf dem Gerät**
sie verschickt. Ein serverseitiger Login ist damit prinzipiell unmöglich — unabhängig
von jedem Schlüssel.

**Der eine Weg (seit 08.09.2026): die eigene Sync-App** (`ios-sync/`,
AUFTRAG-IOS-SYNC-APP.md). Auf `/verbindungen` bei Apple Health auf "Verbinden" klicken —
die Karte zeigt dann drei Schritte:

1. **App installieren** über TestFlight. Der Einladungslink der externen Gruppe steht als
   Vorgabe im Code (`lib/syncAppLink.ts`); `SYNC_APP_TESTFLIGHT_URL` überschreibt ihn,
   falls Apple je einen neuen ausgibt.
2. **Koppeln** — am Rechner per QR-Code mit der iPhone-Kamera, am iPhone per
   "Auf diesem iPhone koppeln". Token und Server-Adresse stecken im Kopplungslink
   (`aicoach-sync://pair?token=…&url=…`), nichts wird abgetippt.
3. In der App **"Alle aktivieren"**. Ab dann liefert sie von selbst: sofort bei neuen
   Daten, solange das iPhone entsperrt ist, und sicher bei jedem Öffnen. Auf
   `/verbindungen` steht der letzte Lauf in der Kopfzeile ("Sync-App vor 5 Min"); nach
   6 Stunden ohne Lauf wird die Zeile gelb, nach 24 Stunden rot.

**Cronometer** kommt automatisch mit, sobald es in Apple Health schreibt (in Cronometer:
Mehr → Apps & Geräte verbinden → Apple Health). Kommen an einem Tag Werte aus Cronometer,
gelten für diesen Tag nur sie — Essensfotos werden dann nicht zusätzlich gezählt.

**"Neu koppeln"** auf der Karte erzeugt ein neues Token und macht das alte ungültig —
nur nötig, wenn das iPhone gewechselt wurde oder der Kopplungslink verloren ging.

**Nicht mehr angeboten:** der Kurzbefehl und die Export-App (Health Auto Export). Beide
Wege sind am 08.09.2026 aus `/verbindungen` verschwunden ("nimm alle Wege raus, und lass
nur diesen drin mit unserer eigenen App"), samt `lib/appleShortcutLink.ts`,
`lib/healthAutoExportLink.ts` und der Umgebungsvariable `APPLE_HEALTH_SHORTCUT_URL`.
Der Ingest-Endpunkt `/api/connections/apple-health/ingest` (GET mit Platzhaltern, POST
mit Payload) bleibt serverseitig bestehen, damit eine noch laufende Automation eines
Bestandsathleten weiter ankommt — die Karte sagt in dem Fall, dass Daten "über den
früheren Weg" kommen. Der Parser (`web/lib/appleHealthPayload.ts`) ist unverändert;
`/admin/technik` zeigt die Ingest-Adresse ohne Token weiterhin zur Diagnose.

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

### 11b. Android — Health Connect über die Sync-App (seit 31.10.2026)

**Zuerst: die meisten Android-Athleten brauchen sie nicht.** Garmin, Polar
und die Kalender sind **serverseitige Abrufe** (`SYNCERS` in `web/lib/sync.ts`) — sie
laufen über OAuth bzw. Login und wissen gar nicht, welches Telefon der Athlet hat. Ein
Garmin-Nutzer auf Android bekommt Schlaf, Ruhepuls und HRV exakt wie auf dem iPhone.

Die Sync-App braucht, wessen Daten **nur im Telefon** liegen: Samsung Health / Galaxy
Watch, Zepp/Amazfit, Xiaomi, Pixel Watch/Fitbit, die Schritte des Telefons — und
**Cronometer** (das auf Android nach Health Connect schreibt). Seit dem 31.10.2026
liest dieselbe App wie auf dem iPhone (`ios-sync/`) auf Android Health Connect und
schickt an `/api/connections/health-connect/sync` (Format `hc1`, Quelle „Health
Connect“, Verbindung `health_connect`). Aufbau, Rechte und Grenzen stehen in
[ios-sync/README.md](ios-sync/README.md), Abschnitt „Android“; die Logik des Servers in
`web/lib/healthConnect/`.

**Kein API-Schlüssel nötig.** In Betrieb nehmen (Klick für Klick in
[ANLEITUNG-GERAETE-SCHLUESSEL.md](ANLEITUNG-GERAETE-SCHLUESSEL.md), Teil B):

1. Build: `cd ios-sync && npm run build:android:apk` (EAS; beim ersten Mal den Keystore
   von EAS anlegen lassen — ohne ihn gibt es für diese App nie wieder ein Update).
2. `SYNC_APP_ANDROID_URL` in Vercel: der Link der APK oder der Opt-in-Link des
   geschlossenen Tests bei Google Play. Ohne die Variable zeigt `/verbindungen` den
   Kopplungsweg, aber keinen Installationslink.
3. Für Google Play: persönliches Play-Konto (25 US$), die Gesundheits-Deklaration mit
   einer Begründung je Recht, Data Safety und eine Datenschutzerklärung, die Health
   Connect nennt. Neue persönliche Konten brauchen vor der offenen Veröffentlichung
   einen geschlossenen Test mit 12 Testern über 14 Tage.
4. Mit einem echten Handy durchspielen und erst dann `web/lib/geraeteStand.ts` auf
   **verfügbar** stellen, mit Datum als Beleg (Regel „Geräte: verfügbar oder bald“ in
   CLAUDE.md). Bis dahin sehen Athleten die Karte unter „Bald verfügbar“.

**Was Health Connect je Hersteller liefert** (Recherche 31.10.2026): Samsung Trainings,
Puls, Schlaf mit Phasen, SpO2, Gewicht, Körperfett, Schritte — **ohne HRV und
Ruhepuls**; Pixel Watch/Fitbit alles; Zepp und Xiaomi Schritte, Puls, Schlaf; **Huawei
gar nicht**. Wer Fitbit oder Pixel Watch hat, kann statt der App auch Google Health
verbinden (10h) — dann kommt alles über Googles Server, ohne App auf dem Telefon.

**Doppelt kommt nichts:** Schreibt eine direkt verbundene Quelle (Garmin, Strava, Polar …)
zusätzlich nach Health Connect, lässt der Server ihre Werte aus Health Connect weg
(`direktVerbunden` in `web/lib/healthConnect/abbildung.ts`). Polars Ruhepuls, VO2max und
Gewicht in Health Connect sind Profilwerte, keine Messungen, und werden nie als Messung
gespeichert (`PROFILWERTE`).

**Die flache Form am Apple-Health-Endpunkt bleibt** für Bastler:
`/api/connections/apple-health/ingest` nimmt neben dem Health-Auto-Export-Format auch eine
anbieterneutrale Form entgegen — ein Objekt oder `{"items": [...]}`:

```json
{ "date": "2026-08-31", "sleepHours": 7.4, "restingHr": 48, "hrv": 62,
  "weightKg": 72.5, "steps": 9843,
  "calories": 2400, "carbs": 300, "protein": 140, "fat": 80 }
```

Dieselben Werte gehen auch als Query-Parameter (`?token=…&date=…&sleepHours=…`), etwa
über Tasker mit dem `TaskerHealthConnect`-Plugin.

**HC Webhook** (`com.hcwebhook.app`, geprüft am 31.08.2026) **bleibt bewusst nicht
angebunden:** sie schickt Schritte als Deltas über ein rollendes 48-Stunden-Fenster (zwei
Batches am selben Tag ergäben 5'000 statt 9'000), ihre Ausfälle sind lautlos (Issue #40:
47 Syncs in 24 h mit dauerhaft nur noch einem Record), und ihre Vorgabe 08:00/21:00
verpasst das Morgenfenster. Die eigene App löst genau diese drei Punkte: Tagessummen, die
Health Connect selbst entdoppelt, Vollständigkeit je Art (der Server löscht nur, was
ganz gelesen ist) und ein Protokoll in der App, dazu der letzte Lauf auf `/verbindungen`
mit einem Satz, sobald seit Stunden nichts mehr kam (`hcLage`).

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
OpenRouter. Seit dem 25.10.2026: **Chat und proaktive Nachrichten** (Morgengruss,
Post-Workout, Gesundheitsalarm, Nährstoff-Hinweis) auf **DeepSeek V4.1 Flash**
über Fireworks, Together als Ausweich; **Trainingsplan, rollender Plantag,
Wochen-Ernährungsplan, Bilder, PDF-Auswertung und interne Ableitungen** auf
**GLM 5.3 Flash** (Anbieter Modal, Parasail, Together). Bis zum 25.10. lief der
Chat auf V4 Flash 0731 und alles Proaktive auf GLM — die Messung, die zum Wechsel
führte, steht in `lib/llm/modelle.ts` bei `FLASH`. Die Wahl bleibt **pro Konto
und pro Aufgabe** einstellbar unter `/admin/technik` → "Modellwahl".

| Variable | Bedeutung |
| --- | --- |
| `OPENROUTER_API_KEY` | Pflicht. Ohne ihn laufen die OpenRouter-Vorgaben ins Leere. |
| `ENABLE_OPENROUTER` | **`1` = Pflicht im Normalbetrieb.** Ohne die Variable fallen alle Aufgaben auf die Anthropic-Vorgaben zurück (Chat Haiku, Plan Sonnet über Batch) — das ist der eingebaute Rückweg, kein Fehler. |
| `OPENROUTER_FRIST_MS` | Optional, Vorgabe 120000 (Betreiber-Entscheid: lieber warten als teuer). |
| `OPENROUTER_PROVIDER` | Optional, normalerweise **leer lassen**. Überstimmt die je Modell gepinnte Anbieterliste **global** (Komma-Liste) — Notausgang, wenn ein Anbieter dauerhaft schlecht liefert, ohne zu fehlschlagen (langsam, gepufferte Streams); bei echten Fehlern weicht `allow_fallbacks` innerhalb der Liste schon selbst aus. **Achtung:** gilt für ALLE Modelle gleichzeitig — nur Anbieter eintragen, die das Chat-Modell UND GLM führen (Schnittmenge heute: `deepinfra`) und structured_outputs+tools können, sonst brechen die Schema-Pfade bzw. springt der Kreuz-Rückfall-Anteil auf ~100 % und macht den Messwert der Beobachtungswoche unbrauchbar. Ausgenommen sind die beiden Transkriptions-Modelle: Sprachnachrichten bleiben immer bei `google-vertex/eu`, wie es die Datenschutzerklärung sagt. Die gepinnten Listen je Modell stehen in `web/lib/llm/modelle.ts` (`anbieterListe`). |

**Rückfall-Verhalten (Phase 4):** Fällt ein OpenRouter-Modell aus (Fehler, Frist),
übernimmt automatisch das **Gegenmodell** (GLM ↔ Flash) — anderes Labor, andere
Anbieter, gleichwertig stark. Auf **Anthropic wird nie automatisch gewechselt**;
fällt auch das Gegenmodell, gibt es einen ehrlichen Fehler (im Chat sichtbar,
proaktiv wiederholt der nächste Tick). Ein Foto fällt nie auf Flash (kein
Bildverständnis) — dann lieber der Fehler als eine erfundene Analyse.

**Not-Schalter (manuell, ohne Deploy):** `/admin/technik` → "Modellwahl" → betroffene
Aufgabe auf ein Claude-Modell stellen (für den Chat zusätzlich per
`COACH_CHAT_MODEL`-Umgebungsvariable). Dafür muss `ANTHROPIC_API_KEY` gesetzt
sein — er bleibt bis **11.09.2026** in Vercel und kann danach entfernt werden,
wenn die Beobachtungswoche ohne Rückgriff verlief. Es gibt damit **zwei
verschiedene Notausgänge**: das *Modell* tauschen (dieser Absatz — braucht den
Anthropic-Schlüssel) und den *Anbieter* tauschen (`OPENROUTER_PROVIDER`, siehe
Tabelle — funktioniert auch nach dem 11.09. ohne Anthropic-Schlüssel); beide
wirken ohne Deploy, die Env-Varianten nach einem Redeploy der Variablen.

**Beobachtungswoche (nach dem Umbau):** täglich `/admin/technik` → "Kosten und
Modellverteilung" (Erwartung ~$0.15-0.25/Tag gesamt statt ~$0.95; Haiku-Anteil 0)
und "Letzter Hintergrund-Lauf"; Morgennachrichten auf Namens-/Rechtschreib-Wackler
prüfen. Rückfall-Anteil ablesbar in `api_usage` an `fallback_from` (Erwartung:
unter ~10 % der Chat-Zeilen). Beim ersten echten **Essensfoto** und
**Fremdplan-PDF** nach dem Deploy die Qualität prüfen — beides konnte autonom nur
mit synthetischen Proben getestet werden.

**Prüfen, ob es wirkt:** `/admin/technik` → "Kosten und Modellverteilung". Steht dort nach
dem nächsten Morgengruss ein `claude-*`-Modell, fehlt `ENABLE_OPENROUTER=1`.

**Notausgang für Einstellungen:** `/admin/technik` → "Alle zurück auf die Code-Vorgabe"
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
5. **Antwortadresse prüfen:** jede Mail trägt ein `Reply-To` auf `info@sniixx.com` — wer im Postfach auf „Antworten“ drückt, landet also dort und nicht beim Versand-Absender. **Dieses Postfach muss existieren und gelesen werden**, sonst schreiben Kunden ins Leere und halten sich für gemeldet. Eine andere Adresse: `MAIL_ANTWORT_AN` in Vercel.
6. **Neu deployen.** Erst damit greift der Schlüssel.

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

## 12e-2. Was im Google-Anmeldefenster steht (gemessen am 09.09.2026)

> **ERLEDIGT — die Vanity-Subdomain ist aktiv, sie heisst `sniixx-auth`.**
> Nachgemessen am 20.09.2026 an der laufenden Produktion:
> `curl -s -o /dev/null -D - https://sniixx.com/api/auth/google` antwortet mit
> `Location: https://sniixx-auth.supabase.co/auth/v1/authorize?…`.
> Die Anleitung unten bleibt als Beleg stehen; wer sie liest, beachtet nur:
> der Name ist `sniixx-auth`, nicht `sniixx` wie damals geplant.
>
> **Was daran hängt:** der Name des Sitzungs-Cookies. supabase-js leitet ihn
> aus dem ersten Segment des Hostnamens ab — in Produktion also
> `sb-sniixx-auth-auth-token`, lokal `sb-poabzozwbovukuqpberh-auth-token`.
> Damit ein weiterer Adresswechsel niemanden abmeldet, steht er seit dem
> 20.09.2026 fest in `lib/supabase/cookies.ts` (`SITZUNGS_SCHLUESSEL`), mit
> dem Wert aus PRODUKTION. Wer ihn dort ändert, meldet alle ab.

Wer auf „Mit Google anmelden" klickt, las am 09.09.2026 (vor der Umstellung):

> **Weiter zu poabzozwbovukuqpberh.supabase.co**

Das ist keine Einstellung in unserem Code — dort ist nichts zu ändern. Google
zeigt die Domain, auf die der Anmelde-Rückweg zeigt, und der liegt bei
Supabase (`redirect_uri=https://<projekt-ref>.supabase.co/auth/v1/callback`,
nachgemessen an der echten Weiterleitungskette).

**Warum nicht einfach „Sniixx Intelligence" dort steht:** Googles eigene
Dokumentation ist eindeutig — *„In order for your app name and/or logo to be
displayed, you must submit your app for verification"*, und ohne diese
Verifizierung *„only your application domain will be visible to users"*
(support.google.com/cloud/answer/10311615). Der App-Name allein bewirkt also
nichts; sichtbar ist die Domain.

Supabase beschreibt denselben Fall und rät zur eigenen Domain: die Projekt-ID
*„does not inspire trust and can make your application more susceptible to
successful phishing attempts"*.

### Zwei Wege, und einer ist im Pro-Plan schon bezahlt

| | Angezeigt | Kosten |
|---|---|---|
| **Vanity-Subdomain** | `sniixx.supabase.co` | **im Bezahlplan enthalten** |
| **Custom Domain** | `auth.sniixx.com` | 10 $ pro Monat (Add-on) |

Beide werden im Supabase-Projekt eingerichtet, beide setzen einen bezahlten
Plan (Pro/Team) voraus. Die Vanity-Subdomain ist der günstigere Weg und
beseitigt das eigentliche Problem — die kryptische Projekt-ID — vollständig.

### Reihenfolge (die zweite Zeile ist die wichtige)

1. **Verfügbarkeit prüfen.** In `web/`:
   `npx supabase login`, dann
   `npx supabase vanity-subdomains --project-ref <ref> check-availability --desired-subdomain sniixx`
2. **ZUERST die neue Rückweg-Adresse bei Google eintragen — ZUSÄTZLICH, nicht
   ersetzend.** console.cloud.google.com → APIs & Dienste → Anmeldedaten →
   der OAuth-Client → *Autorisierte Weiterleitungs-URIs*:
   `https://sniixx.supabase.co/auth/v1/callback`
   Die bestehende `https://<ref>.supabase.co/auth/v1/callback` **stehen
   lassen**. Ohne diesen Schritt bricht die Google-Anmeldung in dem Moment ab,
   in dem die Subdomain aktiv wird — mit „redirect_uri_mismatch".
3. **Aktivieren:** `npx supabase vanity-subdomains --project-ref <ref> activate --desired-subdomain sniixx`
4. **`NEXT_PUBLIC_SUPABASE_URL` in Vercel** (Production *und* Preview) auf
   `https://sniixx.supabase.co` ändern, neu deployen.
5. **Prüfen:** `https://sniixx.com/api/auth/google` aufrufen — im Google-Fenster
   muss jetzt „Weiter zu sniixx.supabase.co" stehen.
6. Später, wenn alles läuft: die alte Weiterleitungs-URI bei Google entfernen.

**Kein Ausfallrisiko bei Schritt 3:** Supabase dokumentiert ausdrücklich, dass
die ursprüngliche Projekt-Adresse weiter bedient wird — *„The Supabase project
domain continues to work and serve requests so you do not need to rush to
change client code URLs."* Schritt 4 darf also in Ruhe folgen.

**Was im Code dranhängt:** nichts, was von Hand nachzuziehen wäre. Der Riegel
gegen den gespaltenen Zugang (`lib/supabase/gespalten.ts`) erkannte Supabase
bis zum 09.09.2026 am Muster `*.supabase.co` — mit einer eigenen Domain wäre
er stillschweigend ausgefallen und ein lokaler Testlauf hätte den Login eines
echten Athleten löschen können. Er fragt jetzt „liegt das woanders als meine
Datenbank" statt „heisst das supabase.co" und trägt beide Varianten;
`tests/gespaltenerZugang.test.mjs` hält das fest.

### Und wenn der Name „Sniixx Intelligence" trotzdem erscheinen soll

Dann zusätzlich in der Google Cloud Console unter *Branding* App-Name, Logo,
Support-Mail, Startseite (`https://sniixx.com`) und Datenschutz-Link
(`https://sniixx.com/datenschutz`) eintragen und die App zur **Verifizierung**
einreichen. Wir fragen nur `email` und `profile` ab — das sind nicht-sensible
Bereiche, die Prüfung ist entsprechend schlank. Ohne Verifizierung bleibt es
bei der Domain, egal was im Branding steht.

## 12f. Bezahlschranke (Stripe) — 14 Tage Probezeit (Konten von vor dem 05.11.2026: 30), dann 29 CHF/Monat oder 299 CHF/Jahr

**Ohne diesen Schritt läuft alles wie bisher weiter.** `lib/stripe.ts` prüft die vier Variablen gemeinsam: fehlt eine, zeigt `/abo` „Zahlung noch nicht eingerichtet", der Webhook antwortet 503, und die Probezeit bleibt ohne Wirkung (solange `COACH_PROBEZEIT_AKTIV` nicht gesetzt ist). Konten, die vom Abo ausgenommen sind (Betreiber, Familie, befristete Tester), setzt du auf `/admin` unter „Freischaltung" — ein gültiges Abo gewinnt immer, eine Freischaltung ist nur das Geschenk daneben.

**Was dabei gebaut ist (seit 08.09.2026):** `/abo` (Stand, zwei Abos, AGB-Haken, Weiterleitung zu Stripe Checkout, Kundenportal), `/api/webhooks/stripe` (signiert, einmalig je Ereignis, Reihenfolge-sicher), der Abo-Zustand als Kopie in `athlete_profiles` (`abo_status`, `abo_bis`, `abo_plan`, `abo_kuendigt`, `stripe_customer_id`), die Rechtstexte `/impressum` und `/agb`, und die Regel `aboAktiv` in `lib/abo.ts`: `active`/`trialing` gelten bis zum Periodenende **plus 3 Tage Kulanz** (falls ein Webhook ausbleibt), `past_due` bis **7 Tage** nach dem Periodenende (Stripe versucht die Abbuchung in dieser Zeit erneut), alles andere nie.

### Voraussetzungen

- **Vercel Pro** — der Hobby-Tarif schliesst kommerzielle Nutzung aus.
- Die Rechtstexte sind live und ohne Konto erreichbar: `/impressum` (Sniixx Intelligence, Einzelfirma, Inhaber, Adresse), `/agb`, `/datenschutz`. Stripe prüft genau das bei der **TWINT-Freischaltung**; fehlt etwas, bleibt TWINT aus.
- Ein Stripe-Konto mit abgeschlossener Verifizierung (Identität, Bankkonto in CHF).

### Einrichten (30 Minuten, einmalig — zuerst im Testmodus)

1. **Produkt und zwei Preise** anlegen (Product catalog → Add product): Name „Sniixx", zwei wiederkehrende Preise **in CHF**: 29.00 monatlich, 299.00 jährlich (bis zum 20.11.2026 39.00 und 399.00; wie man einen Preis ersetzt, steht unten unter „Preis ändern“). Die beiden `price_…`-IDs sind `STRIPE_PRICE_MONAT` und `STRIPE_PRICE_JAHR`. Im Testmodus gibt es eigene IDs — die kommen in **Preview**, die Live-IDs in **Production**.
2. **Zahlungsarten** (Settings → Payment methods): Karten sind an; **TWINT** einschalten. TWINT verlangt CHF-Preise und einen Kunden mit Schweizer Adresse — beides gibt Checkout selbst vor; im Code steht bewusst keine feste Liste, damit eine neue Zahlungsart kein Deploy braucht.
3. **Kundenportal** (Settings → Billing → Customer portal): Kündigung **zum Periodenende** erlauben, Zahlungsmittel ändern erlauben, Rechnungsverlauf zeigen. Der Knopf „Abo verwalten" auf `/abo` führt dorthin — im Code gibt es keine eigene Kündigung, das ist Absicht.
4. **Webhook-Endpunkt** (Developers → Webhooks → Add endpoint): URL `https://sniixx.com/api/webhooks/stripe`, Ereignisse genau diese acht: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`, `charge.refunded`, `charge.dispute.closed`. Das **Signing Secret** (`whsec_…`) ist `STRIPE_WEBHOOK_SECRET`. Die API-Version des Endpunkts ist egal — der Code liest das Periodenende an beiden Stellen, an denen Stripe es je geführt hat.

   > **Steht der Endpunkt schon?** Dann die letzten zwei nachträglich hinzufügen (Webhooks → den Endpunkt öffnen → *Update details* → Events). Sie sind seit dem 09.09.2026 dazugekommen und ziehen bei einer Rückerstattung oder verlorenen Rückbuchung die Empfehlungs-Prämie wieder ein. Fehlen sie, stellt Stripe sie schlicht nicht zu — es gibt keinen Fehler, keine leere Antwort, nur eine Prämie, die stehen bleibt. Der Wächter in `tests/stripeWebhook.test.mjs` hält diese Liste gegen `RELEVANTE_EREIGNISSE`, damit die Anleitung nicht wieder zurückfällt.
5. **Vercel-Variablen**: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_MONAT`, `STRIPE_PRICE_JAHR` — **Production mit Live-Werten, Preview mit Testmodus-Werten** (ein Preview-Deploy darf nie echtes Geld bewegen). Danach neu deployen. `/admin/technik` zeigt unter „Umgebung" die Gruppe „Zahlung" grün, sobald alle vier stehen.
6. **Scharf schalten**: erst wenn Schritt 1–5 im Testmodus geprüft sind (unten), `COACH_PROBEZEIT_AKTIV=1` setzen und deployen. Ab da ruht der Coach nach Tag 30 ohne Abo — für alle Konten ohne Freischaltung.

### Danach prüfen (10 Minuten, im Testmodus)

- Auf `/abo` mit einem Wegwerf-Konto ein Monatsabo abschliessen, Testkarte `4242 4242 4242 4242`, beliebiges Datum in der Zukunft. Erwartung: zurück auf `/abo?erfolg=1`, „Danke — dein Abo ist aktiv", und auf `/admin` steht beim Konto „Abo monatlich" (aufgeklappt: „Monatlich aktiv — verlängert sich am …").
- Im Stripe-Dashboard unter Webhooks: das Ereignis `checkout.session.completed` mit Antwort **200**. Ein 400 heisst falsches Secret, ein 503 heisst fehlende Variable.
- Im Kundenportal kündigen. Erwartung: `/abo` sagt „gekündigt — läuft noch bis …", der Coach arbeitet bis dahin weiter.
- Im Dashboard die Subscription sofort beenden (Cancel now). Erwartung: mit `COACH_PROBEZEIT_AKTIV=1` schweigt der Coach ab dem nächsten Aufruf (Probezeit des Wegwerf-Kontos ist vorbei), der Dashboard-Hinweis zeigt „Zum Abo".
- Testzahlung fehlschlagen lassen (Testkarte `4000 0000 0000 0341` als neues Zahlungsmittel, dann Rechnung erneut versuchen). Erwartung: Stand „Zahlung offen … der Zugang bleibt bis …".

### Preis ändern (zuletzt am 20.11.2026: 39 → 29 und 399 → 299 CHF)

Bei Stripe lässt sich ein Preis nicht ändern, nur durch einen neuen ersetzen. Die App zeigt den Preis aus `PREISE` (`web/lib/abo.ts`), Stripe bucht den Preis hinter der Preis-ID ab — beides muss zusammenpassen.

1. **Neue Preise anlegen** (Product catalog → Produkt „Sniixx" → *Add another price*): wiederkehrend, **in CHF**, 29.00 monatlich und 299.00 jährlich. Das Produkt bleibt dasselbe. Im Testmodus genauso (für Preview).
2. **Variablen in Vercel ersetzen**, BEVOR der Code mit den neuen Zahlen deployt wird: `STRIPE_PRICE_MONAT` und `STRIPE_PRICE_JAHR` bekommen die neuen `price_…`-IDs (Production: Live-IDs, Preview: Testmodus-IDs). Sonst stünde nach dem Deploy auf Website und `/abo` der neue Preis, und die Kasse verlangte den alten.
3. **Deployen** (den Code mergen; eine geänderte Variable wirkt erst mit dem nächsten Deploy). Ab da kostet jeder neue Abschluss den neuen Preis. Die Website (eigenes Vercel-Projekt) liest die Zahlen beim Bauen aus `web/lib/abo.ts` und baut beim selben Push neu.
4. **Kundenportal** (Settings → Billing → Customer portal → Abonnements): steht dort ein Wechsel zwischen Monats- und Jahresabo, die alten Preise durch die neuen ersetzen. Sonst wechselt ein Athlet im Portal zum alten Preis.
5. **Bestehende Abos umstellen**: jedes laufende Coach-Abo auf einem alten Preis öffnen (Billing → Subscriptions) → *Update subscription* → bei der Position den neuen Preis desselben Takts wählen (Monat → Monat, Jahr → Jahr) → **anteilige Verrechnung aus** („Don't prorate") → speichern. Der neue Preis gilt ab der nächsten Verlängerung, so wie AGB Abschnitt 5 es für Preisänderungen sagt; die laufende Periode bleibt bezahlt, es entsteht keine Rechnung. Pausierte Abos (Testphase) gleich; gekündigte enden ohnehin und brauchen es nicht. Nicht anfassen: das Produkt „Sniixx in KI-Apps".
   **Warum das Pflicht ist:** Jeder Text an einen Athleten nennt den Preis aus `PREISE` — „Nächste Zahlung am … (29 CHF)" auf `/abo` und in der Pause-Erinnerung, „Heute werden 29 CHF belastet" beim Reaktivieren, die Verzug-Mail ohne Rechnungsbetrag, die Finanzen unter „Laufende Abos". Ein Abo, das bei Stripe auf dem alten Preis bleibt, bekäme 29 angekündigt und 39 abgebucht.
6. **Die zahlenden Athleten informieren**: AGB Abschnitt 5 verspricht, Preisänderungen per Mail anzukündigen. Bei einer Senkung verliert niemand etwas, eine kurze Mail („ab deiner nächsten Verlängerung 29 statt 39 CHF") gehört trotzdem dazu.
7. **Alte Preise archivieren** (alter Preis → *Archive*), sobald kein Abo mehr darauf läuft: damit kann sie niemand mehr abschliessen, auch kein vergessener Link.
8. **Kontrolle**: im Testmodus auf `/abo` die Kasse öffnen — Stripe zeigt den neuen Betrag; beim alten Preis im Dashboard keine aktiven Abos mehr; `/admin/technik` → „Kasse und Zahlungsarten" zeigt die letzten Sitzungen.

Was die App dabei überbrückt: bis Schritt 5 erledigt ist, erkennt sie ein Abo auf einer alten Preis-ID am Takt des Preises (monatlich oder jährlich, `planAusPreisId` in `lib/abo.ts`). Es bleibt „Monatlich" oder „Jährlich", zählt in den Finanzen weiter mit, und eine Jahreszahlung zieht im Rohertrag zwölf Monate Modellkosten ab statt einem. Die Reihenfolge von Schritt 3 und 5 ist deshalb egal; Schritt 5 selbst darf nicht fehlen. Die Empfehlungs-Prämie steht je Empfehlung fest, seit sich der Geworbene registriert hat: eine offene Empfehlung von vor dem Wechsel bringt weiter 39 CHF.

### Grenzen, die man kennen muss

| | Wert |
|---|---|
| Stripe wiederholt fehlgeschlagene Webhook-Zustellungen | bis zu 3 Tage, dann nicht mehr |
| Kulanz nach dem Periodenende ohne neues Ereignis | 3 Tage (`ABO_KULANZ_TAGE`) — danach läuft der Zugang von selbst aus |
| Zugang bei offener Zahlung | 7 Tage nach dem Periodenende (`ZAHLUNGSVERZUG_TAGE`), wie in den AGB |
| Checkout- und Portal-Sitzungen je Athlet | 10 pro Stunde (`ABO_REGEL`) |
| Rückerstattungen | nur im Stripe-Dashboard — im Code gibt es keine |

Was der Code **nicht** tut: eine Kündigung selbst ausführen, Preise ändern, Rechnungen schreiben. Alles davon passiert bei Stripe; die App liest nur nach. Wer den Zustand eines Kontos von Hand korrigieren will, ändert ihn bei Stripe — der nächste Webhook oder der nächste Aufruf von `/abo` holt ihn nach.

## 13. Hintergrund-Takt (PFLICHT, 2 Minuten)

Das war einmal optional, weil GitHub Actions die Workflows im Repo ausführte. Die sind entfernt:
GitHub führt Zeitpläne nur **best effort** aus (live belegt: 46 Minuten Lücke bei 10-Minuten-Takt,
einmal sogar vier Stunden), und das Freikontingent ist endlich. Was bleibt, sind drei Wege — der
WHOOP-Webhook bei einem neuen Training, jeder App- und Telegram-Kontakt, und Vercels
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
   steht auf `/admin/technik` unter den Cron-Läufen.

**Vercels eigene Crons (seit dem Pro-Tarif, 07.09.2026):** `web/vercel.json` führt sechs Einträge
mit echten Intervallen — Morgengruss (06/09/10 UTC), Planpflege (03:30/11:30/19:30 UTC),
Nährstoff-Check (18 UTC), der Wächter **stündlich**, `activity-check-vercel` **alle 30
Minuten** als Netz unter dem externen 10-Minuten-Takt, und seit dem 15.09.2026 der
HealthKit-Verfall **täglich um 04:30 UTC** (Schritt 7 oben ist damit ein zweites Bein, kein
Pflichtjob mehr — bis dahin lief er ausschliesslich über den externen Dienst, und war er dort
nicht eingetragen, wuchs der Tresor ungebremst). Die sechs Attrappen-Routen aus der
Hobby-Zeit (`-2`, `-3`, `-daily`), die dieselbe Funktion nur unter einem zweiten Pfad
re-exportierten, sind weg. Der externe Cron-Dienst bleibt trotzdem das erste Bein: nur er ist
der Takt, den der Wächter überwacht (`activity-check` unterscheidet am Pfad, wer anklopft).
`maxDuration` des vollständigen Plan-Neuaufbaus (`plan-regenerate`, `plan-review`) steht auf
800 s, Vercels Obergrenze mit Fluid compute auf Pro — **auf einem Hobby-Projekt schlägt der
Build damit fehl**, das ist beabsichtigt (lieber rot als still auf 300 gedeckelt).

## 13a. Schutz gegen Missbrauch und Sicherheitsheader (seit 05.09.2026)

**Drossel auf allen Wegen zum Modell** (`web/lib/rateLimit.ts`, gezählt in der Datenbank, je Athlet): Chat 30 Nachrichten in 10 Minuten (Web und Messenger zusammen), Essensfoto 20 in 10 Minuten, PDF-Auswertung 5 pro Stunde (Web-Anhang, Telegram und `/profil` teilen sich den Zähler; auf `/profil` höchstens 5 Dateien à 10 MB je Anfrage), Sprachnachricht 30 in 10 Minuten, Nährwert-Ableitung 5 in 10 Minuten, Plan-Neuerstellung einmal je 90 Sekunden (atomar in der Datenbank, über Vercel-Instanzen hinweg). Eine Nachricht hat höchstens 8'000 Zeichen. Wer eine Grenze reisst, liest „Kurze Pause …" und ist nach 10 Minuten (PDF: 60) wieder frei. Die Zahlen treffen niemanden, der tippt — gemessen sind 8.4 Nachrichten je Athlet und **Tag**. Meldet ein Tester diese Nachricht, ist das der Grund. Die Grenzen gelten für JEDES Konto, auch die vom Abo-Modell freigeschalteten: Missbrauchsschutz ist keine Sparstufe.

**Zwei Notbremsen dahinter, keine Drosselung** (`web/lib/budget.ts`, Entscheid 07.09.2026): je Athlet stoppt der Coach ab dem Zehnfachen des Monatsbudgets (`COACH_BUDGET_USD`, Standard 5 $, mal `COACH_NOTBREMSE_FAKTOR`, Standard 10, also 50 $ im Monat) — danach eine Antwort am Tag, keine ungefragten Nachrichten. Für die ganze Installation stoppt ab `COACH_GESAMT_BUDGET_USD` (Standard 100 $ im Monat) JEDER Modellaufruf auf jedem Weg — Chat, Nachrichten, Bilder, Recherche, Plan; die drei Modell-Transporte in `web/lib/llm` prüfen das selbst. Beide gelten für alle Konten, auch das des Betreibers (bis zum 07.09.2026 waren drei Konten über `ohne_budgetlimit` ausgenommen). Es gibt keine Sparstufen dazwischen: entweder läuft alles normal, oder es steht. Was die Notbremsen NICHT können: einen gestohlenen API-Schlüssel schützen — wer `OPENROUTER_API_KEY` besitzt, ruft OpenRouter direkt. Dagegen helfen nur das Ausgabenlimit beim Anbieter (bei OpenRouter gesetzt; für den Anthropic-Not-Schalter in der Console setzen oder den Schlüssel am 11.09.2026 entfernen), die serverseitige Ablage (kein `NEXT_PUBLIC_`) und Rotation bei Verdacht. Der Stand beider Grenzen steht auf `/admin` (Kachel „Modellkosten“, ab 80 % eine Warnzeile) und je Athlet auf `/admin/technik` unter „Kosten und Modellverteilung“.

**Sicherheitsheader** (`web/lib/sicherheitsHeader.ts`, auf jeder Antwort): HSTS zwei Jahre mit `includeSubDomains`, `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` (nur Mikrofon, für die Sprachaufnahme). **Vor dem Umzug auf eine eigene Domain** entscheiden, ob alle künftigen Unterdomänen HTTPS können — `includeSubDomains` bindet jeden Browser, der die App einmal gesehen hat, zwei Jahre lang daran; sonst dort weglassen. **Nach jedem Deploy einmal messen** (Vercel setzt die Header über seine eigene Routing-Schicht, nicht über Nexts Server — offline nicht belegbar): `curl -sI https://<domain>/login`, `curl -sI https://<domain>/api/coach` (401) und ein `/_next/static/…`-Chunk müssen alle sechs Header tragen.

## 13b. Wächter über den Takt (läuft von selbst)

Ohne Zutun eingerichtet, hier nur zur Erklärung — und mit **einer Voraussetzung**.

**Was er prüft:** ob der externe Cron-Dienst aus Schritt 13 noch liefert. Grenze: 60 Minuten
(der Takt ist 10 Minuten, es dürfen also fünf Läufe ausfallen, bevor gemeldet wird).

**Wann:** stündlich über Vercel Cron (`0 * * * *`). Bis zum Pro-Tarif lief er einmal täglich um
12:00 UTC — diese Zahl stand hier bis zum 15.09.2026 noch, obwohl `vercel.json` längst stündlich
sagte. Derselbe Stundenlauf meldet seit dem 15.09.2026 auch die **Modellkosten** (Warnung ab 80 %
der Gesamtgrenze, Stopp bei 100 %, Notbremse einzelner Athleten — je Art einmal am Tag) und räumt
`rate_limits` und zugestellte Erinnerungen (`scheduled_messages`, nach 30 Tagen) auf; beide Zahlen
stehen in seiner Antwort unter `aufgeraeumt`.

**Wohin die Meldung geht:** per Telegram an jedes Konto mit `role = admin` und verknüpftem
Telegram. **VORAUSSETZUNG: du musst selbst Telegram verknüpft haben** (`/verbindungen`), sonst
gibt es nur die Warnzeile auf `/admin`. Höchstens eine Meldung pro Art und Tag.

**Gegenseitig:** der Wächter prüft den 10-Minuten-Takt, und der 10-Minuten-Takt prüft den Wächter
(Grenze 6 Stunden 30 — `WATCHDOG_GRENZE_MIN` in `web/lib/heartbeat.ts`, und
`tests/watchdogSchwelle.test.mjs` rechnet sie aus `vercel.json` nach, damit die Zahl nicht wieder
veraltet). Stirbt einer von beiden, meldet die andere Seite es — auch der Ausfall von Vercels Cron,
den sonst niemand bemerken würde.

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
Nachrichten). Kein Tracing. Der Server hängt an `SENTRY_DSN`; der **Browser-Teil** seit dem
15.09.2026 an `NEXT_PUBLIC_SENTRY_DSN` (`web/instrumentation-client.ts`, derselbe Filter — und die
Fehlerseiten `app/error.tsx` und `app/global-error.tsx` melden ihren Fehler mit). Beide Variablen
dürfen denselben DSN tragen. `NEXT_PUBLIC_` wird beim Build fest eingesetzt: der Browser-Teil
wirkt erst mit dem nächsten Deploy, nicht sofort wie der Server. Ohne die Variable lädt der Browser
das SDK gar nicht erst. Bewusst NICHT gebaut: `withSentryConfig` und der Quellkarten-Upload
(`SENTRY_AUTH_TOKEN`) — Stapelspuren aus dem Browser kommen minifiziert an; für den Anfang reichen
Meldung, Route und Kennung, und die Serverseite ist lesbar.

## 13d. Erreichbarkeit überwachen (UptimeRobot oder BetterStack, 3 Minuten)

Der Wächter aus 13b meldet einen toten **Takt**. Ob die **App** von aussen antwortet, prüfte bis
zum 15.09.2026 niemand — und `/login` taugt dafür nicht: die Seite liefert 200, auch wenn die
Datenbank tot ist (sie liest sie nicht). Dafür gibt es jetzt `https://<deine-Domain>/api/health`
(`web/app/api/health/route.ts`, Bewertung in `web/lib/health.ts`):

- **200** mit `{"status":"ok"|"eingeschraenkt", "db":{"ok":true,"ms":…}, "takt":{…}, "version":"<commit>"}`
- **503** NUR, wenn die Datenbank nicht binnen 5 Sekunden antwortet — dann ist die App für jeden
  Athleten unbenutzbar. Ein toter Hintergrund-Takt steht im Rumpf als `"eingeschraenkt"`, bleibt
  aber 200: den meldet der Wächter längst per Telegram, und zwei Alarme für eine Ursache sind einer
  zu viel.
- Öffentlich, ohne Sitzung, ohne Geheimnisse im Rumpf (kein Host, keine Zeilenzahlen).

Einrichten: bei [uptimerobot.com](https://uptimerobot.com) (kostenlos, 5-Minuten-Takt) oder
[betterstack.com](https://betterstack.com) einen **HTTP(s)-Monitor** auf genau diese Adresse
anlegen, Alarm per Mail — und dieselbe Alarmadresse wie beim Cron-Dienst aus Schritt 13, damit
alles an einem Ort ankommt. Optional als **Keyword-Monitor** mit dem Wort `"status":"ok"`: dann
alarmiert der Dienst auch den toten Takt, falls Telegram einmal nicht ankommt.

## 13e. Web Analytics (Vercel, 1 Minute)

`@vercel/analytics` ist eingebaut (`web/app/layout.tsx`, `<Analytics />`): Seitenaufrufe und
Besucher, cookielos, IP nur gehasht — steht so in `web/content/datenschutz.md`. Daten kommen erst,
wenn im Vercel-Dashboard **Project → Analytics → Enable** geklickt ist; ohne diesen Klick schickt
das Skript nichts und meldet auch nichts. In beiden Projekten ist er geklickt (Stand 22.12.2026).
**Auf der Website** (`marketing_sniixx`) lädt `site/public/bewegung.js` das Skript, ausser nach
«Nicht merken» im Hinweis; bis zum 22.12.2026 fehlte es dort, davor gibt es keine Zahlen. Kontingent und Preis stehen dort unter Usage (im
Pro-Tarif ist ein Grundkontingent inbegriffen). Kein weiterer Code nötig, keine Umgebungsvariable.

## 13f. Installierbar als App (PWA) — nichts einzustellen

Seit dem 21.09.2026 ist die App installierbar: Manifest, Icons und ein Service Worker, der nur die
Offline-Seite liefert (Details in `web/README.md`, „Als App installieren"). Auf Vercel ist dafür
nichts zu tun: HTTPS ist gegeben, `public/sw.js` wird mit `max-age=0, must-revalidate`
ausgeliefert und erneuert sich beim nächsten Besuch, `/manifest.webmanifest` läuft am Proxy vorbei.

**Prüfen nach dem Deploy:** `https://sniixx.com/manifest.webmanifest`, `/sw.js`, `/offline.html`
und `/apple-icon.png` müssen ohne Anmeldung mit 200 antworten (kein 307 auf `/login`). In Chrome
erscheint dann rechts in der Adressleiste das Install-Symbol (Edge: „App installieren" im Menü);
auf dem iPhone in Safari Teilen → „Zum Home-Bildschirm" mit dem Sniixx-Symbol.

**Beim Domain-Wechsel** (WECHSEL-CHECKLISTE.md): eine installierte App hängt an ihrer Herkunft.
Wer Sniixx unter `sniixx.com` installiert hat, behält die Installation; nach dem Umzug öffnet sie
die **Startseite der Website** (die Startadresse ist `/`, und die Wurzel leitet die Website nicht
weiter; korrigiert am 25.09.2026 — vorher stand hier, sie öffne die Weiterleitung). Deshalb löscht
jeder Athlet das alte Symbol und installiert von `app.sniixx.com` neu (WECHSEL-CHECKLISTE, Schritt 14
kündigt es an). Daten gehen keine verloren, sie liegen auf dem Server.

## 14. Sicherung und Wiederherstellung (vor jedem Datenbank-Eingriff)

Supabase Pro legt täglich eine Sicherung an (Dashboard → Database → Backups, Wiederherstellung des
ganzen Projekts auf den Stand des Vortags). Das deckt zwei Dinge nicht: den Stand von **jetzt**,
bevor eine Migration oder ein Eingriff von Hand läuft — und den Beweis, dass sich eine Sicherung
überhaupt zurückspielen lässt. Beides macht `web/scripts/db-sicherung.ts`:

```bash
cd web && npm run db:sicherung -- --probe
```

Der Dump landet in `~/AI-Coach-Sicherung/` (ausserhalb des Repos und ausserhalb von OneDrive — die
Datei ist ein Gesundheitsdaten-Export im Klartext, nur die Geräte-Tokens sind verschlüsselt). Mit
`--probe` wird er anschliessend in eine frische lokale Datenbank `aicoach_restore` zurückgespielt
und Tabelle für Tabelle gezählt. **Gemessen am 15.09.2026:** 32 Tabellen, 205'890 Zeilen, 13 MB;
Dump 13.5 s, Restore 24.7 s, 0 Abweichungen. Eine Sicherung, die nie zurückgespielt wurde, ist eine
Vermutung — die Probe macht daraus eine Messung.

Was drin ist: die Schemas `public` (alle Athletendaten) und `drizzle` (Migrationsstand). Was NICHT
drin ist: `auth` (die Supabase-Logins gehören `supabase_auth_admin`, und Passwort-Hashes gehören
nicht auf einen Laptop). Bei einem Totalverlust kommen die Logins aus Supabases eigener Sicherung,
die Athletendaten aus dieser; ein Konto ohne Login ist über „Passwort vergessen“ wieder erreichbar,
weil `users.email` erhalten bleibt.

Regeln: **vor jeder Migration gegen Produktion** einmal laufen lassen; alte Dumps löschen, sobald sie
nicht mehr gebraucht werden; der Laptop braucht Festplattenverschlüsselung (BitLocker). Braucht
`pg_dump`/`pg_restore` 17 (gleiche Hauptversion wie Supabase) — `PG_BIN=<Pfad>`, sonst
`C:/Program Files/PostgreSQL/17/bin`, sonst PATH. Das Passwort geht nur über `PGPASSWORD` an die
Werkzeuge, nie als Argument. Ein Restore von Hand in die Produktion ist derselbe `pg_restore`-Aufruf,
den die Probe benutzt (siehe Skript), gegen eine **leere** Zieldatenbank — nie über laufende Daten.

## 15. Die Website vor der App (`site/`, eigenes Vercel-Projekt)

Seit dem 15.09.2026 liegt neben der App eine **statisch exportierte** Marketing-Website unter `site/`
(Plan und Entscheidungen: [AUFTRAG-MARKETING-SEITE.md](AUFTRAG-MARKETING-SEITE.md)). Sie hat keinen
Server, keine Datenbank, kein Cookie und liest die drei Rechtstexte aus `web/content/` — dieselbe
Datei, zwei Leser. Bis sie fertig ist, bleibt die App auf `sniixx.com`; die Website läuft unter der
Übergangsadresse `neu.sniixx.com` und sagt Suchmaschinen „nicht indexieren".

### Vercel-Projekt anlegen (einmalig, 10 Minuten)

1. Vercel → **Add New → Project** → dasselbe GitHub-Repo wie die App importieren.
2. **Root Directory: `site`**. Framework Next.js wird erkannt.
3. **Settings → Build & Deployment → „Include source files outside of the Root Directory": AN.**
   Ohne das findet der Build `../web/content` nicht und bricht ab — mit Absicht laut, statt leere
   Rechtstexte zu liefern.
4. Umgebungsvariablen (die ersten zwei für Production **und** Preview, `NEXT_PUBLIC_SITE_INDEXIEREN`
   **nur Production** — sonst wird jede Vorschau indexierbar):

   | Variable | Heute | Nach dem Wechsel |
   |---|---|---|
   | `NEXT_PUBLIC_APP_URL` | `https://sniixx.com` | `https://app.sniixx.com` |
   | `NEXT_PUBLIC_SITE_URL` | `https://neu.sniixx.com` | `https://sniixx.com` |
   | `NEXT_PUBLIC_SITE_INDEXIEREN` | (nicht setzen) | `1`, nur Production |

   Jeder Knopf ins Konto liest `NEXT_PUBLIC_APP_URL` — es gibt im Code keine zweite Adresse.
5. **Domains → `neu.sniixx.com`** hinzufügen. Die Zone liegt bei Vercel, der DNS-Eintrag entsteht von selbst.
6. Deploy. **Danach prüfen:** Startseite antwortet; `/datenschutz`, `/impressum`, `/agb` zeigen
   dieselben Texte wie die App; `/robots.txt` enthält `Disallow: /`; im Quelltext steht
   `<meta name="robots" content="noindex, nofollow">`.

Lokal: `cd site && npm install && npm run dev` (Port 3078), `npm test` sind die Wächter (Zusagen
gegen den Code der App, Preise, Probezeit, Sportarten, Design-Regeln, Links), `npm run build` schreibt `out/`.

### Mail auf `@sniixx.com` (iCloud+, einmalig, Betreiber)

Heute zeigt der MX-Eintrag der Wurzel auf den **Resend-Empfang** (`inbound-smtp.eu-west-1.amazonaws.com`);
Post an `@sniixx.com` ist nur im Resend-Dashboard unter „Receiving" lesbar. Der Versand der App läuft
über `send.sniixx.com` und ist davon **nicht** betroffen — er bleibt, wie er ist.

1. iPhone/Mac → Einstellungen → Apple-ID → iCloud → **iCloud Mail → Eigene E-Mail-Domain** → Domain
   `sniixx.com` eintragen. Apple zeigt die DNS-Werte an; die exakten Werte gelten, die folgende
   Liste sagt nur, welche Einträge kommen.
2. In der Vercel-DNS-Zone (Domains → sniixx.com → DNS Records):
   - den bestehenden **MX auf den Resend-Empfang löschen** (sonst gibt es zwei Empfänger, und Apple
     lehnt die Einrichtung ab),
   - **MX** `mx01.mail.icloud.com` und `mx02.mail.icloud.com` (Prioritäten laut Apple),
   - **TXT** `apple-domain=…` (der Nachweis, dass die Domain dir gehört),
   - **TXT** SPF `v=spf1 include:icloud.com ~all` — steht auf der Wurzel schon ein SPF-Eintrag,
     `include:icloud.com` dort **hineinnehmen** statt einen zweiten anzulegen (es darf nur einen geben),
   - **CNAME** `sig1._domainkey` (DKIM, Wert von Apple).
3. Zurück bei Apple auf „Fertig", dann die Adressen `coach@sniixx.com` und `info@sniixx.com` anlegen.
   `info@` ist seit dem 24.09.2026 die EINE öffentliche Kontaktadresse: Impressum, Datenschutz, AGB,
   Fuss jeder Mail, Antwortadresse (Reply-To), Website und `/.well-known/security.txt`
   (`web/lib/anbieter.ts`, `tests/anbieter.test.mjs`). `hallo@` ist nicht mehr nötig.
4. **Prüfen:** von einem fremden Konto an `info@sniixx.com` schreiben — die Mail muss im iCloud-Postfach
   landen; und der Passwort-Reset der App (Absender `noreply@sniixx.com`) muss weiterhin ankommen.

   > **Stand am 24.09.2026, live gemessen:** die iCloud-Einträge stehen (MX, `apple-domain`, SPF, DKIM),
   > aber der Resend-MX aus Schritt 2 steht noch **daneben, mit derselben Priorität 10**. Ein Teil der
   > Post an `info@` landet deshalb im Resend-Dashboard statt im Postfach. Den Eintrag löschen.

Was sich damit ändert: Antworten auf Mails der App kommen im Postfach an statt im Resend-Dashboard.
Was sich nicht ändert: Bestätigungs-, Reset- und Einladungsmails gehen weiter über Resend raus.

**DMARC (5 Minuten, fehlt Stand 24.09.2026):** in derselben DNS-Zone ein TXT-Eintrag mit dem Namen
`_dmarc` und dem Wert `v=DMARC1; p=none; rua=mailto:info@sniixx.com; adkim=r; aspf=r`. Er sagt
empfangenden Servern, was mit Mails geschehen soll, die sich als `@sniixx.com` ausgeben, ohne es zu
sein, und schickt Berichte darüber an `info@`. Gmail und Yahoo verlangen ihn von Absendern, die
viele Mails schicken; für alle anderen verbessert er die Zustellung. Nach zwei bis vier Wochen
ohne Auffälligkeiten in den Berichten auf `p=quarantine` stellen.

## Mehrbenutzer-Test

Sobald Schritte 1–4 erledigt sind, ist die App bereit für mehrere Personen:

1. Jede Person ruft die Vercel-URL auf und registriert ein eigenes Konto.
2. Auf `/profil` wählt jede Person ihre Sportart, ihr Level und trägt ihr Ziel ein.
3. Auf `/verbindungen` verbindet jede Person ihre eigenen Konten (Strava/Telegram/etc.) — alle Daten sind pro Konto getrennt (siehe KONZEPT.md §3.2, "Vault"-Prinzip) und verschlüsselt gespeichert.
4. Coach-Chat, Trainingsplan und Dashboard sind sofort personalisiert nutzbar.
