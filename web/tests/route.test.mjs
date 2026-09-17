// Die aufgezeichnete Strecke: kodieren, ausduennen, zeichnen.
//
// Der Kern ist der Testvektor aus Googles eigener Dokumentation des Encoded
// Polyline Algorithm. Er ist der einzige Beleg, der einen Vorzeichen- oder
// Verschiebungsfehler im Kodierer sicher faengt — ein Rundlauf durch die
// eigenen beiden Funktionen wuerde denselben Fehler zweimal machen und
// trotzdem gruen sein.

import test from "node:test";
import assert from "node:assert/strict";

const { kodierePolyline, dekodierePolyline, baueRoute, zeichneRoute, abstandM, istPunkt, MIN_ABSTAND_M } =
  await import("../lib/route.ts");

// Aus developers.google.com/maps/documentation/utilities/polylinealgorithm
const GOOGLE_PUNKTE = [
  { lat: 38.5, lon: -120.2 },
  { lat: 40.7, lon: -120.95 },
  { lat: 43.252, lon: -126.453 },
];
const GOOGLE_POLYLINE = "_p~iF~ps|U_ulLnnqC_mqNvxq`@";

test("Kodierung stimmt mit Googles offiziellem Testvektor ueberein", () => {
  assert.equal(kodierePolyline(GOOGLE_PUNKTE), GOOGLE_POLYLINE);
});

test("Dekodierung liest Googles Testvektor zurueck", () => {
  const zurueck = dekodierePolyline(GOOGLE_POLYLINE);
  assert.equal(zurueck.length, 3);
  for (let i = 0; i < 3; i++) {
    assert.ok(Math.abs(zurueck[i].lat - GOOGLE_PUNKTE[i].lat) < 1e-5, `lat ${i}`);
    assert.ok(Math.abs(zurueck[i].lon - GOOGLE_PUNKTE[i].lon) < 1e-5, `lon ${i}`);
  }
});

test("Rundlauf mit negativen und positiven Koordinaten, Genauigkeit besser als 2 m", () => {
  const punkte = [
    { lat: 47.3769, lon: 8.5417 },
    { lat: -33.8688, lon: 151.2093 },
    { lat: 0.0001, lon: -0.0001 },
    { lat: 47.37695, lon: 8.54175 },
  ];
  const zurueck = dekodierePolyline(kodierePolyline(punkte));
  assert.equal(zurueck.length, punkte.length);
  for (let i = 0; i < punkte.length; i++) {
    assert.ok(abstandM(punkte[i], zurueck[i]) < 2, `Punkt ${i} weicht ${abstandM(punkte[i], zurueck[i])} m ab`);
  }
});

test("istPunkt: 0/0 gilt als fehlender Fix, nicht als Golf von Guinea", () => {
  assert.equal(istPunkt({ lat: 0, lon: 0 }), false);
  assert.equal(istPunkt({ lat: 0.001, lon: 0 }), true, "ein echter Punkt nahe null bleibt gueltig");
  assert.equal(istPunkt({ lat: 91, lon: 8 }), false);
  assert.equal(istPunkt({ lat: 47, lon: 181 }), false);
  assert.equal(istPunkt({ lat: NaN, lon: 8 }), false);
  assert.equal(istPunkt({ lat: "47", lon: 8 }), false);
  assert.equal(istPunkt(null), false);
});

test("baueRoute: duennt aus, behaelt aber Start und Ende — und misst die Laenge an den ROHEN Punkten", () => {
  // 200 Punkte im Abstand von rund 1 m auf einer Geraden nach Norden.
  // 1e-5 Grad Breite sind rund 1.11 m.
  const roh = Array.from({ length: 200 }, (_, i) => ({ lat: 47.0 + i * 1e-5, lon: 8.0 }));
  const r = baueRoute(roh, "garmin");
  assert.ok(r);
  const echteLaenge = abstandM(roh[0], roh[roh.length - 1]);
  assert.ok(Math.abs(r.laengeM - echteLaenge) < 2, `Laenge ${r.laengeM} statt ${echteLaenge}`);
  // Bei 1.11 m Punktabstand und 10 m Mindestabstand bleibt rund jeder neunte.
  assert.ok(r.punkte < 30, `${r.punkte} Punkte trotz Ausduennung`);
  assert.ok(r.punkte > 15, `${r.punkte} Punkte — zu stark ausgeduennt`);
  const zurueck = dekodierePolyline(r.polyline);
  assert.ok(abstandM(zurueck[0], roh[0]) < 2, "Startpunkt muss erhalten bleiben");
  assert.ok(abstandM(zurueck[zurueck.length - 1], roh[roh.length - 1]) < 2, "Endpunkt muss erhalten bleiben");
  assert.equal(r.quelle, "garmin");
});

test("baueRoute: Muell und zu wenig Punkte ergeben keine Route", () => {
  assert.equal(baueRoute([], "garmin"), null);
  assert.equal(baueRoute([{ lat: 47, lon: 8 }], "garmin"), null, "ein Punkt ist keine Strecke");
  assert.equal(baueRoute([{ lat: 0, lon: 0 }, { lat: 0, lon: 0 }], "garmin"), null);
  assert.equal(baueRoute([null, "x", { a: 1 }], "garmin"), null);
  // Ein einzelner kaputter Punkt zwischen guten darf die Route nicht kippen.
  const r = baueRoute([{ lat: 47, lon: 8 }, { lat: 0, lon: 0 }, { lat: 47.01, lon: 8.01 }], "garmin");
  assert.ok(r);
  assert.equal(r.punkte, 2);
});

test("baueRoute: Begrenzungsrechteck umschliesst alle Punkte", () => {
  const roh = [
    { lat: 47.30, lon: 8.50 },
    { lat: 47.40, lon: 8.60 },
    { lat: 47.35, lon: 8.45 },
  ];
  const r = baueRoute(roh, "apple");
  assert.ok(r);
  assert.equal(r.minLat, 47.3);
  assert.equal(r.maxLat, 47.4);
  assert.equal(r.minLon, 8.45);
  assert.equal(r.maxLon, 8.6);
});

test("zeichneRoute: die Spur bleibt im Rahmen und behaelt ihr Seitenverhaeltnis", () => {
  // Quadratische Runde: gleich viele Meter nach Norden wie nach Osten.
  // Auf 47 Grad sind 1e-3 Grad Laenge rund 76 m, 1e-3 Grad Breite rund 111 m —
  // fuer ein QUADRAT in Metern braucht es also mehr Laengen- als Breitengrade.
  const lat0 = 47.0;
  const dLat = 0.001;
  const dLon = dLat / Math.cos((lat0 * Math.PI) / 180);
  const roh = [
    { lat: lat0, lon: 8.0 },
    { lat: lat0 + dLat, lon: 8.0 },
    { lat: lat0 + dLat, lon: 8.0 + dLon },
    { lat: lat0, lon: 8.0 + dLon },
    { lat: lat0, lon: 8.0 },
  ];
  const r = baueRoute(roh, "garmin");
  assert.ok(r);
  const z = zeichneRoute(r, 600, 400, 10);

  const zahlen = z.pfad.match(/-?\d+\.\d+/g).map(Number);
  const xs = zahlen.filter((_, i) => i % 2 === 0);
  const ys = zahlen.filter((_, i) => i % 2 === 1);
  for (const x of xs) assert.ok(x >= 0 && x <= 600, `x ${x} ausserhalb`);
  for (const y of ys) assert.ok(y >= 0 && y <= 400, `y ${y} ausserhalb`);

  // Ein in Metern quadratischer Kurs muss auch im Bild quadratisch sein.
  const breiteImBild = Math.max(...xs) - Math.min(...xs);
  const hoeheImBild = Math.max(...ys) - Math.min(...ys);
  assert.ok(
    Math.abs(breiteImBild - hoeheImBild) < 3,
    `Quadrat wurde ${breiteImBild.toFixed(0)}x${hoeheImBild.toFixed(0)} — die cos(lat)-Stauchung fehlt`,
  );
  assert.equal(z.rundkurs, true, "Start und Ende fallen zusammen");
});

test("zeichneRoute: Start und Ende liegen auf dem Pfad, ein Hin-und-Zurueck ist kein Rundkurs", () => {
  const roh = [
    { lat: 47.0, lon: 8.0 },
    { lat: 47.05, lon: 8.0 },
  ];
  const r = baueRoute(roh, "coros");
  const z = zeichneRoute(r, 400, 300);
  assert.ok(z.pfad.startsWith("M"));
  assert.ok(z.pfad.includes("L"));
  assert.equal(z.rundkurs, false, "5 km auseinander ist kein Rundkurs");
  // Der Startpunkt der Zeichnung muss der erste Punkt des Pfades sein.
  const [erstX, erstY] = z.pfad.slice(1).split(" ").slice(0, 2).map(Number);
  assert.ok(Math.abs(erstX - z.start.x) < 0.2 && Math.abs(erstY - z.start.y) < 0.2);
});

test("abstandM: bekannte Strecke Zuerich-Bern stimmt auf ein Prozent", () => {
  const zuerich = { lat: 47.3769, lon: 8.5417 };
  const bern = { lat: 46.948, lon: 7.4474 };
  const m = abstandM(zuerich, bern);
  // Luftlinie rund 95 km.
  assert.ok(m > 93_000 && m < 97_000, `${Math.round(m)} m`);
});

test("MIN_ABSTAND_M ist klein genug fuer eine Laufrunde und gross genug zum Sparen", () => {
  assert.ok(MIN_ABSTAND_M >= 5 && MIN_ABSTAND_M <= 25);
});

// ── Garmins Antwortform ──────────────────────────────────────────────────────
//
// WICHTIG ZUR AUSSAGEKRAFT: die Feldnamen stammen aus dem Katalog-Eintrag
// (lib/garminCatalog.ts, get_activity_details) und aus dem, was das
// Live-Werkzeug bereits von diesem Endpunkt liest — NICHT aus einem eigenen
// Abruf. Der Produktions-Vault laesst sich von der Entwicklungsumgebung aus
// bewusst nicht oeffnen, ein echter Abruf war hier also nicht moeglich.
//
// Was dieser Test belegt: WENN Garmin die dokumentierte Form liefert, liest
// sie der Code richtig — und alles, was nicht passt, ergibt null statt einer
// erfundenen Spur. Was er NICHT belegt: dass Garmin sie so liefert. Das zeigt
// der erste echte Sync; passt sie nicht, schreibt fetchGarminActivityDetail
// die tatsaechlichen Schluessel ins Log.

const { leseGarminRoute } = await import("../lib/garminActivityDetail.ts");

test("Garmin: geoPolylineDTO.polyline wird zur Route", () => {
  const antwort = {
    activityId: 123,
    geoPolylineDTO: {
      startPoint: { lat: 47.0, lon: 8.0 },
      minLat: 47.0,
      maxLat: 47.01,
      polyline: [
        { lat: 47.0, lon: 8.0, altitude: 400, time: 1, distance: 0 },
        { lat: 47.001, lon: 8.0005, altitude: 402, time: 2, distance: 120 },
        { lat: 47.002, lon: 8.001, altitude: 405, time: 3, distance: 240 },
      ],
    },
  };
  const r = leseGarminRoute(antwort);
  assert.ok(r, "Route muss gelesen werden");
  assert.equal(r.quelle, "garmin");
  assert.equal(r.punkte, 3);
  assert.ok(r.laengeM > 200 && r.laengeM < 300, `Laenge ${r.laengeM} m`);
  assert.equal(r.minLat, 47.0);
  assert.ok(r.polyline.length > 0);
});

test("Garmin: fehlende oder unerwartete Form ergibt null, nie eine erfundene Spur", () => {
  assert.equal(leseGarminRoute(null), null);
  assert.equal(leseGarminRoute({}), null, "Antwort ohne geoPolylineDTO");
  assert.equal(leseGarminRoute({ geoPolylineDTO: {} }), null, "DTO ohne polyline");
  assert.equal(leseGarminRoute({ geoPolylineDTO: { polyline: [] } }), null, "leere Spur");
  assert.equal(leseGarminRoute({ geoPolylineDTO: { polyline: "keine Liste" } }), null);
  // Eine Aufzeichnung ohne GPS-Fix: alle Punkte 0/0.
  assert.equal(
    leseGarminRoute({ geoPolylineDTO: { polyline: [{ lat: 0, lon: 0 }, { lat: 0, lon: 0 }] } }),
    null,
    "Indoor-Einheit ohne Fix",
  );
});

test("Garmin: Punkte als Zeichenketten und abweichende Feldnamen werden trotzdem gelesen", () => {
  const r = leseGarminRoute({
    geoPolyline: {
      polyline: [
        { latitude: "47.0", longitude: "8.0" },
        { latitude: "47.002", longitude: "8.001" },
      ],
    },
  });
  assert.ok(r, "weder die zweite Schreibweise des DTO noch Zahlen als Text duerfen die Spur kosten");
  assert.equal(r.punkte, 2);
});
