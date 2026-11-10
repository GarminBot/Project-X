// Die Kennzahl "Kraft je Woche" auf /admin/technik (lib/wochenvertragKpi.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { kraftWochenAusZeilen, wochenOhneKraft } from "../lib/wochenvertragKpi.ts";

const z = (date, sessionTyp, o = {}) => ({ date, sessionTyp, title: o.title ?? sessionTyp, outcome: o.outcome ?? null });
// Mo 16.11. bis So 22.11. ohne Kraft, die Woche davor mit einer.
const OHNE = ["16", "17", "18", "19", "20", "21", "22"].map((d) => z(`2026-11-${d}`, "z1z2"));

test("die Kraft wird je Kalenderwoche gezaehlt, je Tag einmal, ausgefallene nicht", () => {
  const w = kraftWochenAusZeilen(
    [
      z("2026-11-10", "kraft"),
      z("2026-11-10", "kraft", { title: "Kraft pm" }), // zweite Zeile am selben Tag: ein Tag
      z("2026-11-12", "kraft", { outcome: "ausgefallen" }),
      ...OHNE,
    ],
    "2026-11-11",
  );
  assert.deepEqual(w.map((x) => [x.montag, x.kraft, x.tage, x.vergangen]), [
    ["2026-11-09", 1, 2, false],
    ["2026-11-16", 0, 7, false],
  ]);
  const vorbei = kraftWochenAusZeilen([z("2026-11-03", "kraft")], "2026-11-11");
  assert.equal(vorbei[0].vergangen, true);
});

test("wochenOhneKraft zaehlt nur ausgeplante, kommende Wochen von Konten mit Untergrenze", () => {
  const ohne = kraftWochenAusZeilen(OHNE, "2026-11-11");
  const mit = kraftWochenAusZeilen(OHNE.map((r) => (r.date === "2026-11-18" ? z(r.date, "kraft") : r)), "2026-11-11");
  const halb = kraftWochenAusZeilen(OHNE.slice(0, 4), "2026-11-11");
  const konten = [
    { userId: "a", sport: "laufsport", verlangt: true, wochen: ohne },
    { userId: "b", sport: "laufsport", verlangt: true, wochen: mit },
    { userId: "c", sport: "laufsport", verlangt: true, wochen: halb },
    { userId: "d", sport: "fitness", verlangt: false, wochen: ohne },
  ];
  assert.deepEqual(wochenOhneKraft(konten), { ohne: 1, ausgeplant: 2 }, "a: ohne, b: mit — c ist nicht ausgeplant, d verlangt keine Kraft");
  assert.deepEqual(wochenOhneKraft([]), { ohne: 0, ausgeplant: 0 });
});

test("die Karte steht auf /admin/technik und faengt einen Ausfall der Rechnung ab", () => {
  const s = readFileSync(new URL("../app/admin/technik/page.tsx", import.meta.url), "utf8");
  assert.match(s, /ladeKraftJeWoche\(todayIsoZurich\(\)\)\.catch/, "ein Fehler in der Nebenrechnung darf die Technik-Seite nicht kosten");
  assert.match(s, /titel="Kraft je Woche — alle Athleten"/);
});
