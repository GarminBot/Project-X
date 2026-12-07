// Die App meldet dem Server, welcher Build sie ist — daran zaehlt er die 90
// Tage eines TestFlight-Builds (web/lib/syncAppStand.ts).
//
// Bis zum 07.12.2026 kam die Nummer aus `expoConfig.ios.buildNumber`. Die steht
// in app.config.ts aber gar nicht: EAS vergibt sie beim Bauen (eas.json,
// appVersionSource "remote") und schreibt sie nur ins Binary. Die App schickte
// deshalb immer null, der Server kannte nur "0.1.1" und zaehlte seit dem
// ersten Build dieser Nummer.
//
// Auf dem Geraet laesst sich das hier nicht pruefen. Geprueft wird, was man am
// Schreibtisch brechen kann: die Quelle der Nummer und dass ihr natives Modul
// im Build steckt (ein Import ohne Abhaengigkeit stuerzt erst auf dem Geraet ab).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lies = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
const ohneKommentare = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

test("die Build-Nummer kommt aus dem Binary, auf dem iPhone und auf Android", () => {
  for (const datei of ["src/sync.ts", "src/hcSync.ts"]) {
    const q = ohneKommentare(lies(datei));
    assert.ok(q.includes('import * as Application from "expo-application";'), `${datei} laedt expo-application nicht`);
    assert.ok(q.includes("build: Application.nativeBuildVersion ??"), `${datei}: die Build-Nummer kommt nicht zuerst aus dem Binary`);
  }
});

// Der automatische Neubau (.github/workflows/sync-app-rebuild.yml) reicht die
// Secrets EAS_PROJECT_ID durch. Gibt es das Secret nicht, kommt es als leere
// Zeichenkette an — und ueberschrieb mit `??` die feste Kennung. Der Lauf vom
// 01.11.2026 scheiterte so mit "EAS project not configured".
test("eine leere Umgebungsvariable ueberschreibt keine Kennung — sonst scheitert der automatische Neubau", async () => {
  const namen = ["EAS_PROJECT_ID", "SYNC_APP_BUNDLE_ID", "SYNC_APP_ANDROID_PACKAGE"];
  const vorher = namen.map((n) => process.env[n]);
  try {
    for (const n of namen) process.env[n] = "";
    // Eigene Modul-Instanz (Abfrage-Teil), sonst kaeme die Fassung von oben aus dem Cache.
    const { default: leer } = await import("../app.config.ts?leereUmgebung");
    assert.equal(leer.extra.eas.projectId, "7f12105c-0af9-45d3-a2c9-f06ab0106281");
    assert.equal(leer.ios.bundleIdentifier, "com.sniixx.sync");
    assert.equal(leer.android.package, "com.sniixx.sync");
    // Und die Umgebung darf weiterhin ueberschreiben.
    process.env.EAS_PROJECT_ID = "testprojekt";
    const { default: gesetzt } = await import("../app.config.ts?gesetzteUmgebung");
    assert.equal(gesetzt.extra.eas.projectId, "testprojekt");
  } finally {
    namen.forEach((n, i) => (vorher[i] === undefined ? delete process.env[n] : (process.env[n] = vorher[i])));
  }
});

test("die Konfiguration nennt keine Build-Nummer — EAS vergibt sie, und expo-application ist eine Abhaengigkeit", async () => {
  const { default: config } = await import("../app.config.ts");
  assert.equal(config.ios.buildNumber, undefined, "steht hier eine Nummer, gilt sie nicht (appVersionSource remote) und taeuscht nur");
  assert.equal(config.android.versionCode, undefined);
  assert.equal(JSON.parse(lies("eas.json")).cli.appVersionSource, "remote");
  assert.ok(JSON.parse(lies("package.json")).dependencies["expo-application"], "ohne die Abhaengigkeit fehlt das native Modul im Build");
});
