# Auftrag: iOS-Sync-App (HealthKit → AI-Coach)

**Stand:** 2026-09-05 · **Status:** Phase 1 (Server) in Produktion (Migration `0087`). Phase 2 (App), der JavaScript-Teil von Phase 3 (Hintergrund), die Code-Teile von Phase 4 (Korrelationen, Coach-Werkzeug `get_health_samples`) und Phase 5 (Rebuild-Automat, Ablauf-Anzeige) sind geschrieben und ohne iPhone geprüft. Was noch fehlt, braucht das Gerät oder dich: erster EAS-Build, Messung, Submit, Datenschutz-URL, DEPLOYMENT §11. Was die Phasen konkret hinterlassen haben, steht unter „Ergebnis" in Abschnitt 4.

**Ziel in einem Satz:** Eine kleine iOS-App, die auf dem iPhone des Athleten ALLE lesbaren Apple-Health-Daten einsammelt und an unseren Server schickt — beim Öffnen garantiert, im Hintergrund so oft, wie iOS es zulässt — und damit Health Auto Export und den Kurzbefehl ersetzt.

**Was die App NICHT ist:** kein zweiter Coach, kein Chat, kein Dashboard. Sie hat drei Bildschirme (Koppeln, Status, Protokoll) und sonst nichts. Alles Fachliche bleibt auf dem Server; die App ist ein Transportweg. Das hält den Apple-Review klein und die App wartbar von einem Windows-Rechner aus.

| Phase | Inhalt | Braucht Apple-Konto? | Stand |
|---|---|---|---|
| 0 | Voraussetzungen und Entscheidungen (du) | — | offen |
| 1 | Server: Landetabelle, Sync-Endpunkt, Abbildung, Diagnose, Kopplung | nein | ✅ gebaut 04.09.2026 — 29 Tests, Migration `0087` lokal und produktiv |
| 2 | App-Gerüst, Kopplung, Vordergrund-Sync, erster Dev-Build auf dein iPhone | ja | 🟡 Code fertig 05.09.2026 (26 Tests, Typecheck, Plugins per `expo config` belegt) — Dev-Build offen, braucht Apple-Konto |
| 3 | Hintergrund: Background Delivery, Aufgaben-Netz, Messung auf dem Gerät | ja | 🟡 JS-Teil fertig 05.09.2026 (Entpreller, Abos, Aufgabe, Budgets; 38 Tests, Skeptiker-geprüft) — Messung auf dem Gerät offen |
| 4 | Vollständigkeit: alle Typen, Workouts mit Verlauf, Löschungen, Zyklus nach Einwilligung, Speicher-Entscheid | ja | 🟡 Server- und App-Code fertig 05.09.2026 (Korrelationen, Coach-Werkzeug `get_health_samples`) — Volumenmessung am Gerät offen |
| 5 | TestFlight, 90-Tage-Rebuild, Datenschutztext, Anleitung umschreiben | ja | 🟡 Rebuild-Automat und Ablauf-Anzeige fertig 05.09.2026 — Submit, Datenschutz-URL und DEPLOYMENT §11 offen |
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

## 2. Entscheidungen — gefallen am 04.09.2026

| # | Frage | Entscheidung |
|---|---|---|
| D1 | Wie viel roh speichern? | **Alles — mit Verfall.** Jeder Wert wird gespeichert; was nicht mehr gebraucht wird, verfällt nach einer festen Frist, aber nur so, dass die Qualität nicht sinkt. Das Konzept dazu steht in 2.1. |
| D2 | Wo lebt der Code? | Ordner `ios-sync/` im bestehenden Repo, eigene `package.json`, vom Vercel-Build ausgeschlossen. |
| D3 | Samples direkt verbundener Anbieter aus Health | Nicht ausdrücklich beantwortet — **Empfehlung übernommen:** speichern, in der Landetabelle markieren (`skipReason`), beim Abbilden überspringen. Wer widerspricht, sagt es vor Phase 1. |
| D4 | Kopplung | **Token, zwei Wege:** QR-Code auf `/verbindungen` für den Fall mit Laptop, UND ein Knopf „Auf diesem iPhone koppeln", der die App direkt mit dem Token öffnet. Details in 2.2. |
| D5 | Stiller Push vom Server als drittes Netz | Ja, aber erst in Phase 6 nach der Messung aus Phase 3. |
| D6 | Mac im Haus? | Nein. Alles läuft über EAS in der Cloud; native Schleifen kosten 20–90 Minuten, deshalb so viel wie möglich in JavaScript und auf dem Server. |
| D7 | Zweiter Zyklustracker | Keiner im Besonderen. Die App holt alles, was in Health steht; jeder Tracker, der nach Health schreibt (Clue, Natural Cycles, Apples Protokoll), kommt damit automatisch an. Flo bleibt beim Chat-Weg. |
| D8 | Zeitzone der Samples | Beides: Zeitpunkte in UTC plus Zeitzonen-Offset des Geräts je Batch. |

### 2.1 Aufbewahrung: alles, aber mit Verfall (D1 ausgearbeitet)

Die Regel in einem Satz: **Roh bleibt, solange es jemand liest; danach bleibt die Verdichtung.** Nichts, was eine Engine heute liest, verfällt — die Verdichtung entsteht beim Empfang, nicht erst beim Löschen, deshalb kann der Verfall keine Lücke reissen.

| Klasse | Beispiele | Roh | Danach |
|---|---|---|---|
| Hochfrequenz | Puls, Schritte, aktive/basale Energie, Distanzen, Lauf-/Rad-Leistung, -Tempo, -Trittfrequenz, Lärm | **30 Tage** | Stundenwerte in `healthkit_series` (min/avg/max/Summe/Anzahl, je Stunde in der Athleten-Zeitzone) — unbegrenzt |
| Tageswerte | Ruhepuls, HRV, VO2max, Schlaf, Atemfrequenz, SpO2, Handgelenktemperatur, Gewicht, Körperwerte, Nährstoffe, Wasser | unbegrenzt | — (ein Wert am Tag ist schon die Verdichtung) |
| Category | Schlafphasen, Zyklus-Familie, Symptome, Achtsamkeit, Puls-Ereignisse | unbegrenzt | — |
| Workouts | Einheit mit Statistik | unbegrenzt | — |
| Verlauf innerhalb eines Workouts | Puls, Distanz, Leistung, Trittfrequenz je Zeitscheibe | **unbegrenzt, an der Aktivität** (jsonb) | — |
| Charakteristika | Geburtsdatum, Geschlecht, Blutgruppe | einmalig | — |

**Warum 30 Tage und nicht mehr:** Der einzige Leser, der Puls in Sekundenauflösung braucht, ist die Ausführungs-Engine (VI, Drift, EF) — und die liest ihn innerhalb eines Workouts, und der bleibt an der Aktivität. Ausserhalb von Workouts liest niemand den Rohpuls; Ruhepuls und HRV sind Tageswerte, Schlaf ist ein Category-Sample. Die 30 Tage sind das Diagnosefenster („warum stimmt der Wert von letzter Woche nicht?"), nicht eine fachliche Grösse. Sie stehen als eine Zahl in der Typen-Tabelle und lassen sich ändern.

**Grössenordnung (Schätzung, Phase 4 misst nach):** Eine Apple Watch, die Tag und Nacht getragen wird, liefert roh grob 1 MB pro Tag und Athlet. Mit 30 Tagen Roh sind das rund 30 MB je Athlet als Obergrenze, die nicht weiter wächst; die Stundenwerte kosten 24 Zeilen am Tag und Typ, also unter 5 MB im Jahr. Supabase Free hat 500 MB — zehn Athleten passen, zwanzig knapp. Der Wert je Athlet erscheint auf `/admin`.

**Was das technisch heisst:**

- Jeder HealthKit-Typ steht in EINER Tabelle im Code (`ios-sync/typen.ts`, vom Server mitgelesen) mit Familie, Einheit, Klasse und Frist. Ein Wächter-Test verlangt für jeden angeforderten Typ einen Eintrag — ein Typ ohne Frist ist ein Fehler, kein Standardwert.
- Die Stundenwerte entstehen **beim Empfang** aus den Rohwerten (Upsert je Stunde, Zeitzone aus D8). Der Verfall löscht nur Zeilen, deren Stunde bereits verdichtet ist; ein Wächter prüft, dass kein Reader Rohwerte älter als die Frist liest.
- Der Verfall läuft als eigener Cron-Endpunkt `healthkit-compact` (täglich, cron-job.org wie die anderen, Antwort sofort über `sofortAnnehmen`), in Batches, mit Protokollzeile in `system_pulse` und Zählern je Typ auf `/admin`.
- Ein Workout-Verlauf wird beim Empfang aus dem Zeitraum des Workouts geschnitten und an die Aktivität gehängt; er unterliegt keinem Verfall.
- Löschungen aus Health (HKDeletedObject) entfernen die Rohzeile UND rechnen die betroffene Stunde neu — sonst überlebt ein gelöschter Ausreisser in der Verdichtung.

### 2.2 Kopplung ohne Laptop (D4 ausgearbeitet)

Auf `/verbindungen` gibt es nach dem Erzeugen des Tokens zwei Dinge nebeneinander:

1. **QR-Code** (Token + Server-Adresse) — für den Fall, dass die Website am Laptop offen ist und das iPhone ihn scannt.
2. **Knopf „Auf diesem iPhone koppeln"** — ein Link mit eigenem URL-Schema (`aicoach-sync://pair?token=…&url=…`). Tippt man ihn auf dem iPhone an, öffnet iOS die App direkt im Koppeln-Bildschirm, Token und Adresse sind schon drin. Ist die App nicht installiert, passiert nichts — deshalb steht der TestFlight-Link daneben, und die Seite erklärt die Reihenfolge (erst App installieren, dann Knopf).

Das Token steht damit einmal im Link auf einer eingeloggten Seite und wird nur auf dem Gerät weitergereicht, nicht an einen Server. Das ist derselbe Handel wie beim bestehenden Kurzbefehl-Link. Ein Universal Link (öffnet die App über eine https-Adresse und braucht eine Datei auf der Domain plus ein Entitlement) ist die spätere, sauberere Form — nicht in der ersten Fassung, weil jede Entitlement-Änderung einen EAS-Build kostet.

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
2. Hochfrequenz-Typen gehen ROH mit (D1: alles). Die Stundenwerte entstehen auf dem SERVER beim Empfang (2.1), nicht auf dem Gerät — eine Verdichtung an zwei Orten wären zwei Wahrheiten, und die App bleibt damit ein Transportweg ohne eigene Rechenregeln. Für Workouts liest die App den Verlauf (Puls, Distanz, Leistung, Trittfrequenz je Zeitscheibe) aus dem Workout-Zeitraum und hängt ihn an das Workout.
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
- Kopplung: QR-Code UND „Auf diesem iPhone koppeln"-Link auf `/verbindungen` (2.2), Token nur einmal sichtbar wie heute.
- Aufbewahrung (2.1): Typen-Tabelle mit Klasse und Frist, Stundenwerte beim Empfang, Cron-Endpunkt `healthkit-compact` mit Protokoll und Zählern auf `/admin`; Wächter-Tests „jeder Typ hat eine Frist" und „kein Reader liest Roh älter als die Frist".
- Sichtbarkeit auf `/verbindungen` und `/admin`.
- Tests: Idempotenz (derselbe Batch zweimal = einmal), Löschung, Quellenfilter, Einwilligung (Zyklus-Sample ohne Einwilligung wird verworfen und NICHT in der Landetabelle abgelegt), Batch-Grenze, Wächter für die Art.-9-Liste. Verifikation mit einem nachgebauten Batch per HTTP gegen die lokale DB, im Format, das die App in Phase 2 schickt.

**Stopp.** Ergebnis: Der Server nimmt Batches an; der Kurzbefehl läuft unverändert weiter.

#### Phase 1 — Ergebnis (04.09.2026)

**Was jetzt existiert:**

| Stück | Wo | Was es tut |
|---|---|---|
| Typen-Tabelle | `web/lib/healthkit/typen.ts` | 194 HealthKit-Typen (davon 18 Zyklus-Familie, 44 mit Verfall) mit Familie, Klasse, Einheit, Frist, Zyklus-Flag und Abbildung; `typenFuer(einwilligung)` ist die Liste, die der Server der App schickt. Abhängigkeitsfrei, damit die App sie in Phase 2 importieren kann. |
| Batch-Parser | `web/lib/healthkit/batch.ts` | Format v1 prüfen; kaputtes Sample fällt einzeln mit Grund, kaputter Batch als Ganzes. |
| Tresor | `web/lib/healthkit/tresor.ts` + Migration `0087` | `healthkit_samples` (Upsert über Apples UUID), `healthkit_series` (Stundenwerte, bei jedem Empfang aus den Rohzeilen NEU gerechnet — deshalb idempotent und löschsicher), `healthkit_sync_state`, Verfall, Widerruf, Übersicht. |
| Abbildung | `web/lib/healthkit/abbildung.ts` | Aus dem Tresor (nicht aus dem Batch!) in `health_metrics` (Schlaf mit Phasen, Ruhepuls, HRV, VO2max, Schritte, Gewicht, Atmung, SpO2, Handgelenktemperatur, Zyklus), `activities` (Workouts mit Verlauf in `workout_series`) und `meals` (Tagesbilanz je Ernährungs-App). |
| Ablauf | `web/lib/healthkit/verarbeite.ts` | Einwilligung → Quellenfilter (D3) → Speichern/Löschen/Zustand → Abbilden → Lauf-Notiz → proaktiver Anstoss. |
| Endpunkt | `POST /api/connections/apple-health/sync` | Bearer-Token wie beim Kurzbefehl, antwortet mit `typesWanted`, `rejected` mit Grund, `consent`. |
| Verfall | `GET /api/cron/healthkit-compact` | täglich, DEPLOYMENT §13 Punkt 7. |
| Kopplung | `/verbindungen` | QR-Code (serverseitig als SVG) und Knopf „Auf diesem iPhone koppeln" (`aicoach-sync://pair?token=…&url=…`, `web/lib/syncAppLink.ts`). TestFlight-Link erscheint, sobald `SYNC_APP_TESTFLIGHT_URL` gesetzt ist (Phase 5). |
| Sichtbarkeit | `/verbindungen`, `/admin` | Letzter Lauf mit Auslöser (grün bis 6 h, gelb bis 24 h, rot danach); auf `/admin` dazu Tresor-Umfang, Stundenwerte, Tabellengrösse in MB und „nie gesehene" Typen — die einzige Diagnose für eine verweigerte Leseberechtigung. |

**Drei Entwurfsentscheidungen, die erst beim Bauen fielen:**

1. **Abbildung aus dem Tresor, nicht aus dem Batch.** Ein Batch ist ein Ausschnitt; käme die Nacht in zwei Uploads, überschriebe der zweite den vollständigen Schlafwert mit einem kleineren. Der Batch bestimmt nur, WELCHE Tage neu zu rechnen sind — gerechnet wird aus allen Zeilen dieser Tage. Damit sind Wiederholung und Löschung derselbe Weg.
2. **Stundenwerte werden neu gerechnet, nicht addiert.** Inkrementell hätte ein erneuter Upload derselben UUID doppelt gezählt. Und `sum` ist das Maximum der Summen je schreibender App, nicht die Summe über alle — iPhone und Watch zählen dieselben Schritte (im Test: 500 statt 980).
3. **Stundenwerte entstehen auf dem Server, nicht auf dem Gerät** (Korrektur zu 3.1). Die App bleibt ein Transportweg ohne Rechenregeln; eine Verdichtung an zwei Orten wären zwei Wahrheiten.

**Verifiziert:** 29 Tests — 22 ohne Datenbank (Typen-Wächter, Parser, Projektionen mit Zeitzonen-, Schlaf-, Schritte- und Ernährungsregeln) und 7 gegen die echte lokale Datenbank durch den tatsächlichen Verarbeitungspfad und den Route-Handler: derselbe Batch zweimal ist einmal; eine Löschung rechnet die Stunde neu und nimmt das Workout aus `activities`; Garmin-Samples werden gespeichert, markiert und weder abgebildet noch verdichtet; Zyklus-Samples ohne Einwilligung werden abgelehnt und liegen NICHT im Tresor, der Widerruf löscht die Rohzeilen; der Verfall verdichtet die Stunde, bevor er löscht, und lässt Category und junge Zeilen stehen; falsches Token 401, GET 405, kaputtes JSON 400; ein gelöschtes Konto lässt in keiner Tabelle etwas zurück. Migration `0087` lokal und produktiv, RLS auf allen drei Tabellen bestätigt.

**Nebenbefund:** `drizzle-kit generate` wollte in derselben Migration `users.password_hash` und `users.token_version` DROPPEN (seit dem Supabase-Auth-Umbau nicht mehr im Schema, in der Datenbank aber noch da) und `ohne_budgetlimit` ein zweites Mal anlegen (Migration `0086` war von Hand geschrieben, der Snapshot kannte die Spalte nicht). Beide Statements sind aus `0087` entfernt; der Snapshot ist jetzt auf Stand, ein späteres `generate` erzeugt sie nicht mehr. Die beiden toten Spalten auf `users` sind ein eigener Schritt (erst Code, dann Drop — CLAUDE.md, Migrationen).

**Was Phase 2 vom Server bekommt:** das Wire-Format in `batch.ts`, die Typenliste in der Antwort, `syncAppPairAus()` zum Zerlegen des Kopplungs-Links, und die Kennungen im Verlauf (`reihen.heartRate|distance|power|cadence`).

### Phase 2 — App-Gerüst und Vordergrund-Sync

- `ios-sync/` mit Expo SDK 54, Kingstinct, Config-Plugin (Entitlements, Usage-Descriptions, Export-Compliance), EAS-Konfiguration (Profile `development`, `production`), Typen-Katalog (jeder Identifier mit Familie, Einheit, Aggregationsregel nach D1).
- Koppeln-Bildschirm (QR-Scan UND Empfang des `aicoach-sync://pair`-Links, 2.2), Status-Bildschirm, Protokoll; Anker-Abfragen, Outbox, Upload, Ankerfortschritt nach Bestätigung.
- Erster Development Build über EAS auf dein iPhone (UDID über `eas device:create`). Du koppelst, erteilst die Berechtigungen, öffnest die App.
- Verifikation: echte Samples in der Landetabelle, Schlaf/Ruhepuls/Schritte/Gewicht in `health_metrics`, Workouts in `activities`, der Coach-Kontext zeigt sie (`/api/internal/measure?roh=1`). Zweiter Lauf lädt nur Neues (Anker wirkt). Vergleich mit dem, was Health Auto Export am selben Tag geliefert hat.

**Stopp.**

#### Phase 2 — Ergebnis (Code, 05.09.2026)

Gebaut ist alles, was ohne Apple-Konto geht: das App-Projekt, die Kopplung, der Vordergrund-Sync, die Oberfläche, das Config-Plugin. Der erste Build und die Verifikation auf dem iPhone sind der Rest dieser Phase und brauchen die Mitgliedschaft.

| Teil | Datei | Was es tut |
|---|---|---|
| Projekt | `ios-sync/` (Expo **SDK 57**, nicht 54 — `create-expo-app` wählt die aktuelle; RN 0.86, React 19.2, TypeScript 6) | blank-typescript, ohne expo-router; `app.config.ts` statt `app.json`, `eas.json` mit `development`/`preview`/`production` |
| Wire-Format | `src/wire.ts` | spiegelt `web/lib/healthkit/batch.ts` Feld für Feld — **ohne Import über die Ordnergrenze** (Abweichung von 3.1: kein Metro-watchFolder auf `web/`; ein Build hinge sonst an der Web-App). Was die App vom Server braucht, kommt mit jeder Antwort: `typesWanted` und neu `typeUnits` |
| Kopplung | `src/kopplung.ts` | `aicoach-sync://pair?token=…&url=…` zerlegen; nur https (oder localhost für den Dev-Client) |
| Umwandlung | `src/umwandlung.ts` | HealthKit-Sample → Wire; Verlauf als Mittelwert je 5-Sekunden-Scheibe (Distanz als Summe), `null` wo nichts gemessen |
| Lauf | `src/lauf.ts` | Handshake (leerer Batch holt Typen), Freigabe, Abfragen mit Zeitbudget reihum, Merkmale täglich, Upload in Stücken, **Anker erst nach Bestätigung**. Adapter-Schnittstellen, deshalb ohne React Native testbar |
| HealthKit | `src/hk.ts` | einziger Import der Bibliothek; Anker-Rückfall (fremder Anker → einmal ohne), Einheiten-Rückfall (lehnt HealthKit `typeUnits` ab → Geräte-Einheit), Verlauf-Reihen nach Sportart (Laufen: Puls/Leistung/Tempo/Distanz, Rad: plus Trittfrequenz, sonst nur Puls) |
| Speicher | `src/speicher.ts` | Token im Schlüsselbund (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`, damit Phase 3 es lesen kann), Anker/Protokoll als JSON-Datei — **keine Outbox** (Abweichung von 3.1, siehe unten) |
| Verdrahtung | `src/sync.ts` | fetch mit 60-s-Frist, Bearer-Token, eine Sperre gegen parallele Läufe, Hörer für die Oberfläche |
| Oberfläche | `App.tsx` | Koppeln (Deep Link per `expo-linking` UND Einfügen), Status (letzter Lauf, bestätigt, gesamt, je Familie zuletzt, Warnungen), Protokoll; Vordergrund-Sync beim Öffnen und beim Zurückkehren nach 5 Minuten |
| Plugin | `plugins/withHealthKitBackground.js`, `plugins/appDelegateHook.js` | AppDelegate-Hook (`setupBackgroundObservers()` in `didFinishLaunchingWithOptions`, Import `ReactNativeHealthkit`) und `UIBackgroundModes` fetch/processing. **Plain JS**, weil Expo lokale Plugins per `require` lädt und der Typ `ExpoConfig.plugins` nur Strings kennt |

**Drei Entscheidungen, die vom Plan abweichen — mit Grund:**

1. **Keine Outbox.** 3.1 sah eine Warteschlange auf der Platte vor. Mit der Anker-Regel ist sie überflüssig: ein nicht bestätigter Upload lässt den Anker stehen, der nächste Lauf liest dieselben Samples aus HealthKit, der Server erkennt sie an der UUID. Gewinn: Gesundheitsdaten liegen nie unverschlüsselt auf dem iPhone (5.1.3), und ein abgebrochener Lauf verliert nichts. Preis: ein erneutes Lesen.
2. **Alles Native für Phase 3 steckt schon in diesem Build** — Plugin, `expo-background-task`, `expo-task-manager`, Entitlement Background Delivery, Hintergrund-Modi, BGTask-Kennung. Phase 3 wird damit reines JavaScript und kostet keinen der 15 EAS-Builds im Monat.
3. **Kein Import aus `web/`.** Die Typenliste kommt vom Server (war so geplant), zusätzlich die Einheiten (`typeUnits`, neu in `web/lib/healthkit/typen.ts` `einheitenFuer` und `verarbeite.ts`) — ohne sie fragt HealthKit in der Landeseinheit des Geräts ab (lb, mi, degF), und der Server rechnet nur das Gewicht um.

**Verifiziert ohne iPhone (26 Tests, `npm test` in `ios-sync/`):** Wire-Teilung nach Stückzahl und Grösse (ein Workout über 2 MB steht allein), Verlauf-Rasterung, Kopplungs-Link in beide Richtungen, Umwandlung aller drei Familien, **der Lauf gegen Attrappen** — Handshake, Freigabe für alles, Workouts zuerst, Anker bleibt bei Upload-Fehler stehen und der nächste Lauf liefert dieselben Samples, 401 sperrt bis zur Neukopplung, Erst-Sync liest innerhalb eines Typs weiter (4500 Samples in drei Abfragen, drei Uploads), Zeitbudget bricht ab und merkt sich den Typ, Lebenszeichen alle 6 Stunden, Merkmale einmal täglich, Protokoll bei 50. Der AppDelegate-Hook gegen die **echte SDK-57-Vorlage** (`tests/fixtures/AppDelegate.sdk57.swift` aus `node_modules/expo/template.tgz`): Import hinter `internal import Expo`, Aufruf als erste Zeile im Rumpf, idempotent, fremde Datei wird gemeldet statt halb bearbeitet. `npx expo config --type introspect` läuft alle Plugins und zeigt: Entitlements `healthkit` + `healthkit.background-delivery`, `UIBackgroundModes: [fetch, processing]`, `BGTaskSchedulerPermittedIdentifiers`, `NSHealthShareUsageDescription` (deutsch), KEIN Update-Text, Schema `aicoach-sync`, `ITSAppUsesNonExemptEncryption: false`. Typecheck (TS 6) sauber. Die Web-Suite (2794 Tests) bleibt mit `typeUnits` grün.

**Offen, nur auf dem Gerät prüfbar:** ob die Kingstinct-Signaturen zur Laufzeit halten (die Feldnamen stammen aus den `.d.ts` des installierten Pakets, `hk.ts` liest tolerant); ob `import ReactNativeHealthkit` in der AppDelegate so heisst (steht als Rückfall im Plugin); ob die Kamera-App den QR-Code mit eigenem Schema anbietet (der Deep-Link-Knopf ist der Hauptweg). Die Bundle-ID ist entschieden: **`com.sniixx.sync`** (Reverse-DNS zur Domain sniixx.com, 05.09.2026; der frühere Vorschlag `ch.aicoach.sync` war vor dem Domainwechsel). Bauanleitung: `ios-sync/README.md`.

**EAS-Projekt verknüpft (05.09.2026):** Expo-Konto `fynnzum` per Browser-Login angemeldet; auf Entscheid des Nutzers wird das bestehende Projekt der Organisation verwendet, `@sniixx-intelligence/sniixx-intelligence` (ID `7f12105c-0af9-45d3-a2c9-f06ab0106281`), nicht ein neues `ai-coach-sync`. Folge: Slug und `owner` in `app.config.ts` heissen `sniixx-intelligence`; der Name der App auf dem iPhone bleibt „AI-Coach Sync". Der Rebuild-Workflow braucht damit nur noch `EXPO_TOKEN`. Das Expo-Plugin (`expo@claude-plugins-official` 1.12.4, mit MCP-Server für Doku, Builds und TestFlight) ist auf diesem Rechner installiert. **Apple Developer Program: aufgenommen (05.09.2026)** — der erste Build kann laufen; die Apple-ID-Anmeldung beim ersten `eas build` gehört in die Hand des Nutzers.

### Phase 3 — Hintergrund, gemessen statt behauptet

- Eigenes Config-Plugin-Stück `withAppDelegate`: fügt `BackgroundDeliveryManager.shared.setupBackgroundObservers()` in `didFinishLaunchingWithOptions` ein (Vorlage: `app.plugin.ts` im Kingstinct-Paket). Ein Guard-Test liest die erzeugte AppDelegate im Prebuild-Ergebnis und prüft den Aufruf — sonst verschwindet er beim nächsten Paket-Update still.
- `enableBackgroundDelivery(immediate)` für jeden angeforderten Typ beim Start; Hintergrund-Lauf mit Debounce (mehrere Typen wecken die App kurz nacheinander) und hartem Zeitlimit unter 25 Sekunden; Completion-Handler am Ende.
- `expo-background-task` als Netz; `protectedDataDidBecomeAvailable`, falls der Prozess lebt.
- Messplan auf deinem iPhone, Ergebnisse im hochgeladenen Protokoll: (a) Uhr-Sync bei entsperrtem Gerät → Zeit bis zum Batch; (b) Gerät gesperrt, Uhr synct, 30 Minuten warten, entsperren → kommt die App, wie lange nach dem Entsperren; (c) Nacht: abends sperren, morgens entsperren → wann kommt der Schlaf; (d) App weggewischt → bleibt es still, und zeigt der Server das an; (e) Hintergrundlauf-Dauer in Millisekunden über 20 Läufe — liegt der p95 unter 20 Sekunden? Wenn nicht: Batch verkleinern (nur geänderte Typen, Rest im Aufgaben-Fenster).
- Native Änderungen bündeln: jede kostet einen EAS-Build (20–90 Minuten).

**Stopp.** Das Ergebnis dieser Phase entscheidet, ob Phase 6 gebraucht wird.

#### Phase 3 — Ergebnis (JS-Teil, 05.09.2026)

Der native Teil steckte schon in Phase 2 (Plugin, Entitlements, Hintergrund-Modi, `expo-background-task`). Phase 3 ist deshalb reines JavaScript — kein zusätzlicher EAS-Build — und besteht aus drei Dateien:

| Teil | Datei | Was es tut |
|---|---|---|
| Entpreller | `src/anstoss.ts` | Das erste Ereignis stellt einen Timer (1.5 s), weitere ändern nichts; was während eines Laufs hereinfällt, ergibt höchstens EINEN Nachlauf, und nur wenn der Aufrufer es erlaubt. Reine Funktion, 5 Tests |
| Verdrahtung | `src/hintergrund.ts` | Abonniert per `subscribeToChanges` die eingerichteten Typen (leert die native Warteschlange aus einem Kaltstart), gleicht nach jedem Lauf die Typenliste mit `configureBackgroundTypes` ab (nur bei Änderung), registriert die BGTask-Aufgabe, definiert sie im globalen Scope, und nimmt beim Entkoppeln die Weck-Erlaubnis bei HealthKit selbst zurück |
| Budgets | `src/sync.ts`, `src/lauf.ts` | Je Auslöser: Hintergrund 7 s Abfragen / 6 s Upload / höchstens 2000 Samples (= ein Stück) / kleine Abfragen (500) / keine Typen-Auffrischung / keine Merkmale. Aufgabe 40 s / 30 s. Vordergrund 90 s / 60 s |

**Wie der native Teil wirklich arbeitet — aus `BackgroundDeliveryManager.swift` gelesen, nicht angenommen:** `configureBackgroundTypes` persistiert die Liste in UserDefaults; der AppDelegate-Hook registriert daraus beim Kaltstart Observer, bevor JS läuft. Feuert einer, öffnet die Bibliothek ein festes 25-Sekunden-Fenster (`beginBackgroundTask`), ruft sofort den HealthKit-Completion-Handler und reicht das Ereignis an den per-Typ-JS-Callback weiter — oder legt es in `pendingEvents`, bis JS abonniert. Ein Zeitstempel des Ereignisses kommt NICHT mit; wann das Fenster nativ geöffnet wurde, weiss JS nicht.

**Skeptiker-Prüfung (ein Agent, gegen Swift- und JS-Quellen der Bibliothek) — vier von fünf Behauptungen gekippt, alle behoben:**

1. **Fensterstart falsch gemessen.** Der erste Callback nach dem Kaltstart überschrieb den Startzeitpunkt mit „jetzt" — der Hermes-Start davor fiel aus der Rechnung, und die Nachlauf-Grenze (12 s) war strukturell unerreichbar (ein Nachlauf braucht bis 14 s). Jetzt: Ereignisse binnen 3 s nach dem Modul-Laden gehören zum Fenster, das der Observer VOR dem JS-Start geöffnet hat; Nachlauf nur, wenn weniger als 5 s vergangen sind (also nur nach einem sehr schnellen ersten Lauf); ein Ereignis 25 s nach Fensterbeginn eröffnet ein neues Fenster (iOS setzt suspendierte Läufe später fort).
2. **Das Budget war eine Summe von Einzelposten, die nicht passte.** Die Upload-Frist gilt je STÜCK, das Abfrage-Budget wird nur ZWISCHEN Abfragen geprüft, und dazu kamen ein möglicher Typen-Handshake und die Merkmale ausserhalb des Budgets — im Ungünstigen 29 s. Jetzt höchstens ein Stück, kleine Abfragen, kein Handshake und keine Merkmale im Hintergrund (der Vordergrund holt beides nach — getestet).
3. **Nach einer Listenänderung waren die alten Abos still tot.** `configure()` reisst nativ alle Observer ab und löscht dabei die JS-Callbacks; `abonniere()` übersprang aber jeden schon bekannten Typ. Die alten Typen wären bis zum nächsten Kaltstart blind gewesen. Jetzt werden vor der Neukonfiguration alle Abos gekündigt und danach alle neu gesetzt; die Initial-Ereignisse der neuen Observer sind 5 s lang stumm.
4. **Entkoppeln liess iOS weiter wecken.** `enableBackgroundDelivery` hält der HKHealthStore, und die Bibliothek nimmt es nirgends zurück — die App wäre nach dem Entkoppeln bei jedem neuen Wert gestartet worden, um nichts zu tun. Jetzt `disableAllBackgroundDelivery()` plus `clearBackgroundTypes()`.

Dazu drei Nebenfunde des Skeptikers: das `gestartet`-Flag wurde vor der Kopplungsprüfung gesetzt (der zweite Aufruf nach dem Koppeln kehrte sofort zurück, die Aufgabe wäre erst beim nächsten Kaltstart registriert worden); Initial-Ereignisse beim Öffnen der App lösten einen „Wecker" mit Hintergrund-Budget aus (jetzt: ist die App sichtbar, ist es ein Vordergrund-Lauf, kein Wecker); und weicht die gespeicherte Typenliste von der nativen ab (Abbruch zwischen Konfigurieren und Speichern), wäre der Hintergrund bis zum nächsten Vordergrund-Lauf blind — deshalb abonniert der Start beide Listen.

**Was der Skeptiker bestätigt hat:** die Kaltstart-Kette ist im Code geschlossen; kein Datenverlust bei Überschreitung des Fensters (die Anker rücken erst nach Bestätigung ALLER Stücke vor, ein suspendierter Lauf kostet Doppelarbeit, nie Daten); `defineTask` steht im globalen Scope, wie Expo es verlangt; ein werfender Nachbereiter kippt den Lauf nicht.

**Verifiziert ohne iPhone:** 38 Tests (Entpreller: 190 Ereignisse = ein Lauf, genau ein Nachlauf, verbotener Nachlauf, werfender Lauf, Abbrechen; Lauf: Hintergrund-Budget ohne Handshake und ohne Merkmale, Vordergrund holt beides nach, Upload-Frist kommt an, Zusatz im Protokoll), Typecheck.

**Offen, nur auf dem Gerät prüfbar (der Messplan oben, a–e):** ob Expos AppDelegate bei einem Start ohne Oberfläche den React-Host überhaupt hochfährt (sonst läuft `index.ts` nie — das wäre das Ende des Weges 1, Weg 2 bliebe); wie lang Hermes-Start plus Lauf real sind (die Protokollzeile „Wecker nach X s JS-Start" ist eine Untergrenze, den nativen Start davor sieht JS nicht — Ausgabe `os_log` der Bibliothek, lesbar nur mit Mac); ob `registerTaskAsync` bei jedem Start idempotent ist (try/catch, schlimmstenfalls stiller Fehlschlag). Der Zähler „Hintergrund: N× geweckt, zuletzt …" auf dem Status-Bildschirm ist die erste Messung, die man ohne Mac sieht.

**Nicht gebaut, bewusst:** `protectedDataDidBecomeAvailable` (Entsperren bei lebendem Prozess) bräuchte eine native Brücke; den Fall deckt der Vordergrund-Lauf beim Öffnen ab.

- Alle Typ-Familien im Katalog, Workouts mit Verlauf (Puls, Distanz, Leistung, Trittfrequenz, Route optional), Korrelationen, Charakteristika einmalig, Gemütszustand falls die Bibliothek ihn liefert.
- Löschungen ende-zu-ende (in Health löschen → Server-Zeile weg → Tageswert neu).
- Zyklus-Typen nur nach Einwilligung; Widerruf löscht Landetabelle mit; Enum-Wechsel iOS 18 (`menstrualFlow` → `vaginalBleeding`, gleiche Rohwerte 1–5) abgedeckt.
- Volumenmessung am echten Konto nach 7 Tagen: Zeilen und MB je Typ, Hochrechnung auf die 30-Tage-Frist; die Frist gegebenenfalls anpassen (eine Zahl in der Typen-Tabelle).
- Coach-Werkzeug `get_health_samples` (Typ, Zeitraum) für alles, was keine eigene Spalte hat — so kann der Coach „wie war meine Handgelenktemperatur diese Woche" beantworten, ohne dass jeder Typ eine Spalte braucht.

**Stopp.**

#### Phase 4 — Ergebnis (Code, 05.09.2026)

| Punkt | Stand |
|---|---|
| Alle Typ-Familien | Korrelationen waren die Lücke: der Lauf schickte sie als Quantity-Abfrage und bekam einen Fehler. Jetzt eigener Adapter (`hk.ts` → `queryCorrelationSamplesWithAnchor`, Bestandteile als `metadata.objekte`), eigener Zweig im Lauf, und der erste Katalog-Eintrag `HKCorrelationTypeIdentifierBloodPressure` (195 Typen). Workouts mit Verlauf seit Phase 2 |
| Löschungen ende-zu-ende | Jede Anker-Abfrage liefert `deletedSamples`; sie gehen mit dem ersten Stück (Test „geloeschte Samples gehen mit dem ersten Stueck"), der Server löscht und rechnet die Stunde neu (Phase 1) |
| Zyklus nach Einwilligung | Server-seitig über `typesWanted` (ohne Einwilligung fragt die App die Typen gar nicht erst an), Widerruf löscht den Tresor (Phase 1). **iOS-18-Umbenennung:** betroffen ist nur die Wert-Enum (`HKCategoryValueMenstrualFlow` → `VaginalBleeding`), der Identifier bleibt `HKCategoryTypeIdentifierMenstrualFlow`, die Rohwerte 1–5 sind gleich — die App schickt den Rohwert, nichts zu tun |
| Volumenmessung | Gerät — offen |
| `get_health_samples` | **Gebaut.** `list` (welche Typen der Athlet liefert, aus `healthkit_sync_state`) und `query` (ein Typ, Zeitraum, Auflösung). Hochfrequenz-Typen kommen aus den Stundenwerten (die Rohwerte verfallen nach 30 Tagen, die Stunden nicht), je Tag gewichtet gemittelt oder summiert (Zähler-Typen); alles andere roh mit Klartext (Schlafphasen, Symptom-Stufen, Blutdruck-Bestandteile, Workouts, Merkmale). Kurznamen statt Identifier („WristTemperature"), Mehrdeutigkeit wird zurückgemeldet statt geraten. Zyklus-Typen nur mit Einwilligung — auch wenn der Schreibpfad dicht ist. Deckel 80 Zeilen, mit Hinweis. Nur mit gekoppelter Sync-App im Werkzeugsatz (`BRAUCHT_APP`), Katalog-Eintrag mit der Abgrenzung: was in `health_metrics` steht, NICHT damit abfragen |

**Verifiziert:** gegen die echte lokale Datenbank — Liste ohne nie gesehene und ohne Zyklus-Typen, Tagesmittel (60·10 + 70·30)/40 = 67.5, Stundenzeilen in Ortszeit (06:00Z → 08:00), Summe bei Schritten, Tiefschlaf/REM mit Dauer, Blutdruck beide Werte, Zyklus abgelehnt/nach Einwilligung lesbar, Fremdkonto unsichtbar, leerer und verkehrter Zeitraum, unbekannter und mehrdeutiger Typ. Werkzeug-Wächter (Katalog ↔ Werkzeuge, Konto- gegen App-Werkzeuge) grün. App: Korrelation läuft über den eigenen Adapter (34 Tests).

### Phase 5 — TestFlight und Betrieb

- Production-Build, `eas submit`, interner Tester = du; danach weitere interne Tester (App-Store-Connect-Nutzer, Rolle Developer reicht).
- **90-Tage-Rebuild:** GitHub-Actions-Cron (alle 60 Tage) stösst `eas build --profile production --auto-submit` an; `/admin` zeigt das Ablaufdatum des aktuellen Builds, der Wächter meldet unter 14 Tagen.
- Datenschutztext in der App, URL im App-Store-Connect-Feld, Beta-Beschreibung, Feedback-Adresse.
- DEPLOYMENT §11 umschreiben: Sync-App ist der Standardweg, Health Auto Export und Kurzbefehl bleiben als Rückfall dokumentiert (kein Code wird entfernt). `/verbindungen` führt die App an erster Stelle.

**Stopp.**

#### Phase 5 — Ergebnis (Code, 05.09.2026)

| Punkt | Stand |
|---|---|
| Production-Build, `eas submit` | Nutzer — braucht Apple-Konto und Expo-Konto (`ios-sync/README.md`) |
| 90-Tage-Rebuild | **Gebaut:** `.github/workflows/sync-app-rebuild.yml` — am 1. jedes zweiten Monats (höchstens 62 Tage Abstand, Reserve für Warteschlange und einen Fehlversuch) plus von Hand. Läuft Tests und Typecheck, dann `eas build --profile production --auto-submit --no-wait`. **Ohne die Secrets `EXPO_TOKEN` und `EAS_PROJECT_ID` tut er nichts und sagt das** — ein roter Lauf alle zwei Monate wäre nur Lärm. Apple-Zugangsdaten müssen einmal interaktiv auf EAS liegen; GitHub kann keine Apple-ID-Anmeldung durchspielen |
| Ablaufdatum auf `/admin` | **Gebaut:** der Server merkt sich je Build den ersten Kontakt (`connections.meta.syncApp.builds`); die Karte zeigt „im Einsatz seit … — läuft spätestens in N Tagen ab", gelb unter 30, rot unter 14 Tagen. „Spätestens", weil der Upload VOR dem ersten Kontakt liegt — die Rechnung ist eine Obergrenze |
| Datenschutztext in der App | Seit Phase 2 auf dem Koppeln-Bildschirm und als Fusszeile im Status (was gelesen, wohin geschickt, was auf dem iPhone bleibt: nur das Token) |
| App-Store-Connect-Felder, Beta-Beschreibung, Feedback-Adresse | Nutzer |
| DEPLOYMENT §11 | **Offen** — die Datei war während dieser Runde in einer parallelen Sitzung in Arbeit; ein gleichzeitiger Umbau hätte deren Änderungen überschrieben. Nachziehen, sobald sie frei ist: Sync-App zuerst, Export-App und Kurzbefehl als Rückfall |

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
| Speicher wächst schneller als geschätzt | Supabase-Grenze | Verfall nach 2.1 (Roh 30 Tage, Verdichtung unbegrenzt), Volumenmessung in Phase 4, Frist je Typ eine Zahl |
| Athlet wischt die App weg | stiller Ausfall | Status-Bildschirm erklärt es; `/verbindungen` rot ab 24 Stunden mit „App öffnen" |
| TestFlight-Build läuft ab | stiller Ausfall bei allen Testern | Rebuild-Cron plus Wächter |
| Erwartung „alle 5–10 Minuten" | Enttäuschung | Tabelle in 3.1 als Zusage; alles darüber hinaus ist Messung, nicht Versprechen |

---

## 6. Was am Ende anders ist

Heute: Apple Health kommt per Kurzbefehl (Handarbeit je Metrik, GET mit Platzhaltern) oder per bezahlter Export-App an, mit einem tolerant geratenen Feldnamen-Parser, ohne Löschungen, ohne Workout-Verlauf, ohne Herkunfts-App.

Danach: eine App, die alles liest, was in Health steht, in einem Format, das wir selbst bestimmen, mit UUID-Idempotenz, Löschungen, Herkunfts-App je Wert, serverseitig gesteuerter Typenliste und Einwilligung, und einem Protokoll, das auf `/admin` zeigt, wann welcher Auslöser was geliefert hat. Kein Tester muss etwas kaufen oder einen Kurzbefehl bauen: QR-Code scannen, Berechtigungen erteilen, fertig.

Was gleich bleibt: die Hersteller-Anbindungen (Garmin, Strava, WHOOP, Oura, Polar, Suunto) — sie liefern, was HealthKit nicht hat. Und die Grenze, die keine App verschiebt: bei gesperrtem iPhone bewegt sich nichts.

## Nachtrag 07.09.2026 — D7 präzisiert nach dem ersten echten Sync

Der erste Erst-Sync vom iPhone brachte 20'000 Werte — alle **Schritte von 2020 bis 2025**, weil der Lauf am Deckel stoppte, bevor der zweite von 177 Typen drankam. Schritte sind harmlos (10 Werte am Tag); aktive Energie, Basalumsatz, Distanz und Puls schreibt die Watch minütlich — über fünf Jahre Millionen Werte, also dutzende App-Öffnungen à ~20 MB Upload, bevor die Gegenwart erreicht wäre. Entscheid (Fynn): **Hochfrequenz-Typen nur 90 Tage rückwirkend**, alles andere die volle Historie. Umgesetzt als `typeLookbackDays` in der Server-Antwort (`rueckblickFuer` in typen.ts) und HealthKits Datumsfilter in der App (`seitFuer` in lauf.ts, `filter.date.startDate` in hk.ts). Der Upload geht seit demselben Tag gzip-gepackt (`komprimiere.ts`, fflate); der Server erkennt es an den Magic Bytes.
