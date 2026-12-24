// Dashboard ohne verbundene Datenquelle: oben ein Hinweis «Verbinde deine Uhr»
// mit Knopf nach /verbindungen (Chlauslauf-Audit, 01.12.2026). Vorher stand
// die Handlung ganz unten unter «Letzte Aktivitäten».
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { hatDatenquelle, istDatenquelle } = await import("../lib/datenquelle.ts");
const { garminNeuVerbinden } = await import("../lib/garminWeg.ts");
const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("nur Uhr, Ring, Plattform oder Sync-App zaehlen als Datenquelle", () => {
  assert.equal(hatDatenquelle([]), false);
  assert.equal(hatDatenquelle([{ provider: "telegram" }, { provider: "google_calendar" }, { provider: "intervals" }]), false, "Messenger, Kalender und Schreib-Ziel sind keine Quelle");
  // Seit dem 23.12.2026 liefert Strava dem Coach nichts (lib/stravaGrenze.ts): wer nur Strava
  // verbunden hat, soll den Hinweis «Verbinde deine Uhr» sehen.
  assert.equal(hatDatenquelle([{ provider: "strava" }]), false, "Strava ist keine Quelle fuer den Coach");
  for (const p of ["garmin", "apple_health", "health_connect", "polar", "coros", "wahoo", "zwift", "google_health"]) {
    assert.equal(istDatenquelle(p), true, p);
    assert.equal(hatDatenquelle([{ provider: "whatsapp" }, { provider: p, meta: p === "garmin" ? { weg: "offiziell" } : null }]), true, p);
  }
});

test("Garmin, das neu verbunden werden muss, zaehlt nicht als verbunden: dann steht der Hinweis da", () => {
  const lagen = [
    ["aus der Zeit des Passworts", { autoPushWorkouts: true }],
    ["ohne Angaben", null],
    ["von Garmin beendet", { weg: "offiziell", garminBeendetAm: "2027-02-01T08:00:00.000Z" }],
  ];
  for (const [lage, meta] of lagen) {
    const zeile = { provider: "garmin", meta };
    assert.equal(garminNeuVerbinden(zeile), true, lage);
    assert.equal(hatDatenquelle([zeile, { provider: "telegram" }]), false, lage);
    assert.equal(hatDatenquelle([zeile, { provider: "oura" }]), true, `${lage}, daneben liefert ein Ring`);
  }
  assert.equal(garminNeuVerbinden({ provider: "garmin", meta: { weg: "offiziell" } }), false, "ein geltender Zugang");
  assert.equal(garminNeuVerbinden({ provider: "zwift", meta: null }), false, "die Marke gibt es nur bei Garmin");
  assert.equal(garminNeuVerbinden(undefined), false, "gar keine Zeile");
});

test("Verdrahtung: der Hinweis steht oben, nur ohne Quelle, und fuehrt nach /verbindungen", () => {
  const seite = lies("app/page.tsx");
  const hinweis = seite.indexOf("{!quelleVerbunden ? (");
  assert.ok(hinweis > 0, "kein Hinweis ohne Quelle");
  assert.ok(hinweis < seite.indexOf("── TAGESFORM"), "der Hinweis steht nicht oben");
  const block = seite.slice(hinweis, seite.indexOf(") : null}", hinweis));
  // Mindestens 44 px Tippflaeche am Handy: knopf ist 3rem hoch, knopf-klein nur 2.25rem.
  assert.match(block, /href="\/verbindungen" className="knopf shrink-0"/, "der Knopf ist kleiner als 44 px");
  assert.match(lies("app/globals.css"), /\.knopf,\n\s*\.knopf-zweit \{\n\s*height: 3rem;/);
  assert.match(block, /Verbinde deine Uhr/);
  assert.match(seite, /const quelleVerbunden = hatDatenquelle\(connections\);/);
  // «verbunden mit …» neben dem Namen des Coachs sagt dasselbe wie der Hinweis.
  assert.match(seite, /const connectedDeviceNames = connections\s*\.filter\(\(c\) => !garminNeuVerbinden\(c\)\)/);
});
