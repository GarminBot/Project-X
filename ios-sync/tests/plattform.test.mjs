// Zwei Waechter fuer die gemeinsame App (iPhone + Android):
//
// 1. KEINE FREMDE BIBLIOTHEK JE PLATTFORM. @kingstinct/react-native-healthkit
//    hat kein Android-Modul, react-native-health-connect kein iOS-Modul. Wer
//    die fremde Bibliothek auf einer Plattform laedt, laesst die App beim
//    Start abstuerzen — und das zeigt erst ein Build auf dem Geraet. Geprueft
//    wird der ganze Importgraph ab dem Einstieg der Plattform
//    (src/einstieg.ios.ts / src/einstieg.android.ts), wie Metro ihn baut.
//
// 2. RECHTE = GELESENE TYPEN. Was im Manifest steht (app.config.ts), muss
//    genau das sein, was src/hc.ts liest — sonst lehnt Health Connect das
//    Lesen ab (Recht fehlt) oder Googles Pruefung die App (Recht ohne Zweck).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const WURZEL = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Relative Importe einer Datei (import/export … from, import("…")) — ohne Kommentare. */
function importe(datei) {
  const text = readFileSync(datei, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
  return [...text.matchAll(/(?:from\s+|import\s*\(\s*|import\s+)["']([^"']+)["']/g)].map((m) => m[1]);
}

function aufloesen(von, spec, plattform) {
  const basis = resolve(dirname(von), spec);
  for (const k of [`${basis}.${plattform}.ts`, `${basis}.${plattform}.tsx`, `${basis}.ts`, `${basis}.tsx`, join(basis, "index.ts")]) if (existsSync(k)) return k;
  return null;
}

/** Alle Pakete, die ab dem Einstieg erreichbar sind (Metro-Sicht: Plattform-Endung zuerst). */
function erreichbarePakete(plattform) {
  const start = join(WURZEL, "index.ts");
  const offen = [start];
  const gesehen = new Set();
  const pakete = new Set();
  while (offen.length) {
    const d = offen.pop();
    if (gesehen.has(d)) continue;
    gesehen.add(d);
    for (const spec of importe(d)) {
      if (spec.startsWith(".")) {
        const z = aufloesen(d, spec, plattform);
        assert.ok(z, `${d}: Import ${spec} nicht aufloesbar`);
        offen.push(z);
      } else pakete.add(spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0]);
    }
  }
  return { pakete, dateien: gesehen };
}

test("iPhone laedt nie Health Connect, Android nie HealthKit — ueber den ganzen Importgraphen", () => {
  const ios = erreichbarePakete("ios");
  const android = erreichbarePakete("android");
  assert.ok(ios.pakete.has("@kingstinct/react-native-healthkit"), "der iOS-Graph muss HealthKit erreichen — sonst prueft dieser Test nichts");
  assert.ok(android.pakete.has("react-native-health-connect"), "der Android-Graph muss Health Connect erreichen — sonst prueft dieser Test nichts");
  assert.equal(ios.pakete.has("react-native-health-connect"), false, "iOS erreicht react-native-health-connect");
  assert.equal(android.pakete.has("@kingstinct/react-native-healthkit"), false, "Android erreicht HealthKit — Absturz beim Start");
  assert.ok([...ios.dateien].some((d) => d.endsWith("einstieg.ios.ts")));
  assert.ok([...android.dateien].some((d) => d.endsWith("einstieg.android.ts")));
});

test("das Widget gibt es nur auf dem iPhone: Android erreicht expo-widgets und @expo/ui nie", () => {
  // Seit dem 16.12.2026 (widgets/SniixxWidget.tsx). Fuer Android sind beide
  // Pakete zusaetzlich aus dem Autolinking genommen (package.json, expo.autolinking)
  // — ein Import liefe dort ins Leere, das native Modul fehlt.
  const ios = erreichbarePakete("ios");
  const android = erreichbarePakete("android");
  assert.ok(ios.pakete.has("expo-widgets"), "der iOS-Graph muss das Widget erreichen — sonst prueft dieser Test nichts");
  assert.equal(android.pakete.has("expo-widgets"), false, "Android erreicht expo-widgets");
  assert.equal(android.pakete.has("@expo/ui"), false, "Android erreicht @expo/ui");
  const pkg = JSON.parse(readFileSync(join(WURZEL, "package.json"), "utf8"));
  assert.deepEqual([...(pkg.expo?.autolinking?.android?.exclude ?? [])].sort(), ["@expo/ui", "expo-widgets"]);
});

// recordType der Bibliothek → Name der Berechtigung im Manifest.
const RECHT = {
  ExerciseSession: "READ_EXERCISE",
  SleepSession: "READ_SLEEP",
  HeartRate: "READ_HEART_RATE",
  Distance: "READ_DISTANCE",
  ActiveCaloriesBurned: "READ_ACTIVE_CALORIES_BURNED",
  ElevationGained: "READ_ELEVATION_GAINED",
  Power: "READ_POWER",
  RestingHeartRate: "READ_RESTING_HEART_RATE",
  HeartRateVariabilityRmssd: "READ_HEART_RATE_VARIABILITY",
  Weight: "READ_WEIGHT",
  BodyFat: "READ_BODY_FAT",
  Vo2Max: "READ_VO2_MAX",
  OxygenSaturation: "READ_OXYGEN_SATURATION",
  RespiratoryRate: "READ_RESPIRATORY_RATE",
  Steps: "READ_STEPS",
};

test("das Manifest fordert genau die Typen an, die src/hc.ts liest — plus das Lesen im Hintergrund", () => {
  const hc = readFileSync(join(WURZEL, "src/hc.ts"), "utf8");
  const block = hc.slice(hc.indexOf("export const LESE_TYPEN"), hc.indexOf("];", hc.indexOf("export const LESE_TYPEN")));
  const gelesen = [...block.matchAll(/recordType: "([A-Za-z0-9]+)"/g)].map((m) => m[1]);
  assert.ok(gelesen.length >= 10, `nur ${gelesen.length} Typen in LESE_TYPEN gelesen`);
  for (const t of gelesen) assert.ok(RECHT[t], `kein Recht fuer ${t} bekannt — Tabelle im Test ergaenzen`);

  const cfg = readFileSync(join(WURZEL, "app.config.ts"), "utf8");
  const liste = cfg.slice(cfg.indexOf("const HEALTH_CONNECT_RECHTE"), cfg.indexOf("];", cfg.indexOf("const HEALTH_CONNECT_RECHTE")));
  const rechte = [...liste.matchAll(/"android\.permission\.health\.([A-Z0-9_]+)"/g)].map((m) => m[1]);
  assert.deepEqual(rechte.sort(), [...gelesen.map((t) => RECHT[t]), "READ_HEALTH_DATA_IN_BACKGROUND"].sort());
  // Nicht angefragt: die Bibliothek meldet es nie als erteilt (hc.ts) — ein
  // ungenutztes Gesundheitsrecht lehnt Googles Pruefung ab.
  assert.doesNotMatch(cfg, /READ_HEALTH_DATA_HISTORY/);
  assert.doesNotMatch(hc, /ReadHealthDataHistory" as const/);
  assert.match(cfg, /permissions: HEALTH_CONNECT_RECHTE/);
  assert.match(cfg, /"react-native-health-connect"/, "ohne das Plugin fehlt der Datenschutz-Intent im Manifest");
  assert.match(cfg, /minSdkVersion: 26/);
});

test("die iPhone-Einstellungen bleiben: HealthKit-Plugin, Hintergrund-Hook, Bundle-ID", () => {
  const cfg = readFileSync(join(WURZEL, "app.config.ts"), "utf8");
  assert.match(cfg, /"@kingstinct\/react-native-healthkit",/);
  assert.match(cfg, /"\.\/plugins\/withHealthKitBackground"/);
  assert.match(cfg, /bundleIdentifier: BUNDLE_ID/);
  // `||` seit dem 07.12.2026 (eine leere Umgebungsvariable ist keine Angabe,
  // tests/buildNummer.test.mjs) — die Bundle-ID selbst bleibt.
  assert.match(cfg, /SYNC_APP_BUNDLE_ID \|\| "com\.sniixx\.sync"/);
});
