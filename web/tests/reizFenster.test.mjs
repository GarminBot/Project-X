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
import { ausnahme, wochen } from "./wochenHelfer.mjs";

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
  const ctx = (h) => ({ wochen: wochen({ qualitaet: reizFenster(h, "amateur", hartBudget(false)) }) });

  await t.test("4 h/Woche mit nur einer harten Einheit wird gemeldet", () => {
    const b = pruefePlan(woche(LIT_WOCHE), LEER, ctx(4)).filter((x) => x.art === "intensitaet");
    assert.equal(b.length, 1);
    assert.equal(b[0].stufe, "hinweis");
    assert.match(b[0].text, /vorgesehen sind 2/);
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

  await t.test("der Hinweis sagt dazu, dass Absicht in Ordnung ist — und verbietet die Ausrede mit einer Phase, die nicht im Plan steht", () => {
    // Es gibt zu viele legitime Gruende (Krankheit, Erholung), die maschinell nicht
    // erkennbar sind. Ein Befund, der so tut, als waere er sicher, waere hier falsch.
    const b = pruefePlan(woche(LIT_WOCHE), LEER, ctx(4)).find((x) => x.art === "intensitaet");
    assert.match(b.text, /Ist es Absicht/);
    // Audit 10.11.2026, F1: der Satz lud das Modell ein, ein fehlendes Qualitaetsstueck mit
    // "Wiedereinstieg" zu erklaeren — ein Etikett, das nirgends im Plan stand.
    assert.doesNotMatch(b.text, /Wiedereinstieg/);
  });
});

test("die Obergrenze meldet eine echte Ueberschreitung", () => {
  const b = pruefePlan(
    woche(["hit", "schwelle", "hit", "z1z2", "ruhe", "schwelle", "ruhe"]),
    LEER,
    { wochen: wochen({ qualitaet: reizFenster(10, "amateur", hartBudget(false)) }) },
  ).filter((x) => x.art === "intensitaet");
  assert.equal(b.length, 1);
  assert.equal(b[0].stufe, "warnung", "zu viel Intensitaet ist ein Widerspruch, kein Grenzfall");
  assert.match(b[0].text, /4 harte Einheiten, vorgesehen sind hoechstens 1/);
});

test("die Ausnahmen — sonst meldet der Test genau die richtigen Wochen", async (t) => {
  const qualitaet = reizFenster(4, "amateur", hartBudget(false));
  const ctx = { wochen: wochen({ qualitaet }) };

  await t.test("Deload, Taper, Test, Lager, Krankheit, Wiedereinstieg: dort ist die Abweichung die Absicht", () => {
    for (const art of ["deload", "taper", "test", "lager", "krank", "wiedereinstieg"]) {
      const b = pruefePlan(woche(LIT_WOCHE), LEER, { wochen: wochen({ qualitaet, ausnahmen: [ausnahme(art, `Ausnahme ${art}`)] }) }).filter(
        (x) => x.art === "intensitaet",
      );
      assert.equal(b.length, 0, `${art} darf nicht melden`);
    }
  });

  await t.test("das Label einer Phase schaltet NICHTS mehr ab — nur Struktur", () => {
    // Audit 10.11.2026, P-1: schon "Kraft-Retest" im Label schaltete sechs Pruefungen ab.
    // wechselGrund gilt fuer die uebrigen Wochenvergleiche, nicht mehr fuer Check 6.
    const b = pruefePlan(woche(LIT_WOCHE), LEER, { ...ctx, wechselGrund: "Testwoche" }).filter((x) => x.art === "intensitaet");
    assert.equal(b.length, 1, "ohne strukturierte Ausnahme meldet Check 6 weiter");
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

  await t.test("ohne Wochenvertrag passiert gar nichts", () => {
    // Ein Aufrufer, der den Wert nicht liefert, bekommt das bisherige
    // Verhalten — kein Fehlalarm aus fehlenden Daten.
    assert.equal(pruefePlan(woche(LIT_WOCHE), LEER, {}).filter((x) => x.art === "intensitaet").length, 0);
  });

  await t.test("Kraft zaehlt nicht als Qualitaetsreiz", () => {
    // Woertlich: Kraft zaehlt "ueber ihre TSS-Naeherung mit in die GESAMTLAST,
    // nicht separat" — also in die Last, nicht in die Zaehlung der Slots.
    const b = pruefePlan(woche(["kraft", "kraft", "z1z2", "kraft", "ruhe", "z1z2", "ruhe"]), LEER, {
      wochen: wochen({ qualitaet: reizFenster(10, "amateur", hartBudget(false)) }),
    }).filter((x) => x.art === "intensitaet");
    assert.equal(b.length, 1, "null Qualitaetsreize trotz drei Krafteinheiten");
    assert.match(b[0].text, /keine harte Einheit/);
  });
});

test("alle Aufrufer lesen DENSELBEN Kontext — und rechnen das Budget je Woche", async (t) => {
  // Frueher baute jeder Aufrufer sein reizFenster selbst (Seite, Nachtlauf, Chat), mit dem
  // Datum von HEUTE fuer beide Wochen. Jetzt steht es einmal in lib/planPruefKontext.ts.
  // (Den Nachtlauf gibt es seit dem 12.11.2026 nicht mehr; der Neuaufbau plant auch die Woche.)
  for (const [name, pfad] of [
    ["/plan", "../app/plan/page.tsx"],
    ["der Neuaufbau und die Wochenplanung", "../lib/plan.ts"],
    ["das Kraft-Netz", "../lib/wochenvertragNetz.ts"],
    ["der Chat-Kontext", "../lib/coach.ts"],
  ]) {
    await t.test(name, () => {
      const s = lies(pfad);
      assert.match(s, /baueWochenKontext\(/, `${pfad}: baut den Pruef-Kontext nicht ueber lib/planPruefKontext.ts`);
      assert.doesNotMatch(s, /reizFenster: reizFenster\(/, `${pfad}: rechnet sein reizFenster wieder selbst`);
      assert.doesNotMatch(s, /\/deload\|taper\|test\|lager\|regeneration\//, `${pfad}: schaltet Pruefungen wieder ueber den Wortlaut des Phasen-Labels`);
    });
  }

  await t.test("der Kontext rechnet Wochenvolumen und Zyklus-Position JE WOCHE", () => {
    const s = lies("../lib/planPruefKontext.ts");
    assert.match(s, /reizFenster\(profile\.weeklyGoalHours,/, "das Wochenvolumen fehlt");
    assert.match(s, /hartBudget\(istBlockwoche\(profile\.memberSince, montag,/, "die Zyklus-Position wird nicht je Woche gerechnet");
  });

  await t.test("und der Mehrsport-Block reicht die Wochenstunden durch", () => {
    const s = lies("../lib/coach.ts");
    assert.match(s, /wochenstunden: profile\.weeklyGoalHours/);
  });
});

test("geprueft wird je KALENDERWOCHE Montag bis Sonntag", async (t) => {
  // Hier stand "die ersten sieben Tage des Fensters" — mit zwei Fehlern in einem
  // (falsche Woche, falsches Budget), nachgestellt am 18.08.2026. Jetzt hat jede
  // Woche ihr eigenes Soll, und die zweite Woche wird mitgeprueft.
  const tag = (d, typ) => ({
    date: d,
    title: typ,
    detail: `Einheit vom Typ ${typ} mit ausreichend Text fuer die uebrigen Pruefungen.`,
    durationMin: typ === "ruhe" ? 0 : 60,
    sessionTyp: typ,
  });
  const ctx = { wochen: wochen({ qualitaet: reizFenster(10, "amateur", hartBudget(false)) }) };

  await t.test("die ZWEITE Woche wird mitgeprueft, mit ihrem Montag im Befund", () => {
    const plan = [
      ...woche(LIT_WOCHE),
      ...["2026-08-24", "2026-08-25", "2026-08-26", "2026-08-27", "2026-08-28", "2026-08-29", "2026-08-30"].map((d, i) =>
        tag(d, i < 3 ? "hit" : i === 6 ? "ruhe" : "z1z2"),
      ),
    ];
    const b = pruefePlan(plan, LEER, ctx).filter((x) => x.art === "intensitaet");
    assert.equal(b.length, 1);
    assert.match(b[0].text, /Woche ab 2026-08-24: 3 harte Einheiten/);
  });

  await t.test("Start am Mittwoch: eine angeschnittene Woche urteilt nicht ueber das MINIMUM", () => {
    // Mo und Di dieser Woche liegen hinter uns; ohne die vergangenen Zeilen weiss niemand,
    // ob die harte Einheit dort stattfand.
    const plan = ["2026-08-19", "2026-08-20", "2026-08-21", "2026-08-22", "2026-08-23"].map((d) => tag(d, "z1z2"));
    const b = pruefePlan(plan, LEER, { wochen: wochen({ qualitaet: reizFenster(10, "amateur", hartBudget(false)), heute: "2026-08-19" }) }).filter(
      (x) => x.art === "intensitaet",
    );
    assert.equal(b.length, 0);
  });

  await t.test("...aber sehr wohl ueber das MAXIMUM: drei harte Einheiten sind eine Tatsache", () => {
    const plan = ["2026-08-19", "2026-08-20", "2026-08-21", "2026-08-22", "2026-08-23"].map((d, i) => tag(d, i < 3 ? "hit" : "z1z2"));
    const b = pruefePlan(plan, LEER, ctx).filter((x) => x.art === "intensitaet");
    assert.equal(b.length, 1);
    assert.match(b[0].text, /3 harte Einheiten/);
  });

  await t.test("mit den vergangenen Zeilen der Woche ist auch das Minimum beurteilbar", () => {
    // Heute ist Mi 19.08.; die Schwelle vom Montag steht in vorwoche (aus planned_workouts).
    const plan = ["2026-08-19", "2026-08-20", "2026-08-21", "2026-08-22", "2026-08-23"].map((d) => tag(d, "z1z2"));
    const mitSchwelle = [{ date: "2026-08-17", sessionTyp: "schwelle", title: "Schwelle", detail: "", durationMin: 60 }];
    const ohneSchwelle = [{ date: "2026-08-17", sessionTyp: "z1z2", title: "Grundlage", detail: "", durationMin: 60 }];
    const w = wochen({ qualitaet: reizFenster(10, "amateur", hartBudget(false)), heute: "2026-08-19", vergangenesGeliefert: true });
    const mit = pruefePlan(plan, LEER, { wochen: w, vorwoche: mitSchwelle }).filter((x) => x.art === "intensitaet");
    const ohne = pruefePlan(plan, LEER, { wochen: w, vorwoche: ohneSchwelle }).filter((x) => x.art === "intensitaet");
    assert.equal(mit.length, 0, "die Schwelle vom Montag zaehlt");
    assert.equal(ohne.length, 1, "ohne sie fehlt der Woche die harte Einheit");
  });

  await t.test("ZEILEN sind keine TAGE: ein AM/PM-Paar macht keine volle Woche", () => {
    // Mit 8.4 erreicht schon eine Vier-Tage-Woche sieben Zeilen.
    const plan = [
      { ...tag("2026-08-19", "z1z2"), slot: "am" },
      { ...tag("2026-08-19", "kraft"), slot: "pm" },
      { ...tag("2026-08-20", "z1z2"), slot: "am" },
      { ...tag("2026-08-20", "kraft"), slot: "pm" },
      { ...tag("2026-08-21", "z1z2"), slot: "am" },
      { ...tag("2026-08-21", "kraft"), slot: "pm" },
      tag("2026-08-22", "z1z2"),
    ];
    const b = pruefePlan(plan, LEER, ctx).filter((x) => x.art === "intensitaet");
    assert.equal(b.length, 0, `nur 4 Tage — kein Urteil ueber das Minimum: ${JSON.stringify(b)}`);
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

  await t.test("Masters (R-83): ein Fenster mit hartTageMax 2 erlaubt zwei harte Tage in einer LIT-Woche", () => {
    // Das Zyklus-Budget (1) ist die Regel fuer alle; R-83 sagt fuer Athleten ab ~45 "Ceiling 1-2/Woche".
    // Erichs zwei Reize pro Woche waren damit nie ein Verstoss — der Code meldete trotzdem
    // "die Zyklus-Woche traegt 1" (Audit 10.11.2026, F7).
    assert.deepEqual(reizFenster(10, "amateur", hartBudget(false), { hartTageMax: 2 }), { min: 1, max: 2 });
    assert.deepEqual(reizFenster(10, "amateur", hartBudget(true), { hartTageMax: 2 }), { min: 1, max: 3 }, "die Blockwoche bleibt bei 3");
    const zwei = woche(["z1z2", "schwelle", "z1z2", "z1z2", "hit", "z1z2", "ruhe"]);
    const ohne = pruefePlan(zwei, LEER, { wochen: wochen({ qualitaet: reizFenster(10, "amateur", hartBudget(false)) }) }).filter((x) => x.art === "intensitaet");
    const mit = pruefePlan(zwei, LEER, { wochen: wochen({ qualitaet: reizFenster(10, "amateur", hartBudget(false), { hartTageMax: 2 }) }) }).filter(
      (x) => x.art === "intensitaet",
    );
    assert.equal(ohne.length, 1, "Nicht-Masters: zwei harte Tage in einer LIT-Woche sind zu viel");
    assert.equal(mit.length, 0, "Masters: zwei sind erlaubt");
  });
});
