// Eine neue Sportart ist ein neuer Eintrag im Sportprofil, sonst nichts.
//
// Der Test traegt Rudern ein, BEVOR ein anderes Modul geladen wird: genau so, als stuende es in der
// Datei. Danach muss jede Stelle, die eines der acht Felder braucht, ihre Antwort von dort haben. Die
// Werte sind erfunden und absichtlich anders als bei jeder bestehenden Sportart.
import { test } from "node:test";
import assert from "node:assert/strict";

const { SPORT_PROFILE, ...sp } = await import("../lib/sportProfil.ts");
const z = (wert) => ({ wert, quelle: "Startwert", geprueft: "2026-12-26" });
SPORT_PROFILE.rudern = {
  id: "rudern",
  name: "Rudern",
  auch: ["rudergeraet"],
  messgroessen: [{ disziplin: "rudern", reihenfolge: ["tempo", "anstrengung"], tempoEinheit: "min/500 m" }],
  belastung: { stoss: false, stossFamilien: [], mskAnteil: z(0.5), signatur: null },
  steigerung: { einheit: "km", anteil: z(0.07), hoechstens: null },
  tests: { auftrag: "2000 m auf Zeit am Rudergeraet.", laktat: true, protokolle: [{ kennung: "2000m", label: "2000-m-Test", faktor: z(0.9), sport: "rudern" }] },
  folgetage: { harteTage: z(3), ruhetageJeWoche: z(2) },
  uebertragbarkeit: { familien: ["sonst"], enthaelt: [], disziplinen: [{ kennung: "rowing", name: "Rudern" }], fuehrung: "limiter", ergaenzt: [{ familie: "rad", wofuer: "Grundlage ohne Ruecken", quelle: "Startwert" }] },
  bausteine: {
    woche: Object.fromEntries(["einsteiger", "amateur", "elite"].map((l) => [l, { lit: `Lange Ausfahrt ${l}`, hit: `Streckenschlaege ${l}`, kpi: "2000-m-Zeit" }])),
    familien: [],
    schwelle: [{ name: "Drei mal zehn", struktur: "3×10 min", band: "an der Schwelle", pause: "3 min", zweck: "Probe" }],
    einheiten: [{ id: "pyramide", name: "Pyramide", format: "1-2-3-2-1 min hart", zweck: "Probe", hart: true }],
  },
  lastmass: { reihenfolge: ["anstrengung"] },
  merkmale: ["ausdauerkern", "maximalkraft"],
};

const fw = await import("../lib/framework.ts");
const { testBefehl } = await import("../lib/zyklus.ts");
const { grundmodell } = await import("../lib/grundmodell.ts");
const { langeFolgen } = await import("../lib/folgetage.ts");
const { schwellenZusatz } = await import("../lib/einheitenFamilien.ts");
const mehrsport = await import("../lib/mehrsport.ts");

const HEUTE = "2026-10-05";

test("sie ist waehlbar und heisst richtig", () => {
  assert.ok(fw.istSport("rudern"));
  assert.equal(fw.sportLabel("rudern"), "Rudern");
  assert.equal(sp.zweitsportAus("Rudergerät"), "rudern");
  assert.equal(sp.sportProfil("Rudern").eigenes, true, "kein allgemeines Profil mehr");
});

test("Reihenfolge der Vorgabe und Einheit kommen aus dem Profil", () => {
  assert.deepEqual(sp.messgroessenFuer("rudern"), ["tempo", "anstrengung"]);
  assert.match(sp.profilBlock(["rudern"], "amateur"), /Vorgaben als Tempo \(min\/500 m\), sonst als Anstrengung \(RPE\)\./);
});

test("Steigerung, Folgetage und Test im Kontext", () => {
  const t = sp.profilBlock(["laufsport", "rudern"], "amateur");
  assert.match(t, /hoechstens 7 % mehr Kilometer/);
  assert.match(t, /hoechstens 3 hintereinander\./);
  assert.match(sp.profilBlock(["rudern"], "amateur"), /hoechstens 3 hintereinander, je Woche mindestens 2 Ruhetage/, "als Hauptsportart gelten auch die Ruhetage");
  assert.match(t, /Test: 2000 m auf Zeit am Rudergeraet\./);
  assert.match(t, /Pyramide \(1-2-3-2-1 min hart\)/);
  assert.match(t, /Ergaenzung rad: Grundlage ohne Ruecken/);
  assert.doesNotMatch(t, /keine eigenen Regeln/);
});

test("der Test der Testwoche und seine Umrechnung", () => {
  assert.match(testBefehl("rudern", "amateur"), /^2000 m auf Zeit am Rudergeraet\. Mit Laktatmessgeraet/);
  assert.equal(testBefehl("rudern", "einsteiger"), "2000 m auf Zeit am Rudergeraet.");
  assert.deepEqual(sp.testProtokolle("rudern").map((p) => [p.kennung, p.faktor.wert]), [["2000m", 0.9]]);
});

test("die Folgetage rechnet die Planpruefung mit ihrem Wert", () => {
  const verein = (n) => ({ date: `2026-10-0${n}`, sessionTyp: "fix", title: "Fussballtraining", detail: "", durationMin: 90 });
  const drei = [verein(6), verein(7), verein(8)];
  const k = { heute: HEUTE, mindestTage: 2 };
  assert.equal(langeFolgen(drei, k, { sport: "rudern" }).length, 0, "drei sind hier erlaubt");
  assert.equal(langeFolgen([...drei, verein(9)], k, { sport: "rudern" })[0].hoechstens, 3);
  assert.equal(langeFolgen(drei, k, { sport: "laufsport" }).length, 1);
});

test("Wocheninhalt, Schwellenform, Grundmodell und Kraft", () => {
  const text = fw.buildFrameworkContext("rudern", "amateur", null, [], HEUTE, undefined, 8);
  assert.match(text, /Rudern\/Amateur/);
  assert.match(text, /Lange Ausfahrt amateur \| HIT Streckenschlaege amateur \| KPI 2000-m-Zeit/);
  assert.equal(schwellenZusatz("rudern")[0].name, "Drei mal zehn");
  assert.equal(grundmodell("rudern"), "kontinuierlich");
  assert.equal(fw.hatMaximalkraftSlot("rudern"), true);
});

test("Mehrsport: ihre Disziplin zaehlt mit, die Fuehrung kommt aus dem Profil", () => {
  assert.deepEqual(mehrsport.disziplinenVon("laufsport", ["rudern"]), ["running", "rowing"]);
  assert.equal(mehrsport.limiterVerteilung("rudern"), true);
  assert.match(mehrsport.mehrsportRegeln({ sport: "laufsport", level: "amateur", disziplinen: ["running", "rowing"], mehrsport: true, blockwoche: false, wochenstunden: 8 }), /Rudern/);
});
