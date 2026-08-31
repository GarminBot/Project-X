// RF-11 — Eisen als moegliche Ursache, bevor am Plan gedreht wird.
//
// ── WORAUF DIESER TEST BESONDERS ACHTET ────────────────────────────────────
//
// Nicht auf das Ausloesen, sondern auf das NICHT-Ausloesen. Ein Eisen-Hinweis
// an eine Athletin, die keinen Anlass gegeben hat, ist eine unbelegte
// Unterstellung ueber ihren Koerper — dieselbe Klasse Fehler wie die
// "du isst zu wenig"-Nachricht an jemanden, der das Foto-Feature nur nicht
// nutzt. Deshalb steht bei jeder Bedingung auch die Gegenprobe.
//
// Und die GRENZE: der Text darf nie eine Dosis, ein Praeparat oder eine
// Diagnose enthalten. Das ist keine Stilfrage — Eisen ohne nachgewiesenen
// Mangel kann schaden.
import { test } from "node:test";
import assert from "node:assert/strict";

const { pruefeEisen, BLUTUNG_STARK_TAGE, BLUTUNG_FENSTER_TAGE, FERRITIN_HOEHE_MIN, HOEHE_VORLAUF_MIN_TAGE, HOEHE_VORLAUF_MAX_TAGE } =
  await import("../lib/eisen.ts");

const HEUTE = "2026-08-31";

function vorTagen(n) {
  return new Date(Date.parse(`${HEUTE}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
}
function inTagen(n) {
  return new Date(Date.parse(`${HEUTE}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

/** Basis: Athletin, nichts auffaellig. */
function eingabe(ueber = {}) {
  return {
    geschlecht: "w",
    zyklusTage: [],
    heute: HEUTE,
    stagnationTrotzAdhaerenz: false,
    vorbereitung: null,
    tageBisWettkampf: null,
    ...ueber,
  };
}

const starkeTage = (n, abstand = 3) =>
  Array.from({ length: n }, (_, i) => ({ date: vorTagen(1 + i * abstand), fluss: "stark" }));

// ── Nichts anliegt: nichts kommt ──────────────────────────────────────────

test("eine Athletin ohne Anlass bekommt gar nichts", () => {
  const r = pruefeEisen(eingabe());
  assert.deepEqual(r.anlaesse, []);
  assert.equal(r.text, "");
});

test("normale Blutungen sind kein Anlass", () => {
  const r = pruefeEisen(
    eingabe({ zyklusTage: [{ date: vorTagen(3), fluss: "mittel" }, { date: vorTagen(31), fluss: "leicht" }] }),
  );
  assert.deepEqual(r.anlaesse, []);
});

// ── RF-16: kein Ableiten aus einem fehlenden Wert ─────────────────────────

test("fuer Maenner aendert sich nichts — auch bei identischer Datenlage", () => {
  const lage = { zyklusTage: starkeTage(3), stagnationTrotzAdhaerenz: true };
  assert.deepEqual(pruefeEisen(eingabe({ ...lage, geschlecht: "m" })).anlaesse, []);
});

test("unbekanntes Geschlecht zaehlt wie nein, nicht wie vielleicht", () => {
  const r = pruefeEisen(eingabe({ geschlecht: "unbekannt", stagnationTrotzAdhaerenz: true }));
  assert.deepEqual(r.anlaesse, [], "RF-16 verbietet die Ableitung aus einem fehlenden Wert");
});

// ── Auslöser 1: starke Blutung ────────────────────────────────────────────

test("ein einzelner starker Tag reicht NICHT", () => {
  assert.equal(BLUTUNG_STARK_TAGE, 2);
  assert.deepEqual(pruefeEisen(eingabe({ zyklusTage: starkeTage(1) })).anlaesse, []);
});

test("zwei starke Tage im Fenster loesen aus", () => {
  const r = pruefeEisen(eingabe({ zyklusTage: starkeTage(2) }));
  assert.deepEqual(r.anlaesse, ["starke-blutung"]);
  assert.match(r.text, /Ferritin/);
  assert.match(r.text, /Haemoglobin/);
  assert.match(r.text, /CRP/);
});

test("starke Tage ausserhalb des Fensters zaehlen nicht mehr", () => {
  const alt = [
    { date: vorTagen(BLUTUNG_FENSTER_TAGE + 1), fluss: "stark" },
    { date: vorTagen(BLUTUNG_FENSTER_TAGE + 30), fluss: "stark" },
  ];
  assert.deepEqual(pruefeEisen(eingabe({ zyklusTage: alt })).anlaesse, []);
  // Genau an der Grenze zaehlt er noch — sonst waere die Konstante eine Zahl
  // ohne definiertes Verhalten an ihrem eigenen Rand.
  const rand = [
    { date: vorTagen(BLUTUNG_FENSTER_TAGE), fluss: "stark" },
    { date: vorTagen(BLUTUNG_FENSTER_TAGE - 1), fluss: "stark" },
  ];
  assert.deepEqual(pruefeEisen(eingabe({ zyklusTage: rand })).anlaesse, ["starke-blutung"]);
});

// ── Auslöser 2: Stagnation trotz Adhaerenz ────────────────────────────────

test("Stagnation nennt die Reihenfolge ausdruecklich", () => {
  const r = pruefeEisen(eingabe({ stagnationTrotzAdhaerenz: true }));
  assert.deepEqual(r.anlaesse, ["stagnation"]);
  assert.match(r.text, /VOR einer Planaenderung/, "RF-11 verlangt: erst Eisen, dann Plan");
});

test("ohne Stagnation steht der Planaenderungs-Satz NICHT da", () => {
  const r = pruefeEisen(eingabe({ zyklusTage: starkeTage(2) }));
  assert.doesNotMatch(r.text, /VOR einer Planaenderung/);
});

// ── Auslöser 3: Hoehenlager ───────────────────────────────────────────────

test("das Hoehenfenster hat beide Raender", () => {
  const hoehe = (t) => pruefeEisen(eingabe({ vorbereitung: "hoehe", tageBisWettkampf: t })).anlaesse;
  assert.deepEqual(hoehe(HOEHE_VORLAUF_MIN_TAGE - 1), [], "zu spaet — keine Zeit mehr, den Wert zu heben");
  assert.deepEqual(hoehe(HOEHE_VORLAUF_MIN_TAGE), ["hoehenlager"]);
  assert.deepEqual(hoehe(HOEHE_VORLAUF_MAX_TAGE), ["hoehenlager"]);
  assert.deepEqual(hoehe(HOEHE_VORLAUF_MAX_TAGE + 1), [], "zu frueh — zu abstrakt zum Handeln");
});

test("nur Hoehe, nicht Hitze", () => {
  const r = pruefeEisen(eingabe({ vorbereitung: "hitze", tageBisWettkampf: 42 }));
  assert.deepEqual(r.anlaesse, []);
});

test("die Hoehen-Untergrenze steht mit Zahl im Text", () => {
  const r = pruefeEisen(eingabe({ vorbereitung: "hoehe", tageBisWettkampf: 42 }));
  assert.match(r.text, new RegExp(String(FERRITIN_HOEHE_MIN)));
  assert.match(r.text, /42 Tagen/);
});

// ── Mehrere Anlaesse zugleich ─────────────────────────────────────────────

test("drei Anlaesse ergeben drei Zeilen in einem Block", () => {
  const r = pruefeEisen(
    eingabe({
      zyklusTage: starkeTage(2),
      stagnationTrotzAdhaerenz: true,
      vorbereitung: "hoehe",
      tageBisWettkampf: 42,
    }),
  );
  assert.deepEqual(r.anlaesse, ["starke-blutung", "stagnation", "hoehenlager"]);
  assert.equal(r.text.split("\n").filter((z) => z.startsWith("- ")).length, 3);
  assert.equal(r.text.split("## Eisen").length - 1, 1, "genau eine Ueberschrift");
});

// ── Die Grenze: Messung ja, Dosis nein ────────────────────────────────────

test("kein Text nennt je eine Dosis, ein Praeparat oder eine Diagnose", () => {
  const faelle = [
    eingabe({ zyklusTage: starkeTage(2) }),
    eingabe({ stagnationTrotzAdhaerenz: true }),
    eingabe({ vorbereitung: "hoehe", tageBisWettkampf: 42 }),
  ];
  for (const f of faelle) {
    const t = pruefeEisen(f).text;
    assert.doesNotMatch(t, /\d+\s*mg/i, "eine Milligramm-Angabe waere eine Dosierung");
    assert.doesNotMatch(t, /nimm |einnehmen|Supplement|Tablette|Praeparat einnehmen/i);
    assert.doesNotMatch(t, /du hast (einen )?Eisenmangel|Eisenmangel festgestellt/i);
    // Und die Grenze muss ausdruecklich dastehen, nicht nur eingehalten sein:
    // der Coach formuliert daraus, und was nicht dasteht, kann er nicht wissen.
    assert.match(t, /GRENZE/);
    assert.match(t, /Keine Dosis/);
  }
});
