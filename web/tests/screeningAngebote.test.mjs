// RF-09 (LEAF-Q) und RF-10 (Eisen-Turnus) — die zwei Angebote mit Takt.
//
// ── WAS HIER SCHIEFGEHEN KANN ──────────────────────────────────────────────
//
// Der Turnus-Schluessel ist die ganze Mechanik: er entscheidet, ob eine
// Nachricht genau einmal pro Fenster kommt oder taeglich. Springt er innerhalb
// eines Fensters, bekommt die Athletin denselben Fragebogen mehrfach
// angeboten; springt er nie, kommt er nur ein einziges Mal ueberhaupt.
// Deshalb prueft dieser Test den Schluessel ueber die Zeit und nicht nur, ob
// ueberhaupt etwas zurueckkommt.
import { test } from "node:test";
import assert from "node:assert/strict";

const {
  pruefeScreeningAngebote,
  LEAFQ_TAKT_WOCHEN,
  LEAFQ_ERST_AB_WOCHEN,
  AUSDAUER_SPORTARTEN,
  EISEN_INTERVALL_WOCHEN,
  EISEN_INTERVALL_AUSDAUER_WOCHEN,
} = await import("../lib/screeningAngebote.ts");

const HEUTE = "2026-08-31"; // ein Montag im August -> zweite Jahreshaelfte

/** Anmeldedatum, das genau `n` volle Wochen vor heute liegt. */
function startFuerWoche(n) {
  return new Date(Date.parse(`${HEUTE}T12:00:00Z`) - n * 7 * 86_400_000);
}

function eingabe(wochen, ueber = {}) {
  return {
    geschlecht: "w",
    introAbgeschlossen: true,
    memberSince: startFuerWoche(wochen),
    heute: HEUTE,
    level: "amateur",
    sport: "laufsport",
    zweitsportarten: [],
    zyklusEinwilligung: true,
    ...ueber,
  };
}

const arten = (e) => pruefeScreeningAngebote(e).map((a) => a.art);
const nimm = (e, art) => pruefeScreeningAngebote(e).find((a) => a.art === art);

// Anker ist testLage, nicht die Deload-Woche: bei Amateur alle 5 Wochen,
// faellig in der letzten (Woche 4, 9, 14 …). Woche 9 ist der Fall, in dem
// BEIDE Angebote zusammenfallen — der LEAF-Q ist ab Woche 2 im Fenster 0.
const TESTWOCHE = 9;
const NORMALWOCHE = 10;

// ── Wer gar nichts bekommt ────────────────────────────────────────────────

test("Maenner bekommen keines der beiden Angebote", () => {
  assert.deepEqual(arten(eingabe(TESTWOCHE, { geschlecht: "m" })), []);
});

test("unbekanntes Geschlecht zaehlt wie nein", () => {
  assert.deepEqual(arten(eingabe(TESTWOCHE, { geschlecht: "unbekannt" })), [], "RF-16");
});

test("waehrend des Kennenlernens kommt nichts", () => {
  // Ein Fragebogen ueber Verdauung, Verletzungen und Zyklus als eine der
  // ersten Nachricht waere distanzlos.
  assert.deepEqual(arten(eingabe(TESTWOCHE, { introAbgeschlossen: false })), []);
});

test("ohne Anmeldedatum wird nichts geraten", () => {
  assert.deepEqual(arten(eingabe(TESTWOCHE, { memberSince: null })), []);
});

// ── RF-09: der LEAF-Q-Takt ────────────────────────────────────────────────

test("nicht in den ersten Wochen", () => {
  assert.deepEqual(arten(eingabe(LEAFQ_ERST_AB_WOCHEN - 1)), []);
  assert.deepEqual(arten(eingabe(LEAFQ_ERST_AB_WOCHEN)), ["leafq"]);
});

test("der Schluessel bleibt innerhalb eines Fensters stabil", () => {
  // Waere er instabil, kaeme derselbe Fragebogen mehrmals im selben Fenster.
  const keys = new Set();
  for (let w = LEAFQ_ERST_AB_WOCHEN; w < LEAFQ_TAKT_WOCHEN; w++) {
    keys.add(nimm(eingabe(w), "leafq").dedupKey);
  }
  assert.equal(keys.size, 1, `im ersten Fenster gab es ${keys.size} verschiedene Schluessel`);
});

test("und wechselt beim naechsten Fenster", () => {
  const a = nimm(eingabe(LEAFQ_TAKT_WOCHEN - 1), "leafq").dedupKey;
  const b = nimm(eingabe(LEAFQ_TAKT_WOCHEN), "leafq").dedupKey;
  const c = nimm(eingabe(LEAFQ_TAKT_WOCHEN * 2), "leafq").dedupKey;
  assert.notEqual(a, b);
  assert.notEqual(b, c);
});

test("der Abstand liegt in den von RF-09 genannten 8-12 Wochen", () => {
  // Ueber ein Jahr: an welchen Wochen wechselt der Schluessel?
  const wechsel = [];
  let vorher = null;
  for (let w = LEAFQ_ERST_AB_WOCHEN; w <= 60; w++) {
    const k = nimm(eingabe(w), "leafq").dedupKey;
    if (k !== vorher) wechsel.push(w);
    vorher = k;
  }
  for (let i = 1; i < wechsel.length; i++) {
    const abstand = wechsel[i] - wechsel[i - 1];
    assert.ok(abstand >= 8 && abstand <= 12, `Abstand ${abstand} Wochen liegt ausserhalb von 8-12`);
  }
  assert.ok(wechsel.length >= 5, "in einem Jahr muss es mehrfach angeboten werden");
});

// ── RF-10: Eisen am KPI-Zyklus ────────────────────────────────────────────

test("das Eisen-Angebot haengt an der Testwoche", () => {
  assert.ok(!arten(eingabe(NORMALWOCHE)).includes("eisen"), "in einer normalen Woche nicht");
  assert.ok(arten(eingabe(TESTWOCHE)).includes("eisen"), "in der Testwoche schon");
  assert.ok(!arten(eingabe(TESTWOCHE, { testAusgeschlossen: true })).includes("eisen"), "er hat Tests ausgeschlossen: dann kuendigt auch dieses Angebot keinen an");
});

test("Ausdauerfokus bekommt einen Halbjahres-, sonst einen Jahresschluessel", () => {
  assert.ok(AUSDAUER_SPORTARTEN.has("laufsport"));
  assert.ok(!AUSDAUER_SPORTARTEN.has("fussball"));
  const ausdauer = nimm(eingabe(TESTWOCHE, { sport: "laufsport" }), "eisen").dedupKey;
  const jaehrlich = nimm(eingabe(TESTWOCHE, { sport: "fussball" }), "eisen").dedupKey;
  assert.match(ausdauer, new RegExp("^eisen-" + EISEN_INTERVALL_AUSDAUER_WOCHEN + "-"));
  assert.match(jaehrlich, new RegExp("^eisen-" + EISEN_INTERVALL_WOCHEN + "-"));
  assert.notEqual(ausdauer, jaehrlich);
});

test("eine Zweitsportart mit Ausdauerfokus zaehlt mit", () => {
  const k = nimm(eingabe(TESTWOCHE, { sport: "fussball", zweitsportarten: ["radsport"] }), "eisen").dedupKey;
  assert.match(k, new RegExp("^eisen-" + EISEN_INTERVALL_AUSDAUER_WOCHEN + "-"), "Hybrid-Athletinnen trainieren die Ausdauer ebenso");
});

test("der Turnus-Schluessel kommt aus dem Intervall, nicht aus dem Kalender", () => {
  // Ein Kalenderschluessel aus dem Sendetag hat zwei Fehler: faellt eine
  // Testwoche ueber den Jahres- oder Halbjahreswechsel, wechselt er MITTEN im
  // Faelligkeitsfenster und die Nachricht geht zweimal raus; und
  // "halbjaehrlich" wird zu "irgendwann in dieser Kalenderhaelfte".
  const key = (wochen, sport) => {
    const e = { ...eingabe(wochen, { sport }), heute: HEUTE };
    return pruefeScreeningAngebote(e).find((a) => a.art === "eisen")?.dedupKey;
  };
  // Der Schluessel darf das Datum nicht enthalten.
  assert.doesNotMatch(key(TESTWOCHE, "laufsport"), /2026|2027/);

  // Ueber drei Jahre: wie oft wechselt er? Ausdauer haelbjaehrlich, sonst
  // jaehrlich — gemessen an den tatsaechlichen Wechseln, nicht behauptet.
  const wechsel = (sport) => {
    const gesehen = new Set();
    for (let w = 0; w <= 156; w++) {
      const k = key(w, sport);
      if (k) gesehen.add(k);
    }
    return gesehen.size;
  };
  const ausdauer = wechsel("laufsport");
  const jaehrlich = wechsel("fussball");
  assert.ok(ausdauer > jaehrlich, `Ausdauer muss oefter dran sein (${ausdauer} gegen ${jaehrlich})`);
  assert.equal(EISEN_INTERVALL_AUSDAUER_WOCHEN * 2, EISEN_INTERVALL_WOCHEN, "halbjaehrlich ist die Haelfte von jaehrlich");
});

test("innerhalb eines Turnus bleibt der Schluessel stabil", () => {
  // Zwei Testwochen im selben Halbjahres-Intervall duerfen NICHT zwei
  // Nachrichten ergeben.
  const keys = new Set();
  for (let w = 4; w < EISEN_INTERVALL_AUSDAUER_WOCHEN; w += 5) {
    const k = pruefeScreeningAngebote(eingabe(w)).find((a) => a.art === "eisen")?.dedupKey;
    if (k) keys.add(k);
  }
  assert.equal(keys.size, 1, `im ersten Intervall gab es ${keys.size} verschiedene Schluessel`);
});

// ── Reihenfolge und Inhalt ────────────────────────────────────────────────

test("faellt beides zusammen, kommt Eisen zuerst", () => {
  // Der Aufrufer nimmt das erste noch nicht vergebene Angebot. Eisen ist das
  // seltenere — wer es verpasst, wartet Monate.
  const beide = arten(eingabe(TESTWOCHE));
  assert.deepEqual(beide, ["eisen", "leafq"]);
});

test("der LEAF-Q wird angeboten, nicht verordnet — und ohne Punktwert", () => {
  const t = nimm(eingabe(LEAFQ_ERST_AB_WOCHEN), "leafq").text;
  // ANGELEHNT AN, nicht "das ist der LEAF-Q": die Items des Instruments stehen
  // in keinem der beiden Dokumente, der Coach kann ihn also gar nicht
  // durchfuehren. Ihn trotzdem so zu nennen waere eine Behauptung ueber eine
  // Grundlage, die fehlt.
  assert.match(t, /angelehnt an den LEAF-Q/);
  assert.doesNotMatch(t, /Es gibt einen Fragebogen (LEAF-Q)/);
  for (const bereich of ["Verdauung", "Verletzungen", "Zyklus"]) assert.match(t, new RegExp(bereich));
  assert.match(t, /kein Punktwert/i, "RF-09 ist ein Screening, keine Diagnostik");
  assert.match(t, /keine Diagnose/i);
  assert.match(t, /auch gut/i, "Ablehnen muss ausdruecklich in Ordnung sein");
});

test("der Eisen-Text nennt den Grund und keine Dosis", () => {
  const t = nimm(eingabe(TESTWOCHE), "eisen").text;
  assert.match(t, /Ferritin/);
  assert.match(t, /3-4 %/, "RF-10 verlangt die Begruendung mit der Leistungsrelevanz");
  assert.doesNotMatch(t, /\d+\s*mg/i);
  assert.match(t, /keine Praeparate|empfehle die Messung/i);
});

// ── Die Auswahl unter Reservierung ────────────────────────────────────────

test("ist das erste Angebot schon vergeben, kommt das zweite dran", async () => {
  const { waehleAngebot } = await import("../lib/screeningAngebote.ts");
  const faellig = pruefeScreeningAngebote(eingabe(TESTWOCHE));
  assert.equal(faellig.length, 2, "der Testfall braucht beide Angebote");

  // Das Eisen-Angebot ist diese Woche schon raus, der LEAF-Q noch nicht.
  const vergeben = new Set([faellig[0].dedupKey]);
  const versuche = [];
  const gewaehlt = await waehleAngebot(faellig, async (_kind, key) => {
    versuche.push(key);
    return !vergeben.has(key);
  });
  assert.equal(gewaehlt?.art, "leafq", "das zweite Angebot darf nicht mitblockiert werden");
  assert.deepEqual(versuche, faellig.map((a) => a.dedupKey), "beide muessen versucht worden sein");
});

test("sind alle vergeben, kommt nichts", async () => {
  const { waehleAngebot } = await import("../lib/screeningAngebote.ts");
  const faellig = pruefeScreeningAngebote(eingabe(TESTWOCHE));
  assert.equal(await waehleAngebot(faellig, async () => false), null);
});

test("ist nichts faellig, wird gar nicht reserviert", async () => {
  const { waehleAngebot } = await import("../lib/screeningAngebote.ts");
  let aufrufe = 0;
  const r = await waehleAngebot([], async () => {
    aufrufe++;
    return true;
  });
  assert.equal(r, null);
  assert.equal(aufrufe, 0);
});

// ── RF-16: das Check-in fragt nach dem Zyklus, also braucht es Einwilligung ─

test("ohne Zyklus-Einwilligung wird der Check-in NICHT angeboten", () => {
  // RF-16 fuehrt in der Trigger-Spalte "Alle RF-Regeln" und verlangt opt-in
  // nach Art. 9. Das Angebot nennt den Zyklus ausdruecklich als einen der drei
  // Bereiche — die Frage selbst ist also schon die Erhebung.
  const ohne = arten(eingabe(LEAFQ_ERST_AB_WOCHEN, { zyklusEinwilligung: false }));
  assert.ok(!ohne.includes("leafq"));
  // Gegenprobe: mit Einwilligung kommt er.
  assert.ok(arten(eingabe(LEAFQ_ERST_AB_WOCHEN, { zyklusEinwilligung: true })).includes("leafq"));
});

test("der Eisen-Vorschlag braucht sie NICHT", () => {
  // Ferritin ist ein Blutwert, keine Zyklusangabe. Ihn an die
  // Zyklus-Einwilligung zu haengen waere eine Grenze, die das Dokument nicht
  // zieht — und wuerde RF-10 fuer die meisten Athletinnen abschalten.
  const ohne = arten(eingabe(TESTWOCHE, { zyklusEinwilligung: false }));
  assert.deepEqual(ohne, ["eisen"]);
});

// ── Wann ueberhaupt gesendet werden darf ──────────────────────────────────

test("in der Nachtruhe geht kein Angebot raus", async () => {
  const { darfScreeningRaus } = await import("../lib/screeningAngebote.ts");
  const bei = (stunde, schonGesendet = false) =>
    darfScreeningRaus({ stunde, ruheAbStunde: 22, ruheBisStunde: 6, schonGesendet });

  // Der reale Fall: der Turnus-Schluessel wechselt zur Ortsmitternacht, und
  // der erste Tick danach ist zwangslaeufig "still geblieben".
  assert.equal(bei(0).erlaubt, false, "00:0x war der systematische Fall, nicht der Randfall");
  assert.match(bei(0).grund, /Nachtruhe/);
  assert.equal(bei(5).erlaubt, false);
  assert.equal(bei(22).erlaubt, false);
  assert.equal(bei(23).erlaubt, false);

  // Und die Gegenprobe: tagsueber geht es.
  assert.equal(bei(6).erlaubt, true, "genau an der Untergrenze schon");
  assert.equal(bei(14).erlaubt, true);
  assert.equal(bei(21).erlaubt, true, "genau vor der Obergrenze noch");
});

test("kam heute schon eine Nachricht, wartet das Angebot", () => {
  // Es geht nichts verloren: der Turnus-Schluessel bleibt offen.
  return import("../lib/screeningAngebote.ts").then(({ darfScreeningRaus }) => {
    const r = darfScreeningRaus({ stunde: 14, ruheAbStunde: 22, ruheBisStunde: 6, schonGesendet: true });
    assert.equal(r.erlaubt, false);
    assert.match(r.grund, /schon eine Nachricht/);
  });
});
