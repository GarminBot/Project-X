// Der Qualitaets-Waechter (Fynns Delta vom 14.11.2026, der Guard seiner Regel zum Sportartwechsel).
//
// "> 10 Tage ohne Qualitaetsreiz bei unauffaelligen Signalen und ohne Deload/Verletzung
// -> Hinweis an Coach und Athlet." Der kurze Bruder des Fundament-Waechters (R-86, zwoelf
// Wochen, lib/fundament.ts): endet eine Sportart, deren Termine die harten Tage waren (das
// Matchli, die Motos), verschwindet die Qualitaet still aus der Woche. Bei Fynn standen ab
// dem 16.11.2026 zwei Wochen ohne Reiz im Plan, und niemand sagte es.
//
// Was ein Reiz ist, sagt lib/reiz.ts (Steuergroesse der Sportart, Mindestdosis, sonst der
// Plan). Gezaehlt werden die Tage seit dem letzten Reiz OHNE die Tage einer Ausnahme der
// Qualitaet (Entlastungswoche, Taper, Wettkampfwoche, Lager, Rennserie, vereinbart keine):
// dort ist "kein Reiz" die Absicht. Er schweigt bei Krankheit, Trainingspause, gemeldeter
// Beschwerde, Belastungswarnung und in der Fundamentphase (dort gelten ihre Regeln und
// R-86). Ohne tragende Messung ist "kein Reiz" keine Aussage — dann schweigt er auch.
//
// Rein. Gemeldet wird in der Planpflege (lib/qualitaetsWaechterPflege.ts), einmal je
// Anlass; der Coach liest dieselbe Rechnung im Kontext.

import type { TrainingSkeleton } from "@/db/schema";
import type { Level, Race } from "./framework";
import { QUALITAET_SESSION_TYPEN } from "./intensitaet";
import { ausnahmenAus } from "./planPruefKontext";
import type { ReizVerlauf } from "./reiz";
import type { RennserieMarker } from "./rennserie";
import { shiftIsoDate } from "./time";

/** Ab so vielen gezaehlten Tagen ohne Reiz meldet er (Startwert aus Fynns Delta). */
export const QUALITAETS_WAECHTER_TAGE = 10;
/** So weit zurueck wird der letzte Reiz gesucht — und so weit muss die Messung tragen. */
export const QUALITAETS_WAECHTER_FENSTER = 28;

/** Die Zeile in sent_notifications: gesetzt beim Melden, zurueckgenommen beim naechsten Reiz. */
export const QUALITAETS_MELDUNG = { kind: "qualitaet-waechter", dedupKey: "aktiv" } as const;

export type QualitaetsWaechter = {
  aktiv: boolean;
  letzterReiz: string | null;
  /** Gezaehlte Tage ohne Reiz (ohne Ausnahmetage); null = nicht gerechnet. */
  tageOhne: number | null;
  /** Warum er schweigt, obwohl die Tage reichen. */
  schweigtWeil: string | null;
  /** Fuer den Coach-Kontext — nur bei `aktiv` eine Anweisung. */
  text: string;
};

type Ausnahme = { von: string; bis: string; art: string };

/**
 * Die Ausnahmen der Qualitaet ueber das ganze Fenster. ausnahmenAus rechnet ab dem
 * Montag der Woche von `heute` vier Wochen nach vorn — fuer die Wochen davor ein zweiter
 * Aufruf, der im Fenster beginnt. Krankheit und Wiedereinstieg fragt der Waechter selbst.
 */
export function ausnahmenFuerWaechter(a: {
  memberSince: Date | null | undefined;
  level: Level;
  races: readonly Race[];
  rennserien: readonly RennserieMarker[];
  heute: string;
}): Ausnahme[] {
  const basis = { memberSince: a.memberSince, level: a.level, taperLevel: a.level, races: a.races, rennserien: a.rennserien };
  return [
    ...ausnahmenAus({ ...basis, heute: shiftIsoDate(a.heute, -QUALITAETS_WAECHTER_FENSTER) }),
    ...ausnahmenAus({ ...basis, heute: a.heute }),
  ].filter((x) => x.gilt.includes("qualitaet"));
}

/** "Keine harte Einheit" vereinbart, heute gueltig (Wochenregel qualitaet mit max 0)? */
export function keineHarteVereinbart(s: TrainingSkeleton | null | undefined, heute: string): boolean {
  return (s?.wochenregeln ?? []).some(
    (r) => r.typ === "qualitaet" && r.max === 0 && (r.bis == null || r.bis >= heute) && (r.ab == null || r.ab <= heute),
  );
}

const kurz = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

export function qualitaetsWaechterAus(a: {
  verlauf: ReizVerlauf | null;
  heute: string;
  ausnahmen: readonly Ausnahme[];
  krank: boolean;
  pause: boolean;
  beschwerde: boolean;
  belastungsWarnung: boolean;
  fundament: boolean;
  level: string;
  sport: string | null | undefined;
  keineHarte: boolean;
}): QualitaetsWaechter {
  const v = a.verlauf;
  if (!v) return { aktiv: false, letzterReiz: null, tageOhne: null, schweigtWeil: null, text: "In dieser Nachricht nicht gerechnet." };
  const ab = v.letzterReiz ? shiftIsoDate(v.letzterReiz, 1) : shiftIsoDate(a.heute, -(QUALITAETS_WAECHTER_FENSTER - 1));
  let tage = 0;
  for (let d = ab; d <= a.heute; d = shiftIsoDate(d, 1)) if (!a.ausnahmen.some((x) => x.von <= d && x.bis >= d)) tage++;
  const ruhig = (schweigtWeil: string | null, text: string): QualitaetsWaechter => ({ aktiv: false, letzterReiz: v.letzterReiz, tageOhne: tage, schweigtWeil, text });
  if (tage <= QUALITAETS_WAECHTER_TAGE) {
    return ruhig(null, v.letzterReiz ? `Letzter Qualitaetsreiz mit Dosis: ${kurz(v.letzterReiz)}. Unauffaellig.` : "Unauffaellig.");
  }
  if (!v.aussagekraeftig) return ruhig(null, `Nicht messbar: zu wenige Einheiten mit Steuergroesse (${v.messbar} von ${v.einheiten}). "Kein Reiz" ist damit keine Aussage.`);
  // Sein Zustand oder eine Abmachung erklaert die Zeit ohne Reiz — dann keine Meldung.
  const grund = a.fundament
    ? "Fundamentphase (dort gelten ihre Regeln)"
    : a.level === "einsteiger"
      ? "Einsteiger"
      : a.sport === "fitness"
        ? "Fitness (die Qualitaet ist dort Kraft, die lib/reiz.ts nicht misst)"
        : a.keineHarte
          ? "vereinbart: keine harte Einheit"
          : a.krank
            ? "Krankheitszeichen"
            : a.pause
              ? "Trainingspause"
              : a.beschwerde
                ? "gemeldete Beschwerde"
                : a.belastungsWarnung
                  ? "Belastungswarnung"
                  : null;
  if (grund) return ruhig(grund, `Seit ${tage} Tagen kein Qualitaetsreiz — derzeit erklaert (${grund}), deshalb keine Meldung.`);
  return {
    aktiv: true,
    letzterReiz: v.letzterReiz,
    tageOhne: tage,
    schweigtWeil: null,
    text:
      `QUALITAETSREIZ FEHLT: seit ${tage} Tagen kein Reiz ab der Schwelle mit Dosis (15 Min an oder 12 Min ueber der Schwelle in einer Einheit)` +
      `${v.letzterReiz ? `, zuletzt am ${kurz(v.letzterReiz)}` : ` in den letzten ${QUALITAETS_WAECHTER_FENSTER} Tagen`} — Entlastung, Taper, Lager und Rennserie nicht mitgezaehlt, die Signale sind unauffaellig. ` +
      `Steht in den naechsten Tagen keiner im Plan, gehoert einer hinein, mit dem Abstand harter Tage. Ein verpasster Reiz wird nicht nachgeholt: einer, nicht zwei. Sag es ihm in Klartext.`,
  };
}

/** Der naechste Qualitaetstag im Plan ab heute (sieben Tage) — fuer die Meldung. */
export function naechsterQualitaetstag(
  plan: readonly { date: string; title: string; sessionTyp?: string | null }[],
  heute: string,
): { date: string; title: string } | null {
  const bis = shiftIsoDate(heute, 6);
  return (
    [...plan]
      .filter((p) => p.date >= heute && p.date <= bis && p.sessionTyp != null && QUALITAET_SESSION_TYPEN.has(p.sessionTyp))
      .sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0))[0] ?? null
  );
}

/**
 * Die Meldung an den Athleten — fester Text, ohne Modell, einmal je Anlass. Keine
 * Regelnummer, kein Fachkuerzel: er liest sie im Messenger.
 */
export function qualitaetsMeldungText(w: QualitaetsWaechter, naechster: { date: string; title: string } | null, datumLang: (iso: string) => string): string {
  const seit = `Seit ${w.tageOhne ?? QUALITAETS_WAECHTER_TAGE + 1} Tagen war keine Einheit an oder über deiner Schwelle dabei${w.letzterReiz ? ` (zuletzt am ${datumLang(w.letzterReiz)})` : ""}.`;
  const warum = "Deine Werte sind unauffällig, also gehört wieder eine harte Einheit in die Woche.";
  const plan = naechster
    ? `Im Plan steht die nächste am ${datumLang(naechster.date)}: «${naechster.title}».`
    : "In den nächsten sieben Tagen steht im Plan keine. Sag mir, wann es dir passt, dann plane ich sie ein.";
  return `${seit} ${warum} ${plan}`;
}
