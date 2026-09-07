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
// Warum ueber die Objective-C-Laufzeit statt `import ReactNativeHealthkit`:
// der Import kompilierte (Modulname stimmt), zog aber die Swift-Schnittstelle
// des Pods und damit das clang-Modul NitroModules ins App-Target — dessen
// Header brauchen C++ (<functional>), und das App-Target kompiliert Swift ohne
// C++-Interop. EAS-Build vom 07.09.2026: "'functional' file not found — could
// not build Objective-C module 'NitroModules'". Die Klasse ist `@objc public`
// (BackgroundDeliveryManager.swift), heisst zur Laufzeit "<Pod-Modul>.<Klasse>"
// und laesst sich darum ohne jeden Import ueber NSClassFromString + perform
// erreichen. Fehlt sie (Bibliothek umbenannt), passiert nichts — aber es
// steht im Geraete-Log, statt still zu scheitern.
//
// Plain JavaScript (CommonJS), KEIN TypeScript: Expo laedt lokale Plugins per
// require, und ein .ts-Plugin braeuchte einen Transpile-Hook, den es beim
// Prebuild auf EAS nicht gibt.

"use strict";

// Foundation liefert NSClassFromString/NSSelectorFromString/NSLog. In der
// Vorlage kommt es zwar ueber `import React` mit — aber ausdruecklich ist
// robuster als "zufaellig re-exportiert", und es zieht kein C++ nach.
const IMPORT_ZEILE = "import Foundation";

// Pod-Modul "ReactNativeHealthkit" (s.name im Podspec), Klasse ohne @objc(Name).
const KLASSE = "ReactNativeHealthkit.BackgroundDeliveryManager";

const AUFRUF = [
  "    // HealthKit Background Delivery: Observer VOR dem JS-Start registrieren.",
  "    // Ueber die ObjC-Laufzeit, ohne `import ReactNativeHealthkit` — der Import",
  "    // zieht NitroModules (C++) ins App-Target. Siehe plugins/appDelegateHook.js.",
  `    if let hkKlasse: AnyClass = NSClassFromString("${KLASSE}"),`,
  '       let hkManager = (hkKlasse as AnyObject).perform(NSSelectorFromString("shared"))?.takeUnretainedValue() as? NSObject {',
  '      _ = hkManager.perform(NSSelectorFromString("setupBackgroundObservers"))',
  "    } else {",
  '      NSLog("[AI-Coach Sync] BackgroundDeliveryManager nicht gefunden — kein Hintergrund-Start")',
  "    }",
  "",
  "",
].join("\n");

/**
 * @param {string} contents Inhalt der AppDelegate.swift
 * @returns {{ contents: string, eingefuegt: boolean, grund?: string }}
 */
function fuegeHealthKitHookEin(contents) {
  if (contents.includes("setupBackgroundObservers")) {
    return { contents, eingefuegt: false, grund: "schon vorhanden" };
  }
  // Erste Zeilen im Rumpf von didFinishLaunchingWithOptions — die Signatur ist
  // in der SDK-57-Vorlage mehrzeilig, deshalb bis zur oeffnenden Klammer.
  const rumpf = /(func application\([^{]*didFinishLaunchingWithOptions[^{]*\{)\n/;
  if (!rumpf.test(contents)) {
    return { contents, eingefuegt: false, grund: "didFinishLaunchingWithOptions nicht gefunden — Vorlage geaendert?" };
  }
  let out = contents.replace(rumpf, `$1\n${AUFRUF}`);
  // Import hinter der ersten import-Zeile ("internal import Expo" in SDK 57).
  if (!out.includes(IMPORT_ZEILE)) {
    out = out.replace(/^((?:internal |public )?import [^\n]+\n)/m, `$1${IMPORT_ZEILE}\n`);
  }
  return { contents: out, eingefuegt: true };
}

module.exports = { fuegeHealthKitHookEin, KLASSE };
