# Anleitung: Umzug auf app.sniixx.com und Start

**Stand:** 25.09.2026. Ersetzt die Checkliste vom 16.09.
- **Geprüft:** Drei unabhängige Suchen im Code ergaben 96 Befunde, ein vierter Prüfer las die fertige Anleitung gegen und fand 24 Punkte. Alle sind eingearbeitet.
- **Gemessen an der Produktion:** 8 Konten, davon 4 mit gekoppeltem iPhone, 6 mit Telegram, 7 mit Strava. Es läuft kein Abo.

**Heute:** Die App liegt auf `sniixx.com`, die Website auf `neu.sniixx.com`.
**Danach:** Die Website liegt auf `sniixx.com`, die App auf `app.sniixx.com`, bei den Anbietern ist alles umgestellt, und Sniixx ist startbereit.

**So benutzt du die Anleitung:**
- Die Schritte der Reihe nach abarbeiten. Teil 1 darf sich über Tage ziehen, Teil 2 ist ein Abend am Stück.
- Nach einem Schritt „prüf mal Schritt N“ an Claude schreiben. Dann wird live nachgemessen, statt geraten.
- **Nichts in diesem Dokument ist Code.** Die App erkennt seit dem 25.09. allein an der Variable `APP_URL`, wo sie liegt. Der frühere Wechsel-Zweig `wechsel-app` wird nicht mehr gebraucht.

| Teil | Wann | Dauer | Merken die Athleten etwas? |
|---|---|---|---|
| 1. Vorbereitung (Schritte 1–16) | beliebig früh, über Tage | je 2–15 Minuten | nein |
| 2. Der Wechsel-Abend (Schritte 17–25) | ein Abend, am Stück | 60 Minuten | ja, einmal neu anmelden |
| 3. Die Tage danach (Schritte 26–32) | in der Woche danach | je 5–30 Minuten | nein |

**Zwei Warnungen vorweg:**
- **Vercel hat zweimal „Domains“.** Einmal im **Projekt** (Settings → Domains), einmal für das ganze **Konto** (oberer Reiter Domains). Im Konto liegt die DNS-Zone von `sniixx.com` mit Mail, DKIM und der Google-Bestätigung. **Dort nie die Domain löschen.** Umgezogen wird nur in den Projekt-Einstellungen.
- **„Redeploy“ heisst in dieser Anleitung immer:** Projekt → **Deployments** → den Eintrag mit den Etiketten **Production** und **Current** wählen (nicht einen mit „Preview“) → ⋯ → **Redeploy** → im Dialog steht „Production“ → **Redeploy**. Warten, bis der neue Eintrag oben **Ready** und **Current** zeigt.

**Die Bilder zum Hochladen** (Telegram, Stripe, Google) liegen im Repo unter `web/public/marke/`. Ab Schritt 3 auch unter `https://app.sniixx.com/marke/sniixx-voll-512.png` und `…/sniixx-voll-120.png`. Seit dem 25.09.2026 zeigen sie das Zeichen in Signalrot (weisse schräge i) — wer vorher das grüne hochgeladen hat, lädt es neu hoch.

---

## Teil 1 — Vorbereitung

Keiner dieser Schritte ändert etwas für die Athleten. Schritt 3 muss vor 4 bis 8 kommen.

### Schritt 1: Den alten Resend-Eingang löschen (5 Minuten)

**Warum:** Ein Teil der Post an `info@sniixx.com` landet heute bei Resend statt in deinem iCloud-Postfach.

1. vercel.com → oberer Reiter **Domains** (Konto) → `sniixx.com` → Liste **DNS Records**.
2. Die Zeile mit Typ **MX** und Wert `inbound-smtp.eu-west-1.amazonaws.com` → rechts ⋯ → **Delete** → bestätigen. Gelöscht wird nur diese Zeile.
3. **Stehen lassen:** die MX-Zeilen `mx01.mail.icloud.com` und `mx02.mail.icloud.com` sowie die MX-Zeile beim Namen `send` mit `feedback-smtp.eu-west-1.amazonses.com` (darüber verschickt die App ihre Mails).

### Schritt 2: DMARC eintragen (5 Minuten)

**Warum:** Ohne DMARC landen Mails der App eher im Spam, und Fremde können sich leichter als `@sniixx.com` ausgeben.

1. Dieselbe Seite → **Add** → Name `_dmarc` · Type `TXT` · Value `v=DMARC1; p=none; rua=mailto:info@sniixx.com; adkim=r; aspf=r` · TTL leer → **Add**.
2. Danach kommen an `info@` ab und zu Mails mit Berichten als ZIP- oder XML-Anhang. Sie sind für Maschinen, du musst nichts tun. Nach zwei bis vier Wochen ohne Probleme `p=none` durch `p=quarantine` ersetzen.

### Schritt 3: `app.sniixx.com` dem App-Projekt geben (5 Minuten)

**Warum:** Ab hier ist die App unter beiden Adressen erreichbar. Alles Weitere kann damit vorher doppelt laufen, statt am Abend auf einen Schlag.

1. Vercel → das **Projekt, das heute `sniixx.com` trägt** (die App) → **Settings** → **Domains** → **Add** → `app.sniixx.com` → **Add**. Den DNS-Eintrag legt Vercel in der eigenen Zone selbst an; das Zertifikat entsteht nach ein bis zwei Minuten.
2. **Prüfen:** `https://app.sniixx.com/api/health` öffnen → dort steht `"status":"ok"`.
3. **Bis zum Abend** `app.sniixx.com` nur für diese Prüfung und die Einträge bei den Anbietern benutzen. Dort nicht anmelden und die Adresse nirgends verlinken. Die App hält bis zum Abend `sniixx.com` für ihre Adresse, eine Google-Anmeldung auf `app.sniixx.com` würde deshalb zurück auf `sniixx.com` führen.

### Schritt 4: Den externen Takt umstellen (5 Minuten)

**Warum:** cron-job.org weckt die App alle 10 Minuten. Nach dem Wechsel antwortet `sniixx.com` mit einer Weiterleitung, und nach wiederholten Fehlern schaltet cron-job.org den Job ab. Seit Schritt 3 geht die Umstellung ohne Lücke.

1. cron-job.org → **Cronjobs**. Der eine, der zählt, ruft `…/api/cron/activity-check?secret=…` alle 10 Minuten auf. DEPLOYMENT.md empfiehlt dazu zwei weitere (`plan-review`, `healthkit-compact`), die aber auch Vercel selbst mehrmals täglich startet. Wer nur den einen hat (Stand 26.09.), braucht keine weiteren.
2. Bei jedem vorhandenen Job **Edit** → in der URL `https://sniixx.com/` durch `https://app.sniixx.com/` ersetzen, das `?secret=…` bleibt → **Save**.
3. Beim nächsten Lauf zeigt jeder Job einen grünen Status (200).
4. Falls du einen Erreichbarkeits-Monitor hast (UptimeRobot oder BetterStack): dort ebenso `https://app.sniixx.com/api/health` eintragen.

### Schritt 5: Webhook-Felder bei den Anbietern umstellen (5 Minuten)

**Warum:** Diese Felder nehmen nur eine Adresse. Seit Schritt 3 erreicht die neue dieselbe App, deshalb geht das jetzt ohne Lücke.

Welche Anbieter eingerichtet sind, zeigt `/admin/technik` → Karte **Umgebungsvariablen** aufklappen → unten **Alle Variablen zeigen**. Ein ✓ bei der genannten Variable heisst eingerichtet.

- **Wahoo** (in Betrieb): developers.wahooligan.com → die **produktive** App → Webhook-URL `https://app.sniixx.com/api/webhooks/wahoo`. Ein Token darin bleibt, wie es ist.
- **WHOOP** (✓ bei `WHOOP_CLIENT_ID`): developer-dashboard.whoop.com → Webhook-URL `https://app.sniixx.com/api/webhooks/whoop`.
- **WhatsApp** (✓ bei `WHATSAPP_TOKEN`): developers.facebook.com/apps → `Sniixx Coach` → **Anwendungsfälle** → bei WhatsApp **Anpassen** → **Konfiguration** → Rückruf-URL `https://app.sniixx.com/api/whatsapp/webhook` → **Bestätigen und speichern**. Der Verifizierungstoken bleibt derselbe ([ANLEITUNG-WHATSAPP.md](ANLEITUNG-WHATSAPP.md), Schritt 8).
- **Google-Health-Subscriber** (✓ bei `GOOGLE_HEALTH_WEBHOOK_SECRET`): er ist per API angelegt; für die Umstellung Claude fragen.

### Schritt 6: Supabase die neue Rückadresse erlauben (2 Minuten)

**Warum:** Beim Anmelden mit Google schickt Supabase nur an Adressen aus seiner Liste zurück.

1. supabase.com → Projekt → **Authentication** → **URL Configuration** → **Redirect URLs** → **Add URL** → `https://app.sniixx.com/**` → speichern.
2. Die **Site URL** bleibt vorerst `https://sniixx.com`, sie folgt in Schritt 21. Der alte Eintrag `https://sniixx.com/**` bleibt stehen.

### Schritt 7: Rückadressen bei den Anbietern ergänzen (15 Minuten)

**Warum:** Nach dem Wechsel schickt die App beim Verbinden `app.sniixx.com` als Rückadresse. Steht sie beim Anbieter nicht, bricht er mit „redirect_uri mismatch“ ab. Bestehende Verbindungen laufen weiter, betroffen ist nur neues Verbinden.

Überall die neue Adresse **zusätzlich** eintragen, die alte stehen lassen:

- **Strava:** nichts zu tun. Am 25.09. gemessen: Strava lässt `app.sniixx.com` schon mit der heutigen Einstellung zu.
- **Google Kalender:** console.cloud.google.com → oben das Projekt der Anmeldung/Kalender → **APIs & Dienste** → **Anmeldedaten** → unter „OAuth 2.0-Client-IDs“ den Client öffnen, bei dem unter **Autorisierte Weiterleitungs-URIs** schon `https://sniixx.com/api/connections/google-calendar/callback` steht. Nicht den mit `…supabase.co/auth/v1/callback`, der bleibt, wie er ist. Dort `https://app.sniixx.com/api/connections/google-calendar/callback` hinzufügen → **Speichern**.
- **Google Health:** im Google-Health-Projekt dasselbe mit `https://app.sniixx.com/api/connections/google-health/callback`.
- **Microsoft Kalender:** entra.microsoft.com → **App-Registrierungen** → die App → **Authentifizierung** → unter „Web“ **URI hinzufügen** → `https://app.sniixx.com/api/connections/microsoft-calendar/callback` → **Speichern**.
- **Wahoo:** produktive App → Redirect-URIs → `https://app.sniixx.com/api/connections/wahoo/callback` ergänzen. Nimmt das Feld nur eine Adresse, folgt es am Abend in Schritt 18.
- **Polar:** admin.polaraccesslink.com → der Client → `https://app.sniixx.com/api/connections/polar/callback`. Nur ein Feld: auch hier Schritt 18.
- **WHOOP, Oura, Suunto** (nur bei ✓, siehe Schritt 5): dasselbe Muster mit `https://app.sniixx.com/api/connections/<anbieter>/callback`.
- **COROS:** kein Selbstservice. Dem Partnerkontakt schreiben, dass Callback-Domain und Push-Adressen auf `https://app.sniixx.com` wechseln (`…/api/webhooks/coros`, `…/status`, `…/daily`).
- **Sentry** (nur bei ✓ bei `NEXT_PUBLIC_SENTRY_DSN`): sentry.io → Projekt → **Settings** → **Security & Privacy** → **Allowed Domains**: steht dort nicht `*`, `app.sniixx.com` ergänzen.

### Schritt 8: Den neuen Stripe-Endpunkt vorbereiten (5 Minuten)

**Warum:** Die App prüft Stripe-Nachrichten mit genau einem Schlüssel. Der neue Endpunkt wird deshalb jetzt angelegt und erst am Abend aktiv.

1. dashboard.stripe.com → oben muss der **Live-Modus** aktiv sein (Schalter „Testmodus“ bzw. „Sandbox“ aus).
2. **Developers** → **Webhooks** → **Add endpoint** → URL `https://app.sniixx.com/api/webhooks/stripe` → dieselben acht Ereignisse wie beim bestehenden Endpunkt: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`, `charge.refunded`, `charge.dispute.closed`.
3. Den neuen Endpunkt sofort **deaktivieren** (⋯ → Disable).
4. Beim neuen Endpunkt das **Signing secret** anzeigen (`whsec_…`) und im Passwortmanager ablegen. Es ist ein anderes als das heutige.

### Schritt 9: Die Sync-App neu bauen lassen (10 Minuten, danach 1–2 Stunden warten)

**Warum:** Der Build 0.1.2 bringt den neuen Namen, das Icon und eine Korrektur, die für den Umzug zählt: Neu koppeln hebt eine Sperre auf, die bisher nur „Entkoppeln“ löste. Der letzte Build läuft ausserdem um den 15.12. ab. Der Code dafür liegt seit dem 25.09. auf `main`.

1. https://expo.dev/settings/access-tokens → **Create token**, Name `github-sync-app` → erstellen und **kopieren**. Er wird nur einmal gezeigt.
2. https://github.com/GarminBot/Project-X/settings/secrets/actions → **New repository secret** → Name `EXPO_TOKEN`, Wert einfügen → **Add secret**.
3. Im Repo **Actions** → links „Sync-App neu bauen (TestFlight 90 Tage)“ → **Run workflow** → Branch `main` → **Run workflow**.
4. **Grün allein heisst nichts:** Ohne Token überspringt der Lauf alles und bleibt trotzdem grün. Im Lauf muss der Schritt „Bauen und einreichen“ ausgeführt sein, nicht übersprungen, und unter expo.dev → Projekt → **Builds** steht ein neuer iOS-Build 0.1.2 (20–90 Minuten).
5. Der Build geht von selbst an App Store Connect. Die Version ist neu, deshalb prüft Apple sie für die externe Testgruppe womöglich kurz. Erscheint er nicht von selbst bei den Testern: App Store Connect → **TestFlight** → die Gruppe mit dem öffentlichen Link → **Builds** → **+**.
6. Wird der Lauf rot: den Link zum Lauf an Claude.

### Schritt 10: App Store Connect (5 Minuten)

1. https://appstoreconnect.apple.com/apps/6809604535 → **App-Informationen** → **Name** `Sniixx Sync` → **Sichern**. Ist der Name vergeben, einen Zusatz wählen und Claude sagen.
2. **TestFlight** → **Testinformationen**: Links auf Seiten (`sniixx.com/datenschutz`) bleiben gültig. Links auf Dateien (Videos, Bilder unter `sniixx.com/…`) gehen nach dem Wechsel ins Leere und gehören auf `app.sniixx.com`.

### Schritt 11: Strava — Grenze und Abo (5 Minuten)

**Warum:** Ohne Stravas Review dürfen höchstens 10 Personen Strava verbinden (heute 7). Die elfte bekommt beim Verbinden einen Fehler.

1. strava.com/settings/api (angemeldet mit dem Konto, dem die App gehört): die Zahl bei „Athlete Capacity“ notieren.
2. In den Strava-Einstellungen prüfen, dass dein Abo aktiv ist und sich verlängert.

### Schritt 12: Zwei Einstellungen in Vercel (5 Minuten)

1. **`INTERNAL_SECRET`:** im Passwortmanager einen Zufallswert mit 64 Zeichen erzeugen. Vercel → App-Projekt → **Settings** → **Environment Variables** → `INTERNAL_SECRET`, für **Production und Preview** → speichern. Er trennt die internen Aufrufe vom Cron-Geheimnis, das in URLs steht.
2. **Web Analytics:** Vercel → **App-Projekt** → **Analytics** → **Enable**. Beim Website-Projekt **nicht**: die Website hat dafür keinen Code. Legt Vercel einen Pull Request „install-vercel-web-analytics“ an, nicht mergen.
3. Beides wirkt mit dem nächsten Deploy, spätestens am Abend.

### Schritt 13: Die Sicherung vom 24.09. löschen (2 Minuten)

**Warum:** `C:\Users\fynnz\AI-Coach-Sicherung\aicoach-2026-09-24T11-48-33.dump` (6.8 MB) enthält alle Gesundheitsdaten im Klartext.

1. Im Explorer die Datei markieren → **Shift + Entf** (ohne Papierkorb) → bestätigen.
2. Für künftige Sicherungen: Windows 11 Home hat kein BitLocker, sondern die **Geräteverschlüsselung** (Einstellungen → Datenschutz und Sicherheit → Geräteverschlüsselung). Steht sie auf „Ein“, ist die Festplatte geschützt.

### Schritt 14: Den Abend festlegen und die Athleten informieren (5 Minuten)

**Warum:** Nach dem Wechsel muss sich jeder einmal neu anmelden, weil die Anmeldung an der Adresse hängt. Wer Sniixx als Symbol auf dem Home-Bildschirm hat, landet danach auf der Website.

1. Einen Abend mit einer freien Stunde wählen, nicht zwischen 06:00 und 08:00 (Morgennachrichten).
2. Claude „schick die Ankündigung für den [Datum], ab [Uhrzeit]“ schreiben. Sie geht an alle acht Konten, per Telegram oder sonst per Mail. Vorschlag:

   > Ab [Datum], etwa [Uhrzeit], liegt Sniixx unter **app.sniixx.com** (sniixx.com wird zur Website). Was du tun musst: einmal neu anmelden. Hast du Sniixx als Symbol auf dem Home-Bildschirm, lösch es und leg es von app.sniixx.com neu an. Die Sync-App auf dem iPhone sollte ohne dein Zutun weiterlaufen. Kommen nach einem Tag keine Daten: die Sync-App in TestFlight aktualisieren und in Sniixx unter Verbindungen neu koppeln. Klappt das nicht, in der Sync-App zuerst «Entkoppeln», dann neu koppeln.

### Schritt 15: Kurz vor dem Abend — alles da? (2 Minuten)

Den Abend erst beginnen, wenn die Schritte 3 bis 8 erledigt sind. Claude „prüf die Vorbereitung“ schreiben. Gemessen werden:
- `app.sniixx.com` und der Takt
- der Live-Stand von App und Website, samt Umzugs-Code
- DNS und die Registrierungen

### Schritt 16: Unabhängig vom Umzug, jederzeit

- **Telegram (BotFather, 5 Minuten):** Namen, Befehle und Texte setzt der Code selbst. In Telegram `@BotFather` (blauer Haken):
  - `/setuserpic` → Bot wählen → `sniixx-voll-512.png` **als Foto** schicken, nicht als Datei.
  - `/setjoingroups` → Bot wählen → **Disable**.
- **EU-Vertreter (Art. 27 DSGVO):** Sniixx spricht Kunden in der EU an und verarbeitet Gesundheitsdaten, deshalb braucht es eine Vertretung in der EU. Dafür gibt es Dienstleister (Suchbegriff „EU-Vertreter Art. 27 DSGVO“). Name und Adresse danach an Claude, dann kommen sie in die Datenschutzerklärung.

---

## Teil 2 — Der Wechsel-Abend

Die Reihenfolge zählt. Die Schritte 18 bis 23 ohne Pause machen: in dieser Zeit funktionieren auf `sniixx.com` das Verbinden von Geräten und die Google-Anmeldung nicht. Die Passwort-Anmeldung und alles andere laufen weiter.

### Schritt 17: Stripe — den neuen Endpunkt dazuschalten (1 Minute)

dashboard.stripe.com (Live-Modus) → **Developers** → **Webhooks** → der Endpunkt `app.sniixx.com` → **Enable**. Der alte bleibt vorerst aktiv. Ereignisse kommen in dieser Zeit doppelt an; die App zählt jedes nur einmal.

### Schritt 18: Die App auf die neue Adresse stellen (10 Minuten, meist Wartezeit)

1. Vercel → App-Projekt → **Settings** → **Environment Variables**:
   - `APP_URL` = `https://app.sniixx.com` (ohne Schrägstrich am Ende), für **Production und Preview**
   - `STRIPE_WEBHOOK_SECRET` = das Secret aus Schritt 8, **nur Production**. In Preview bleibt der Testmodus-Wert.
2. Hatten Wahoo oder Polar in Schritt 7 nur ein Feld für die Rückadresse: jetzt dort auf `app.sniixx.com` umstellen.
3. **Redeploy** (siehe oben: den Eintrag mit Production und Current).
4. **Was ab jetzt gilt:**
   - Die App baut alle Rückadressen, Mail-Links und Anstösse aus `app.sniixx.com`. Ohne Sitzung führt ihre Wurzel auf die Anmeldung, die Rechtstexte-Links zeigen auf die Website.
   - Sie setzt überall `noindex`. Aus dem Suchindex verschwinden ihre Seiten erst beim nächsten Besuch von Google; auch deshalb 18 bis 23 am Stück.
   - `sniixx.com` zeigt noch die App.

### Schritt 19: Stripe — den alten Endpunkt abschalten (1 Minute)

Erst wenn der Deploy aus Schritt 18 **Ready** zeigt: in Stripe den alten Endpunkt (`sniixx.com`) **deaktivieren**. Gelöscht wird er erst in Schritt 32.

### Schritt 20: Auf der neuen Adresse anmelden und prüfen (5 Minuten)

1. `https://app.sniixx.com` öffnen und anmelden, samt Zwei-Faktor-Code. Die Anmeldung auf `sniixx.com` gilt dort nicht.
2. `https://app.sniixx.com/admin/technik`:
   - Karte **Umgebungsvariablen** aufklappen: oben steht „✓ APP_URL gegen die Adresse dieser Seite“.
   - Karte **Telegram-Webhook** → **Webhook neu registrieren** (oder „Telegram-Webhook sichern“): danach schickt Telegram an `https://app.sniixx.com/api/telegram/webhook`.
3. **Steht irgendwo ⚠️: nicht weiter zu Schritt 23**, sondern Claude fragen.

### Schritt 21: Supabase Site URL (1 Minute)

1. Supabase → **Authentication** → **URL Configuration** → **Site URL** = `https://app.sniixx.com` → speichern.
2. Auf `/admin/technik` → **Umgebungsvariablen** steht danach bei „Anmeldung gegen Supabase“, dass Site URL und App-Adresse übereinstimmen.

### Schritt 22: Die Website vorbereiten (10 Minuten, meist Wartezeit)

1. Vercel → **Website-Projekt** (das mit `neu.sniixx.com`) → **Settings** → **Environment Variables**:
   - `NEXT_PUBLIC_APP_URL` = `https://app.sniixx.com` (Production und Preview)
   - `NEXT_PUBLIC_SITE_URL` = `https://sniixx.com` (Production und Preview)
   - `NEXT_PUBLIC_SITE_INDEXIEREN` = `1`, **nur Production**, nie Preview
2. **Redeploy** im Website-Projekt. Die Website ist danach fertig gebaut, liegt aber noch auf `neu.sniixx.com`.

### Schritt 23: Die Domains tauschen (5 Minuten)

1. Vercel → **App-Projekt** → **Settings** → **Domains**: zuerst `www.sniixx.com` entfernen (falls es dort steht), dann `sniixx.com` (⋯ → **Remove**). `app.sniixx.com` bleibt.
2. Vercel → **Website-Projekt** → **Settings** → **Domains** → **Add** → `sniixx.com`.
   - Im Dialog **nicht** die empfohlene Variante „www.sniixx.com hinzufügen und sniixx.com dorthin umleiten“ wählen.
   - Stattdessen: `sniixx.com` hinzufügen und `www.sniixx.com` auf `sniixx.com` umleiten (308).
3. **Kontrolle in der Liste:**
   - bei `sniixx.com` steht **Production**
   - bei `www.sniixx.com` steht **Redirect to sniixx.com (308)**
   - `neu.sniixx.com` bleibt vorerst stehen, sie ist der Rückweg

   Die Richtung zählt: Die Weiterleitungen und die Durchreichung der Website hängen am Namen `sniixx.com`, nicht an `www`.
4. **Was jetzt passiert:** `sniixx.com` zeigt die Website. Alte App-Links leiten auf `app.sniixx.com` weiter; das gilt für `sniixx.com/plan` genauso wie für Links in Mails und Telegram. Uploads der Sync-App und das Abbestellen aus alten Mails reicht die Website an die App durch, ohne Weiterleitung.

### Schritt 24: Prüfen lassen (5 Minuten)

Claude „prüf den Wechsel“ schreiben. Gemessen werden:
- `sniixx.com` zeigt die Website und darf in den Index, `app.sniixx.com` nicht.
- Alte Links landen bei der App, die Rechtstexte kommen von der Website.
- Telegram und Strava sind auf der neuen Adresse registriert.
- Der Takt läuft, und der Live-Stand stimmt.

### Schritt 25: Von Hand ausprobieren (10 Minuten)

- [ ] Abmelden und mit **Google** neu anmelden (prüft Schritt 6).
- [ ] `/verbindungen`: bei einem Anbieter, mit dem du **nicht** verbunden bist (z.B. Google Kalender oder WHOOP), auf „Verbinden“ tippen. Erscheint die Zustimmungsseite des Anbieters und kein „redirect_uri mismatch“, stimmt die Rückadresse. Dort abbrechen.
  **Eine bestehende Verbindung nicht trennen:** Trennen löscht alle Trainings dieser Quelle, und Strava holt danach nur sieben Tage zurück.
- [ ] In Telegram dem Bot schreiben und eine Antwort bekommen.
- [ ] Stripe → **Webhooks** → Endpunkt `app.sniixx.com`: gab es in den letzten Tagen ein Live-Ereignis, dieses **Erneut senden** und eine 200 erwarten. Doppelt schadet nicht, jede Ereignis-ID zählt einmal. Eine 400 heisst falsches Secret.
- [ ] iPhone: die Sync-App öffnen. Unter „Server“ steht noch `sniixx.com`, genau das prüft die Durchreichung.
  - **Jetzt synchronisieren** tippen. Unter „Letzter Lauf“ steht danach „… angenommen“ oder „nichts Neues“, bei „Zuletzt bestätigt“ die aktuelle Uhrzeit.
  - Steht oben „Sniixx hat das Token abgewiesen“: Claude melden, bevor Athleten angeschrieben werden, denn dann trägt die Durchreichung nicht. Für dein eigenes iPhone: in Sniixx unter Verbindungen neu koppeln (mit Build 0.1.2 ein Tipp, davor zuerst „Entkoppeln“).
- [ ] Hattest du Sniixx als Symbol: löschen und von `app.sniixx.com` neu anlegen.

---

## Teil 3 — Die Tage danach

### Schritt 26: Kamen alle iPhones durch? (am Tag danach, Pflicht)

Claude „prüf die iPhones“ schreiben. Nachgesehen wird, von welchen der vier gekoppelten iPhones seit dem Wechsel Daten kamen. Fehlen welche, entscheiden wir gemeinsam, ob sie neu koppeln sollen.

### Schritt 27: Search Console (5 Minuten)

search.google.com/search-console → Property `sniixx.com` → **Sitemaps** → `https://sniixx.com/sitemap.xml` einreichen. Nach ein paar Tagen unter **Seiten** nachsehen, ob Google die Website führt statt der alten App-Seiten.

### Schritt 28: Google — Name, Logo, Verifizierung (30 Minuten, dazu ein Demovideo)

Für jedes Projekt in console.cloud.google.com (Anmeldung/Kalender und Google Health):

1. **Google Auth Platform** → **Branding**:
   - App-Name `Sniixx Coach`
   - Support-Mail `info@sniixx.com`
   - Logo `sniixx-voll-120.png`
   - Startseite `https://sniixx.com`
   - Datenschutz `https://sniixx.com/datenschutz`
   - Nutzungsbedingungen `https://sniixx.com/agb`
   - autorisierte Domain `sniixx.com` (sie deckt `app.sniixx.com` mit ab)
   - Entwickler-Kontakt `info@sniixx.com`

   Dann **Speichern**.
2. **Zielgruppe** → **App veröffentlichen** (In production).
3. **Verifizierungscenter:** Für `calendar.readonly` braucht es eine Begründung auf Englisch und ein Demovideo (YouTube, nicht gelistet). Beides bereitet Claude vor, wenn du so weit bist.

### Schritt 29: Stripe-Profil und TWINT (15 Minuten)

dashboard.stripe.com → **Settings**:
- **Business → Public details:**
  - Name `Sniixx Coach`
  - Support-Mail `info@sniixx.com`
  - Website `https://sniixx.com`
  - Datenschutz `https://sniixx.com/datenschutz`
  - AGB `https://sniixx.com/agb`
  - Statement Descriptor `SNIIXX COACH`
- **Business → Branding:** Icon `sniixx-voll-512.png`, Markenfarbe `#1A0F0E` (Russ, der dunkle Grund, auf dem das rote Zeichen steht), Akzentfarbe `#D92B20` (Signalrot, die Farbe der Knöpfe). Bis zum 25.09.2026 standen hier die grünen Werte.
- **Billing → Customer portal:** die Links zu AGB und Datenschutz.
- **Business → Customer emails:** „Successful payments“ einschalten.
- **Payments → Payment methods:** **TWINT** einschalten. Bietet Stripe TWINT für Abos nicht an, Claude melden; dann kommt TWINT aus den vier Texten, die es versprechen.

### Schritt 30: Die Probezeit scharf schalten (Entscheid)

Vorher muss eine Zahlung im Testmodus durchgelaufen sein. Die läuft nicht auf `app.sniixx.com` (dort gelten die Live-Schlüssel), sondern auf einer Vorschau mit Testmodus-Schlüsseln; wie genau, zeigt Claude. Danach: Vercel → App-Projekt → **Settings** → **Environment Variables** → `COACH_PROBEZEIT_AKTIV` = `1`, nur Production → **Redeploy**. Ab da ruht der Coach nach 30 Tagen ohne Abo, für alle Konten ohne Freischaltung auf `/admin`.

### Schritt 31: Den Rückweg schliessen (nach einer Woche ohne Probleme)

1. Vercel → Website-Projekt → **Domains** → `neu.sniixx.com` → **Edit** → dauerhafte Weiterleitung (308) auf `sniixx.com`.
2. Claude „Wechsel abschliessen“ schreiben. Dann stellt Claude die Weiterleitungen der Website auf dauerhaft (308) und löscht den alten Zweig `wechsel-app`.

### Schritt 32: Aufräumen (optional)

- Stripe: den alten Endpunkt (`sniixx.com`) löschen.
- Bei Google, Microsoft, Wahoo und Polar die alten Rückadressen (`sniixx.com/…`) entfernen.
- In Supabase `https://sniixx.com/**` aus der Redirect-Liste nehmen.

---

## Was sich von selbst umstellt

Am Code geprüft, damit du dir darüber keine Gedanken machen musst:

- **Adressen aus `APP_URL`:** Rückadressen beim Verbinden, Links in neuen Mails und Telegram-Nachrichten, Kasse und Kundenportal von Stripe, die internen Anstösse, der Kopplungs-Code für neue iPhones.
- **Telegram-Webhook und Strava-Abo:** Der Hintergrund-Takt merkt die neue Adresse und registriert neu, spätestens 30 Minuten nach dem Deploy in Schritt 18. Schritt 20 macht es für Telegram sofort.
- **Suchindex:** Auf `app.sniixx.com` steht überall `noindex`.
- **Startseite und Rechtstexte der App:** Ohne Sitzung führt die Wurzel auf die Anmeldung, Fusszeile und Mail-Fuss verlinken die Rechtstexte der Website.
- **Alte Links** (Lesezeichen, Mails, Telegram) leiten von `sniixx.com` auf `app.sniixx.com` weiter.
- **Durchgereicht statt weitergeleitet:** Uploads der Sync-App und das Ein-Klick-Abbestellen alter Mails. Beide überstehen eine Weiterleitung nicht. Ob Vercel sie vollständig durchreicht, zeigt erst der Abend (Schritte 25 und 26).
- **Bleibt gültig:** der TestFlight-Link und der Datenschutz-Link in der Sync-App.

## Was die Athleten einmal tun

- **Neu anmelden.** Die Anmeldung gilt nur für die Adresse, auf der sie entstand.
- **Das Home-Symbol neu anlegen.** Das alte öffnet sonst die Website.
- **Nur falls die Sync-App nach einem Tag nichts mehr schickt:**
  1. die App in TestFlight aktualisieren und in Sniixx unter Verbindungen neu koppeln;
  2. klappt das nicht, in der Sync-App zuerst „Entkoppeln“ und dann koppeln.

## Zurückrollen

Das geht bis einschliesslich Schritt 30. Nach Schritt 31 zuerst die Weiterleitung von `neu.sniixx.com` entfernen. Nach Schritt 32 zuerst `https://sniixx.com/**` in Supabase und die `sniixx.com`-Rückadressen bei Google, Microsoft, Wahoo und Polar wieder eintragen.

1. Vercel → Website-Projekt → **Domains**: `www.sniixx.com` und `sniixx.com` entfernen. Danach im App-Projekt `sniixx.com` hinzufügen und `www.sniixx.com` als Weiterleitung (308) darauf.
2. App-Projekt: `APP_URL` = `https://sniixx.com` (Production und Preview) → **Redeploy**.
3. Supabase: Site URL `https://sniixx.com`.
4. Website-Projekt:
   - `NEXT_PUBLIC_APP_URL` = `https://sniixx.com`
   - `NEXT_PUBLIC_SITE_URL` = `https://neu.sniixx.com`
   - `NEXT_PUBLIC_SITE_INDEXIEREN` löschen (⋯ → **Remove**)

   Dann **Redeploy**.
5. Nur wo es ein einziges Feld gab: die Rückadressen bei Wahoo, Polar und COROS wieder auf `sniixx.com`.

**Nicht anfassen:** Stripe, die Webhooks, cron-job.org, Telegram und das Strava-Abo zeigen auf `app.sniixx.com`, und das bleibt am App-Projekt und läuft weiter. Telegram und Strava stellt der Takt selbst zurück.

**Nach einem Rückweg** sind die Athleten noch einmal abgemeldet. Gekoppelte iPhones laufen weiter, denn beide Adressen erreichen die App.
