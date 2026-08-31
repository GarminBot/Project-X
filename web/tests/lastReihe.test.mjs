// Die Ueberlastungs-Pruefung im plan-review-Cron zaehlte jede Einheit doppelt.
//
// Vier Stellen rechnen die Trainingslast-Reihe (CTL/ATL/TSB). Drei fuehren
// Duplikate vorher zusammen (lib/coach.ts, app/analytics/page.tsx,
// lib/engines/state.ts), loadOverloadVerdict in lib/overload.ts nahm die
// Aktivitaeten ROH. Laedt Garmin dieselbe Einheit automatisch zu Strava hoch,
// stehen zwei Zeilen in der Datenbank — und die Last wurde zweimal gezaehlt.
//
// An den echten Produktionsdaten gemessen (20.08.), TSB roh gegen
// zusammengefuehrt:
//
//   erich    -41.5 statt -20.8   (177 Zeilen -> 113)   LOESTE FALSCH AUS
//   noe      -90.4 statt -44.1   (173 -> 117)
//   fynn     -18.8 statt  -8.3   (101 ->  52)
//   auktion   -1.9 statt   2.4   (200 -> 104)
//
// Bei erich kippt das die -30-Schwelle in lib/gating.ts: die Pruefung meldete
// eine Erschoepfung, die es nicht gab, und der Coach haette daraufhin sein
// Training zurueckgenommen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computeLoadSeries } from "../lib/trainingLoad.ts";
import { mergeDuplicateActivities } from "../lib/analyticsShaping.ts";

const ohneKommentare = (s) =>
  s
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*)/.test(l))
    .join("\n");
const datei = (p) => ohneKommentare(readFileSync(new URL(p, import.meta.url), "utf8"));

test("jede Stelle, die die Lastreihe rechnet, fuehrt Duplikate zusammen", async (t) => {
  const STELLEN = [
    "../lib/coach.ts",
    "../lib/overload.ts",
    "../app/analytics/page.tsx",
    "../lib/engines/state.ts",
  ];

  await t.test("alle vier rufen mergeDuplicateActivities", () => {
    for (const p of STELLEN) {
      const s = datei(p);
      assert.match(s, /computeLoadSeries\(/, `${p}: rechnet gar keine Lastreihe mehr — Liste pruefen`);
      assert.match(
        s,
        /mergeDuplicateActivities\(/,
        `${p}: nimmt die Aktivitaeten roh — jede von Garmin zu Strava hochgeladene Einheit zaehlt doppelt`,
      );
    }
  });

  await t.test("loadOverloadVerdict bekommt die Quellen-Reihenfolge durchgereicht", () => {
    // Ohne sie greift die Vorgabe, und ein Athlet mit abweichender Reihenfolge
    // bekaeme eine andere Basiszeile als auf /analytics.
    const s = datei("../lib/overload.ts");
    assert.match(s, /sourcePriority: string\[\] \| null \| undefined/, "der Parameter fehlt");
    const r = datei("../app/api/cron/plan-review/route.ts");
    // NICHT /loadOverloadVerdict\([^)]*profile\.sourcePriority/ — das `[^)]*`
    // bricht am schliessenden `)` von todayIsoZurich() ab und findet nichts.
    // Und /(.*)/ trifft keine Zeilenumbrueche: als der Aufruf um einen
    // Parameter wuchs und mehrzeilig wurde, meldete der Waechter eine
    // Luecke, die es nicht gab. Dieselbe Falle, eine Ebene tiefer.
    const aufruf = /loadOverloadVerdict\(([\s\S]*?)\);/.exec(r)?.[1] ?? "";
    assert.match(aufruf, /profile\.sourcePriority/, "der Cron reicht sie nicht durch");
  });
});

test("die Doppelzaehlung selbst — an nachgestellten Daten", async (t) => {
  // Dieselbe Einheit aus zwei Quellen, wie sie entsteht, wenn Garmin
  // automatisch zu Strava hochlaedt: gleiche Distanz, Dauer leicht anders
  // (Strava zaehlt Bewegungszeit, Garmin Gesamtzeit).
  const paar = (datum) => [
    { id: `${datum}-g`, date: datum, source: "Garmin", type: "running", distanceKm: 12.0, durationMin: 62, avgHr: 148, title: "Lauf" },
    { id: `${datum}-s`, date: datum, source: "Strava", type: "running", distanceKm: 12.0, durationMin: 58, avgHr: 148, title: "Lauf am Morgen" },
  ];

  const tage = ["2026-08-14", "2026-08-16", "2026-08-18"];
  const roh = tage.flatMap(paar);
  const gemergt = mergeDuplicateActivities(roh, ["Garmin", "Strava"]);

  await t.test("aus sechs Zeilen werden drei Einheiten", () => {
    assert.equal(roh.length, 6);
    assert.equal(gemergt.length, 3, `${gemergt.length} statt 3 — die Erkennung greift nicht mehr`);
  });

  await t.test("und die Last halbiert sich entsprechend", () => {
    const reihe = (liste) => {
      const m = new Map();
      for (const a of liste) m.set(a.date, (m.get(a.date) ?? 0) + 100);
      return computeLoadSeries(m, "2026-08-14", "2026-08-20");
    };
    const a = reihe(roh.map((x) => x)).at(-1);
    const b = reihe(gemergt).at(-1);
    // Roh: sechs Eintraege auf drei Tage -> 200 je Tag. Zusammengefuehrt: 100.
    assert.ok(a.atl > b.atl * 1.8, `ATL roh ${a.atl.toFixed(1)} gegen zusammengefuehrt ${b.atl.toFixed(1)}`);
    assert.ok(a.tsb < b.tsb, "die rohe Rechnung ergibt kein negativeres TSB — die Nachstellung stimmt nicht");
  });

  await t.test("eine echte zweite Einheit am selben Tag bleibt getrennt", () => {
    // Sonst wuerde ein Doppeltag (8.4) faelschlich zusammengelegt.
    const doppeltag = [
      { id: "a", date: "2026-08-14", source: "Garmin", type: "running", distanceKm: 12.0, durationMin: 62, title: "Longrun" },
      { id: "b", date: "2026-08-14", source: "Garmin", type: "strength", distanceKm: null, durationMin: 45, title: "Kraft" },
    ];
    assert.equal(mergeDuplicateActivities(doppeltag, ["Garmin"]).length, 2);
  });
});
