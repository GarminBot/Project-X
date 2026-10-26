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
  assert.match(schema, /required: \["date", "title", "detail", "durationMin", "watchEligible", "watchSport", "slot", "startTime", "sessionTyp"\]/);
});
