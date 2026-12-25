// Folgetage (Validator 28, lib/folgetage.ts): wie viele Fahrtage oder harte Tage hintereinander stehen.
// Der Abstand harter Tage (lib/harteTage.ts) laesst Paare aus, an denen nur Gegebenes beteiligt ist;
// eine Reihe von vier Fahrtagen war damit kein Befund.
//
// Alle Daten erfunden. Mo 05.10.2026 bis So 11.10.2026.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// lib/plan.ts laedt die Datenbank beim Import. Nur gegen die lokale.
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
assert.match(process.env.DATABASE_URL ?? "", /localhost|127\.0\.0\.1/, "nur gegen die lokale Datenbank");

const { langeFolgen, folgeText } = await import("../lib/folgetage.ts");
const { STARTWERTE } = await import("../lib/startwerte.ts");
const { pruefePlan, folgetageBefunde } = await import("../lib/planSanity.ts");
const { stufeDesBefunds, neueVerstoesse } = await import("../lib/planAenderung.ts");
const { regelVerstoesseImVorschlag } = await import("../lib/plan.ts");
const { normalisiereSkelett } = await import("../lib/skeleton.ts");

const MO = "2026-10-05";
const tag = (n) => new Date(Date.parse(`${MO}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const [DI, MI, DO, FR, SA, SO] = [1, 2, 3, 4, 5, 6].map(tag);
const z = (date, sessionTyp, title, mehr = {}) => ({ date, sessionTyp, title, detail: "", ...mehr });
const fahrt = (date, mehr) => z(date, "hit", "MX Fahrtag: Motos", { arbeitMin: 40, ...mehr });
const verein = (date, mehr) => z(date, "fix", "Fussballtraining", { durationMin: 90, ...mehr });
const locker = (date) => z(date, "z1z2", "Lockerer Dauerlauf", { durationMin: 40 });
const ruhe = (date) => z(date, "ruhe", "Ruhetag", { durationMin: 0 });
const k = (mehr = {}) => ({ heute: MO, mindestTage: 2, ...mehr });
const reihen = (zeilen, mehr, a) => langeFolgen(zeilen, k(mehr), a).map((f) => `${f.was} ${f.tage.map((d) => d.slice(8)).join("+")}`);

test("Zwei Fahrtage oder feste harte Termine hintereinander sind normal, der dritte ist ein Befund", () => {
  assert.deepEqual([STARTWERTE.folgetage.fahrtage, STARTWERTE.folgetage.harteTage], [2, 2]);
  assert.deepEqual(reihen([fahrt(SA), fahrt(SO)]), []);
  assert.deepEqual(reihen([fahrt(DO), fahrt(FR), fahrt(SA), fahrt(SO)]), ["mx 08+09+10+11"]);
  assert.deepEqual(reihen([verein(DI), verein(MI), verein(DO)]), ["hart 06+07+08"]);
  assert.deepEqual(reihen([verein(DI), fahrt(MI), verein(DO)]), ["hart 06+07+08"], "gemischt zaehlt als harte Tage");
  assert.deepEqual(reihen([fahrt(DO), fahrt(FR), ruhe(SA), fahrt(SO)]), [], "ein Tag dazwischen beendet die Reihe");
  assert.deepEqual(reihen([fahrt(DO), z(FR, "schwelle", "Schwellenlauf", { arbeitMin: 24 }), fahrt(SA)]), [], "ein Reiz der Planung ist Sache des Abstands");
});

test("Gefahren zaehlt mit, auch ohne Planzeile; vorbei ist vorbei", () => {
  assert.deepEqual(reihen([fahrt(MI)], { heute: MI }, { fahrtage: new Set([MO, DI]) }), ["mx 05+06+07"]);
  assert.deepEqual(reihen([fahrt(MO), fahrt(DI), fahrt(MI), locker(DO)], { heute: DO }), []);
});

test("Wettkampf, Lager, Rennserie, Blockwoche und eine eigene Regel sind ausgenommen", () => {
  const vier = [fahrt(DO), fahrt(FR), fahrt(SA), fahrt(SO)];
  assert.deepEqual(reihen([fahrt(DO), fahrt(FR), z(SA, "wettkampf", "Rennen"), fahrt(SO)]), []);
  assert.deepEqual(reihen(vier, { renntage: new Set([SA]) }), []);
  assert.deepEqual(reihen(vier, { ausgenommenAm: () => true }), []);
  assert.deepEqual(reihen(vier, { blockwocheAm: () => true }), []);
  assert.deepEqual(reihen(vier, {}, { eigene: new Set(["mx"]) }), [], "dafuer gibt es seine Regel (oder die seines Trainers)");
  assert.deepEqual(reihen(vier, {}, { eigene: new Set(["hart"]) }), ["mx 08+09+10+11"]);
});

// ── IM VALIDATOR ────────────────────────────────────────────────────────────

const LEER = { tage: 0, einheiten: 0, minutenProWoche: 0, laengsteEinheitMin: 0, gruppen: [], hardware: { radPowermeter: false, laufLeistung: false } };
const kontext = (mehr = {}) => ({ wochen: { heute: MO, soll: () => ({ kraft: null, qualitaet: null, ausnahmen: [] }), vergangenesGeliefert: true }, abstand: { mindestTage: 2 }, ...mehr });
const PLAN = [ruhe(MO), locker(DI), ruhe(MI), fahrt(DO), fahrt(FR), fahrt(SA), ruhe(SO)];

test("pruefePlan meldet die Reihe dem Coach mit allen Tagen, als Frage der Last, ohne Text fuer den Athleten", () => {
  const [b, ...mehr] = pruefePlan(PLAN, LEER, kontext()).filter((x) => x.folge);
  assert.equal(mehr.length, 0);
  assert.deepEqual(b.folge.tage, [DO, FR, SA]);
  assert.equal(b.text, folgeText({ was: "mx", tage: [DO, FR, SA], hoechstens: 2 }));
  assert.match(b.text, /^3 Fahrtage hintereinander: Do 08\.10\., Fr 09\.10\., Sa 10\.10\.\. Vorgesehen sind hoechstens 2 am Stueck/);
  assert.equal(b.athletenText, undefined);
  assert.equal(stufeDesBefunds(b), 4);
  const skelett = normalisiereSkelett({ eintraege: [], festeRegeln: [{ art: "folge", einheit: "mx", hoechstens: 3 }], gesetztAm: "2026-09-01", quelle: "chat" });
  assert.deepEqual(pruefePlan(PLAN, LEER, kontext({ skelett })).filter((x) => x.folge), [], "er hat es selbst festgelegt");
});

test("Neu ist die Reihe nur, wenn die Aenderung sie erzeugt oder verlaengert", () => {
  const ohne = PLAN.map((x) => (x.date === SA ? ruhe(SA) : x));
  const neu = (vorher, nachher, tage) => neueVerstoesse({ vorher: pruefePlan(vorher, LEER, kontext()), nachher: pruefePlan(nachher, LEER, kontext()), zeilenVorher: vorher, zeilenNachher: nachher, beruehrt: new Set(tage), heute: MO }).filter((x) => x.folge).length;
  assert.equal(neu(ohne, PLAN, [SA]), 1);
  assert.equal(neu(PLAN, PLAN.map((x) => (x.date === DI ? { ...locker(DI), durationMin: 50 } : x)), [DI]), 0, "sie stand schon da, und der Dienstag hat nichts damit zu tun");
  assert.equal(neu(PLAN, PLAN.map((x) => (x.date === DO ? { ...x, arbeitMin: 30 } : x)), [DO]), 0, "ein kuerzerer Fahrtag macht die Reihe nicht neu");
  const vier = PLAN.map((x) => (x.date === SO ? fahrt(SO) : x));
  assert.deepEqual([neu(vier, PLAN, [SO]), neu(vier, vier.map((x) => (x.date === DO ? ruhe(DO) : x)), [DO]), neu(PLAN, vier, [SO])], [0, 0, 1], "kuerzer ist nicht neu, laenger schon");
});

test("Der zweite Versuch der Planung bekommt sie nur, wenn ein Tag beweglich ist", () => {
  const offen = (plan) => folgetageBefunde(plan, kontext()).map((b) => b.offen);
  assert.deepEqual([offen(PLAN), offen(PLAN.map((x) => ({ ...x, pinned: true })))], [[true], [false]]);
  const vorschlag = PLAN.map((x) => ({ ...x, day: "", slot: "ganztags", watchEligible: false }));
  // Auch ohne eine einzige Abmachung im Wochenskelett.
  const zweiter = regelVerstoesseImVorschlag(vorschlag, [], null, "amateur", { von: MO, tage: 7 }, kontext());
  assert.equal(zweiter.length, 1, zweiter.join("\n"));
  assert.match(zweiter[0], /^3 Fahrtage hintereinander.*Leg einen davon auf einen anderen Tag\.$/);
  // Stehen alle drei fest, kann ein zweiter Versuch nichts daran aendern.
  const fest = PLAN.filter((x) => x.sessionTyp === "hit").map((x, i) => ({ ...x, id: `v${i}`, day: "", slot: "ganztags", watchEligible: false, pinned: true }));
  assert.deepEqual(regelVerstoesseImVorschlag(vorschlag, fest, null, "amateur", { von: MO, tage: 7 }, kontext()), []);
});
