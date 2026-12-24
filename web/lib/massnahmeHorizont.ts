// Wie weit eine Massnahme aus der Ueberlastungs-Pruefung reicht — EINE Stelle
// fuer den Kontext (Block "## Ueberlastung (gerechnet)" in lib/coach.ts) und
// fuer die proaktive Werkzeug-Runde (lib/proaktivRunde.ts).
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
// Deshalb hat die Massnahme eine Reichweite, und ausserhalb davon fasst sie
// nichts an — weder im Chat (Kontext) noch aus einer Nachricht, die der Coach
// von sich aus schreibt (dort zusaetzlich hart im Code, weil der Athlet dort
// nicht einmal gefragt hat).
//
// Dieses Modul importiert bewusst nur gating.ts (das selbst nur mx.ts laedt) und
// time.ts: proaktivRunde.ts liegt neben coachTools, und ein schwerer Import
// hier waere die Kante, vor der CLAUDE.md warnt (werkzeugImportKreis).

import { sessionTypAusText } from "./gating";
import { shiftIsoDate } from "./time";
import { listeAusEingabe } from "./werkzeugListe";

/** Heute und die sechs Tage danach. */
export const MASSNAHME_HORIZONT_TAGE = 7;

/** Der letzte Tag, den eine Massnahme von `heute` aus noch betrifft. */
export function letzterMassnahmeTag(heute: string): string {
  return shiftIsoDate(heute, MASSNAHME_HORIZONT_TAGE - 1);
}

type PlanTag = { date: string; title: string; detail?: string | null; sessionTyp?: string | null };

function istHart(d: PlanTag): boolean {
  const typ = d.sessionTyp ?? sessionTypAusText(d.title, d.detail);
  return typ === "hit" || typ === "schwelle";
}

/** Die harten Einheiten (HIT, Schwelle), die eine Massnahme heute betreffen darf. */
export function harteEinheitenImHorizont<T extends PlanTag>(plan: readonly T[], heute: string): T[] {
  const bis = letzterMassnahmeTag(heute);
  return plan.filter((d) => d.date >= heute && d.date <= bis && istHart(d));
}

/**
 * Die Zeile unter der MASSNAHME im Kontext: bis wann sie gilt und welche
 * Einheiten darunter fallen — oder dass keine darunter faellt.
 */
export function massnahmeReichweite(plan: readonly PlanTag[], heute: string): string {
  const bis = letzterMassnahmeTag(heute);
  const harte = harteEinheitenImHorizont(plan, heute);
  const kopf = `REICHWEITE DER MASSNAHME: heute bis ${bis}.`;
  if (harte.length > 0) {
    return (
      `${kopf} Harte Einheiten darin: ${harte.map((d) => `${d.date} ${d.title}`).join("; ")}. ` +
      "Einheiten danach fasst du deswegen NICHT an — bis dahin gibt es neue Werte, und die Planung liest sie selbst."
    );
  }
  // "und lockere bleiben": die MASSNAHME verlangt auch "Volumen der laufenden
  // Woche reduzieren", nimmt lockere Einheiten aber ausdruecklich aus (16.1).
  // In der Probe vom 30.10. rief das Modell auf "Hallo, wie geht's?" trotzdem
  // edit_planned_workouts — ohne harte Einheit bleibt nur, nichts zu tun.
  return (
    `${kopf} Darin steht keine harte Einheit, es gibt also nichts herunterzustufen, und lockere Einheiten bleiben, wie sie sind — ` +
    "die Massnahme ist erfuellt, du aenderst am Plan nichts. Die naechste harte Einheit danach fasst du deswegen NICHT an, auch wenn sie die naechste im Plan ist."
  );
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
 */
export function begrenzeProaktivePlanAenderung(
  input: unknown,
  heute: string,
): { input: { operations: Operation[] }; abgelehnt: string[] } {
  const bis = letzterMassnahmeTag(heute);
  // Dieselbe Lesart wie das Werkzeug selbst: eine einzelne Operation als Objekt
  // wird hier geprueft, statt still wegzufallen.
  const ops = listeAusEingabe<Operation>((input as { operations?: unknown } | null)?.operations);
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
