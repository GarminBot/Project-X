# Release-Checkliste: was vor dem öffentlichen Start fehlt

**Stand:** 2026-09-24 · Grundlage: Prüfung vom 24.09.2026. Dafür wurde der Code gelesen, und DNS, Seiten und Kopfzeilen wurden live gemessen.
Gehört neben [WECHSEL-CHECKLISTE.md](WECHSEL-CHECKLISTE.md): die Wechsel-Checkliste beschreibt den Domainwechsel, diese hier alles andere, was bis zum Start stehen muss.

**Wer:** **Code** = im Repo · **Betreiber** = Einstellung bei einem Anbieter, kein Code · **Entscheid** = braucht eine Wahl.

**Entschieden am 24.09.2026:**
- Öffentlicher Kontakt ist `info@sniixx.com`.
- Die Einwilligung (Gesundheitsdaten, KI, AGB, Alter) ist EIN Schritt, auch für bestehende Konten.
- Kunden in der EU werden ausdrücklich angesprochen.
- **Name:** „Sniixx Coach" für Google, Telegram und Stripe, „Sniixx Sync" für die iOS-App. „Sniixx" bleibt Domain und Kurzname der App, „Sniixx Intelligence" nur der Rechtsträger.
- **Zeichen:** das „ii" der Website gilt für alles: Favicon und Icons der App, Kopfzeile, iOS-App, Bot-Bild, Google-Logo und Stripe. Die eine Quelle ist `web/public/marke/sniixx.svg`, dieselbe Zeichnung wie `site/public/favicon.svg` (Wächter: `web/tests/marke.test.mjs`). Das grüne „S" der App ist abgelöst.

---

## Deine Schritte, einer nach dem anderen

Hier stehen nur Einstellungen bei Anbietern, kein Code. Die Reihenfolge folgt der Dringlichkeit. Nach jedem Schritt reicht ein „prüf mal" an Claude, dann wird live nachgemessen, ob er gegriffen hat.

**Die Bilder zum Hochladen** liegen im Repo unter `web/public/marke/`. Nach dem Deploy lassen sie sich auch direkt im Browser öffnen und speichern (bis zum Domainwechsel unter `sniixx.com`, danach unter `app.sniixx.com`):
- `sniixx-voll-512.png` für Telegram und Stripe: https://sniixx.com/marke/sniixx-voll-512.png
- `sniixx-voll-120.png` für Google: https://sniixx.com/marke/sniixx-voll-120.png

Beide sind bis in die Ecken gefüllt und ohne Transparenz, weil Telegram und Google das Bild selbst rund schneiden.

### A. Den alten Resend-Eingang löschen (5 Minuten, dringend)

**Warum:** Ein Teil der Post an `info@sniixx.com` landet heute bei Resend statt in deinem iCloud-Postfach.

1. vercel.com öffnen und anmelden.
2. Oben den Reiter **Domains** wählen und auf `sniixx.com` klicken. Darunter steht die Liste **DNS Records**.
3. Die Zeile mit Typ **MX** und dem Wert `inbound-smtp.eu-west-1.amazonaws.com` suchen. Rechts in der Zeile das Menü (**⋯**) öffnen, **Delete** wählen und bestätigen.
4. **Stehen lassen:**
   - die beiden MX-Zeilen mit `mx01.mail.icloud.com` und `mx02.mail.icloud.com` (dein Postfach),
   - die MX-Zeile beim Namen `send` mit `feedback-smtp.eu-west-1.amazonses.com` (darüber verschickt die App ihre Mails).
5. **Prüfen:** Nach ein paar Minuten im Terminal `nslookup -type=MX sniixx.com` eingeben. Es dürfen nur noch die zwei iCloud-Zeilen kommen.

### B. DMARC eintragen (5 Minuten, dringend)

**Warum:** Ohne DMARC landen Mails der App eher im Spam, und Fremde können sich leichter als `@sniixx.com` ausgeben.

1. Dieselbe Seite wie in A (Domains → `sniixx.com`), dort einen neuen Eintrag anlegen (**Add**).
2. Die Felder:
   - Name: `_dmarc`
   - Type: `TXT`
   - Value: `v=DMARC1; p=none; rua=mailto:info@sniixx.com; adkim=r; aspf=r`
   - TTL leer lassen
3. Mit **Add** speichern.
4. **Prüfen:** `nslookup -type=TXT _dmarc.sniixx.com` zeigt den Wert.
5. **Danach:** An `info@` kommen ab und zu Mails mit Berichten als ZIP- oder XML-Anhang (von Google, Microsoft und anderen). Sie sind für Maschinen gedacht, du musst nichts damit tun.
6. **Nach zwei bis vier Wochen** ohne Probleme im Eintrag `p=none` durch `p=quarantine` ersetzen.

### C. Strava: Grenze nachsehen, Abo prüfen (5 Minuten)

**Warum:** Ohne Stravas Review dürfen höchstens 10 Personen Strava verbinden, am 24.09. waren es 7. Wer danach kommt, bekommt beim Verbinden einen Fehler von Strava.

1. strava.com/settings/api öffnen. Dafür mit dem Strava-Konto anmelden, dem die App gehört.
2. Bei der App steht, wie viele Athleten sich verbinden dürfen (bei Strava „Athlete Capacity"). Die Zahl notieren. Steht dort keine, das Claude melden.
3. In den Strava-Einstellungen unter dem Konto prüfen, dass dein Abo aktiv ist und sich verlängert. Das Standard-Tier verlangt ein Abo.
4. Mehr als 10 Personen gibt es nur über Stravas Review. Das legt offen, dass die Daten an eine KI gehen, und genau das verbieten Stravas Regeln (5.3). Das ist ein Entscheid, kein Klick. Bis dahin gilt: Ist die Zahl erreicht, ist Strava voll.

### D. `EXPO_TOKEN` setzen und die Sync-App neu bauen (10 Minuten, danach 1–2 Stunden warten)

**Warum:** Der letzte Build läuft um den 15.12. ab. Und alles, was sich an der Sync-App geändert hat (Name, Icon, Datenschutz-Link, KI-Hinweis), kommt erst mit einem neuen Build aufs iPhone.

1. https://expo.dev/settings/access-tokens öffnen und anmelden (oder: Profilbild oben rechts → **Account settings** → **Access tokens**).
2. **Create token**, als Name `github-sync-app`, erstellen und den Token **kopieren**. Er wird nur einmal gezeigt.
3. https://github.com/GarminBot/Project-X/settings/secrets/actions öffnen (oder: im Repo **Settings** → links **Secrets and variables** → **Actions**) und auf **New repository secret** klicken.
4. Name: `EXPO_TOKEN`, Secret: den kopierten Token einfügen, dann **Add secret**.
5. Im Repo den Reiter **Actions** öffnen, links **Sync-App neu bauen (TestFlight 90 Tage)** wählen, rechts **Run workflow**, Branch `main`, dann **Run workflow**.
6. **Was dann passiert:**
   - Der Lauf auf GitHub ist nach 1–2 Minuten grün. Er gibt den Bau nur an Expo weiter.
   - Der Bau selbst dauert 20–90 Minuten (expo.dev → Projekt → **Builds**) und geht danach von selbst an App Store Connect.
   - Die Version ist neu (0.1.2), deshalb prüft Apple sie für die externe Testgruppe womöglich kurz (Beta-Review, meist unter einem Tag).
   - Erscheint der neue Build nicht von selbst bei den Testern: App Store Connect → **TestFlight** → die Gruppe mit dem öffentlichen Link → **Builds** → **+** → den neuen Build wählen.
7. **Wird der Lauf rot:** den Link zum Lauf an Claude schicken.

### E. App Store Connect: den Namen ändern (5 Minuten)

**Warum:** TestFlight zeigt den Namen aus App Store Connect, nicht den aus dem Code. Ohne diesen Schritt steht dort weiter „AI-Coach Sync". Den Namen unter dem Icon auf dem iPhone setzt der neue Build (D).

1. https://appstoreconnect.apple.com/apps/6809604535 öffnen (die Sync-App).
2. Links **App-Informationen** wählen, im Feld **Name** `Sniixx Sync` eintragen, oben rechts **Sichern**.
3. Ist der Name vergeben, meldet Apple das beim Sichern. Dann einen Zusatz wählen, z.B. „Sniixx Sync für Health", und Claude den gewählten Namen sagen, damit die Texte passen.

### F. Die Sicherung vom 24.09. löschen (2 Minuten)

**Warum:** Die Datei `C:\Users\fynnz\AI-Coach-Sicherung\aicoach-2026-09-24T11-48-33.dump` (6.8 MB) enthält alle Gesundheitsdaten aller Athleten im Klartext. Sie war nur die Absicherung vor der Migration 0110, und die ist geglückt.

1. Im Explorer den Ordner `C:\Users\fynnz\AI-Coach-Sicherung` öffnen.
2. Die Datei markieren, **Shift + Entf** drücken (löscht ohne Papierkorb) und bestätigen.
3. **Für künftige Sicherungen:** Windows 11 Home hat kein BitLocker, sondern die **Geräteverschlüsselung**: Einstellungen → Datenschutz und Sicherheit → Geräteverschlüsselung.
   - Steht sie auf „Ein", ist die Festplatte geschützt.
   - Fehlt der Eintrag, kann das Gerät es nicht. Dann Sicherungen nur so lange behalten, wie sie gebraucht werden.

### Später

**G. Telegram, im BotFather (5 Minuten).** Den Namen „Sniixx Coach", die Befehle und die Texte setzt der Code selbst.
1. In Telegram `@BotFather` suchen (mit blauem Haken) und öffnen.
2. `/setuserpic` senden, deinen Bot wählen und `sniixx-voll-512.png` **als Foto** schicken, nicht als Datei.
3. `/setjoingroups` senden, den Bot wählen, **Disable**. Der Code weist Gruppen ohnehin ab; so kann ihn auch niemand mehr hinzufügen.

**H. Stripe (15 Minuten).** dashboard.stripe.com → Zahnrad **Settings**:
- **Business → Public details:**
  - Name `Sniixx Coach`
  - Support-Mail `info@sniixx.com`
  - Website `https://sniixx.com`
  - Datenschutz `https://sniixx.com/datenschutz`
  - AGB `https://sniixx.com/agb`
  - Statement Descriptor `SNIIXX COACH`
- **Business → Branding:** Icon `sniixx-voll-512.png`, Markenfarbe `#121615`, Akzentfarbe `#0e7a4b`.
- **Billing → Customer portal:** die Links zu AGB und Datenschutz.
- **Business → Customer emails:** „Successful payments" einschalten.
- **Payments → Payment methods:** **TWINT** einschalten. Bietet Stripe TWINT für Abos nicht an (bei wiederkehrenden Zahlungen war das lange so), das Claude melden. Dann kommt TWINT aus den vier Texten, die es heute versprechen.

**I. Google (30 Minuten, dazu ein Demovideo).** Erst nach dem Domainwechsel sinnvoll. Google prüft, ob der App-Name auf der Startseite steht; „Sniixx Coach" steht seit dem 24.09. auf beiden Startseiten (App und Website).
Für jedes Projekt in console.cloud.google.com (Anmeldung/Kalender, und Google Health, falls es je kommt):
1. Oben das Projekt wählen, dann im Menü **Google Auth Platform** → **Branding**:
   - App-Name `Sniixx Coach`
   - Support-Mail `info@sniixx.com`
   - Logo `sniixx-voll-120.png`
   - Startseite `https://sniixx.com`
   - Datenschutz `https://sniixx.com/datenschutz`
   - Nutzungsbedingungen `https://sniixx.com/agb`
   - autorisierte Domain `sniixx.com`
   - Entwickler-Kontakt `info@sniixx.com`

   Dann **Speichern**.
2. **Zielgruppe** (Audience) → **App veröffentlichen** (In production).
3. **Verifizierungscenter:** Für `calendar.readonly` braucht es eine Begründung auf Englisch und ein Demovideo (YouTube, nicht gelistet), das die Anmeldung und die Nutzung der Termine zeigt. Begründung und Ablauf des Videos schreibt Claude, wenn es so weit ist.

**J. Strava-Grafiken: erledigt am 24.09.** Claude hat sie von developers.strava.com geholt und eingebaut, du musst nichts tun.

**K. EU-Vertreter (Art. 27 DSGVO).** Sniixx spricht Kunden in der EU an und verarbeitet Gesundheitsdaten, deshalb braucht es eine Vertretung in der EU. Dafür gibt es Dienstleister (Suchbegriff „EU-Vertreter Art. 27 DSGVO"), die das gegen eine Jahresgebühr übernehmen. Nach dem Abschluss Name und Adresse an Claude, dann kommen sie in die Datenschutzerklärung.

---

## 1. Google

**Suche und Search Console**
- [x] Bestätigungseintrag `google-site-verification=…` steht im DNS (live gemessen 24.09.). Ob die Property in der Search Console als bestätigt gilt, sieht man nur dort.
- [x] **Code:** strukturierte Daten auf der Startseite der Website (`WebSite` für den Seitennamen, `Organization` für Logo und Kontakt). Bisher gab es kein JSON-LD.
- [x] **Code:** `og:url` auf jeder Seite der Website.
- [x] **Code:** `/favicon.ico` auf der Website (live: 404).
- [x] **Code:** doppelte Marke im Titel („Über Sniixx · Sniixx"); drei Beschreibungen über 160 Zeichen (funktionen, geraete, wissenschaft).
- [ ] **Betreiber, am Wechseltag:** in der Search Console die Sitemap `https://sniixx.com/sitemap.xml` einreichen und danach den Bericht „Seiten" ansehen.
- **Bewusst nicht:** `lastModified` in der Sitemap. Ein verlässliches Datum je Seite gibt es beim Export nicht (Vercel checkt flach aus, Dateizeiten sind die Zeit des Bauens), und ein falsches Datum schadet mehr als keines.

**Anmeldung, Kalender, Google Health (Google Cloud)**
- [x] **Code:** der „Limited Use"-Satz in der Datenschutzerklärung, dazu ein eigener Abschnitt zu Google-Daten: Anmeldung, Kalender, Google Health, KI-Verarbeitung, kein Training, kein Verkauf. Ohne ihn verifiziert Google weder Kalender noch Health.
- [x] **Code:** der Hinweis vor dem Verbinden von Google Health (und Google Kalender) nennt die Weitergabe an die KI.
- [ ] **Betreiber (Anleitung I):** OAuth-Branding in JEDEM Cloud-Projekt (Anmeldung/Kalender, Google Health):
  - App-Name `Sniixx Coach` und Support-Mail `info@sniixx.com`
  - Logo 120 × 120: `web/public/marke/sniixx-voll-120.png`
  - Startseite `https://sniixx.com`, Datenschutz `https://sniixx.com/datenschutz`, AGB `https://sniixx.com/agb`
  - autorisierte Domain `sniixx.com`, Entwickler-Kontakt

  Google verlangt eine öffentliche Startseite, die die App beschreibt und denselben Namen trägt. Das geht sauber erst nach dem Wechsel.
- [x] **Code:** „Sniixx Coach" sichtbar auf der Startseite, weil Google den Namen mit dem Anmeldefenster vergleicht. Heute ist `/start` der App die Startseite (Zeile über dem Titel: „Sniixx Coach · Trainingsbegleiter"), nach dem Wechsel die Website (Untertitel „Sniixx Coach verbindet …", dazu `alternateName` in den strukturierten Daten). Wächter: `web/tests/marke.test.mjs`.
- [ ] **Betreiber:** Kalender-Verifizierung beantragen.
  - `calendar.readonly` gilt als sensibel: keine CASA-Prüfung, aber eine Begründung auf Englisch und ein Demovideo.
  - Veröffentlichungsstatus „In production".
  - Bis zur Freigabe gelten ein Warnbildschirm und ein Deckel von 100 Nutzern.
- [ ] **Entscheid:** Google Health. Die Scopes sind eingeschränkt, deshalb braucht es eine CASA-Prüfung (500–4500 USD, 2–6 Wochen). Solange `GOOGLE_HEALTH_CLIENT_ID`/`_SECRET` fehlen, steht die Karte von selbst unter „Noch nicht verfügbar". Die Variablen also erst setzen, wenn Warnbildschirm und 100-Nutzer-Deckel in Ordnung sind, oder nach CASA. Der Ablauf steht in DEPLOYMENT.md 10h.
- [ ] **Betreiber, optional:** Name und Logo im Google-Anmeldefenster. Ohne Markenprüfung zeigt Google nur `sniixx-auth.supabase.co`. Die Markenprüfung verlangt vermutlich bestätigte Domains, also die eigene Auth-Domain (10 $/Monat, DEPLOYMENT.md 12e-2).

## 2. Die App gegenüber Suchmaschinen und Linkvorschauen

- [x] **Code:** `robots.txt` der App (heute leitet `/robots.txt` auf den Login weiter).
- [x] **Code:** `noindex` für alles, was nicht das öffentliche Gesicht ist (Login, Passwort, Einladung, alles hinter dem Login). Nach dem Wechsel gilt es für die ganze App, sonst stünden `/start` und die Rechtstexte doppelt im Index.
- [x] **Code:** Vorschaubild für geteilte Links der App (heute: keines); Titel „Zugang · Sniixx — Sniixx" ohne Doppelung.
- [x] **Code:** `/.well-known/security.txt` für App und Website, mit einem Wächter gegen das Ablaufdatum.
- [x] **Code:** `site/wechsel/` entfernt (README und veraltete `vercel.json` aus Phase 0). Das README sagte, `wechsel/vercel.json` ersetze `site/vercel.json`. Der fehlen aber `cleanUrls`, `trailingSlash`, `framework` und `outputDirectory`, alle Unterseiten liefen auf 404. Die Regeln stehen längst in `site/vercel.json` (WECHSEL-CHECKLISTE 2.1).
- [ ] **Betreiber:** `app.sniixx.com` dem App-Projekt zuweisen (live: `DEPLOYMENT_NOT_FOUND`, WECHSEL-CHECKLISTE 1.1).
- [ ] **Betreiber:** `www.sniixx.com` leitet heute mit **307** weiter und sollte **308** senden (Vercel → Domains → www → Redirect → Permanent).
- [ ] **Betreiber, nach dem Wechsel:** `neu.sniixx.com` mit 308 auf `sniixx.com` weiterleiten, statt sie parallel laufen zu lassen.

## 3. Mail

- [ ] **Betreiber (Anleitung B, 5 Min):** DMARC fehlt, `_dmarc.sniixx.com` ist leer (live gemessen).
  - In der Vercel-DNS-Zone einen TXT-Eintrag mit Namen `_dmarc` und dem Wert `v=DMARC1; p=none; rua=mailto:info@sniixx.com; adkim=r; aspf=r` anlegen.
  - Nach zwei bis vier Wochen ohne Auffälligkeiten `p=quarantine` setzen.
- [ ] **Betreiber (Anleitung A, 5 Min):** Der alte Resend-MX steht noch.
  - Heute: `inbound-smtp.eu-west-1.amazonaws.com` hat Priorität 10, gleich wie `mx01`/`mx02.mail.icloud.com`. Ein Teil der Post an `info@` landet dadurch im Resend-Dashboard statt im Postfach.
  - Den Eintrag löschen (DEPLOYMENT.md 15, Schritt 2). Die App liest keine eingehende Post über Resend, es hängt nichts daran.
  - Prüfen mit `nslookup -type=MX sniixx.com`: nur noch die iCloud-Einträge.
- [x] **Code:** Kontaktadresse überall `info@sniixx.com`. Heute stehen drei Adressen: die private iCloud-Adresse in den Rechtstexten, `info@` als Antwortadresse, `hallo@` auf der Website.
- [x] **Code:** Fuss jeder Mail mit Postadresse und Links zu Impressum und Datenschutz.
- [x] **Code:** Abmelden mit einem Klick (`List-Unsubscribe`, RFC 8058) für den Wochen-Essplan, die einzige wiederkehrende Mail.

## 4. Profile bei den Plattformen

- [x] **Entscheid (24.09.):** Name nach aussen: „Sniixx Coach" für das Google-Branding, den Telegram-Bot und den Stripe-Kontoauszug, „Sniixx Sync" für die iOS-App. „Sniixx" bleibt Domain und Kurzname, „Sniixx Intelligence" nur der Rechtsträger. Vorher kursierten „Sniixx", „sniixx", „Sniixx Intelligence" und „AI-Coach".
- [x] **Entscheid (24.09.), Code:** ein Zeichen, das „ii". Vorher trug die Website das „ii" und die App ein grünes „S" (Kopfzeile, Favicon, Home-Bildschirm, Offline-Seite, iOS-Icon). Alle Rasterbilder entstehen aus `web/public/marke/sniixx.svg` (`npm run marke` in `web/`); `web/tests/marke.test.mjs` hält die Zeichnung gleich mit dem Favicon der Website und prüft jedes Bild an vier Punkten, auch das Icon der iOS-App.
- [x] **Code:** Telegram nimmt nur private Chats an. Heute prüft der Code den Chattyp nicht, also liesse sich ein Gruppenchat mit einem Konto koppeln.
- [x] **Code:** Telegram-Befehlsliste, Beschreibungen und seit dem 24.09. auch den Anzeigenamen „Sniixx Coach" setzt der Code selbst (`setMyCommands`, `setMyDescription`, `setMyShortDescription`, `setMyName`). Bisher ist nur der Webhook gesetzt.
- [ ] **Betreiber (Anleitung G, BotFather):**
  - `/setuserpic` mit `web/public/marke/sniixx-voll-512.png`
  - `/setjoingroups` → Disable
- [ ] **Betreiber (Anleitung H, Stripe):**
  - Settings → Public details: Geschäftsname `Sniixx Coach`, Support-Mail `info@sniixx.com`, Support-URL, Links zu AGB und Datenschutz.
  - Statement Descriptor `SNIIXX COACH`.
  - Branding: Icon `web/public/marke/sniixx-voll-512.png`, Farben.
  - Kundenportal mit Links zu AGB und Datenschutz.
  - Belege per Mail einschalten.
  - **TWINT aktivieren.** Es steht in vier Texten und im Google-Snippet der Preisseite, fehlt aber an der Kasse.
- [x] **Code:** Sync-App.
  - Der Health-Dialog kam ohne Umlaute („Aktivitaet", „Koerperwerte", „noetig") und sprach vom „AI-Coach-Server".
  - Es fehlten ein Link auf die Datenschutzerklärung und ein Hinweis auf die KI-Auswertung (Apple 5.1.1(i), 5.1.2(i)).
  - Das Icon war Expos Platzhalter.
  - Erledigt am 24.09. im Code: Umlaute, „dein Sniixx-Konto", KI-Hinweis und Datenschutz-Link in beiden Ansichten, Icon (das „ii", ohne Alphakanal), Name „Sniixx Sync" (Home-Bildschirm, Titel, Health-Dialog, Rechtstexte, Website), Version 0.1.2. **Wirkt erst mit dem nächsten Build** (Anleitung D).
  - Nicht umbenannt: der Apple-Kurzbefehl „AI-Coach Sync" von früher (`.env.example`, Ingest-Route). Er heisst auf den iPhones so, die ihn geladen haben.
- [ ] **Betreiber (Anleitung E):** den Namen in App Store Connect auf „Sniixx Sync" ändern. TestFlight zeigt diesen Namen, nicht den aus dem Build.
- [ ] **Betreiber (Anleitung D):** `EXPO_TOKEN` als Repo-Secret setzen. Der Build vom 16.09. läuft um den 15.12.2026 ab, und ohne das Secret baut nichts nach.
- [ ] **Entscheid, später:** App Store statt TestFlight. TestFlight ist auf 90 Tage je Build begrenzt und als Dauerweg für zahlende Kunden heikel. Für den App Store braucht es Screenshots, eine Support-URL, den Datenschutz-Fragebogen, eine Altersfreigabe und einen Prüferzugang (Demo-Konto plus Kopplungslink).

## 5. Strava

Das KI-Verbot der API-Policy (5.3) ist am 17.09.2026 bewusst als Risiko getragen (AUFTRAG-STRECKEN-UND-ROUTEN.md, H.1). Für den Start kommt dazu:
- [ ] **Betreiber (Anleitung C):** die Athleten-Kapazität unter strava.com/settings/api nachsehen.
  - Das Standard-Tier ist ohne Review auf **10 registrierte Strava-Nutzer** begrenzt (Policy 3.3, seit 01.06.2026); am 24.09. waren 7 verbunden.
  - Mehr gibt es nur über Stravas Review (7–10 Arbeitstage), und das legt die KI-Nutzung offen.
- [ ] **Betreiber (Anleitung C):** das Strava-Abo des Betreiberkontos aktiv halten. Das Standard-Tier verlangt ein Abo beim Entwickler oder bei den Endnutzern.
- [x] **Code:** „Powered by Strava" auch auf dem Handy. Bis zum 24.09. war es unter 640 px ausgeblendet.
- [x] **Code:** Links zurück zu Strava bei Einheiten, die von Strava stammen (Brand Guidelines; Policy 2.4 verlangt „clear links" zum Strava-Konto). „View on Strava" steht in der Detailansicht jeder Strava-Einheit und in der Strava-Karte auf `/verbindungen` (`lib/stravaMarke.ts`).
- [x] **Code:** KONZEPT.md §6 sagte noch „KI-Nutzung nicht geregelt". Nachgetragen, dazu der Nachtrag in AUFTRAG-STRECKEN-UND-ROUTEN.md H.1.
- [x] **Code (24.09., nach dem Ja des Betreibers):** die offiziellen Grafiken aus Stravas Paketen (developers.strava.com/downloads, 1.1 und 1.2) liegen byte-gleich in `web/public/strava/`.
  - Der Knopf „Connect with Strava" (orange, 48 px) ersetzt auf `/verbindungen` einen Nachbau aus Text in Stravas altem Orange #FC4C02.
  - Das Logo „Powered by Strava" (schwarz hell, weiss dunkel, 14 px) ersetzt den Text in der verbundenen Strava-Karte, auf jeder Breite.
  - `web/tests/stravaMarke.test.mjs` prüft die Prüfsummen gegen Stravas Dateien, die 48 px und den Weg zu `oauth/authorize`.
  - **Korrektur:** Hier stand vorher „Stravas Richtlinien verlangen die Grafiken, Text allein reicht nicht". Das stimmt nicht. Die Richtlinien (Stand 29.09.2025) lassen den Text „Powered by Strava" zu. Grafiken sind freiwillig; wer sie zeigt, darf sie nicht verändern, und der Knopf muss zu Stravas Anmeldung führen.

## 6. Rechtstexte gegen den Code

- [x] **Code:** Einwilligung als eigener Schritt `/einwilligung` (lib/einwilligung.ts): Gesundheitsdaten (Art. 9 DSGVO) samt Auswertung durch KI-Anbieter, dazu AGB und Mindestalter 16, als zwei getrennte Pflicht-Häkchen.
  - Zeitpunkt und Fassung (Stand von AGB und Datenschutz) werden gespeichert (Migration 0110).
  - Die Seite kommt vor der Einrichtung, das deckt auch die Google-Anmeldung ab. Bestehende Konten landen einmal dort, wenn sie Dashboard, Plan oder Coach öffnen.
  - Das Profil (Export, Löschen) bleibt ohne Einwilligung erreichbar.
  - Ohne Einwilligung laufen Telegram und Hintergrund weiter (Entscheid „beim nächsten Öffnen").
- [x] **Code:** An der Kasse ist der sofortige Beginn ein eigenes Pflicht-Häkchen; beide Bestätigungen werden mit AGB-Fassung gespeichert. AGB §7 hat das volle EU-Widerrufsrecht samt Folgen und dem Muster-Widerrufsformular.
- [x] **Code:** Konten nur mit Google löschen sich selbst nach einer frischen Anmeldung (höchstens 15 Minuten her, lib/kontoLoeschen.ts), statt an einem Passwort zu scheitern, das sie nicht haben.
- [x] **Code, Datenschutzerklärung:**
  - Nachgetragen: die Einwilligung, Mistral (PDF), Websuche und Europe PMC, Intervals.icu, COROS, WhatsApp, Sentry (nur wenn eingeschaltet), wohin Sniixx schreibt (Uhr, Dienste, Kalender), der Live-Kalender bis ein Jahr, der Wochen-Ernährungsplan mit Allergien, der feste Anbieter bei Zyklusdaten.
  - Korrigiert: Rohwerte aus Apple Health 7 statt 30 Tage, Sicherungen, Cookies und Browser-Speicher vollständig, der Mailversand, die Rechtsgrundlagen für das Abo, der Widerruf.
  - Die Website-FAQ nennt die Dienstleister statt „sonst niemand".
- [ ] **Betreiber (Anleitung K):** einen Vertreter in der EU nach Art. 27 DSGVO bestellen (dafür gibt es Dienstleister) und ihn danach in der Datenschutzerklärung nennen.
- [ ] **Betreiber (Anleitung F):** lokale Sicherungen der Datenbank (`npm run db:sicherung`) enthalten alle Gesundheitsdaten im Klartext. Nur auf einem verschlüsselten Datenträger ablegen und nach Gebrauch löschen; so steht es auch im Kopf von `web/scripts/db-sicherung.ts`. Auf diesem Rechner (Windows 11 Home) heisst das nicht BitLocker, sondern Geräteverschlüsselung. Die Datenschutzerklärung sagt nur, dass es die Sicherungen gibt.
- [ ] **Entscheid, empfohlen:** die geänderten Rechtstexte (Einwilligung, AGB §7, Datenschutz) einmal juristisch prüfen lassen. Sie folgen dem gesetzlichen Muster, sind aber nicht geprüft.
- **Bleibt so:** AGB §4 („nach der Probezeit pausiert der Coach"). Das ist ein Recht, keine Pflicht. Solange `COACH_PROBEZEIT_AKTIV` aus ist, verzichtet Sniixx darauf.
