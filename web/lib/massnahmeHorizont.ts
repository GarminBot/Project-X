// Eine Massnahme aus der Ueberlastungs-Pruefung: wie weit sie reicht, wie lange sie gilt, und was
// der Coach darueber weiss. EINE Stelle fuer den Kontext (Block "## Ueberlastung (gerechnet)" in
// lib/coach.ts), die proaktive Werkzeug-Runde (lib/proaktivRunde.ts) und den Code, der sie ausfuehrt
// (lib/lastpruefungAblauf.ts, lib/wochenvertragNetz.ts).
//
// ── DER ANLASS, 30.10.2026 ──────────────────────────────────────────────────
// Die Pruefung stand fuer Fynn auf REDUZIEREN (Woche +13 %, Form faellt seit
// Tagen), MASSNAHME: "die naechste harte Einheit eine Stufe herunterstufen".
// Die naechste harte Einheit im Plan war der Schwellenlauf am Sa 14.11. — 15
// Tage weg, hinter einer ganzen geplanten Entlastungswoche. Die Nachricht nach
// seiner Radrunde stufte ihn herunter und markierte den Tag dabei als
// vereinbart: gepinnt, also auch gegen jede spaetere Neuplanung geschuetzt.
// Seit dem Feldtest am 21.10. haette er damit gut drei Wochen keinen
// Schwellenreiz gehabt, und er trainiert auf "fordernd".
//
// Ein Belastungsurteil beschreibt JETZT: die Woche, die laeuft, und die Tage
// danach. In zwei Wochen gibt es neue Werte, und die Planung liest sie selbst.
// Deshalb hat die Massnahme eine Reichweite von sieben Tagen.
//
// ── UND SIE GILT EINMAL, 25.12.2026 (R-128) ─────────────────────────────────
// Bis dahin fuehrte sie das Modell aus, in jeder Nachricht neu, solange die Werte auffaellig waren:
// jeden Tag wieder 10–20 % weniger, und die harte Einheit eine Stufe tiefer. Jetzt nimmt der Code
// einmal Umfang heraus (lib/lastKuerzung.ts), vermerkt es am Profil (athlete_profiles.last_massnahme),
// und in den sieben Tagen kommt nichts dazu. Der Coach aendert deswegen am Plan nichts mehr: er liest,
// was gilt, und sagt warum.
//
// Dieses Modul importiert bewusst nur time.ts, werkzeugListe.ts und einen Typ: proaktivRunde.ts liegt
// neben coachTools, und ein schwerer Import hier waere die Kante, vor der CLAUDE.md warnt
// (werkzeugImportKreis).

import type { LastMassnahme } from "@/db/schema";
import { shiftIsoDate } from "./time";
import { listeAusEingabe, nurProbe } from "./werkzeugListe";

/** Heute und die sechs Tage danach. */
export const MASSNAHME_HORIZONT_TAGE = 7;

/** Der letzte Tag, den eine Massnahme von `heute` aus noch betrifft. */
export function letzterMassnahmeTag(heute: string): string {
  return shiftIsoDate(heute, MASSNAHME_HORIZONT_TAGE - 1);
}

/** Die Massnahme, die an diesem Tag gilt, sonst null. */
export function laufendeMassnahme(m: LastMassnahme | null | undefined, heute: string): LastMassnahme | null {
  return m != null && m.am <= heute && heute <= m.bis ? m : null;
}

/**
 * Eine laufende Massnahme, die am Plan nichts geaendert hat, sonst null. Sie ist nur eine Frage an den
 * Athleten und verfaellt mit ihrem Grund: Loescht er die Einheit, die es so nie gab, oder zaehlt sie nicht
 * zur Belastung (eine Runde Golf, R-161), fragte der Coach sonst sieben Tage lang nach einer Last, die
 * nirgends mehr steht. Und die Wochenplanung am Sonntag naehme dafuer Umfang heraus.
 *
 * Ob der Grund noch steht, sagt das Urteil fuer den Tag, an dem sie anschlug, mit den Daten von heute. Nicht
 * das Urteil von heute: Wer sich seither erholt hat, hatte den Grund trotzdem.
 */
export function nurGefragt(m: LastMassnahme | null | undefined, heute: string): LastMassnahme | null {
  const laeuft = laufendeMassnahme(m, heute);
  return laeuft && !laeuft.geaendert ? laeuft : null;
}

/**
 * Die Zeile fuer den Coach: was an der Last gerade gilt. Auch wenn die Pruefung inzwischen wieder
 * unauffaellig ist: die kuerzeren Einheiten stehen ja noch im Plan, und er fragt danach. Leer, wenn
 * weder eine Massnahme laeuft noch eine faellig ist.
 *
 * `fragtWeil`: warum die Lastpruefung in dieser Woche nichts von sich aus nimmt, sondern fragen laesst. Ohne
 * das sagte der Coach auf die Frage, ob sein Ja zur vollen Woche haelt, die Kuerzung laufe automatisch.
 */
export function massnahmeStand(m: LastMassnahme | null | undefined, heute: string, faellig: boolean, fragtWeil: string | null = null): string {
  const laeuft = laufendeMassnahme(m, heute);
  if (laeuft) {
    return (
      `STAND DER MASSNAHME: am ${laeuft.am} einmal ausgefuehrt, gilt bis ${laeuft.bis}. Grund, wie er ihn gelesen hat: «${laeuft.grund}» Am Plan: ${laeuft.was}. ` +
      "In dieser Zeit kommt nichts dazu, auch wenn die Werte noch auffaellig sind."
    );
  }
  if (faellig && fragtWeil) {
    return (
      `STAND DER MASSNAHME: noch nicht ausgefuehrt, und in dieser Woche nimmt die Lastpruefung auch nichts von sich aus heraus, denn ${fragtWeil}. ` +
      "Fragt er danach, sagst du ihm genau das: kuerzer wird nur etwas, wenn er Ja sagt. Sag nicht, es laufe automatisch."
    );
  }
  return faellig
    ? "STAND DER MASSNAHME: noch nicht ausgefuehrt. Der Code macht es bei der naechsten Lastpruefung (einmal am Tag, ab 10 Uhr), und der Athlet bekommt dann eine Nachricht mit den geaenderten Einheiten. Sag bis dahin nicht, es sei schon etwas geaendert."
    : "";
}

type Operation = Record<string, unknown> & { action?: unknown; date?: unknown; toDate?: unknown };

/**
 * Was eine Nachricht, die der Coach von sich aus schreibt (Morgengruss, nach
 * dem Training, Alarm), am Plan aendern darf.
 *
 *  - nur Tage bis letzterMassnahmeTag (Datum UND Zieldatum eines move);
 *  - nie "vereinbart": gepinnt wird, was der Athlet so wollte — hier hat er
 *    nichts gesagt. Ein gepinnter Tag ueberlebt jede Neuplanung, die
 *    Herabstufung vom 30.10. haette also auch den naechsten Neuaufbau
 *    ueberstanden;
 *  - keine Wochenstruktur (jedeWoche) und kein Ausfall eines festen Termins
 *    (fixFaelltAus) — beides ist eine Aussage des Athleten;
 *  - kein unpin: das gaebe eine Abmachung des Athleten frei;
 *  - kein pin: festgehalten wird, was ER so lassen will.
 *
 * Was wegfaellt, kommt als Satz in das Werkzeug-Ergebnis, damit die Nachricht
 * nichts als geaendert meldet, was nicht geaendert ist.
 *
 * Ein Aufruf mit nurPruefen rechnet nur und behaelt die Angabe: ohne sie wuerde
 * aus der Rechnung ein Schreibzugriff.
 */
export function begrenzeProaktivePlanAenderung(
  input: unknown,
  heute: string,
): { input: { operations: Operation[]; nurPruefen?: true }; abgelehnt: string[] } {
  const bis = letzterMassnahmeTag(heute);
  // Dieselbe Lesart wie das Werkzeug selbst: eine einzelne Operation als Objekt
  // wird hier geprueft, statt still wegzufallen.
  const ops = listeAusEingabe<Operation>((input as { operations?: unknown } | null)?.operations);
  if (nurProbe(input)) return { input: { operations: ops, nurPruefen: true }, abgelehnt: [] };
  const erlaubt: Operation[] = [];
  const abgelehnt: string[] = [];
  for (const op of ops) {
    const datum = typeof op.date === "string" ? op.date.trim() : "";
    const ziel = typeof op.toDate === "string" ? op.toDate.trim() : "";
    if (op.action === "unpin") {
      abgelehnt.push(`${datum || "?"}: NICHT geaendert — eine Abmachung des Athleten gibst du nicht aus einer Nachricht frei, die du von dir aus schreibst.`);
      continue;
    }
    if (op.action === "pin") {
      abgelehnt.push(`${datum || "?"}: NICHT geaendert — festgehalten wird eine Einheit nur, wenn er das im Gespraech so will.`);
      continue;
    }
    const zuWeit = [datum, ziel].find((d) => d && d > bis);
    if (zuWeit) {
      abgelehnt.push(
        `${zuWeit}: NICHT geaendert — aus einer Nachricht, die du von dir aus schreibst, aenderst du nur Tage bis ${bis}. ` +
          "Erwaehne diese Einheit nicht als geaendert.",
      );
      continue;
    }
    const rest: Operation = { ...op };
    delete rest.jedeWoche;
    delete rest.fixFaelltAus;
    // Trotz fester Regel nur auf seinen Wunsch — und hier hat er nichts gesagt.
    delete rest.aufWunsch;
    // Ausdruecklich false statt "weggelassen": fuer set bedeutet beides dasselbe, aber move und
    // clear pinnen ohne Angabe (der Athlet hat sie gewollt) — hier hat er nichts gesagt.
    rest.vereinbart = false;
    erlaubt.push(rest);
  }
  return { input: { operations: erlaubt }, abgelehnt };
}
