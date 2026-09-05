// Expo-Config-Plugin: der AppDelegate-Hook fuer HealthKit Background Delivery
// plus die Hintergrund-Modi, die expo-background-task braucht.
//
// Laeuft bei JEDEM prebuild (also bei jedem EAS-Build) und ist idempotent —
// zweimal anwenden aendert nichts. Die eigentliche Textaenderung steht in
// appDelegateHook.js, damit sie ohne Expo pruefbar ist.
//
// Reihenfolge in app.config.ts: NACH "@kingstinct/react-native-healthkit"
// (das setzt die Entitlements) — dieses Plugin ergaenzt nur, was dort fehlt.
// Plain JavaScript, siehe appDelegateHook.js, Kopf.

"use strict";

const { withAppDelegate, withInfoPlist } = require("expo/config-plugins");
const { fuegeHealthKitHookEin } = require("./appDelegateHook");

/** @type {import("expo/config-plugins").ConfigPlugin} */
const withHealthKitBackground = (config) => {
  config = withAppDelegate(config, (mod) => {
    const r = fuegeHealthKitHookEin(mod.modResults.contents);
    if (!r.eingefuegt && r.grund !== "schon vorhanden") {
      // Nicht still: ohne den Hook laeuft der Hintergrund nur, solange die App
      // nie beendet wurde — von aussen nicht von "funktioniert" unterscheidbar.
      throw new Error(`[ios-sync] AppDelegate-Hook nicht eingefuegt: ${r.grund}. Vorlage in plugins/appDelegateHook.js pruefen.`);
    }
    mod.modResults.contents = r.contents;
    return mod;
  });
  config = withInfoPlist(config, (mod) => {
    const modes = new Set(mod.modResults.UIBackgroundModes ?? []);
    // "fetch" und "processing" fuer BGTaskScheduler (expo-background-task,
    // Phase 3). HealthKit Background Delivery selbst braucht keinen Modus,
    // nur das Entitlement — das setzt das Paket-Plugin.
    modes.add("fetch");
    modes.add("processing");
    mod.modResults.UIBackgroundModes = [...modes];
    return mod;
  });
  return config;
};

module.exports = withHealthKitBackground;
