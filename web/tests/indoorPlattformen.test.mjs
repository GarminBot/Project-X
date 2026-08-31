// Zwift und MyWhoosh: das tolerante Lesen der Antworten.
//
// ── WARUM DIESE TESTS DIE WICHTIGSTEN DER BEIDEN MODULE SIND ───────────────
//
// Beide Schnittstellen sind inoffiziell und undokumentiert. Die Feldnamen
// stammen aus fremden Reimplementierungen, nicht aus einer Spezifikation — ein
// vollstaendiges echtes JSON lag bei Zwift gar nicht vor. Ein starres Schema
// waere hier die gefaehrlichste Variante: es wuerde bei einer geaenderten
// Antwort still nichts mehr lesen, und "keine Fahrten" ist von "Feldname
// geaendert" nicht zu unterscheiden.
//
// Geprueft wird deshalb weniger, ob der Normalfall geht, als ob die
// FEHLERFAELLE kontrolliert ausgehen: fehlende Felder, andere Schreibweisen,
// Zahlen als Zeichenketten, Muell. Und die zwei Einheiten-Fallen, die keine
// Ausnahme werfen, sondern still falsche Zahlen erzeugen — die sind der
// eigentliche Grund fuer diese Datei.

import { test } from "node:test";
import assert from "node:assert/strict";
import { leseEinheit } from "../lib/zwift.ts";
import { ablaufAusJwt, leseMyWhooshEinheit } from "../lib/mywhoosh.ts";

// ── Zwift ───────────────────────────────────────────────────────────────────

test("Zwift: eine Listenzeile in der belegten Form", () => {
  const e = leseEinheit({
    id_str: "1234567890",
    name: "Watopia Figure 8",
    sport: "CYCLING",
    startDate: "2026-08-30T18:12:00.000Z",
    distanceInMeters: 30780,
    movingTimeInMs: 3_600_000,
    elapsedTimeInMs: 3_720_000,
    avgWatts: 121,
    totalElevation: 240,
  });
  assert.ok(e);
  assert.equal(e.id, "1234567890");
  assert.equal(e.distanceKm, 30.78, "Zwift liefert METER — hier muss durch 1000 geteilt werden");
  assert.equal(e.durationMin, 60);
  assert.equal(e.avgWatts, 121);
  assert.equal(e.avgHr, null, "Puls steht nur im Detail-Abruf, nicht in der Liste");
});

test("Zwift: Bewegungszeit gewinnt gegen Gesamtzeit", () => {
  // Strava zaehlt fuer dieselbe Fahrt ebenfalls die Bewegungszeit. Naehmen wir
  // die Gesamtzeit, waere die Dauer systematisch groesser als bei der
  // Strava-Kopie — und die Duplikat-Erkennung haette weniger Spielraum.
  const e = leseEinheit({ id: "1", movingTimeInMs: 3_600_000, elapsedTimeInMs: 5_400_000, name: "x" });
  assert.equal(e.durationMin, 60);
});

test("Zwift: Detail-Felder werden gelesen, inklusive der FTP zum Fahrzeitpunkt", () => {
  const e = leseEinheit({
    id: "9",
    name: "FTP Ramp Test",
    durationInMs: 1_740_000,
    distanceInMeters: 14180,
    avgHeartRate: 111,
    maxWatts: 381,
    profileFtp: 219,
  });
  assert.equal(e.avgHr, 111);
  assert.equal(e.maxWatts, 381);
  assert.equal(e.profileFtp, 219, "das einzige Feld, das der offizielle Weg nicht liefert");
});

test("Zwift: unbrauchbare Zeilen werden ausgelassen, nicht geraten", () => {
  // Lieber eine Zeile weniger als eine mit erfundenen Werten: eine Einheit mit
  // Dauer 0 ginge mit Intensitaet in die Trainingslast ein.
  assert.equal(leseEinheit(null), null);
  assert.equal(leseEinheit("kaputt"), null);
  assert.equal(leseEinheit({}), null, "ohne id");
  assert.equal(leseEinheit({ id: "1" }), null, "ohne Dauer");
  assert.equal(leseEinheit({ id: "1", movingTimeInMs: 0 }), null, "Dauer 0");
  assert.equal(leseEinheit({ id: "1", movingTimeInMs: -5 }), null, "negative Dauer");
});

test("Zwift: andere Schreibweisen und Zahlen als Zeichenketten", () => {
  // Die Kandidatenlisten sind der ganze Zweck des toleranten Lesens.
  const e = leseEinheit({ activityId: 42, title: "Alpe", duration: "3600", distance: "10000", averageWatts: "200" });
  assert.equal(e.id, "42");
  assert.equal(e.name, "Alpe");
  assert.equal(e.durationMin, 60, "duration ist in SEKUNDEN, nicht Millisekunden");
  assert.equal(e.distanceKm, 10);
  assert.equal(e.avgWatts, 200);
});

test("Zwift: ohne Distanz bleibt es bei 0, nicht bei null", () => {
  // upsertActivities verlangt eine Zahl. Ein null waere ein Typfehler zur
  // Laufzeit, an einer Stelle die niemand sieht.
  const e = leseEinheit({ id: "1", movingTimeInMs: 1_800_000 });
  assert.equal(e.distanceKm, 0);
  assert.equal(e.durationMin, 30);
});

// ── MyWhoosh ────────────────────────────────────────────────────────────────

test("MyWhoosh: DIE Einheiten-Falle — Distanz ist bereits in Kilometern", () => {
  // Anders als Zwift und Strava. Ein uebersehenes /1000 waere kein Absturz,
  // sondern eine 30-km-Fahrt als 30'000 km — und die Duplikat-Erkennung
  // (Distanz auf 2 %) haette danach keine Chance mehr, die Strava-Kopie
  // zuzuordnen. Beide Zeilen zaehlten dann voll in CTL/ATL.
  const e = leseMyWhooshEinheit({ id: "abc", rideDuration: 45, distance: 22.4, watt: 180, heartrate: 132 });
  assert.equal(e.distanceKm, 22.4, "NICHT durch 1000 teilen");
  assert.equal(e.durationMin, 45, "rideDuration ist in MINUTEN");
  assert.equal(e.avgWatts, 180);
  assert.equal(e.avgHr, 132);
});

test("MyWhoosh: Sekunden-Dauer als Ausweichfeld", () => {
  const e = leseMyWhooshEinheit({ id: "x", durationInSeconds: 2700, distance: 18 });
  assert.equal(e.durationMin, 45);
});

test("MyWhoosh: unbrauchbare Zeilen werden ausgelassen", () => {
  assert.equal(leseMyWhooshEinheit(null), null);
  assert.equal(leseMyWhooshEinheit({}), null);
  assert.equal(leseMyWhooshEinheit({ id: "1" }), null, "ohne Dauer");
  assert.equal(leseMyWhooshEinheit({ rideDuration: 30 }), null, "ohne id");
});

// ── Token-Ablauf ────────────────────────────────────────────────────────────

function jwt(payload) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b64({ alg: "HS256" })}.${b64(payload)}.signatur`;
}

test("MyWhoosh: der Ablauf wird aus dem JWT GELESEN, nicht geschaetzt", () => {
  // Der ganze Grund, warum MyWhoosh ohne gespeichertes Passwort auskommt: der
  // Athlet erfaehrt den Ablauf, statt in einen 401 mitten im Sync zu laufen.
  const in7Tagen = Math.floor(Date.now() / 1000) + 7 * 24 * 3600;
  const d = ablaufAusJwt(jwt({ exp: in7Tagen }));
  assert.ok(d instanceof Date);
  assert.equal(Math.round(d.getTime() / 1000), in7Tagen);
});

test("MyWhoosh: unlesbarer oder unplausibler Ablauf gilt als unbefristet", () => {
  // null heisst "kein Ablaufdatum setzen" — dann klaert der erste 401 die Lage.
  // Das ist besser als ein erfundenes Datum, das die Verbindung vorzeitig fuer
  // tot erklaert.
  assert.equal(ablaufAusJwt("kein.jwt"), null);
  assert.equal(ablaufAusJwt(""), null);
  assert.equal(ablaufAusJwt("a.b.c"), null, "Nutzlast ist kein JSON");
  assert.equal(ablaufAusJwt(jwt({ sub: "ohne exp" })), null);
  assert.equal(ablaufAusJwt(jwt({ exp: Math.floor(Date.now() / 1000) - 60 })), null, "abgelaufen ist kein Ablauf");
  assert.equal(
    ablaufAusJwt(jwt({ exp: Math.floor(Date.now() / 1000) + 20 * 365 * 24 * 3600 })),
    null,
    "20 Jahre ist ein Lesefehler, keine Gueltigkeit",
  );
});

// ── Die Zusammenfuehrung mit der Strava-Kopie ───────────────────────────────
//
// Beide Plattformen laden dieselbe Fahrt auch zu Strava hoch. Ohne
// Zusammenfuehrung zaehlte sie doppelt in CTL/ATL/TSB — und der Coach saehe
// zwei Trainings, wo eines war. Das ist der teuerste denkbare Fehler dieser
// Anbindung, weil er nicht auffaellt: beide Zeilen sehen fuer sich richtig aus.

test("eine Zwift-Fahrt wird mit ihrer Strava-Kopie zusammengefuehrt", async () => {
  const { groupLikelyDuplicateActivities } = await import("../lib/analyticsShaping.ts");
  // Beide Zeilen so, wie unsere Syncer sie schreiben. Die Distanz stammt bei
  // beiden aus derselben FIT-Datei, weicht also praktisch nicht ab.
  const zeilen = [
    { id: "a", date: "2026-08-30", type: "Rad", distanceKm: 30.78, durationMin: 60, source: "Zwift" },
    { id: "b", date: "2026-08-30", type: "Rad", distanceKm: 30.78, durationMin: 60, source: "Strava" },
  ];
  const gruppen = groupLikelyDuplicateActivities(zeilen);
  assert.equal(gruppen.length, 1, "beide Zeilen gehoeren in EINE Gruppe");
  assert.deepEqual(gruppen[0].sources.sort(), ["Strava", "Zwift"]);
});

test("die Sportart 'Rad' ist Pflicht, nicht Kosmetik", async () => {
  const { groupLikelyDuplicateActivities } = await import("../lib/analyticsShaping.ts");
  // Waere der Typ "Zwift" statt "Rad", ergaebe typeFamily() auf unserer Seite
  // null. Das blockt zwar nicht (die Regel greift nur, wenn BEIDE Seiten
  // bekannt sind), aber die Sportart traegt auch die Trainingslast: ohne
  // "Rad" nimmt classifySport die LAUF-Schwelle als Naeherung.
  const zeilen = [
    { id: "a", date: "2026-08-30", type: "Rad", distanceKm: 30.78, durationMin: 60, source: "MyWhoosh" },
    { id: "b", date: "2026-08-30", type: "Rad", distanceKm: 30.8, durationMin: 62, source: "Strava" },
  ];
  assert.equal(groupLikelyDuplicateActivities(zeilen).length, 1);
});

test("DER FALL, DER KIPPT: verschiedene Tage werden nie zusammengefuehrt", async () => {
  const { groupLikelyDuplicateActivities } = await import("../lib/analyticsShaping.ts");
  // `a.date !== b.date` ist eine HARTE Vorbedingung. Genau deshalb bilden
  // beide Syncer das Datum in der Zeitzone des Athleten und nicht ueber
  // toISOString(): eine Fahrt um 23:40 Ortszeit faellt bei UTC-Ableitung auf
  // den Folgetag, und dann zaehlt sie doppelt.
  const zeilen = [
    { id: "a", date: "2026-08-30", type: "Rad", distanceKm: 30.78, durationMin: 60, source: "Zwift" },
    { id: "b", date: "2026-08-31", type: "Rad", distanceKm: 30.78, durationMin: 60, source: "Strava" },
  ];
  assert.equal(groupLikelyDuplicateActivities(zeilen).length, 2, "zwei Tage = zwei Einheiten, unrettbar");
});

test("die Tagesgrenze wird in der Zeitzone des Athleten gezogen", async () => {
  const { zonenTeile } = await import("../lib/time.ts");
  // 22:40 UTC am 30.08. ist in Zuerich bereits der 31.08. um 00:40 — genau der
  // Fall, in dem toISOString() den falschen Tag liefert.
  const spaet = new Date("2026-08-30T22:40:00.000Z");
  assert.equal(spaet.toISOString().slice(0, 10), "2026-08-30", "so waere es falsch");
  assert.equal(zonenTeile(spaet, "Europe/Zurich").iso, "2026-08-31", "so ist es richtig");
  // Und umgekehrt fuer einen Athleten weiter westlich.
  assert.equal(zonenTeile(spaet, "America/New_York").iso, "2026-08-30");
});
