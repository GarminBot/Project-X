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

## Deine Schritte: jetzt in EINER Reihenfolge

Seit dem 25.09.2026 stehen alle Betreiber-Schritte mit Klickpfaden in [WECHSEL-CHECKLISTE.md](WECHSEL-CHECKLISTE.md). Das ist eine Anleitung von heute bis zum Start: Vorbereitung, Wechsel-Abend, die Tage danach. Die Buchstaben von vorher finden sich dort so:

| vorher | jetzt | Was |
|---|---|---|
| A | Schritt 1 | den alten Resend-Eingang löschen |
| B | Schritt 2 | DMARC |
| C | Schritt 11 | Strava: Grenze und Abo |
| D | Schritt 9 | `EXPO_TOKEN` und der Build 0.1.2 |
| E | Schritt 10 | der Name in App Store Connect |
| F | Schritt 13 | die Sicherung löschen |
| G | Schritt 16 | BotFather |
| H | Schritt 29 | Stripe-Profil und TWINT |
| I | Schritt 28 | Google: Branding und Verifizierung |
| J | — | erledigt: Strava-Grafiken |
| K | Schritt 16 | EU-Vertreter |

Diese Datei bleibt die Übersicht: was fehlte, was erledigt ist und warum.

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
- [ ] **Betreiber (WECHSEL-CHECKLISTE Schritt 28):** OAuth-Branding in JEDEM Cloud-Projekt (Anmeldung/Kalender, Google Health):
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
- [ ] **Entscheid:** Google Health ist eingerichtet und seit dem 21.09. bei einem Konto verbunden (am 25.09. gemessen). Ohne Verifizierung gelten Googles Warnbildschirm und ein Deckel von 100 Nutzern. Mehr braucht wegen der eingeschränkten Scopes eine CASA-Prüfung (500–4500 USD, 2–6 Wochen). Der Ablauf steht in DEPLOYMENT.md 10h.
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

- [ ] **Betreiber (WECHSEL-CHECKLISTE Schritt 2, 5 Min):** DMARC fehlt, `_dmarc.sniixx.com` ist leer (live gemessen).
  - In der Vercel-DNS-Zone einen TXT-Eintrag mit Namen `_dmarc` und dem Wert `v=DMARC1; p=none; rua=mailto:info@sniixx.com; adkim=r; aspf=r` anlegen.
  - Nach zwei bis vier Wochen ohne Auffälligkeiten `p=quarantine` setzen.
- [ ] **Betreiber (WECHSEL-CHECKLISTE Schritt 1, 5 Min):** Der alte Resend-MX steht noch.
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
- [ ] **Betreiber (WECHSEL-CHECKLISTE Schritt 16, BotFather):**
  - `/setuserpic` mit `web/public/marke/sniixx-voll-512.png`
  - `/setjoingroups` → Disable
- [ ] **Betreiber (WECHSEL-CHECKLISTE Schritt 29, Stripe):**
  - Settings → Public details: Geschäftsname `Sniixx Coach`, Support-Mail `info@sniixx.com`, Support-URL, Links zu AGB und Datenschutz.
  - Statement Descriptor `SNIIXX COACH`.
  - Branding: Icon `web/public/marke/sniixx-voll-512.png`, Farben.
  - Kundenportal mit Links zu AGB und Datenschutz.
  - Belege per Mail einschalten.
  - **TWINT aktivieren.** Erledigt laut Fynn: im Stripe-Dashboard steht TWINT seit Oktober auf „Aktiv“ (18.10.2026). Robin sah es beim Abschluss am 11.10. noch nicht, am Code lag es nicht. Ob die Kasse TWINT heute anbietet, zeigt /admin/technik → „Kasse und Zahlungsarten“: dort stehen die letzten fünf Sitzungen mit dem, was sie angeboten haben.
- [x] **Code:** Sync-App.
  - Der Health-Dialog kam ohne Umlaute („Aktivitaet", „Koerperwerte", „noetig") und sprach vom „AI-Coach-Server".
  - Es fehlten ein Link auf die Datenschutzerklärung und ein Hinweis auf die KI-Auswertung (Apple 5.1.1(i), 5.1.2(i)).
  - Das Icon war Expos Platzhalter.
  - Erledigt am 24.09. im Code: Umlaute, „dein Sniixx-Konto", KI-Hinweis und Datenschutz-Link in beiden Ansichten, Icon (das „ii", ohne Alphakanal), Name „Sniixx Sync" (Home-Bildschirm, Titel, Health-Dialog, Rechtstexte, Website), Version 0.1.2. **Wirkt erst mit dem nächsten Build** (WECHSEL-CHECKLISTE Schritt 9).
  - Nicht umbenannt: der Apple-Kurzbefehl „AI-Coach Sync" von früher (`.env.example`, Ingest-Route). Er heisst auf den iPhones so, die ihn geladen haben.
- [ ] **Betreiber (WECHSEL-CHECKLISTE Schritt 10):** den Namen in App Store Connect auf „Sniixx Sync" ändern. TestFlight zeigt diesen Namen, nicht den aus dem Build. Am 07.12.2026 nachgesehen: die öffentliche TestFlight-Seite nennt die App noch „Sniixx Intelligence Sync".
- [x] **Betreiber (WECHSEL-CHECKLISTE Schritt 9):** `EXPO_TOKEN` als Repo-Secret setzen. Liegt seit dem 26.09.2026. Der erste automatische Neubau (01.11.) scheiterte trotzdem: das fehlende Secret `EAS_PROJECT_ID` kam als leere Zeichenkette an und überschrieb die feste Projekt-Kennung. Behoben am 07.12.2026 (`||` in `ios-sync/app.config.ts`), Build #6 am selben Tag von Hand gebaut und eingereicht; er läuft bis um den 07.03.2027. Der nächste automatische Lauf ist am 01.01.2027: danach unter Actions nachsehen, ob er grün ist.
- [ ] **Entscheid, später:** App Store statt TestFlight. TestFlight ist auf 90 Tage je Build begrenzt und als Dauerweg für zahlende Kunden heikel. Für den App Store braucht es Screenshots, eine Support-URL, den Datenschutz-Fragebogen, eine Altersfreigabe und einen Prüferzugang (Demo-Konto plus Kopplungslink).

## 5. Strava

Seit dem 23.12.2026 ist Strava vom Coach getrennt und wird nach sieben Tagen gelöscht (REGELN.md, „Strava ist hart getrennt“). Die Punkte:
- [ ] **Betreiber (WECHSEL-CHECKLISTE Schritt 11):** die Athleten-Kapazität unter strava.com/settings/api nachsehen.
  - Das Standard-Tier ist ohne Review auf **10 registrierte Strava-Nutzer** begrenzt (Policy 3.3, seit 01.06.2026); am 24.09. waren 7 verbunden.
  - Mehr gibt es nur über Stravas Review.
- [ ] **Betreiber (WECHSEL-CHECKLISTE Schritt 11):** das Strava-Abo des Betreiberkontos aktiv halten. Das Standard-Tier verlangt ein Abo beim Entwickler oder bei den Endnutzern.
- [x] **Code (10.12.2026, nach Stravas Absage):** Entzug bei Strava löscht alle Strava-Daten und wird bestätigt, bei Strava Gelöschtes verschwindet innert 48 Stunden, Strava nur noch über den Webhook plus höchstens alle sechs Stunden, Offenlegung vor dem Knopf, Abschnitt „Daten von Strava“ in der Datenschutzerklärung, Löschen nur nach Rückfrage bei Strava.
- [x] **Code (23.12.2026, nach der zweiten Absage):** 5.3, 5.10, 5.4 und 6.2. Coach, Plan, Auswertung und KI-Apps sehen nichts von Strava, gelöscht wird nach sieben Tagen (`web/tests/stravaGrenze.test.mjs`).
- [ ] **Betreiber:** den neuen Antrag einreichen (ANLEITUNG-GERAETE-SCHLUESSEL.md, A1.1).
- [x] **Code:** „Powered by Strava" auch auf dem Handy. Bis zum 24.09. war es unter 640 px ausgeblendet.
- [x] **Code:** Links zurück zu Strava bei Einheiten, die von Strava stammen (Brand Guidelines; Policy 2.4 verlangt „clear links" zum Strava-Konto). „View on Strava" steht bei jeder Strava-Einheit auf `/analytics` und in der Strava-Karte auf `/verbindungen` (`lib/stravaMarke.ts`).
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
- [ ] **Betreiber (WECHSEL-CHECKLISTE Schritt 16):** einen Vertreter in der EU nach Art. 27 DSGVO bestellen (dafür gibt es Dienstleister) und ihn danach in der Datenschutzerklärung nennen.
- [ ] **Betreiber (WECHSEL-CHECKLISTE Schritt 13):** lokale Sicherungen der Datenbank (`npm run db:sicherung`) enthalten alle Gesundheitsdaten im Klartext. Nur auf einem verschlüsselten Datenträger ablegen und nach Gebrauch löschen; so steht es auch im Kopf von `web/scripts/db-sicherung.ts`. Auf diesem Rechner (Windows 11 Home) heisst das nicht BitLocker, sondern Geräteverschlüsselung. Die Datenschutzerklärung sagt nur, dass es die Sicherungen gibt.
- [ ] **Entscheid, empfohlen:** die geänderten Rechtstexte (Einwilligung, AGB §7, Datenschutz) einmal juristisch prüfen lassen. Sie folgen dem gesetzlichen Muster, sind aber nicht geprüft.
- **Bleibt so:** AGB §4 („nach der Probezeit pausiert der Coach"). Das ist ein Recht, keine Pflicht. Solange `COACH_PROBEZEIT_AKTIV` aus ist, verzichtet Sniixx darauf.
