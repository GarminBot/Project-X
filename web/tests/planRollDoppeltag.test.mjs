// Der naechtliche Plan kannte keinen Doppeltag (26.10.2026): sein Antwortschema
// hatte keinen slot, jeder gerollte Tag kam als EINE Einheit, und beim
// Ausbauen eines am/pm-Tages schrieb setPlannedWorkout auf die Morgenzeile.
// Bei Erich stand am 29.10. danach zweimal Kraft und kein Lauf.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const { normalisiereSkelett } = await import("../lib/skeleton.ts");
const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
// Noes Abmachung vom 26.10.2026, so wie das Werkzeug sie jetzt speichert.
const NOE = normalisiereSkelett({
  eintraege: [
    { tag: "Mo", rolle: "ruhe" },
    { tag: "Fr", rolle: "ruhe" },
  ],
  ausschluesse: [
    ...["Mi", "Do"].map((tag) => ({ tag, was: "doppel" })),
    ...["Di", "Mi", "Do", "Fr"].map((tag) => ({ tag, was: "vormittag" })),
  ],
  gesetztAm: "2026-10-26T17:41:00.000Z",
  quelle: "chat",
});

// Erichs Abmachung vom 22.10.2026 als Skelett: Di und Do je ein Paar.
const ERICH = normalisiereSkelett({
  eintraege: [
    { tag: "Mo", rolle: "ruhe" },
    { tag: "Di", slot: "am", rolle: "schluessel", sport: "laufsport" },
    { tag: "Di", slot: "pm", rolle: "athletik" },
    { tag: "Do", slot: "am", rolle: "grundlage", sport: "laufsport" },
    { tag: "Do", slot: "pm", rolle: "athletik" },
    { tag: "Fr", rolle: "grundlage", sport: "radsport" },
    { tag: "So", rolle: "ruhe" },
  ],
  gesetztAm: "2026-10-22T04:52:00.000Z",
  quelle: "chat",
});


test("Nachtlauf: zwei Eintraege werden ein Paar, einer die Einheit des Tages, fremde Tage fallen weg", async () => {
  const { rollZeilenJeTag } = await import("../lib/planRoll.ts");
  const erlaubt = new Set(["2026-11-03", "2026-11-05"]);
  const w = (date, title, extra = {}) => ({ date, title, detail: "x", durationMin: 60, watchEligible: true, watchSport: "running", slot: null, startTime: null, sessionTyp: "z1z2", ...extra });
  const tage = rollZeilenJeTag(
    [
      w("2026-11-03", "Sub-Schwelle", { sessionTyp: "schwelle" }),
      w("2026-11-03", "Kraft abends", { sessionTyp: "kraft", watchSport: "strength" }),
      w("2026-11-05", "Grundlauf", { slot: "am" }),
      w("2026-11-09", "nicht angefordert"),
    ],
    erlaubt,
    ERICH,
  );
  assert.deepEqual([...tage.keys()], ["2026-11-03", "2026-11-05"]);
  assert.deepEqual(tage.get("2026-11-03").map((r) => `${r.slot}:${r.title}`), ["am:Sub-Schwelle", "pm:Kraft abends"], "ohne slot vom Modell: erster morgens, zweiter abends");
  assert.deepEqual(tage.get("2026-11-05").map((r) => r.slot), ["ganztags"], "eine Einheit traegt keinen Tagesabschnitt");
  // Vertauschte Angabe des Modells bleibt so, wie sie gemeint war — am vor pm.
  const umgekehrt = rollZeilenJeTag([w("2026-11-03", "Kraft", { slot: "pm" }), w("2026-11-03", "Lauf", { slot: "am" })], erlaubt, ERICH);
  assert.deepEqual(umgekehrt.get("2026-11-03").map((r) => `${r.slot}:${r.title}`), ["am:Lauf", "pm:Kraft"]);
  // "nie vormittags": die fruehe Uhrzeit geht, der Morgen-Slot einer Einzel-Einheit auch.
  const noe = rollZeilenJeTag([w("2026-11-03", "Kraft", { slot: "am", startTime: "07:00" })], erlaubt, NOE);
  assert.deepEqual(noe.get("2026-11-03").map((r) => `${r.slot}|${r.startTime}`), ["ganztags|null"]);
});

test("Nachtlauf: das Antwortschema kennt slot und startTime als Pflichtfelder", async () => {
  const roh = lies("../lib/planRoll.ts");
  const schema = roh.slice(roh.indexOf("const ROLL_SCHEMA"), roh.indexOf("export type RollErgebnis"));
  // arbeitMin seit dem 11.11.2026 (R-84 Punkt 4, Mindestdosis): unter strict: true ebenfalls Pflicht und nullable.
  assert.match(schema, /required: \["date", "title", "detail", "durationMin", "arbeitMin", "watchEligible", "watchSport", "slot", "startTime", "sessionTyp"\]/);
});

test("Nachtlauf: ein fester Termin bleibt stehen, die eigene Einheit bekommt den anderen Tagesabschnitt", async () => {
  const { rollTagPlan } = await import("../lib/planRoll.ts");
  const istFest = (w) => w.sessionTyp === "fix";
  const eigene = (title, slot = "ganztags") => ({ title, detail: "", durationMin: 60, sessionTyp: "z1z2", slot, startTime: null, watchPlan: null });
  const lauf = { id: "lauf", slot: "am", title: "Lauf locker", sessionTyp: "z1z2" };
  const verein = { id: "verein", slot: "pm", title: "Vereinstraining (fix)", sessionTyp: "fix", startTime: "19:30" };

  // Ausbauen eines Paars mit Fixtermin am Abend: das Modell liefert nur den Lauf.
  const a = rollTagPlan([lauf, verein], [eigene("Grundlauf Z2, 75 Min")], istFest);
  assert.deepEqual(a.loeschen, [], "der Termin bleibt, die Morgenzeile wird ueberschrieben");
  assert.deepEqual(a.schreiben.map((z) => `${z.slot}:${z.title}`), ["am:Grundlauf Z2, 75 Min"]);

  // Ein fester Termin allein (ganztags, abends) und eine eigene Einheit: daraus wird ein Paar.
  const b = rollTagPlan([{ ...verein, slot: "ganztags" }], [eigene("Kraft")], istFest);
  assert.deepEqual(b.umslotten, [{ id: "verein", slot: "pm" }]);
  assert.deepEqual(b.schreiben.map((z) => z.slot), ["am"]);

  // Wiederholt das Modell nur den Termin, faellt die alte eigene Einheit weg — der Termin bleibt.
  const c = rollTagPlan([lauf, verein], [{ ...eigene("Vereinstraining"), sessionTyp: "fix" }], istFest);
  assert.deepEqual(c.loeschen, ["am"]);
  assert.deepEqual(c.schreiben, []);

  // Ohne festen Termin ersetzt die Antwort den ganzen Tag (der Fall vom 29.10.).
  const d = rollTagPlan([lauf, { id: "kraft", slot: "pm", title: "Kraft", sessionTyp: "kraft" }], [eigene("Lauf")], istFest);
  assert.deepEqual(d.loeschen.sort(), ["am", "pm"]);
  assert.deepEqual(d.schreiben.map((z) => z.slot), ["ganztags"]);

  // Plant das Modell neben dem festen Termin einen Ruhetag, ist der Termin der
  // Tag — kein Paar "morgens Ruhetag, abends Matchli" (Fynn, Mi 11.11.2026).
  const e = rollTagPlan([lauf, verein], [{ ...eigene("Ruhetag"), sessionTyp: "ruhe", durationMin: 0 }], istFest);
  assert.deepEqual(e.loeschen, ["am"], "die alte eigene Einheit faellt weg");
  assert.deepEqual(e.schreiben, [], "geschrieben wird nichts neben dem Termin");
  // Ohne festen Termin bleibt ein Ruhetag, was er ist.
  const f = rollTagPlan([lauf], [{ ...eigene("Ruhetag"), sessionTyp: "ruhe", durationMin: 0 }], istFest);
  assert.deepEqual(f.schreiben.map((z) => z.title), ["Ruhetag"]);
});

test("Nachtlauf: ein fehlendes Paar kostet in Taper oder Deload keinen zweiten Aufruf", async () => {
  // Seit dem 31.10.2026 entscheidet EINE Stelle, was weniger-als-vereinbart
  // ist (istWeicherVerstoss) — der Nachtlauf fragt sie, statt "doppeltag"
  // selbst zu kennen. Geprueft werden beide Haelften: die Verdrahtung und die
  // Zusage, dass ein fehlendes Paar dazugehoert.
  const roh = lies("../lib/planRoll.ts");
  assert.match(roh, /!\(b\.vereinbarung != null && istWeicherVerstoss\(b\.vereinbarung\) && pruef\.wenigerBegruendetAm\(b\.datum\)\)/);
  // Die Struktur begruendet es (Taper, Deload, Test, Lager) — je TAG gefragt, nicht nach dem Phasen-Label.
  assert.match(roh, /pruef\.wenigerBegruendetAm\(b\.datum\)/);
  assert.doesNotMatch(roh, /phaseBegruendetWeniger/, "das Phasen-Label entscheidet nicht mehr");
  const { istWeicherVerstoss } = await import("../lib/skeleton.ts");
  assert.equal(istWeicherVerstoss("doppeltag"), true);
  assert.equal(istWeicherVerstoss("doppel"), false, "zwei Einheiten trotz Abmachung sind nie eine Abwaegung");
});

test("Nachtlauf: der Ausbau behaelt Typ und Dauer der Vorschau — er schreibt die Ausfuehrung, er plant die Woche nicht neu (K-3)", async () => {
  const { ausbauVorgabe } = await import("../lib/planRoll.ts");
  const eine = ausbauVorgabe([{ title: "Kraft Beine", sessionTyp: "kraft", durationMin: 45 }]);
  assert.match(eine, /Die Vorschau lautet: «Kraft Beine» \(sessionTyp kraft, 45 Min\)/);
  assert.match(eine, /behalte sessionTyp und Dauer/);
  assert.match(eine, /nur, wenn eine feste Vereinbarung, der Wochenvertrag oder die Gesundheitslage es verlangt/);
  // Ein Paar nennt beide Haelften; ohne Vorschau (der Tag hatte nur Saat) steht nichts da.
  assert.match(ausbauVorgabe([{ title: "Lauf", sessionTyp: "z1z2", durationMin: 40 }, { title: "Kraft", sessionTyp: "kraft", durationMin: 30 }]), /«Lauf» \(sessionTyp z1z2, 40 Min\) und «Kraft» \(sessionTyp kraft, 30 Min\)/);
  assert.equal(ausbauVorgabe([]), "");
  // Verdrahtet: der Auftrag fuer AUSBAUEN traegt die Vorgabe, und die Saat zaehlt nicht als Vorschau.
  const s = lies("../lib/planRoll.ts");
  assert.match(s, /ausbauVorgabe\(workouts\.filter\(\(w\) => w\.date === tage\.ausbauen && w\.herkunft !== "standard"\)\)/);
});

test("Nachtlauf: eine unterschrittene VEREINBARTE Wochenzahl kostet genau dann einen zweiten Versuch, wenn ein Tag dieses Laufs in der Woche liegt", async () => {
  // Fuer die Kraft gibt es das Netz, fuer "zwei Reize pro Woche" nicht: dort bleibt nur der Zweitversuch
  // auf den eigenen Tagen. Liegt keiner der Tage in der Woche, kann er nichts beheben — dann waere es
  // jede Nacht ein bezahlter Aufruf ohne Wirkung.
  const roh = lies("../lib/planRoll.ts");
  assert.match(
    roh,
    /\(\(b\.art === "kraft" \|\| b\.wochenregel === "qualitaet" \|\| b\.wochenregel === "vo2max"\) &&\s+b\.stufe === "warnung" &&\s+b\.woche != null &&\s+ziele\.some\(\(d\) => d >= b\.woche! && d <= shiftIsoDate\(b\.woche!, 6\)\)\)/,
  );
  // Der Befund selbst: nur die Abmachung ist eine Warnung mit Woche, der Standardwert bleibt ein Hinweis.
  const { pruefePlan } = await import("../lib/planSanity.ts");
  const { wochen } = await import("./wochenHelfer.mjs");
  const OHNE = { tage: 0, einheiten: 0, minutenProWoche: 0, laengsteEinheitMin: 0, gruppen: [], hardware: { radPowermeter: false, laufLeistung: false } };
  const tag = (date, sessionTyp, title = "Grundlage") => ({ date, title, detail: "", durationMin: sessionTyp === "ruhe" ? 0 : 60, sessionTyp });
  const plan = [
    tag("2026-11-16", "ruhe", "Ruhetag"),
    tag("2026-11-17", "schwelle", "Schwelle"),
    tag("2026-11-18", "z1z2"),
    tag("2026-11-19", "kraft", "Kraft"),
    tag("2026-11-20", "z1z2"),
    tag("2026-11-21", "z1z2", "Long Run"),
    tag("2026-11-22", "ruhe", "Ruhetag"),
  ];
  const q = (qualitaet) =>
    pruefePlan(plan, OHNE, { sport: "laufsport", level: "ambitioniert", wochen: wochen({ qualitaet }) }).filter((b) => b.art === "intensitaet");
  const vereinbart = q({ min: 2, max: 2, vereinbart: true });
  assert.equal(vereinbart.length, 1);
  assert.deepEqual([vereinbart[0].stufe, vereinbart[0].woche, vereinbart[0].wochenregel], ["warnung", "2026-11-16", "qualitaet"]);
  // Der Befund traegt den Text fuer /plan mit — dort steht er offen, nicht als Auftrag ans Modell.
  assert.match(vereinbart[0].athletenText, /^In der Woche ab Mo 16\.11\. steht 1 harte Einheit im Plan\. Abgemacht sind 2 pro Woche\./);
  assert.ok(!q({ min: 2, max: 2 }).some((b) => b.stufe === "warnung" || b.wochenregel));
});
