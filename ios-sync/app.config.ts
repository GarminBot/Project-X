// Expo-Konfiguration der Sync-App. TypeScript statt app.json, damit die
// Begruendungen neben den Werten stehen duerfen und die Bundle-ID aus der
// Umgebung kommen kann.
//
// Alles Native, das Phase 3 (Hintergrund) braucht, ist ABSICHTLICH schon
// drin: Entitlement Background Delivery, UIBackgroundModes, BGTask-Kennung,
// der AppDelegate-Hook. Phase 3 wird damit reines JavaScript — sie kostet
// keinen EAS-Build mehr (15 pro Monat, je 20-90 Minuten).

import type { ExpoConfig } from "expo/config";

// Bundle-ID: einmal gewaehlt, bleibt sie. EAS legt sie beim ersten Build im
// Apple-Portal an, TestFlight kennt die App unter genau dieser Kennung.
// Vor dem ERSTEN Build aendern ist gratis — danach waere es eine neue App.
// Reverse-DNS zur Domain sniixx.com; com.sniixx.app/.coach bleiben fuer die
// spaetere Haupt-App frei (Entscheid 05.09.2026).
// `||` statt `??`, hier und bei den beiden Kennungen weiter unten: eine LEERE
// Umgebungsvariable ist keine Angabe (siehe projectId am Ende der Datei).
const BUNDLE_ID = process.env.SYNC_APP_BUNDLE_ID || "com.sniixx.sync";

// Android (seit 31.10.2026): derselbe Paketname. Er ist bei Google Play wie
// die Bundle-ID bei Apple endgueltig, sobald die erste Version hochgeladen
// ist — und Health Connect bewilligt die Datentypen je Paketname.
const ANDROID_PACKAGE = process.env.SYNC_APP_ANDROID_PACKAGE || "com.sniixx.sync";

// Was die App in Health Connect liest — genau die Liste in src/hc.ts
// (LESE_TYPEN), dazu das Lesen im Hintergrund. Jede Berechtigung braucht
// in der Play-Deklaration eine konkrete Begruendung; mehr anfragen, als die
// App sichtbar braucht, ist ein Ablehnungsgrund. tests/hcBerechtigungen
// haelt beide Listen gleich.
const HEALTH_CONNECT_RECHTE = [
  "android.permission.health.READ_EXERCISE",
  "android.permission.health.READ_SLEEP",
  "android.permission.health.READ_HEART_RATE",
  "android.permission.health.READ_DISTANCE",
  "android.permission.health.READ_ACTIVE_CALORIES_BURNED",
  "android.permission.health.READ_ELEVATION_GAINED",
  "android.permission.health.READ_POWER",
  "android.permission.health.READ_RESTING_HEART_RATE",
  "android.permission.health.READ_HEART_RATE_VARIABILITY",
  "android.permission.health.READ_WEIGHT",
  "android.permission.health.READ_BODY_FAT",
  "android.permission.health.READ_VO2_MAX",
  "android.permission.health.READ_OXYGEN_SATURATION",
  "android.permission.health.READ_RESPIRATORY_RATE",
  "android.permission.health.READ_STEPS",
  "android.permission.health.READ_HEALTH_DATA_IN_BACKGROUND",
];

// Der Text im HealthKit-Freigabedialog. Bewusst konkret: die Freigabe deckt
// ALLE Typen ab, und wer sie erteilt, soll wissen, wohin die Daten gehen.
const HEALTH_HINWEIS =
  "Sniixx Sync liest deine Health-Daten (Training, Schlaf, Puls, Aktivität, Körperwerte) " +
  "und schickt sie an dein Sniixx-Konto, wo dein Coach sie auswertet, auch mit einem KI-Sprachmodell. " +
  "Auf dem iPhone wird nichts davon gespeichert.";

const config: ExpoConfig = {
  name: "Sniixx Sync",
  // Slug und Owner benennen das EAS-Projekt: @sniixx-intelligence/sniixx-intelligence
  // (bestehendes Projekt der Organisation, am 05.09.2026 so entschieden).
  // Der Slug ist nur die Adresse im Expo-Dashboard; der Name der App auf dem
  // iPhone ist `name` (umbenannt am 24.09.2026). Den Namen in
  // TestFlight setzt App Store Connect, nicht dieser Wert
  // (RELEASE-CHECKLISTE.md, Abschnitt 4).
  slug: "sniixx-intelligence",
  owner: "sniixx-intelligence",
  // 0.1.1: das Hintergrund-Budget (sync.ts) ist umverteilt — Upload 6 -> 12 s.
  //
  // BEWUSST WEITER 0.1.1 (Entscheid Fynn, 01.10.2026): Apple prueft fuer
  // externe TestFlight-Tester den ERSTEN Build jeder Versionsnummer; weitere
  // Builds derselben Nummer gehen meist ohne volle Pruefung durch. Die Nummern
  // 0.1.2 (Name "Sniixx Sync", Icon ii, Health-Dialog) und 0.1.3 (gesperrte
  // Laeufe, Nacht zuerst, Nachlauf) standen hier schon, gebaut wurde keine —
  // der erste Build danach (#5, 01.10.) traegt beides und bleibt bei 0.1.1.
  //
  // DER PREIS: der Server vermerkt Builds unter meta.syncApp.builds[app.version]
  // (lib/healthkit/verarbeite.ts) — an der Version allein ist #5 nicht von #4
  // zu unterscheiden. Erkennbar ist er am Protokoll: nur er schreibt
  // "gesperrt", "Schlaf dabei", "ohne Nachlauf". Braucht eine kuenftige
  // Aenderung den sauberen Nachweis, ist eine neue Nummer der Weg (dann mit
  // einer Beta-Pruefung rechnen).
  //
  // SEIT DEM BUILD VOM 07.12.2026 ist dieser Preis bezahlt: die App schickt
  // ihre Build-Nummer aus dem Binary mit (appInfo in src/sync.ts), der Server
  // vermerkt "0.1.1 (n)" und zaehlt die 90 Tage je Build. Derselbe Build traegt
  // das rote Zeichen und die Farben der App (src/farben.ts) und bleibt aus dem
  // Grund oben bei 0.1.1.
  version: "0.1.1",
  orientation: "portrait",
  icon: "./assets/icon.png",
  scheme: "aicoach-sync",
  userInterfaceStyle: "automatic",
  // Kein newArchEnabled, kein splash-Feld: seit SDK 57 ist die neue
  // Architektur immer an, und der Startbildschirm ist ein Plugin (unten).
  ios: {
    bundleIdentifier: BUNDLE_ID,
    supportsTablet: false,
    infoPlist: {
      // Kein eigener Verschluesselungscode (nur TLS) — spart die Export-Frage
      // bei jedem TestFlight-Upload.
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: ANDROID_PACKAGE,
    permissions: HEALTH_CONNECT_RECHTE,
    // Expos Vorgaben fuer Entwicklungs-Builds (Speicher, Overlay) braucht diese
    // App nicht — und Googles Pruefung fragt bei einer Gesundheits-App nach
    // jedem Recht, das sie nicht sichtbar nutzt.
    blockedPermissions: [
      "android.permission.READ_EXTERNAL_STORAGE",
      "android.permission.WRITE_EXTERNAL_STORAGE",
      "android.permission.SYSTEM_ALERT_WINDOW",
    ],
    // Das "ii" wie auf dem iPhone; der Grund in derselben Farbe wie die Kachel
    // des Bildes (Signalrot, web/public/marke/sniixx.svg), damit die runde oder
    // eckige Maske des Launchers keinen andersfarbigen Rand zeigt.
    // web/tests/marke.test.mjs haelt die beiden gleich. Die Expo-Vorlage
    // (assets/android-icon-*) bleibt ungenutzt.
    adaptiveIcon: { foregroundImage: "./assets/icon.png", backgroundColor: "#d92b20" },
  },
  plugins: [
    [
      "@kingstinct/react-native-healthkit",
      {
        NSHealthShareUsageDescription: HEALTH_HINWEIS,
        // Die App schreibt nie nach Health. Der Text muss TROTZDEM stehen:
        // App Store Connect prueft das Binary statisch, findet in der
        // HealthKit-Bibliothek die Schreibfunktionen (die wir nie aufrufen)
        // und lehnt den Build ohne Zweck-Text ab — "90683: Missing purpose
        // string in Info.plist", erster TestFlight-Upload 07.09.2026. Der
        // Text sagt deshalb ehrlich, dass nichts geschrieben wird.
        NSHealthUpdateUsageDescription:
          "Sniixx Sync schreibt keine Daten nach Apple Health. Dieser Hinweis ist nur nötig, " +
          "weil die verwendete Bibliothek auch Schreibfunktionen enthält.",
        background: true,
      },
    ],
    "expo-secure-store",
    // Kein expo-splash-screen-Plugin: das Paket ist keine direkte Abhaengigkeit
    // und laesst sich als Plugin nicht aufloesen (expo config wirft). Der
    // Standard-Startbildschirm reicht einer Sync-App; ein eigener kaeme mit
    // `npx expo install expo-splash-screen` und einem Eintrag hier.
    // Setzt UIBackgroundModes "processing" und die BGTask-Kennung — Phase 3.
    "expo-background-task",
    // Unser Hook: AppDelegate + "fetch" — NACH dem HealthKit-Plugin (Reihenfolge,
    // siehe Datei). Als Pfad, weil Expo lokale Plugins per require laedt.
    "./plugins/withHealthKitBackground",
    // Das Widget (seit 16.12.2026): Heute · Naechste Tage · Wettkampf
    // (widgets/SniixxWidget.tsx, Daten aus src/widget.ts). Das Plugin legt
    // eine Widget-Erweiterung als eigenes Ziel an, dazu die App-Gruppe, ueber
    // die App und Widget Daten teilen, und meldet beides EAS fuer die
    // Zertifikate (extra.eas.build.experimental.ios.appExtensions).
    //
    // ENDGUELTIG WIE DIE BUNDLE-ID: Kennung der Erweiterung und App-Gruppe
    // legt EAS beim ersten Build mit Widget im Apple-Portal an. Dieser erste
    // Build muss deshalb von Hand laufen (`npm run build:prod`), nicht im
    // automatischen Neubau — der fragt nichts und scheitert an den fehlenden
    // Profilen (README, "Widget").
    //
    // `name` ist der Name in createWidget — tests/widgetAnsicht.test.mjs haelt
    // beide gleich. `ansicht` laesst eine Kopie fest auf einer Seite stehen:
    // so laesst sich das Widget stapeln (Smart Stack) und wischen.
    //
    // Davor: das Push-Entitlement, das expo-widgets immer setzt, wieder weg
    // (Begruendung und Reihenfolge in der Datei).
    "./plugins/withOhnePush",
    [
      "expo-widgets",
      {
        bundleIdentifier: `${BUNDLE_ID}.widget`,
        groupIdentifier: `group.${BUNDLE_ID}`,
        widgets: [
          {
            name: "SniixxWidget",
            displayName: "Sniixx Plan",
            description: "Heute, die nächsten Tage und dein nächster Wettkampf.",
            ios: {
              supportedFamilies: ["systemSmall", "systemMedium", "systemLarge"],
              configuration: {
                title: "Ansicht",
                description: "Umschaltbar zeigt oben drei Reiter. Eine feste Seite eignet sich zum Stapeln.",
                parameters: {
                  ansicht: {
                    title: "Ansicht",
                    type: "enum",
                    default: "wechseln",
                    values: [
                      { name: "Umschaltbar", value: "wechseln" },
                      { name: "Heute", value: "heute" },
                      { name: "Nächste Tage", value: "tage" },
                      { name: "Wettkampf", value: "rennen" },
                    ],
                  },
                },
              },
            },
          },
        ],
      },
    ],
    // ── Android ──────────────────────────────────────────────────────────
    // Health Connect: haengt an die MainActivity den Intent fuer "Datenschutz"
    // im Freigabe-Dialog und den activity-alias ab Android 14 (Quelltext der
    // Bibliothek, app.plugin.js). Den Text zeigt AppAndroid.tsx zuoberst.
    "react-native-health-connect",
    // Health Connect laeuft ab API 26; Expo SDK 57 setzt 24. Nur Android —
    // der iOS-Build bleibt davon unberuehrt.
    ["expo-build-properties", { android: { minSdkVersion: 26 } }],
  ],
  extra: {
    eas: {
      // Das EAS-Projekt @sniixx-intelligence/sniixx-intelligence, verknuepft am
      // 05.09.2026 (`eas init --account sniixx-intelligence`). Keine
      // Geheimnis — die Kennung steht auch in der Dashboard-URL. Die Umgebung
      // darf sie ueberschreiben (z.B. fuer ein Testprojekt).
      //
      // `||`, NICHT `??`: der Rebuild-Lauf auf GitHub reicht das Secret
      // EAS_PROJECT_ID durch, und ein Secret, das es nicht gibt, kommt dort als
      // LEERE Zeichenkette an. Mit `??` ueberschrieb die leere Kennung die
      // feste, und der einzige automatische Neubau (01.11.2026) scheiterte mit
      // "EAS project not configured" — niemand merkte es, bis der Build fast
      // abgelaufen war. tests/buildNummer.test.mjs haelt das fest.
      projectId: process.env.EAS_PROJECT_ID || "7f12105c-0af9-45d3-a2c9-f06ab0106281",
    },
  },
};

export default config;
