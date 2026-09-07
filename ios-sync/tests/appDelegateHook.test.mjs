// Der AppDelegate-Hook (plugins/appDelegateHook.js) gegen die echte Vorlage
// von Expo SDK 57 (tests/fixtures/AppDelegate.sdk57.swift, aus
// node_modules/expo/template.tgz kopiert).
//
// Das ist der Ersatz fuer "expo prebuild --platform ios", das auf Windows
// nicht laeuft: EAS erzeugt in der Cloud genau diese Datei und laesst das
// Plugin darueber laufen. Wer die Vorlage mit einem SDK-Wechsel erneuert,
// muss diese Fixture mitziehen — sonst prueft der Test einen Text, den es
// nicht mehr gibt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

// CommonJS, wie Expo es laedt — kein Loader, kein TypeScript.
const { fuegeHealthKitHookEin, KLASSE } = createRequire(import.meta.url)("../plugins/appDelegateHook.js");
const VORLAGE = readFileSync(new URL("./fixtures/AppDelegate.sdk57.swift", import.meta.url), "utf8");

test("der Hook landet in didFinishLaunchingWithOptions, Foundation hinter der ersten import-Zeile", () => {
  const r = fuegeHealthKitHookEin(VORLAGE);
  assert.equal(r.eingefuegt, true, r.grund);
  const zeilen = r.contents.split("\n");
  assert.equal(zeilen[0], "internal import Expo");
  assert.equal(zeilen[1], "import Foundation");
  // Aufruf als erste Zeilen IM Rumpf von didFinishLaunchingWithOptions.
  const i = zeilen.findIndex((z) => z.includes("didFinishLaunchingWithOptions launchOptions"));
  assert.ok(i > 0);
  assert.equal(zeilen[i + 1].trim(), ") -> Bool {");
  assert.match(zeilen[i + 2], /^ {4}\/\/ HealthKit Background Delivery/);
  assert.equal(zeilen[i + 5], `    if let hkKlasse: AnyClass = NSClassFromString("${KLASSE}"),`);
  assert.equal(zeilen[i + 7], '      _ = hkManager.perform(NSSelectorFromString("setupBackgroundObservers"))');
  // Danach geht die Vorlage unveraendert weiter.
  assert.equal(zeilen[i + 11], "");
  assert.equal(zeilen[i + 12], "    let delegate = ReactNativeDelegate()");
  // Und NICHT in einer der anderen application(...)-Ueberladungen.
  assert.equal(r.contents.split("setupBackgroundObservers").length - 1, 1);
});

test("kein Import des Pod-Moduls — der zog NitroModules (C++) ins App-Target", () => {
  const r = fuegeHealthKitHookEin(VORLAGE).contents;
  // Nur echte import-Anweisungen zaehlen — der Kommentar im Hook nennt den
  // Import absichtlich beim Namen.
  assert.doesNotMatch(r, /^s*import ReactNativeHealthkit/m);
  assert.doesNotMatch(r, /^s*import NitroModules/m);
  // Der Laufzeitname ist Pod-Modul + Klasse, so wie der Podspec (s.name) und
  // die @objc-Klasse ohne @objc(Name) ihn ergeben.
  assert.equal(KLASSE, "ReactNativeHealthkit.BackgroundDeliveryManager");
});

test("idempotent: ein zweiter Lauf aendert nichts", () => {
  const einmal = fuegeHealthKitHookEin(VORLAGE).contents;
  const zweimal = fuegeHealthKitHookEin(einmal);
  assert.equal(zweimal.eingefuegt, false);
  assert.equal(zweimal.grund, "schon vorhanden");
  assert.equal(zweimal.contents, einmal);
});

test("eine fremde AppDelegate ohne didFinishLaunchingWithOptions wird gemeldet, nicht halb bearbeitet", () => {
  const r = fuegeHealthKitHookEin("import UIKit\nclass AppDelegate {}\n");
  assert.equal(r.eingefuegt, false);
  assert.match(r.grund, /didFinishLaunchingWithOptions/);
  assert.equal(r.contents, "import UIKit\nclass AppDelegate {}\n", "unveraendert zurueck, kein halber Import");
});
