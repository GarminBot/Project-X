// Welche Tage der rollende Lauf anfasst.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bestimmeRollTage, entscheideLaufAktion, FENSTER_TAGE, GENAUE_TAGE } from "../lib/planRollTage.ts";

const HEUTE = "2026-08-18";
const tag = (n) => {
  const d = new Date(Date.UTC(2026, 7, 18) + n * 86_400_000);
  return d.toISOString().slice(0, 10);
};
/** Ein volles Fenster ab heute, alles ungepinnt. */
const volles = () => Array.from({ length: FENSTER_TAGE }, (_, i) => ({ date: tag(i), pinned: false }));

test("Normalfall: ein Tag faellt hinten weg, einer kommt dazu", () => {
  // Gestern gerollt, heute ist Tag 1 vergangen -> das Fenster reicht nur noch 13 Tage.
  const v = volles().slice(0, FENSTER_TAGE - 1);
  const r = bestimmeRollTage({ today: HEUTE, vorhanden: v });
  assert.deepEqual(r.anhaengen, [tag(13)]);
  assert.equal(r.ausbauen, tag(GENAUE_TAGE - 1));
});

test("volles Fenster: nur der Ausbau, nichts anzuhaengen", () => {
  const r = bestimmeRollTage({ today: HEUTE, vorhanden: volles() });
  assert.deepEqual(r.anhaengen, []);
  assert.equal(r.ausbauen, tag(6));
});

test("ein vereinbarter Tag wird NIE ausgebaut", () => {
  const v = volles().map((w) => (w.date === tag(6) ? { ...w, pinned: true } : w));
  const r = bestimmeRollTage({ today: HEUTE, vorhanden: v });
  assert.equal(r.ausbauen, null);
  assert.match(r.grund ?? "", /vereinbart/);
});

test("mehrere ausgefallene Tage werden gedeckelt aufgeholt", () => {
  const v = volles().slice(0, 8); // fuenf Tage fehlen hinten
  const r = bestimmeRollTage({ today: HEUTE, vorhanden: v, maxAnhaengen: 3 });
  assert.deepEqual(r.anhaengen, [tag(8), tag(9), tag(10)]);
});

test("eine Luecke MITTEN im Fenster ist kein Rollen und wird nicht gefuellt", () => {
  const v = volles().filter((w) => w.date !== tag(3));
  const r = bestimmeRollTage({ today: HEUTE, vorhanden: v });
  assert.deepEqual(r.anhaengen, [], "der Tag mitten drin gehoert dem Neuaufbau, nicht dem Roller");
  assert.equal(r.ausbauen, tag(6));
});

test("gar kein Plan: der Roller uebernimmt nicht das ganze Fenster", () => {
  const r = bestimmeRollTage({ today: HEUTE, vorhanden: [], maxAnhaengen: 3 });
  assert.equal(r.anhaengen.length, 3, "gedeckelt — ein leerer Plan ist ein Fall fuer den Neuaufbau");
  assert.equal(r.ausbauen, null, "es gibt nichts auszubauen, was nicht existiert");
});

test("vergangene Tage werden nie angefasst", () => {
  const v = [{ date: tag(-3), pinned: false }, ...volles()];
  const r = bestimmeRollTage({ today: HEUTE, vorhanden: v });
  assert.equal(r.anhaengen.every((d) => d >= HEUTE), true);
  assert.ok((r.ausbauen ?? HEUTE) >= HEUTE);
});

test("Monatswechsel: die Datumsrechnung stimmt", () => {
  const r = bestimmeRollTage({ today: "2026-08-30", vorhanden: [{ date: "2026-08-30", pinned: false }] });
  assert.equal(r.anhaengen[0], "2026-08-31");
  assert.equal(r.anhaengen[1], "2026-09-01", "ueber den Monatswechsel hinweg");
});

test("weit entfernte Wiederholungs-Termine blockieren den Horizont NICHT", () => {
  // Der echte Fall vom 18.08.: ein Wochenskelett erzeugt Social-Ride-Zeilen
  // am 02.09., 09.09. und 16.09. Vorher galt der 16.09. als letzter belegter
  // Tag — dahinter lag im Fenster keine Luecke, also wurde NIE etwas
  // angehaengt, und der Horizont wuchs nie.
  const v = volles().slice(0, FENSTER_TAGE - 2);
  v.push({ date: tag(15), pinned: false }, { date: tag(22), pinned: false }, { date: tag(29), pinned: false });
  const r = bestimmeRollTage({ today: HEUTE, vorhanden: v });
  assert.deepEqual(r.anhaengen, [tag(12), tag(13)], "die Luecke IM Fenster muss gefuellt werden");
});

test("ein Termin genau am Fensterrand zaehlt noch dazu", () => {
  const r = bestimmeRollTage({ today: HEUTE, vorhanden: volles() });
  assert.deepEqual(r.anhaengen, [], "Tag 14 ist der letzte im Fenster — voll");
});

test("ein gepinnter Ausbau-Tag blockiert das Anhaengen NICHT", () => {
  // Im Vergleichslauf sah es am 20.08. und 27.08. so aus, als wuerde ein
  // gepinnter Tag den ganzen Lauf verschlucken. Nachgerechnet stimmte das
  // nicht: an beiden Tagen war das Fenster ZUSAETZLICH voll, es gab also
  // wirklich nichts zu tun. Dieser Test haelt fest, dass beides unabhaengig
  // ist — sonst repariert spaeter jemand etwas, das nie kaputt war, oder es
  // geht unbemerkt kaputt.
  const v = volles().slice(0, FENSTER_TAGE - 1).map((w) => (w.date === tag(6) ? { ...w, pinned: true } : w));
  const r = bestimmeRollTage({ today: HEUTE, vorhanden: v });
  assert.equal(r.ausbauen, null, "der vereinbarte Tag bleibt unangetastet");
  assert.deepEqual(r.anhaengen, [tag(13)], "angehaengt wird trotzdem");
  assert.equal(r.grund, undefined, "und der Lauf gilt nicht als uebersprungen");
});

// ── Neuaufbau oder Rollen ───────────────────────────────────────────────────
// Der Bug war kein falscher Zweig, sondern ein FEHLENDER: "faellig, aber der
// Platz ist vergeben" traf weder den einen noch den anderen. Deshalb prueft
// dieser Block alle vier Kombinationen, nicht nur die drei bekannten.
test("entscheideLaufAktion deckt alle vier Kombinationen ab", async (t) => {
  const e = (neuaufbauFaellig, bereitsNeuAufgebaut) =>
    entscheideLaufAktion({ neuaufbauFaellig, bereitsNeuAufgebaut, maxProLauf: 1 });

  await t.test("nicht faellig, Platz frei -> rollen", () => {
    assert.equal(e(false, 0), "rollen");
  });

  await t.test("nicht faellig, Platz vergeben -> rollen", () => {
    // Der Normalfall ab dem zweiten Athleten eines Laufs.
    assert.equal(e(false, 1), "rollen");
  });

  await t.test("faellig, Platz frei -> neuaufbau", () => {
    assert.equal(e(true, 0), "neuaufbau");
  });

  await t.test("DER FALL, DER DURCHFIEL: faellig, Platz vergeben -> rollen", () => {
    // Vorher: weder Neuaufbau noch Rollvorgang. Der Horizont schrumpfte um
    // einen Tag, und die Tagesreservierung war fuer heute verbraucht.
    assert.equal(e(true, 1), "rollen");
  });

  await t.test("es gibt keinen fuenften Ausgang", () => {
    for (const faellig of [true, false]) {
      for (const schon of [0, 1, 2, 7]) {
        const a = entscheideLaufAktion({ neuaufbauFaellig: faellig, bereitsNeuAufgebaut: schon, maxProLauf: 1 });
        assert.ok(a === "neuaufbau" || a === "rollen", `${faellig}/${schon} ergab ${a}`);
      }
    }
  });

  await t.test("mit mehreren Plaetzen pro Lauf verschiebt sich nur die Grenze", () => {
    const m = (schon) => entscheideLaufAktion({ neuaufbauFaellig: true, bereitsNeuAufgebaut: schon, maxProLauf: 3 });
    assert.equal(m(0), "neuaufbau");
    assert.equal(m(2), "neuaufbau");
    assert.equal(m(3), "rollen");
  });
});
