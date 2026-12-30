// Woran eine schon ausgewertete Einheit wiedererkannt wird, wenn ihre Zeile
// geloescht und neu importiert wurde (R-153, 23.12.2026). Der Ablauf dazu:
// auswertungReifAblauf.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { belegSchluessel, passendeBelege, startBeleg } from "../lib/einheitBeleg.ts";
import { hatGehalt, istTraining } from "../lib/auswertungReif.ts";
import { STARTWERTE } from "../lib/startwerte.ts";

const UID = "00000000-0000-0000-0000-000000000001";
const einheit = { date: "2026-12-20", startedAt: "2026-12-20 07:00:00", durationMin: 58, distanceKm: 10.2, avgHr: 144 };
const erkannt = (alt, neu) => passendeBelege(UID, neu).includes(belegSchluessel(UID, alt));

test("derselbe Start zaehlt, auch in anderer Schreibweise und zwei Minuten daneben", () => {
  assert.ok(erkannt(einheit, { ...einheit, startedAt: "2026-12-20T07:00:41", durationMin: 55, distanceKm: 9.8, avgHr: null }));
  assert.ok(erkannt(einheit, { ...einheit, startedAt: "2026-12-20 07:02:00" }));
  assert.ok(erkannt({ ...einheit, startedAt: "2026-12-20 23:59:00" }, { ...einheit, startedAt: "2026-12-21 00:01:00" }));
});

test("ein anderer Start ist eine andere Einheit, auch mit gleichen Werten", () => {
  assert.ok(!erkannt(einheit, { ...einheit, startedAt: "2026-12-20 07:04:00" }));
  assert.ok(!erkannt(einheit, { ...einheit, startedAt: "2026-12-20 18:00:00" }));
  assert.ok(!erkannt(einheit, { ...einheit, startedAt: "2026-12-21 07:00:00" }));
});

test("ohne Startzeit muessen Tag, Dauer, Distanz und Puls uebereinstimmen", () => {
  const ohne = { ...einheit, startedAt: null };
  assert.ok(erkannt(ohne, { ...ohne }));
  for (const anders of [{ date: "2026-12-21" }, { durationMin: 57 }, { distanceKm: 10.3 }, { avgHr: 143 }]) {
    assert.ok(!erkannt(ohne, { ...ohne, ...anders }), JSON.stringify(anders));
  }
});

test("ohne Startzeit, Distanz und Puls gibt es keinen Beleg", () => {
  const leer = { ...einheit, startedAt: null, distanceKm: 0, avgHr: null };
  assert.equal(belegSchluessel(UID, leer), null);
  assert.deepEqual(passendeBelege(UID, leer), []);
});

test("im Beleg steht nichts Lesbares, und er gilt nur fuer dieses Konto", () => {
  const schluessel = belegSchluessel(UID, einheit);
  assert.match(schluessel, /^[A-Za-z0-9_-]{24}$/);
  assert.notEqual(schluessel, belegSchluessel("00000000-0000-0000-0000-000000000002", einheit));
});

test("der Beleg ueber den Start gibt es nur mit Startzeit", () => {
  assert.equal(startBeleg(UID, einheit), belegSchluessel(UID, einheit));
  assert.equal(startBeleg(UID, { ...einheit, startedAt: null }), null);
});

test("ein Training ist es ab zwei Minuten, auch ohne Weg und Puls", () => {
  const { mindestMin } = STARTWERTE.auswertung;
  assert.equal(istTraining([{ durationMin: mindestMin }]), true);
  assert.equal(istTraining([{ durationMin: mindestMin - 1 }]), false);
});

test("Gehalt: mindestens zwei Minuten, dazu Distanz oder Puls", () => {
  const { mindestMin } = STARTWERTE.auswertung;
  const z = (durationMin, distanceKm, avgHr) => ({ durationMin, distanceKm, avgHr });
  assert.equal(hatGehalt([z(0, 0, null)]), false);
  assert.equal(hatGehalt([z(mindestMin - 1, 0.3, 120)]), false);
  assert.equal(hatGehalt([z(45, 0, null)]), false);
  assert.equal(hatGehalt([z(45, 0, 0)]), false);
  assert.equal(hatGehalt([z(mindestMin, 0.4, null)]), true);
  assert.equal(hatGehalt([z(45, 0, 118)]), true);
  // Der Stummel der einen Quelle, gefuellt von der anderen.
  assert.equal(hatGehalt([z(0, 0, null), z(45, 0, 118)]), true);
});
