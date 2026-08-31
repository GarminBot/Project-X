// RF-08a: ab wann eine ausbleibende Blutung auffaellt — und was der Coach dann
// sagt.
//
// ── ZWEI ZAHLEN, DIE VORHER EINE WAREN ─────────────────────────────────────
//
// ZYKLUS_AUSBLEIBEND_TAGE stand auf 35 und steuerte BEIDE Groessen: ">35" hiess
// auffaellig, ">70" (das Doppelte) hiess wiederholt. Die zweite laeuft ueber
// energieWiederholt direkt in den Fachverweis. Wer die erste Zahl aendert,
// verschiebt damit still die Eskalation mit — deshalb sind es jetzt zwei
// eigene Konstanten.
//
// 35 war ausserdem die falsche Grenze: es ist die OBERGRENZE des normalen
// Zyklus. Bei 36 Tagen ist die Periode einen Tag ueberfaellig, und daraus einen
// Hinweis auf ein Energiedefizit zu machen ist Ueberanschuldigung — bei einem
// Screening, dessen eigener Modulkopf den Schaden eines Fehlalarms bei
// Athletinnen mit Essstoerungs-Vorgeschichte begruendet, wiegt das schwer.
// Das Athletinnen-Dokument nennt fuer RF-08a ausdruecklich 45.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { screenEnergieverfuegbarkeit, ZYKLUS_AUSBLEIBEND_TAGE, ZYKLUS_WIEDERHOLT_TAGE } =
  await import("../lib/reds.ts");

const HEUTE = "2026-08-31";

function vorTagen(n) {
  const d = new Date(Date.parse(`${HEUTE}T00:00:00Z`) - n * 86_400_000);
  return d.toISOString().slice(0, 10);
}

/** Zwei frueher erfasste Blutungen (Mindesthistorie) plus die letzte vor n Tagen. */
function zyklusTage(letzteVorTagen) {
  return [
    { date: vorTagen(letzteVorTagen), fluss: "mittel" },
    { date: vorTagen(letzteVorTagen + 28), fluss: "mittel" },
    { date: vorTagen(letzteVorTagen + 56), fluss: "stark" },
  ];
}

function screen(letzteVorTagen) {
  return screenEnergieverfuegbarkeit({
    tsbSeries: [-5, -4, -3],
    belastungProTag: new Map(),
    today: HEUTE,
    schlafTage: [],
    tage: [],
    oekonomie: null,
    efDetailAnteil: 1,
    adhaerenz: null,
    bewerteteTage: 0,
    geplanteReduktion: { aktiv: false, grund: "" },
    bedarfFehlt: [],
    zyklusTage: zyklusTage(letzteVorTagen),
  });
}

const sig = (v) => v.signals.find((s) => s.key === "zyklus-ausbleibend");

test("die beiden Schwellen sind eigene Konstanten", () => {
  assert.equal(ZYKLUS_AUSBLEIBEND_TAGE, 45, "RF-08a nennt 45 Tage");
  assert.equal(ZYKLUS_WIEDERHOLT_TAGE, 90, "drei Monate — die klinische Grenze der sekundaeren Amenorrhoe");
  // Der Kern der Aenderung ist STRUKTURELL, nicht numerisch: 90 ist zufaellig
  // das Doppelte von 45, aber es wird nicht mehr so GERECHNET. Vorher stand im
  // Code `ZYKLUS_AUSBLEIBEND_TAGE * 2` — dann haette das Anheben der ersten
  // Zahl die Eskalation still mitverschoben, und die laeuft ueber
  // energieWiederholt direkt in den Fachverweis.
  //
  // Ein Wertvergleich kann das nicht zeigen (beide Seiten ergeben 90), deshalb
  // prueft der Test den Quelltext. Waehlt jemand spaeter andere Werte, faellt
  // die Kopplung hier trotzdem auf.
  const roh = readFileSync(new URL("../lib/reds.ts", import.meta.url), "utf8");
  // Kommentare RAUS, bevor gesucht wird. Der erste Lauf dieses Tests schlug an
  // — auf den Kommentar, der die Aenderung ERKLAERT ("Vorher stand hier
  // ZYKLUS_AUSBLEIBEND_TAGE * 2"). Ein Waechter, der Prosa misst statt Code,
  // meldet genau das Gegenteil dessen, was er belegen soll.
  const quelle = roh.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  assert.doesNotMatch(
    quelle,
    /ZYKLUS_AUSBLEIBEND_TAGE\s*\*\s*2/,
    "die Eskalation wird wieder aus der ersten Schwelle gerechnet",
  );
  assert.match(quelle, /wiederholt:\s*abstand\s*>\s*ZYKLUS_WIEDERHOLT_TAGE/);
});

test("eine leicht ueberfaellige Periode loest NICHTS aus", () => {
  // 40 Tage: fuenf Tage ueber der Normgrenze. Mit der alten 35er-Schwelle
  // haette das ein Signal gegeben.
  const s = sig(screen(40));
  assert.equal(s.beurteilbar, true);
  assert.equal(s.active, false, "40 Tage sind noch kein Verdachtsfall");
});

test("ab 46 Tagen wird es auffaellig", () => {
  assert.equal(sig(screen(45)).active, false, "genau an der Grenze noch nicht");
  assert.equal(sig(screen(46)).active, true);
  assert.match(sig(screen(46)).detail, /auffaellig ab 45/, "die Grenze gehoert in den Text");
});

test("wiederholt erst ab 91 Tagen", () => {
  assert.equal(sig(screen(60)).wiederholt, false, "60 Tage sind auffaellig, aber noch keine Eskalation");
  assert.equal(sig(screen(60)).active, true);
  assert.equal(sig(screen(90)).wiederholt, false);
  assert.equal(sig(screen(91)).wiederholt, true);
});

test("der Fachverweis haengt an der laengeren Frist", () => {
  // energieWiederholt speist fachverweis. Bei 60 Tagen darf er noch nicht
  // greifen, bei 91 schon.
  assert.equal(screen(60).fachverweis, false);
  assert.equal(screen(91).fachverweis, true);
});

test("der Coach fragt nach der Ursache, statt sie anzunehmen", () => {
  const v = screen(60);
  const a = v.action;
  // RF-08a nennt zwei bekannte Ursachen, fuer die es noch keine Felder gibt.
  // Solange sie fehlen, MUSS gefragt statt geschlossen werden.
  assert.match(a, /Verhuetung/, "der Verhuetungstyp muss als moegliche Ursache genannt sein");
  assert.match(a, /Schwangerschaft/, "eine schwangere Athletin darf nicht als Energiedefizit gelten");
  assert.match(a, /BEVOR du ueber Ernaehrung sprichst/, "die Reihenfolge ist der Punkt");
  assert.match(a, /KEINE Diagnose/i);
  assert.match(a, /gynaekologische oder sportmedizinische Abklaerung/);
});

test("ohne aktives Signal steht nichts davon im Text", () => {
  const a = screen(30).action;
  assert.doesNotMatch(a, /Schwangerschaft/, "eine Athletin mit normalem Zyklus liest davon nichts");
});

test("ein einzelnes Signal hebt das Urteil NICHT auf Verdacht", () => {
  // Die Zwei-Signal-Regel bleibt unangetastet: der Zyklus allein setzt weder
  // level = verdacht noch die Progressionssperre.
  const v = screen(60);
  assert.notEqual(v.level, "verdacht");
  assert.equal(v.progressionPausiert, false);
});
