// Garmins Bestleistungen, wie sie in gespeicherten Tagen stehen: jeder Eintrag
// traegt Name und Einheit selbst (lib/garminMetrics.ts). Neue kommen nicht dazu.
//
// Festgehalten ist die Formatierung an echten Werten (30.08.2026) — und die
// Sicherung, dass ein Eintrag OHNE belegte Einheit nie formatiert, sondern als
// Rohwert mit "unbestaetigt" gezeigt wird (die '17:44:33'-Fehlerklasse).
import { test } from "node:test";
import assert from "node:assert/strict";
import { formatBestleistung, renderGarminSnapshot } from "../lib/garminMetrics.ts";

const ARTEN = {
  1: ["Schnellster Kilometer", "sekunden"],
  2: ["Schnellste Meile", "sekunden"],
  3: ["Schnellste 5 km", "sekunden"],
  4: ["Schnellste 10 km", "sekunden"],
  8: ["Laengste Fahrt", "meter"],
  9: ["Meiste Hoehenmeter in einer Fahrt", "hoehenmeter"],
  10: ["Beste 20-Minuten-Leistung", "watt"],
  11: ["Schnellste 40 km", "sekunden"],
  12: ["Meiste Schritte an einem Tag", "schritte"],
  15: ["Laengste Schrittziel-Serie", "tage"],
};
const pr = (typeId, wert, datum = null, aktivitaetsTyp = null) => {
  const [label, einheit] = ARTEN[typeId] ?? [null, "unbestaetigt"];
  return { typeId, wert, datum, aktivitaetsTyp, label, einheit };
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

test("ohne belegte Einheit: Rohwert mit 'unbestaetigt', NIE eine geratene Formatierung", () => {
  assert.equal(formatBestleistung(pr(99, 63873.69, null, "cycling")), "Rekord 99 (cycling): 63873.69 (Einheit unbestaetigt)");
  // Genau der dokumentierte Altfehler: 63'873 Meter als Uhrzeit "17:44:33".
  assert.ok(!formatBestleistung(pr(99, 63873.69)).includes("17:44"));
});

test("Coach-Kontext: Trainings-Rekorde ja, Schritte-Rekorde nein", () => {
  const snap = {
    date: "2026-08-30",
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
