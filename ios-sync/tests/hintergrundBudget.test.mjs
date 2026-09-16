// Das Hintergrund-Budget muss in das Fenster passen, das iOS dem Wecker gibt.
//
// DER VORFALL (16.09.2026): 5 von 9 Hintergrund-Laeufen eines Testers
// scheiterten, ausnahmslos mit "Zeitueberschreitung nach 6 s" beim Upload —
// zweimal davon am selben Morgen kurz vor der Morgennachricht, die daraufhin
// auf einem unvollstaendigen Stand rechnete (HRV 33 statt der spaeter
// nachgelieferten 47.7).
//
// Die Aufteilung war an der falschen Stelle knapp: die Abfragen brauchten
// gemessen 0.4-1.8 s und hatten 7 s, der Upload brauchte mehr als 6 s und
// hatte 6. Der Grund ist nicht die Datenmenge, sondern der kalte Server —
// nachts ist die Vercel-Function garantiert kalt.
//
// WARUM DIESER TEST EXISTIERT: die Rechnung "passt in 25 s" steht sonst nur
// als Kommentar da und veraltet still, sobald jemand eine Zahl anfasst. Genau
// so ist der Fehler entstanden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Die Budgets werden aus der QUELLE gelesen statt importiert: sync.ts zieht
// expo-constants und react-native mit, die es im Test-Runner nicht gibt.
const QUELLE = readFileSync(new URL("../src/sync.ts", import.meta.url), "utf8");

function budget(trigger) {
  const zeile = QUELLE.split("\n").find((z) => z.trim().startsWith(`${trigger}: {`));
  assert.ok(zeile, `Budget-Zeile fuer "${trigger}" nicht gefunden — wurde die Tabelle umbenannt?`);
  const zahl = (feld) => {
    const nach = zeile.split(`${feld}:`)[1];
    assert.ok(nach, `${feld} fehlt in der Zeile "${trigger}"`);
    const ziffern = nach.trim().split(",")[0].split("}")[0].trim();
    return Number(ziffern.split("_").join(""));
  };
  return { zeitbudgetMs: zahl("zeitbudgetMs"), uploadFristMs: zahl("uploadFristMs") };
}

// Aus BackgroundDeliveryManager.swift: ein HealthKit-Ereignis oeffnet ein
// festes Fenster, ohne Zeitstempel fuer JS.
const IOS_FENSTER_MS = 25_000;
// Entprellen (anstoss.ts) plus Hermes-Start. Grosszuegig angesetzt, weil
// beides nicht messbar ist und ein zu knapper Ansatz genau den Fehler
// erzeugt, den dieser Test verhindern soll.
const VORLAUF_MS = 4_500;

test("der Hintergrund-Lauf passt in das iOS-Fenster", () => {
  const b = budget("hintergrund");
  // Die Summe ist der worst case: das Abfrage-Budget wird nur ZWISCHEN
  // Abfragen geprueft, danach folgt hoechstens EIN Upload-Stueck
  // (maxSamplesJeLauf = Teilungsgrenze).
  const summe = VORLAUF_MS + b.zeitbudgetMs + b.uploadFristMs;
  assert.ok(
    summe <= IOS_FENSTER_MS,
    `Hintergrund braucht im worst case ${summe} ms, das Fenster ist ${IOS_FENSTER_MS} ms`,
  );
});

test("der Upload bekommt genug Zeit fuer einen kalten Server", () => {
  const b = budget("hintergrund");
  // Gemessen scheiterten Uploads bei 6 s. Ohne Untergrenze koennte jemand die
  // Frist wieder senken, um "Luft zu schaffen" — und genau das war der Fehler.
  assert.ok(
    b.uploadFristMs >= 10_000,
    `Upload-Frist ${b.uploadFristMs} ms — bei 6 s sind real 5 von 9 Laeufen gescheitert`,
  );
});

test("die Abfragen behalten Reserve ueber dem Gemessenen", () => {
  const b = budget("hintergrund");
  // Beobachtet: 0.4-1.8 s. Alles ab 3 s ist mehr als das Doppelte des
  // schlechtesten echten Laufs.
  assert.ok(b.zeitbudgetMs >= 3_000, `Abfrage-Budget ${b.zeitbudgetMs} ms ist zu knapp`);
});

test("Vordergrund und Aufgabe bleiben grosszuegiger als der Hintergrund", () => {
  // Sie laufen nicht im iOS-Fenster und duerfen deshalb mehr — faellt das um,
  // wurde die Tabelle durcheinandergebracht.
  const h = budget("hintergrund");
  for (const t of ["vordergrund", "aufgabe"]) {
    assert.ok(budget(t).uploadFristMs > h.uploadFristMs, `${t} muss mehr Zeit haben als der Hintergrund`);
  }
});
