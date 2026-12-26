// Woran die letzten Einheiten gemessen werden: EINE Rechnung fuer die Nachricht nach dem Training,
// den Morgengruss und den Chat (R-149, 24.12.2026).
//
// Sonst hiesse es nach dem Training «Vorgabe eingehalten», am naechsten Morgen «gestern warst du zu
// schnell», und im Chat etwas Drittes. Rein, ohne Datenbank.

import type { PerformanceSettings, SkelettRegel, WatchPlan } from "@/db/schema";
import { ordneTagZu, type GeplanteEinheit, type TagesAufzeichnung } from "./doppeltagZuordnung";
import type { TadelLage } from "./engines/tadel";
import { vorgabeRegelFuer } from "./festeRegelnPruefung";
import { massstab, type Massstab } from "./massstab";
import type { WiderspruchEinheit } from "./schwellenWiderspruch";
import { shiftIsoDate } from "./time";
import { zweifelAnSchwelle, type MessEinheit } from "./messbar";
import { pulsStand, type PulsAufzeichnung } from "./pulsPruefung";
import { classifySport } from "./trainingLoad";

export type GemesseneEinheit = TagesAufzeichnung &
  MessEinheit & {
    date: string;
    type: string;
    avgHr?: number | null;
    avgPaceMinPerKm?: number | null;
    avgWatts?: number | null;
    elevationGainM?: number | null;
    garminDetail?: PulsAufzeichnung["garminDetail"];
  };

export type SollZeile = GeplanteEinheit & { detail?: string | null; watchPlan?: Pick<WatchPlan, "steps"> | null };

export type MessGrundlage = {
  schwellen: PerformanceSettings | null | undefined;
  /** Alle Einheiten: sie sagen, ob die Schwelle zu seinen eigenen Werten passt. */
  einheiten: readonly (MessEinheit & WiderspruchEinheit)[];
  regeln: readonly SkelettRegel[] | null | undefined;
};

/** Der Massstab EINER Einheit gegen ihre Planzeile. */
export function massstabDerEinheit(e: GemesseneEinheit, soll: SollZeile | null | undefined, o: MessGrundlage): Massstab {
  const sport = classifySport(e.type);
  const zweifel = zweifelAnSchwelle(o.schwellen, o.einheiten, e.date);
  return massstab(
    soll,
    {
      durationMin: e.durationMin,
      distanceKm: e.distanceKm,
      avgHr: e.avgHr ?? null,
      avgPaceMinPerKm: e.avgPaceMinPerKm ?? null,
      avgWatts: e.avgWatts ?? null,
      kadenz: e.garminDetail?.trittfrequenz ?? null,
      hoehenmeter: e.elevationGainM ?? null,
    },
    {
      festgelegt: soll ? vorgabeRegelFuer({ ...soll, detail: soll.detail ?? "", date: e.date }, o.regeln)?.fuehrt : null,
      zweifel: sport === "ride" ? zweifel.rad : sport === "run" ? zweifel.lauf : null,
      pulsZweifel: pulsStand(e, o.schwellen).grund,
    },
  );
}

export type Auswertung = { date: string; titel: string; massstab: Massstab; geplant: boolean };

/** Dasselbe fuer alle Einheiten der genannten Tage; am Doppeltag jede gegen ihre eigene Planzeile. */
export function auswertungen(einheiten: readonly GemesseneEinheit[], sollAm: (datum: string) => readonly SollZeile[], tage: readonly string[], o: MessGrundlage): Auswertung[] {
  return tage.flatMap((date) => {
    const amTag = einheiten.filter((e) => e.date === date);
    const zu = ordneTagZu(sollAm(date), amTag);
    return amTag.map((e) => ({ date, titel: zu.get(e.id)?.title ?? e.title, geplant: zu.has(e.id), massstab: massstabDerEinheit(e, zu.get(e.id), o) }));
  });
}

type Soll = SollZeile & { date: string };

/**
 * Die Einheiten von gestern und heute. Der Plan im Kontext beginnt heute, die Zeile von gestern kommt
 * aus dem Soll-Ist (lib/plan.ts getPlanAdherence).
 */
export function letzteAuswertungen(
  p: MessGrundlage & { einheiten: readonly (GemesseneEinheit & WiderspruchEinheit)[]; adherence: readonly { einheit?: Soll }[] | null | undefined; plan: readonly Soll[]; heute: string },
): Auswertung[] {
  const soll = [...(p.adherence ?? []).flatMap((a) => (a.einheit ? [a.einheit] : [])), ...p.plan];
  return auswertungen(p.einheiten, (d) => soll.filter((s) => s.date === d), [shiftIsoDate(p.heute, -1), p.heute], p);
}

/** Die Zeilen fuer den Kontext: nur Einheiten, zu denen es etwas zu messen gibt. */
export const auswertungsZeilen = (liste: readonly Auswertung[]): string[] =>
  liste.filter((a) => a.massstab.fakten.length > 0).map((a) => `- ${a.date} "${a.titel}": ${a.massstab.fakten.join(" ")}`);

/**
 * Die Lage fuer einen Text, der von mehreren Einheiten handeln kann (der Morgengruss): ein Tadel
 * faellt nur weg, wenn er bei JEDER davon falsch waere.
 */
export function gemeinsameLage(liste: readonly Auswertung[]): TadelLage {
  const gruende = [...new Set(liste.map((a) => a.massstab.keinTadel))];
  return {
    keinTadel: liste.length > 0 && !gruende.includes(null) ? gruende.join(" Und ") : null,
    kadenzFehlt: liste.length > 0 && liste.every((a) => a.massstab.kadenzFehlt),
  };
}
