// Garmins Bestleistungen: typeId-Zuordnung und Formatierung (lib/garminMetrics.ts).
//
// Die Zuordnung ist an ECHTEN Rohwerten belegt (30.08.2026): die laengste
// Fahrt (typeId 8, 114'940.9) datierte exakt auf die an dem Tag gefahrene
// 114.94-km-Runde, die schnellsten 5 km (typeId 3) auf den Testlauf vom
// 17.08., die 1'490 Hoehenmeter (typeId 9) auf die Livigno-Bergausfahrt und
// die 201 W (typeId 10) auf eine Fahrt mit NP 174 / max 1'159 W bei FTP 200.
// Diese Tests halten genau diese Belege als Erwartung fest — und die
// Sicherung, dass eine UNBEKANNTE typeId nie formatiert, sondern als Rohwert
// mit "unbestaetigt" gezeigt wird (die '17:44:33'-Fehlerklasse).
import { test } from "node:test";
import assert from "node:assert/strict";
import { formatBestleistung, rekordArt, renderGarminSnapshot } from "../lib/garminMetrics.ts";

const pr = (typeId, wert, datum = null, aktivitaetsTyp = null) => {
  const art = rekordArt(typeId);
  return {
    typeId,
    wert,
    datum,
    aktivitaetsTyp,
    label: art?.label ?? null,
    einheit: art?.einheit ?? "unbestaetigt",
  };
};

test("die belegten Faelle vom echten Konto formatieren richtig", () => {
  assert.equal(
    formatBestleistung(pr(8, 114940.921875, "2026-08-30", "cycling")),
    "Laengste Fahrt: 114.94 km (2026-08-30)",
  );
  assert.equal(formatBestleistung(pr(3, 1286.56396484375, "2026-08-17", "running")), "Schnellste 5 km: 21:27 (2026-08-17)");
  assert.equal(
    formatBestleistung(pr(9, 1490, "2026-07-16", "cycling")),
    "Meiste Hoehenmeter in einer Fahrt: 1490 Hm (2026-07-16)",
  );
  assert.equal(
    formatBestleistung(pr(10, 201.31333333333333, "2026-08-19", "cycling")),
    "Beste 20-Minuten-Leistung: 201 W (2026-08-19)",
  );
});

test("Zeit-Familie: Kilometer, Meile, 10 km, 40 km — alles Sekunden", () => {
  assert.equal(formatBestleistung(pr(1, 205.217)), "Schnellster Kilometer: 3:25");
  assert.equal(formatBestleistung(pr(2, 325.988)), "Schnellste Meile: 5:26");
  assert.equal(formatBestleistung(pr(4, 3336.613)), "Schnellste 10 km: 55:37");
  assert.equal(formatBestleistung(pr(11, 5084.918)), "Schnellste 40 km: 1:24:45");
});

test("Schritte- und Serien-Rekorde", () => {
  assert.equal(formatBestleistung(pr(12, 47263)), "Meiste Schritte an einem Tag: 47263");
  assert.equal(formatBestleistung(pr(15, 6)), "Laengste Schrittziel-Serie: 6 Tage");
});

test("unbekannte typeId: Rohwert mit 'unbestaetigt', NIE eine geratene Formatierung", () => {
  assert.equal(rekordArt(99), null);
  assert.equal(formatBestleistung(pr(99, 63873.69, null, "cycling")), "Rekord 99 (cycling): 63873.69 (Einheit unbestaetigt)");
  // Genau der dokumentierte Altfehler: 63'873 Meter als Uhrzeit "17:44:33".
  assert.ok(!formatBestleistung(pr(99, 63873.69)).includes("17:44"));
});

test("Coach-Kontext: Trainings-Rekorde ja, Schritte-Rekorde nein", () => {
  const snap = {
    date: "2026-08-30",
    erfolgreich: [],
    leer: [],
    fehlgeschlagen: [],
    bestleistungen: [
      pr(3, 1286.56, "2026-08-17", "running"),
      pr(8, 114940.9, "2026-08-30", "cycling"),
      pr(12, 47263, "2025-10-16", null),
      pr(15, 6, null, null),
    ],
  };
  const text = renderGarminSnapshot(snap);
  assert.ok(text.includes("Bestleistungen: Schnellste 5 km: 21:27 (2026-08-17) | Laengste Fahrt: 114.94 km (2026-08-30)"), text);
  assert.ok(!text.includes("Schritte"), "Schritte-Rekorde gehoeren nicht in den Coach-Kontext");
  // Ohne Rekorde keine Zeile.
  const leerText = renderGarminSnapshot({ ...snap, bestleistungen: [] });
  assert.ok(!leerText.includes("Bestleistungen"));
  // Ein aelterer Stand OHNE das Feld (jsonb kennt kein Schema) darf nicht
  // werfen — genau das hat am 02.09. den ganzen Chat mit einem 500er gestoppt.
  const { bestleistungen: _weg, ...ohneFeld } = snap;
  void _weg;
  assert.doesNotThrow(() => renderGarminSnapshot(ohneFeld));
  assert.ok(!renderGarminSnapshot(ohneFeld).includes("Bestleistungen"));
});
