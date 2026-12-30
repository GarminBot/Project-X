# Auftrag: Marketing-Zentrale — ein Team aus KI-Agenten, das Sniixx vermarktet und sich selbst trägt

**Abgelöst am 28.12.2026:** Das Team läuft nicht mehr in der App, Fynn führt es getrennt weiter. Was in der App geblieben ist, steht in REGELN.md („Das Marketing-Team läuft ausserhalb der App“), der letzte Stand mit allem ist Commit `0bc188a`. Der Text unten ist der Plan von damals.

**Stand: 09.10.2026 — Plan, noch nichts gebaut.** Auftrag per `/goal`:
*„eine plattform, ein "unternehmen" mit ki agenten welche das komplette marketing übernehmen. mit einem CMO, mit einem designer mit einem social media experten mit einem google seo experten mit einem google ads experten etc … es soll mehr geld generieren anhand von abgeschlossenen abos wie durch marketing ausgegeben wurde … mit einer so hoch wie es nur geht marge bzw ROAS … am schluss soll ich darüber … mein marketing für sniixx steuern und einrichten können und managen sollten ja eigentlich die ki agenten."*

**Ziel in einem Satz:** Unter `/admin/marketing` arbeitet ein Team aus zehn KI-Rollen. Es plant, gestaltet, veröffentlicht, schaltet Werbung und verteilt das Budget. Jeder Franken, den es ausgibt, muss über bezahlte Abos innert einer festen Frist zurückkommen. Was mehr zurückkommt, darf das Team wieder einsetzen. Du siehst alles, steuerst über Ziele, Budgets und Freigaben und kannst jederzeit alles anhalten.

---

## 0. Die drei Sätze, die alles andere einordnen

**1. Heute kann kein Werbefranken zurückkommen.** In der Produktion gibt es 8 Konten, 0 Abos, und die Probezeit sperrt nichts (`COACH_PROBEZEIT_AKTIV` laut Stand vom 20.09. AUS). Ohne Bezahlschranke gibt es keinen Umsatz, an dem sich ein ROAS messen liesse. Deshalb ist der erste Schritt keine Anzeige, sondern die Messung. Ausserdem muss es etwas zu bezahlen geben (Phase 0 und 1).

**2. „ROAS so hoch wie möglich“ ist die falsche Zielgrösse, „Gewinn so hoch wie möglich, bei begrenzter Rückzahlfrist“ ist die richtige.** Den höchsten ROAS hat, wer fast nichts ausgibt und nur die drei besten Suchbegriffe bucht. Damit verdient man aber kaum etwas. Das Team maximiert deshalb den **Deckungsbeitrag aus Marketing** (Rohertrag aus geworbenen Abos minus Werbung minus eigene Modellkosten). Die Nebenbedingung: Jede Kohorte zahlt ihre Werbekosten innert **90 Tagen** zurück. Entscheidend ist der **Grenz-ROAS** (was bringt der *nächste* Franken?), nicht der Durchschnitt.

**3. „Autonom“ heisst: frei innerhalb von Grenzen, die im Code stehen, nicht im Prompt.** Andere sind genau daran gescheitert. Ein Agent von SaaStr erfand kostenlose Tickets für 2'000 $. Ein Agent bei Improvado gab über Nacht 1'768 $ aus, obwohl der Prompt den Schlüssel verbot. Bei uns entscheidet deshalb der Code, wie riskant eine Aktion ist. Der Code setzt die Deckel und hält die Notbremse. Der Agent schlägt vor und handelt im erlaubten Rahmen.

---

## 1. Befund — was heute da ist (Produktion nur lesend, 09.10.2026)

| Was | Stand | Folge fürs Marketing |
|---|---|---|
| Konten / Abos | 8 Konten, alle eingerichtet, **0 Abos**, 4 neue in 30 Tagen | Es gibt noch keine einzige Umsatzzahl, an der ein Agent lernen könnte |
| Probezeit | Laut CLAUDE.md (20.09.) `COACH_PROBEZEIT_AKTIV` **AUS** | Ohne Sperre wechselt niemand zum Abo; jeder Werbefranken wäre verloren |
| Website | **sniixx.com ist live** (Wechsel vollzogen), `robots.txt` erlaubt alles, Sitemap da; App auf app.sniixx.com | SEO kann ab sofort wirken |
| Herkunftsmessung | **Keine.** `utm_*`, `gclid`, `fbclid` werden nirgends gespeichert. Die Website hat bewusst kein Pixel (Entscheid M7) | Kein Abo liesse sich heute einem Kanal zuordnen |
| Modellkosten | 9.75 $ in 30 Tagen (alle Athleten) | Agenten-Kosten fallen dagegen kaum ins Gewicht (Abschnitt 9) |
| Kapazitätsgrenzen | Strava ohne Review **max. 10 Athleten** (heute 8 Konten); Gesamt-Modellbudget **100 $/Monat** ≈ 80 aktive Athleten; Garmin über inoffiziellen Login | Erfolgreiches Marketing würde zuerst an diese Wände laufen. Strava-Review und Budget müssen VOR dem Wachstum stehen |
| Was schon wirkt | Empfehlungsprogramm (`lib/empfehlungen.ts`), Runclubs, die Strava-Signatur „Trainingsplan von Sniixx Coach / sniixx.com“ unter jedem Training, Launch-Video quer/hoch, 28 Screenshots, Schweizer Fotos, `TRAININGSWISSENSCHAFT.md` als Wissensquelle, Telegram mit Knöpfen | Das sind die Rohstoffe, aus denen das Team arbeitet. Erfunden wird nichts |

---

## 2. Die Rechnung — was ein Kunde kosten darf (mit echten Zahlen)

Alle Annahmen sind markiert. Sobald echte Zahlen da sind, ersetzt die Messung sie (Abschnitt 7).

**Rohertrag je Abo**
- Monat: 39 CHF − Stripe (2.9 % + 0.30 ≈ 1.45) − Modell (≈ 1.05 CHF bei 1.20 $) ≈ **36.50 CHF/Monat**
- Jahr: 399 CHF − Stripe (≈ 11.90) − 12 × Modell (≈ 12.60) ≈ **374 CHF sofort**. Das Jahresabo zahlt die Werbung am ersten Tag zurück; das Team soll es deshalb gezielt bewerben.

**Was ein zahlender Kunde in 90 Tagen einbringt** *(Annahme: 70 % bleiben im 2. Monat, 60 % im 3.; 30 % wählen das Jahresabo)*
- Monatsabo: 36.50 × (1 + 0.7 + 0.6) ≈ 84 CHF
- Mischung: 0.7 × 84 + 0.3 × 374 ≈ **171 CHF**
- **Startziel für die Kosten je zahlendem Kunden (CAC): ≤ 100 CHF.** Damit bleibt Reserve, falls die Annahmen zu optimistisch sind.

**Was daraus für die Kanäle folgt** *(Annahmen: Probezeit ohne Karte → 15 % werden zahlend; Branchenwerte für Probezeiten MIT Karte liegen bei 35–60 %, gelten hier also nicht. Website-Besuch → Registrierung 3–6 %)*
- Erlaubte Kosten je Probezeit-Start: 100 × 0.15 = **15 CHF**
- Erlaubte Kosten je Klick: 15 × 3–6 % = **0.45–0.90 CHF**
- Marktpreise Schweiz: Google-Klicks in umkämpften Branchen 2–7 CHF, Fitness weltweit 2.8–6.2 $; Meta-Tausenderpreis 8–25 $.

**Das ehrliche Fazit:** Breite Werbung („Trainingsplan“, „Fitness App“) rechnet sich mit diesen Werten nicht. Rechnen kann sich: (a) sehr spitze Suchbegriffe („Hyrox Trainingsplan“, „Trainingsplan Halbmarathon Garmin“, Wettkampfnamen), (b) Meta, wenn die Anzeigen deutlich besser klicken als der Schnitt, (c) alles Organische: SEO aus echtem Fachwissen, Instagram, Empfehlungen, Runclubs, die Strava-Signatur. Das Team beginnt deshalb organisch. Bezahlte Werbung läuft zuerst als **kontrolliertes Experiment** mit kleinem Startbudget, und die Daten entscheiden, ob sie wächst.

**Und: bei kleinen Zahlen ist der Zufall gross.** 500 CHF Testbudget bringen bei 1.50 CHF je Klick rund 330 Klicks, etwa 15 Registrierungen und 2–3 Abos. Daraus lässt sich nichts sicher ableiten. Das Team rechnet deshalb mit Spannbreiten statt Punktwerten (Bayes mit vorsichtigen Annahmen) und sagt dazu, wie sicher eine Aussage ist. Es zieht keinen Schluss aus drei Abos.

---

## 3. Wie andere es machen — was die Recherche ergeben hat

**Die Werbeplattformen sind selbst schon autonom.** Meta Advantage+ und Google Performance Max wählen Zielgruppen, Gebote und Platzierungen selbst. Ein eigener Agent gewinnt deshalb nicht durch Feinsteuerung von Geboten. Er gewinnt an vier Stellen:
1. **Das richtige Signal:** Die Plattform muss erfahren, welcher Klick ein *zahlender* Kunde wurde, samt Wert. Sonst optimiert sie auf Registrierungen, die nie zahlen.
2. **Kreativ-Nachschub:** Anzeigen nutzen sich ab, neue Varianten gewinnen.
3. **Verteilung zwischen den Kanälen:** Keine Plattform verschiebt Geld zu ihrer Konkurrenz.
4. **Disziplin:** Was nicht trägt, wird abgestellt, auch wenn es gut aussieht.

**Lernphase:** Meta braucht rund 50 Optimierungsereignisse pro Woche und Anzeigengruppe. Mit unserem Budget sind 50 Abos pro Woche unerreichbar. Am Anfang optimiert die Kampagne deshalb auf ein **Ersatzereignis mit Absicht**: *Einrichtung abgeschlossen*. Der echte Abo-Wert wird zusätzlich gemeldet, damit die Plattform lernt, welche Einrichtungen zählen.

**Ausgaben-Grenzen gehören in die Infrastruktur.** OWASP führt das als „LLM06 Excessive Agency“. Die Empfehlung: minimale Rechte, Freigabe für teure Aktionen, die Prüfung im System statt im Modell. Und: Freigabe-Warteschlangen verkommen nach zwei Wochen zum Reflex-Klick. Deshalb gibt es **abgestufte Autonomie** (Abschnitt 5) statt „alles freigeben“.

**SEO:** Google straft „scaled content abuse“ ab, also Massen von KI-Seiten ohne eigenen Wert. Das gilt unabhängig davon, wer schreibt. Unser Vorteil ist ein Referenzdokument mit rund fünfzig belegten Regeln, das keiner der Konkurrenten hat. Daraus entstehen **wenige, sehr gute Wissensseiten**, keine tausend dünnen.

**Zugänge:** Eigene Konten lassen sich ohne lange Prüfverfahren anbinden:
- **Google Ads API:** Seit dem 09.09.2026 hängt der Zugang am Google-Cloud-Projekt. Die Stufe „Explorer“ erlaubt ohne Antrag 2'880 Operationen am Tag auf echten Konten. Das reicht uns um ein Vielfaches.
- **Meta Marketing API:** Für das eigene Werbekonto reicht die Stufe „Limited Access“.
- **Instagram:** Veröffentlichen auf dem *eigenen* Konto geht ohne App-Review (Rolle „Instagram Tester“, App im Entwicklungsmodus).
- **TikTok:** Ohne Audit sind nur private Beiträge möglich. TikTok bleibt deshalb vorerst Handarbeit (das Team bereitet vor, du lädst hoch).

**Recht:**
- **Google-Einwilligung:** Googles EU-Einwilligungsrichtlinie gilt seit dem 31.07.2024 **auch für die Schweiz**. Conversion-Daten an Google gehen nur mit Einwilligung, obwohl das Schweizer Recht (Art. 45c FMG) selbst nur Information und Widerspruch verlangt.
- **KI-Kennzeichnung:** Seit dem 02.08.2026 verlangt der EU AI Act (Art. 50), realistische KI-Bilder und KI-Videos zu kennzeichnen, sobald sie ein EU-Publikum erreichen.
- **Wahrheit in der Werbung:** Irreführende Werbung ist nach UWG unlauter. Für die Plattformen gelten zusätzlich ihre Gesundheits-Richtlinien (keine Vorher-nachher-Bilder, kein Spiel mit Körperbild).

*Ich bin kein Anwalt. Bevor die erste bezahlte Anzeige läuft, prüft die Rolle „Marke & Recht“ jede Aussage, und die Datenschutzerklärung bekommt die neuen Empfänger. Eine Anwaltsprüfung der Einwilligungslösung empfehle ich trotzdem.*

---

## 4. Die Firma — zehn Rollen

```
                         Du (Inhaber)
              Ziele · Budget · Freigaben · Notbremse
                 │                         │
               CMO                  Marke & Recht   ← prüft JEDE Veröffentlichung,
                 │                                    berichtet an dich, nicht an den CMO
   ┌──────────┬──┴───────┬──────────┬──────────┐
 Analyst   Bezahlt     Organisch   Gestaltung  Beziehung
           ├ Google    ├ SEO       └ Designer  ├ Community & Partner
           └ Meta      └ Social                └ Lebenszyklus (E-Mail)
```

| Rolle | Auftrag | Takt | Kennzahl, an der sie gemessen wird |
|---|---|---|---|
| **CMO** | Strategie, Monatsziele, Budget-Verteilung zwischen den Kanälen, Aufträge an die anderen, Wochenbericht an dich, Antworten im Chat („Frag den CMO“) | täglich kurz, montags Planung, Monatsende Budget | Deckungsbeitrag Marketing, Rückzahlfrist |
| **Analyst** | Deutet die Zahlen, die der Code rechnet (Trichter, Kohorten, CAC, ROAS, Rückzahlung je Kanal), findet Ausreisser, schlägt Experimente vor und wertet sie aus. **Rechnet nie selbst**, wie beim Coach: der Code rechnet, das Modell deutet | täglich 06:00 | Treffsicherheit der Prognosen |
| **Google-Ads-Experte** | Suchkampagnen, Suchbegriffe und Ausschlüsse, Anzeigentexte, Budgets, Rückmeldung der Abos an Google | täglich | CAC und Grenz-ROAS Google |
| **Meta-Ads-Experte** | Kampagnen auf Facebook/Instagram, breite Zielgruppen, Wechsel der Kreativ-Varianten, Rückmeldung über die Conversions API | täglich | CAC und Grenz-ROAS Meta |
| **SEO-Experte** | Search Console auswerten, Lücken finden, Wissensartikel aus `TRAININGSWISSENSCHAFT.md` schreiben, interne Links, technische Prüfung der Website | wöchentlich | Klicks aus der Suche, Registrierungen aus der Suche |
| **Social-Media-Manager** | Redaktionsplan Instagram (später TikTok), Texte, Zeitpunkte, Entwürfe für Antworten auf Kommentare | 3× pro Woche | Reichweite bei der Zielgruppe, Profil-Klicks, Registrierungen „über Instagram“ |
| **Designer** | Bilder für Anzeigen und Beiträge **aus Vorlagen**: Signalrot, Schibsted Grotesk, echte App-Screenshots, Schweizer Fotos. Kurzvideos aus den Szenen in `video/`. **Keine KI-Menschen, keine erfundenen Ergebnisse** | auf Auftrag | Klickrate der Kreativen |
| **Marke & Recht** | Prüft jede Veröffentlichung vor dem Hinausgehen: Aussage belegt (Liste aus `site/content`)? Preis/Angebot aus dem Code? UWG, Plattform-Richtlinien Gesundheit, KI-Kennzeichnung, Schweizer Schreibweise. Das Prüfwerk ist Code, das Modell ist zweite Meinung | vor jeder Veröffentlichung | Null beanstandete Anzeigen |
| **Community & Partner** | Runclubs, Vereine, Wettkampf-Veranstalter, Mikro-Influencer im Schweizer Ausdauersport, Empfehlungsprogramm. **Schreibt Entwürfe, sendet nie selbst**: Nachrichten in deinem Namen gehen nur mit deinem Ja | wöchentlich | Registrierungen über Empfehlung/Partner |
| **Lebenszyklus (E-Mail)** | Begleitet die Probezeit bis zum Abo, holt Gekündigte zurück. Ändert nie selbst etwas an der App, schlägt nur vor (die Mails gehören zum Produkt) | wöchentlich | Umwandlung Probezeit → Abo |

**Warum „Marke & Recht“ nicht dem CMO untersteht:** Vier-Augen-Prinzip. Der CMO hat ein Ziel (Wachstum), das mit Vorsicht in Konflikt geraten kann. Eine Prüfstelle, die er überstimmen kann, ist keine.

---

## 5. Wie die Firma arbeitet

**Gemeinsames Wissen (in der Datenbank, auf `/admin/marketing/wissen` sichtbar und editierbar):**
- **Markenbuch:** Signalrot-Regeln, Stimme, Du-Form, Schweizer Schreibweise, Verbotsliste („DSGVO“, „kostenlos starten“, Superlative …). Übernommen aus den bestehenden Wächtern.
- **Belegte Aussagen:** Jede Aussage, die nach aussen darf, mit Quelle (Website-Abschnitt oder Code-Konstante). Preise, Probezeit und Empfehlungsbonus kommen **nur aus dem Code** (`lib/abo.ts`, `lib/probezeit.ts`, `lib/empfehlungen.ts`). Ein Agent kann keinen Rabatt erfinden, weil das Werkzeug nur diese Werte kennt.
- **Zielgruppen:** Läuferinnen und Läufer, Triathlon, Hyrox, Rad, Hybrid. Je Zielgruppe die Gründe und Einwände.
- **Konkurrenz:** z. B. 2PEAK (Schweiz), Runna, Athletica, TrainAsONE, Garmin Coach. Was sie versprechen und was wir anders machen.
- **Erkenntnis-Log:** Jedes Experiment mit Hypothese, Ergebnis, Sicherheit und Entscheid. Das ist das Gedächtnis der Firma; Agenten lesen es vor jeder Planung.

**Der Takt** (Cron, wie die bestehenden Hintergrund-Läufe):
1. **05:30 Code:** Zahlen ziehen (Google Ads, Meta, Search Console, Instagram, Stripe, eigene Registrierungen). Kennzahlen rechnen. Notbremsen prüfen. Kein Modell beteiligt.
2. **06:00 Analyst:** Lage des Tages, Ausreisser, Hinweise.
3. **06:15 Fachrollen:** Jede liest Lage und offene Aufträge und erstellt Vorschläge.
4. **06:45 Marke & Recht:** prüft jeden Vorschlag, der nach aussen geht.
5. **07:00 CMO:** sortiert, entscheidet im eigenen Rahmen, schickt dir die Freigaben, die deine sind (Telegram mit Knöpfen ✓ / ✗ / „ändern“, und auf `/admin/marketing`).
6. **Laufend:** Freigegebenes wird ausgeführt, protokolliert und kann rückgängig gemacht werden.
7. **Montag:** Wochenplan und Wochenbericht. **Monatsende:** Budget-Neuberechnung (Abschnitt 6).

**Abgestufte Autonomie — je Rolle ein Regler, den nur du verstellst:**

| Stufe | Name | Was die Rolle darf |
|---|---|---|
| 0 | Beobachten | nur Berichte |
| 1 | Vorschlagen | alles nur mit deinem Ja |
| 2 | Pflegen | Kleines und Umkehrbares selbst: Ausschluss-Begriffe, schwache Anzeige pausieren, Budget ±20 % innerhalb des Kanalbudgets, geplanten Beitrag um einen Tag verschieben. Neues und Öffentliches weiter mit Ja |
| 3 | Autonom im Rahmen | auch Neues: geprüfte Beiträge, neue Anzeigen-Varianten, Artikel. **Nie:** Budget über dem Deckel, neue Kanäle, Angebote, Nachrichten an Menschen in deinem Namen |

Das System schlägt den Aufstieg vor, wenn eine Rolle z. B. 20 Vorschläge in Folge ohne deine Änderung durchgebracht hat. Den Aufstieg selbst machst du. Bleibt eine Freigabe 48 Stunden unbeantwortet, passiert **nichts**: Schweigen heisst Nein.

**Welche Stufe eine Aktion braucht, bestimmt der Code**, nicht der Agent. Jede Aktion ist ein Eintrag aus einem festen Katalog mit festem Schema, z. B. `google.budget_aendern`, `meta.anzeige_pausieren`, `instagram.beitrag_planen`, `seo.artikel_vorschlagen`. Was nicht im Katalog steht, kann kein Agent tun.

---

## 6. Leitplanken — im Code, nicht im Prompt

- **Selbstfinanzierungs-Regel** (die Antwort auf „hält sich selbst am Leben“):
  `Werbebudget nächster Monat = min(Deckel, Startbudget + Reinvestitionsquote × Rohertrag aus geworbenen Abos der letzten 90 Tage)`.
  Das Budget steigt nur, wenn die letzte abgeschlossene Kohorte ihre Kosten innert 90 Tagen zurückgezahlt hat. Liegt sie über 120 Tagen, sinkt es. Vorschlag: Startbudget von dir, Reinvestitionsquote 70 %. So verdient das Marketing mehr, als es ausgibt, und der Überschuss bleibt dir.
- **Deckel doppelt:**
  - in unserem Code (Tag, Monat, je Kanal);
  - **zusätzlich im Werbekonto selbst** (Google-Kontobudget, Meta-Ausgabenlimit). Fällt unser Code aus oder irrt er, hält die Plattform an.
- **Tempo-Grenze:** höchstens ±20 % Budgetänderung pro Tag und Kampagne (gegen das bekannte „Überkorrigieren“ bei der Auslieferung).
- **Notbremsen, automatisch, ohne Modell:**
  - Kosten je Einrichtung über 3× Ziel, drei Tage lang: Kampagne pausieren und melden.
  - Tagesausgabe über 150 % des Plans: alles anhalten.
  - Plattform meldet Ablehnung oder Kontowarnung: Kanal anhalten.
  - Plus ein **Gesamt-Aus-Schalter** auf `/admin/marketing`.
- **Kapazitäts-Kopplung:** Ein bezahltes Experiment startet nur, wenn Kapazität da ist:
  - genug Plätze bei Strava (Review erteilt oder genug Abstand zur Grenze);
  - Abstand zum Modell-Gesamtbudget.
  
  Sonst lehnt der Code ab, mit Begründung. Erfolg, der die App lahmlegt, ist kein Erfolg.
- **Kein Datum, kein Preis, keine Zahl aus dem Gedächtnis des Modells.** Datum und Uhrzeit kommen aus dem Code. Preise und Angebote kommen aus `lib/abo.ts` und den anderen Quellen, Kennzahlen aus der Rechnung. So entsteht keine Werbung für einen Termin, der schon vorbei ist (SaaStr).
- **Zugangsdaten:** im bestehenden Tresor (`lib/vault.ts`, AES-256-GCM). Das Modell sieht nie ein Token, nur das Werkzeug benutzt es. Je Plattform ein eigenes Konto mit minimalen Rechten.
- **Agenten-Kosten:** eigenes Budget (Vorschlag 30 $/Monat), getrennt vom Athleten-Budget, sichtbar auf `/admin`. Gebucht auf dein Betreiber-Konto, damit `api_usage` sie nicht verschluckt (`user_id` ist NOT NULL, und ein Fehler beim Schreiben wird stumm geschluckt).
- **Protokoll:** Jede Aktion steht mit Wer, Was, Warum, erwartetem Effekt, Freigabe und Ergebnis im Protokoll. Wo es geht, mit Rückgängig-Knopf.

---

## 7. Messung — das Fundament

Ohne diesen Teil ist alles andere Raten. Er kommt deshalb zuerst.

1. **Herkunft festhalten.**
   - Die Website reicht `utm_*`, `gclid`/`gbraid`/`wbraid`, `fbclid` und `ttclid` an die Registrierung weiter. Das geht über die Knopf-Links, mit dem einen vorhandenen Skript, ohne Cookie.
   - Die App speichert beim Registrieren den ersten und letzten Kontakt, die Landeseite und die Zeit.
   - Neue Tabelle `marketing_herkunft`, genau ein Schreibweg.
2. **Eine Frage in der Einrichtung:** „Wie hast du von Sniixx erfahren?“ Freiwillig, sieben Antworten plus Freitext: Instagram, Google-Suche, Strava, Freund/Empfehlung, Runclub/Verein, Anzeige, Anderes. Für eine kleine Firma ist das die verlässlichste Quelle überhaupt: Mundpropaganda, Strava-Signatur und Runclubs hinterlassen keine Klick-ID.
3. **Umsatz aus Stripe:** Der Webhook existiert. Erste Zahlung, Verlängerungen, Kündigungen und Rückerstattungen fliessen in die Kohorten.
4. **Rückmeldung an die Plattformen, nur mit Einwilligung:**
   - Google: Klick-Conversions mit `gclid` und Einwilligungs-Signal.
   - Meta: Conversions API (`CompleteRegistration`, `StartTrial`, `Subscribe` mit Wert).
   - Je Ereignis genau einmal (Idempotenz-Schlüssel), sichtbar im Protokoll.
5. **Einwilligung ohne Cookie-Banner** (Vorschlag, passt zu M7):
   - Die Website bleibt ohne Pixel und ohne Banner.
   - **Nur wer über eine Anzeige kommt** (Klick-ID in der Adresse), sieht bei der Registrierung eine Zeile mit eigenem Häkchen: „Darf Sniixx Google/Meta melden, dass deine Anmeldung über ihre Anzeige kam? Das hilft uns, weniger für Werbung auszugeben.“ Nicht vorausgewählt.
   - Ohne Häkchen geht nichts an Google oder Meta. Unsere eigene Zählung bleibt trotzdem (das Abo kommt aus einem Klick mit Kampagne X).
   - Die Datenschutzerklärung nennt die neuen Empfänger.
6. **Kennzahlen im Code** (`lib/marketing/kennzahlen.ts`, rein, getestet):
   - Trichter Besuch → Registrierung → Einrichtung → Probezeit aktiv → Abo;
   - CAC je Kanal und Kampagne;
   - ROAS nach 7, 30 und 90 Tagen auf Rohertrag;
   - Rückzahlfrist je Kohorte;
   - Grenz-ROAS (Schätzung aus den letzten Budgetänderungen);
   - jeweils mit Spannbreite.
7. **Später, ab genug Budget:** echte Wirkungstests (Kantone als Test- und Kontrollgebiet), damit klar wird, was die Werbung *zusätzlich* bringt und was ohnehin gekommen wäre.

**Zuordnungsregel:** Ein Abo zählt als „von bezahlter Werbung“, wenn der erste oder letzte Kontakt ein bezahlter Klick innerhalb von 30 Tagen vor der Registrierung war. Die Antwort auf die Einrichtungsfrage entscheidet, wo es keine Klick-ID gibt. Organische Kanäle bekommen ihre eigene Zeile. Sie zählen für die Gesamtbilanz, aber nicht für die Budget-Regel der bezahlten Werbung.

---

## 8. Die Plattform — `/admin/marketing`

Gleicher Schutz wie `/admin` (Rolle + MFA). Gleiches Design (Signalrot-Regeln: Messbalken in Tinte, Positives in emerald).

| Seite | Inhalt |
|---|---|
| **Übersicht** | Die Marketing-Bilanz des Monats: Rohertrag aus geworbenen Abos − Werbung − Agentenkosten = Ergebnis. Dazu Rückzahlfrist, CAC, ROAS (mit Spannbreite), Budget-Ampel, offene Freigaben, Notbremsen-Status, Gesamt-Aus-Schalter |
| **Team** | Jede Rolle: was sie gerade tut, letzte Läufe, Kosten, Bilanz ihrer Vorschläge, Autonomie-Regler |
| **Freigaben** | Was auf dein Ja wartet, mit Vorschau (Bild, Text, Zahlen), Begründung, erwartetem Effekt und dem Befund von Marke & Recht. Ja / Nein / „ändern: …“ |
| **Kanäle** | Google, Meta, SEO, Instagram, Empfehlungen, Runclubs, Strava-Signatur. Je Kanal die Kennzahlen und die laufenden Kampagnen |
| **Inhalte** | Redaktionskalender: Entwürfe, geplant, veröffentlicht. Je Stück die Leistung |
| **Berichte** | Wochenberichte des CMO, Monatsabschluss mit Budget-Neuberechnung |
| **Wissen** | Markenbuch, belegte Aussagen, Zielgruppen, Konkurrenz, Erkenntnis-Log. Alles editierbar; deine Änderung gilt sofort für alle Rollen |
| **Einstellungen** | Startbudget, Reinvestitionsquote, Deckel, Notbremsen-Schwellen, Rückzahlfrist, Verbindungen (Google Ads, Meta, Search Console, Instagram, GitHub für Artikel), Modellwahl je Rolle |
| **Frag den CMO** | Chat: „Fokus diesen Monat Hyrox“, „kein TikTok“, „warum ist Meta pausiert?“. Wird zu Vorgaben im Wissen, die alle Rollen lesen |

---

## 9. Technik

- **In der bestehenden App** (`web/`), nicht als zweites Projekt. Sie hat schon alles, was die Firma braucht: die Stripe-Daten für die Zuordnung, Cron, Tresor, Telegram-Knöpfe, Modell-Routing, Budget-Wächter, Admin-Schutz und Tests.
- **Module:** `lib/marketing/*` (Kennzahlen, Leitplanken, Aktionskatalog, Ausführung, Rollen, Takt), je Plattform ein Adapter (`googleAds.ts`, `metaAds.ts`, `searchConsole.ts`, `instagram.ts`). Netz über die bestehenden Abruf-Helfer.
- **Tabellen** (eine Migration, nur HINZUFÜGEN, also zuerst gegen Produktion):
  - `marketing_herkunft`, `marketing_kanal_tag`, `marketing_laeufe`, `marketing_aktionen`, `marketing_inhalte`, `marketing_wissen`, `marketing_experimente`, `marketing_rueckmeldungen`;
  - Einstellungen in `engine_settings`.
- **Modelle** über `lib/modelRouting.ts` (neue Aufgabentypen, ein Guard-Test bleibt grün):
  - Routine-Analyse auf DeepSeek V4 Flash (0.08/0.18 $ je Mio. Tokens);
  - Texte nach aussen und Strategie des CMO auf **Claude Sonnet 5** über OpenRouter (2/10 $). Öffentliche Texte sind das Gesicht der Marke, und GLM-5.3 Flash schrieb in der Geburtstags-Probe Englisch und Selbstgespräche;
  - geschätzt **10–25 $ im Monat** für das ganze Team.
- **Bilder:** Vorlagen als React → PNG (`next/og`, Satori) mit Schibsted Grotesk. Inhalt sind echte Screenshots aus `site/public/bilder` und die Schweizer Fotos aus dem Manifest (Lizenz und Ort bekannt). Kein Bildgenerator in Phase 1–4, damit gibt es auch keine Kennzeichnungspflicht.
- **Videos:** Für Reels liefert das Team Drehbuch und Parameter für die vorhandenen Remotion-Szenen. Gerendert wird lokal (`npm run reel -- <id>` auf deinem Rechner), weil Rendering auf Vercel teuer und langsam ist. Ehrlich: das ist der eine Schritt, der nicht von selbst läuft.
- **Wissensartikel auf die Website:** Die Website ist ein statischer Export aus dem Repo. Ein freigegebener Artikel wird deshalb als Markdown-Datei in `site/content/wissen/` committet: über die GitHub-API, mit einem Schlüssel, der nur dieses Repo und nur Inhalte darf. Vercel baut danach die Seite neu. Vorher läuft dieselbe Prüfung wie in den Website-Wächtern. Neue Seite `/wissen` mit Sitemap-Einträgen.
- **Wo Instagram-Bilder liegen:** Instagram holt Bilder über eine öffentliche Adresse. Sie liegen in Supabase Storage (öffentlicher Ordner nur für freigegebene Marketing-Bilder, nie Athletendaten).

---

## 10. Phasen

| Phase | Inhalt | Ergebnis | Wer |
|---|---|---|---|
| **0** | Voraussetzungen, je mit Klick-Anleitung: Probezeit-Schalter an (vor der ersten bezahlten Anzeige), Strava-Review beantragen, Werbekonten (Google Ads, Meta Business + Werbekonto) mit Kontolimit, Instagram als Profi-Konto, Search Console, Google-Cloud-Zugang, GitHub-Schlüssel | Konten stehen, Deckel in den Plattformen gesetzt | **du**, ich schreibe die Anleitung und messe jeden Schritt nach |
| **1** | **Messung:** Herkunft, Einrichtungsfrage, Stripe-Kohorten, Kennzahlen im Code, Einwilligung, Datenschutz-Absatz, Rückmeldung an Google/Meta (vorbereitet) | Jedes neue Konto hat eine Herkunft, jede Zahl eine Rechnung | ich |
| **2** | **Die Firma:** Tabellen, Rollen, Takt, Aktionskatalog, Freigaben (`/admin/marketing` + Telegram), Leitplanken, Notbremsen, Protokoll, Agenten-Budget, Wissen (befüllt aus den vorhandenen Quellen), „Frag den CMO“. Alle Rollen auf Stufe 0–1 mit echten Daten | Das Team arbeitet und berichtet, gibt aber noch nichts aus und veröffentlicht nichts | ich |
| **3** | **Organisch:** SEO (Search Console, Wissensartikel → `/wissen`), Social + Designer (Vorlagen, Instagram-Veröffentlichung), Community (Runclubs, Partner, Empfehlungen), Marke & Recht als Pflicht-Tor | Erste Beiträge und Artikel nach deiner Freigabe | ich |
| **4** | **Bezahlt:** Google Ads (Suchkampagnen auf spitze Begriffe, Rückmeldung), Meta (Kampagne auf „Einrichtung abgeschlossen“ mit Wert, CAPI), Selbstfinanzierungs-Regel, Kapazitäts-Kopplung. Start mit deinem Startbudget, alles auf Freigabe | Das erste kontrollierte Experiment läuft | ich + dein Startbudget |
| **5** | **Lernen und Loslassen:** Autonomie-Stufen hoch (wo die Bilanz es trägt), A/B-Tests der Landeseiten, Kreativ-Rotation, Lebenszyklus-Mails, später Wirkungstests | Das Team läuft weitgehend selbst; du gibst Ziele vor und beantwortest Ausnahmen | gemeinsam |

**Jede Phase endet wie bisher:**
- Tests mit Gegenproben (rot mit Testnamen, danach wieder grün);
- tsc, Lint, Build;
- Sichtprüfung im Testkonto;
- ehrliche Trennung zwischen „gebaut & geprüft“ und „gebaut, aber ohne echten Zugang nicht prüfbar“.

Die Plattform-Adapter lassen sich erst gegen echte Konten vollständig prüfen. Bis dahin laufen sie gegen aufgezeichnete Antworten, und das steht dann auch so da.

**Agenten beim Bauen:** Ich baue selbst. Höchstens ein unabhängiger Prüfer am Ende einer Phase, insgesamt unter fünf.

---

## 11. Was ich bewusst NICHT bauen würde

- **KI-generierte Menschen, Testimonials oder Ergebnisse.** Das wäre irreführend (UWG), kennzeichnungspflichtig (AI Act) und das Gegenteil der Website, auf der jeder Beweis ein echter Screenshot ist.
- **Massen-SEO-Seiten** („Trainingsplan für [Stadt]“ × 200): Google straft das ab, und es beschädigt die Domain.
- **Automatisches Anschreiben fremder Menschen** (Kaltakquise per DM oder Mail): Massenwerbung ohne Einwilligung ist nach UWG Art. 3 lit. o unlauter, und Instagram sperrt solche Konten.
- **Rabatte, Gutscheine oder Preisänderungen durch Agenten.** Angebote sind Daten aus dem Code; ändern kannst nur du.
- **Gekaufte Follower und Bewertungen.** TikTok-Auto-Posting erst nach einem Audit.
- **Werbung ausserhalb der Deutschschweiz am Anfang.** App, Preise und Rechtstexte sind schweizerisch. Deutschland und Österreich bringen das strengere Einwilligungsrecht mit. Später, wenn es trägt.

---

## 12. Entscheidungen — die Empfehlung gilt, wenn du nichts anderes sagst

| Nr. | Frage | Empfehlung | Warum |
|---|---|---|---|
| **A1** | Zielgrösse | Deckungsbeitrag maximieren, Rückzahlfrist ≤ 90 Tage | ROAS allein führt zu „fast nichts ausgeben“ (Abschnitt 0) |
| **A2** | Startbudget Werbung | **0 CHF bis Phase 4**, dann 300 CHF/Monat als Experiment | Die Messung muss stehen und die Probezeit sperren, bevor Geld fliesst |
| **A3** | Autonomie am Start | Alle Rollen Stufe 1 (Vorschlagen); Aufstieg nach Bilanz | Vertrauen entsteht an echten Vorschlägen, nicht am Plan |
| **A4** | Kanäle zuerst | SEO, Instagram organisch, Empfehlungen/Runclubs → dann Google Suche → dann Meta. TikTok von Hand | Organisch kostet nur Modell-Cents; die Rechnung (Abschnitt 2) spricht gegen breite Werbung |
| **A5** | Einwilligung | Kein Banner; Häkchen nur für Anzeigen-Besucher bei der Registrierung | Passt zu M7 und erfüllt Googles Richtlinie |
| **A6** | Reinvestitionsquote | 70 % des Rohertrags aus geworbenen Abos | Das Marketing wächst aus eigener Kraft, 30 % bleiben dir |
| **A7** | Region | Deutschschweiz | Siehe Abschnitt 11 |
| **A8** | Modelle | Flash für Routine, Sonnet 5 für Texte nach aussen und den CMO | Siehe Abschnitt 9 |
| **A9** | Freigaben | `/admin/marketing` und Telegram-Knöpfe, Schweigen = Nein nach 48 h | Freigaben vom Handy in Sekunden; nichts geschieht aus Versehen |

---

## 13. Was nur du tun kannst (Phase 0, Anleitungen folgen einzeln mit Klickpfad, Wert und Prüfung)

1. **Probezeit-Schalter** `COACH_PROBEZEIT_AKTIV=1` (vor der ersten bezahlten Anzeige)
2. **Strava:** Review beantragen (sonst ist bei 10 Athleten Schluss)
3. **Google Ads:** Konto anlegen, Zahlungsmittel hinterlegen, **Kontobudget als Deckel** setzen
4. **Meta:** Business-Portfolio, Werbekonto, Ausgabenlimit, Instagram als Profi-Konto verknüpfen
5. **Google Cloud:** Zugang für Ads-API und Search Console freigeben (einmalig anmelden; die Tokens landen im Tresor)
6. **GitHub:** Schlüssel nur für Inhalte dieses Repos
7. **Modell-Gesamtbudget** anheben, sobald die ersten Abos laufen (die Kapazitäts-Kopplung zeigt, wann)

Zahlungsdaten und Passwörter gibst du immer selbst ein. Ich führe dich hin und prüfe danach, ob alles greift.

---

## Quellen

- Agenten-Architektur und Paid-Media-Autonomie: [digitalapplied.com](https://www.digitalapplied.com/blog/agentic-marketing-2026-ai-runs-campaign-humans-set-strategy), [cdp.com](https://cdp.com/articles/ai-marketing-agents-guide/)
- Fehlschläge und Leitplanken: [SaaStr, 20 Agenten](https://www.saastr.com/a-great-year-with-our-20-ai-agents-but-a-rough-week), [Improvado, Spend Controls](https://improvado.io/blog/ai-agent-spend-controls), [Freigabe-Lücke](https://www.influencers-time.com/ai-ad-budgeting-agents-closing-the-human-approval-gap/)
- Google Ads API Zugang 2026: [ppc.land](https://ppc.land/google-drops-developer-tokens-from-ads-api-access-decisions/), [Google Access Levels](https://developers.google.com/google-ads/api/docs/access-levels?hl=en)
- Meta Marketing API Stufen: [adsuploader.com](https://adsuploader.com/blog/meta-ads-updates-2026)
- Instagram ohne App-Review fürs eigene Konto: [adaptlypost.com](https://adaptlypost.com/blog/instagram-business-content-publish-scope); TikTok ohne Audit nur privat: [TikTok Content Sharing Guidelines](https://developers.tiktok.com/doc/content-sharing-guidelines)
- Lernphase und Ersatzereignisse: [appmasters.com](https://appmasters.com/health-app-meta-ads-low-budget/)
- Benchmarks Abo-Apps: [Adapty Health & Fitness](https://adapty.io/blog/health-fitness-app-subscription-benchmarks/); Klickpreise: [webtonic.io](https://www.webtonic.io/blog/fitness-google-ads-statistics), [eminence.ch](https://eminence.ch/en/faq-item/ads-sea-campaigns/)
- Google-Einwilligung Schweiz: [Usercentrics](https://usercentrics.com/resources/google-consent-requirements-switzerland/), [Google Support](https://support.google.com/google-ads/answer/13695607?hl=en); Schweizer Recht Art. 45c FMG: [weka.ch](https://www.weka.ch/themen/datenschutz-und-it-recht/datenschutz-umsetzen/article/tracking-tracking-tools-in-onlineauftritten/)
- KI-Kennzeichnung AI Act Art. 50: [Lewis Silkin](https://www.lewissilkin.com/insights/2026/07/31/the-new-ai-labelling-rules-for-deployers-in-the-advertising-supply-chain)
- Scaled Content Abuse: [ppc.land](https://ppc.land/scaled-content-abuse/)
