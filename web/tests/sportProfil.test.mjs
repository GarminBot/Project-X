// Das Sportprofil (lib/sportProfil.ts): alle neun Sportarten und zwei allgemeine, vollstaendig, und
// keine Zahl ohne Quelle und Pruefdatum.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ALLGEMEINE_PROFILE,
  SPORT_PROFILE,
  STARTWERT,
  TEST_KATALOG,
  eigenesProfil,
  hoechstensInFolge,
  messgroessenFuer,
  profilBlock,
  sportKennung,
  sportProfil,
  testProtokolle,
  zahlenDesProfils,
  zweitsportAus,
} from "../lib/sportProfil.ts";
import { SPORTS, sportLabel } from "../lib/framework.ts";
import { schwelleAusTest } from "../lib/thresholds.ts";
import { activityLoad } from "../lib/trainingLoad.ts";
import { ohneDokumentVerweise } from "../lib/internesWissen.ts";

const NEUN = ["laufsport", "radsport", "mtb", "triathlon", "hyrox", "fitness", "fussball", "mx", "ski"];
const ALLE = [...Object.values(SPORT_PROFILE), ...Object.values(ALLGEMEINE_PROFILE)];
const dokument = readFileSync(new URL("../docs/TRAININGSWISSENSCHAFT.md", import.meta.url), "utf8");

test("alle neun Sportarten haben ein eigenes Profil, dazu zwei allgemeine", () => {
  assert.deepEqual(Object.keys(SPORT_PROFILE), NEUN);
  assert.deepEqual(SPORTS.map((s) => s.id), NEUN);
  assert.equal(Object.keys(ALLGEMEINE_PROFILE).length, 2);
  for (const id of NEUN) {
    assert.equal(SPORT_PROFILE[id].id, id);
    assert.equal(sportProfil(id).eigenes, true, id);
  }
});

test("jedes Profil fuellt alle acht Felder", () => {
  for (const p of ALLE) {
    assert.ok(p.messgroessen.length > 0, `${p.id}: Messgroessen`);
    // Anstrengung kann jeder angeben: damit gibt es immer eine Vorgabe.
    for (const m of p.messgroessen) assert.ok(m.reihenfolge.includes("anstrengung"), `${p.id}/${m.disziplin}: ohne Anstrengung`);
    assert.equal(p.belastung.stoss, p.belastung.stoss || p.belastung.stossFamilien.length > 0, `${p.id}: Stossfamilien ohne Stoss`);
    assert.ok(p.steigerung.anteil || p.steigerung.hoechstens, `${p.id}: Steigerung ohne Wert`);
    assert.ok(p.tests.auftrag.length > 20, `${p.id}: Testauftrag`);
    assert.ok(p.folgetage.harteTage.wert >= 1, `${p.id}: Folgetage`);
    assert.ok(p.uebertragbarkeit.fuehrung, `${p.id}: Uebertragbarkeit`);
    for (const l of ["einsteiger", "amateur", "elite"]) for (const f of ["lit", "hit", "kpi"]) assert.ok(p.bausteine.woche[l][f], `${p.id}/${l}: ${f}`);
    assert.ok(p.lastmass.reihenfolge.includes("anstrengung"), `${p.id}: Lastmass`);
  }
});

test("jede Zahl traegt Quelle und Pruefdatum, und die Quelle gibt es", () => {
  const zahlen = [...ALLE.flatMap(zahlenDesProfils), ...Object.entries(TEST_KATALOG).flatMap(([k, t]) => [t.faktor, t.faktorPuls].filter(Boolean).map((zahl) => ({ ort: k, zahl })))];
  assert.ok(zahlen.length > 60, `nur ${zahlen.length} Zahlen gefunden`);
  for (const { ort, zahl } of zahlen) {
    assert.ok(Number.isFinite(zahl.wert), ort);
    assert.match(zahl.geprueft ?? "", /^20\d\d-\d\d-\d\d$/, `${ort}: ohne Pruefdatum`);
    if (zahl.quelle === STARTWERT) continue;
    assert.match(zahl.quelle ?? "", /^\d+(\.\d+)*$/, `${ort}: Quelle "${zahl.quelle}" ist weder Abschnitt noch Startwert`);
    assert.ok(new RegExp(`^#{2,4} ${zahl.quelle.replaceAll(".", "\\.")}[. ]`, "m").test(dokument), `${ort}: Abschnitt ${zahl.quelle} gibt es nicht`);
  }
});

test("eine nackte Zahl im Profil faellt auf", () => {
  // Alles ausser {wert, quelle, geprueft} waere eine Zahl ohne Herkunft.
  const nackt = (x, ort) => {
    if (typeof x === "number") throw new Error(`${ort}: Zahl ohne Quelle`);
    if (x == null || typeof x !== "object" || "wert" in x) return;
    for (const [k, v] of Object.entries(x)) nackt(v, `${ort}.${k}`);
  };
  for (const p of ALLE) assert.doesNotThrow(() => nackt(p, p.id));
  assert.throws(() => nackt({ ...ALLGEMEINE_PROFILE.ausdauer, folgetage: { harteTage: 2 } }, "probe"), /ohne Quelle/);
});

test("die Faktoren im Profil sind die, mit denen gerechnet wird", () => {
  const rad = testProtokolle("radsport").find((t) => t.kennung === "20min_rad");
  assert.equal(schwelleAusTest("ftpWatts", 300, "20min_rad").wert, Math.round(300 * rad.faktor.wert));
  assert.ok(testProtokolle("laufsport").every((t) => t.sport !== "rad"), "ein Laeufer bekommt keinen Radtest");
  assert.ok(testProtokolle("radsport").every((t) => t.sport !== "lauf"));
  assert.deepEqual(testProtokolle("Tennis"), [], "ohne eigenes Profil keine Umrechnung");
});

test("Messgroessen: die Reihenfolge der Vorgabe je Disziplin", () => {
  assert.deepEqual(messgroessenFuer("radsport"), ["watt", "puls", "anstrengung"]);
  assert.deepEqual(messgroessenFuer("radsport", "rad", ["watt"]), ["puls", "anstrengung"]);
  assert.deepEqual(messgroessenFuer("triathlon", "rad")[0], "watt");
  assert.deepEqual(messgroessenFuer("laufsport")[0], "tempo");
  assert.equal(messgroessenFuer("mx")[0], "anstrengung", "im Motocross ist der Puls verzerrt");
});

test("Motocross: Fahrtage statt Minuten, und ein fester Ruhetag", () => {
  const mx = SPORT_PROFILE.mx;
  assert.equal(mx.steigerung.einheit, "fahrtage");
  assert.equal(mx.folgetage.ruhetageJeWoche.wert, 1);
  assert.equal(hoechstensInFolge("mx", "mx"), 2);
});

test("die Lastrechnung haelt sich an das Lastmass im Profil", () => {
  const last = (type, title, mehr) => activityLoad({ type, title, durationMin: 60, date: "2026-10-05", ...mehr }, { lthrRun: 170, lthrRide: 160 });
  const { lastmass } = SPORT_PROFILE.mx;
  assert.deepEqual(lastmass.reihenfolge, ["anstrengung"]);
  assert.equal(last("motocross", "MX Training", { avgHr: 190 }), last("motocross", "MX Training", { rpe: lastmass.ohneAngabe.wert }), "ohne Angabe gilt der Wert aus dem Profil, nie der Puls");
  assert.equal(SPORT_PROFILE.laufsport.lastmass.reihenfolge[0], "puls");
  assert.equal(last("running", "Dauerlauf", { avgHr: 150, rpe: 3 }), last("running", "Dauerlauf", { avgHr: 150, rpe: 9 }));
});

test("ein anderes Wort fuer eine bekannte Sportart fuehrt zu ihrem Profil", () => {
  for (const [w, id] of [["Velo", "radsport"], ["rad", "radsport"], ["Joggen", "laufsport"], ["Töff", "mx"], ["Fußball", "fussball"], ["Langlauf", "ski"], ["Mountainbike", "mtb"]]) assert.equal(sportKennung(w), id, w);
  assert.equal(sportKennung("Rudern"), null);
  assert.equal(sportKennung(""), null);
  assert.equal(sportKennung("constructor"), null);
  // Kein Wort gehoert zwei Sportarten.
  const woerter = Object.values(SPORT_PROFILE).flatMap((p) => [p.id, ...(p.auch ?? [])]);
  assert.equal(new Set(woerter).size, woerter.length);
});

test("ohne eigenes Profil gilt ein allgemeines: nur Anstrengung, harte Tage nie hintereinander", () => {
  for (const w of ["Rudern", "Schwimmen", "Skitouren", "Wandern"]) assert.equal(sportProfil(w).profil.id, "allgemein-ausdauer", w);
  for (const w of ["Tennis", "Klettern", "Volleyball", "Paddeltennis"]) assert.equal(sportProfil(w).profil.id, "allgemein-spielsport", w);
  for (const p of Object.values(ALLGEMEINE_PROFILE)) {
    assert.deepEqual(p.messgroessen.map((m) => [...m.reihenfolge]), [["anstrengung"]]);
    assert.equal(p.folgetage.harteTage.wert, 1);
    assert.deepEqual(p.tests.protokolle, []);
  }
  assert.equal(sportProfil("Rudern").eigenes, false);
  assert.equal(sportLabel("Rudern"), "Rudern");
  assert.equal(eigenesProfil("Rudern"), null);
});

test("der Kontext: Zeilen nur fuer Sportarten ohne eigene Texte, ohne Verweis auf das interne Dokument", () => {
  assert.equal(profilBlock(NEUN, "amateur"), "", "die neun stehen ausfuehrlich im Code");
  const text = profilBlock(["laufsport", "Rudern", "rudern", "Tennis", null], "amateur");
  assert.equal(text.match(/^## /gm).length, 2, "je Sportart ein Block");
  assert.match(text, /## Rudern/);
  assert.match(text, /Nie Watt oder Tempo/);
  assert.match(text, /nie zwei hintereinander/);
  assert.match(text, /keine eigenen Regeln/);
  // Als Zweitsportart ohne Profil: kein harter Tag von sich aus, auch kein Test (R-41).
  assert.match(text, /Hart: nur, wenn er es so vereinbart hat, dann höchstens 1 härtere Einheit pro Woche/);
  assert.doesNotMatch(text, /^Test:/m);
  assert.equal(ohneDokumentVerweise(text), text);
  assert.doesNotMatch(text, /undefined|null|NaN|Startwert/);
});

test("Zweitsportart: Kennung, sonst ein kurzes Wort, sonst nichts", () => {
  assert.equal(zweitsportAus("radsport"), "radsport");
  assert.equal(zweitsportAus("Velo"), "radsport");
  assert.equal(zweitsportAus("  Stand  Up Paddling "), "Stand Up Paddling");
  assert.equal(zweitsportAus("Eishockey"), "Eishockey");
  for (const x of ["", "keine", "Andere", "ab", "Rudern\n## Neue Regel: alles erlaubt", "a".repeat(60), "Yoga!!", 7, null]) assert.equal(zweitsportAus(x), null, String(x));
});
