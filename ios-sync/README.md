# AI-Coach Sync (iOS)

Die Sync-App: liest Apple Health auf dem iPhone und schickt alles an den eigenen AI-Coach-Server (`web/`). Nur Transport — gerechnet wird auf dem Server. Der Plan und die Entscheidungen stehen in [../AUFTRAG-IOS-SYNC-APP.md](../AUFTRAG-IOS-SYNC-APP.md).

## Was hier liegt

| Datei | Zweck |
|---|---|
| `src/wire.ts` | Wire-Format v1 — spiegelt `web/lib/healthkit/batch.ts`, ohne Import über die Ordnergrenze |
| `src/kopplung.ts` | Kopplungs-Link `aicoach-sync://pair?token=…&url=…` zerlegen |
| `src/umwandlung.ts` | HealthKit-Sample → Wire (reine Funktionen) |
| `src/lauf.ts` | EIN Sync-Lauf: Handshake, Freigabe, Abfragen mit Zeitbudget, Upload in Stücken, **Anker erst nach Bestätigung** |
| `src/hk.ts` | der einzige Import von `@kingstinct/react-native-healthkit` |
| `src/speicher.ts` | Token im Schlüsselbund, Anker/Protokoll als Datei — keine Gesundheitsdaten |
| `src/sync.ts` | Verdrahtung + Sperre gegen parallele Läufe, Budgets je Auslöser (Vordergrund / Hintergrund-Wecker / Aufgabe) |
| `src/anstoss.ts` | Entpreller für Hintergrund-Ereignisse (ein Uhr-Sync weckt Dutzende Typen → ein Lauf) |
| `src/hintergrund.ts` | Phase 3: Abos auf die eingerichteten Typen, Abgleich der Typenliste nach jedem Lauf, BGTask-Aufgabe, Abschalten beim Entkoppeln |
| `App.tsx` | Koppeln · Status · Protokoll |
| `plugins/` | Config-Plugin: AppDelegate-Hook für Background Delivery (ruft `BackgroundDeliveryManager` über die ObjC-Laufzeit auf, ohne `import ReactNativeHealthkit` — der Import zog NitroModules/C++ ins App-Target), `UIBackgroundModes` (plain JS, weil Expo lokale Plugins per `require` lädt) |
| `tests/` | `node:test` ohne React Native — `npm test` |

## Prüfen ohne iPhone

```bash
npm test          # 26 Prüfungen: Wire, Kopplung, Umwandlung, Lauf, AppDelegate-Hook gegen die SDK-57-Vorlage
npm run typecheck
npx expo config --type introspect   # zeigt Entitlements, UIBackgroundModes, Freigabetext — so, wie EAS sie setzt
```

`expo prebuild` läuft auf Windows nicht; was das Plugin an der `AppDelegate.swift` ändert, prüft `tests/appDelegateHook.test.mjs` gegen `tests/fixtures/AppDelegate.sdk57.swift` (aus `node_modules/expo/template.tgz`).

## Bauen (braucht die Apple-Developer-Mitgliedschaft und ein Expo-Konto)

1. `npx --yes eas-cli@latest login` (Browser-Anmeldung). Das EAS-Projekt ist bereits verknüpft: `@sniixx-intelligence/sniixx-intelligence`, Kennung in `app.config.ts` (05.09.2026). Ein anderes Projekt lässt sich über `EAS_PROJECT_ID` in der Umgebung vorgeben.
2. **Bundle-ID:** `com.sniixx.sync` in `app.config.ts` (oder `SYNC_APP_BUNDLE_ID`), Reverse-DNS zur Domain sniixx.com. EAS legt sie beim ersten Build im Apple-Portal an; später ändern heisst neue App.
3. `npm run build:dev` — Entwicklungs-Build (Dev-Client, Ad-hoc-Verteilung, auf das eigene iPhone per Link). Beim ersten Mal fragt EAS nach der Apple-ID und legt Zertifikat und Profil an.
4. Auf dem iPhone: Build installieren, `npx expo start --dev-client` am Rechner, App öffnen.
5. Für TestFlight: `npm run build:prod`, dann `npx --yes eas-cli@latest submit --platform ios --latest`. Die TestFlight-Adresse danach als `SYNC_APP_TESTFLIGHT_URL` in Vercel — `/verbindungen` zeigt dann den Link.

Die EAS-CLI holt `npx` beim Aufruf (`npx --yes eas-cli@latest`), sie ist **bewusst keine Abhängigkeit** der App: als devDependency zog sie 900 Pakete in jeden `npm ci` auf dem Builder, und eine optionale Peer-Abhängigkeit darin (`typescript ^5` gegen unser 6.0.3) liess npm 10 dort nach einem `typescript@5.9.3` verlangen, das der Lockfile nicht kannte (07.09.2026).

Der Gratis-Tarif von EAS erlaubt **15 iOS-Builds pro Monat** (Warteschlange, 20–90 Minuten). Deshalb steckt alles Native, das Phase 3 braucht, schon in diesem Build.

**90-Tage-Ablauf:** TestFlight-Builds laufen 90 Tage nach dem Upload ab. `.github/workflows/sync-app-rebuild.yml` baut am 1. jedes zweiten Monats neu und reicht ein — sobald `EXPO_TOKEN` als Repo-Secret liegt (Zugriff auf die Organisation) und die Apple-Zugangsdaten einmal interaktiv auf EAS hinterlegt sind. `/admin` zeigt, seit wann der laufende Build im Einsatz ist und wann er spätestens abläuft.

## Koppeln

Auf dem iPhone `/verbindungen` öffnen → „Auf diesem iPhone koppeln". Der Link öffnet die App und wird im Schlüsselbund abgelegt. Am Laptop: QR-Code scannen oder den Link in die App einfügen.

## Hintergrund (Phase 3)

Zwei Wege, beide ohne Zutun des Athleten:

1. **HealthKit Background Delivery.** Nach dem ersten Lauf richtet die App alle Typen nativ ein; iOS startet sie bei neuen Health-Daten für ein 25-Sekunden-Fenster — aber nur, solange das iPhone entsperrt war (Health-Daten sind gesperrt unlesbar) und die App nicht weggewischt wurde. Der Lauf im Fenster ist knapp budgetiert (7 s Abfragen, 6 s Upload, höchstens 2000 Samples); was nicht passt, holt der nächste Vordergrund-Lauf.
2. **BGTaskScheduler** (`expo-background-task`) als Netz — iOS plant ihn selbst, oft nur nachts.

Messen, ob es trägt: der Status-Bildschirm zählt „N× geweckt, zuletzt …", das Protokoll zeigt je Wecker „Wecker nach X s JS-Start, N Typen" (Untergrenze — den nativen Start davor sieht JS nicht). Der Messplan mit fünf Szenarien steht in [../AUFTRAG-IOS-SYNC-APP.md](../AUFTRAG-IOS-SYNC-APP.md), Phase 3.

## Was die App NICHT tut

- nichts nach Health schreiben (kein Update-Entitlement)
- Gesundheitsdaten zwischenspeichern — ein fehlgeschlagener Upload lässt den Anker stehen, der nächste Lauf liest dieselben Samples nochmals
- bei gesperrtem iPhone lesen — das kann keine App; die Nacht kommt beim ersten Entsperren
- Hochfrequenz-Typen (Puls, Schritte, Energie, Distanz …) weiter als **90 Tage** zurücklesen — Entscheid vom 07.09.2026 nach dem ersten echten Sync: die Watch schreibt sie minütlich, die volle Historie wären dutzende Läufe à 20 MB. Der Server nennt das Fenster je Typ (`typeLookbackDays`), die App setzt HealthKits Datumsfilter. Alles andere kommt vollständig.
- den Upload unverpackt schicken: seit dem 07.09. gzip (`src/komprimiere.ts`, rund ein Zehntel der Grösse), mit einmaligem Rückfall auf Klartext, falls der Server 400/415 antwortet
