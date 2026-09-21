// Passt es? — die Matrix aus AUFTRAG-TRAININGSPARTNER.md Abschnitt 5, die
// Verschiebbarkeit und die Verfuegbarkeits-Schnittmenge (E4). Rein.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  gemeinsameTage,
  kategorieAus,
  ohnePlan,
  schnittFenster,
  startVorschlag,
  vergleiche,
  verschiebbarkeit,
} from "../lib/partnerMatch.ts";

const lage = (kategorie, dauerMin = 60, verschiebbar = "leicht") => ({ kategorie, dauerMin, verschiebbar });

test("kategorieAus: Typ UND Dauer — lang ist kein eigener Session-Typ", () => {
  assert.equal(kategorieAus({ sessionTyp: "z1z2", durationMin: 45 }), "locker");
  assert.equal(kategorieAus({ sessionTyp: "z1z2", durationMin: 90 }), "lang");
  assert.equal(kategorieAus({ sessionTyp: "z1z2", durationMin: 60, title: "Longrun Zone 1-2" }), "lang");
  assert.equal(kategorieAus({ sessionTyp: "hit" }), "hart");
  assert.equal(kategorieAus({ sessionTyp: "schwelle" }), "hart");
  assert.equal(kategorieAus({ sessionTyp: "kraft" }), "kraft");
  assert.equal(kategorieAus({ sessionTyp: "ruhe" }), "ruhe");
  assert.equal(kategorieAus({ sessionTyp: "fix" }), "fix");
  assert.equal(kategorieAus({ sessionTyp: "wettkampf" }), "wettkampf");
  // Altbestand ohne Session-Typ: aus dem Titel, wie das Gate.
  assert.equal(kategorieAus({ title: "Ruhetag" }), "ruhe");
  assert.equal(kategorieAus({ title: "6x800m Intervalle" }), "hart");
});

test("Die Matrix — symmetrisch", () => {
  const faelle = [
    ["locker", "locker", "passt"],
    ["locker", "hart", "umplanen"],
    ["locker", "lang", "knapp"],
    ["locker", "kraft", "nein"],
    ["hart", "hart", "passt"],
    ["hart", "lang", "nein"],
    ["hart", "kraft", "nein"],
    ["lang", "lang", "passt"],
    ["kraft", "kraft", "passt"],
    ["locker", "ruhe", "nein"],
    ["hart", "wettkampf", "nein"],
    ["lang", "fix", "nein"],
  ];
  for (const [a, b, erwartet] of faelle) {
    assert.equal(vergleiche(lage(a), lage(b)).urteil, erwartet, `${a}/${b}`);
    assert.equal(vergleiche(lage(b), lage(a)).urteil, erwartet, `${b}/${a} (Symmetrie)`);
  }
});

test("lang/lang: passt bei aehnlicher Dauer, sonst knapp", () => {
  assert.equal(vergleiche(lage("lang", 120), lage("lang", 100)).urteil, "passt");
  assert.equal(vergleiche(lage("lang", 150), lage("lang", 90)).urteil, "knapp");
  assert.equal(vergleiche(lage("lang", null), lage("lang", 90)).urteil, "passt", "unbekannte Dauer gilt als aehnlich");
});

test("umplanen nur, wenn einer verschieben kann — Ruhetag ist geschuetzt, Gate sperrt", () => {
  assert.equal(vergleiche(lage("locker", 60, "fest"), lage("hart", 60, "fest")).urteil, "nein");
  assert.equal(vergleiche(lage("locker", 60, "gesperrt"), lage("hart", 60, "gesperrt")).urteil, "nein");
  assert.equal(vergleiche(lage("locker", 60, "gesperrt"), lage("hart", 60, "leicht")).urteil, "umplanen");
  assert.equal(vergleiche(lage("locker", 60, "schwer"), lage("hart", 60, "fest")).urteil, "umplanen");
  // Ein geschuetzter Ruhetag wird nie zur Verhandlungsmasse — egal was der andere hat.
  assert.equal(vergleiche(lage("ruhe", 0, "geschuetzt"), ohnePlan()).urteil, "nein");
});

test("E10: kein Plan — moeglich, aber ohne Abgleich; der Satz sagt, wer", () => {
  const r = vergleiche(lage("locker"), ohnePlan());
  assert.equal(r.urteil, "offen");
  assert.match(r.satz, /Dein Freund hat/);
  assert.match(vergleiche(ohnePlan(), lage("locker")).satz, /Du hast/);
  assert.match(vergleiche(ohnePlan(), ohnePlan()).satz, /beide/);
  assert.equal(r.typ, "locker");
});

test("E1: kein Satz verraet die Einheit des anderen", () => {
  // Ein Satz wie "einer locker, einer hart" legt bei bekannter eigener
  // Einheit die fremde offen. Gezeigt wird, was fuer das PAAR gilt.
  for (const a of ["locker", "hart", "lang", "kraft"]) {
    for (const b of ["locker", "hart", "lang", "kraft"]) {
      const { satz, urteil } = vergleiche(lage(a), lage(b));
      if (urteil === "passt") continue; // "beide lang" ist dann ohnehin gleich
      assert.doesNotMatch(satz, /einer (locker|hart|lang), einer/i, `${a}/${b}: "${satz}"`);
    }
  }
  assert.match(vergleiche(lage("locker"), lage("fix")).satz, /belegt/);
  assert.doesNotMatch(vergleiche(lage("locker"), lage("fix")).satz, /Vereinstraining|Wettkampf/);
});

test("Verschiebbarkeit: Rangfolge", () => {
  assert.equal(verschiebbarkeit({ kategorie: "fix" }), "fest");
  assert.equal(verschiebbarkeit({ kategorie: "wettkampf", reduzieren: true }), "fest");
  assert.equal(verschiebbarkeit({ kategorie: "ruhe" }), "geschuetzt");
  assert.equal(verschiebbarkeit({ kategorie: "locker", reduzieren: true }), "gesperrt");
  assert.equal(verschiebbarkeit({ kategorie: "locker", skelettRolle: "schluessel" }), "schwer");
  assert.equal(verschiebbarkeit({ kategorie: "hart" }), "schwer");
  assert.equal(verschiebbarkeit({ kategorie: "locker", vereinbart: true }), "schwer");
  assert.equal(verschiebbarkeit({ kategorie: "locker" }), "leicht");
});

test("Verfuegbarkeit: nur Tage, die BEIDE anbieten — die Datenschutzgrenze", () => {
  const meine = [{ weekdays: [1, 3, 5], startTime: "17:00", endTime: "20:00" }];
  const seine = [
    { weekdays: [3], startTime: "18:00", endTime: "21:00" },
    { weekdays: [6, 7], startTime: null, endTime: null },
  ];
  assert.deepEqual(schnittFenster(meine, seine, 3), { von: "18:00", bis: "20:00" });
  assert.equal(schnittFenster(meine, seine, 1), null, "Montag bietet nur einer an");
  assert.equal(schnittFenster(meine, seine, 6), null);
  // Ganztags gegen ein Fenster: das Fenster.
  assert.deepEqual(schnittFenster([{ weekdays: [3], startTime: null, endTime: null }], seine, 3), { von: "18:00", bis: "21:00" });
  // Zu kurz zaehlt nicht.
  assert.equal(schnittFenster([{ weekdays: [3], startTime: "19:45", endTime: "20:00" }], seine, 3), null);
  // Das GROESSTE Fenster gewinnt.
  const zwei = [
    { weekdays: [3], startTime: "06:00", endTime: "07:00" },
    { weekdays: [3], startTime: "18:00", endTime: "22:00" },
  ];
  assert.deepEqual(schnittFenster(zwei, [{ weekdays: [3], startTime: null, endTime: null }], 3), { von: "18:00", bis: "22:00" });
});

test("gemeinsameTage im Zeitraum, mit Startvorschlag", () => {
  // 2026-09-21 ist ein Montag.
  const tage = gemeinsameTage({
    von: "2026-09-21",
    tage: 14,
    meine: [{ weekdays: [3, 6], startTime: "17:20", endTime: "20:00" }],
    seine: [{ weekdays: [3, 6, 7], startTime: null, endTime: null }],
  });
  assert.deepEqual(
    tage.map((t) => t.datum),
    ["2026-09-23", "2026-09-26", "2026-09-30", "2026-10-03"],
  );
  assert.equal(startVorschlag(tage[0].fenster), "17:30", "auf die Viertelstunde gerundet");
  assert.equal(startVorschlag({ von: "19:50", bis: "20:00" }), "19:30", "nie ueber das Fensterende hinaus");
});
