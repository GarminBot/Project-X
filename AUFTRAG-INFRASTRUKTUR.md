# Auftrag: Infrastruktur — Mail, Zahlungen, Betriebssicherheit

**Stand:** 2026-09-05 · **Status:** noch nichts gebaut. Phase 0 (Entscheidungen) offen.

**Ziel in einem Satz:** Aus einem Prototyp, der auf zwei Gratis-Tarifen läuft und dessen Einladungen und Passwort-Links von Hand weitergereicht werden, einen Betrieb machen, der Fremden zumutbar ist — mit Backups, eigenem Mailversand, Rechtstexten und einer Bezahlschranke.

**Was das NICHT ist:** kein Sicherheits-Neubau. Der grösste Teil der Absicherung steht bereits (Abschnitt 1). Hier geht es um das, was heute fehlt, und um die Reihenfolge, in der es fehlt.

| Phase | Inhalt | Kosten/Monat | Stand |
|---|---|---|---|
| 0 | Entscheidungen (du) | — | offen |
| 1 | Domain + Supabase Pro: Datenverlust ausschliessen | ~27 $ | Domain steht (sniixx.com, 06.09.); **Supabase Pro und die Wiederherstellungsuebung fehlen** |
| 2 | Mailversand: Bestätigung, Reset, Einladung | +0 $ | **Code fertig (06.09.)** — es fehlt nur das Resend-Konto samt DNS, siehe DEPLOYMENT 12e |
| 3 | Beobachtbarkeit: Sentry, Uptime | +0 $ | offen |
| 4 | Rechtstexte: Impressum, Datenschutz, AGB | +0 $ | offen |
| 5 | Bezahlschranke: Stripe, Abo-Zustand, Gates | +20 $ (Vercel Pro) | 🚪 Tor: Phase 4 steht. Vercel Pro ist seit 06.09. da |
| 6 | optional: Vercel-WAF-Regeln, Backup ausserhalb Supabase | +0 $ | offen |

**Arbeitsweise:** Phasen einzeln, nach jedem Block Stopp und Rückmeldung. Migrationen ZUERST gegen Produktion, dann Code (Lektion aus Session 3 und 18). Produktionsdaten nur lesend, ausser wo ausdrücklich anders vermerkt.

---

## 1. Was schon steht — und deshalb hier nicht vorkommt

Am Code geprüft am 05.09.2026, nicht aus dem Gedächtnis:

- **Datenbank-Riegel:** RLS auf allen 25 Tabellen, dazu der Rechte-Entzug für `anon`/`authenticated` inklusive TRUNCATE (Migration `0075`). Der Test `tests/rlsRiegel.test.mjs` baut den Supabase-Zustand selbst nach und enthält die Gegenprobe, dass RLS allein TRUNCATE durchlässt.
- **Zugangsmittel verschlüsselt:** alle OAuth-Tokens AES-256-GCM im Vault (`lib/vault.ts`). Passwort-Reset-Tokens und das Apple-Health-Token nur als SHA-256-Hash.
- **Rate-Limit gegen Passwort-Raten:** `lib/rateLimit.ts`, persistiert in der Datenbank (im Prozessspeicher wäre es auf Vercel wirkungslos), gezählt pro E-Mail (5 Versuche / 15 Min) UND pro IP (20). Ein Wächter-Test hält fest, dass die Drossel VOR dem Supabase-Aufruf steht.
- **Webhooks signiert:** WhatsApp und WHOOP mit HMAC-SHA256 über den rohen Body, Telegram mit Geheimnis im Header (selbstheilend, mit Fingerabdruck gegen Rotation). Strava bleibt unsigniert — das ist Stravas Design, die Zuordnung läuft über `owner_id`.
- **Registrierung geschlossen:** nur mit Einladungscode (`lib/invites.ts`); die offene Supabase-Registrierung ist im Dashboard abgeschaltet, Konten entstehen über die Admin-API.
- **MFA:** vorhanden auf `/profil`.
- **WAF und DDoS:** liefert Vercel schon im Hobby-Tarif mit. Eigene Regeln bräuchten Pro — heute kein Bedarf.

**Daraus folgt:** Der wahrscheinlichste Schaden ist kein Angriff. Er ist ein eigener Fehler ohne Rückweg.

---

## 2. Was belegt ist und den Entwurf bestimmt

1. **Supabase Free hat KEINE Backups.** Nicht kürzere Aufbewahrung — gar keine. Tägliche Backups beginnen beim Pro-Tarif (7 Tage rollend). Free-Projekte pausieren zudem nach einer Woche Inaktivität; das trifft uns wegen des 10-Minuten-Crons nicht, aber es zeigt, wofür der Tarif gedacht ist. **Folge:** Phase 1 kommt vor allem anderen. Ein Teil der Daten ist nicht nachholbar — der Erst-Sync holt 90 Tage, Garmins Tageskennzahlen gibt es nur für HEUTE, und alles von Hand Erfasste (RPE, Empfinden, manuelle Einheiten, Gedächtnis, Chatverlauf) existiert nirgends sonst. Beim Löschen des Kontos am 12.08. wurden genau deshalb 5 Aktivitäten älter als 90 Tage, 9 RPE-Werte, 11 Garmin-Schnappschüsse und 374 Chat-Nachrichten als unwiederbringlich gezählt.
2. **Supabases eingebauter Mailversand macht 2 Mails pro Stunde.** Supabase selbst nennt ihn ausdrücklich nicht produktionstauglich. Mit eigenem SMTP-Anbieter gilt stattdessen dessen Grenze (Supabase setzt dann 30/Stunde als Vorgabe, anpassbar). Seit Juni 2026 können neue Free-Projekte die Mail-Vorlagen ausserdem gar nicht mehr bearbeiten — mit eigenem SMTP schon. **Folge:** Ohne eigenen Anbieter gibt es keine brauchbare Bestätigungsmail, auch nicht auf Pro.
3. **Heute bestätigt niemand seine E-Mail-Adresse.** `lib/supabase/konto.ts` legt Konten mit `email_confirm: true` an. Das ist derzeit richtig — es gibt keinen Versand, und die Einladungsschranke ersetzt die Prüfung. Mit Fremden fällt beides weg: eine falsch getippte Adresse sperrt den Athleten dauerhaft aus (der Reset-Link ginge an eine Adresse, die er nicht liest), und ohne Einladung könnte jeder ein Konto auf eine fremde Adresse anlegen. **Folge:** Die Umstellung dieser einen Zeile ist der Kern von Phase 2.
4. **Der Passwort-Reset ist EIGEN gebaut** (`lib/passwordReset.ts`, eigene Tabelle, Token nur als Hash, eine Stunde gültig, ältere werden beim Neuausstellen entwertet). Der Kommentar im Kopf sagt: es fehlt allein die ZUSTELLUNG. **Folge:** Kein Umbau nötig, nur ein Aufrufer, der das Ergebnis verschickt.
5. **Vercels Hobby-Tarif schliesst kommerzielle Nutzung aus.** **Folge:** Sobald Geld fliesst, ist Pro Pflicht — nicht wegen der Technik, wegen der Nutzungsbedingungen.
6. **Stripe in der Schweiz:** 2.9 % + 0.30 CHF für CH/EWR-Karten, 3.25 % + 0.30 CHF ausserhalb, TWINT 1.9 % + 0.30 CHF. Stripe Billing (Abos, Mahnwesen, Wiederholungsversuche) kostet zusätzlich 0.7 % vom Abo-Umsatz. Keine Grund- oder Einrichtungsgebühr. **Folge:** Bei 10 CHF/Monat gehen rund 0.66 CHF an Stripe.
7. **Ein Athlet kostet uns heute rund 0.70 $ Modellkosten im Monat** (nach dem GLM-Umbau, Session 49: 0.67 $ statt 7.51 $). Die Messung dafür läuft weiter in `lib/budget.ts` und `lib/usage.ts`, auch wenn die Drosselung im August ausgebaut wurde. **Folge:** Die Deckungsrechnung einer Bezahlschranke ist unkritisch — der Engpass ist der Fixanteil (Backups, Hosting), nicht der Verbrauch pro Kopf.

Quellen: Supabase-Backups und -Tarife, Supabase-Mailgrenzen und Änderung der Vorlagen (06/2026), Resend-Tarife, Vercel-Tarife, Stripe Schweiz und Stripe Billing — recherchiert am 05.09.2026.

---

## 3. Entscheidungen — offen

| # | Frage | Optionen | Empfehlung |
|---|---|---|---|
| **D1** | Wer verschickt die Mails? | (a) Resend als eigener SMTP in Supabase — Supabase verschickt die Bestätigung selbst, unser Reset läuft über die Resend-API. (b) Alles über die Resend-API, Supabase-Mails bleiben aus. | **(a).** Die Bestätigung ist Supabases eigener Ablauf; ihn nachzubauen hiesse, den Bestätigungs-Zustand doppelt zu führen. Der Reset bleibt bei uns, weil er gebaut und geprüft ist. |
| **D2** | Domain? | Name + Anbieter | offen — bestimmt Absender-Adresse (`coach@…`) und App-URL |
| **D3** | Bleibt die Einladungsschranke nach der Bezahlschranke? | (a) ja, beide (b) nein, Zahlung ersetzt Einladung | **(a) zunächst.** Sie kostet nichts und begrenzt den Schaden, solange die Rechtstexte jung sind. |
| **D4** | Was ist gratis, was kostet? | z. B. 14 Tage voll, danach Abo · oder: Daten sehen gratis, Coach kostet | offen — bestimmt, wo die Gates greifen |
| **D5** | Preis und Rhythmus | z. B. 10 CHF/Monat, 100 CHF/Jahr | offen |
| **D6** | Zahlungsarten | Karte · Karte + TWINT | **Karte + TWINT.** TWINT ist in der Schweiz billiger (1.9 %) und für viele die naheliegende Wahl. |
| **D7** | Was passiert, wenn ein Abo endet? | (a) Konto ruht: Daten bleiben, Coach und proaktive Nachrichten aus (b) Konto wird nach X Tagen gelöscht | **(a).** Löschen ist unumkehrbar; ruhen lassen kostet fast nichts, weil die Modellkosten der grösste variable Posten sind. |
| **D8** | Wer haftet? Einzelfirma, GmbH, privat? | — | offen — bestimmt Impressum und AGB, gehört vor Phase 5 geklärt |

---

## 4. Phasen

### Phase 1 — Datenverlust ausschliessen (~27 $/Monat)

Zuerst, weil sie als einzige einen Schaden verhindert, der nicht rückgängig zu machen ist.

1. **Domain kaufen** (D2). Sie blockiert gerade drei Dinge gleichzeitig: Mailversand (ohne verifizierte Absender-Domain landet jede Bestätigung im Spam), den Apple-Health-Kurzbefehl und den Auftritt gegenüber Fremden. ~15 CHF im Jahr.
2. **Domain in Vercel eintragen**, `APP_URL` umstellen. Prüfen, was daran hängt: OAuth-Rückwege (Strava, Google, Microsoft, WHOOP, Polar, Suunto), der Strava-Webhook (Registrierung `id=362713` zeigt heute auf `project-x-gamma-five.vercel.app`), Telegrams `setWebhook`, der externe Cron bei cron-job.org, und `lib/appUrl.ts`.
3. **Supabase auf Pro** (25 $). Damit 7 Tage tägliche Backups. PITR (100 $) NICHT — es ist ausdrücklich vom Ausgabendeckel ausgenommen und löst ein Problem, das wir nicht haben.
4. **Wiederherstellung einmal üben**, nicht nur einschalten. Ein Backup, das nie zurückgespielt wurde, ist eine Vermutung. Kleinste sinnvolle Übung: Backup in ein Wegwerf-Projekt einspielen, `npm run db:check` dagegen laufen lassen, Zeilenzahlen je Tabelle vergleichen.

**Fertig, wenn:** die App unter der eigenen Domain läuft, alle Rückwege stimmen, und eine Wiederherstellung nachweislich funktioniert hat.

### Phase 2 — Mailversand (+0 $ bis 3'000 Mails/Monat)

1. **Resend-Konto**, Domain verifizieren (DNS: SPF, DKIM, DMARC). Gratis bis 3'000 Mails/Monat, aber **höchstens 100 pro Tag** — für unsere Grössenordnung reichlich, für einen Massenversand nicht.
2. **Resend als eigener SMTP in Supabase** (D1a). Damit steigt die Auth-Mail-Grenze von 2/Stunde auf 30/Stunde, und die Vorlagen werden wieder bearbeitbar.
3. **`email_confirm: true` in `lib/supabase/konto.ts` umstellen.** Das ist die eigentliche Änderung. Dazu gehört:
   - Der Signup-Ablauf endet nicht mehr mit einer Sitzung, sondern mit „schau in dein Postfach". Heute meldet die Route direkt an (`meldeAn`) und geht weiter zu Schritt 2 (Körperdaten) — dieser Weg muss die Bestätigung überstehen.
   - Ein Konto ohne bestätigte Adresse darf nichts kosten: keine proaktiven Nachrichten, kein Sync. Sonst ist eine erfundene Adresse ein kostenloser Verbrauchszugang.
   - Die Einladung darf erst beim erfolgreichen Anlegen als eingelöst gelten — `gibEinladungZurueck` deckt den Fehlerfall bereits ab.
4. **Passwort-Reset verschicken.** `erzeugeReset(userId)` gibt es; es fehlt eine Route „Passwort vergessen" auf `/login` und ein Versand über die Resend-API. Zwei Regeln dabei: die Antwort ist IMMER dieselbe, egal ob die Adresse existiert (sonst ist das Formular ein Verzeichnis gültiger Konten), und der Versand hängt an derselben Drossel wie der Login (`lib/rateLimit.ts`, neue Regel).
5. **Einladungen per Mail** statt von Hand. Klein, aber es macht `/admin` als Weitergabe-Umweg überflüssig.

**Fertig, wenn:** eine echte Registrierung auf eine echte Adresse eine Bestätigung erzeugt, ein Reset-Link ankommt und funktioniert, und ein unbestätigtes Konto nachweislich keine Modellkosten auslöst.

### Phase 3 — Beobachtbarkeit (+0 $)

Heute merkt man einen 500er in Produktion nur, wenn sich ein Athlet beschwert — Vercels Logs sind von hier aus nicht einsehbar, und genau das hat in diesem Projekt schon mehrfach Tage gekostet (die Cron-Ausfälle, der Kalender-Ausfall vom 13.–25.08.).

1. **Sentry** (Gratis-Tarif: 5'000 Fehler/Monat). Wichtig: die Rückverfolgung darf keine Gesundheitsdaten mitschicken — Athletenkontext, Chat-Inhalte und Zykluswerte gehören gefiltert. Art. 9 gilt auch für ein Fehlerprotokoll.
2. **Uptime-Prüfung** auf `/api/cron/activity-check` (der Dienst bei cron-job.org kann das mit derselben Benachrichtigung, die es schon gibt).
3. Prüfen, was `/admin` bereits abdeckt — die Karte „Läuft es?" und die Sync-Spuren decken den Hintergrund-Takt schon ab.

### Phase 4 — Rechtstexte (+0 $, aber deine Zeit)

Bei Gesundheitsdaten (Art. 9 DSGVO, revDSG) keine Formalie. Braucht Angaben, die nur du hast (D8).

- **Impressum:** verantwortliche Person, Adresse, Kontakt.
- **Datenschutzerklärung:** welche Daten, woher (Garmin, Strava, Apple Health, Polar, …), wohin (Vercel, Supabase, OpenRouter/DeepInfra, Anthropic, Resend, Stripe), wie lange, Rechte des Athleten. Der Datenexport ist gebaut (`lib/kontoExport.ts`), die Löschung auch — beides gehört in den Text.
- **AGB:** was der Coach ist und was nicht. Der wichtigste Satz: **keine medizinische Beratung.** Das Framework hat diese Grenze an mehreren Stellen im Code (RED-S, OTS wird nie diagnostiziert, keine personalisierte Supplement-Dosierung) — sie gehört auch in den Vertrag.
- **Auftragsverarbeitung:** Vercel, Supabase, OpenRouter und Resend sind Auftragsverarbeiter; die Verträge dazu liegen bei den Anbietern bereit und müssen abgeschlossen werden.

### Phase 5 — Bezahlschranke (+20 $ Vercel Pro)

🚪 **Tor:** erst wenn Phase 4 steht. Eine Zahlung ohne AGB ist rechtlich angreifbar, unabhängig davon, wie sauber der Code ist.

1. **Vercel auf Pro** (kommerzielle Nutzung, siehe 2.5).
2. **Stripe-Konto**, Produkt und Preis (D5), TWINT freischalten (D6).
3. **Abo-Zustand in der Datenbank.** Neue Spalten auf `athlete_profiles` (Migration): Kundennummer bei Stripe, Zustand, Ende des bezahlten Zeitraums, Ende der Testphase. Die Wahrheit über den Zustand liegt bei Stripe; unsere Spalte ist eine Kopie fürs schnelle Lesen — deshalb muss sie über einen Webhook gepflegt werden und nicht über einen Erfolgs-Rücksprung im Browser (der geht verloren, sobald jemand den Tab schliesst).
4. **Stripe-Webhook** mit Signaturprüfung. Das Muster steht: `lib/whoopWebhook.ts` prüft HMAC über den ROHEN Body und weist Ungültiges mit 401 ab, samt Replay-Schutz. Der Pfad gehört in `PUBLIC_PREFIXES` (eigene Auth, kein Cookie) — dieselbe Ausnahme wie bei den Cron-Routen.
5. **Die Gates.** Hier ist die Reihenfolge entscheidend, damit nichts still ausfällt:
   - **Nicht sperren:** `/api/cron/`, `/api/internal/`, alle Webhooks, der Apple-Health-Ingest. Sonst reisst der Datenfluss ab, und der Athlet verliert Daten, während er über die Zahlung nachdenkt.
   - **Sperren:** Chat, proaktive Nachrichten, Plan-Neuerstellung — alles, was Modellkosten auslöst. Der Ort dafür ist nicht der Proxy, sondern `darfProaktiv` (schon vorhanden, prüft heute das Budget) und die zwei Chat-Pfade.
   - **Lesbar lassen:** Dashboard, Analyse, Plan, Export. Ein ruhendes Konto (D7a) darf seine eigenen Daten sehen und mitnehmen.
6. **Kundenportal von Stripe** statt eigener Kündigungsoberfläche — es deckt Zahlungsmittel, Rechnungen und Kündigung ab und ist Teil des Abos.

### Phase 6 — optional

- Vercel-WAF-Regeln (Länderfilter, Ratenbegrenzung auf `/login`), sobald es einen Anlass gibt.
- Ein zweiter Backup-Weg ausserhalb von Supabase (`npm run db:umzug` kann bereits vollständig kopieren) — gegen den Fall, dass das Konto selbst das Problem ist.

---

## 5. Kosten

**Heute sinnvoll (Phase 1–4):** rund **27 $/Monat** — Supabase Pro 25 $, Domain ~1.50 $. Resend und Sentry im Gratis-Tarif.

**Mit Bezahlschranke (Phase 5):** rund **47 $/Monat** fix, dazu 2.9 % + 0.30 CHF je Kartenzahlung (TWINT 1.9 %) plus 0.7 % Billing-Gebühr.

Bei zehn Athleten à 10 CHF: ~100 CHF Einnahmen, davon ~7 CHF an Stripe, ~38 CHF Fixkosten, ~7 CHF Modellkosten (0.70 $ je Athlet) — bleiben rund 48 CHF. Die Rechnung trägt also ab etwa **sechs zahlenden Athleten**.

**Nicht kaufen:** Supabase PITR (100 $, löst ein Problem, das wir nicht haben), Cloudflare davor (Vercel macht das), ein Security-Audit für den Freundeskreis.

---

## 6. Was diese Arbeit NICHT anfassen darf

- **Den Hintergrund-Takt.** Der 10-Minuten-Cron, die Webhooks und die Nachhol-Läufe sind die Grundlage jeder proaktiven Nachricht. Eine neue Schranke im Proxy oder in `requireExistingUser` kann sie stillschweigend abschalten — genau das ist in Session 14 passiert, als der Proxy die Cron-Routen monatelang auf `/login` umgeleitet hat.
- **Bestehende Konten.** Eine E-Mail-Bestätigungspflicht darf die vier laufenden Konten nicht aussperren; sie gelten als bestätigt.
- **Die Löschung und den Export.** `deleteUserCompletely` und `lib/kontoExport.ts` bleiben unabhängig vom Abo-Zustand erreichbar.
