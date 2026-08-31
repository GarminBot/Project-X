// Garmins Zyklus- und Schwangerschafts-Endpunkte duerfen von /admin nicht
// abrufbar sein.
//
// ── DIE LUECKE ─────────────────────────────────────────────────────────────
//
// probeGarminAction lehnte bis hierher nur zwei Dinge ab: Status "mutierend"
// und einen fehlenden Pfad. Die drei Katalog-Eintraege zum Menstruationszyklus
// und zur Schwangerschaft stehen auf "verzichtet" — sie sind also NICHT
// mutierend und HABEN einen belegten Pfad. Damit waren sie fuer jeden
// Athleten einen Admin-Klick entfernt, ohne dass er je in die Erhebung
// besonderer Datenkategorien eingewilligt haette.
//
// Das ist eine offene Verletzung von RF-16 und Art. 9 DSGVO, und sie brauchte
// keine einzige geschriebene Zeile, um einzutreten.
//
// ── WARUM EIN QUELLTEXT-TEST ───────────────────────────────────────────────
//
// probeGarminAction ruft requireAdmin() als erste Zeile und braucht danach
// eine Datenbank und eine Garmin-Verbindung. Der Riegel selbst ist eine reine
// Verzweigung ueber dem Status — genau die laesst sich am Quelltext belegen,
// und zwar in beide Richtungen: dass er da ist, UND dass er gegen den STATUS
// prueft statt gegen eine Namensliste, die jemand nachfuehren muesste.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const QUELLE = readFileSync(new URL("../lib/adminActions.ts", import.meta.url), "utf8");
const { GARMIN_KATALOG } = await import("../lib/garminCatalog.ts");

test("die drei Zyklus-Eintraege stehen auf verzichtet und haben einen Pfad", () => {
  const ids = ["get_menstrual_data_for_date", "get_menstrual_calendar_data", "get_pregnancy_summary"];
  for (const id of ids) {
    const e = GARMIN_KATALOG.find((k) => k.id === id);
    assert.ok(e, `Katalog-Eintrag ${id} fehlt`);
    assert.equal(e.status, "verzichtet", id);
    // Genau das war das Problem: ein Pfad ist vorhanden, der alte Riegel
    // griff also nicht.
    assert.ok(e.pfad, `${id} hat einen Pfad — der alte Riegel haette ihn durchgelassen`);
  }
});

test("probeGarminAction lehnt Status verzichtet ab", () => {
  assert.ok(
    /eintrag\.status === "verzichtet"/.test(QUELLE),
    "Der Riegel gegen 'verzichtet' fehlt in lib/adminActions.ts",
  );
});

test("geprueft wird gegen den Status, nicht gegen eine Namensliste", () => {
  // Eine Namensliste muesste jemand nachfuehren, wenn ein neuer verzichteter
  // Eintrag dazukommt. Der Status-Vergleich schuetzt ihn automatisch mit.
  assert.ok(
    !/get_menstrual_data_for_date|get_pregnancy_summary/.test(QUELLE),
    "adminActions.ts nennt Zyklus-Eintraege namentlich — das ist die Liste, die veraltet",
  );
});

test("der Riegel steht VOR dem Netzaufruf", () => {
  const iRiegel = QUELLE.indexOf('eintrag.status === "verzichtet"');
  const iNetz = QUELLE.indexOf("garminRawGetAny");
  assert.ok(iRiegel > 0 && iNetz > 0);
  assert.ok(iRiegel < iNetz, "Der Riegel muss greifen, bevor irgendein Request rausgeht");
});

test("der Riegel schuetzt alle verzichteten Eintraege, nicht nur die drei", () => {
  const verzichtet = GARMIN_KATALOG.filter((e) => e.status === "verzichtet");
  // Zum Zeitpunkt der Aenderung 37. Die Zahl ist nicht der Punkt — der Punkt
  // ist, dass es deutlich mehr als die drei Zyklus-Eintraege sind und der
  // Status-Vergleich sie alle traegt.
  assert.ok(verzichtet.length > 10, `nur ${verzichtet.length} verzichtete Eintraege gefunden`);
});
