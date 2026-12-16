# Sniixx Sync (iPhone und Android)

Die Sync-App: liest Apple Health auf dem iPhone bzw. Health Connect auf Android und schickt alles an den eigenen Sniixx-Server (`web/`). Nur Transport — gerechnet wird auf dem Server. Der Plan und die Entscheidungen für das iPhone stehen in [../AUFTRAG-IOS-SYNC-APP.md](../AUFTRAG-IOS-SYNC-APP.md), der Android-Teil (seit 31.10.2026) unten unter „Android“.

## Was hier liegt

| Datei | Zweck |
|---|---|
| `index.ts` → `src/einstieg.ios.ts` / `src/einstieg.android.ts` | Einstieg je Plattform (Metro wählt die Endung, `src/einstieg.d.ts` für tsc). iOS lädt nie Health Connect, Android nie HealthKit — jede der beiden Bibliotheken hat nur ihre eine Plattform, ein Import der fremden stürzt die App beim Start ab |
| `src/wire.ts` | Wire-Format v1 (iPhone) — spiegelt `web/lib/healthkit/batch.ts`, ohne Import über die Ordnergrenze |
| `src/kopplung.ts` | Kopplungs-Link `aicoach-sync://pair?token=…&url=…[&p=android]` zerlegen; die Plattform im Link bestimmt die Server-Route |
| `src/umwandlung.ts` | HealthKit-Sample → Wire (reine Funktionen) |
| `src/lauf.ts` | EIN Sync-Lauf auf dem iPhone: Handshake, Freigabe, Abfragen mit Zeitbudget, Upload in Stücken, **Anker erst nach Bestätigung** |
| `src/hk.ts` | der einzige Import von `@kingstinct/react-native-healthkit` |
| `src/speicher.ts` | Token im Schlüsselbund, Anker/Protokoll als Datei — keine Gesundheitsdaten |
| `src/sync.ts` | Verdrahtung + Sperre gegen parallele Läufe, Budgets je Auslöser (Vordergrund / Hintergrund-Wecker / Aufgabe) |
| `src/anstoss.ts` | Entpreller für Hintergrund-Ereignisse (ein Uhr-Sync weckt Dutzende Typen → ein Lauf) |
| `src/hintergrund.ts` | Phase 3: Abos auf die eingerichteten Typen, Abgleich der Typenliste nach jedem Lauf, BGTask-Aufgabe, Abschalten beim Entkoppeln |
| `App.tsx` | iPhone: Koppeln · Status · Protokoll |
| `src/hcWire.ts` | Wire-Format hc1 (Android) — spiegelt `web/lib/healthConnect/format.ts`; dazu das Teilen grosser Batches |
| `src/hcUmwandlung.ts` | Health-Connect-Datensatz → Wire (reine Funktionen, Formen von `react-native-health-connect` 4.1.3) |
| `src/hcLauf.ts` | EIN Sync-Lauf auf Android: Fenster (erst 30, dann 8 Tage), Stub-Regel, Vollständigkeit je Art, Budget |
| `src/hc.ts` | der einzige Import von `react-native-health-connect` |
| `src/hcSpeicher.ts` | Kopplung im Keystore (`expo-secure-store`), Zustand als Datei — nur Kennungen und Änderungszeiten, keine Werte |
| `src/hcSync.ts` | Verdrahtung, Sperre, Budgets (Öffnen und Knopf 60 s, Hintergrund-Aufgabe 30 s), gzip mit Rückfall |
| `src/hcHintergrund.ts` | WorkManager-Aufgabe, frühestens alle 15 Minuten |
| `AppAndroid.tsx` | Android: Datenschutz zuoberst, Koppeln, „Alle freigeben“, Status, Protokoll |
| `plugins/` | Config-Plugin: AppDelegate-Hook für Background Delivery (ruft `BackgroundDeliveryManager` über die ObjC-Laufzeit auf, ohne `import ReactNativeHealthkit` — der Import zog NitroModules/C++ ins App-Target), `UIBackgroundModes` (plain JS, weil Expo lokale Plugins per `require` lädt); `withOhnePush.js` nimmt das Push-Entitlement wieder heraus, das expo-widgets immer setzt |
| `widgets/SniixxWidget.tsx` | das iPhone-Widget „Sniixx Plan“ (SwiftUI über `@expo/ui`). Läuft als Text in der Widget-Erweiterung, siehe „Widget“ |
| `src/widgetDaten.ts` | Widget: Antwort `w1` des Servers prüfen und in eine Zeitleiste umrechnen (reine Funktionen) — Gegenstück zu `web/lib/widgetDaten.ts` |
| `src/widget.ts` | Widget: Plan holen, Zeitleiste schreiben, Takt; nur iOS, geladen aus `src/einstieg.ios.ts` |
| `tests/` | `node:test` ohne React Native — `npm test` |

## Prüfen ohne Telefon

```bash
npm test          # 107 Prüfungen: Wire, Kopplung, Umwandlung, beide Läufe, AppDelegate-Hook, Plattform-Trennung, Android-Rechte, Widget
npm run typecheck
npx expo config --type introspect   # zeigt Entitlements, UIBackgroundModes, Freigabetext — so, wie EAS sie setzt
```

`expo prebuild` für iOS läuft auf Windows nicht (unter Linux und macOS schon, ebenfalls nur in einer Wegwerf-Kopie: am 16.12.2026 so geprüft, mit Widget-Target, App Group und ohne Push-Entitlement); was das Plugin an der `AppDelegate.swift` ändert, prüft `tests/appDelegateHook.test.mjs` gegen `tests/fixtures/AppDelegate.sdk57.swift` (aus `node_modules/expo/template.tgz`). Für Android geht es auch auf Windows: `npx expo prebuild --platform android --no-install` in einer **Wegwerf-Kopie** des Ordners zeigt das fertige `AndroidManifest.xml` (am 31.10.2026 so geprüft: alle Rechte, der Datenschutz-Intent, `minSdk 26`, die gesperrten Rechte mit `tools:node="remove"`). Nie im Repo-Ordner — prebuild legt dort einen `android/`-Ordner an, und EAS baut dann daraus statt aus `app.config.ts`.

## Bauen (braucht ein Expo-Konto; für das iPhone die Apple-Developer-Mitgliedschaft)

1. `npx --yes eas-cli@latest login` (Browser-Anmeldung). Das EAS-Projekt ist bereits verknüpft: `@sniixx-intelligence/sniixx-intelligence`, Kennung in `app.config.ts` (05.09.2026). Ein anderes Projekt lässt sich über `EAS_PROJECT_ID` in der Umgebung vorgeben.
2. **Bundle-ID / Paketname:** `com.sniixx.sync` auf beiden Plattformen (`SYNC_APP_BUNDLE_ID`, `SYNC_APP_ANDROID_PACKAGE`), Reverse-DNS zur Domain sniixx.com. Später ändern heisst neue App — im Play Store ist der Paketname für immer vergeben.
3. iPhone: `npm run build:dev` — Entwicklungs-Build (Dev-Client, Ad-hoc-Verteilung, auf das eigene iPhone per Link). Beim ersten Mal fragt EAS nach der Apple-ID und legt Zertifikat und Profil an.
4. Auf dem iPhone: Build installieren, `npx expo start --dev-client` am Rechner, App öffnen.
5. Für TestFlight: `npm run build:prod`, dann `npx --yes eas-cli@latest submit --platform ios --latest`. Die TestFlight-Adresse danach als `SYNC_APP_TESTFLIGHT_URL` in Vercel — `/verbindungen` zeigt dann den Link.
6. Android: siehe unten.

Die EAS-CLI holt `npx` beim Aufruf (`npx --yes eas-cli@latest`), sie ist **bewusst keine Abhängigkeit** der App: als devDependency zog sie 900 Pakete in jeden `npm ci` auf dem Builder, und eine optionale Peer-Abhängigkeit darin (`typescript ^5` gegen unser 6.0.3) liess npm 10 dort nach einem `typescript@5.9.3` verlangen, das der Lockfile nicht kannte (07.09.2026).

Der Gratis-Tarif von EAS erlaubt **15 iOS-Builds und 15 Android-Builds pro Monat** (Warteschlange, 20–90 Minuten). Deshalb steckt alles Native, das Phase 3 braucht, schon in diesem Build.

**90-Tage-Ablauf:** TestFlight-Builds laufen 90 Tage nach dem Upload ab. `.github/workflows/sync-app-rebuild.yml` baut am 1. jedes zweiten Monats neu und reicht ein — sobald `EXPO_TOKEN` als Repo-Secret liegt (Zugriff auf die Organisation) und die Apple-Zugangsdaten einmal interaktiv auf EAS hinterlegt sind. `/admin` zeigt, seit wann der laufende Build im Einsatz ist und wann er spätestens abläuft. Gezählt wird je Build: die App schickt seit Build #6 (07.12.2026) ihre Build-Nummer aus dem Binary mit (`appInfo` in `src/sync.ts`, `expo-application`); die Builds davor meldeten nur „0.1.1“, und die Anzeige zählte seit dem ersten Build dieser Nummer. Ein Secret `EAS_PROJECT_ID` braucht der Lauf nicht, die Kennung steht in `app.config.ts`.

## Koppeln

Auf dem Telefon `/verbindungen` öffnen → bei Apple Health „Auf diesem iPhone koppeln“, bei Health Connect „Auf diesem Handy koppeln“. Der Link öffnet die App und wird im Schlüsselbund bzw. Keystore abgelegt. Am Laptop: QR-Code scannen oder den Link in die App einfügen. Der Android-Link trägt `p=android`; jede App lehnt den Link der anderen Plattform mit einem Satz ab (`falschePlattform`), statt an die falsche Server-Route zu schicken.

## Hintergrund (Phase 3, iPhone)

Zwei Wege, beide ohne Zutun des Athleten:

1. **HealthKit Background Delivery.** Nach dem ersten Lauf richtet die App alle Typen nativ ein; iOS startet sie bei neuen Health-Daten für ein 25-Sekunden-Fenster — aber nur, solange das iPhone entsperrt war (Health-Daten sind gesperrt unlesbar) und die App nicht weggewischt wurde. Der Lauf im Fenster ist knapp budgetiert (7 s Abfragen, 6 s Upload, höchstens 2000 Samples); was nicht passt, holt der nächste Vordergrund-Lauf.
2. **BGTaskScheduler** (`expo-background-task`) als Netz — iOS plant ihn selbst, oft nur nachts.

Messen, ob es trägt: der Status-Bildschirm zählt „N× geweckt, zuletzt …“, das Protokoll zeigt je Wecker „Wecker nach X s JS-Start, N Typen“ (Untergrenze — den nativen Start davor sieht JS nicht). Der Messplan mit fünf Szenarien steht in [../AUFTRAG-IOS-SYNC-APP.md](../AUFTRAG-IOS-SYNC-APP.md), Phase 3.

## Widget (iPhone, ab iOS 17, seit 16.12.2026)

Ein Widget „Sniixx Plan“ für den Home-Bildschirm, in klein, mittel und gross. Es zeigt drei Seiten:

- **Heute:** die Einheiten des Tages mit Zeit, Titel und Kennzahlen. Eine zurückgemeldete Einheit trägt „✓ erledigt“, „✕ ausgefallen“ oder „◐ teilweise“.
- **Nächste Tage:** die nächsten Tage, je Tag die Einheiten.
- **Wettkampf:** der nächste Wettkampf mit den Tagen bis dahin.

**Wechseln:** Ein Widget kann man nicht in sich wischen, das erlaubt Apple nicht. Deshalb gibt es zwei Wege:

1. Oben im Widget drei Reiter zum Antippen (in klein als Symbole).
2. Die Einstellung „Ansicht“ (lange drücken → Widget bearbeiten) legt das Widget auf eine Seite fest. Drei solche Widgets übereinander ergeben einen Smart Stack, durch den man wischt.

**Woher die Daten kommen:** `GET /api/connections/apple-health/widget` mit dem Kopplungs-Token, Format `w1`. Der Server liest den Plan über `ladePlanSicht` und die Texte über `einheitTeile` (`web/lib/planRender.ts`), dieselben Teile wie die Kurzfassung im Chat. Das Widget holt nie selbst. Die App schreibt eine Zeitleiste mit einem Eintrag je Tag ab Mitternacht, danach steht „Plan nicht aktuell“, statt einen alten Tag als heute zu zeigen. Die App schreibt die Zeitleiste in zwei Fällen:

- beim Öffnen, höchstens alle 60 s;
- nach einem Hintergrund-Lauf, höchstens alle 30 Minuten.

Antippen öffnet die App, und die lädt neu. Nach dem Entkoppeln steht im Widget, dass man koppeln soll. Ein Serverfehler lässt den letzten Stand stehen.

**Erster Build mit dem Widget von Hand:** `npm run build:prod` interaktiv. EAS legt dabei das Profil für die Erweiterung `com.sniixx.sync.widget` und die App Group `group.com.sniixx.sync` an. Bis das einmal geschehen ist, scheitert der automatische Neubau (`--non-interactive`). Auf iOS 16 läuft die App wie bisher, nur ohne Widget.

**Prüfen ohne Telefon:** `tests/widgetAnsicht.test.mjs` übersetzt das Widget wie Babel für die Erweiterung und rendert jede Grösse und Seite, hell und dunkel, in derselben JS-Umgebung wie `WidgetsJSRuntime.swift`. Der Test fängt damit den häufigsten Fehler: Die Widget-Funktion darf nichts ausserhalb ihrer selbst nennen, also keine Imports und keine Konstanten auf Modulebene. Sonst bleibt das Widget auf dem Gerät leer. Wie es auf einem echten iPhone aussieht, zeigt erst ein Build.

## Android (Health Connect, seit 31.10.2026)

**Wozu:** Samsung Galaxy Watch, Zepp/Amazfit, Xiaomi, Pixel Watch/Fitbit und alles andere, das nur auf dem Telefon in Health Connect schreibt. Garmin, Strava und Polar laufen auch auf Android über den Server und brauchen die App nicht; schreibt eine direkt verbundene Quelle zusätzlich nach Health Connect, lässt der Server ihre Werte dort aus (`direktVerbunden` in `web/lib/healthConnect/abbildung.ts`), sonst stünde dieselbe Einheit doppelt da.

**Was Health Connect liefert** (Recherche 31.10.2026): Samsung Trainings, Puls, Schlaf mit Phasen, SpO2, Gewicht, Körperfett, Schritte — **keine HRV und keinen Ruhepuls**. Pixel Watch/Fitbit alles inklusive HRV und Ruhepuls. Zepp und Xiaomi Schritte, Puls, Schlaf (von den Herstellern nicht genau belegt). **Huawei gar nicht** (schreibt nicht nach Health Connect).

**Server:** `POST /api/connections/health-connect/sync` (Format `hc1`, gzip erkannt an den Magic Bytes), Quelle „Health Connect“, Verbindung `health_connect`. Die Logik in `web/lib/healthConnect/` (`format.ts`, `abbildung.ts`, `verarbeite.ts`, `stand.ts`). Der Server löscht im Fenster nur, was eine Art als `vollstaendig` gemeldet hat — ein entzogenes Recht löscht nie die Trainings der Woche.

**Rechte** (`app.config.ts`, `HEALTH_CONNECT_RECHTE`): genau die 15 gelesenen Typen plus „Im Hintergrund lesen“. `READ_HEALTH_DATA_HISTORY` fragt die App **bewusst nicht** an: `react-native-health-connect` 4.1.3 meldet es nie als erteilt (Issue #276), und ein Gesundheitsrecht ohne Verwendung lehnt Googles Prüfung ab. Damit gibt Health Connect beim ersten Lauf 30 Tage vor der ersten Freigabe her. Wächter: `tests/plattform.test.mjs` (Rechte = gelesene Typen, kein fremder Import je Plattform).

**Bauen und verteilen:**

1. `npm run build:android:apk` — Profil `preview`, eine installierbare APK für die ersten Tests und den Sideload. Beim ersten Mal fragt EAS „Generate a new Android Keystore?“ → **Yes**; EAS bewahrt den Schlüssel auf (ohne ihn gibt es für diese App nie wieder ein Update).
2. Den Link der APK (oder später den Opt-in-Link des geschlossenen Tests) als `SYNC_APP_ANDROID_URL` in Vercel. Ohne die Variable zeigt `/verbindungen` den Kopplungsweg, aber keinen Installationslink.
3. Für Google Play: `npm run build:android:prod` (AAB), dann Play Console. Vorher die Gesundheits-Deklaration (App content → Health apps) mit einer Begründung je Recht, der Datenschutzerklärung und dem Data-Safety-Formular. Die Texte und alle Schritte stehen in [../ANLEITUNG-GERAETE-SCHLUESSEL.md](../ANLEITUNG-GERAETE-SCHLUESSEL.md), Teil B.

**Hintergrund:** Health Connect weckt keine App bei neuen Daten. Es gibt nur das Öffnen und die WorkManager-Aufgabe (`expo-background-task`, frühestens alle 15 Minuten, Android entscheidet). Samsung legt Apps nach drei Tagen ohne Öffnen schlafen, wenn der Akku „optimiert“ ist — die App und `/verbindungen` sagen dem Athleten, dass er sie auf „Nicht eingeschränkt“ stellt.

**Was am 31.10.2026 NICHT geprüft ist:** kein einziger Build, kein echtes Telefon. Geprüft sind die Umwandlung gegen die Typen der Bibliothek, der Lauf mit Adapter-Attrappen, der Server gegen die lokale Datenbank und das Manifest per prebuild. Deshalb steht Health Connect in `web/lib/geraeteStand.ts` auf **bald**, bis ein echtes Konto geliefert hat.

## Was die App NICHT tut

- nichts nach Health oder Health Connect schreiben (iPhone: kein Update-Entitlement; Android: nur `READ_*`-Rechte)
- Gesundheitsdaten zwischenspeichern — ein fehlgeschlagener Upload lässt den Anker bzw. die Liste des Geschickten stehen, der nächste Lauf liest dieselben Daten nochmals
- bei gesperrtem iPhone lesen — das kann keine App; die Nacht kommt beim ersten Entsperren
- Hochfrequenz-Typen (Puls, Schritte, Energie, Distanz …) auf dem iPhone weiter als **90 Tage** zurücklesen — Entscheid vom 07.09.2026 nach dem ersten echten Sync: die Watch schreibt sie minütlich, die volle Historie wären dutzende Läufe à 20 MB. Der Server nennt das Fenster je Typ (`typeLookbackDays`), die App setzt HealthKits Datumsfilter. Alles andere kommt vollständig.
- auf Android Rohdaten schicken: Puls, Distanz und Leistung einer Einheit kommen als 5-Sekunden-Verlauf nur aus der App, die die Einheit geschrieben hat; Schritte und aktive Kalorien als Tagessumme, die Health Connect selbst entdoppelt
- den Upload unverpackt schicken: seit dem 07.09. gzip (`src/komprimiere.ts`, rund ein Zehntel der Grösse), mit einmaligem Rückfall auf Klartext, falls der Server 400/415 antwortet
