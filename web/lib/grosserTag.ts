// Ein einzelner grosser, geplanter Tag ist kein Grund zum Kuerzen (R-128).
//
// ── DER ANLASS (Auftrag «Stabilisierung nach Audit», 22.12.2026) ────────────
// Ein langer Fahrtag, ein Rennen, der grosse Tag im Trainingslager: geplant, gut vertragen, und am
// naechsten Morgen nahm die Lastpruefung den Umfang der ganzen Woche heraus. Ein solcher Tag loest
// keine Kuerzung aus, sondern einen Hinweis. Drei Dinge muessen dafuer zusammenkommen:
//
//   1. Ohne ihn, also mit einem gewoehnlichen Trainingstag an seiner Stelle, wuerde nicht gekuerzt.
//   2. Er war geplant: so im Plan, oder Rennen und Lager.
//   3. Seine Erholung ist unauffaellig, und zwar gemessen, nicht bloss unbekannt.
//
// Fehlt eines davon, bleibt es bei der Kuerzung. Das Urteil selbst faellt in lib/overload.ts.
//
// Rein: keine Datenbank, kein Netz.

import { STARTWERTE } from "./startwerte";
import { shiftIsoDate } from "./time";

/** Eine geplante Einheit an diesem Tag. `minuten` null: geplant, aber ohne feste Dauer (Rennen, Lager, fester Termin). */
export type GeplanterTag = { date: string; minuten: number | null };

type PlanZeile = { date: string; durationMin?: number | null; sessionTyp?: string | null; herkunft?: string | null };

/** Die geplanten Minuten einer Planzeile, null ohne feste Dauer, undefined, wenn die Zeile keine Planung ist. */
export function geplanteMinuten(z: Omit<PlanZeile, "date">): number | null | undefined {
  // Ein Platzhalter aus dem Standardplan hat niemand geplant.
  if (z.herkunft === "standard" || z.sessionTyp === "ruhe") return undefined;
  if (z.durationMin != null && z.durationMin > 0) return z.durationMin;
  return z.sessionTyp === "fix" || z.sessionTyp === "wettkampf" ? null : undefined;
}

/** Was bis und mit heute geplant war: die letzten Tage aus dem Soll-Ist-Abgleich, heute aus dem Plan, dazu Rennen und Lager. */
export function geplanteTage(p: {
  heute: string;
  /** lib/plan.ts getPlanAdherence. Fehlt der Abgleich, ist nichts bekannt und damit auch nichts geplant. */
  vergangen?: readonly { date: string; outcome: string; geplanteMin?: number | null }[];
  plan: readonly PlanZeile[];
  races: readonly { date: string; endDate?: string | null }[];
}): GeplanterTag[] {
  const out: GeplanterTag[] = [];
  for (const v of p.vergangen ?? []) {
    // Was ausfiel, hat den Tag nicht gross gemacht.
    if (v.geplanteMin !== undefined && (v.outcome === "gemacht" || v.outcome === "teilweise")) out.push({ date: v.date, minuten: v.geplanteMin });
  }
  for (const z of p.plan) {
    const minuten = z.date === p.heute ? geplanteMinuten(z) : undefined;
    if (minuten !== undefined) out.push({ date: z.date, minuten });
  }
  for (const r of p.races) {
    for (let tag = r.date; tag <= (r.endDate ?? r.date) && tag <= p.heute; tag = shiftIsoDate(tag, 1)) out.push({ date: tag, minuten: null });
  }
  return out;
}

export type GrosserTag = {
  datum: string;
  last: number;
  /** Die mittlere Last seiner uebrigen Trainingstage. */
  mittel: number;
};

/** Der Tag mit der groessten Last der letzten sieben, wenn er die uebrigen Trainingstage deutlich ueberragt. */
export function grossterTag(tageslast: ReadonlyMap<string, number>, bis: string): GrosserTag | null {
  const { faktor, vergleichTage, mindestTage } = STARTWERTE.grosserTag;
  let datum: string | null = null;
  let last = 0;
  for (const [tag, l] of tageslast) {
    if (tag > shiftIsoDate(bis, -7) && tag <= bis && l > last) {
      datum = tag;
      last = l;
    }
  }
  if (!datum) return null;
  const andere = [...tageslast].filter(([tag, l]) => tag !== datum && tag > shiftIsoDate(bis, -vergleichTage) && tag <= bis && l > 0).map(([, l]) => l);
  if (andere.length < mindestTage) return null;
  const mittel = andere.reduce((s, l) => s + l, 0) / andere.length;
  return last >= faktor * mittel ? { datum, last, mittel } : null;
}

type Einheit = {
  date: string;
  durationMin: number;
  distanceKm?: number | null;
  elevationGainM?: number | null;
  elevationLossM?: number | null;
  garminDetail?: { hoehenmeter?: number; hoehenmeterAb?: number } | null;
};

/** Dieselben Einheiten, als waere dieser Tag ein gewoehnlicher gewesen: gleiche Art, anteilig kuerzer. */
export function alsGewoehnlicherTag<T extends Einheit>(einheiten: readonly T[], tag: GrosserTag): T[] {
  const anteil = tag.mittel / tag.last;
  const mal = <W extends number | null | undefined>(wert: W): W => (wert == null ? wert : ((wert * anteil) as W));
  return einheiten.map((a) =>
    a.date !== tag.datum
      ? a
      : {
          ...a,
          durationMin: a.durationMin * anteil,
          distanceKm: mal(a.distanceKm),
          elevationGainM: mal(a.elevationGainM),
          elevationLossM: mal(a.elevationLossM),
          garminDetail: a.garminDetail && { ...a.garminDetail, hoehenmeter: mal(a.garminDetail.hoehenmeter), hoehenmeterAb: mal(a.garminDetail.hoehenmeterAb) },
        },
  );
}

/** War der Tag so geplant? Ein kurzer Eintrag im Plan macht aus einem langen Tag keinen geplanten. */
export function warGeplant(datum: string, gemachteMin: number, geplant: readonly GeplanterTag[]): boolean {
  const amTag = geplant.filter((g) => g.date === datum);
  if (amTag.length === 0) return false;
  if (amTag.some((g) => g.minuten == null)) return true;
  return amTag.reduce((s, g) => s + (g.minuten ?? 0), 0) >= STARTWERTE.grosserTag.geplantAnteil * gemachteMin;
}
