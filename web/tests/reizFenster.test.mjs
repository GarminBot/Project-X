// R-51 (Abschnitt 1.1) wird jetzt auch GEPRUEFT, nicht nur gerendert.
//
// Die Regel stand im Kontext, die Zahl wurde gerechnet (lib/intensitaet.ts),
// und der Coach bekam sie zu lesen. Was nie stattfand: nachzusehen, ob der
// erzeugte Plan sie auch enthaelt. Fuer einen Mehrsport-Athleten prueft
// lib/mehrsport.ts wenigstens die Obergrenze; fuer einen Ein-Sport-Athleten gab
// es gar keine Pruefung — und das ist ausgerechnet die Zielgruppe von R-51
// ("Athlet mit etabliertem Fundament, Wochenvolumen bekannt").
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { intensitaetsverteilung, reizFenster, REIZE_NIEDRIGES_VOLUMEN, REIZE_NORMAL } from "../lib/intensitaet.ts";
import { kontingent } from "../lib/mehrsport.ts";
import { hartBudget } from "../lib/skeleton.ts";
import { pruefePlan } from "../lib/planSanity.ts";

// Die ECHTE Form aus lib/trainingsRealitaet.ts. Hier standen erfundene Felder
// (wochenMinuten, spanneWochen), die im gesamten Produktionscode nicht
// vorkommen — unbemerkt, weil pruefePlan bei einheiten === 0 frueh aussteigt
// und damit JEDE Form "funktioniert" haette.
const LEER = {
  tage: 0,
  einheiten: 0,
  minutenProWoche: 0,
  laengsteEinheitMin: 0,
  gruppen: [],
  hardware: { radPowermeter: false, laufLeistung: false },
};
const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

/** Eine volle Kalenderwoche Mo-So mit den angegebenen Session-Typen. */
const woche = (typen) =>
  typen.map((typ, i) => ({
    date: `2026-08-${17 + i}`,
    title: typ,
    detail: `Einheit vom Typ ${typ} mit ausreichend Text, damit andere Pruefungen nicht mangels Inhalt aussteigen.`,
    durationMin: typ === "ruhe" ? 0 : 60,
    sessionTyp: typ,
  }));

const LIT_WOCHE = ["z1z2", "schwelle", "z1z2", "kraft", "ruhe", "z1z2", "ruhe"];

test("der scheinbare Widerspruch zwischen Zyklus und R-51", async (t) => {
  // Das Zyklus-Budget gibt einer LIT-Woche EINE harte Einheit, R-51 verlangt
  // bei niedrigem Volumen ZWEI. Nebeneinandergelegt sieht das aus wie ein
  // Konflikt zwischen zwei Regeln desselben Dokuments.
  await t.test("Abschnitt 1.1 loest ihn selbst auf: R-51 HEBT die Regel an", () => {
    // "Anknuepfung an die bereits bestehende '1 HIT-/Schwelleneinheit pro
    // LIT-Woche'-Regel oben — bei Volumen unter der Fundament-Schwelle auf 2
    // unterschiedliche Qualitaetsreize/Woche angehoben."
    assert.equal(hartBudget(false), 1, "das reine Zyklus-Budget einer LIT-Woche");
    const f = reizFenster(4, "amateur", hartBudget(false));
    assert.equal(f.min, REIZE_NIEDRIGES_VOLUMEN);
    assert.equal(f.max, REIZE_NIEDRIGES_VOLUMEN, "die Obergrenze zieht mit — sonst waere die Woche zugleich zu voll und zu leer");
  });

  await t.test("bei normalem Volumen bleibt das Zyklus-Budget unberuehrt", () => {
    assert.deepEqual(reizFenster(10, "amateur", hartBudget(false)), { min: REIZE_NORMAL, max: 1 });
    assert.deepEqual(reizFenster(10, "amateur", hartBudget(true)), { min: REIZE_NORMAL, max: 3 });
  });

  await t.test("in einer Blockwoche ist die Untergrenze ohnehin erfuellt", () => {
    const f = reizFenster(4, "amateur", hartBudget(true));
    assert.equal(f.min, 2);
    assert.equal(f.max, 3, "die Blockwoche bleibt bei 3 — R-51 senkt nichts");
  });
});

test("BEFUND IM BESTAND: kontingent() meldete R-51s eigene Anzahl als Verstoss", async (t) => {
  await t.test("vorher: 4 h/Woche, LIT-Woche, Kontingent 1 — aber R-51 verlangt 2", () => {
    // Der alte Code war `return hartBudget(blockwoche)`. Ein Mehrsport-Athlet
    // mit 4 h haette fuer die zweite, von R-51 vorgeschriebene harte Einheit
    // eine Warnung bekommen.
    assert.equal(hartBudget(false), 1);
    assert.equal(intensitaetsverteilung(4, "amateur").reize, 2);
  });

  await t.test("jetzt zieht das Kontingent mit", () => {
    assert.equal(kontingent("amateur", false, 4), 2);
  });

  await t.test("ohne hinterlegtes Volumen bleibt alles wie vorher", () => {
    // Der haeufigste Fall bei Bestandskonten: weeklyGoalHours ist null.
    assert.equal(kontingent("amateur", false, null), hartBudget(false));
    assert.equal(kontingent("amateur", true, undefined), hartBudget(true));
  });

  await t.test("Einsteiger bleiben bei 1 — R-03 nimmt ihnen den Block-Zyklus ganz", () => {
    assert.equal(kontingent("einsteiger", true, 3), 1);
    assert.equal(reizFenster(3, "einsteiger", hartBudget(false)).min, 0, "keine Untergrenze fuer Einsteiger");
  });
});

test("die Untergrenze ist die wichtigere Haelfte", async (t) => {
  // Sie STEIGT bei sinkendem Volumen. Das ist kontraintuitiv — die
  // naheliegende Reaktion auf wenig Zeit ist, die harte Einheit zu streichen.
  const ctx = (h) => ({ reizFenster: reizFenster(h, "amateur", hartBudget(false)) });

  await t.test("4 h/Woche mit nur einer harten Einheit wird gemeldet", () => {
    const b = pruefePlan(woche(LIT_WOCHE), LEER, ctx(4)).filter((x) => x.art === "intensitaet");
    assert.equal(b.length, 1);
    assert.equal(b[0].stufe, "hinweis");
    assert.match(b[0].text, /bei deinem Wochenvolumen sind 2 vorgesehen \(R-51\)/);
    assert.match(b[0].text, /65:35-Floor/);
  });

  await t.test("gar keine harte Einheit ebenfalls", () => {
    const b = pruefePlan(woche(["z1z2", "z1z2", "kraft", "ruhe", "z1z2", "ruhe", "z1z2"]), LEER, ctx(4)).filter(
      (x) => x.art === "intensitaet",
    );
    assert.equal(b.length, 1);
    assert.match(b[0].text, /keine harte Einheit/);
  });

  await t.test("mit zwei harten Einheiten passt es", () => {
    const b = pruefePlan(woche(["z1z2", "schwelle", "z1z2", "hit", "ruhe", "z1z2", "ruhe"]), LEER, ctx(4)).filter(
      (x) => x.art === "intensitaet",
    );
    assert.equal(b.length, 0);
  });

  await t.test("bei 10 h/Woche reicht eine — dieselbe Woche, kein Befund", () => {
    const b = pruefePlan(woche(LIT_WOCHE), LEER, ctx(10)).filter((x) => x.art === "intensitaet");
    assert.equal(b.length, 0);
  });

  await t.test("der Hinweis sagt dazu, dass Absicht in Ordnung ist", () => {
    // Es gibt zu viele legitime Gruende (Krankheit, Wiedereinstieg), die
    // maschinell nicht erkennbar sind. Ein Befund, der so tut, als waere er
    // sicher, waere hier falsch.
    const b = pruefePlan(woche(LIT_WOCHE), LEER, ctx(4)).find((x) => x.art === "intensitaet");
    assert.match(b.text, /Ist es Absicht/);
  });
});

test("die Obergrenze meldet eine echte Ueberschreitung", () => {
  const b = pruefePlan(
    woche(["hit", "schwelle", "hit", "z1z2", "ruhe", "schwelle", "ruhe"]),
    LEER,
    { reizFenster: reizFenster(10, "amateur", hartBudget(false)) },
  ).filter((x) => x.art === "intensitaet");
  assert.equal(b.length, 1);
  assert.equal(b[0].stufe, "warnung", "zu viel Intensitaet ist ein Widerspruch, kein Grenzfall");
  assert.match(b[0].text, /4 harte Einheiten, die Zyklus-Woche trägt 1/);
});

test("die Ausnahmen — sonst meldet der Test genau die richtigen Wochen", async (t) => {
  const ctx = { reizFenster: reizFenster(4, "amateur", hartBudget(false)) };

  await t.test("Deload, Taper, Test, Lager: dort ist die Abweichung die Absicht", () => {
    for (const grund of ["Deloadwoche", "Taper", "Testwoche", "Trainingslager", "Regeneration"]) {
      const b = pruefePlan(woche(LIT_WOCHE), LEER, { ...ctx, wechselGrund: grund }).filter((x) => x.art === "intensitaet");
      assert.equal(b.length, 0, `${grund} darf nicht melden`);
    }
  });

  await t.test("eine Wettkampfwoche wird gar nicht geprueft", () => {
    // Ein Rennen IST der maximale Qualitaetsreiz, und drumherum stehen Taper
    // und Erholung — weder Unter- noch Obergrenze einer normalen Woche passen.
    const b = pruefePlan(woche(["ruhe", "z1z2", "ruhe", "z1z2", "ruhe", "ruhe", "wettkampf"]), LEER, ctx).filter(
      (x) => x.art === "intensitaet",
    );
    assert.equal(b.length, 0);
  });

  await t.test("eine angeschnittene Woche hat per Konstruktion zu wenig von allem", () => {
    // Das Planungsfenster beginnt fast immer mitten in der Woche.
    const b = pruefePlan(woche(LIT_WOCHE).slice(4), LEER, ctx).filter((x) => x.art === "intensitaet");
    assert.equal(b.length, 0);
  });

  await t.test("ohne reizFenster passiert gar nichts", () => {
    // Ein Aufrufer, der den Wert nicht liefert, bekommt das bisherige
    // Verhalten — kein Fehlalarm aus fehlenden Daten.
    assert.equal(pruefePlan(woche(LIT_WOCHE), LEER, {}).filter((x) => x.art === "intensitaet").length, 0);
  });

  await t.test("Kraft zaehlt nicht als Qualitaetsreiz", () => {
    // Woertlich: Kraft zaehlt "ueber ihre TSS-Naeherung mit in die GESAMTLAST,
    // nicht separat" — also in die Last, nicht in die Zaehlung der Slots.
    const b = pruefePlan(woche(["kraft", "kraft", "z1z2", "kraft", "ruhe", "z1z2", "ruhe"]), LEER, {
      reizFenster: reizFenster(10, "amateur", hartBudget(false)),
    }).filter((x) => x.art === "intensitaet");
    assert.equal(b.length, 1, "null Qualitaetsreize trotz drei Krafteinheiten");
    assert.match(b[0].text, /keine harte Einheit/);
  });
});

test("beide Aufrufer liefern den Wert", async (t) => {
  for (const [name, pfad] of [
    ["/plan", "../app/plan/page.tsx"],
    ["die taegliche Rollplanung", "../lib/planRoll.ts"],
  ]) {
    await t.test(name, () => {
      const s = lies(pfad);
      // Auf den AUFRUF pruefen, nicht auf die Importzeile — die stuende auch
      // dann da, wenn der Wert nie uebergeben wird.
      assert.match(s, /reizFenster: reizFenster\(/, `${pfad}: reizFenster wird nicht uebergeben`);
      assert.match(s, /hartBudget\(istBlockwoche\(/, `${pfad}: die Zyklus-Position fehlt`);
      assert.match(s, /profile\.weeklyGoalHours/, `${pfad}: das Wochenvolumen fehlt`);
    });
  }

  await t.test("und der Mehrsport-Block reicht die Wochenstunden durch", () => {
    const s = lies("../lib/coach.ts");
    assert.match(s, /wochenstunden: profile\.weeklyGoalHours/);
  });
});

test("geprueft wird das Fenster, fuer das das Budget gilt", async (t) => {
  // ZWEI FEHLER IN EINEM, beide nachgestellt. Hier stand "die erste
  // KALENDERWOCHE mit mindestens 7 Zeilen".
  //
  // 1. FALSCHE WOCHE: ein Planungsfenster beginnt an sechs von sieben Tagen
  //    mitten in der Woche, die erste Kalenderwoche faellt dann durch, und
  //    geprueft wurden ueberwiegend die Tage 8-14 — fuer die der Plan-Prompt
  //    ausdruecklich nur eine grobe Vorschau verlangt.
  // 2. FALSCHES BUDGET: das Reizfenster kommt mit `istBlockwoche(today)` vom
  //    Aufrufer. Auf eine Woche +7 Tage angewandt stimmt es an rund einem
  //    Drittel der Starttage nicht mehr.
  const tag = (d, typ) => ({
    date: d,
    title: typ,
    detail: `Einheit vom Typ ${typ} mit ausreichend Text fuer die uebrigen Pruefungen.`,
    durationMin: typ === "ruhe" ? 0 : 60,
    sessionTyp: typ,
  });
  const ctx = { reizFenster: reizFenster(10, "amateur", hartBudget(false)) };

  await t.test("Start am Mittwoch: geprueft werden die Tage 1-7, nicht 8-14", () => {
    // Tage 1-7 (Mi-Di) sind sauber, Tage 8-14 haetten drei harte Einheiten.
    const plan = [
      ...["2026-08-19", "2026-08-20", "2026-08-21", "2026-08-22", "2026-08-23", "2026-08-24", "2026-08-25"].map((d, i) =>
        tag(d, i === 1 ? "schwelle" : "z1z2"),
      ),
      ...["2026-08-26", "2026-08-27", "2026-08-28", "2026-08-29", "2026-08-30", "2026-08-31", "2026-09-01"].map((d, i) =>
        tag(d, i < 3 ? "hit" : "z1z2"),
      ),
    ];
    const b = pruefePlan(plan, LEER, ctx).filter((x) => x.art === "intensitaet");
    assert.equal(b.length, 0, `die zweite Woche darf nicht urteilen: ${JSON.stringify(b)}`);
  });

  await t.test("liegt die Ueberschreitung in den Tagen 1-7, meldet er", () => {
    const plan = ["2026-08-19", "2026-08-20", "2026-08-21", "2026-08-22", "2026-08-23", "2026-08-24", "2026-08-25"].map(
      (d, i) => tag(d, i < 3 ? "hit" : "z1z2"),
    );
    const b = pruefePlan(plan, LEER, ctx).filter((x) => x.art === "intensitaet");
    assert.equal(b.length, 1);
    assert.match(b[0].text, /3 harte Einheiten/);
  });

  await t.test("ZEILEN sind keine TAGE: ein AM/PM-Paar macht keine volle Woche", () => {
    // Mit 8.4 erreicht schon eine Vier-Tage-Woche sieben Zeilen.
    const plan = [
      { ...tag("2026-08-19", "hit"), slot: "am" },
      { ...tag("2026-08-19", "kraft"), slot: "pm" },
      { ...tag("2026-08-20", "hit"), slot: "am" },
      { ...tag("2026-08-20", "kraft"), slot: "pm" },
      { ...tag("2026-08-21", "hit"), slot: "am" },
      { ...tag("2026-08-21", "kraft"), slot: "pm" },
      tag("2026-08-22", "z1z2"),
    ];
    const b = pruefePlan(plan, LEER, ctx).filter((x) => x.art === "intensitaet");
    assert.equal(b.length, 0, `nur 4 Tage — kein Urteil: ${JSON.stringify(b)}`);
  });

  await t.test("zwei Einheiten am selben Tag zaehlen aber beide mit", () => {
    const plan = [
      { ...tag("2026-08-19", "hit"), slot: "am" },
      { ...tag("2026-08-19", "schwelle"), slot: "pm" },
      ...["2026-08-20", "2026-08-21", "2026-08-22", "2026-08-23", "2026-08-24", "2026-08-25"].map((d) => tag(d, "z1z2")),
    ];
    const b = pruefePlan(plan, LEER, ctx).filter((x) => x.art === "intensitaet");
    assert.equal(b.length, 1);
    assert.match(b[0].text, /2 harte Einheiten/);
  });
});
