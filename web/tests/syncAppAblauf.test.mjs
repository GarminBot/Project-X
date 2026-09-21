// Die Frist des Beta-Builds — rein (lib/syncAppStand.ts syncAppAblauf), und
// dass /admin (lib/healthkit/verarbeite.ts) dieselbe Rechnung benutzt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { syncAppAblauf, TESTFLIGHT_LAUFZEIT_TAGE } = await import("../lib/syncAppStand.ts");

const T = 86_400_000;
const jetzt = Date.parse("2026-09-21T12:00:00Z");
const meta = (tageSeitBuild, app = "1.0 (7)") => ({
  syncApp: { letzterLauf: { at: new Date(jetzt - 60_000).toISOString(), app }, builds: { [app]: new Date(jetzt - tageSeitBuild * T).toISOString() } },
});

test("ohne Build-Aufzeichnung nichts; sonst Resttage aus 90 minus Tagen seit erstem Kontakt", () => {
  assert.equal(syncAppAblauf(null, jetzt), null);
  assert.equal(syncAppAblauf({ syncApp: { letzterLauf: { at: "2026-09-21T11:00:00Z", app: "1.0 (7)" } } }, jetzt), null, "Altbestand ohne builds");
  assert.equal(syncAppAblauf({ syncApp: { letzterLauf: { at: "x", app: "1.0 (7)" }, builds: { "1.0 (6)": "2026-08-01T00:00:00Z" } } }, jetzt), null, "ein anderer Build zaehlt nicht");
  const a = syncAppAblauf(meta(10), jetzt);
  assert.equal(a.tage, TESTFLIGHT_LAUFZEIT_TAGE - 10);
  assert.equal(a.ton, "gut");
  assert.match(a.satz, /noch 80 Tage/);
});

test("die Toene: gut > 14 Tage, warn bis 14, schlecht ab 0 — und der Satz sagt, wer etwas tun kann", () => {
  assert.equal(syncAppAblauf(meta(75), jetzt).ton, "gut");
  const warn = syncAppAblauf(meta(80), jetzt);
  assert.equal(warn.tage, 10);
  assert.equal(warn.ton, "warn");
  assert.match(warn.satz, /in 10 Tagen ab/);
  assert.match(warn.satz, /Betreiber/);
  assert.equal(syncAppAblauf(meta(89), jetzt).satz.includes("in 1 Tag ab"), true);
  const um = syncAppAblauf(meta(90), jetzt);
  assert.equal(um.tage, 0);
  assert.equal(um.ton, "schlecht");
  assert.match(um.satz, /abgelaufen/);
  assert.match(um.satz, /startet nicht mehr/);
  assert.equal(syncAppAblauf(meta(100), jetzt).tage, -10);
});

test("/admin rechnet nicht selbst: lib/healthkit/verarbeite.ts bezieht Laufzeit und Ablauf aus lib/syncAppStand.ts", () => {
  const quelle = readFileSync(new URL("../lib/healthkit/verarbeite.ts", import.meta.url), "utf8");
  assert.match(quelle, /export \{ TESTFLIGHT_LAUFZEIT_TAGE \} from "@\/lib\/syncAppStand"/);
  assert.match(quelle, /syncAppAblauf\(/);
  assert.ok(!/TESTFLIGHT_LAUFZEIT_TAGE - Math\.floor/.test(quelle), "die Rechnung steht ein zweites Mal in verarbeite.ts");
  const seite = readFileSync(new URL("../app/verbindungen/page.tsx", import.meta.url), "utf8");
  assert.match(seite, /ablauf=\{syncAppAblauf\(meta\)\}/, "/verbindungen gibt die Frist nicht an die Karte weiter");
});
