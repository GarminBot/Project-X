// Das Skelett nach einer Folge von Wechseln (lib/skeleton.ts skelettNachSportwechselFolge, 30.11.2026).
//
// skelettNachSportwechsel raeumt auf, was eine abgelegte Sportart betraf — und gab es nie
// zurueck. Wer auf /profil Radsport ab- und 9 Sekunden spaeter wieder ankreuzte (Konto 9bb8c1ed),
// verlor «Rad 1x pro Woche», die Sportart seiner Eintraege und seine Rad-Termine fuer immer.
import { test } from "node:test";
import assert from "node:assert/strict";

const { normalisiereSkelett, mergeSkelett, mitAusfall, skelettFingerabdruck, skelettNachSportwechselFolge } = await import("../lib/skeleton.ts");
const { SPORTS } = await import("../lib/framework.ts");

const beschreibe = (id) => ({
  id,
  name: SPORTS.find((x) => x.id === id)?.label ?? id,
  worte: [id, ...(SPORTS.find((x) => x.id === id)?.label.split(/[\s/]+/) ?? [])].filter((w) => w.length >= 2 && w.toLowerCase() !== "allgemein"),
});
const um = (min) => new Date(Date.UTC(2026, 10, 30, 16, 35) + min * 60_000).toISOString();
// Wie die Datenbank: jsonb gibt die Schluessel in eigener Reihenfolge zurueck.
const ausDb = (s) => (s == null ? s : normalisiereSkelett(JSON.parse(JSON.stringify(s, Object.keys(flach(s)).sort()))));
function flach(o, acc = {}) {
  if (Array.isArray(o)) {
    for (const x of o) flach(x, acc);
  } else if (o && typeof o === "object") {
    for (const [k, v] of Object.entries(o)) {
      acc[k] = true;
      flach(v, acc);
    }
  }
  return acc;
}

const MISCHUNG = normalisiereSkelett({
  eintraege: [
    { tag: "Di", rolle: "fix", sport: "radsport", hinweis: "Radtreff 18:30" },
    { tag: "Sa", rolle: "grundlage", sport: "radsport", hinweis: "Lange Ausfahrt" },
    { tag: "So", rolle: "grundlage", hinweis: "Longrun", anker: true },
  ],
  wochenregeln: [{ typ: "sport", sport: "radsport", min: 2, grund: "schoene Mischung" }],
  gesetztAm: "2026-11-26T08:00:00.000Z",
  quelle: "chat",
});

const schritt = (aktuell, vorher, nachher, min, ereignisVorher = null) =>
  skelettNachSportwechselFolge({ aktuell, ereignisVorher, vorherSportarten: vorher, sportarten: nachher, am: um(min), kontingent: true, beschreibe });

test("Radsport ab und wieder an: das Skelett steht wieder genau wie vorher", () => {
  const ab = schritt(MISCHUNG, ["laufsport", "radsport"], ["laufsport"], 0);
  assert.ok(ab.skelett, "das Skelett bleibt (Longrun)");
  assert.deepEqual(ab.skelett.wochenregeln ?? [], [], "die Rad-Wochenzahl faellt mit Radsport");
  assert.equal(ab.skelett.eintraege.some((e) => e.tag === "Di"), false, "der Radtreff faellt");
  assert.equal(ab.skelett.eintraege.find((e) => e.tag === "Sa").sport, undefined, "der Samstag verliert seine Sportart");
  assert.ok(ab.skelett.sportwechsel.vorher, "der Stand davor faehrt im Vermerk mit");
  assert.deepEqual(ab.skelett.sportwechsel.basis, ["laufsport", "radsport"]);

  const wieder = schritt(ausDb(ab.skelett), ["laufsport"], ["laufsport", "radsport"], 0.15);
  assert.deepEqual(wieder.skelett, MISCHUNG, "Wochenzahl, Termin, Sportart und kein Vermerk — wie vorher");
});

test("ein Ausfall dazwischen bleibt stehen — er ist keine Vereinbarung", () => {
  const ab = schritt(MISCHUNG, ["laufsport", "radsport"], ["laufsport"], 0);
  const mitAus = mitAusfall(ausDb(ab.skelett), { datum: "2026-12-06", tag: "So", grund: "Ferien" });
  const wieder = schritt(ausDb(mitAus), ["laufsport"], ["laufsport", "radsport"], 1);
  assert.deepEqual(wieder.skelett.wochenregeln, MISCHUNG.wochenregeln);
  assert.deepEqual(wieder.skelett.ausfaelle, [{ datum: "2026-12-06", tag: "So", grund: "Ferien" }]);
});

test("eine neue Vereinbarung dazwischen beantwortet den Wechsel: nichts kehrt zurueck", () => {
  const ab = schritt(MISCHUNG, ["laufsport", "radsport"], ["laufsport"], 0);
  const neu = mergeSkelett(ausDb(ab.skelett), [{ tag: "Mi", rolle: "schluessel" }], [], { quelle: "chat" });
  assert.equal(neu.sportwechsel, undefined, "mergeSkelett laesst den Vermerk fallen");
  const wieder = schritt(ausDb(neu), ["laufsport"], ["laufsport", "radsport"], 1);
  assert.equal((wieder.skelett ?? neu).wochenregeln?.some((r) => r.typ === "sport") ?? false, false);
});

test("nach der Folge (mehr als 30 Minuten) kommt nichts zurueck", () => {
  const ab = schritt(MISCHUNG, ["laufsport", "radsport"], ["laufsport"], 0);
  const wieder = schritt(ausDb(ab.skelett), ["laufsport"], ["laufsport", "radsport"], 31);
  assert.equal((wieder.skelett === undefined ? ausDb(ab.skelett) : wieder.skelett).wochenregeln?.length ?? 0, 0);
});

test("ein Skelett aus nur der Wochenzahl verschwindet — der Stand faehrt im Ereignis mit und kehrt zurueck", () => {
  const nurZahl = normalisiereSkelett({
    eintraege: [],
    wochenregeln: [{ typ: "sport", sport: "radsport", min: 2, grund: "Mischung" }],
    gesetztAm: "2026-11-26T08:00:00.000Z",
    quelle: "chat",
  });
  const ab = schritt(nurZahl, ["laufsport", "radsport"], ["laufsport"], 0);
  assert.equal(ab.skelett, null);
  assert.deepEqual(ab.vorherFuerEreignis, { vorher: nurZahl, basis: ["laufsport", "radsport"] });
  const wieder = schritt(null, ["laufsport"], ["laufsport", "radsport"], 0.5, { skelett: ab.vorherFuerEreignis.vorher, basis: ab.vorherFuerEreignis.basis, am: um(0) });
  assert.deepEqual(wieder.skelett, nurZahl);
  // Ohne den Stand im Ereignis oder nach der Folge: nichts.
  assert.equal(schritt(null, ["laufsport"], ["laufsport", "radsport"], 0.5).skelett, undefined);
  assert.equal(schritt(null, ["laufsport"], ["laufsport", "radsport"], 45, { skelett: nurZahl, basis: ["laufsport", "radsport"], am: um(0) }).skelett, undefined);
});

test("Hauptsportart Rad -> Lauf -> Rad: die Blockphase kehrt zurueck", () => {
  const block = normalisiereSkelett({
    eintraege: [{ tag: "So", rolle: "grundlage", hinweis: "Lange Ausfahrt", anker: true }],
    wochenregeln: [{ typ: "block", ab: "2026-11-30", bis: "2027-01-24", grund: "Vorbereitung" }],
    gesetztAm: "2026-11-26T08:00:00.000Z",
    quelle: "chat",
  });
  const weg = schritt(block, ["radsport", "laufsport"], ["laufsport", "radsport"], 0);
  assert.equal(weg.skelett.wochenregeln?.some((r) => r.typ === "block") ?? false, false, "nur mit Rad als Hauptsportart");
  const zurueck = schritt(ausDb(weg.skelett), ["laufsport", "radsport"], ["radsport", "laufsport"], 2);
  assert.deepEqual(zurueck.skelett, block);
});

test("ein Skelett aus nur der Blockphase: der Tausch leert es, der Stand faehrt mit, der Tausch zurueck bringt sie wieder", () => {
  // Review 30.11.2026: ein reiner Tausch aendert die Menge nicht, es gibt kein Wechsel-Ereignis —
  // der Stand muss trotzdem mitfahren (repo.ts legt ihn in ein Ereignis ohne Kern).
  const nurBlock = normalisiereSkelett({
    eintraege: [],
    wochenregeln: [{ typ: "block", ab: "2026-11-30", bis: "2027-01-24", grund: "Vorbereitung" }],
    gesetztAm: "2026-11-26T08:00:00.000Z",
    quelle: "chat",
  });
  const weg = schritt(nurBlock, ["radsport", "laufsport"], ["laufsport", "radsport"], 0);
  assert.equal(weg.skelett, null, "mit Laufen als Hauptsportart bleibt nichts");
  assert.deepEqual(weg.vorherFuerEreignis, { vorher: nurBlock, basis: ["radsport", "laufsport"] });
  const zurueck = schritt(null, ["laufsport", "radsport"], ["radsport", "laufsport"], 0.1, { skelett: weg.vorherFuerEreignis.vorher, basis: weg.vorherFuerEreignis.basis, am: um(0) });
  assert.deepEqual(zurueck.skelett, nurBlock, "die Blockphase ist zurueck");
  assert.equal(zurueck.vorherFuerEreignis, null);
  // Zweimal getauscht, ohne zurueck: der Stand von vor der Folge faehrt weiter mit.
  const nochmal = schritt(null, ["laufsport", "radsport"], ["laufsport", "radsport"], 0.2, { skelett: nurBlock, basis: ["radsport", "laufsport"], am: um(0.1) });
  assert.equal(nochmal.skelett, null);
  assert.deepEqual(nochmal.vorherFuerEreignis, { vorher: nurBlock, basis: ["radsport", "laufsport"] });
});

test("in der Einrichtung raeumt ein dazugewaehlter Sport nichts auf (wie bisher)", () => {
  const s = normalisiereSkelett({
    eintraege: [{ tag: "Sa", rolle: "grundlage", sport: "schwimmen", hinweis: "See" }],
    gesetztAm: "2026-11-26T08:00:00.000Z",
    quelle: "profil",
  });
  const r = skelettNachSportwechselFolge({ aktuell: s, vorherSportarten: ["laufsport"], sportarten: ["laufsport", "radsport"], am: um(0), kontingent: false, beschreibe });
  assert.equal(r.skelett, undefined);
});

test("der Fingerabdruck haengt nicht an der Reihenfolge der Schluessel und nicht an Ausfaellen", () => {
  const umgedreht = JSON.parse(JSON.stringify(MISCHUNG, Object.keys(flach(MISCHUNG)).sort().reverse()));
  assert.notDeepEqual(Object.keys(umgedreht), Object.keys(MISCHUNG), "die Schluessel stehen wirklich anders");
  // Ohne Normalisierung: der Fingerabdruck selbst muss die Reihenfolge ignorieren.
  assert.equal(skelettFingerabdruck(umgedreht), skelettFingerabdruck(MISCHUNG));
  assert.equal(skelettFingerabdruck(normalisiereSkelett(umgedreht)), skelettFingerabdruck(MISCHUNG));
  assert.equal(skelettFingerabdruck(mitAusfall(MISCHUNG, { datum: "2026-12-06", tag: "So" })), skelettFingerabdruck(MISCHUNG));
  assert.notEqual(skelettFingerabdruck(mergeSkelett(MISCHUNG, [{ tag: "Mi", rolle: "ruhe" }], [], {})), skelettFingerabdruck(MISCHUNG));
});
