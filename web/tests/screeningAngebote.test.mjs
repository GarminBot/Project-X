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

const { pruefeScreeningAngebote, LEAFQ_TAKT_WOCHEN, LEAFQ_ERST_AB_WOCHEN, AUSDAUER_SPORTARTEN } =
  await import("../lib/screeningAngebote.ts");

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
    ...ueber,
  };
}

const arten = (e) => pruefeScreeningAngebote(e).map((a) => a.art);
const nimm = (e, art) => pruefeScreeningAngebote(e).find((a) => a.art === art);

// Bei Amateur liegt die Testwoche alle 12 Wochen, jeweils in der letzten
// (Woche 11, 23, 35 …). Das ist die Verankerung von RF-10.
const TESTWOCHE = 11;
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
});

test("Ausdauerfokus bekommt einen Halbjahres-, sonst einen Jahresschluessel", () => {
  assert.ok(AUSDAUER_SPORTARTEN.has("laufsport"));
  assert.ok(!AUSDAUER_SPORTARTEN.has("fussball"));
  const ausdauer = nimm(eingabe(TESTWOCHE, { sport: "laufsport" }), "eisen").dedupKey;
  const jaehrlich = nimm(eingabe(TESTWOCHE, { sport: "fussball" }), "eisen").dedupKey;
  assert.match(ausdauer, /^eisen-2026-H2$/, "August liegt in der zweiten Jahreshaelfte");
  assert.match(jaehrlich, /^eisen-2026$/);
  assert.notEqual(ausdauer, jaehrlich);
});

test("eine Zweitsportart mit Ausdauerfokus zaehlt mit", () => {
  const k = nimm(eingabe(TESTWOCHE, { sport: "fussball", zweitsportarten: ["radsport"] }), "eisen").dedupKey;
  assert.match(k, /H2$/, "Hybrid-Athletinnen trainieren die Ausdauer ebenso");
});

test("der Jahresschluessel wechselt zum Jahreswechsel", () => {
  const jetzt = nimm(eingabe(TESTWOCHE, { sport: "fussball" }), "eisen").dedupKey;
  const spaeter = pruefeScreeningAngebote({
    ...eingabe(TESTWOCHE, { sport: "fussball" }),
    heute: "2027-03-01",
    // Anmeldedatum so, dass 2027-03-01 wieder in eine Testwoche faellt.
    memberSince: new Date(Date.parse("2027-03-01T12:00:00Z") - TESTWOCHE * 7 * 86_400_000),
  }).find((a) => a.art === "eisen");
  assert.equal(spaeter?.dedupKey, "eisen-2027");
  assert.notEqual(jetzt, spaeter?.dedupKey);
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
  assert.match(t, /LEAF-Q/);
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
