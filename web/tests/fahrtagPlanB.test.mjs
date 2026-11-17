// Ein Fahrtag haengt an Strecke, Wetter, Motorrad und Transport (lib/fahrtagPlanB.ts, Fynns Delta
// vom 14.11.2026): Plan B je Fahrtag, und zwei Tage vorher die Frage, ob er stattfindet.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  FAHRTAG_FRAGE_KIND,
  MX_PLAN_B_AUFTRAG,
  fahrtagFrageText,
  fahrtagFuerFrage,
  fahrtageOhnePlanB,
  planBAus,
} from "../lib/fahrtagPlanB.ts";
import { baueWochenKontext } from "../lib/planPruefKontext.ts";
import { athletenZeile, pruefePlan } from "../lib/planSanity.ts";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const HEUTE = "2026-11-23";
const fahrtag = (date, detail = "") => ({ date, title: "MX Training (Strecke)", detail, sessionTyp: "hit", durationMin: 120 });

test("Ein Fahrtag ohne Plan B ist ein Befund; mit Plan B, ausgefallen, vor heute oder kein Fahrtag nicht", () => {
  const zeilen = [
    fahrtag("2026-11-24"),
    fahrtag("2026-11-26", "4 Motos à 20 Min, Starts. Plan B: 5×4 Min Ski-Ergometer, dazu Griffarbeit."),
    { ...fahrtag("2026-11-27"), outcome: "ausgefallen" },
    fahrtag("2026-11-20"),
    { date: "2026-11-25", title: "Lockere Ausfahrt Rad", detail: "", sessionTyp: "z1z2" },
    { date: "2026-11-28", title: "Locker aufs Rad statt «MX Training»", detail: "", sessionTyp: "z1z2" },
  ];
  const b = fahrtageOhnePlanB(zeilen, HEUTE);
  assert.deepEqual(b.map((x) => x.datum), ["2026-11-24"]);
  assert.match(b[0].text, /^Di 24\.11\. «MX Training \(Strecke\)»: kein Plan B/);
  assert.match(MX_PLAN_B_AUFTRAG, /^\n\nPLAN B JE FAHRTAG: Jeder Fahrtag endet im detail mit «Plan B: …»/);
  assert.match(MX_PLAN_B_AUFTRAG, /nie nur ein lockerer Lauf/);
});

test("Auf /plan steht er nicht, im Kontext fuer den Coach schon", () => {
  const k = baueWochenKontext({
    profile: { sport: "mx", level: "amateur", memberSince: new Date("2026-01-05T00:00:00Z"), birthYear: 1995, weeklyGoalHours: 8, trainingSkeleton: null, beschwerden: null, performanceSettings: null },
    races: [],
    heute: HEUTE,
    aktivitaeten: [],
    krank: false,
    terminTage: [],
    rennserien: [],
  }).kontext;
  const ohne = { tage: 0, einheiten: 0, minutenProWoche: 0, laengsteEinheitMin: 0, gruppen: [], hardware: { radPowermeter: false, laufLeistung: false } };
  const befunde = pruefePlan([fahrtag("2026-11-24")], ohne, k).filter((x) => /kein Plan B/.test(x.text));
  assert.equal(befunde.length, 1);
  assert.equal(athletenZeile(befunde[0]), null);
  const lauf = baueWochenKontext({
    profile: { sport: "laufsport", level: "amateur", memberSince: new Date("2026-01-05T00:00:00Z"), birthYear: 1995, weeklyGoalHours: 8, trainingSkeleton: null, beschwerden: null, performanceSettings: null },
    races: [], heute: HEUTE, aktivitaeten: [], krank: false, terminTage: [], rennserien: [],
  }).kontext;
  assert.deepEqual(pruefePlan([fahrtag("2026-11-24")], ohne, lauf).filter((x) => /kein Plan B/.test(x.text)), [], "nur MX");
});

test("Die Frage zwei Tage vorher: der richtige Tag, der Plan B im Text, zwei Knoepfe", () => {
  const zeilen = [fahrtag("2026-11-25", "4 Motos. Plan B: 5×4 Min Ski-Ergometer, dazu Griffarbeit."), fahrtag("2026-11-26")];
  assert.equal(fahrtagFuerFrage(zeilen, HEUTE).date, "2026-11-25");
  assert.equal(fahrtagFuerFrage(zeilen, "2026-11-22"), null, "drei Tage vorher noch nicht");
  assert.equal(fahrtagFuerFrage([{ ...zeilen[0], outcome: "ausgefallen" }], HEUTE), null);
  assert.equal(planBAus(zeilen[0].detail), "5×4 Min Ski-Ergometer, dazu Griffarbeit");
  const t = fahrtagFrageText(zeilen[0]);
  assert.match(t, /^Am Mi 25\.11\. steht ein Fahrtag im Plan \(«MX Training \(Strecke\)»\)\. Klappt es mit Strecke, Wetter, Motorrad und Transport\?/);
  assert.match(t, /gilt dein Plan B: 5×4 Min Ski-Ergometer, dazu Griffarbeit\./);
  assert.match(t, /\[\[antworten: Klappt\|Klappt nicht\]\]$/);
  assert.match(fahrtagFrageText(zeilen[1]), /lege ich den Reiz frühzeitig aufs Rad oder aufs Ergometer\./);
  assert.equal(FAHRTAG_FRAGE_KIND, "fahrtag-frage");
});

test("Verdrahtung: Auftrag im Neuaufbau, Befund in der Pruefung, Frage im Planlauf", () => {
  assert.match(lies("../lib/plan.ts"), /if \(profile\.sport === "mx"\) wochenAuftrag \+= MX_PLAN_B_AUFTRAG;/);
  assert.match(lies("../lib/planSanity.ts"), /befunde\.push\(\.\.\.pruefePlanB\(plan, ctx\)\);/);
  const route = lies("../app/api/cron/plan-review/route.ts");
  assert.match(route, /const fahrtagFrage = await pflegeFahrtagFrage\(userId, planProfil\);/);
  const pflege = lies("../lib/fahrtagFragePflege.ts");
  assert.match(pflege, /if \(profile\.sport !== "mx"\) return null;/);
  assert.match(pflege, /if \(await wurdeGesendet\(userId, FAHRTAG_FRAGE_KIND, fahrtag\.date\)\) return null;/);
  assert.match(pflege, /if \(minute < 8 \* 60 \|\| minute >= 20 \* 60\) return/);
  assert.match(pflege, /const darf = await darfProaktiv\(userId, FAHRTAG_FRAGE_KIND\);\n\s*if \(!darf\.erlaubt\) return/);
  assert.match(pflege, /await import\("\.\/athletenMeldung"\)/, "dynamisch, sonst Importkreis");
});
