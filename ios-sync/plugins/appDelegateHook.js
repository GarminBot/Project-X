// Die Textaenderung an der AppDelegate.swift — als reine Funktion, damit sie
// ohne Expo pruefbar ist (tests/appDelegateHook.test.mjs gegen die echte
// SDK-57-Vorlage).
//
// Warum das ueberhaupt noetig ist: das ausgelieferte app.plugin.js von
// @kingstinct/react-native-healthkit ruft `setupBackgroundObservers()` NICHT
// in der AppDelegate auf — nur das app.plugin.ts tut das, und das laedt Expo
// nicht. Ohne den Aufruf startet iOS die App bei neuen Health-Daten zwar im
// Hintergrund, aber niemand registriert die Observer neu: der Hintergrund
// laeuft dann nur, solange die App nie beendet wurde.
//
// Plain JavaScript (CommonJS), KEIN TypeScript: Expo laedt lokale Plugins per
// require, und ein .ts-Plugin braeuchte einen Transpile-Hook, den es beim
// Prebuild auf EAS nicht gibt.

"use strict";

const IMPORT_ZEILE = "import ReactNativeHealthkit";
const AUFRUF = "    BackgroundDeliveryManager.shared.setupBackgroundObservers()\n";

/**
 * @param {string} contents Inhalt der AppDelegate.swift
 * @returns {{ contents: string, eingefuegt: boolean, grund?: string }}
 */
function fuegeHealthKitHookEin(contents) {
  if (contents.includes("setupBackgroundObservers()")) {
    return { contents, eingefuegt: false, grund: "schon vorhanden" };
  }
  // Erste Zeile im Rumpf von didFinishLaunchingWithOptions — die Signatur ist
  // in der SDK-57-Vorlage mehrzeilig, deshalb bis zur oeffnenden Klammer.
  const rumpf = /(func application\([^{]*didFinishLaunchingWithOptions[^{]*\{)\n/;
  if (!rumpf.test(contents)) {
    return { contents, eingefuegt: false, grund: "didFinishLaunchingWithOptions nicht gefunden — Vorlage geaendert?" };
  }
  let out = contents.replace(rumpf, `$1\n${AUFRUF}`);
  // Import hinter der ersten import-Zeile ("internal import Expo" in SDK 57).
  // Swift verlangt den Modulnamen des Pods: ReactNativeHealthkit. Sollte der
  // erste EAS-Build mit "no such module" scheitern, diese Zeile entfernen —
  // der Aufruf selbst braucht den Import nur, wenn die Klasse nicht ohnehin
  // ueber den Bridging-Header sichtbar ist.
  if (!out.includes(IMPORT_ZEILE)) {
    out = out.replace(/^((?:internal |public )?import [^\n]+\n)/m, `$1${IMPORT_ZEILE}\n`);
  }
  return { contents: out, eingefuegt: true };
}

module.exports = { fuegeHealthKitHookEin };
