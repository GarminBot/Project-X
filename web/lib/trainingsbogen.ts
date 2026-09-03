/**
 * Der Trainingsbogen: wo die Fitness herkommt, und wohin der Plan sie traegt.
 *
 * Links die gemessene Fitness (CTL) der letzten Wochen, rechts die Prognose
 * aus dem, was WIRKLICH geplant ist — und nur das. Dazu je Woche die Last als
 * Balken, mit den Einheiten dahinter, damit die Seite auf Nachfrage sagen
 * kann, woraus eine Woche besteht.
 *
 * DIESELBE RECHNUNG WIE UEBERALL: die Vergangenheit kommt aus
 * computeLoadSeries/activityLoad (lib/trainingLoad.ts), also aus genau der
 * Reihe, die /analytics und der Coach-Kontext benutzen. Hier entsteht keine
 * zweite Fitness-Zahl.
 *
 * NUR VORHANDENE DATEN. Die erste Fassung schrieb den Plan ueber sein Ende
 * hinaus fort ("angenommen") — sechs Wochen identischer Balken, die aussahen
 * wie ein Plan und keiner waren. Jetzt endet der Bogen dort, wo der Plan
 * endet. Liegt das naechste Rennen dahinter, steht es als Satz da, nicht als
 * Linie in einem Bereich, ueber den nichts bekannt ist.
 *
 * Geplante Einheiten haben keinen Puls. Ihre Last ist eine Schaetzung ueber
 * Dauer und Session-Typ (IF je Typ, dieselbe hrTSS-Form wie activityLoad
 * ohne Messung). Fehlt auch die Dauer (der Standardplan traegt keine), gilt
 * die Last einer typischen gemessenen Einheit — und die Einheit wird als
 * "geschaetzt" gefuehrt, sichtbar im Bild und im Text.
 */

import type { PerformanceSettings } from "@/db/schema";
import type { RacePriority } from "./framework";
import { shiftIsoDate } from "./time";
import { activityLoad, computeLoadSeries, type LoadActivity } from "./trainingLoad";

export type BogenPlanTag = { date: string; title?: string | null; durationMin: number | null; sessionTyp?: string | null };
export type BogenRennen = { name: string; date: string; priority: RacePriority };

export type BogenEinheit = {
  date: string;
  titel: string;
  dauerMin: number | null;
  last: number;
  /** gemessen = aus der Aktivitaet; geplant = Dauer x IF²; geschaetzt = geplant ohne Dauer. */
  art: "gemessen" | "geplant" | "geschaetzt";
  sessionTyp?: string | null;
};

export type BogenWoche = {
  /** Montag der Woche (ISO). */
  start: string;
  last: number;
  /** ist = gemessen; laufend = diese Woche (gemessen + geplant); geplant = aus dem Plan. */
  art: "ist" | "laufend" | "geplant";
  /** Letzter Tag der Woche, ueber den etwas bekannt ist (Sonntag, oder das Planende). */
  bisTag: string;
  /** Tage der Woche innerhalb des Bogens — unter 7 heisst angeschnitten. */
  tage: number;
  /** Geplante Einheiten ohne Dauer in dieser Woche. */
  geschaetzt: number;
  einheiten: BogenEinheit[];
  /** Deutlich leichter als die uebrigen vollen Planwochen — eine Entlastung. */
  erholung: boolean;
};

export type BogenTag = { date: string; ctl: number; atl: number; tsb: number; last: number };

export type Trainingsbogen = {
  von: string;
  bis: string;
  heute: string;
  vergangen: BogenTag[];
  prognose: BogenTag[];
  wochen: BogenWoche[];
  /** Ein Rennen INNERHALB des Bogens — nur dann ist es eine Linie. */
  rennen: BogenRennen | null;
  /** Das naechste Rennen NACH dem Planende — ein Satz, keine Linie. */
  rennenDanach: (BogenRennen & { tageNachPlan: number }) | null;
  ctlStart: number;
  ctlHeute: number;
  rampProWoche: number;
  /** Hoechste prognostizierte Fitness im Plan, wenn sie ueber heute liegt. */
  spitze: { ctl: number; date: string } | null;
  /** Letzter geplanter Tag; null, wenn nichts geplant ist. */
  planBis: string | null;
  /** Geplante Trainingstage ohne Dauerangabe — ihre Last ist die einer typischen Einheit. */
  unbeziffertTage: number;
};

/**
 * Intensitaetsfaktor je Session-Typ fuer die Vorausschau.
 *
 * Werte in der Mitte der Baender aus lib/framework.ts (Z1/Z2 ~65-70 % der
 * Schwelle, Schwelle ~85-90 %, HIT >95 %). Kraft niedrig, weil die Last dort
 * nicht ueber den Puls entsteht. Ein Ruhetag ist null.
 */
const IF_JE_TYP: Record<string, number> = {
  z1z2: 0.68,
  schwelle: 0.88,
  hit: 0.98,
  kraft: 0.55,
  wettkampf: 1.0,
  fix: 0.7,
  ruhe: 0,
};

/** Geschaetzte Last einer geplanten Einheit — Stunden x IF² x 100, wie hrTSS. */
export function geplanteLast(durationMin: number | null | undefined, sessionTyp?: string | null): number {
  if (!durationMin || durationMin <= 0) return 0;
  const IF = IF_JE_TYP[sessionTyp ?? ""] ?? 0.7;
  return Math.round((durationMin / 60) * IF * IF * 100);
}

/** ISO-Wochentag 1..7. */
function wochentag(iso: string): number {
  const d = new Date(`${iso}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/** Montag der Woche, in der `iso` liegt. */
export function wochenstart(iso: string): string {
  return shiftIsoDate(iso, -(wochentag(iso) - 1));
}

export function tageZwischen(von: string, bis: string): number {
  const [j1, m1, t1] = von.split("-").map(Number);
  const [j2, m2, t2] = bis.split("-").map(Number);
  return Math.round((Date.UTC(j2, m2 - 1, t2) - Date.UTC(j1, m1 - 1, t1)) / 86_400_000);
}

const CTL_TAGE = 42;
const ATL_TAGE = 7;

export function baueTrainingsbogen(p: {
  einheiten: LoadActivity[];
  settings: PerformanceSettings | null | undefined;
  heute: string;
  /** Geplante Tage ab heute (Plan + grobe Vorschau). */
  plan: BogenPlanTag[];
  /** Der naechste Wettkampf, falls es einen gibt. */
  rennen: BogenRennen | null;
  rueckblickWochen?: number;
}): Trainingsbogen | null {
  const heute = p.heute;
  const rueck = p.rueckblickWochen ?? 6;

  // ── Gemessen ──────────────────────────────────────────────────────────
  const daily = new Map<string, number>();
  const gemessen = new Map<string, BogenEinheit[]>();
  for (const e of p.einheiten) {
    const l = activityLoad(e, p.settings);
    daily.set(e.date, (daily.get(e.date) ?? 0) + l);
    const liste = gemessen.get(e.date) ?? [];
    liste.push({ date: e.date, titel: e.title?.trim() || e.type, dauerMin: e.durationMin, last: Math.round(l), art: "gemessen" });
    gemessen.set(e.date, liste);
  }
  if (daily.size === 0) return null;

  const von = shiftIsoDate(wochenstart(heute), -rueck * 7);
  const reihe = computeLoadSeries(daily, von, heute, "voll");
  if (reihe.length === 0) return null;
  const letzte = reihe[reihe.length - 1];

  // Die typische Einheit der letzten vier Wochen: Last je Trainingstag.
  // Sie steht fuer geplante Einheiten ohne Dauer — als Schaetzung, nicht als Wissen.
  const ab = shiftIsoDate(heute, -27);
  let summe = 0;
  let trainingstage = 0;
  for (const [d, v] of daily) {
    if (d > ab && d <= heute && v > 0) {
      summe += v;
      trainingstage++;
    }
  }
  const typischeEinheit = trainingstage > 0 ? Math.round(summe / trainingstage) : 0;

  // ── Geplant — und NUR geplant ─────────────────────────────────────────
  const geplant = new Map<string, BogenEinheit[]>();
  const unbeziffert = new Set<string>();
  for (const t of p.plan) {
    if (t.date <= heute) continue;
    const typ = t.sessionTyp ?? null;
    const titel = t.title?.trim() || (typ === "ruhe" ? "Ruhetag" : "Einheit");
    const liste = geplant.get(t.date) ?? [];
    if (t.durationMin && t.durationMin > 0) {
      liste.push({ date: t.date, titel, dauerMin: t.durationMin, last: geplanteLast(t.durationMin, typ), art: "geplant", sessionTyp: typ });
    } else if (typ === "ruhe") {
      liste.push({ date: t.date, titel, dauerMin: null, last: 0, art: "geplant", sessionTyp: typ });
    } else {
      liste.push({ date: t.date, titel, dauerMin: null, last: typischeEinheit, art: "geschaetzt", sessionTyp: typ });
      unbeziffert.add(t.date);
    }
    geplant.set(t.date, liste);
  }
  const planTage = [...geplant.keys()].sort();
  const planBis = planTage.length ? planTage[planTage.length - 1] : null;
  const bis = planBis ?? heute;

  const lastAm = (d: string) => (geplant.get(d) ?? []).reduce((s, e) => s + e.last, 0);

  // Ein Rennen ist nur dann eine Linie, wenn es im Bogen liegt — also im
  // Bereich, ueber den der Plan etwas sagt. Dahinter ist es ein Satz.
  const rennen = p.rennen && p.rennen.date > heute && p.rennen.date <= bis ? p.rennen : null;
  const rennenDanach = p.rennen && p.rennen.date > bis ? { ...p.rennen, tageNachPlan: tageZwischen(bis, p.rennen.date) } : null;

  // ── Prognose: dieselbe Glaettung weitergefuehrt, bis zum Planende ──────
  const prognose: BogenTag[] = [];
  let ctl = letzte.ctl;
  let atl = letzte.atl;
  let spitze: { ctl: number; date: string } = { ctl: letzte.ctl, date: heute };
  for (let d = shiftIsoDate(heute, 1); d <= bis; d = shiftIsoDate(d, 1)) {
    const last = lastAm(d);
    ctl = ctl + (last - ctl) / CTL_TAGE;
    atl = atl + (last - atl) / ATL_TAGE;
    const r = Math.round(ctl * 10) / 10;
    const a = Math.round(atl * 10) / 10;
    prognose.push({ date: d, ctl: r, atl: a, tsb: Math.round((r - a) * 10) / 10, last });
    if (r > spitze.ctl) spitze = { ctl: r, date: d };
  }

  // ── Wochen ────────────────────────────────────────────────────────────
  const wochen: BogenWoche[] = [];
  for (let start = wochenstart(von); start <= bis; start = shiftIsoDate(start, 7)) {
    const ende = shiftIsoDate(start, 6);
    const bisTag = ende <= bis ? ende : bis;
    let last = 0;
    let geschaetzt = 0;
    const einheiten: BogenEinheit[] = [];
    for (let d = start; d <= bisTag; d = shiftIsoDate(d, 1)) {
      if (d <= heute) {
        last += daily.get(d) ?? 0;
        einheiten.push(...(gemessen.get(d) ?? []));
      } else {
        const liste = geplant.get(d) ?? [];
        for (const e of liste) {
          last += e.last;
          if (e.art === "geschaetzt") geschaetzt++;
        }
        einheiten.push(...liste);
      }
    }
    const art: BogenWoche["art"] = ende <= heute ? "ist" : start <= heute ? "laufend" : "geplant";
    wochen.push({ start, last: Math.round(last), art, bisTag, tage: tageZwischen(start, bisTag) + 1, geschaetzt, einheiten, erholung: false });
  }
  // Entlastung: eine VOLLE Planwoche deutlich unter dem Maximum der vollen
  // Planwochen. Eine angeschnittene Woche traegt naturgemaess weniger — die
  // waere sonst immer eine "Entlastung".
  const volle = wochen.filter((w) => w.art === "geplant" && w.tage === 7);
  const maxVoll = Math.max(0, ...volle.map((w) => w.last));
  for (const w of volle) w.erholung = maxVoll > 0 && w.last > 0 && w.last < maxVoll * 0.7;

  return {
    von,
    bis,
    heute,
    vergangen: reihe.map((d) => ({ date: d.date, ctl: d.ctl, atl: d.atl, tsb: d.tsb, last: Math.round(d.load) })),
    prognose,
    wochen,
    rennen,
    rennenDanach,
    ctlStart: reihe[0].ctl,
    ctlHeute: letzte.ctl,
    rampProWoche: Math.round(((letzte.ctl - reihe[0].ctl) / Math.max(1, tageZwischen(reihe[0].date, heute) / 7)) * 10) / 10,
    spitze: prognose.length && spitze.date !== heute ? spitze : null,
    planBis,
    unbeziffertTage: unbeziffert.size,
  };
}
