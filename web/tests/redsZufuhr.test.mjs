// Das Energieverfuegbarkeits-Screening kann die Zufuhr endlich beurteilen.
//
// ── WAS VORHER WAR ─────────────────────────────────────────────────────────
//
// lib/coach.ts uebergab screenEnergieverfuegbarkeit dauerhaft `tage: []`, mit
// der Notiz, die Zufuhr-Reihe sei "ein eigener Schritt". Damit konnte
// signalZufuhr NIE beurteilbar werden — die Domaene "energie" war blind, und
// das Screening urteilte auf drei statt vier Signalen, ohne dass das irgendwo
// aufgefallen waere.
//
// Das ist zugleich die Vorbedingung fuer RF-08: waere die Menstruationsfunktion
// als Signal dazugekommen, waere sie bei einer Athletin das EINZIGE Signal der
// Domaene gewesen, das feuern kann. Sie liefe damit systematisch schneller in
// den REDs-Verdachtsweg als ein Mann, ohne dass die Energiezufuhr je geprueft
// wurde — genau die Ueberanschuldigung, die lib/reds.ts vermeiden will.
//
// Der erste Test unten ist die Gegenprobe: mit leerer Reihe ist das Signal
// NICHT beurteilbar, mit der gebauten Reihe schon.
import { test } from "node:test";
import assert from "node:assert/strict";

const { baueZufuhrTage } = await import("../lib/redsZufuhr.ts");
const { screenEnergieverfuegbarkeit, ZUFUHR_FENSTER_TAGE, ZUFUHR_ANTEIL } = await import("../lib/reds.ts");

// Ein Athlet, fuer den berechneTdee rechnen kann.
const KOERPER = { gewichtKg: 70, groesseCm: 178, geburtsjahr: 1996, geschlecht: "m" };

// Zurich-Mittag, damit der Tagesschluessel eindeutig ist (keine
// Mitternachtsgrenze, keine Zeitumstellung im Spiel).
const mittags = (iso) => new Date(`${iso}T10:00:00.000Z`);

function tageListe(n, ab = "2026-08-30") {
  const [y, m, d] = ab.split("-").map(Number);
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(y, m - 1, d - i)).toISOString().slice(0, 10));
}

const FENSTER = tageListe(1 + 2 * ZUFUHR_FENSTER_TAGE);

function mahlzeitenMit(kcalProTag) {
  const raus = [];
  for (const [datum, kcal] of Object.entries(kcalProTag)) {
    raus.push({ createdAt: mittags(datum), calories: kcal, source: "Foto" });
  }
  return raus;
}

test("ohne Fenster bleibt die Reihe leer — der Zustand vor dem Fix", () => {
  const reihe = baueZufuhrTage({ tage: FENSTER, mahlzeiten: [], einheiten: [], koerper: KOERPER });
  assert.equal(reihe.length, FENSTER.length);
  // Der Bedarf ist rechenbar (Koerperdaten liegen vor), die Zufuhr nicht.
  assert.ok(reihe[0].bedarfUntergrenzeKcal > 0, "der Bedarf muss rechenbar sein");
  assert.equal(reihe[0].zufuhrKcal, null, "ohne Mahlzeiten gibt es keine Zufuhr");
});

test("Mahlzeiten landen am richtigen Tag", () => {
  const reihe = baueZufuhrTage({
    tage: FENSTER,
    mahlzeiten: [
      { createdAt: mittags(FENSTER[1]), calories: 800, source: "Foto" },
      { createdAt: mittags(FENSTER[1]), calories: 700, source: "Chat" },
      { createdAt: mittags(FENSTER[3]), calories: 2400, source: "Foto" },
    ],
    einheiten: [],
    koerper: KOERPER,
  });
  assert.equal(reihe[1].zufuhrKcal, 1500, "zwei Eintraege desselben Tages werden summiert");
  assert.equal(reihe[3].zufuhrKcal, 2400);
  assert.equal(reihe[2].zufuhrKcal, null, "ein Tag ohne Eintrag bleibt null, nicht 0");
});

test("der Bedarf haengt am Training DIESES Tages", () => {
  const reihe = baueZufuhrTage({
    tage: FENSTER,
    mahlzeiten: [],
    einheiten: [{ date: FENSTER[1], title: "Longrun", type: "Laufen", durationMin: 120, distanceKm: 20 }],
    koerper: KOERPER,
  });
  assert.ok(
    reihe[1].bedarfUntergrenzeKcal > reihe[2].bedarfUntergrenzeKcal,
    "ein 120-Minuten-Longrun muss den Bedarf des Tages heben",
  );
});

test("ohne Koerperdaten bleibt der Bedarf null statt geraten", () => {
  const reihe = baueZufuhrTage({
    tage: FENSTER,
    mahlzeiten: mahlzeitenMit({ [FENSTER[1]]: 1200 }),
    einheiten: [],
    koerper: { gewichtKg: null, groesseCm: null, geburtsjahr: null, geschlecht: null },
  });
  assert.equal(reihe[1].bedarfUntergrenzeKcal, null);
  assert.equal(reihe[1].zufuhrKcal, 1200, "die Zufuhr bleibt trotzdem erfasst");
});

test("eine Cronometer-Tagesbilanz zaehlt als unvollstaendig, nicht als Defizit", () => {
  const reihe = baueZufuhrTage({
    tage: FENSTER,
    mahlzeiten: [{ createdAt: mittags(FENSTER[1]), calories: 900, source: "Cronometer" }],
    einheiten: [],
    koerper: KOERPER,
  });
  assert.equal(reihe[1].externeTagesbilanz, true);
  // Ohne Beleg fuer einen Export NACH Tagesende ist der Wert unvollstaendig,
  // nicht niedrig — zaehleDefizit laesst den Tag deshalb aus der Wertung.
  assert.equal(reihe[1].exportNachTagesende, undefined);
});

// ── Die eigentliche Gegenprobe: wird das Signal beurteilbar? ───────────────

function screen(tage) {
  return screenEnergieverfuegbarkeit({
    tsbSeries: [-5, -4, -3],
    belastungProTag: new Map(),
    today: FENSTER[0],
    schlafTage: FENSTER.map((d) => ({ date: d, sleepHours: 7.5 })),
    tage,
    // Die uebrigen Signale bewusst neutral: gemessen wird hier ausschliesslich,
    // ob die Zufuhr beurteilbar wird.
    oekonomie: null,
    efDetailAnteil: 1,
    adhaerenz: null,
    bewerteteTage: 0,
    geplanteReduktion: { aktiv: false, grund: "" },
    bedarfFehlt: [],
    zyklusTage: [],
  });
}

test("mit leerer Reihe ist die Zufuhr NICHT beurteilbar — mit der Reihe schon", () => {
  const ohne = screen([]);
  const sOhne = ohne.signals.find((s) => s.key === "zufuhr-unter-bedarf");
  assert.equal(sOhne.beurteilbar, false, "das war der Zustand vor dem Fix");

  // Sieben abgeschlossene Tage deutlich unter Bedarf.
  const knapp = {};
  for (const d of FENSTER.slice(1, 1 + ZUFUHR_FENSTER_TAGE)) knapp[d] = 1200;
  const mit = screen(
    baueZufuhrTage({ tage: FENSTER, mahlzeiten: mahlzeitenMit(knapp), einheiten: [], koerper: KOERPER }),
  );
  const sMit = mit.signals.find((s) => s.key === "zufuhr-unter-bedarf");
  assert.equal(sMit.beurteilbar, true, "mit Daten muss das Signal urteilen koennen");
  assert.equal(sMit.active, true, "1200 kcal liegen klar unter dem Bedarf");
});

test("ausreichende Zufuhr ergibt ein beurteilbares, aber inaktives Signal", () => {
  const reichlich = {};
  // Deutlich ueber der Defizit-Grenze (ZUFUHR_ANTEIL des unteren Bedarfsendes).
  for (const d of FENSTER.slice(1, 1 + ZUFUHR_FENSTER_TAGE)) reichlich[d] = 3200;
  const v = screen(
    baueZufuhrTage({ tage: FENSTER, mahlzeiten: mahlzeitenMit(reichlich), einheiten: [], koerper: KOERPER }),
  );
  const s = v.signals.find((s) => s.key === "zufuhr-unter-bedarf");
  assert.equal(s.beurteilbar, true);
  assert.equal(s.active, false, "wer genug isst, darf kein Signal ausloesen");
});

test("der heutige Tag zaehlt bewusst NICHT mit", () => {
  // Nur heute extrem wenig, die abgeschlossenen Tage in Ordnung.
  const werte = { [FENSTER[0]]: 200 };
  for (const d of FENSTER.slice(1, 1 + ZUFUHR_FENSTER_TAGE)) werte[d] = 3200;
  const v = screen(
    baueZufuhrTage({ tage: FENSTER, mahlzeiten: mahlzeitenMit(werte), einheiten: [], koerper: KOERPER }),
  );
  const s = v.signals.find((s) => s.key === "zufuhr-unter-bedarf");
  // Zum Auswertungszeitpunkt ist der laufende Tag fast nie fertig gegessen —
  // er waere sonst jeden Tag ein geschenkter Defizit-Tag.
  assert.equal(s.active, false);
});

test("die Defizit-Grenze ist der ANTEIL des unteren Bedarfsendes", () => {
  const reihe = baueZufuhrTage({ tage: FENSTER, mahlzeiten: [], einheiten: [], koerper: KOERPER });
  const grenze = reihe[1].bedarfUntergrenzeKcal * ZUFUHR_ANTEIL;
  // Knapp darueber darf nicht ausloesen, knapp darunter schon.
  const bau = (kcal) => {
    const w = {};
    for (const d of FENSTER.slice(1, 1 + ZUFUHR_FENSTER_TAGE)) w[d] = kcal;
    return screen(baueZufuhrTage({ tage: FENSTER, mahlzeiten: mahlzeitenMit(w), einheiten: [], koerper: KOERPER }))
      .signals.find((s) => s.key === "zufuhr-unter-bedarf").active;
  };
  assert.equal(bau(Math.ceil(grenze) + 50), false);
  assert.equal(bau(Math.floor(grenze) - 50), true);
});
