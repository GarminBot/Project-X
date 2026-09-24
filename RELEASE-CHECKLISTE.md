# Release-Checkliste: was vor dem öffentlichen Start fehlt

**Stand:** 2026-09-24 · Grundlage: Prüfung vom 24.09.2026. Dafür wurde der Code gelesen, und DNS, Seiten und Kopfzeilen wurden live gemessen.
Gehört neben [WECHSEL-CHECKLISTE.md](WECHSEL-CHECKLISTE.md): die Wechsel-Checkliste beschreibt den Domainwechsel, diese hier alles andere, was bis zum Start stehen muss.

**Wer:** **Code** = im Repo · **Betreiber** = Einstellung bei einem Anbieter, kein Code · **Entscheid** = braucht eine Wahl.

**Entschieden am 24.09.2026:**
- Öffentlicher Kontakt ist `info@sniixx.com`.
- Die Einwilligung (Gesundheitsdaten, KI, AGB, Alter) ist EIN Schritt, auch für bestehende Konten.
- Kunden in der EU werden ausdrücklich angesprochen.
- Der Name „Sniixx Coach" für Google, Telegram und Stripe ist vorgeschlagen und noch offen (Abschnitt 4).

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
- [ ] **Betreiber:** OAuth-Branding in JEDEM Cloud-Projekt (Anmeldung/Kalender, Google Health):
  - App-Name (siehe Abschnitt 4) und Support-Mail `info@sniixx.com`
  - Logo 120 × 120: `web/public/marke/sniixx-120.png`
  - Startseite `https://sniixx.com`, Datenschutz `https://sniixx.com/datenschutz`, AGB `https://sniixx.com/agb`
  - autorisierte Domain `sniixx.com`, Entwickler-Kontakt

  Google verlangt eine öffentliche Startseite, die die App beschreibt und denselben Namen trägt. Das geht sauber erst nach dem Wechsel.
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

- [ ] **Betreiber (5 Min):** DMARC fehlt, `_dmarc.sniixx.com` ist leer (live gemessen).
  - In der Vercel-DNS-Zone einen TXT-Eintrag mit Namen `_dmarc` und dem Wert `v=DMARC1; p=none; rua=mailto:info@sniixx.com; adkim=r; aspf=r` anlegen.
  - Nach zwei bis vier Wochen ohne Auffälligkeiten `p=quarantine` setzen.
- [ ] **Betreiber (5 Min):** Der alte Resend-MX steht noch.
  - Heute: `inbound-smtp.eu-west-1.amazonaws.com` hat Priorität 10, gleich wie `mx01`/`mx02.mail.icloud.com`. Ein Teil der Post an `info@` landet dadurch im Resend-Dashboard statt im Postfach.
  - Den Eintrag löschen (DEPLOYMENT.md 15, Schritt 2).
  - Prüfen mit `nslookup -type=MX sniixx.com`: nur noch die iCloud-Einträge.
- [x] **Code:** Kontaktadresse überall `info@sniixx.com`. Heute stehen drei Adressen: die private iCloud-Adresse in den Rechtstexten, `info@` als Antwortadresse, `hallo@` auf der Website.
- [x] **Code:** Fuss jeder Mail mit Postadresse und Links zu Impressum und Datenschutz.
- [x] **Code:** Abmelden mit einem Klick (`List-Unsubscribe`, RFC 8058) für den Wochen-Essplan, die einzige wiederkehrende Mail.

## 4. Profile bei den Plattformen

- [ ] **Entscheid:** Name nach aussen. Vorschlag: „Sniixx Coach" für das Google-Branding, den Telegram-Bot und den Stripe-Kontoauszug, „Sniixx Sync" für die iOS-App. „Sniixx" bleibt Domain und Kurzname, „Sniixx Intelligence" nur der Rechtsträger. Google will den Namen auch auf der Startseite sehen. Heute kursieren „Sniixx", „sniixx", „Sniixx Intelligence" und „AI-Coach".
  Dazu gibt es zwei Zeichen: Die Website trägt das „ii" (`site/public/favicon.svg`, auch `logo.png` und `favicon.ico`), die App das grüne „S" (`web/public/marke/sniixx.svg`). Für das Google-Logo, das App-Icon und das Bot-Bild eines davon wählen.
- [x] **Code:** Telegram nimmt nur private Chats an. Heute prüft der Code den Chattyp nicht, also liesse sich ein Gruppenchat mit einem Konto koppeln.
- [x] **Code:** Telegram-Befehlsliste und Beschreibungen setzt der Code selbst (`setMyCommands`, `setMyDescription`, `setMyShortDescription`). Bisher ist nur der Webhook gesetzt.
- [ ] **Betreiber (BotFather):**
  - `/setuserpic` mit `web/public/marke/sniixx-512.png`
  - `/setjoingroups` → Disable
  - Anzeigename nach dem Entscheid oben
- [ ] **Betreiber (Stripe):**
  - Settings → Public details: Geschäftsname, Support-Mail `info@sniixx.com`, Support-URL, Links zu AGB und Datenschutz.
  - Statement Descriptor, z.B. `SNIIXX COACH`.
  - Branding: Icon, Logo und Farbe.
  - Kundenportal mit Links zu AGB und Datenschutz.
  - Belege per Mail einschalten.
  - **TWINT aktivieren.** Es steht in vier Texten und im Google-Snippet der Preisseite, fehlt aber an der Kasse.
- [x] **Code:** Sync-App.
  - Der Health-Dialog kommt ohne Umlaute („Aktivitaet", „Koerperwerte", „noetig") und spricht vom „AI-Coach-Server".
  - Es fehlen ein Link auf die Datenschutzerklärung und ein Hinweis auf die KI-Auswertung (Apple 5.1.1(i), 5.1.2(i)).
  - Das Icon ist Expos Platzhalter.
  - Erledigt am 24.09. im Code: Umlaute, „dein Sniixx-Konto“, KI-Hinweis und Datenschutz-Link in beiden Ansichten, Icon (grünes S, ohne Alphakanal). **Wirkt erst mit dem nächsten Build** (`EXPO_TOKEN`, unten). Der App-Name „AI-Coach Sync“ bleibt bis zum Namensentscheid.
- [ ] **Betreiber:** `EXPO_TOKEN` als Repo-Secret setzen. Der Build vom 16.09. läuft um den 15.12.2026 ab, und ohne das Secret baut nichts nach.
- [ ] **Entscheid, später:** App Store statt TestFlight. TestFlight ist auf 90 Tage je Build begrenzt und als Dauerweg für zahlende Kunden heikel. Für den App Store braucht es Screenshots, eine Support-URL, den Datenschutz-Fragebogen, eine Altersfreigabe und einen Prüferzugang (Demo-Konto plus Kopplungslink).

## 5. Strava

Das KI-Verbot der API-Policy (5.3) ist am 17.09.2026 bewusst als Risiko getragen (AUFTRAG-STRECKEN-UND-ROUTEN.md, H.1). Für den Start kommt dazu:
- [ ] **Betreiber:** die Athleten-Kapazität unter strava.com/settings/api nachsehen.
  - Das Standard-Tier ist ohne Review auf **10 registrierte Strava-Nutzer** begrenzt (Policy 3.3, seit 01.06.2026); am 24.09. waren 7 verbunden.
  - Mehr gibt es nur über Stravas Review (7–10 Arbeitstage), und das legt die KI-Nutzung offen.
- [ ] **Betreiber:** das Strava-Abo des Betreiberkontos aktiv halten. Das Standard-Tier verlangt ein Abo beim Entwickler oder bei den Endnutzern.
- [x] **Code:** „Powered by Strava" auch auf dem Handy. Bis zum 24.09. war es unter 640 px ausgeblendet.
- [x] **Code:** Links zurück zu Strava bei Einheiten, die von Strava stammen (Brand Guidelines; Policy 2.4 verlangt „clear links" zum Strava-Konto). „View on Strava" steht in der Detailansicht jeder Strava-Einheit und in der Strava-Karte auf `/verbindungen` (`lib/stravaMarke.ts`).
- [x] **Code:** KONZEPT.md §6 sagte noch „KI-Nutzung nicht geregelt". Nachgetragen, dazu der Nachtrag in AUFTRAG-STRECKEN-UND-ROUTEN.md H.1.
- [ ] **Betreiber:** die offiziellen Grafiken aus Stravas Markenpaket (developers.strava.com/guidelines) herunterladen und nach `web/public/strava/` legen: den Knopf „Connect with Strava" (48 px hoch) und das Logo „Powered by Strava". Stravas Richtlinien verlangen die Grafiken, Text allein reicht nicht. Das Einbauen ist danach ein kleiner Code-Schritt.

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
- [ ] **Betreiber:** einen Vertreter in der EU nach Art. 27 DSGVO bestellen (dafür gibt es Dienstleister) und ihn danach in der Datenschutzerklärung nennen.
- [ ] **Betreiber:** lokale Sicherungen der Datenbank (`npm run db:sicherung`) enthalten alle Gesundheitsdaten im Klartext. Nur auf einem verschlüsselten Datenträger ablegen (BitLocker) und nach Gebrauch löschen; so steht es auch im Kopf von `web/scripts/db-sicherung.ts`. Die Datenschutzerklärung sagt nur, dass es sie gibt.
- [ ] **Entscheid, empfohlen:** die geänderten Rechtstexte (Einwilligung, AGB §7, Datenschutz) einmal juristisch prüfen lassen. Sie folgen dem gesetzlichen Muster, sind aber nicht geprüft.
- **Bleibt so:** AGB §4 („nach der Probezeit pausiert der Coach"). Das ist ein Recht, keine Pflicht. Solange `COACH_PROBEZEIT_AKTIV` aus ist, verzichtet Sniixx darauf.
