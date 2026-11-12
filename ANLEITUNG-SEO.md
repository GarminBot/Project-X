# Bei Google gefunden werden: Stand, was gebaut ist, was nur du tun kannst

Stand: 12.11.2026. Gemessen an der Live-Seite sniixx.com, davor Commit `0a3d85b`, danach `99c3a2b` und die Artikel-Runde.

## Wo die Seite steht

- **Im Index ist sie.** `site:sniixx.com` zeigte am 12.11. elf der fünfzehn Seiten, und wer «sniixx» sucht, findet die Startseite auf Platz 1. «Nicht gefunden» heisst: sie steht für keinen allgemeinen Begriff («Trainingsplan Halbmarathon») vorne.
- **Technisch ist sie in Ordnung.** Alle Seiten erreichbar, keine toten Links, jede mit eigener Adresse und in der Sitemap. PageSpeed Startseite: mobil 98 / 99 / 100 / 100, Desktop 100 / 99 / 100 / 100.
- **Es fehlten drei Dinge:** Seiten, die eine Suchfrage beantworten (es gab drei Artikel), Links von anderen Websites (Google kennt ausserhalb von sniixx.com keine einzige Erwähnung der Domain) und Zeit (die Domain ist seit Oktober im Index).

Platz 1 für «Trainingsplan» kann niemand zusagen, auch kein Werkzeug. Erreichbar sind zuerst die spitzen Begriffe mit wenig guter Konkurrenz und die Schweiz. Die Januar-Spitze («trainingsplan» wird vom 28.12. bis Mitte Januar am meisten gesucht) ist der erste Termin, an dem sich die Arbeit zeigen kann.

## Was gemessen wurde

| Werkzeug | Ergebnis |
|---|---|
| Crawl der ganzen Seite (`site/werkzeug/suche`, statt Screaming Frog) | 15 Seiten, 48 Dateien, 91 externe Links: nichts kaputt. Befunde: Titel der Unterseiten sagten nichts («Funktionen · Sniixx»), strukturierte Daten nur auf Startseite und Artikeln, alle Dateien ohne Cache, www leitet nur vorläufig weiter. |
| PageSpeed Insights | Startseite mobil: erster Inhalt nach 1,2 s, grösstes Element nach 2,3 s, kein Verrutschen. Die Seite ist nicht langsam. |
| Rich-Results-Test | Vorher: Startseite «Unternehmen», Preise nichts, Artikel mit zwei Hinweisen zum Datum. Nachher: Startseite «Unternehmen», «Software-Apps», «Rezensions-Snippets». |
| Google Trends | Deutschland: Spitze von «trainingsplan» Ende Dezember bis Mitte Januar. Schweiz, steigend: «individueller trainingsplan», «hyrox trainingsplan», «joggen im winter», «lauftraining für anfänger», «krafttraining bei erkältung». «ki trainingsplan» taucht seit Oktober 2026 neu auf. |
| Google-Suchvorschläge (die Quelle von Answer the Public; die Seite selbst hat die Abfrage als Bot abgelehnt) | 480 Abfragen zu zehn Begriffen. Häufigste Zusätze: «halbmarathon unter 2 stunden», «marathon unter 4 stunden», «mit krafttraining», «nach herzfrequenz», «garmin trainingsplan erstellen / anpassen / auf uhr übertragen», «trainingsplan mit ki / chatgpt / claude erstellen». |
| Ubersuggest (eine Abfrage ohne Konto) | Schweiz: «trainingsplan» 590 Suchen im Monat, Schwierigkeit 21 (niedrig). «trainingsplan halbmarathon» 480, «für halbmarathon» 390, «trainingsplan marathon» 260, «trainingsplan erstellen» 170, «lauf trainingsplan 10 km» 110. |
| Yoast | Ein WordPress-Plugin; die Website ist keine WordPress-Seite. Seine Prüfungen (Titel, Beschreibung, Überschriften, Suchbegriff im Titel, interne Links, strukturierte Daten) sind von Hand gemacht und stehen als Tests in `site/tests/strukturdaten.test.mjs`. |
| Search Console, Keyword Planner, Business Profile | Brauchen deine Google-Anmeldung, siehe unten. |

## Was gebaut ist

- **Titel:** jede Unterseite trägt ihren Suchbegriff («Individueller Trainingsplan: Preise und Abo», «Garmin, Strava, Apple Health und Polar verbinden»). Du änderst sie wie jeden Text der Website im Feld `seitentitel` der Inhaltsdatei; ein Test hält sie bei höchstens 62 Zeichen.
- **Strukturierte Daten:** Startseite mit App, Preisen und dem Schnitt der Bewertungen (erscheint nur, solange die Seite ihn zeigt), Brotkrumen auf jeder Unterseite, die Stimmen auf `/bewertungen`, ihr zwei auf `/ueber`, Artikel mit Datum samt Zeitzone. Kein FAQ-Markup: Google führt es nicht mehr.
- **Fünf neue Artikel** zu den gemessenen Begriffen: Halbmarathon unter 2 Stunden, Trainingsplan mit KI erstellen, Garmin-Trainingsplan, Laufen und Krafttraining, Laufen im Winter.
- **Die SEO-Rolle der Marketing-Zentrale** kennt die gemessenen, noch offenen Begriffe (Hyrox, individueller Trainingsplan und Kosten, Marathon unter 4 Stunden, 10 km, Triathlon, HRV und VO2max, Schweizer Rennen) und schreibt daran weiter.
- **Zum Nachmessen:** `site/werkzeug/suche/README.md`.

## Was nur du tun kannst

Reihenfolge nach Wirkung. Nach jedem Schritt reicht ein «prüf mal», dann messe ich nach.

### A · Search Console lesen lassen (5 Minuten)

**Warum:** Nur dort steht, für welche Suchen Google die Seite schon zeigt und warum vier Seiten am 12.11. nicht im Index waren. Die Domain ist bestätigt (im DNS steht der Eintrag `google-site-verification`), es fehlt nur die Anmeldung.

1. Öffne in der Claude-App den Browser-Bereich und geh auf <https://search.google.com/search-console>.
2. Melde dich mit dem Google-Konto an, mit dem du sniixx.com bestätigt hast (dasselbe wie für die Google-Anmeldung der App).
3. Schreib «Search Console ist offen». Ich lese dann Leistung, Seiten und Sitemaps aus und sage dir, was ich beantragen würde.

Nicht anfassen: «Entfernen» und «Adressänderung».

### B · Die neuen Seiten zur Indexierung anmelden (mit A zusammen)

**Warum:** Google kommt bei einer jungen Seite selten vorbei. Über «URL-Prüfung → Indexierung beantragen» kommen die neuen Artikel in Tagen statt Wochen in den Index, rechtzeitig vor der Januar-Spitze.

Das mache ich in deinem Konto, wenn du in Schritt A «ja, beantrage» sagst (Google erlaubt etwa zehn Anträge am Tag).

### C · Links von anderen Seiten (der grösste Hebel)

**Warum:** Ohne einen einzigen Link von aussen hält Google die Seite für unbedeutend, egal wie gut sie ist. Fünf echte Links aus der Schweiz bringen mehr als jede weitere Feinarbeit an der Seite.

| Wo | Wie |
|---|---|
| Chlauslauf Niederrohrdorf (5.12.) | Ihr legt Flyer ins Päckli. Frag den Veranstalter, ob Sniixx auf der Sponsoren- oder Partnerseite mit Link auf `https://sniixx.com` stehen darf. |
| Reussbote, Aargauer Zeitung | «Vater und Sohn aus Künten bauen eine Trainings-App» ist eine Lokalgeschichte. Ein Artikel mit Link ist der stärkste Einzellink, den ihr bekommen könnt. Anlass: der Chlauslauf. |
| Vereine und Runclubs eurer Athleten | Bitte um einen Eintrag unter «Partner» oder «Links». |
| startupticker.ch, startup.ch | Eintrag bzw. Meldung für Schweizer Start-ups. |
| local.ch / search.ch | Firmeneintrag «Sniixx Intelligence, Künten» mit Website. Die Anschrift steht schon im Impressum. |
| Strava-Club, Instagram-Bio | Website verlinken (Instagram steht schon). |

Nicht machen: gekaufte Links, Linktausch-Listen, Kommentar-Spam. Das kostet die junge Domain mehr, als es bringt.

### D · Bing anmelden (5 Minuten)

**Warum:** Bing füttert auch die ChatGPT-Suche, Copilot, DuckDuckGo und Ecosia.

1. <https://www.bing.com/webmasters> öffnen, mit Microsoft- oder Google-Konto anmelden.
2. «Aus Google Search Console importieren» wählen, sniixx.com ankreuzen, bestätigen. Die Sitemap kommt mit.

Prüfen: nach ein bis zwei Tagen steht unter «Sitemaps» der Status «Erfolgreich».

### E · www dauerhaft weiterleiten (ich mache es, wenn du Ja sagst)

**Warum:** `www.sniixx.com` leitet mit 307 («vorläufig») auf `sniixx.com`. Google wertet erst 308 («dauerhaft») als klares Zeichen, welche Adresse zählt. Die Wirkung ist klein, der Aufwand auch.

Was ich täte: im Vercel-Projekt `marketing_sniixx` die Domain `www.sniixx.com` als Weiterleitung auf `sniixx.com` mit 308 anlegen (heute ist sie keinem Projekt zugeordnet) und `neu.sniixx.com` ebenso auf 308 stellen. Prüfung: `curl -I https://www.sniixx.com` zeigt danach `308`.

### F · Google Business Profile: heute nicht

Google verlangt für ein Unternehmensprofil persönlichen Kontakt mit Kundinnen und Kunden: einen Ort, den sie besuchen können, oder eine Dienstleistung bei ihnen vor Ort. Sniixx ist eine App. Ein Profil für die Privatadresse in Künten widerspräche den Richtlinien, könnte gesperrt werden und zeigte deine Wohnadresse auf Google Maps.

Es wird möglich, sobald ihr etwas vor Ort anbietet, zum Beispiel einen festen Lauftreff oder persönliches Coaching in der Region. Dann als «Unternehmen ohne festen Standort» mit Einzugsgebiet Aargau und verborgener Adresse. Sag Bescheid, wenn das zutrifft, dann bekommst du die Klick-Anleitung dazu.

### G · Keyword Planner und mehr Ubersuggest-Daten (freiwillig)

- **Keyword Planner** steckt in Google Ads und zeigt Suchvolumen aus erster Hand. Dafür im Browser-Bereich der Claude-App bei <https://ads.google.com> anmelden (es muss keine Anzeige laufen) und Bescheid geben.
- **Ubersuggest / Answer the Public** geben ohne Konto eine Abfrage her, mit kostenlosem Konto drei am Tag. Ein Konto anlegen kannst nur du.

Für die Wahl der nächsten Artikel reichen die Daten oben.

## Was als Nächstes am meisten bringt (Vorschlag, nicht gebaut)

Eine Seite je Sportart («Trainingsplan Triathlon», «Hyrox-Training», «Trainingsplan Rennrad») mit eigenem Text statt nur der Kachel auf der Startseite. «Hyrox» ist in der Schweiz der am stärksten steigende Begriff im Umfeld, und «individueller trainingsplan triathlon / rennrad / laufen» steht in den Suchvorschlägen. Das ist eine neue Seitenart und damit dein Entscheid.
