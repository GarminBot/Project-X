// Die Vorschritte des activity-check haben Grenzen je Takt, und das Zeitbudget
// des Athleten-Laufs rechnet ab dem Anfang der Invocation (Pruefer-Befund
// 01.12.2026). Vorher liefen Probezeit-Meldungen und Pausen-Erinnerungen je
// Konto nacheinander ohne Obergrenze VOR dem Budget — 14 bzw. 30 Tage nach dem
// Chlauslauf, wenn sie fuer alle Neuen am selben Tag faellig werden, stand der
// Sync aller Athleten.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { taktGrenze, gemischt, TAKT_HOECHSTENS, TAKT_FRIST_MS } = await import("../lib/taktGrenze.ts");
const { starteZeitbudget } = await import("../lib/cronBudget.ts");
const lies = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("taktGrenze: voll nach dem Deckel oder nach der Frist", () => {
  assert.equal(TAKT_HOECHSTENS, 10);
  assert.equal(TAKT_FRIST_MS, 10_000);
  let t = 0;
  const g = taktGrenze({ hoechstens: 2, uhr: () => t });
  assert.equal(g.voll(), false);
  g.gezaehlt();
  g.gezaehlt();
  assert.equal(g.voll(), true, "nach zwei Meldungen");
  const h = taktGrenze({ uhr: () => t });
  t = TAKT_FRIST_MS;
  assert.equal(h.voll(), true, "nach der Frist");
});

test("gemischt: niemand verhungert — ueber die Takte eines Tages kommt jedes Konto vorne an", () => {
  const konten = Array.from({ length: 30 }, (_, i) => i);
  const vorn = new Set();
  for (let takt = 0; takt < 78; takt++) for (const k of gemischt(konten).slice(0, 10)) vorn.add(k); // 8–21 Uhr, alle 10 Minuten
  assert.equal(vorn.size, 30);
  assert.deepEqual([...gemischt(konten)].sort((a, b) => a - b), konten, "nichts geht verloren");
});

test("Verdrahtung: beide Runden pruefen die Grenze vor jedem Konto, und nur Gesendetes belegt einen Platz", () => {
  for (const [datei, fn] of [
    ["lib/probezeitMail.ts", "export async function pruefeProbezeitMails("],
    ["lib/aboPauseErinnerung.ts", "export async function pruefePauseErinnerungen("],
  ]) {
    const s = lies(datei);
    const rumpf = s.slice(s.indexOf(fn));
    assert.match(rumpf, /for \(const k of \(takt\.mische \?\? gemischt\)\(kandidaten\)\) \{\n    if \(grenze\.voll\(\)\) break;/, `${datei}: keine Grenze vor dem Konto`);
    assert.match(rumpf, /grenze\.gezaehlt\(\)/, `${datei}: nichts belegt einen Platz`);
  }
  const mail = lies("lib/probezeitMail.ts");
  assert.match(mail, /if \(r\.status !== "schon-gesendet" && r\.status !== "nicht-faellig"\) gearbeitet = true;/);
});

test("das Zeitbudget rechnet ab dem Anfang der Invocation — die Vorschritte zaehlen mit", () => {
  const vor40s = Date.now() - 40_000;
  const b = starteZeitbudget(50_000, 20_000, 60_000, vor40s);
  assert.equal(b.reichtNoch(), false, "40 s Vorschritte plus 20 s Bedarf passen nicht mehr in 60 s");
  assert.ok(b.verbrauchtMs() >= 40_000);
  assert.equal(starteZeitbudget(50_000, 20_000, 60_000).reichtNoch(), true, "ohne Startzeit wie bisher");
  const route = lies("app/api/cron/activity-check/route.ts");
  const laufStart = route.indexOf("const laufStart = Date.now();");
  assert.ok(laufStart > 0 && laufStart < route.indexOf("await merkePuls("), "der Start steht nicht am Anfang des Laufs");
  assert.match(route, /starteZeitbudget\(TIME_BUDGET_MS, BEDARF_SYNC_MS, maxDuration \* 1000, laufStart\)/);
});
