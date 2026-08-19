// Das Garmin-Detail gehoert bei der Zusammenfuehrung zur Einheit, nicht zur Zeile.
//
// mergeDuplicateActivities ergaenzt seit jeher Puls, Pace, Distanz und Dauer aus
// der Zweitquelle derselben realen Einheit — mit der Begruendung, dass Garmins
// LISTEN-Endpunkt sie nicht liefert, die Strava-Kopie aber schon. Fuer
// `garminDetail` gilt dasselbe in die andere Richtung: es kommt aus Garmins
// Detail-Abruf und steht deshalb nur an der Garmin-Zeile.
//
// Das ist nicht kosmetisch. In lib/coach.ts:1799 haengt daran:
//
//   lockereEinheit: (a.garminDetail?.trainingseffektAnaerob ?? 0) < 1.5 && !/interval|.../
//
// Ohne Detail wird aus `?? 0` ein `0 < 1.5` — also gilt die Einheit als locker,
// es sei denn der TITEL verraet sie. Ein Intervalltraining namens "Morgenlauf"
// faellt damit in die EF-Reihe, und der Trend bildet dann den Trainingsmix ab
// statt der aeroben Oekonomie. Genau davor warnt lib/execution.ts selbst.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeDuplicateActivities } from "../lib/analyticsShaping.ts";

/** Dieselbe reale Einheit, einmal von Garmin und einmal von Strava. */
function paar({ garminDetail = null, stravaDetail = null } = {}) {
  return [
    {
      id: "g1",
      date: "2026-08-19",
      title: "Morgenlauf",
      type: "running",
      distanceKm: 12.0,
      durationMin: 60,
      avgHr: null, // Garmins Listen-Endpunkt liefert ihn nicht
      avgPaceMinPerKm: null,
      source: "Garmin",
      garminDetail,
    },
    {
      id: "s1",
      date: "2026-08-19",
      title: "Lauf am Morgen",
      type: "Lauf",
      distanceKm: 12.0,
      durationMin: 62,
      avgHr: 164,
      avgPaceMinPerKm: 5.17,
      source: "Strava",
      garminDetail: stravaDetail,
    },
  ];
}

const DETAIL = { trainingseffektAnaerob: 3.2, hoehenmeter: 120 };

test("Zusammenfuehrung des Garmin-Details", async (t) => {
  await t.test("liegt das Detail an der zweiten Zeile, landet es an der zusammengefuehrten", () => {
    // Der reale Fall: die Quellen-Reihenfolge stellt Strava vor Garmin, das
    // Detail haengt aber an der Garmin-Zeile.
    const [zeile] = mergeDuplicateActivities(paar({ garminDetail: DETAIL }), ["Strava", "Garmin"]);
    assert.equal(zeile.source, "Strava", "die Basis ist nicht die erwartete Quelle");
    assert.deepEqual(zeile.garminDetail, DETAIL, "das Detail wurde nicht uebernommen");
  });

  await t.test("und genau das entscheidet ueber 'lockere Einheit'", () => {
    // Die Ableitung aus lib/coach.ts:1799, nachgestellt.
    const istLocker = (a) =>
      (a.garminDetail?.trainingseffektAnaerob ?? 0) < 1.5 &&
      !/interval|tempo|schwelle|hit|wettkampf|rennen/i.test(a.title);

    const [mitDetail] = mergeDuplicateActivities(paar({ garminDetail: DETAIL }), ["Strava", "Garmin"]);
    const [ohneDetail] = mergeDuplicateActivities(paar(), ["Strava", "Garmin"]);

    assert.equal(istLocker(mitDetail), false, "eine harte Einheit gilt weiterhin als locker");
    assert.equal(istLocker(ohneDetail), true, "ohne Detail muesste sie als locker durchgehen");
  });

  await t.test("ein vorhandenes Detail an der Basis wird NICHT ueberschrieben", () => {
    const eigenes = { trainingseffektAnaerob: 1.0 };
    const [zeile] = mergeDuplicateActivities(
      paar({ garminDetail: DETAIL, stravaDetail: eigenes }),
      ["Strava", "Garmin"],
    );
    assert.deepEqual(zeile.garminDetail, eigenes, "das Detail der Basis wurde ueberschrieben");
  });

  await t.test("die bisherige Ergaenzung bleibt unveraendert (Regression)", () => {
    const [zeile] = mergeDuplicateActivities(paar({ garminDetail: DETAIL }), ["Garmin", "Strava"]);
    assert.equal(zeile.source, "Garmin");
    assert.equal(zeile.avgHr, 164, "der Puls aus der Zweitquelle fehlt");
    assert.equal(zeile.avgPaceMinPerKm, 5.17, "die Pace aus der Zweitquelle fehlt");
    assert.deepEqual(zeile.garminDetail, DETAIL);
  });

  await t.test("Aufrufer ohne das Feld sind unberuehrt (Regression)", () => {
    // Es ist optional — reine Anzeige-Pfade uebergeben es gar nicht.
    const ohneFeld = paar().map(({ garminDetail, ...rest }) => rest);
    const [zeile] = mergeDuplicateActivities(ohneFeld, ["Garmin", "Strava"]);
    assert.equal("garminDetail" in zeile, false, "es wurde ein Feld erfunden, das der Aufrufer nicht kennt");
    assert.equal(zeile.avgHr, 164);
  });

  await t.test("zwei verschiedene Einheiten werden nicht zusammengelegt (Regression)", () => {
    const zwei = [
      { ...paar({ garminDetail: DETAIL })[0] },
      { ...paar()[1], date: "2026-08-19", distanceKm: 3.0, durationMin: 20, id: "s2" },
    ];
    const r = mergeDuplicateActivities(zwei, ["Garmin", "Strava"]);
    assert.equal(r.length, 2, "eine 12-km- und eine 3-km-Einheit wurden zusammengelegt");
  });
});
