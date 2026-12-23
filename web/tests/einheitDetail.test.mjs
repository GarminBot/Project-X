// Eckwerte aus der Meldung oder ausgewertete Aufzeichnung (lib/einheitDetail.ts).
import test from "node:test";
import assert from "node:assert/strict";

const { frequenzName, hatAufzeichnung, mitMeldung, reicheresDetail } = await import("../lib/einheitDetail.ts");

const eckwerte = { geraet: "Garmin Testuhr 1", maxHr: 180, kalorien: 500, nurZusammenfassung: true };
const aufzeichnung = { trainingseffektAerob: 3.1, runden: [{ distanzM: 1000, sekunden: 300 }] };

test("Eckwerte sind keine Aufzeichnung", () => {
  assert.equal(hatAufzeichnung(null), false);
  assert.equal(hatAufzeichnung(eckwerte), false);
  assert.equal(hatAufzeichnung(aufzeichnung), true);
});

test("eine spaetere Meldung nimmt der Aufzeichnung nichts weg, sie nennt nur das Geraet", () => {
  assert.deepEqual(mitMeldung(aufzeichnung, eckwerte), { ...aufzeichnung, geraet: "Garmin Testuhr 1" });
  assert.equal(mitMeldung({ ...aufzeichnung, geraet: "Garmin Testuhr 2" }, eckwerte), null, "das Geraet der Datei gilt");
  assert.equal(mitMeldung(aufzeichnung, { maxHr: 200, nurZusammenfassung: true }), null);
});

test("vor der Aufzeichnung gelten die Eckwerte, der Zaehler des alten Wegs ist kein Inhalt", () => {
  assert.deepEqual(mitMeldung(null, eckwerte), eckwerte);
  assert.deepEqual(mitMeldung({ versuche: 2 }, eckwerte), eckwerte);
  // Berichtigt Garmin die Einheit, gilt die neue Meldung.
  assert.deepEqual(mitMeldung(eckwerte, { maxHr: 176, nurZusammenfassung: true }), { ...eckwerte, maxHr: 176 });
});

test("bei derselben Einheit aus zwei Quellen geht die Aufzeichnung den Eckwerten vor", () => {
  const strava = { runden: [{ distanzM: 1000, sekunden: 290 }] };
  assert.equal(reicheresDetail(eckwerte, strava), strava);
  assert.equal(reicheresDetail(aufzeichnung, strava), aufzeichnung);
  assert.equal(reicheresDetail(null, strava), strava);
  assert.equal(reicheresDetail(eckwerte, null), eckwerte);
});

test("dieselbe Zahl heisst je nach Sport anders", () => {
  assert.equal(frequenzName("trail_running"), "Schrittfrequenz");
  assert.equal(frequenzName("hiking"), "Schrittfrequenz");
  assert.equal(frequenzName("road_biking"), "Trittfrequenz");
  assert.equal(frequenzName("lap_swimming"), "Zugfrequenz");
});
