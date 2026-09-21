# Integrationen — Ist-Stand, die zehn Einzelanbindungen, und die Terra-Frage

Stand 31.08.2026. Grundlage: Abgleich gegen athletedata.health/integrations, Prüfung
am Code, Messungen gegen die Produktions-Datenbank, Live-Prüfungen gegen die
Endpunkte der Anbieter, und eine Recherche mit anschliessender adversarischer
Gegenprüfung (12 Agenten, 3 Skeptiker — alle drei mit dem Urteil "hält nicht",
sieben ihrer Einwände hier eingearbeitet).

## Das Wichtigste zuerst

**Der Hub-Weg über Apple Health trägt nicht, und das ist gemessen statt vermutet.**
In drei Wochen Produktion hat Apple Health **fünf Zeilen** geliefert, davon drei mit
nichts als einem Gewicht. **Null Schlafzeilen** — Garmin hat im selben Zeitraum 130.
Der letzte Eingang stand auf `ohne werte`. Wer die zehn Anbieter über Apple Health
anbinden will, verlässt sich auf einen Kanal, der in dieser Installation
nachweislich nicht liefert.

**Von den zehn gewünschten Anbietern sind drei nachweislich unmöglich, zwei
rechtlich nicht vertretbar, und fünf über einen sanktionierten Weg billiger zu
haben als über eine Eigenanbindung.** Details unten, jeder Befund mit Beleg.

**Terra ist unter dem heutigen Anbieterkreis bei keiner Nutzerzahl wirtschaftlich.**
Die Nutzerzahl ist die falsche Entscheidungsgrösse — die Begründung steht in
Abschnitt 3 und ist durchgerechnet.

## 1. Was wir heute haben

| Kategorie | Anbieter |
|---|---|
| Eigener Sync | Strava, Garmin, WHOOP, Oura, Polar, Suunto |
| Eingehender Endpunkt | Apple Health (liefert real fast nichts, s.o.) |
| Kalender | Google, Microsoft, Apple/CalDAV, ICS-Abo |
| Messenger | Telegram |

Gemessen in Produktion (4 Konten): 414 Garmin-Aktivitäten, 391 Strava, 3 manuell.
Gesundheitsdaten: 296 Garmin, 5 Apple Health, 3 manuell. Mahlzeiten: 12 Cronometer
(über Apple Health), 3 Foto, 1 Chat.

## 2. Die zehn einzeln — mit Belegen

### Nachweislich unmöglich

**Peloton.** Der Login-Endpunkt ist abgeschaltet: `api.onepeloton.com/auth/login`
antwortet mit **HTTP 403 "Endpoint no longer accepting requests"**, unabhängig von
Headern (live gemessen am 31.08.2026). Das ist keine Bot-Erkennung, sondern eine
Abschaltung. Der Ersatz ist ein Auth0-Mandant mit nicht-öffentlicher Client-ID; der
einzige dokumentierte Weg wäre ein Bearer-Token, den der Athlet alle ~48 Stunden von
Hand aus den Browser-Entwicklerwerkzeugen kopiert.
**Stattdessen:** seit März 2026 gibt es einen **offiziellen Peloton→Garmin-Sync** mit
Distanz, Dauer, Puls samt Zonenverteilung, Trittfrequenz, Leistung, Trainingseffekt
und Belastung. Dazu Peloton→Strava seit Jahren. Beide Ziele lesen wir bereits, Strava
sogar per Webhook. Der Athlet klickt einmal in seinem Peloton-Konto — das ist mehr
Datentiefe als jede Eigenanbindung liefern könnte.

**MyFitnessPal.** Serverseitig blockiert, gemessen: ein Server-Request auf die
Tagebuchseite antwortet mit **HTTP 403 und `Cf-Mitigated: challenge`** — Cloudflare
stellt aktiv eine Prüfung. Das Partner-API ist privat und nimmt niemanden auf. MFPs
Nutzungsbedingungen verbieten **ausdrücklich**, CAPTCHA, IP-Blocking oder
Authentifizierung zu umgehen; das wäre ein benannter Verstoss, kein Graubereich.
**Stattdessen:** kostenloser DSGVO-Export als CSV, den der Athlet hochladen kann.
Der Anwendungsfall Nährwerte ist über Cronometer aber bereits abgedeckt.

**Flo.** Kein API, keine Bibliothek, nicht einmal eine veraltete Endpunkt-Doku. Flo
hat den Apple-Health-Sync **selbst entfernt** und schreibt Menstruationsdaten
ausdrücklich nicht mehr dorthin. Die Nutzungsbedingungen (7.2.7) verbieten, die App
zu nutzen, um Daten für ein konkurrierendes oder verwertbares Produkt zu sammeln.

### Rechtlich heikel — zwei davon trotzdem gebaut

*Die Überschrift hiess in der ersten Fassung „Rechtlich nicht vertretbar". Das war
eine Bewertung, keine Feststellung, und sie hat die Entscheidung vorweggenommen, die
dem Betreiber zusteht. Die Befunde darunter bleiben unverändert gültig; was sich
geändert hat, ist die Trennung zwischen dem, was belegt ist, und dem, was daraus
folgt.*

**Zwift.** *(Am 31.08.2026 gebaut — auf ausdrückliche Entscheidung des Betreibers,
nach Vorlage der Befunde unten. Siehe `web/lib/zwift.ts`.)*

Der inoffizielle Weg lebt: der Keycloak-Realm nimmt den Password-Grant an, live
geprobt am 31.08.2026 mit erfundenen Zugangsdaten. Eine gültige `client_id` gibt
`400 invalid_grant`, eine erfundene `401 invalid_client` — Client und Grant sind also
in Ordnung, nur die Zugangsdaten waren falsch. Der Aktivitäts-Endpunkt hat acht Jahre
gehalten (derselbe Pfad in einem Client von 2018 und einem von 2026).

**Zwei Aussagen in der ersten Fassung dieses Absatzes waren falsch und sind hiermit
korrigiert:**

- „Der Zugewinn wäre die Zwift-Kennzeichnung" — die gibt es längst. Strava bildet
  `VirtualRide` auf „Rad" ab (`lib/strava.ts:103`), und der Titel trägt „Zwift - …".
- „…und die Leistungskurve" — **die Zwift-API hat keine.** Die Vergleichstabelle des
  Bibliotheks-Autors führt „Critical-power curve" für die API ausdrücklich als ❌.
  Ebenso fehlt Normalized Power; die rechnet Strava, und wir speichern sie bereits.

**Was der offizielle Weg wirklich liefert:** Zwift lädt dieselbe FIT-Datei automatisch
zu Strava *und* zu Garmin Connect hoch. Runden, Streams und Zonen gehen also nicht
verloren. An echten Produktionsdaten gemessen: **42 von 42 Indoor-Paaren** korrekt
zusammengeführt, Distanzabweichung 0,0 %, mit `device_watts=true`, Normalized Power,
Maximalwatt und Ø-Puls.

**Netto neue Felder gegenüber Strava/Garmin: eines** — `profileFtp`, die zum
Fahrzeitpunkt gültige FTP. Das ist ein echtes Loch, aber kein Zwift-spezifisches:
`activityLoad` skaliert *jede* Einheit gegen die heutige Schwelle. An allen vier
Produktionskonten gemessen verschiebt eine Schwellenänderung von 5 % die Trainingslast
von 60 Tagen um ∓10 %. Eine Schwellen-Historie löst das für alle Quellen; sie ist
offen.

**Rechtslage, präziser als in der ersten Fassung:** für Athleten in der Schweiz, dem
UK und dem EWR gilt eine **andere** ToS („Terms of Service for Users in Europe").
Die Emulations-Klausel ist dort wortgleich — Anwendungen, die ohne vorherige
schriftliche Genehmigung mit der Plattform sprechen, sind untersagt. Die Sperrklausel
ist aber deutlich milder: „materially or repeatedly" statt „sole discretion, for any
reason", höchstens 90 Tage Untersuchung, und **keine Abo-Belastung während der
Sperre**. Es gibt einen dokumentierten Weg zur Genehmigung im Einzelfall:
`five-o@zwift.com`, laut Zwifts eigener ToS-FAQ fallweise erteilt. Ein dokumentierter
Bann wegen eines *lesenden* Drittanbieter-Clients war nicht auffindbar; der eine gut
belegte Sperrfall (2022) betraf die Veröffentlichung eines Exploits und wurde binnen
Stunden zurückgenommen.

Die Asymmetrie bleibt und steht so auch im Kopf des Moduls: **eine Sperre trifft nicht
den Betreiber, sondern den Athleten in seinem bezahlten Konto.**

**Eight Sleep.** Technisch der stabilste inoffizielle Weg der Gruppe — mit einem
Haken, der ihn schlechter macht als Garmin: **es gibt keinen Refresh-Token.** Die
Referenz-Implementierung meldet sich bei Ablauf schlicht neu mit Passwort an. Das
Klartext-Passwort müsste also **dauerhaft** gespeichert werden, nicht nur einmalig
beim Verbinden wie bei Garmin.
Das trägt unser Vault nicht: `lib/vault.ts` nutzt **einen globalen Schlüssel** aus
`ENCRYPTION_KEY`, und das Format `base64(iv).base64(tag).base64(ciphertext)` enthält
**keine Schlüssel-ID** — es gibt also keinen Rotationspfad. Ein Leak des Schlüssels
wäre damit eine Credential-Stuffing-Exposition über fremde Konten hinweg, plus
Meldepflicht nach Art. 33.
**Stattdessen:** Eight Sleep exportiert Schlafphasen, HRV, Puls und Atemfrequenz
nativ nach Apple Health — genau die Felder, die `health_metrics` und `sleep_detail`
bereits führen. Für iPhone-Athleten ist Eight Sleep damit heute schon angebunden.

### Über einen sanktionierten Weg besser zu haben

**Zepp / Amazfit.** Synct offiziell nach Apple Health (Puls, Schlaf, SpO2) und nach
Strava (**ohne** Puls, laut Stravas eigener Hilfeseite). Der inoffizielle Weg
funktioniert heute (live geprüft), ist aber der wackligste: AES-verschlüsselter Login
mit fest verdrahtetem Schlüssel, **drei Monate Ausfall 2025/26**, Projekt seit Februar
2026 ruhig, SSL-Pinning in der App. Rotiert Huami den Schlüssel, braucht der nächste
Fix APK-Entpacken plus mitmproxy.

**Rouvy.** Der inoffizielle Weg spricht kein API an, sondern das **interne
Transportformat des Web-Frontends** (turbo-stream, ein React-Router-
Implementierungsdetail). Der Autor musste dafür einen 39-KB-Decoder schreiben; die
Bibliothek hat 2 Sterne und nennt sich selbst Alpha. Und selbst wenn alles läuft:
**weder Puls noch Durchschnittswatt** je Aktivität — genau die Felder, die eine
Trainingsanalyse braucht. Rouvy synct offiziell zu Strava, Garmin Connect und
TrainingPeaks. Der bessere Weg wäre eine E-Mail an Rouvy: bei intervals.icu kam die
Integration im Februar 2025 genau so zustande.

**Clue.** Schreibt Periode und Flussstärke offiziell nach Apple Health (Clues eigener
Support-Artikel). Der direkte Weg scheidet aus: Certificate Pinning, Doku von 2021,
und man müsste die Anti-Manipulations-Massnahmen einer Zyklus-App aushebeln.
**Aber der Apple-Health-Weg ist NICHT "klein":** Cycle Tracking ist bei Health Auto
Export ein eigener `datatype`, keine Metrik — es braucht also eine **dritte**
Automatisierung und einen dritten Deep-Link (`lib/healthAutoExportLink.ts:10` sagt
das selbst: "eine Automatisierung hat GENAU EINEN datatype"). Dazu fällt ein
Cycle-Payload heute durch `istAppleHealthPayload` (verlangt `data.metrics` oder
`data.workouts`) und landet im Legacy-Pfad → **HTTP 400**. Und die Werte sind
kategorial (`none/light/medium/heavy`), der ganze Ingest-Pfad rechnet numerisch.
Realistisch eine Sitzung plus Migration, nicht "klein".

### Der eine echte Gewinn

**TrainerRoad.** Bietet einen **offiziellen ICS-Kalender-Feed** unter
`trainerroad.com/profile/calendar-sync` — eine geheime, unauthentifizierte URL, die
der Athlet selbst erzeugt. Serverseitig ein HTTP-GET, und wir haben den Empfänger
bereits (`lib/calendar/icsFeed.ts`). **ToS-Risiko null** — der Feed ist ein von
TrainerRoad selbst bereitgestelltes Mittel.
Was das liefert, liefert keine andere Quelle: den **geplanten Fremdplan**. Genau
dafür gibt es seit Session 46 die Regel "übernommenen Fremdplan sanft weiterführen".
Absolvierte Einheiten kommen ohnehin über Strava oder Garmin.
Der API-Weg dagegen ist tot: das einzige gepflegte Projekt verlangt, dass der Nutzer
den Cookie `SharedTrainerRoadAuth` von Hand aus den Entwicklerwerkzeugen kopiert.

**Achtung beim Bau:** der Kalenderpfad schreibt nach `calendar_events` mit
`KALENDER_FENSTER_TAGE = 21`, hinter den Freigaben `readEnabled`/`includeTitles`
(beide standardmässig AUS). Geplante Fremdeinheiten landeten dort als "belegte Zeit",
nicht als Plan. Damit daraus ein Fremdplan wird, müssten sie nach `planned_workouts`
— und das kollidiert mit `replacePlannedWorkouts` und dem `pinned`-Mechanismus, der
in Produktion schon einmal 17 von 20 Zeilen eingefroren hat. Das ist eine
Architekturentscheidung, keine Kleinigkeit.

**MyWhoosh.** *(Am 31.08.2026 gebaut, siehe `web/lib/mywhoosh.ts`.)*
Zwei unabhängige Reimplementierungen stimmen in Host, Pfaden und Antwortform überein —
die beste Belegdichte der ganzen Gruppe. **Der Haken, der die Bauweise bestimmt:** der
Login gibt ein `RefreshToken` zurück, aber **nirgends ist ein Endpunkt dokumentiert
oder implementiert, um es einzulösen**; beide Bibliotheken melden sich statt dessen mit
Passwort neu an. Das tun wir ausdrücklich nicht — es wäre ein dauerhaft gespeichertes
Passwort, genau der Ausschlussgrund, an dem Eight Sleep gescheitert ist. Folge: läuft
das Token ab, verbindet der Athlet einmal neu. Die Lebensdauer steht im JWT (`exp`) und
wird beim Verbinden **gelesen**, nicht geschätzt.
Nutzen gegenüber Strava: gemessen an denselben Kriterien wie bei Zwift praktisch keiner
— ausser der unbeschädigten Rundenstruktur (Strava verstümmelt bei MyWhoosh-Uploads
laut einem gelösten intervals.icu-Fall die Runden). Runden lesen wir allerdings ohnehin
nicht.

Der ursprüngliche Befund im Wortlaut: technisch der sauberste inoffizielle Weg: echtes versioniertes REST
(`/v2/...`), Bearer-Token mit Refresh, kein Captcha, FIT-Download über vorsignierte
S3-URL, Bibliothek zwei Tage vor der Recherche gepusht. ToS am mildesten der Gruppe.
Warnzeichen im Code selbst: ein Kommentar "handle new API structure", eine Schleife,
die mehrere Payload-Varianten durchprobiert, und ein durchnummerierter Host
`service14`. Trägerschaft: ein Autor, ein Stern.
**MyWhoosh ist der einzige der zehn ohne bezahlten Ausweg** — Terra führt ihn nicht,
und Garmin hat MyWhoosh eine Partnerschaft ausdrücklich verweigert.

### Übersicht

| Anbieter | Eigene Anbindung | Bester Weg | ToS/Recht |
|---|---|---|---|
| TrainerRoad | **ja, ICS-Feed** | offizieller ICS | ohne Risiko |
| MyWhoosh | **gebaut** (31.08.2026) | Strava; kein Refresh, Ablauf = neu verbinden | mittel |
| Clue | über Apple Health | 3. Automatisierung + Migration | Art. 9 |
| Zepp | **über Google Health** (21.09.2026, Android) / Apple Health (iPhone) | Google-Health-App mit Health Connect; der Strava-Weg hat keinen Puls | ohne Risiko |
| Fitbit / Pixel Watch | **gebaut** (21.09.2026, `lib/googleHealth.ts`) | Google Health API (Nachfolgerin der Fitbit Web API, die im September 2026 abgeschaltet wird) | Google-Verifizierung (CASA) ab 100 Nutzern |
| Eight Sleep | **nein** (Vault) | Apple Health | – |
| Peloton | **unmöglich** (403) | Peloton→Garmin (offiziell) | ohne Risiko |
| Wahoo | **gebaut** (31.08.2026) | Strava/Garmin (offiziell) — die Anbindung ergänzt Normalized Power | Freigabe nötig (developers.wahooligan.com, Review-Prozess) |
| Zwift | **gebaut** (31.08.2026) | Strava (offiziell) — die Anbindung ergänzt nur `profileFtp` | ToS: Genehmigung nötig (five-o@zwift.com) |
| Rouvy | abgeraten | Strava / Anfrage an Rouvy | hoch |
| MyFitnessPal | **unmöglich** (Cloudflare) | CSV-Upload | **verboten** |
| Flo | **existiert nicht** | – | hoch + Art. 9 |

## 3. Terra: die Zahlen und die richtige Entscheidungsgrösse

### Belegt

| Posten | Wert |
|---|---|
| Quick Start, jährlich | 399 USD/Mt (4'788 USD/Jahr) |
| Quick Start, monatlich | 499 USD/Mt |
| Enthalten | 100'000 Credits/Mt, kein Übertrag |
| Preis je aktiver **Datenquelle** | 200 Credits/Mt → 500 Quellen inklusive |
| Events | erste 400 je Quelle frei, danach 0.5 Credits |
| Über Kontingent | 0.005 USD/Credit (ab 1 Mio: 0.003) |
| Planned Workouts (Uhr-Push) | **+99 USD/Mt**, nicht im Grundpreis |
| Gratis-Tarif / Sandbox | **existiert nicht**, nur 30 Tage Geld-zurück |

Der entscheidende Punkt: eine "active authentication" ist eine **Datenquelle, kein
Nutzer**. Ein Athlet mit Garmin + Strava + Apple Health zählt dreifach. Und die
Abrechnung endet erst mit aktiver Deauthentifizierung — eine verwaiste Verbindung
eines inaktiven Testers kostet weiter.

### Die Kurve fällt nicht

Bei 3 Quellen je Athlet:

| Athleten | Terra je Athlet/Mt |
|---|---|
| 4 (heute) | 99.75 USD |
| 10 | 39.90 USD |
| 50 | 7.98 USD |
| 100 | 3.99 USD |
| **166.7** | **2.394 USD ← Minimum** |
| 300 | 2.66 USD |
| 1000 | 2.90 USD |
| →∞ | 3.00 USD (Asymptote) |

**Die Funktion hat ihr Minimum bei exakt voller Kapazitätsausnutzung und steigt
danach wieder.** Der Preis je Athlet sinkt nie unter 2.394 USD.

### Gegen unsere echten Kosten

Gemessen aus `api_usage`, letzte 30 Tage: **14.72 USD für 4 Konten = 3.68 USD je
Athlet und Monat** (Einzelwerte hochgerechnet 4.18 bis 8.75).

Terra läge damit bei jeder erreichbaren Nutzerzahl bei **40 bis 65 Prozent der
gesamten Betriebskosten je Athlet** — dauerhaft. Es "verschwindet im Rauschen" an
keinem Punkt der Kurve.

### Und es ersetzt nichts

- **Bei Garmin wäre Terra ein Rückschritt.** Terra nutzt Garmins offizielle Health
  API, die laut Terras eigener Doku weder Zeit-in-Zonen noch Kraft-Details liefert.
  Wir holen über den inoffiziellen Weg Body Battery, Training Readiness, VO2max,
  Laktatschwelle, Wettkampfprognosen, Bestleistungen, Schlafphasen, Runden und die
  Selbsteinschätzung von der Uhr. Garmin muss also direkt bleiben — und Garmin ist
  die wartungsintensivste Anbindung des Projekts. Terra nimmt davon **nichts** ab.
- **Terra deckt drei der zehn nicht ab:** MyWhoosh und Eight Sleep fehlen, und Terra
  hat **Peloton im Juni 2026 selbst abgekündigt**. Ein Aggregator verschiebt das
  Bruchrisiko, er beseitigt es nicht — Terra kennzeichnet dieselben Anbieter in der
  eigenen Doku als fragil.
- **Terra kostet selbst Bauaufwand:** Webhook-Empfänger, Auth-Widget im
  Verbindungsfluss, Mapping in `activities`/`health_metrics`/`sleep_detail`,
  Einhängen in vier Quellenlisten, Deauth-Prozess (bei Terra Kostenkontrolle, nicht
  Komfort), AVV-Prüfung. Realistisch 2–4 Sitzungen.

### Die Antwort

**Die Nutzerzahl gehört ganz aus der Entscheidungsregel gestrichen.** Terra ist unter
dem heutigen Anbieterkreis bei keiner Nutzerzahl wirtschaftlich, weil es keine
bestehende Wartung ersetzt und für die zehn gefragten Anbieter nichts liefert, was
nicht auf einem sanktionierten Weg erreichbar wäre.

Der einzige tragfähige Auslöser wäre: **es tauchen drei oder mehr gewünschte Anbieter
auf, die Terra hat und die weder über Strava noch Apple Health noch Health Connect
noch einen ICS-Feed erreichbar sind.** Von den zehn erfüllt das keiner.

Wenn es je soweit kommt, vorher schriftlich klären:
1. Braucht es für Garmin, WHOOP, Polar und Suunto eigene Entwickler-Zugangsdaten?
   Terras Marketing und Terras Doku widersprechen sich hier.
2. Welche Garmin-Felder kommen tatsächlich an?
3. **Wie viele Events erzeugt eine Garmin-Authentifizierung pro Monat?** Bei 96
   Updates am Tag wären das 6.20 USD/Monat für eine einzige Quelle statt 1.00.
4. **Ist eine Jahresvorauszahlung innerhalb von 30 Tagen erstattbar?** Terra
   formuliert die Erstattung für den 499er-Startplan.
5. Wie werden die Passwörter der credential-basierten Anbieter gespeichert?
6. Gibt es EU-Datenresidenz? Die Verarbeitung liegt primär in Grossbritannien,
   Transfers in die USA sind im DPA ausdrücklich vorgesehen. Rechtsträger ist eine
   Delaware-Gesellschaft.

### Warum keine Terra-Vorsorge im Code

Der naheliegende Entwurf — eine `data_sources`-Tabelle, die Kanal und Quelle trennt —
**dient heute niemandem**: `connections` hat bereits `unique(userId, provider)`, es
gibt keinen Fall, in dem eine Quelle über zwei Kanäle käme, und jede Verbindung trägt
genau eine Quelle. Das wäre die Attrappe, die dieses Projekt sonst überall vermeidet.

Und die scheinbar billige Alternative ist **aktiv gefährlich**: "der Aggregator
schreibt unter dem Gerätenamen, nicht unter Terra" klingt richtig, erzeugt aber genau
die Doppelzählung, die sie verhindern soll. `lib/analyticsShaping.ts:400` lautet
`if (a.source === b.source || a.date !== b.date) return false` — **zwei Zeilen
derselben Quelle können nie gruppiert werden.** Terra schriebe "Garmin" mit eigener
`externalId`, die direkte Garmin-Verbindung schreibt `garmin-<id>`: zwei
ungruppierbare Zeilen derselben Einheit, doppelt in CTL/ATL/TSB, doppelt in
Wochen-km, zwei Post-Workout-Nachrichten.

Die tatsächliche Vorsorge existiert bereits und heisst **Präfix-Konvention**:
`polar-<id>`, `suunto-<id>`, `garmin-<id>`. Sie ist in `lib/polar.ts:441-446` und
`lib/suunto.ts:477-479` begründet. Ein Aggregator bekäme `terra-<id>` und eine eigene
Quellenkennung — nicht den Gerätenamen.

## 4. Was wirklich fehlt, unabhängig von Terra

Diese drei sind heute schon Mängel und werden mit jeder weiteren Quelle schlimmer:

**a) Es gibt kein Feld "zuletzt hat diese Quelle Daten geliefert."**
`lib/sync.ts:583-587` schreibt für jeden Anbieter ohne eigene Spur pauschal
`{ name: "Abruf", ergebnis: "erfolgreich" }` — **unabhängig davon, ob null Zeilen
zurückkamen**. `merkeSyncSpur` überschreibt bei jedem Lauf, es gibt keine Historie.
`lastSyncedAt` ist der Versuch, nicht die Lieferung (steht so im Repo).
Belegt: der Apple-Kalender "Privat" fiel vom 13.08. bis 25.08. aus — zwölf Tage,
gefunden zufällig beim Fan-out-Test. **Ohne dieses Feld ist keine fragile Anbindung
verantwortbar**, weil ihr Bruch per Konstruktion still wäre.

**b) `LAST_ZEILEN = 500` ist eine Zeilen-, keine Zeitgrenze.**
Gemessen: grösstes Konto 321 Zeilen bei 2 Quellen und 23.7 Zeilen/Woche — also in
etwa 21 Wochen an der Grenze. Bei vier Quellen in zehn. Es gibt eine Warnung
(`lastZeilenWarnung`), aber sie landet in Vercel-Logs, die von hier aus niemand liest.

**c) Die Startzeit fehlt bei allen Quellen ausser Garmin.**
Gemessen: 411 von 414 Garmin-Zeilen tragen `garmin_detail.startZeit`, **Strava null
von 391**. Der AM/PM-Soll-Ist-Abgleich (`lib/plan.ts:826`) funktioniert damit heute
nur für Garmin. Stravas `start_date_local` hat dieselbe naive-lokale Semantik wie
Garmins `startTimeLocal` und wird beim Mappen weggeworfen.
**Wichtig:** WHOOP (`w.start` + Offset), Polar und Apple Health liefern **absolute**
Zeitstempel. Sie in dasselbe Feld zu mischen kippt die AM/PM-Zuordnung lautlos
(`new Date(...).getHours()` ist serverlokal, auf Vercel UTC). Das ist kein Argument
gegen die Startzeit, sondern eines für sauber getrennte Semantik.

## 5. Was der Nutzer selbst tun kann — heute, ohne eine Zeile Code

Grösster Hebel im ganzen Dokument, null Aufwand:

- **Peloton:** im Peloton-Konto unter *Settings → Connected Apps & Devices* Garmin
  verbinden (und/oder *Connected Networks* → Strava). Liefert mehr als jede
  Eigenanbindung könnte. Historie wird nicht übertragen.
- **Zepp/Amazfit:** Apple-Health-Freigabe in der Zepp-App (der Strava-Weg liefert
  **keinen** Puls).
- **Eight Sleep:** Apple-Health-Freigabe in der Eight-Sleep-App.
- **Zwift, MyWhoosh, Rouvy, TrainerRoad:** Strava-Verbindung in der jeweiligen App.
- **TrainerRoad zusätzlich:** die persönliche ICS-URL unter
  `trainerroad.com/profile/calendar-sync` erzeugen.

## 6. Entscheidungen, die nur der Betreiber treffen kann

1. **Zyklusdaten überhaupt?** Wenn ja, braucht es getrennte ausdrückliche
   Einwilligung, Eintrag ins Verarbeitungsverzeichnis (Art. 30) und wahrscheinlich
   eine Folgenabschätzung (Art. 35). Und die härtere Frage: der Athletenkontext geht
   an OpenRouter mit `allow_fallbacks: true` — der Inferenz-Anbieter ist **nicht
   gepinnt** (in Produktion belegt: drei verschiedene Anbieter in einem Lauf).
   Art.-9-Daten gingen damit an einen im Voraus nicht bestimmbaren Satz von
   Drittland-Anbietern. Entweder eine Ausschlussregel im Kontext-Renderer — dann
   speichert man besondere Kategorien ohne Verwendungszweck (Art. 5(1)(c)) — oder
   gar nicht erheben.
2. **Ist ein Passwort-Login gegen einen Dienst akzeptabel, dessen ToS es verbietet?**
   Bei Zwift ist das Verbot ausdrücklich, und die Sperre träfe den Athleten in seinem
   bezahlten Abo.
3. **Gibt es Android-Tester mit einem Gerät, das NUR ins Telefon schreibt?**
   (Samsung Health, Zepp/Amazfit, Fitbit, Huawei, Cronometer.) Nur dann lohnt Health
   Connect — Details in DEPLOYMENT §11b.

## 7. Korrektur: die Android-Lücke ist viel kleiner als hier zuerst behauptet

In der ersten Fassung dieses Dokuments stand, ein Athlet ohne iPhone habe „keinen
einzigen Weg für Schlaf, Ruhepuls und HRV". **Das war falsch.** Die Recherche vom
31.08.2026 hat es widerlegt, und der Beleg steht im eigenen Code: `SYNCERS` in
`lib/sync.ts` führt Strava, WHOOP, Oura, **Garmin**, Polar, Suunto und fünf Kalender —
das sind alles **serverseitige Abrufe**. Sie laufen über OAuth bzw. Login und wissen
gar nicht, welches Telefon der Athlet hat. Ein Garmin-Nutzer auf Android bekommt
Schlaf, Ruhepuls und HRV exakt wie auf dem iPhone.

Apple Health ist die **einzige** gerätegebundene Anbindung — und sie existiert nur,
weil HealthKit keine Web-Schnittstelle hat.

Die echte Lücke betrifft nur Daten, die ausschliesslich im Telefon liegen: Samsung
Health, Zepp/Amazfit, Fitbit/Google Health, Huawei, die Schrittzahl des Telefons und
Cronometer. **Kein einziges der vier Produktionskonten hat ein Gerät in dieser Lücke** —
alle vier haben Garmin.

Eine passende Export-App existiert (*HC Webhook*), ist aber bewusst nicht angebunden:
ihr Format sind Record-Arrays über ein rollendes 48-Stunden-Fenster (Schritte kämen als
Deltas), ihre dokumentierten Ausfälle sind lautlos, und ihre Vorgabe von 08:00/21:00
verpasst das Morgenfenster. Vollständige Begründung und der Weg, der **heute schon
ohne eine Zeile Code** funktioniert (flache Nutzlast über Tasker), in DEPLOYMENT §11b.

## 8. Offene Fragen, ehrlich benannt

- **Kein einziger Anbieter wurde mit echten Zugangsdaten getestet.** Alle
  Live-Prüfungen waren Erreichbarkeits- und Fehlerpfad-Tests (401/403/405).
- **Die Bruchrate inoffizieller Anbindungen** ("alle 12–24 Monate") stammt aus fünf
  Fällen, die alle gefunden wurden, *weil* sie gebrochen sind. Es gibt keinen Nenner.
- **Der Widerspruch bei Terras Gratis-Tarif** (Integrationsseite verspricht einen,
  Preisseite schliesst ihn aus) liess sich nicht auflösen.
