// Die Schwellenwerte auf /analytics sind sichtbar, die Pace steht als m:ss,
// und die Zeit in den Zonen laesst sich nach Puls ODER Pace lesen.
//
// Anlass (21.09.2026): "die Schwellenwerte sollen ersichtlich sein, nicht in
// einem eingeklappten Untermenue; die Formatierung soll Min:Sek sein; und
// unten bei den Pulszonen sollen auch die Pace-Zonen eingebaut sein, mit
// einem Umschalter fuer Pace und Puls."
//
// Geprueft wird die ZUSAGE, nicht eine Formulierung: das Formular steht in
// einem Abschnitt, der vor der Trainingslast kommt, und nirgends in einem
// <details>; das Pace-Feld ist kein Zahlenfeld; die Aktion liest "m:ss";
// eine abgelehnte Eingabe loescht nichts; und die Zonenverteilung bietet
// beide Ansichten an.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { schwellenHerkunft, schwellenpaceAusEingabe } from "../lib/thresholds.ts";
import { schwellenKurzfassung } from "../lib/uhr/struktur.ts";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const seite = lies("../app/analytics/page.tsx");
const formular = lies("../components/analytics/PerformanceThresholdsForm.tsx");
const aktionen = lies("../lib/actions.ts");
// Seit dem 17.10.2026 liest und schreibt die Action das Formular nicht mehr
// selbst, sondern ueber lib/schwellenFormular.ts (unter der Sperre).
const formularLogik = lies("../lib/schwellenFormular.ts");
const verteilung = lies("../components/analytics/klartext/Zonenverteilung.tsx");
const zonenHeute = lies("../components/analytics/klartext/ZonenHeute.tsx");

const stelle = (text, nadel, was) => {
  const i = text.indexOf(nadel);
  assert.ok(i >= 0, `${was} nicht gefunden (${nadel})`);
  return i;
};

test("die Schwellenwerte stehen offen, vor der Trainingslast", async (t) => {
  await t.test("das Formular liegt im Zonen-Abschnitt, nicht mehr am Ende der Trainingslast", () => {
    const zonen = stelle(seite, 'id="zonen-titel"', "der Zonen-Abschnitt");
    const last = stelle(seite, 'id="last-titel"', "der Trainingslast-Abschnitt");
    const form = stelle(seite, "<PerformanceThresholdsForm", "das Schwellen-Formular");
    assert.ok(zonen < form && form < last, "das Formular steht zwischen Zonen-Titel und Trainingslast");
    assert.equal(seite.indexOf("<PerformanceThresholdsForm", form + 1), -1, "und nur einmal");
  });

  await t.test("und in keinem eingeklappten Untermenue", () => {
    // Ein <details> irgendwo VOR dem Formular im selben Abschnitt wuerde es
    // wieder verstecken; ein <details> um die Zonen darunter ebenso.
    const zonen = stelle(seite, 'id="zonen-titel"', "der Zonen-Abschnitt");
    const last = stelle(seite, 'id="last-titel"', "der Trainingslast-Abschnitt");
    assert.equal(seite.slice(zonen, last).includes("<details"), false, "im Zonen-Abschnitt gibt es kein <details>");
    assert.equal(seite.includes("Schwellenwerte anpassen"), false, "die alte Zusammenfassungs-Zeile ist weg");
  });

  await t.test("die Zonen darunter rechnen mit den geprueften Werten, das Formular zeigt die rohen", () => {
    // Das Formular muss einen unplausiblen Wert ZEIGEN, damit er korrigiert
    // werden kann; die Zonen duerfen nicht damit rechnen (sichtbareSchwellen).
    assert.match(seite, /<PerformanceThresholdsForm settings=\{profile\.performanceSettings\}/);
    assert.match(seite, /<ZonenHeute settings=\{schwellen\}/);
  });
});

test("die Schwellenpace als m:ss", async (t) => {
  await t.test("das Feld ist kein Zahlenfeld und verlangt Minuten:Sekunden", () => {
    const feld = stelle(formular, 'name="thresholdPaceMinPerKm"', "das Pace-Feld");
    const tag = formular.slice(formular.lastIndexOf("<input", feld), formular.indexOf("/>", feld));
    assert.doesNotMatch(tag, /type="number"/, "ein Zahlenfeld kennt keinen Doppelpunkt");
    assert.match(tag, /pattern="[^"]*:[^"]*"/, "das Muster verlangt einen Doppelpunkt");
    assert.match(tag, /paceMinSek\(/, "der gespeicherte Wert wird als m:ss angezeigt");
  });

  await t.test("die Aktion liest das Feld ueber die m:ss-Regel", () => {
    assert.match(aktionen, /await speichereSchwellenFormular\(user\.sub, formData\)/, "die Aktion gibt das Formular an lib/schwellenFormular.ts");
    assert.match(formularLogik, /thresholdPaceMinPerKm: schwellenpaceAusEingabe\(/, "die Aktion nutzt schwellenpaceAusEingabe");
    assert.doesNotMatch(formularLogik, /schwelleAusFormular\(formData, "thresholdPaceMinPerKm"\)/, "und nicht mehr die Zahlenlesung");
  });

  await t.test('"4:45" wird 4.75, "4.45" ist die Tipp-Schreibweise fuer dasselbe, "4:45 min/km" auch', () => {
    assert.equal(schwellenpaceAusEingabe("4:45", 5), 4.75);
    assert.equal(schwellenpaceAusEingabe("4.45", 5), 4.75);
    assert.equal(schwellenpaceAusEingabe("4:45 min/km", 5), 4.75);
  });

  await t.test("leer loescht, ein Tippfehler NICHT — der bisherige Wert bleibt", () => {
    assert.equal(schwellenpaceAusEingabe("", 4.75), undefined, "leer heisst loeschen");
    assert.equal(schwellenpaceAusEingabe(null, 4.75), undefined);
    assert.equal(schwellenpaceAusEingabe("4:75", 4.75), 4.75, "75 Sekunden gibt es nicht — Wert bleibt");
    assert.equal(schwellenpaceAusEingabe("abc", 4.75), 4.75);
    assert.equal(schwellenpaceAusEingabe("50:00", 4.75), 4.75, "50 min/km ist Gehen — Wert bleibt");
    assert.equal(schwellenpaceAusEingabe("4:75", undefined), undefined, "ohne bisherigen Wert bleibt es leer");
  });

  await t.test("die Uhr-Kurzfassung nennt die Pace ebenfalls als m:ss", () => {
    // Derselbe Wert, den die Seite als 4:45 zeigt, darf im Prompt fuer die
    // Uhr-Struktur nicht als "4.75 min/km" stehen.
    const text = schwellenKurzfassung({ thresholdPaceMinPerKm: 4.75 });
    assert.match(text, /4:45\/km/);
    assert.doesNotMatch(text, /4\.75/);
  });
});

test("die Herkunft eines Schwellenwerts", () => {
  assert.equal(schwellenHerkunft({ lthrRun: 172, __garmin: { lthrRun: 172 } }, "lthrRun"), "von Garmin");
  assert.equal(schwellenHerkunft({ lthrRun: 175, __garmin: { lthrRun: 172 } }, "lthrRun"), "selbst eingetragen oder geschätzt", "ein veraenderter Wert ist nicht mehr Garmins");
  assert.equal(schwellenHerkunft({ ftpWatts: 250, __apple: { ftpWatts: 250 } }, "ftpWatts"), "von Apple Health");
  assert.equal(schwellenHerkunft({ lthrRun: 172 }, "lthrRun"), "selbst eingetragen oder geschätzt", "ohne Marke: getippt oder geschaetzt — beides moeglich, keines behauptet");
  assert.equal(schwellenHerkunft({}, "lthrRun"), null, "ohne Wert keine Herkunft");
  assert.equal(schwellenHerkunft(null, "lthrRun"), null);
});

test("Zeit in den Zonen: Puls und Pace, umschaltbar", async (t) => {
  await t.test("die Zonenverteilung bietet beide Ansichten ueber die Reiter an", () => {
    const reiter = stelle(verteilung, "<Reiter", "der Umschalter");
    const block = verteilung.slice(reiter, verteilung.indexOf("/>", reiter));
    assert.match(block, /name: "Puls"/);
    // Seit 25.10.2026 je Sportart geordnet (Pace, Leistung): der Pace-Reiter
    // steht als Konstante davor und geht in den Umschalter ein.
    assert.match(verteilung, /const paceReiter = pace \? \[\{ name: "Pace"/);
    assert.match(block, /paceReiter/);
  });

  await t.test("die Seite reicht die Pace-Zeiten hinein — mit Grund, wenn sie leer bleiben", () => {
    const aufruf = stelle(seite, "<Zonenverteilung", "der Aufruf der Zonenverteilung");
    // Bis zum Ende des Abschnitts: im Aufruf steht seit dem Leistungs-Reiter
    // ein eigenes Element (<LeistungsZonen … />) vor der Pace-Ansicht.
    const block = seite.slice(aufruf, seite.indexOf("</Abschnitt>", aufruf));
    assert.match(block, /pace=\{/, "die Pace-Ansicht wird uebergeben");
    assert.match(block, /gruppen: paceGruppen/);
    assert.match(block, /leer: schwellenpace \?/, "der Leergrund haengt daran, ob es eine Schwellenpace gibt");
  });

  await t.test("die Pace-Zeit kommt aus der einen Rechnung, gefuettert mit den Runden", () => {
    assert.match(seite, /paceZonenZeit\(/);
    assert.match(seite, /runden: a\.garminDetail\?\.runden/);
  });

  await t.test("und die Zonenreihe oben zeigt die Pace-Grenzen", () => {
    assert.match(zonenHeute, /paceZonenGrenzen\(settings\?\.thresholdPaceMinPerKm\)/);
    assert.match(zonenHeute, /titel="Pace, Laufen"/);
  });
});
