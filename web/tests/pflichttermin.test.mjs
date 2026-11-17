// Ein externer Pflichttermin von Dritten (lib/pflichttermin.ts, Fynns Delta vom 14.11.2026).
//
// Anlass aus seiner Gegenprobe eines MX-Kontos: ein Testtag des Nationalteams, den der Coach «auf
// morgen frueh» legen wollte. Der Termin ist nicht verschiebbar: er zaehlt als harter Tag ohne
// Taper (Prioritaet C), die zwei Tage davor bleiben ohne harte Einheit, und der Coach schlaegt nie
// vor, ihn zu verschieben oder auszulassen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FREI_DAVOR_TAGE, istPflichttermin, PFLICHTTERMIN_REGEL, pflichtterminAuftrag, pflichtterminBefunde } from "../lib/pflichttermin.ts";
import { baueWochenKontext } from "../lib/planPruefKontext.ts";
import { pruefePlan } from "../lib/planSanity.ts";
import { wettkampfText } from "../lib/planRender.ts";
import { RACE_TOOL } from "../lib/raceTool.ts";
import { computeTaper } from "../lib/framework.ts";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const TERMIN = { date: "2026-11-28", name: "Leistungstest Nationalteam" };
const zeile = (date, title, sessionTyp, mehr = {}) => ({ date, title, detail: "", sessionTyp, durationMin: 60, ...mehr });
const OHNE_HISTORIE = { tage: 0, einheiten: 0, minutenProWoche: 0, laengsteEinheitMin: 0, gruppen: [], hardware: { radPowermeter: false, laufLeistung: false } };

test("Die zwei Tage davor bleiben ohne harte Einheit", () => {
  assert.equal(FREI_DAVOR_TAGE, 2);
  const b = pflichtterminBefunde(
    [
      zeile("2026-11-25", "Schwelle 3×10 Min", "schwelle"),
      zeile("2026-11-26", "VO2max 4×4 Min", "hit"),
      zeile("2026-11-27", "MX Training", "z1z2"),
      zeile("2026-11-27", "Lockere Ausfahrt", "z1z2"),
      zeile("2026-11-26", "Schwelle", "schwelle", { outcome: "ausgefallen" }),
    ],
    [TERMIN],
    { ab: "2026-11-17" },
  );
  assert.deepEqual(b.map((x) => x.datum), ["2026-11-27", "2026-11-26"], "drei Tage davor ist frei, Ausgefallenes und Lockeres zaehlen nicht, ein Fahrtag schon");
  assert.match(b[0].text, /^Fr 27\.11\. «MX Training»: harte Einheit am Tag vor dem Pflichttermin «Leistungstest Nationalteam» \(Sa 28\.11\.\)\./);
  assert.match(b[1].text, /2 Tage vor dem Pflichttermin/);
  assert.match(b[0].athletenText, /^Die harte Einheit am Fr 27\.11\. liegt direkt vor deinem Pflichttermin «Leistungstest Nationalteam»\./);
  assert.deepEqual(pflichtterminBefunde([zeile("2026-11-26", "VO2max", "hit")], [TERMIN], { ab: "2026-11-27" }), [], "vor `ab` nicht");
  assert.equal(istPflichttermin({ kind: "pflichttermin" }), true);
  assert.equal(istPflichttermin({ kind: "wettkampf" }), false);
});

test("Der Auftrag nennt die Termine im Fenster, die Regel nie verschieben", () => {
  assert.match(pflichtterminAuftrag([TERMIN], "2026-11-23", "2026-11-29"), /PFLICHTTERMINE \(nicht verschiebbar\): Sa 28\.11\. Leistungstest Nationalteam\. Plane darum herum: in den 2 Tagen davor keine harte Einheit, am Tag danach locker oder Ruhe/);
  assert.match(pflichtterminAuftrag([TERMIN], "2026-11-16", "2026-11-26"), /Leistungstest Nationalteam/, "die zwei Tage davor liegen im Fenster");
  assert.equal(pflichtterminAuftrag([TERMIN], "2026-11-09", "2026-11-15"), "");
  assert.equal(pflichtterminAuftrag([TERMIN], "2026-11-30", "2026-12-06"), "", "ein Termin vor dem Fenster steht nicht im Auftrag");
  assert.match(pflichtterminAuftrag([TERMIN], "2026-11-29", "2026-12-06"), /Leistungstest Nationalteam/, "am Tag danach gilt er noch: locker oder Ruhe");
  assert.match(PFLICHTTERMIN_REGEL, /schlag nie vor, einen zu verschieben oder auszulassen/);
  assert.match(PFLICHTTERMIN_REGEL, /VOR der Belastung der medizinischen Betreuung bzw\. dem verantwortlichen Trainer vor Ort/);
  // Prioritaet C: kein Taper.
  assert.equal(computeTaper(3, "C", "amateur").phase, "keiner");
});

test("Im Pruef-Kontext: harter Tag beim Abstand mit eigenem Namen, Woche mit Pflichttermin, Warnung davor", () => {
  const races = [{ id: "p1", name: TERMIN.name, date: TERMIN.date, priority: "C", sport: "mx", kind: "pflichttermin" }];
  const k = baueWochenKontext({
    profile: { sport: "laufsport", level: "amateur", memberSince: new Date("2026-01-05T00:00:00Z"), birthYear: 1995, weeklyGoalHours: 8, trainingSkeleton: null, beschwerden: null, performanceSettings: null },
    races,
    heute: "2026-11-23",
    aktivitaeten: [],
    krank: false,
    terminTage: [],
  });
  assert.deepEqual(k.kontext.pflichttermine, [TERMIN]);
  assert.ok(k.kontext.wochen.renntage.has(TERMIN.date), "zaehlt als harter Tag wie ein Wettkampftag");
  assert.ok(k.kontext.abstand.pflichttage.has(TERMIN.date));
  assert.match(k.ausnahmen.find((x) => x.art === "wettkampf" && x.von === "2026-11-23").grund, /^Woche mit Pflichttermin \(Leistungstest Nationalteam\)$/);
  const plan = [
    zeile("2026-11-26", "VO2max 4×4 Min", "hit", { arbeitMin: 16 }),
    zeile("2026-11-29", "Schwelle 3×8 Min", "schwelle", { arbeitMin: 24 }),
  ];
  const befunde = pruefePlan(plan, OHNE_HISTORIE, k.kontext);
  const pflicht = befunde.filter((b) => b.art === "pflichttermin");
  assert.equal(pflicht.length, 1);
  assert.equal(pflicht[0].datum, "2026-11-26");
  assert.equal(pflicht[0].stufe, "warnung");
  const abstand = befunde.find((b) => b.abstand && b.abstand.nach === "2026-11-29");
  assert.ok(abstand, "die Schwelle am Tag danach bricht den Abstand");
  assert.match(abstand.text, /Pflichttermin/);
});

test("Plan, Kontext und Werkzeug nennen ihn, wie er ist", () => {
  assert.equal(
    wettkampfText({ wettkaempfe: [{ name: "Leistungstest Nationalteam", priority: "C", kind: "pflichttermin" }] }),
    " ⚑ PFLICHTTERMIN an diesem Tag (nicht verschiebbar): Leistungstest Nationalteam",
  );
  assert.equal(wettkampfText({ wettkaempfe: [{ name: "Stadtlauf", priority: "B", kind: "wettkampf" }] }), " ⚑ WETTKAMPF an diesem Tag: Stadtlauf (Prio B)");
  const kind = RACE_TOOL.input_schema.properties.kind;
  assert.ok(kind.enum.includes("pflichttermin"));
  assert.match(kind.description, /pflichttermin = ein Termin, den Dritte vorgeben und der nicht verschiebbar ist/);
  const tool = lies("../lib/raceTool.ts");
  assert.match(tool, /if \(input\.kind === "pflichttermin"\) \{[\s\S]{0,400}priority: "C",[\s\S]{0,200}kind: PFLICHTTERMIN_KIND,/);
  const coach = lies("../lib/coach.ts");
  assert.match(coach, /`- \$\{r\.date\}: PFLICHTTERMIN \$\{r\.name\} \(von Dritten vorgegeben, nicht verschiebbar/);
  assert.match(coach, /\(races\.some\(istPflichttermin\) \? `\\n\$\{PFLICHTTERMIN_REGEL\}` : ""\)/);
  const plan = lies("../lib/plan.ts");
  assert.match(plan, /wochenAuftrag \+= pflichtterminAuftrag\(wochenKontext\.kontext\.pflichttermine \?\? \[\], fenster\.von, fenster\.bis\);/);
  assert.match(plan, /\.\.\.pflichtterminBefunde\(r\.workouts, wochenKontext\?\.kontext\.pflichttermine \?\? \[\], \{ ab: fenster\.von \}\)\.map\(\(b\) => b\.text\),/);
  assert.match(lies("../components/plan/Wochenband.tsx"), /r\.kind === "pflichttermin" \? "Pflichttermin" : "Wettkampf"/);
});
