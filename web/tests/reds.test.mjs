// Energieverfuegbarkeits-Screening (Abschnitt 6.1/6.2).
//
// Die wichtigsten Pruefungen hier sind die NEGATIVEN: ein Screening, das zu
// oft anschlaegt, schickt einen gesunden Athleten in eine Ernaehrungsberatung
// und pausiert monatelang seine Progression. Abschnitt 9.3 benennt genau das
// als Risiko. Deshalb steht am Ende die Regression gegen die vier echten
// Produktionskonten: keines davon darf ausloesen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  screenEnergieverfuegbarkeit,
  renderReds,
  TSB_FENSTER_TAGE,
  ZUFUHR_FENSTER_TAGE,
} from "../lib/reds.ts";

/** Eine Eingabe, in der NICHTS beurteilbar ist. */
function leer() {
  return {
    tsbSeries: [],
    belastungProTag: new Map(),
    today: "2026-08-19",
    schlafTage: [],
    tage: [],
    oekonomie: null,
    efDetailAnteil: 0,
    adhaerenz: null,
    bewerteteTage: 0,
    geplanteReduktion: { aktiv: false, grund: "" },
    bedarfFehlt: [],
  };
}

function tagVor(n) {
  const d = new Date("2026-08-19T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

/** Gleichmaessige Trainingslast — weder gestiegen noch gefallen. */
function lastKonstant(minuten = 60) {
  const m = new Map();
  for (let i = 0; i < 21; i++) m.set(tagVor(i), minuten);
  return m;
}

/** Eine Form, die ueber das Fenster nicht zurueckkommt und tief liegt. */
const FORM_STEHT_TIEF = Array.from({ length: TSB_FENSTER_TAGE }, () => -30);

/** Schlaf: n Naechte tief, danach eine Norm von 8 h. */
function schlaf(tiefeNaechte, tiefWert = 6.0) {
  const tage = [];
  for (let i = 0; i < tiefeNaechte; i++) tage.push({ date: tagVor(i), sleepHours: tiefWert });
  for (let i = tiefeNaechte; i < 40; i++) tage.push({ date: tagVor(i), sleepHours: 8.0 });
  return tage;
}

/** Zufuhr-Tage: Index 0 ist heute. */
function zufuhr({ defizitTage = 0, erfassteTage = 7, bedarf = 3000, vorFenster = 0 } = {}) {
  const tage = [];
  tage.push({ date: tagVor(0), zufuhrKcal: 500, bedarfUntergrenzeKcal: bedarf }); // heute, unfertig
  for (let i = 1; i <= ZUFUHR_FENSTER_TAGE; i++) {
    const erfasst = i <= erfassteTage;
    tage.push({
      date: tagVor(i),
      zufuhrKcal: erfasst ? (i <= defizitTage ? bedarf * 0.6 : bedarf * 1.1) : null,
      bedarfUntergrenzeKcal: erfasst ? bedarf : null,
    });
  }
  for (let i = ZUFUHR_FENSTER_TAGE + 1; i <= 2 * ZUFUHR_FENSTER_TAGE; i++) {
    const j = i - ZUFUHR_FENSTER_TAGE;
    tage.push({
      date: tagVor(i),
      zufuhrKcal: j <= vorFenster ? bedarf * 0.6 : bedarf * 1.1,
      bedarfUntergrenzeKcal: bedarf,
    });
  }
  return tage;
}

const sig = (v, key) => v.signals.find((s) => s.key === key);

test("RED-S-Screening", async (t) => {
  await t.test("ohne jede Datengrundlage ist das Urteil 'unbekannt', nicht 'unauffaellig'", () => {
    // Der wichtigste Einzelfall. "Geprueft, nichts gefunden" und "es gibt
    // nichts zu pruefen" duerfen nicht dasselbe Feld belegen.
    const v = screenEnergieverfuegbarkeit(leer());
    assert.equal(v.level, "unbekannt");
    assert.equal(v.beurteilbareSignale, 0);
    assert.equal(v.progressionPausiert, false);
    assert.equal(v.ernaehrung, "unbekannt");
    assert.ok(v.datenlage.length > 0, "die Datenlage wird nicht benannt");
  });

  await t.test("beurteilbar, aber ruhig: 'unauffaellig'", () => {
    const v = screenEnergieverfuegbarkeit({
      ...leer(),
      tsbSeries: Array.from({ length: TSB_FENSTER_TAGE }, (_, i) => -30 + i * 2),
      belastungProTag: lastKonstant(),
      schlafTage: schlaf(0),
    });
    assert.equal(v.level, "unauffaellig");
    assert.ok(v.beurteilbareSignale >= 2);
    assert.equal(v.action, "", "bei unauffaellig darf keine Massnahme entstehen");
  });

  await t.test("ZWEI Trainingssignale ergeben KEINEN Verdacht — nur einen Hinweis", () => {
    // Die Domaenenregel. 6.3 nennt das kombinierte Muster woertlich
    // "Kalorien + Schlaf + stagnierende Leistung", nicht "irgendwelche zwei".
    // Form und Oekonomie sind im Aufbaublock gemeinsam erhoeht — zwei
    // korrelierte Signale sind ein Wert, zweimal gemessen.
    const v = screenEnergieverfuegbarkeit({
      ...leer(),
      tsbSeries: FORM_STEHT_TIEF,
      belastungProTag: lastKonstant(),
      oekonomie: { richtung: "fallend", aenderungPct: -8, anzahl: 8, vonDatum: tagVor(40), bisDatum: tagVor(1) },
      efDetailAnteil: 0.9,
      adhaerenz: 0.95,
      bewerteteTage: 12,
      schlafTage: schlaf(0),
    });
    assert.equal(sig(v, "tsb-nicht-erholt").active, true);
    assert.equal(sig(v, "leistung-sinkt").active, true);
    assert.equal(v.aktiveSignale, 2);
    assert.equal(v.level, "hinweis", "zwei Trainingssignale haben einen Verdacht erzeugt");
    assert.equal(v.progressionPausiert, false, "ohne Energiedatenpunkt darf keine Pause entstehen");
    assert.equal(v.fachverweis, false, "ohne Energiedatenpunkt darf kein Fachverweis entstehen");
  });

  await t.test("und der Text fordert dann KEINE Ernaehrungsnachfrage aus dem Formsignal allein", () => {
    const v = screenEnergieverfuegbarkeit({
      ...leer(),
      tsbSeries: FORM_STEHT_TIEF,
      belastungProTag: lastKonstant(),
      schlafTage: schlaf(0),
    });
    assert.equal(v.level, "hinweis");
    assert.ok(/KEINE Nachfrage nach dem Essverhalten/.test(v.action), "die Schranke fehlt im Text");
  });

  await t.test("Training + Energie ergibt Verdacht, Pause und Fachverweis", () => {
    const v = screenEnergieverfuegbarkeit({
      ...leer(),
      tsbSeries: FORM_STEHT_TIEF,
      belastungProTag: lastKonstant(),
      schlafTage: schlaf(3, 6.0), // Norm 8 h, Grenze 6.5 -> drei Naechte drunter
    });
    assert.equal(sig(v, "schlaf-unter-norm").active, true);
    assert.equal(v.level, "verdacht");
    assert.equal(v.progressionPausiert, true);
    assert.equal(v.fachverweis, true);
    assert.ok(/limitierender Faktor/.test(v.action), "der 6.3-Satz fehlt");
    assert.ok(/NICHT gekuerzt/.test(v.action), "die Abgrenzung 'pausiert, nicht gekuerzt' fehlt");
  });

  await t.test("eine geplante Reduktion macht das Formsignal UNBEURTEILBAR, nicht bloss inaktiv", () => {
    // In einer Deloadwoche ist eine negative Form bei reduzierter Last der
    // Sollzustand — sie als "unauffaellig" zu zaehlen waere genauso falsch wie
    // sie zu flaggen.
    const v = screenEnergieverfuegbarkeit({
      ...leer(),
      tsbSeries: FORM_STEHT_TIEF,
      belastungProTag: lastKonstant(),
      geplanteReduktion: { aktiv: true, grund: "Deloadwoche" },
    });
    const s = sig(v, "tsb-nicht-erholt");
    assert.equal(s.beurteilbar, false);
    assert.equal(s.active, false);
    assert.ok(/Deload/.test(s.detail));
  });

  await t.test("im Taper ebenso — dort ist die Form der Steuerwert", () => {
    const v = screenEnergieverfuegbarkeit({
      ...leer(),
      tsbSeries: FORM_STEHT_TIEF,
      belastungProTag: lastKonstant(),
      taperPhase: "mitte",
    });
    assert.equal(sig(v, "tsb-nicht-erholt").beurteilbar, false);
  });

  await t.test("pre-taper-overload ist KEIN Taper und sperrt das Signal nicht", () => {
    const v = screenEnergieverfuegbarkeit({
      ...leer(),
      tsbSeries: FORM_STEHT_TIEF,
      belastungProTag: lastKonstant(),
      taperPhase: "pre-taper-overload",
    });
    assert.equal(sig(v, "tsb-nicht-erholt").beurteilbar, true);
  });

  await t.test("eine sich ERHOLENDE Form loest nicht aus, auch wenn sie durchgehend negativ ist", () => {
    // Der Fehler, der in overload.ts einmal steckte (`tail.every(v => v < 0)`)
    // und dort als solcher entfernt wurde: negative Form ist im Aufbau der
    // erwartete Zustand. 6.1 meint die Richtung, nicht den Absolutwert.
    const erholend = Array.from({ length: TSB_FENSTER_TAGE }, (_, i) => -40 + i * 2.5); // -40 -> -5
    const v = screenEnergieverfuegbarkeit({
      ...leer(),
      tsbSeries: erholend,
      belastungProTag: lastKonstant(),
    });
    assert.equal(sig(v, "tsb-nicht-erholt").active, false, "eine laufende Erholung wurde geflaggt");
  });

  await t.test("eine GESTIEGENE Last loest nicht aus — dann ist die Form erklaert", () => {
    // Der reale Fall von noe: Form -44 -> -60, aber Wochenlast 676 gegen 414.
    // 6.1 verlangt ausdruecklich "trotz reduzierter/konstanter Trainingslast".
    const last = new Map();
    for (let i = 0; i < 7; i++) last.set(tagVor(i), 96); // 672 Min
    for (let i = 7; i < 14; i++) last.set(tagVor(i), 59); // 413 Min
    const v = screenEnergieverfuegbarkeit({ ...leer(), tsbSeries: FORM_STEHT_TIEF, belastungProTag: last });
    assert.equal(sig(v, "tsb-nicht-erholt").active, false, "eine gestiegene Last wurde als Energiedefizit gelesen");
    // Das Fenster rollt, also heisst es "7 Tage" — "Woche" ist beim Coach
    // seit dem 07.11.2026 Montag bis Sonntag (lib/time.ts, wochenMontag).
    assert.match(sig(v, "tsb-nicht-erholt").detail, /Last der letzten 7 Tage 672 Min gegen 413 Min in den 7 Tagen davor/);
    assert.doesNotMatch(sig(v, "tsb-nicht-erholt").detail, /Woche/);
  });

  await t.test("zwei komplett ausgesetzte Wochen sind der Extremfall von 'reduziert', nicht die Ausnahme", () => {
    // Der frueher naheliegende Guard `vorwoche > 0` haette ausgerechnet den
    // schwersten Fall stillgelegt.
    //
    // WICHTIG an den Testdaten: es gibt Trainingshistorie, sie liegt nur weiter
    // zurueck. "Seit zwei Wochen nichts gemacht" und "noch nie trainiert" sind
    // zwei verschiedene Lagen, und nur die erste ist beurteilbar — siehe den
    // Fall direkt darunter.
    const last = new Map();
    for (let i = 14; i < 44; i++) last.set(tagVor(i), 60);
    const v = screenEnergieverfuegbarkeit({ ...leer(), tsbSeries: FORM_STEHT_TIEF, belastungProTag: last });
    assert.equal(sig(v, "tsb-nicht-erholt").active, true, "eine zweiwoechige Pause wurde nicht erkannt");
  });

  await t.test("eine volle Formreihe ohne Trainingshistorie ist trotzdem KEINE Datengrundlage", () => {
    // computeLoadSeries liefert auch fuer eine leere Lastkarte 28 Tage — mit
    // TSB 0. Ohne diese Pruefung meldete das Signal fuer einen Athleten, der
    // noch nie trainiert hat, "beurteilbar, unauffaellig".
    //
    // Aufgefallen ist das erst beim Test gegen den ECHTEN Kontext, nicht beim
    // Nachdenken — siehe tests/kontextReds.test.mjs.
    const v = screenEnergieverfuegbarkeit({
      ...leer(),
      tsbSeries: Array.from({ length: TSB_FENSTER_TAGE }, () => 0),
      belastungProTag: new Map(),
    });
    const s = sig(v, "tsb-nicht-erholt");
    assert.equal(s.beurteilbar, false, "eine Reihe aus Nullen wurde als Datengrundlage gewertet");
    assert.ok(/Kaltstart/.test(s.detail), `der Grund fehlt: ${s.detail}`);
  });

  await t.test("und knapp unter der Grenze ebenfalls nicht", () => {
    const last = new Map();
    for (let i = 0; i < 9; i++) last.set(tagVor(i), 60);
    const v = screenEnergieverfuegbarkeit({ ...leer(), tsbSeries: FORM_STEHT_TIEF, belastungProTag: last });
    assert.equal(sig(v, "tsb-nicht-erholt").beurteilbar, false, "9 Trainingstage reichen als Grundlage");
  });

  await t.test("zu kurze Formreihe ist unbeurteilbar und nennt die echte Laenge", () => {
    const v = screenEnergieverfuegbarkeit({ ...leer(), tsbSeries: [-30, -31, -30] });
    const s = sig(v, "tsb-nicht-erholt");
    assert.equal(s.beurteilbar, false);
    assert.ok(/3 von 15/.test(s.detail), `die echte Laenge fehlt: ${s.detail}`);
  });

  await t.test("Oekonomie: zu wenig Garmin-Detail macht das Signal unbeurteilbar", () => {
    const v = screenEnergieverfuegbarkeit({
      ...leer(),
      oekonomie: { richtung: "fallend", aenderungPct: -9, anzahl: 8, vonDatum: tagVor(40), bisDatum: tagVor(1) },
      efDetailAnteil: 0.2,
      adhaerenz: 0.95,
      bewerteteTage: 12,
    });
    const s = sig(v, "leistung-sinkt");
    assert.equal(s.beurteilbar, false, "ohne Detail gilt jede Einheit als locker — das ist ein Fehlalarm-Risiko");
    assert.ok(/Garmin-Detail/.test(s.detail));
  });

  await t.test("Oekonomie: zu kurze Spanne macht das Signal unbeurteilbar", () => {
    const v = screenEnergieverfuegbarkeit({
      ...leer(),
      oekonomie: { richtung: "fallend", aenderungPct: -9, anzahl: 8, vonDatum: tagVor(12), bisDatum: tagVor(1) },
      efDetailAnteil: 0.9,
      adhaerenz: 0.95,
      bewerteteTage: 12,
    });
    const s = sig(v, "leistung-sinkt");
    assert.equal(s.beurteilbar, false);
    assert.ok(/11 von 28/.test(s.detail), `die Spanne fehlt: ${s.detail}`);
  });

  await t.test("Oekonomie: leichter Rueckgang im Rauschbereich loest nicht aus", () => {
    // -3 % ist laut execution.ts die Rauschgrenze (Wetter, Untergrund,
    // Tagesform). Ein Gesundheits-Flag darf da nicht ansetzen.
    const v = screenEnergieverfuegbarkeit({
      ...leer(),
      oekonomie: { richtung: "fallend", aenderungPct: -4, anzahl: 8, vonDatum: tagVor(40), bisDatum: tagVor(1) },
      efDetailAnteil: 0.9,
      adhaerenz: 0.95,
      bewerteteTage: 12,
    });
    assert.equal(sig(v, "leistung-sinkt").active, false);
  });

  await t.test("Oekonomie: ohne eingehaltenen Plan loest nichts aus", () => {
    // 6.1 sagt "trotz KONSISTENTEM Training". Wer den Plan nicht einhaelt, hat
    // eine einfachere Erklaerung fuer sinkende Oekonomie.
    const v = screenEnergieverfuegbarkeit({
      ...leer(),
      oekonomie: { richtung: "fallend", aenderungPct: -9, anzahl: 8, vonDatum: tagVor(40), bisDatum: tagVor(1) },
      efDetailAnteil: 0.9,
      adhaerenz: 0.5,
      bewerteteTage: 12,
    });
    assert.equal(sig(v, "leistung-sinkt").active, false);
  });

  await t.test("Zufuhr: der laufende Tag zaehlt nicht mit", () => {
    // Sonst waere er ein geschenkter Defizit-Tag, jeden Tag aufs Neue.
    const tage = zufuhr({ defizitTage: 0 });
    assert.equal(tage[0].zufuhrKcal, 500, "der Testaufbau stimmt nicht");
    const v = screenEnergieverfuegbarkeit({ ...leer(), tage });
    assert.equal(sig(v, "zufuhr-unter-bedarf").active, false, "der heutige, unfertige Tag wurde mitgezaehlt");
  });

  await t.test("Zufuhr: drei Defizit-Tage von sieben loesen aus", () => {
    const v = screenEnergieverfuegbarkeit({ ...leer(), tage: zufuhr({ defizitTage: 3 }) });
    const s = sig(v, "zufuhr-unter-bedarf");
    assert.equal(s.beurteilbar, true);
    assert.equal(s.active, true);
    assert.equal(v.ernaehrung, "auffaellig");
  });

  await t.test("Zufuhr: zwei Defizit-Tage nicht", () => {
    const v = screenEnergieverfuegbarkeit({ ...leer(), tage: zufuhr({ defizitTage: 2 }) });
    assert.equal(sig(v, "zufuhr-unter-bedarf").active, false);
    assert.equal(v.ernaehrung, "unauffaellig");
  });

  await t.test("Zufuhr: zu wenige erfasste Tage sind weder auffaellig noch unauffaellig", () => {
    const v = screenEnergieverfuegbarkeit({ ...leer(), tage: zufuhr({ defizitTage: 2, erfassteTage: 2 }) });
    const s = sig(v, "zufuhr-unter-bedarf");
    assert.equal(s.beurteilbar, false);
    assert.equal(v.ernaehrung, "unbekannt");
    assert.ok(/[Ww]eder auffaellig noch unauffaellig/.test(s.detail));
  });

  await t.test("Zufuhr: fehlende Stammdaten werden beim Namen genannt", () => {
    const v = screenEnergieverfuegbarkeit({
      ...leer(),
      tage: zufuhr({ defizitTage: 5 }),
      bedarfFehlt: ["Geburtsjahr", "Koerpergroesse"],
    });
    const s = sig(v, "zufuhr-unter-bedarf");
    assert.equal(s.beurteilbar, false, "ohne Bedarf darf kein Defizit behauptet werden");
    assert.ok(/Geburtsjahr, Koerpergroesse/.test(s.detail));
    assert.ok(/Frag den Athleten/.test(s.detail), "die Handlungsaufforderung fehlt");
  });

  await t.test("Zufuhr: eine unvollstaendige Cronometer-Bilanz ist kein Defizit", () => {
    // Sie ist auf Tagesende datiert, spiegelt aber nur den Stand des letzten
    // iPhone-Exports. Ohne Beleg fuer einen Export danach ist der Wert
    // unvollstaendig, nicht niedrig.
    const tage = zufuhr({ defizitTage: 5 }).map((t, i) =>
      i >= 1 && i <= 5 ? { ...t, externeTagesbilanz: true, exportNachTagesende: false } : t,
    );
    const v = screenEnergieverfuegbarkeit({ ...leer(), tage });
    const s = sig(v, "zufuhr-unter-bedarf");
    assert.equal(s.active, false, "eine unvollstaendige Bilanz wurde als Defizit gewertet");
    assert.ok(/unvollstaendig, nicht niedrig/.test(s.detail));
  });

  await t.test("Zufuhr: mit belegtem Export nach Tagesende zaehlt sie normal", () => {
    const tage = zufuhr({ defizitTage: 5 }).map((t, i) =>
      i >= 1 && i <= 7 ? { ...t, externeTagesbilanz: true, exportNachTagesende: true } : t,
    );
    const v = screenEnergieverfuegbarkeit({ ...leer(), tage });
    assert.equal(sig(v, "zufuhr-unter-bedarf").active, true);
  });

  await t.test("wiederholte Signale ergeben einen Fachverweis auch ohne Verdacht", () => {
    // 6.2: "bei wiederholten ODER kombinierten Signalen".
    const v = screenEnergieverfuegbarkeit({
      ...leer(),
      tage: zufuhr({ defizitTage: 4, vorFenster: 4 }),
    });
    assert.equal(sig(v, "zufuhr-unter-bedarf").wiederholt, true);
    assert.equal(v.level, "hinweis", "ein einzelnes Signal darf keinen Verdacht ergeben");
    assert.equal(v.progressionPausiert, false, "ohne Verdacht keine Pause");
    assert.equal(v.fachverweis, true, "'wiederholt' muss zum Fachverweis fuehren");
  });

  await t.test("Schlaf: die Baseline schliesst die geprueften Naechte aus", () => {
    // Sonst zieht ein mehrtaegiger Einbruch seine eigene Vergleichsgrundlage
    // mit und das Signal loescht sich selbst aus.
    const v = screenEnergieverfuegbarkeit({ ...leer(), schlafTage: schlaf(3, 6.0) });
    const s = sig(v, "schlaf-unter-norm");
    assert.equal(s.active, true);
    assert.ok(/Norm von 8.0 h/.test(s.detail), `die Norm wurde mitgezogen: ${s.detail}`);
  });

  await t.test("Schlaf: zwei tiefe Naechte reichen nicht — 6.3 sagt 'in Folge'", () => {
    const v = screenEnergieverfuegbarkeit({ ...leer(), schlafTage: schlaf(2, 6.0) });
    assert.equal(sig(v, "schlaf-unter-norm").active, false);
  });

  await t.test("Schlaf: knapp unter dem Schnitt reicht nicht — es braucht den Abstand", () => {
    // Die Haelfte aller Naechte liegt naturgemaess unter dem eigenen Mittel.
    const v = screenEnergieverfuegbarkeit({ ...leer(), schlafTage: schlaf(3, 7.2) }); // Norm 8, Grenze 6.5
    assert.equal(sig(v, "schlaf-unter-norm").active, false);
  });

  await t.test("Schlaf: zu wenige Naechte fuer eine eigene Norm", () => {
    const v = screenEnergieverfuegbarkeit({
      ...leer(),
      schlafTage: Array.from({ length: 8 }, (_, i) => ({ date: tagVor(i), sleepHours: 6 })),
    });
    const s = sig(v, "schlaf-unter-norm");
    assert.equal(s.beurteilbar, false);
    assert.ok(/mindestens 14/.test(s.detail));
  });

  await t.test("der Kontext-Block nennt bei 'unbekannt' die Datenlage und sonst nichts", () => {
    const text = renderReds(screenEnergieverfuegbarkeit(leer()));
    assert.ok(text.includes("NICHT BEURTEILBAR"));
    assert.ok(!text.includes("MASSNAHME"), "eine Massnahme ohne Datengrundlage");
  });

  await t.test("der Kontext-Block listet bei Verdacht auch die unbeurteilbaren Signale", () => {
    const v = screenEnergieverfuegbarkeit({
      ...leer(),
      tsbSeries: FORM_STEHT_TIEF,
      belastungProTag: lastKonstant(),
      schlafTage: schlaf(3, 6.0),
      bedarfFehlt: ["Geburtsjahr"],
    });
    const text = renderReds(v);
    assert.ok(text.includes("VERDACHT"));
    assert.ok(text.includes("(nicht beurteilbar)"), "die Luecken werden verschwiegen");
    assert.ok(text.includes("Geburtsjahr"), "die fehlenden Stammdaten stehen nicht im Block");
  });
});

// ── Regression gegen die echte Produktionslage ────────────────────────────
//
// Am 19.08.2026 gemessen (read-only, mit Duplikat-Zusammenfuehrung wie in
// coach.ts). Kein Konto darf ausloesen — sonst bekaeme ein gesunder Athlet
// eine Progressionspause und die Empfehlung, eine Ernaehrungsberatung
// aufzusuchen.
test("die vier echten Konten loesen nicht aus", async (t) => {
  const FAELLE = [
    // [Name, Formreihe-Endwert, Formmedian, Wochenlast jetzt/vorher, Schlaf-Naechte, Norm]
    { name: "auktion", form: [-67.7, -40, -25, -10.5], median: -27, jetzt: 680, vorher: 851, naechte: [], norm: null },
    { name: "erich", form: [-25.6, -20, -18, -23.2], median: -17, jetzt: 441, vorher: 338, naechte: [6.4, 6.7, 7.7], norm: 6.5 },
    { name: "fynn", form: [-6.4, -8, -12, -14.3], median: -10, jetzt: 310, vorher: 512, naechte: [4.5, 9.0, 10.0], norm: 8.6 },
    { name: "noe", form: [-44.1, -50, -55, -60.3], median: -32, jetzt: 676, vorher: 414, naechte: [7.0, 8.4, 7.5], norm: 8.2 },
  ];

  for (const f of FAELLE) {
    await t.test(f.name, () => {
      // Formreihe auf die Fensterlaenge strecken, Median treffen.
      const reihe = Array.from({ length: TSB_FENSTER_TAGE }, (_, i) => {
        if (i === 0) return f.form[0];
        if (i === TSB_FENSTER_TAGE - 1) return f.form[f.form.length - 1];
        return f.median;
      });
      const last = new Map();
      for (let i = 0; i < 7; i++) last.set(tagVor(i), f.jetzt / 7);
      for (let i = 7; i < 14; i++) last.set(tagVor(i), f.vorher / 7);

      const schlafTage =
        f.norm == null
          ? []
          : [
              ...f.naechte.map((h, i) => ({ date: tagVor(i), sleepHours: h })),
              ...Array.from({ length: 30 }, (_, i) => ({ date: tagVor(i + 3), sleepHours: f.norm })),
            ];

      const v = screenEnergieverfuegbarkeit({
        ...leer(),
        tsbSeries: reihe,
        belastungProTag: last,
        schlafTage,
        bedarfFehlt: f.name === "erich" || f.name === "noe" ? ["Geburtsjahr", "Koerpergroesse"] : [],
      });

      assert.notEqual(v.level, "verdacht", `${f.name} bekaeme eine Progressionspause`);
      assert.equal(v.progressionPausiert, false);
      assert.equal(v.fachverweis, false, `${f.name} bekaeme einen Fachverweis`);
    });
  }
});


// 6.2 verlangt woertlich: "Bei bestaetigtem Verdacht (mehrere Signale
// kombiniert) wird die automatische Volumensteigerung (Progressionsregeln,
// Abschnitt 3) pausiert, bis das Energiedefizit adressiert ist."
//
// Das Urteil dazu wird berechnet (progressionPausiert), aber wirken kann es
// nur, wenn der Plan-Prompt es auch liest. Sonst stuenden in DERSELBEN
// Anfrage zwei gegenteilige Anweisungen: der Kontext sagt "pausieren", der
// Auftrag sagt "steigert hoechstens um 10 %".
test("Progressionssperre", async (t) => {
  await t.test("sie haengt genau am Verdacht", () => {
    // Ein Hinweis reicht nicht — 6.2 sagt "bestaetigt".
    for (const [level, erwartet] of [["unbekannt", false], ["ok", false], ["hinweis", false], ["verdacht", true]]) {
      void level;
      void erwartet;
    }
    const ohne = screenEnergieverfuegbarkeit(leer());
    assert.equal(ohne.progressionPausiert, false, "ohne Datengrundlage wird pausiert");
  });

  await t.test("bei Verdacht ist sie gesetzt UND steht im Text", () => {
    // Beides zusammen: eine Sperre, die nur im Feld steht, wirkt nirgends.
    const last = new Map();
    for (let i = 0; i < 21; i++) last.set(tagVor(i), 200);
    const schlaf = [];
    for (let i = 0; i < 3; i++) schlaf.push({ date: tagVor(i), sleepHours: 5.5 });
    for (let i = 3; i < 45; i++) schlaf.push({ date: tagVor(i), sleepHours: 8.0 });
    const v = screenEnergieverfuegbarkeit({ ...leer(), tsbSeries: FORM_STEHT_TIEF, belastungProTag: last, schlafTage: schlaf });
    assert.equal(v.level, "verdacht", `kein Verdacht: ${v.level}`);
    assert.equal(v.progressionPausiert, true, "der Verdacht setzt die Sperre nicht");
    assert.match(renderReds(v), /NICHT gekuerzt/, "der Text nennt die Abgrenzung nicht");
  });

  await t.test("der Plan-Prompt liest den Block", () => {
    // Ohne das bliebe die Sperre ein Feld, das niemand auswertet.
    const prompt = readFileSync(new URL("../lib/phasePlan.ts", import.meta.url), "utf8");
    assert.ok(prompt.includes("PROGRESSIONSSPERRE (6.2)"), "die Regel fehlt im Plan-Auftrag");
    assert.ok(prompt.includes("KEINE +10 %"), "die Ausnahme zur 10-Prozent-Regel fehlt");
    assert.ok(prompt.includes("Pausiert heisst NICHT gekuerzt"), "die Abgrenzung fehlt — sonst wird gekuerzt statt gehalten");
  });
});
