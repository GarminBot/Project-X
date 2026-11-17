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
    // sprach den Satz nach, um zu begruenden, warum es nicht mehr gab. (Fuer Laeufer wie Erich gilt seit dem
    // 16.11.2026 der Mindestkatalog, Test unten; die Tabelle hier ist die der Sportarten ohne Ausdauerkern.)
    const erich = intensitaetsverteilung(8.5, "amateur", "hyrox");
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
    // Seit dem 17.11.2026 mit der Blockphase von Rad/MTB (lib/grundmodell.ts): dort die Verteilung des Blockmodells.
    // Und mit der gelernten Erholung (lib/erholungsfaehigkeit.ts): langsam deckelt wie ab 45, mit eigenem Grund im Text.
    assert.match(
      ohneKommentare,
      /intensitaetsverteilung\(wochenstunden, level, sport, \{\s*hartTageMax: masters \|\| makro\?\.erholungLangsam \? HARTE_TAGE_MAX : undefined,\s*deckelGrund: !masters && makro\?\.erholungLangsam \? "Bei langsamer Erholung" : undefined,\s*blockmodell: makro\?\.blockmodell === true,\s*\}\)/,
    );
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
    // Bis zur schliessenden Klammer des Aufrufs: der Makro-Block davor waechst mit jeder Lage (seit dem
    // 17.11.2026 auch die Blockphase), ein festes Fenster schlug dann ohne Grund an.
    const aufruf = c.slice(i, c.indexOf(")}", i) + 2);
    assert.match(aufruf, /profile\.weeklyGoalHours/, "das Wochenvolumen kommt nicht an");
  });
});

// ── Grundmodell nach Sportart: der Reiz-Mindestkatalog (Fynns Delta vom 14.11.2026) ──
//
// Fuer Sportarten mit Ausdauerkern (lib/grundmodell.ts) ersetzt er die Tabelle oben: dieselben
// Reizarten fuer Amateur und Elite, die Zahl folgt dem Volumen. Die Tests oben rufen ohne
// Sportart und pruefen damit die Sportarten ohne Ausdauerkern (Hyrox, MX, Fussball, Fitness).

test("Sportarten mit Ausdauerkern: der Reiz-Mindestkatalog nach Wochenstunden", async (t) => {
  const { katalogZeile, reizFenster } = await import("../lib/intensitaet.ts");

  await t.test("die Zeilen: unter 6 h zwei, 6 bis 10 h zwei bis drei, ueber 10 h drei", () => {
    for (const [h, min, max] of [[3, 2, 2], [5.9, 2, 2], [6, 2, 3], [8.5, 2, 3], [10, 2, 3], [10.5, 3, 4], [15, 3, 4]]) {
      const z = katalogZeile(h);
      assert.deepEqual([z.min, z.max], [min, max], `${h} h`);
    }
  });

  await t.test("fuer jede Sportart mit Ausdauerkern — nicht fuer Hyrox, MX, Fussball und Fitness", () => {
    for (const sport of ["laufsport", "triathlon", "ski", "radsport", "mtb"]) {
      assert.equal(intensitaetsverteilung(8.5, "amateur", sport).reize, 2, sport);
      assert.equal(intensitaetsverteilung(12, "amateur", sport).reize, 3, sport);
    }
    for (const sport of ["hyrox", "mx", "fussball", "fitness"]) {
      assert.equal(intensitaetsverteilung(8.5, "amateur", sport).reize, REIZE_NORMAL, sport);
    }
  });

  await t.test("Amateur und Elite gleich — die Zahl folgt dem Volumen, nicht dem Level", () => {
    for (const h of [4, 8, 12]) {
      assert.equal(intensitaetsverteilung(h, "amateur", "laufsport").reize, intensitaetsverteilung(h, "elite", "laufsport").reize, `${h} h`);
    }
  });

  await t.test("Einsteiger behalten die lineare Progression", () => {
    assert.equal(intensitaetsverteilung(8, "einsteiger", "laufsport").gilt, false);
    assert.equal(intensitaetsverteilung(8, "einsteiger", "laufsport").reize, REIZE_NORMAL);
  });

  await t.test("ohne Wochenstunden die kleinste Zeile — und der Coach fragt nach", () => {
    for (const wert of [null, undefined, 0]) {
      const v = intensitaetsverteilung(wert, "amateur", "laufsport");
      assert.equal(v.gilt, true, String(wert));
      assert.equal(v.reize, 2, String(wert));
      assert.match(v.begruendung, /Frag nach den verfuegbaren Wochenstunden/, String(wert));
    }
    assert.doesNotMatch(intensitaetsverteilung(8, "amateur", "laufsport").begruendung, /Frag nach den verfuegbaren Wochenstunden/);
  });

  await t.test("das Fenster der Woche: die Spanne der Zeile, Masters hoechstens zwei harte Tage", () => {
    assert.deepEqual(reizFenster(8.5, "amateur", 1, { sport: "laufsport" }), { min: 2, max: 3 });
    assert.deepEqual(reizFenster(4, "amateur", 1, { sport: "laufsport" }), { min: 2, max: 2 });
    // "3 (+1)": der vierte ist ein Double-Threshold-Tag, im Wochenvertrag zwei Zeilen.
    assert.deepEqual(reizFenster(12, "elite", 1, { sport: "radsport" }), { min: 3, max: 4 });
    assert.deepEqual(reizFenster(8.5, "amateur", 1, { sport: "laufsport", hartTageMax: 2 }), { min: 2, max: 2 });
    // Ueber 10 h waere der dritte Reiz bei Masters nur eine kurze Sub-Schwelle, kein harter Tag.
    assert.deepEqual(reizFenster(12, "amateur", 1, { sport: "laufsport", hartTageMax: 2 }), { min: 2, max: 2 });
    // Ohne Ausdauerkern bleibt das Zyklus-Budget (Hyrox: eine harte Einheit in der LIT-Woche).
    assert.deepEqual(reizFenster(8.5, "amateur", 1, { sport: "hyrox" }), { min: 1, max: 1 });
  });

  await t.test("die Begruendung: Zahl, Zusammensetzung, Untergrenze — und kein '80:20 ergibt sich'", () => {
    const b = intensitaetsverteilung(8.5, "amateur", "laufsport").begruendung;
    assert.match(b, /^Bei 8\.5 h\/Woche: 2-3 Qualitaetsreize je Woche, jede Woche/);
    assert.match(b, /1-2x Schwelle \(Formate wechseln\) und 1x VO2max oder wettkampfspezifisch/);
    assert.match(b, /Steigerungen oder kurze Antritte/);
    assert.match(b, /alle zwei Wochen eine lange Einheit mit Belastungsbloecken/);
    assert.match(b, /UNTERGRENZE, kein Ziel/);
    assert.match(b, /Sag nie, die Zahl "ergebe"/);
    assert.doesNotMatch(intensitaetsverteilung(4, "amateur", "laufsport").begruendung, /lange Einheit mit Belastungsbloecken/, "unter 6 h nicht");
  });
});
