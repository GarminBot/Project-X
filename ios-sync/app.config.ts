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
const BUNDLE_ID = process.env.SYNC_APP_BUNDLE_ID ?? "com.sniixx.sync";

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
  // 0.1.2 (24.09.2026): Name "Sniixx Sync", Icon ii, Umlaute im Health-Dialog,
  // KI-Hinweis und Datenschutz-Link — gebaut mit dem ersten Lauf nach EXPO_TOKEN.
  // 0.1.3 (01.10.2026): gesperrte Laeufe heissen "gesperrt" statt "nichts Neues"
  // und zaehlen nicht als Sync; die Nacht wird zuerst gelesen; ein Ereignis
  // waehrend eines Laufs bekommt seinen Nachlauf; Ereignisse im Protokoll.
  // Der Tester lief am 01.10. noch mit 0.1.1 — ob 0.1.2 je gebaut wurde, war
  // nicht nachzusehen; die eigene Nummer haelt den Fix trotzdem unterscheidbar.
  //
  // WARUM DIE VERSION MITWAECHST UND NICHT NUR DIE BUILD-NUMMER: der Server
  // vermerkt den Build unter meta.syncApp.builds[app.version]
  // (lib/healthkit/verarbeite.ts). Der Schluessel ist die VERSION — bliebe sie
  // gleich, waere von aussen nicht zu unterscheiden, ob ein Athlet den alten
  // oder den neuen Build hat. Genau das ist die Frage, die nach einem Fix
  // beantwortbar sein muss.
  version: "0.1.3",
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
  ],
  extra: {
    eas: {
      // Das EAS-Projekt @sniixx-intelligence/sniixx-intelligence, verknuepft am
      // 05.09.2026 (`eas init --account sniixx-intelligence`). Keine
      // Geheimnis — die Kennung steht auch in der Dashboard-URL. Die Umgebung
      // darf sie ueberschreiben (z.B. fuer ein Testprojekt).
      projectId: process.env.EAS_PROJECT_ID ?? "7f12105c-0af9-45d3-a2c9-f06ab0106281",
    },
  },
};

export default config;
