# Auftrag: iOS-Sync-App (HealthKit → AI-Coach)

**Stand:** 2026-09-04 · **Status:** Plan. Nichts gebaut, nichts angelegt — wartet auf die Entscheidungen in Abschnitt 2 und auf die Apple-Mitgliedschaft.

**Ziel in einem Satz:** Eine kleine iOS-App, die auf dem iPhone des Athleten ALLE lesbaren Apple-Health-Daten einsammelt und an unseren Server schickt — beim Öffnen garantiert, im Hintergrund so oft, wie iOS es zulässt — und damit Health Auto Export und den Kurzbefehl ersetzt.

**Was die App NICHT ist:** kein zweiter Coach, kein Chat, kein Dashboard. Sie hat drei Bildschirme (Koppeln, Status, Protokoll) und sonst nichts. Alles Fachliche bleibt auf dem Server; die App ist ein Transportweg. Das hält den Apple-Review klein und die App wartbar von einem Windows-Rechner aus.

| Phase | Inhalt | Braucht Apple-Konto? | Stand |
|---|---|---|---|
| 0 | Voraussetzungen und Entscheidungen (du) | — | offen |
| 1 | Server: Landetabelle, Sync-Endpunkt, Abbildung, Diagnose, Kopplung | nein | offen |
| 2 | App-Gerüst, Kopplung, Vordergrund-Sync, erster Dev-Build auf dein iPhone | ja | offen |
| 3 | Hintergrund: Background Delivery, Aufgaben-Netz, Messung auf dem Gerät | ja | offen |
| 4 | Vollständigkeit: alle Typen, Workouts mit Verlauf, Löschungen, Zyklus nach Einwilligung, Speicher-Entscheid | ja | offen |
| 5 | TestFlight, 90-Tage-Rebuild, Datenschutztext, Anleitung umschreiben | ja | offen |
| 6 | optional: Server-Anstoss per Push, externe Tester, App-Store-Abwägung | ja | 🚪 Tor: Phase 3 hat gezeigt, dass der Hintergrund trägt |

**Arbeitsweise:** Phasen einzeln, nach jedem Block Stopp und Rückmeldung. Höchstens fünf Agenten pro Session, die meisten Phasen ohne. Kleine Commits, jeder für sich revertierbar. Produktionsdaten nur lesend. Der Server-Teil (Phase 1) kann sofort beginnen, sobald die Entscheidungen stehen — er braucht kein Apple-Konto.

---

## 1. Was belegt ist und den Entwurf bestimmt

Recherche vom 04.09.2026 (drei Rechercheure, ein Skeptiker, Quellen in `~/.claude/.../memory/ios-bridge-app-recherche.md`). Nur die Punkte, die eine Entwurfsentscheidung erzwingen:

1. **Gesperrtes iPhone = keine Daten.** Health-Daten liegen in der Schutzklasse „Protected Unless Open": zehn Minuten nach dem Sperren sind sie unlesbar, bis das Gerät das nächste Mal entsperrt wird (Apple Platform Security Guide, 01/2026). HealthKit startet die App für neue Daten erst nach dem Entsperren (Apple-Engineer, Forum 694223). **Folge:** Es gibt keinen Nacht-Sync. Die Nacht kommt beim ersten Entsperren am Morgen. „Alle 5–10 Minuten" ist deshalb nur möglich, solange das Gerät entsperrt ist oder gerade entsperrt wurde.
2. **Weggewischt = tot bis zum nächsten Start.** Wird die App im App-Switcher beendet, setzt iOS ein Flag; kein Hintergrundstart mehr, auch nicht durch HealthKit (Apple DTS, Forum 775325 und 803365). **Folge:** Der Status-Bildschirm muss das erklären, und der Server muss einen abgerissenen Datenfluss sichtbar machen.
3. **Ohne Mac geht es, aber nur über die Cloud.** Expo EAS baut und lädt zu TestFlight hoch, ausdrücklich von Windows (Expo-Doku, 07/2026). Lokale iOS-Builds gehen auf Windows nicht. Gratis-Plan: 15 iOS-Builds pro Monat, Warteschlange zu US-Bürozeiten über eine Stunde. Xcode Cloud braucht für die Einrichtung Xcode, fällt also weg. **Folge:** Native Änderungen sind teuer (20–90 Minuten je Schleife), JavaScript-Änderungen billig (Hot Reload über WLAN). Der Entwurf legt so viel wie möglich in JavaScript und in den Server.
4. **Die Bibliothek hat ein Loch.** `@kingstinct/react-native-healthkit` 14.1.0 (26.08.2026) deckt alles ab — Schlafphasen, Menstruationsfluss, Workouts mit Puls-Statistik, inkrementelle Abfragen mit Anker, Background Delivery. Aber das ausgelieferte Config-Plugin verdrahtet den Hintergrund-Start NICHT in die AppDelegate (nur die `.ts`-Fassung im Paket tut es, Expo lädt die `.js`). Ohne eigenes Plugin läuft der Hintergrund nur, solange die App nie beendet wurde. Der native Hintergrund-Zeitrahmen ist im Swift-Code fest 25 Sekunden, nie gemessen. **Folge:** Eigenes Config-Plugin (Phase 3), und die 25 Sekunden sind die erste Zahl, die auf deinem iPhone gemessen wird.
5. **Flo liefert nichts.** Flo schreibt Periodendaten nicht nach Apple Health (Flo-Hilfe, 20.02.2025), hat den Export Ende 2023 entfernt, hat kein API. Clue, Natural Cycles und Apples Zyklusprotokoll schreiben. **Folge:** Zyklusdaten kommen über die App nur von diesen dreien. Flo bleibt beim Chat-Weg („Periode hat heute angefangen").
6. **Garmin Connect schreibt nur bei geöffneter App**, ohne Ruhepuls, HRV, SpO2, Trainingsstatus (Garmin-FAQ). **Folge:** Der Server-Sync bleibt für Garmin der Hauptweg; Garmin-Samples aus Health werden erkannt (Bundle-ID `com.garmin.connect.mobile`) und nicht doppelt gezählt. Dasselbe für Oura, Polar, WHOOP, Suunto, Strava, sobald direkt verbunden.
7. **TestFlight-Builds laufen nach 90 Tagen ab.** Interne Tester (bis 100, App-Store-Connect-Nutzer) ohne Beta-Review; externe erst nach Review des ersten Builds. **Folge:** Ein Rebuild-Cron gehört zum Betrieb, sonst reisst der Datenfluss bei jedem Tester still ab.
8. **Apple 5.1.3:** Senden an den eigenen Server mit Einwilligung ist nirgends verboten; verboten sind iCloud-Speicherung, Werbung, Weitergabe an Dritte. **Folge:** Zwischenspeicher der App (Outbox, Anker) vom iCloud-Backup ausschliessen, Token im Keychain ohne Synchronisation, Datenschutztext in der App und als URL. Sign in with Apple ist nicht nötig (4.8: eigenes Kopplungs-Token).

---

## 2. Entscheidungen, die du treffen musst (fragen statt wählen)

| # | Frage | Meine Empfehlung | Warum |
|---|---|---|---|
| D1 | **Wie viel roh speichern?** Alles roh, oder Hochfrequenz-Reihen (Puls, Schritte, Energie, Distanz im Tagesverlauf) als Stundenwerte plus Verlauf je Workout? | **Hybrid.** Alles roh AUSSER den vier Hochfrequenz-Typen; die als Stundenwerte (min/avg/max/Summe) und als Verlauf je Workout an der Aktivität. | Eine Apple Watch schreibt grob 1'500–3'000 Puls-Samples pro Tag, plus 3'600 je Trainingsstunde. Roh sind das rund 1 MB pro Tag und Athlet, also ~350 MB pro Jahr — Supabase Free hat 500 MB gesamt. Stundenwerte sind 24 Zeilen am Tag und tragen alles, was die Engines heute lesen. Der Verlauf innerhalb einer Einheit (das, was fehlt) hängt an der Aktivität, nicht in der Tagestabelle. Zahlen sind Schätzungen; Phase 4 misst am echten Konto nach. |
| D2 | **Wo lebt der Code?** Ordner `ios-sync/` im bestehenden Repo, oder eigenes Repo? | **Ordner im Repo**, eigene `package.json`, vom Vercel-Build ausgeschlossen. | Endpunkt-Schema und App müssen zusammen versioniert werden; ein zweites Repo ist genau die Stelle, an der sie auseinanderlaufen. Vercel baut nur `web/`. |
| D3 | **Samples direkt verbundener Anbieter aus Health:** ignorieren oder speichern und nur beim Zusammenführen ausschliessen? | **Speichern, in der Landetabelle markieren, beim Abbilden überspringen.** | Speichern kostet wenig und ist die einzige Diagnose, wenn der direkte Sync einmal ausfällt. Überspringen beim Abbilden verhindert die Doppelzählung, die dieses Projekt bei Garmin/Strava schon einmal hatte. |
| D4 | **Kopplung:** bestehendes Token per QR-Code/Code von `/verbindungen`, oder Login mit E-Mail/Passwort in der App? | **Token per QR-Code.** | Kein Login in der App heisst kein Passwort auf dem Gerät, keine Kontoerstellung, keine Kontolöschungs-Pflicht (5.1.1 v), kleinerer Review. Das Token-Verfahren existiert bereits (SHA-256-Hash in `connections.externalId`). |
| D5 | **Server-Anstoss per stillem Push** (der 10-Minuten-Cron weckt die App), als drittes Netz neben Background Delivery und Aufgaben-Fenster? | **Erst in Phase 6, nach der Messung.** | iOS drosselt stille Pushes (in der Praxis wenige pro Stunde), und sie wirken nicht bei weggewischter App. Ob es nötig ist, zeigt Phase 3. Es braucht zusätzlich einen APNs-Schlüssel und Push-Infrastruktur auf dem Server. |
| D6 | **Ist ein Mac im Haus?** | — | Ändert am Plan nichts Grundsätzliches (der Weg über EAS bleibt), aber mit Mac wären native Schleifen Minuten statt Stunden, und die Hintergrund-Messung hätte Xcode-Logs statt nur das App-Protokoll. |
| D7 | **Welcher ist der zweite Zyklustracker?** | — | Clue schreibt (möglicherweise nur mit Clue+), Natural Cycles schreibt, Apples Protokoll ist die Health-App selbst. Femometer/Ovia: Felder unbelegt. |
| D8 | **Zeitzone der Samples:** Zeitpunkte in UTC speichern und beim Abbilden in die Athleten-Zeitzone drehen (wie heute), oder die Gerätezeitzone mitspeichern? | **Beides:** UTC plus Zeitzonen-Offset des Geräts je Batch. | Ein Schlafende um 23:30 UTC ist lokal der Folgetag — genau die Fehlerklasse, die die Aufwach-Erkennung schon zweimal getroffen hat. Der Offset kostet ein Feld und macht das Abbilden nachprüfbar. |

Ohne D1, D3 und D4 kann Phase 1 nicht beginnen. D2 und D8 sind Empfehlungen, die ich übernehme, wenn du nicht widersprichst.

---

## 3. Architektur

### 3.1 Die App

**Stack:** Expo SDK 54 (React Native 0.81, New Architecture), TypeScript, `@kingstinct/react-native-healthkit` 14.1.0, `expo-background-task`, `expo-secure-store` (Keychain, nicht synchronisierbar), `expo-file-system` für Outbox und Anker (vom Backup ausgeschlossen). Kein Expo Go (natives Modul) — Development Build über EAS. Eigenes Config-Plugin für HealthKit-Entitlements, Background-Delivery-Entitlement, Usage-Descriptions, `ITSAppUsesNonExemptEncryption=NO` und den AppDelegate-Hook `BackgroundDeliveryManager.shared.setupBackgroundObservers()`.

**Drei Bildschirme:**

1. **Koppeln.** QR-Code von `/verbindungen` scannen (oder Code eintippen). Danach Berechtigungs-Dialog für alle Typen, die der Server anfordert. Zyklus-Typen stehen NUR im Dialog, wenn `cycle_consent_at` gesetzt ist — die Liste kommt vom Server, nicht aus der App.
2. **Status.** Letzter Sync (Zeit, Auslöser, Dauer, Anzahl), je Typ-Familie „zuletzt gesehen", Warnungen im Klartext („Die App wurde beendet — Hintergrund-Sync läuft erst wieder, wenn du sie öffnest", „Seit 3 Tagen kein Schlaf gesehen — hat die Health-App Leserecht?"). Knopf „Jetzt synchronisieren". Kurzer Datenschutztext plus Link. Knopf „Entkoppeln" (löscht Token, Anker, Outbox).
3. **Protokoll.** Die letzten 200 Läufe mit Auslöser und Ergebnis. Dasselbe Protokoll geht mit jedem Batch an den Server (siehe 3.3), weil ich ohne Mac keine Xcode-Konsole habe — das Protokoll IST die Diagnose.

**Sync-Lauf (ein Ablauf für alle Auslöser):**

1. Für jeden angeforderten Typ eine Anker-Abfrage (`queryQuantitySamplesWithAnchor` bzw. Category/Workout/Correlation). Der Anker steht pro Typ auf dem Gerät; die Antwort enthält neue UND gelöschte Samples.
2. Hochfrequenz-Typen (D1) werden auf dem Gerät zu Stundenwerten verdichtet; für Workouts wird der Verlauf (Puls, Distanz, Leistung, Trittfrequenz je Zeitscheibe) aus dem Workout-Zeitraum gelesen und an das Workout gehängt.
3. Alles landet in der Outbox (Datei, vom Backup ausgeschlossen), in Batches unter 2 MB (Vercels Grenze für Anfragekörper ist 4.5 MB).
4. Upload Batch für Batch; erst nach der Bestätigung des Servers wird der Anker des Typs fortgeschrieben. Scheitert der Upload, bleibt die Outbox liegen und der nächste Auslöser versucht es erneut. Der Server ist idempotent über die HealthKit-UUID, ein doppelter Upload ist harmlos.
5. Completion-Handler der Background Delivery erst am Ende rufen (sonst stellt HealthKit nach drei Fehlversuchen die Zustellung ein).

**Auslöser (die Antwort auf „alle 5–10 Minuten"):**

| Situation | Was passiert | Wie schnell |
|---|---|---|
| App wird geöffnet | voller Lauf | sofort |
| Gerät entsperrt, Uhr oder eine App schreibt neue Daten | HealthKit weckt die App (Background Delivery, Frequenz `immediate`; Schritte höchstens stündlich, Apple-Deckel) | meist unter einer Minute |
| Gerät war gesperrt, Daten kamen in der Zeit an | beim Entsperren weckt HealthKit die App für die geänderten Typen | Minuten nach dem Entsperren |
| Nichts hat sich geändert, Gerät entsperrt | Aufgaben-Fenster (`expo-background-task`, BGTaskScheduler) als Netz — iOS wählt den Zeitpunkt, frühestens alle 15 Minuten, keine Garantie | unbestimmt |
| Gerät gesperrt | nichts, HealthKit ist unlesbar | bis zum Entsperren |
| App im App-Switcher beendet | nichts, bis der Athlet die App öffnet | — |
| Offline | Outbox wächst, nächster Auslöser lädt nach | — |
| optional (Phase 6): Server schickt stillen Push | weckt die App, iOS drosselt auf wenige pro Stunde | unbestimmt |

Ehrlich gesagt: „Alle 5–10 Minuten" gibt es auf iOS nicht als Zusage. Was es gibt: sofort bei neuen Daten, solange das Gerät entsperrt ist, und sicher beim Öffnen. Genau das leistet auch Health Auto Export.

### 3.2 Der Server

**Neuer Endpunkt** `POST /api/connections/apple-health/sync` (Version im Pfad oder Header, `v1`). Bearer-Token wie heute (derselbe Hash in `connections.externalId`). Der bestehende Ingest-Endpunkt bleibt unverändert für Kurzbefehl und Health Auto Export (Rückfallweg).

Anfrage: `{ app: {version, build, ios}, device: {model, tzOffsetMin}, samples: [...], deleted: [uuid...], protokoll: [...] }`. Antwort: `{ accepted, rejected: [{uuid, grund}], typesWanted: [...], consent: {cycle} }`. **Der Server bestimmt die Typenliste** — so wird die Zyklus-Freigabe serverseitig durchgesetzt und ein neuer Typ braucht kein App-Update.

**Landetabelle** `healthkit_samples` (der Tresor, Projektprinzip „jede Zeile hat eine id"): `userId`, `hkUuid` (unique mit userId — Grundlage für Upsert und Löschung), `family` (quantity/category/workout/correlation), `type` (HealthKit-Identifier), `startAt`/`endAt` (UTC), `value`/`unit` bzw. `categoryValue`, `sourceBundle`, `sourceName`, `device`, `metadata` jsonb, `receivedAt`, `skipReason` (D3: z.B. „garmin-direkt"). RLS wie bei `tagesbloecke` (Migration-Muster `0085`). Dazu `healthkit_series` für die Stundenwerte (D1) und `healthkit_sync_state` (`userId`, `type`, `lastSeenAt`, `count`, `lastRunAt`, `lastTrigger`) — das ist die einzige Diagnose für verweigerte Leserechte, weil Apple eine Verweigerung vor der App verbirgt.

**Abbildung in die bestehenden Tabellen** (dieselben Projektionen wie heute im Ingest, aus `lib/appleHealthPayload.ts` herausgelöst und wiederverwendet):

- Schlaf (Phasen → `sleep_detail`, Dauer, `sleep_end_at`), Ruhepuls, HRV (SDNN), VO2max, Schritte, Gewicht, Atemfrequenz, SpO2, Handgelenktemperatur → `health_metrics`, Quelle „Apple Health", plus Herkunfts-App in einer neuen Spalte, damit die Anzeige „laut Apple Watch" statt nur „laut Apple Health" sagen kann.
- Workouts → `activities` (externalId = HealthKit-UUID, Typ-Abbildung Apple → unsere deutschen Typen), Puls-Statistik, Verlauf in einer jsonb-Spalte am Workout.
- Ernährung (Cronometer, MyFitnessPal, Yazio, erkannt an der Bundle-ID) → `upsertDailyNutrition` mit der echten Quellen-Bezeichnung, weiterhin Tagessumme (Cronometer schreibt um Mitternacht; Zeitstempel je Mahlzeit nur mit Gold, unbelegt).
- Menstruationsfluss, Zwischenblutung, Zervixschleim, Ovulationstest, Basaltemperatur → nur mit `cycle_consent_at`; Widerruf löscht auch die Landetabelle (Wächter-Test wie `ART9_HEALTH_FELDER`).
- Alles Übrige bleibt in der Landetabelle abrufbar (Coach-Werkzeug `get_health_samples` mit Typ und Zeitraum, Phase 4), ohne eigene Spalte.
- Löschungen: `deleted`-UUIDs entfernen die Zeile in der Landetabelle und die abgeleiteten Werte, wo eindeutig (Workout, Zyklus-Eintrag); Tageswerte werden neu gerechnet.
- Quellenfilter (D3): Samples von Anbietern, die der Athlet direkt verbunden hat, bekommen `skipReason` und werden nicht abgebildet.

**Sichtbarkeit:** `/verbindungen` zeigt „Sync-App gekoppelt · letzter Lauf vor X Min · Auslöser · N Werte", gelb ab 6 Stunden, rot ab 24 Stunden mit dem Hinweis „App öffnen"; `/admin` bekommt das Protokoll der letzten Läufe je Athlet. Der proaktive Lauf (`dispatchProactiveCheck`) wird nach jedem Batch angestossen wie heute beim Ingest.

**Migrationen:** rein additiv, zuerst Produktion, dann Code (Projektregel). RLS-Riegel im selben Zug.

### 3.3 „Alle Apple-Health-Daten" — was das konkret heisst

HealthKit hat auf iOS 18 rund 100 Quantity-Typen (Schritte, Distanzen je Sportart, Energie, Puls, HRV, Ruhepuls, Geh-Puls, VO2max, Atem, SpO2, Körper- und Handgelenktemperatur, Gewicht/BMI/Fett/Magermasse/Grösse/Taille, Blutdruck, Blutzucker, rund 40 Nährstoffe, Wasser, Koffein, Geh-Tempo/-Symmetrie/-Stabilität, Treppen, Lauf-Leistung/-Tempo/-Schrittlänge/-Bodenkontakt, Rad-Leistung/-Trittfrequenz/-Tempo/-FTP, Schwimmzüge, Sechs-Minuten-Gehtest, physische Anstrengung, Zeit im Tageslicht, UV, Lärm), rund 70 Category-Typen (Schlafphasen, Zyklus-Familie, Achtsamkeit, Puls-Ereignisse, unregelmässiger Rhythmus, Händewaschen, Zähneputzen, rund 40 Symptome), Workouts (mit Statistik, Ereignissen, Routen), Korrelationen (Blutdruck, Mahlzeit), Charakteristika (Geburtsdatum, Geschlecht, Blutgruppe — einmalig), Aktivitätsringe, ab iOS 17 Gemütszustand.

**Die App fordert alles an, was die Bibliothek lesen kann.** Bewusst NICHT: klinische Aufzeichnungen (FHIR, eigenes Entitlement und Review) und alles, was eine Schreibberechtigung wäre (die App schreibt nie).

Was in HealthKit NICHT steht und deshalb weiterhin nur über die Hersteller-Anbindungen kommt: Garmins Trainingsstatus/Readiness/Body Battery/Laktatschwelle, WHOOPs Strain/Recovery, Ouras Readiness, jede HRV, die nicht von der Apple Watch stammt. Die App macht die Hersteller-Anbindungen nicht überflüssig; sie schliesst die Lücke „was nur im Telefon liegt".

---

## 4. Die Phasen im Einzelnen

### Phase 0 — Voraussetzungen und Entscheidungen (nur du)

1. Apple Developer Program als **Einzelperson** beantragen (99 USD/Jahr, Apple-ID mit Zwei-Faktor, gesetzlicher Name, Identitätsprüfung mit Ausweis über die Apple-Developer-App auf dem iPhone). Apple sagt 24 Stunden, Forum-Berichte reichen bis Wochen. **Das blockiert Phase 2 bis 5** — heute anstossen.
2. Expo-Konto auf expo.dev (Gratis-Plan reicht für den Anfang) und mir den Zugang geben.
3. Nach der Apple-Freigabe: App Store Connect API Key erzeugen (nur Account Holder) und in EAS hinterlegen.
4. TestFlight-App auf dem iPhone installieren.
5. Einstellungen → Health → Datenzugriff: Liste der Apps mit Schreibrecht als Screenshot — das ist die einzige verlässliche Quelle, was bei dir wirklich in HealthKit ankommt.
6. Datenschutz-URL (Verantwortlicher mit Adresse) — für den Test mit dir allein entbehrlich, für jeden weiteren Tester nötig.
7. D1–D8 beantworten.

**Stopp.**

### Phase 1 — Server zuerst (ohne Apple-Konto möglich)

- Migration: `healthkit_samples`, `healthkit_series`, `healthkit_sync_state`, Herkunfts-Spalte an `health_metrics`, Verlaufs-Spalte an `activities`; RLS-Riegel. Produktion zuerst.
- Endpunkt `sync` v1: Token-Auth, Batch-Grenze, Idempotenz über UUID, Löschungen, Quellenfilter (D3), Einwilligungs-Gate, Typenliste in der Antwort, Protokoll-Annahme.
- Abbildung: die Projektionen aus `appleHealthPayload.ts` in ein gemeinsames Modul, genutzt von Ingest UND Sync — sonst entstehen zwei Wahrheiten für dieselbe Zeile (die Fehlerklasse, die dieses Projekt am häufigsten bezahlt hat).
- Kopplung: QR-Code auf `/verbindungen` (Token + URL, nur einmal sichtbar wie heute).
- Sichtbarkeit auf `/verbindungen` und `/admin`.
- Tests: Idempotenz (derselbe Batch zweimal = einmal), Löschung, Quellenfilter, Einwilligung (Zyklus-Sample ohne Einwilligung wird verworfen und NICHT in der Landetabelle abgelegt), Batch-Grenze, Wächter für die Art.-9-Liste. Verifikation mit einem nachgebauten Batch per HTTP gegen die lokale DB, im Format, das die App in Phase 2 schickt.

**Stopp.** Ergebnis: Der Server nimmt Batches an; der Kurzbefehl läuft unverändert weiter.

### Phase 2 — App-Gerüst und Vordergrund-Sync

- `ios-sync/` mit Expo SDK 54, Kingstinct, Config-Plugin (Entitlements, Usage-Descriptions, Export-Compliance), EAS-Konfiguration (Profile `development`, `production`), Typen-Katalog (jeder Identifier mit Familie, Einheit, Aggregationsregel nach D1).
- Koppeln-Bildschirm, Status-Bildschirm, Protokoll; Anker-Abfragen, Outbox, Upload, Ankerfortschritt nach Bestätigung.
- Erster Development Build über EAS auf dein iPhone (UDID über `eas device:create`). Du koppelst, erteilst die Berechtigungen, öffnest die App.
- Verifikation: echte Samples in der Landetabelle, Schlaf/Ruhepuls/Schritte/Gewicht in `health_metrics`, Workouts in `activities`, der Coach-Kontext zeigt sie (`/api/internal/measure?roh=1`). Zweiter Lauf lädt nur Neues (Anker wirkt). Vergleich mit dem, was Health Auto Export am selben Tag geliefert hat.

**Stopp.**

### Phase 3 — Hintergrund, gemessen statt behauptet

- Eigenes Config-Plugin-Stück `withAppDelegate`: fügt `BackgroundDeliveryManager.shared.setupBackgroundObservers()` in `didFinishLaunchingWithOptions` ein (Vorlage: `app.plugin.ts` im Kingstinct-Paket). Ein Guard-Test liest die erzeugte AppDelegate im Prebuild-Ergebnis und prüft den Aufruf — sonst verschwindet er beim nächsten Paket-Update still.
- `enableBackgroundDelivery(immediate)` für jeden angeforderten Typ beim Start; Hintergrund-Lauf mit Debounce (mehrere Typen wecken die App kurz nacheinander) und hartem Zeitlimit unter 25 Sekunden; Completion-Handler am Ende.
- `expo-background-task` als Netz; `protectedDataDidBecomeAvailable`, falls der Prozess lebt.
- Messplan auf deinem iPhone, Ergebnisse im hochgeladenen Protokoll: (a) Uhr-Sync bei entsperrtem Gerät → Zeit bis zum Batch; (b) Gerät gesperrt, Uhr synct, 30 Minuten warten, entsperren → kommt die App, wie lange nach dem Entsperren; (c) Nacht: abends sperren, morgens entsperren → wann kommt der Schlaf; (d) App weggewischt → bleibt es still, und zeigt der Server das an; (e) Hintergrundlauf-Dauer in Millisekunden über 20 Läufe — liegt der p95 unter 20 Sekunden? Wenn nicht: Batch verkleinern (nur geänderte Typen, Rest im Aufgaben-Fenster).
- Native Änderungen bündeln: jede kostet einen EAS-Build (20–90 Minuten).

**Stopp.** Das Ergebnis dieser Phase entscheidet, ob Phase 6 gebraucht wird.

### Phase 4 — Vollständigkeit

- Alle Typ-Familien im Katalog, Workouts mit Verlauf (Puls, Distanz, Leistung, Trittfrequenz, Route optional), Korrelationen, Charakteristika einmalig, Gemütszustand falls die Bibliothek ihn liefert.
- Löschungen ende-zu-ende (in Health löschen → Server-Zeile weg → Tageswert neu).
- Zyklus-Typen nur nach Einwilligung; Widerruf löscht Landetabelle mit; Enum-Wechsel iOS 18 (`menstrualFlow` → `vaginalBleeding`, gleiche Rohwerte 1–5) abgedeckt.
- Volumenmessung am echten Konto nach 7 Tagen: Zeilen und MB je Typ; D1 gegebenenfalls nachjustieren.
- Coach-Werkzeug `get_health_samples` (Typ, Zeitraum) für alles, was keine eigene Spalte hat — so kann der Coach „wie war meine Handgelenktemperatur diese Woche" beantworten, ohne dass jeder Typ eine Spalte braucht.

**Stopp.**

### Phase 5 — TestFlight und Betrieb

- Production-Build, `eas submit`, interner Tester = du; danach weitere interne Tester (App-Store-Connect-Nutzer, Rolle Developer reicht).
- **90-Tage-Rebuild:** GitHub-Actions-Cron (alle 60 Tage) stösst `eas build --profile production --auto-submit` an; `/admin` zeigt das Ablaufdatum des aktuellen Builds, der Wächter meldet unter 14 Tagen.
- Datenschutztext in der App, URL im App-Store-Connect-Feld, Beta-Beschreibung, Feedback-Adresse.
- DEPLOYMENT §11 umschreiben: Sync-App ist der Standardweg, Health Auto Export und Kurzbefehl bleiben als Rückfall dokumentiert (kein Code wird entfernt). `/verbindungen` führt die App an erster Stelle.

**Stopp.**

### Phase 6 — optional, Tor: Phase 3 zeigt, dass der Hintergrund trägt

- Stiller Push vom 10-Minuten-Cron als drittes Netz (APNs-Schlüssel über EAS, Push-Token je Gerät am Server, Drosselung beachten).
- Externe Tester: erster Build in den Beta-Review. Risiko Guideline 4.2 (Mindestfunktion) für eine reine Sync-App — der Status-Bildschirm mit echten Werten und Erklärungen ist die Antwort darauf, kein zusätzliches Feature.
- App-Store-Veröffentlichung gegen TestFlight abwägen (kein 90-Tage-Ablauf, dafür Review und Privacy-Nutrition-Labels).

---

## 5. Risiken, offen benannt

| Risiko | Wirkung | Was der Plan dagegen tut |
|---|---|---|
| Hintergrundlauf passt nicht in 25 Sekunden (Hermes-Start + Abfrage + Upload) | Hintergrund liefert nichts, nur der Vordergrund | Phase 3 misst es zuerst; Rückfall: nur geänderte Typen im Hintergrund, Rest beim Öffnen — der Stand von Health Auto Export |
| Apple-Anmeldung dauert Wochen | Phase 2–5 warten | Phase 1 läuft davon unabhängig; Anmeldung ist der erste Schritt von Phase 0 |
| EAS-Warteschlange zu US-Bürozeiten | native Schleifen 1–2 Stunden | Builds morgens/abends CH-Zeit; JavaScript-Änderungen ohne Build |
| Kingstinct-Update ändert Plugin oder Nitro-Version | Hintergrund-Hook fehlt wieder | Guard-Test auf die erzeugte AppDelegate, Versionen gepinnt (SDK 54, RN 0.81, Kingstinct 14.1.0) |
| Speicher wächst schneller als geschätzt | Supabase-Grenze | D1 Hybrid, Volumenmessung in Phase 4, Aufbewahrung je Typ einstellbar |
| Athlet wischt die App weg | stiller Ausfall | Status-Bildschirm erklärt es; `/verbindungen` rot ab 24 Stunden mit „App öffnen" |
| TestFlight-Build läuft ab | stiller Ausfall bei allen Testern | Rebuild-Cron plus Wächter |
| Erwartung „alle 5–10 Minuten" | Enttäuschung | Tabelle in 3.1 als Zusage; alles darüber hinaus ist Messung, nicht Versprechen |

---

## 6. Was am Ende anders ist

Heute: Apple Health kommt per Kurzbefehl (Handarbeit je Metrik, GET mit Platzhaltern) oder per bezahlter Export-App an, mit einem tolerant geratenen Feldnamen-Parser, ohne Löschungen, ohne Workout-Verlauf, ohne Herkunfts-App.

Danach: eine App, die alles liest, was in Health steht, in einem Format, das wir selbst bestimmen, mit UUID-Idempotenz, Löschungen, Herkunfts-App je Wert, serverseitig gesteuerter Typenliste und Einwilligung, und einem Protokoll, das auf `/admin` zeigt, wann welcher Auslöser was geliefert hat. Kein Tester muss etwas kaufen oder einen Kurzbefehl bauen: QR-Code scannen, Berechtigungen erteilen, fertig.

Was gleich bleibt: die Hersteller-Anbindungen (Garmin, Strava, WHOOP, Oura, Polar, Suunto) — sie liefern, was HealthKit nicht hat. Und die Grenze, die keine App verschiebt: bei gesperrtem iPhone bewegt sich nichts.
