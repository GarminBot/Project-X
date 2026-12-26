// Was heute noch aussteht, steht auf der Achse nicht in der Vergangenheit.
//
// Am 20.09.2026 mit Screenshot gemeldet: um 13:40 lag der noch offene
// Feldtest bei 12:37 bis 13:22, also LINKS von "jetzt" — als waere er vorbei.
// Ursache ist die Lage eines unscharfen Blocks: sie ist die Mitte des
// Tagesabschnitts (SLOT_MITTE), also eine reine Zeichenentscheidung und keine
// Aussage ueber den Zeitpunkt.
//
// Drei Zusagen stehen hier:
//   1. Ein unscharfer, noch offener Block beginnt fruehestens jetzt.
//   2. Ein Block MIT Uhrzeit wird nie verschoben — "war fuer 12:00 geplant"
//      ist eine Aussage ueber den Plan.
//   3. Die Tageszeit im Text kommt aus dem PLAN, nicht aus der Stelle.
import test from "node:test";
import assert from "node:assert/strict";
import { baueAchse } from "../lib/tagesachse.ts";

const leer = { aktivitaeten: [], geplant: [], termine: [] };
const geplante = (b) => b.filter((x) => x.art === "geplant");

test("DER GEMELDETE FALL: 13:40, der Feldtest steht noch offen", () => {
  const a = baueAchse({
    ...leer,
    jetzt: 13 + 40 / 60,
    geplant: [{ title: "Feldtest 20 min", durationMin: 45, slot: "ganztags", startTime: null }],
  });
  const [b] = geplante(a.bloecke);
  assert.equal(b.unscharf, true);
  assert.ok(b.von >= 13 + 40 / 60 - 1e-9, `beginnt um ${b.von}, also vor jetzt (13.67)`);
  assert.ok(Math.abs(b.bis - b.von - 0.75) < 1e-9, "die Dauer bleibt 45 Minuten");
});

test("eine aufgezeichnete Einheit nennt die Sportart als Wort, nicht die Kennung des Geraets", () => {
  const am = { title: "Rolle", durationMin: 55, startedAt: "2026-09-20 08:10:00", nennung: null, zeilen: [], link: null };
  const a = baueAchse({ ...leer, jetzt: 13, aktivitaeten: [{ ...am, id: "a", type: "virtual_ride" }, { ...am, id: "b", type: "strength_training", startedAt: "2026-09-20 10:00:00" }] });
  assert.deepEqual(a.bloecke.filter((b) => b.art === "gemacht").map((b) => b.detail), ["Rad", "Kraft"]);
});

test("am Morgen aendert sich nichts — der Block liegt ohnehin vor uns", () => {
  const a = baueAchse({
    ...leer,
    jetzt: 8,
    geplant: [{ title: "Feldtest 20 min", durationMin: 45, slot: "ganztags", startTime: null }],
  });
  const [b] = geplante(a.bloecke);
  // Mitte des Abschnitts (13 Uhr) minus die halbe Dauer.
  assert.ok(Math.abs(b.von - (13 - 0.375)) < 1e-9, `unveraendert bei 12:37, ist ${b.von}`);
});

test("eine Einheit MIT Uhrzeit bleibt stehen, auch wenn sie vorbei ist", () => {
  const a = baueAchse({
    ...leer,
    jetzt: 13 + 40 / 60,
    geplant: [{ title: "Longrun", durationMin: 90, slot: "am", startTime: "09:00" }],
  });
  const [b] = geplante(a.bloecke);
  assert.equal(b.unscharf, false);
  assert.equal(b.von, 9, "9 Uhr ist eine Aussage ueber den Plan, keine Zeichenentscheidung");
  assert.equal(b.bis, 10.5);
});

test("eine ausgefallene Einheit wird NICHT nach vorn geschoben", () => {
  const a = baueAchse({
    ...leer,
    jetzt: 16,
    geplant: [{ title: "Intervalle", durationMin: 60, slot: "am", startTime: null, ausgefallen: true }],
  });
  const [b] = geplante(a.bloecke);
  assert.ok(b.von < 16, `was ausfaellt, steht nicht mehr an — liegt bei ${b.von}`);
});

test("ein Doppeltag bleibt nebeneinander statt uebereinander", () => {
  // Der Fehler vom 04.09.2026: zwei unscharfe Bloecke desselben Abschnitts
  // lagen exakt uebereinander. Jeden einzeln auf "jetzt" zu setzen brächte
  // ihn zurueck.
  const a = baueAchse({
    ...leer,
    jetzt: 14,
    geplant: [
      { title: "Kraft", durationMin: 40, slot: "ganztags", startTime: null },
      { title: "Rad locker", durationMin: 60, slot: "ganztags", startTime: null },
    ],
  });
  const [x, y] = geplante(a.bloecke);
  assert.notEqual(x.von, y.von, "zwei Bloecke duerfen nicht an derselben Stelle liegen");
  assert.ok(Math.min(x.von, y.von) >= 14 - 1e-9, "und beide beginnen fruehestens jetzt");
  // Die Reihenfolge bleibt, der Abstand auch.
  assert.ok(x.von < y.von, "die Reihenfolge des Plans bleibt");
});

test("die Tageszeit im Text kommt aus dem PLAN, nicht aus der verschobenen Stelle", () => {
  const a = baueAchse({
    ...leer,
    jetzt: 16,
    geplant: [{ title: "Longrun", durationMin: 90, slot: "am", startTime: null }],
  });
  const [b] = geplante(a.bloecke);
  assert.ok(b.von >= 16 - 1e-9, "steht noch an, also nach jetzt");
  assert.equal(b.tageszeit, "vormittags", "der Plan sagt morgens — die Stelle ist nur Zeichnung");
});

test("kurz vor Mitternacht wird der Block kurz, nicht in den naechsten Tag geschoben", () => {
  const a = baueAchse({
    ...leer,
    jetzt: 23.5,
    geplant: [{ title: "Abendlauf", durationMin: 90, slot: "pm", startTime: null }],
  });
  const [b] = geplante(a.bloecke);
  assert.ok(b.von >= 23.5 - 1e-9);
  assert.ok(b.bis <= 24, "kein Block laeuft ueber den Tagesrand hinaus");
  assert.ok(b.bis >= b.von, "und keiner endet vor seinem Anfang");
});

test("ein Ruhetag bleibt blocklos", () => {
  const a = baueAchse({
    ...leer,
    jetzt: 15,
    geplant: [{ title: "Ruhetag", durationMin: 0, slot: "ganztags", startTime: null }],
  });
  assert.equal(geplante(a.bloecke).length, 0);
});

test("die Stille endet weiterhin an jetzt — ein verschobener Block macht sie nicht laenger", () => {
  // Die Stille zaehlt nur die VERGANGENHEIT. Schiebt sich der Block nach
  // vorn, wird der Vormittag wieder ruhig — das ist richtig: dort ist nichts
  // passiert.
  const a = baueAchse({
    ...leer,
    jetzt: 14,
    nachtBisStd: 7,
    geplant: [{ title: "Longrun", durationMin: 60, slot: "am", startTime: null }],
  });
  for (const s of a.stille) assert.ok(s.bis <= 14 + 1e-9, `Stille bis ${s.bis} liegt hinter jetzt`);
});

// ── Am Ruhetag steht «Ruhetag», nicht «Heute steht noch etwas an» (01.12.2026) ─
test("eine Ruhetag-Zeile im Plan ist nicht offen — die Schlagzeile sagt Ruhetag", async () => {
  const { bestimmeUrteil, zaehltAlsOffen } = await import("../lib/tagesachse.ts");
  // So kommt der Standardplan am Ruhetag aus comparePlanToActual.
  const sollIst = [{ outcome: "ruhetag" }];
  const offeneZeilen = sollIst.filter((t) => zaehltAlsOffen(t.outcome)).length;
  assert.equal(offeneZeilen, 0);
  const achse = baueAchse({ ...leer, jetzt: 10, geplant: [{ title: "Ruhetag", durationMin: 0, slot: "ganztags", startTime: null }] });
  const u = bestimmeUrteil(achse, { ruhetag: true, erledigt: false, offeneZeilen });
  assert.equal(u.kopf, "Ruhetag", `Schlagzeile: ${u.kopf} ${u.rest}`);
  // Und die anderen Ergebnisse bleiben, was sie waren.
  assert.equal(zaehltAlsOffen("ausgefallen"), true, "fuer heute heisst ausgefallen: steht noch aus");
  assert.equal(zaehltAlsOffen("teilweise"), true);
  assert.equal(zaehltAlsOffen(undefined), true);
  assert.equal(zaehltAlsOffen("gemacht"), false);
  assert.equal(zaehltAlsOffen("trotzdem trainiert"), false);
});

test("Verdrahtung: das Dashboard zaehlt offene Zeilen ueber zaehltAlsOffen", async () => {
  const { readFileSync } = await import("node:fs");
  const seite = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(seite, /offeneZeilen: todayAll\.filter\(\(_, i\) => zaehltAlsOffen\(heuteSollIst\[i\]\?\.outcome\)\)\.length,/);
});
