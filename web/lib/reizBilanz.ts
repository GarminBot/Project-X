// Die Reiz-Bilanz: wieviel Laufzeit tatsaechlich ueber, an und unter der Schwelle
// lag — ueber die letzten 28 und 84 Tage.
//
// ── WARUM ES DAS GIBT ───────────────────────────────────────────────────────
// Audit vom 10.11.2026 (Erich, F2): "Der Regelkreis ist offen." Die Zonenminuten
// gingen nur fuer die LETZTE Einheit in den Kontext. Der Coach plante eine
// Verteilung, deren Ist er nie sah — der Athlet sah sie in einer eigenen
// Auswertung. Als Erich am 10.11. "0 % Intensitaet in sechs Monaten" sagte, hat
// der Coach die Zahl geglaubt statt nachgerechnet und in 90 Minuten fuenf
// Antworten mit drei Begruendungen gegeben. Gemessen waren es 36 Minuten ueber
// der Schwelle in elf Wochen.
//
// Hier steht das Ist als gerechnete Groesse: EINE Zahl fuer Coach und Athlet,
// aus denselben Runden wie die Pace-Zonen auf /analytics (lib/paceZonen.ts) —
// nur als Verlauf statt fuer den gewaehlten Zeitraum.
//
// ── WAS GEZAEHLT WIRD ───────────────────────────────────────────────────────
// Nur Laeufe, nach der Pace jeder Runde gegen die Schwellenpace des Athleten:
//   ueber der Schwelle   Pace-Zone 5 (schneller als 99 % der Schwellenpace)
//   an der Schwelle      Pace-Zone 4 (Sub-Schwelle bis Schwelle)
//   Tempo                Pace-Zone 3
//   locker               Pace-Zonen 1 und 2
// Die Grenzen sind die der Uhr-Ziele (lib/uhr/zielUmrechnung.ts PACE_FAKTOR).
// Ein Lauf ohne Runden zaehlt als Ganzes nach seiner Ø-Pace — Intervalle fehlen
// dort, deshalb nennt der Block, wie viele Laeufe gemessen und wie viele
// geschaetzt sind. Die Pace ist nicht hoehenkorrigiert.
//
// "Rollend" heisst hier 28 und 84 TAGE, nie "Woche" (CLAUDE.md: eine Woche ist
// Montag bis Sonntag).
//
// Reine Rechnung, keine Datenbank. Rad und Leistung fehlen bewusst: dort liefert
// die Uhr Zonenminuten je Fahrt, das ist eine eigene Bilanz.

import type { GarminRunde } from "@/db/schema";
import { paceZonenZeit } from "./paceZonen";
import { classifySport } from "./trainingLoad";
import { shiftIsoDate, weekdayShortZurich } from "./time";
import { paceMinSek } from "./zeitformat";

/** Ab so vielen Minuten ueber der Schwelle zaehlt ein Lauf als Ueber-Schwellen-Reiz (3x2 Min, 6x1 Min). */
export const UEBER_REIZ_MIN = 5;
/** R-83: "mind. alle 2-3 Wochen ein echter VO2max-Reiz" — danach steht der Hinweis im Block. */
export const UEBER_REIZ_FAELLIG_TAGE = 21;

export type ReizEinheit = {
  date: string;
  type: string;
  durationMin: number;
  avgPaceMinPerKm?: number | null;
  runden?: GarminRunde[] | null;
};

export type ReizZeitraum = {
  tage: number;
  /** Laufminuten insgesamt (nur Laeufe mit Tempo). */
  minuten: number;
  ueber: number;
  an: number;
  tempo: number;
  locker: number;
  /** Anteil ueber der Schwelle an der Laufzeit, in Prozent mit einer Nachkommastelle — null ohne Laufzeit. */
  anteilUeberPct: number | null;
  /** Laeufe mit mindestens UEBER_REIZ_MIN Minuten ueber der Schwelle. */
  ueberReize: number;
  gemessen: number;
  geschaetzt: number;
  ohne: number;
};

export type ReizBilanz = {
  schwellenpace: number;
  kurz: ReizZeitraum;
  lang: ReizZeitraum;
  /** Der juengste Lauf mit mindestens UEBER_REIZ_MIN Minuten ueber der Schwelle (in den letzten 84 Tagen). */
  letzterUeberReiz: string | null;
  tageSeitUeberReiz: number | null;
  text: string;
};

const TAGE_KURZ = 28;
const TAGE_LANG = 84;

const kurzDatum = (iso: string) => `${weekdayShortZurich(iso)} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
const tageZwischen = (von: string, bis: string) =>
  Math.round((new Date(`${bis}T00:00:00Z`).getTime() - new Date(`${von}T00:00:00Z`).getTime()) / 86_400_000);

function zeitraum(einheiten: readonly ReizEinheit[], schwellenpace: number, heute: string, tage: number): ReizZeitraum {
  const ab = shiftIsoDate(heute, -(tage - 1));
  const laeufe = einheiten.filter((e) => e.date >= ab && e.date <= heute && classifySport(e.type) === "run");
  const z = paceZonenZeit(
    laeufe.map((e) => ({ type: e.type, durationMin: e.durationMin, avgPaceMinPerKm: e.avgPaceMinPerKm, runden: e.runden ?? null })),
    schwellenpace,
  );
  const [z1, z2, z3, z4, z5] = z.minuten;
  const minuten = z1 + z2 + z3 + z4 + z5;
  const ueberReize = laeufe.filter((e) => ueberMinuten(e, schwellenpace) >= UEBER_REIZ_MIN).length;
  return {
    tage,
    minuten: Math.round(minuten),
    ueber: Math.round(z5),
    an: Math.round(z4),
    tempo: Math.round(z3),
    locker: Math.round(z1 + z2),
    anteilUeberPct: minuten > 0 ? Math.round((z5 / minuten) * 1000) / 10 : null,
    ueberReize,
    gemessen: z.gemessen,
    geschaetzt: z.geschaetzt,
    ohne: z.ohne,
  };
}

/** Minuten ueber der Schwelle in EINEM Lauf — dieselbe Zaehlung wie im Zeitraum. */
function ueberMinuten(e: ReizEinheit, schwellenpace: number): number {
  return paceZonenZeit([{ type: e.type, durationMin: e.durationMin, avgPaceMinPerKm: e.avgPaceMinPerKm, runden: e.runden ?? null }], schwellenpace).minuten[4];
}

const zeile = (z: ReizZeitraum) =>
  z.minuten === 0
    ? `Letzte ${z.tage} Tage: keine Laeufe mit Tempo.`
    : `Letzte ${z.tage} Tage: ${z.minuten} Min Laufzeit — ueber der Schwelle ${z.ueber} Min (${z.anteilUeberPct} %), an der Schwelle ${z.an} Min, Tempo ${z.tempo} Min, locker ${z.locker} Min. ` +
      `Laeufe mit mindestens ${UEBER_REIZ_MIN} Min ueber der Schwelle: ${z.ueberReize}.`;

/**
 * Die Bilanz — oder null, wenn es nichts zu rechnen gibt (keine Schwellenpace,
 * keine Laeufe in 84 Tagen). Ohne Schwellenpace wird nichts geschaetzt: die
 * Zonen haengen an ihr, und eine erfundene waere schlechter als kein Block.
 */
export function reizBilanz(
  einheiten: readonly ReizEinheit[],
  schwellenpace: number | null | undefined,
  heute: string,
  opts: { masters?: boolean } = {},
): ReizBilanz | null {
  if (!schwellenpace || !Number.isFinite(schwellenpace) || schwellenpace <= 0) return null;
  const lang = zeitraum(einheiten, schwellenpace, heute, TAGE_LANG);
  if (lang.gemessen + lang.geschaetzt === 0) return null;
  const kurz = zeitraum(einheiten, schwellenpace, heute, TAGE_KURZ);

  const ab = shiftIsoDate(heute, -(TAGE_LANG - 1));
  const letzter =
    einheiten
      .filter((e) => e.date >= ab && e.date <= heute && classifySport(e.type) === "run" && ueberMinuten(e, schwellenpace) >= UEBER_REIZ_MIN)
      .map((e) => e.date)
      .sort()
      .at(-1) ?? null;
  const seit = letzter ? tageZwischen(letzter, heute) : null;

  const letzterSatz = letzter
    ? `Letzter Lauf mit mindestens ${UEBER_REIZ_MIN} Min ueber der Schwelle: ${kurzDatum(letzter)} (vor ${seit} Tagen).`
    : `Letzter Lauf mit mindestens ${UEBER_REIZ_MIN} Min ueber der Schwelle: keiner in den letzten ${TAGE_LANG} Tagen.`;
  const faellig =
    seit == null || seit > UEBER_REIZ_FAELLIG_TAGE
      ? ` Das sind mehr als ${UEBER_REIZ_FAELLIG_TAGE / 7} Wochen ohne Ueber-Schwellen-Reiz im Laufen: die Format-Rotation (R-52) sieht ihn regelmaessig vor` +
        (opts.masters ? ", und ab 45 Jahren ist er alle 2-3 Wochen Pflicht (R-83)" : "") +
        `. Plane den naechsten Qualitaetstag als solchen, wenn nichts dagegen spricht (Krankheit, aktiver Wiedereinstieg, Taper) — und sag dem Athleten nicht, es sei Absicht gewesen, wenn es keine war.`
      : "";
  const grundlage =
    `Grundlage: ${lang.gemessen} Laeufe aus Runden gemessen` +
    (lang.geschaetzt > 0 ? `, ${lang.geschaetzt} nach ihrer Ø-Pace geschaetzt (Intervalle darin fehlen)` : "") +
    (lang.ohne > 0 ? `, ${lang.ohne} ohne Tempo nicht gezaehlt` : "") +
    `. Die Pace ist nicht hoehenkorrigiert; Rad und andere Sportarten stehen hier nicht.`;

  return {
    schwellenpace,
    kurz,
    lang,
    letzterUeberReiz: letzter,
    tageSeitUeberReiz: seit,
    text:
      `${zeile(kurz)}\n${zeile(lang)}\n${letzterSatz}${faellig}\n${grundlage}\n` +
      `Das ist das IST, gerechnet gegen die Schwellenpace ${paceMinSek(schwellenpace)}/km. Nennt der Athlet oder nennst du eine Zahl zur Intensitaetsverteilung, steht sie hier: ` +
      `rechne nicht neu, stimm keiner Zahl zu, die hier nicht steht, und sag dazu, dass sie nur das Laufen zaehlt.`,
  };
}
