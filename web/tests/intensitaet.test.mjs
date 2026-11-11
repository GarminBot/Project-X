// R-51 (Framework 1.1): die 80/20-Verteilung ist volumenabhaengig.
//
// "Seilers 80/20 wurde an Hochvolumen-Elitepopulationen (15-25h+/Woche)
// beobachtet - kein universeller Fixwert. Wenn ein Athlet unabhaengig vom
// Gesamtvolumen eine FIXE MINDESTANZAHL qualitativ hochwertiger Reize braucht,
// wird dieser fixe Anteil bei sinkendem Gesamtvolumen automatisch zu einem
// groesseren Prozentsatz - mathematisch zwingend."
//
// Im Framework-Kontext stand eine feste Zeile "80/20: ~80 % Zone 1-2, 20 %
// Zone 4-5" — ein Athlet mit 4 h/Woche bekam sie genauso wie einer mit 12.
//
// Die Steuergroesse ist ausdruecklich die ANZAHL, nicht der Prozentsatz:
// "Statt die Prozentzahl direkt vorzugeben, wird die Mindestanzahl qualitativ
// unterschiedlicher Reize/Woche gesteuert ... Die Prozentverteilung in der
// Tabelle ist die KONSEQUENZ dieser fixen Mindestanzahl bei sinkendem Volumen,
// nicht ein separat vorgegebener Zielwert."
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  intensitaetsverteilung,
  REIZE_NORMAL,
  REIZE_NIEDRIGES_VOLUMEN,
  FUNDAMENT_SCHWELLE_STUNDEN,
} from "../lib/intensitaet.ts";

test("die Tabelle aus Abschnitt 1.1", async (t) => {
  const faelle = [
    [12, "80:20", "ueber 8-10 h — nahe an der Ursprungsevidenz"],
    [10, "80:20", "obere Stufe"],
    [8, "80:20", "genau an der Grenze"],
    [7, "75:25", "6-8 h"],
    [6, "75:25", "genau an der Grenze"],
    [5, "70:30", "4-6 h, deckt sich mit dem Pyramidal-Modell"],
    [4, "70:30", "genau an der Grenze"],
    [3, "65:35", "unter 4 h — Floor"],
    [1, "65:35", "auch sehr wenig faellt nicht tiefer"],
  ];
  for (const [h, erwartet, warum] of faelle) {
    await t.test(`${h} h/Woche -> ${erwartet} (${warum})`, () => {
      assert.equal(intensitaetsverteilung(h, "amateur").verhaeltnis, erwartet);
    });
  }
});

test("der Floor bei 65:35 wird nicht unterschritten", () => {
  // Das Dokument ist hier ausdruecklich: "Unterhalb dieser Schwelle fehlt
  // Evidenz; Gefahr des schwellenlastigen Musters, das in derselben Quelle
  // (Stoeggl & Sperlich) nachweislich SCHLECHTER abschnitt als polarisiert."
  // Weiter abzusenken waere nicht nur unbelegt, sondern gegen die Datenlage.
  for (const h of [3, 2, 1, 0.5]) {
    assert.equal(intensitaetsverteilung(h, "amateur").verhaeltnis, "65:35", `${h} h`);
  }
});

test("gesteuert wird ueber die ANZAHL, nicht den Prozentsatz", async (t) => {
  await t.test("ab der Fundament-Schwelle ein Reiz", () => {
    assert.equal(intensitaetsverteilung(FUNDAMENT_SCHWELLE_STUNDEN, "amateur").reize, REIZE_NORMAL);
    assert.equal(intensitaetsverteilung(10, "amateur").reize, REIZE_NORMAL);
  });

  await t.test("darunter zwei — das ist die eigentliche Regel", () => {
    // "bei Volumen unter der Fundament-Schwelle auf ZWEI unterschiedliche
    // Qualitaetsreize/Woche zwischen Z3-Z5 angehoben"
    assert.equal(intensitaetsverteilung(FUNDAMENT_SCHWELLE_STUNDEN - 1, "amateur").reize, REIZE_NIEDRIGES_VOLUMEN);
    assert.equal(intensitaetsverteilung(3, "amateur").reize, REIZE_NIEDRIGES_VOLUMEN);
  });

  await t.test("die Begruendung nennt die Anzahl zuerst — als UNTERGRENZE, und behauptet nicht, sie ergebe das Verhaeltnis", () => {
    const b = intensitaetsverteilung(5, "amateur").begruendung;
    assert.ok(b.indexOf("Reize") < b.indexOf("70:30"), b);
    assert.match(b, /mindestens 2 qualitativ unterschiedliche Reize/);
    assert.match(b, /UNTERGRENZE, kein Ziel/);
    // Audit Erich (10.11.2026, F3): hier stand "Das ergibt rund 80:20 … die ANZAHL ist die Vorgabe, das
    // Verhaeltnis nur ihre Folge". Ein Reiz von 25 Minuten ist bei 8.5 h etwa 5 % der Zeit — und der Coach
    // sprach den Satz nach, um zu begruenden, warum es nicht mehr gab.
    const erich = intensitaetsverteilung(8.5, "amateur");
    assert.equal(erich.reize, 1, "die Zahl selbst ist unveraendert");
    assert.match(erich.begruendung, /mindestens 1 qualitativ unterschiedlicher Reiz/);
    assert.doesNotMatch(erich.begruendung, /Das ergibt rund|nur ihre Folge/);
    assert.match(erich.begruendung, /Sag deshalb nie, die Mindestzahl "ergebe" 80:20/);
    assert.match(erich.begruendung, /als Anteil der TRAININGSZEIT bleibt sie ein einstelliger Prozentwert/);
  });
});

test("Einsteiger sind ausgenommen (R-03)", async (t) => {
  await t.test("R-51 gilt nicht", () => {
    const v = intensitaetsverteilung(3, "einsteiger");
    assert.equal(v.gilt, false);
    assert.equal(v.reize, REIZE_NORMAL, "ein Einsteiger bekommt keine angehobene Reizzahl");
  });

  await t.test("und die Begruendung sagt warum", () => {
    assert.match(intensitaetsverteilung(3, "einsteiger").begruendung, /R-03/);
  });

  await t.test("Amateur und Elite dagegen schon", () => {
    for (const l of ["amateur", "elite"]) {
      assert.equal(intensitaetsverteilung(3, l).gilt, true, l);
    }
  });
});

test("ohne Wochenvolumen wird nichts erfunden", async (t) => {
  for (const [wert, name] of [
    [null, "nie gefragt"],
    [undefined, "nicht uebergeben"],
    [0, "offen — der Coach bestimmt"],
  ]) {
    await t.test(name, () => {
      const v = intensitaetsverteilung(wert, "amateur");
      assert.equal(v.gilt, false);
      assert.equal(v.verhaeltnis, "80:20", "es bleibt beim klassischen Richtwert");
      assert.match(v.begruendung, /Frag nach den verfuegbaren Wochenstunden/);
    });
  }
});

test("der Framework-Kontext nutzt die Rechnung statt einer festen Zeile", async (t) => {
  const s = readFileSync(new URL("../lib/framework.ts", import.meta.url), "utf8");
  const ohneKommentare = s
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*)/.test(l))
    .join("\n");

  await t.test("die feste 80/20-Zeile ist raus", () => {
    assert.doesNotMatch(
      ohneKommentare,
      /80\/20: ~80 % Zone 1-2, 20 % Zone 4-5/,
      "die volumenblinde Zeile ist zurueck",
    );
  });

  await t.test("stattdessen die gerechnete", () => {
    assert.match(ohneKommentare, /intensitaetsverteilung\(wochenstunden, level\)/);
    assert.match(ohneKommentare, /\$\{intensitaetsZeile\}/);
  });

  await t.test("und der Athletenkontext reicht das Volumen durch", () => {
    const c = readFileSync(new URL("../lib/coach.ts", import.meta.url), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .split("\n")
      .filter((l) => !/^\s*(\/\/|\*)/.test(l))
      .join("\n");
    const i = c.indexOf("buildFrameworkContext(");
    assert.ok(i > 0, "kein Aufruf");
    assert.match(c.slice(i, i + 1400), /profile\.weeklyGoalHours/, "das Wochenvolumen kommt nicht an");
  });
});
