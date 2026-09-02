/**
 * Der Trainingsbogen: wo die Fitness herkommt, und wohin der Plan sie traegt.
 *
 * Links die gemessene Fitness (CTL) der letzten Wochen, rechts die Prognose
 * aus dem, was geplant ist — bis zum naechsten Wettkampf, mit Aufbau, Peak
 * und Taper als Baender. Dazu je Woche die Last als Balken.
 *
 * DIESELBE RECHNUNG WIE UEBERALL: die Vergangenheit kommt aus
 * computeLoadSeries/activityLoad (lib/trainingLoad.ts), also aus genau der
 * Reihe, die /analytics und der Coach-Kontext benutzen. Hier entsteht keine
 * zweite Fitness-Zahl.
 *
 * DIE ZUKUNFT IST EHRLICH BESCHRIFTET. Geplant ist nur, was in
 * planned_workouts steht (14 Tage). Alles danach ist eine ANNAHME — die
 * letzte geplante Woche wiederholt sich, im Taper reduziert — und wird so
 * genannt und gezeichnet (gestrichelt). Eine Prognose, die aussieht wie ein
 * Plan, waere die teuerste Luege dieser Seite.
 *
 * Geplante Einheiten haben keinen Puls. Ihre Last ist deshalb eine
 * Schaetzung ueber den Session-Typ (IF je Typ, dieselbe hrTSS-Form wie
 * activityLoad ohne Messung) — dokumentiert, nicht versteckt.
 */

import type { PerformanceSettings } from "@/db/schema";
import { computeTaper, taperFensterTage, type Level, type RacePriority } from "./framework";
import { shiftIsoDate } from "./time";
import { activityLoad, computeLoadSeries, type LoadActivity } from "./trainingLoad";

export type BogenPlanTag = { date: string; durationMin: number | null; sessionTyp?: string | null };
export type BogenRennen = { name: string; date: string; priority: RacePriority };

export type BogenWoche = {
  /** Montag der Woche (ISO). */
  start: string;
  last: number;
  /** ist = gemessen; laufend = diese Woche (gemessen + geplant); geplant = aus dem Plan; angenommen = fortgeschrieben. */
  art: "ist" | "laufend" | "geplant" | "angenommen";
  /** Deutlich leichter als die umliegenden Planwochen — eine Entlastung. */
  erholung: boolean;
};

export type BogenBand = { art: "aufbau" | "peak" | "taper"; von: string; bis: string; label: string };

export type Trainingsbogen = {
  von: string;
  bis: string;
  heute: string;
  vergangen: { date: string; ctl: number }[];
  prognose: { date: string; ctl: number }[];
  wochen: BogenWoche[];
  baender: BogenBand[];
  rennen: BogenRennen | null;
  ctlStart: number;
  ctlHeute: number;
  rampProWoche: number;
  spitze: { ctl: number; date: string } | null;
  /** Erster Tag, ab dem die Last nicht mehr geplant, sondern angenommen ist. */
  annahmeAb: string | null;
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

function tageZwischen(von: string, bis: string): number {
  const [j1, m1, t1] = von.split("-").map(Number);
  const [j2, m2, t2] = bis.split("-").map(Number);
  return Math.round((Date.UTC(j2, m2 - 1, t2) - Date.UTC(j1, m1 - 1, t1)) / 86_400_000);
}

/** Wie stark die angenommene Last im Taper sinkt — pro Phase aus lib/framework.ts. */
function taperFaktor(tag: string, rennen: BogenRennen | null, level: Level): number {
  if (!rennen) return 1;
  const tage = tageZwischen(tag, rennen.date);
  if (tage < 0) return 0.5; // nach dem Rennen: Erholung
  const phase = computeTaper(tage, rennen.priority, level).phase;
  switch (phase) {
    case "beginn":
      return 0.8;
    case "mitte":
      return 0.65;
    case "ende":
      return 0.5;
    default:
      return 1;
  }
}

export function baueTrainingsbogen(p: {
  einheiten: LoadActivity[];
  settings: PerformanceSettings | null | undefined;
  heute: string;
  /** Geplante Tage ab heute (Plan + grobe Vorschau). */
  plan: BogenPlanTag[];
  /** Der naechste A- oder B-Wettkampf, falls es einen gibt. */
  rennen: BogenRennen | null;
  level: Level;
  rueckblickWochen?: number;
  vorschauWochen?: number;
}): Trainingsbogen | null {
  const heute = p.heute;
  const rueck = p.rueckblickWochen ?? 6;
  const vor = p.vorschauWochen ?? 8;

  const daily = new Map<string, number>();
  for (const e of p.einheiten) {
    const l = activityLoad(e, p.settings);
    daily.set(e.date, (daily.get(e.date) ?? 0) + l);
  }
  if (daily.size === 0) return null;

  const von = shiftIsoDate(wochenstart(heute), -rueck * 7);
  const reihe = computeLoadSeries(daily, von, heute, "voll");
  if (reihe.length === 0) return null;
  const letzte = reihe[reihe.length - 1];

  // Ein Rennen zaehlt nur, wenn es im Horizont liegt — sonst zeichnete sich
  // ein Taper fuer einen Termin in einem halben Jahr.
  const rennen = p.rennen && p.rennen.date > heute && tageZwischen(heute, p.rennen.date) <= vor * 7 ? p.rennen : null;
  const bis = rennen ? rennen.date : shiftIsoDate(wochenstart(heute), vor * 7 + 6);

  // ── Was geplant ist, und was angenommen wird ─────────────────────────
  // Ein geplanter Trainingstag OHNE Dauer (der Standardplan traegt keine,
  // und auch ein Coach-Eintrag kann sie auslassen) ist kein Tag mit Last
  // null — sonst faellt die Prognose auf null, obwohl trainiert wird.
  // Solche Tage bekommen die Last einer typischen gemessenen Einheit und
  // werden gezaehlt, damit die Seite es sagen kann.
  const geplant = new Map<string, number>();
  const unbeziffert = new Set<string>();
  for (const t of p.plan) {
    if (t.date <= heute || t.date > bis) continue;
    const bisher = geplant.get(t.date) ?? 0;
    if (t.durationMin && t.durationMin > 0) {
      geplant.set(t.date, bisher + geplanteLast(t.durationMin, t.sessionTyp));
    } else {
      geplant.set(t.date, bisher);
      if ((t.sessionTyp ?? "") !== "ruhe") unbeziffert.add(t.date);
    }
  }
  const planTage = [...geplant.keys()].sort();
  const planBis = planTage.length ? planTage[planTage.length - 1] : null;

  // Die typische Einheit der letzten vier Wochen: Last je Trainingstag.
  const ab = shiftIsoDate(heute, -27);
  let summe = 0;
  let trainingstage = 0;
  for (const [d, v] of daily) {
    if (d > ab && d <= heute && v > 0) {
      summe += v;
      trainingstage++;
    }
  }
  const typischeEinheit = trainingstage > 0 ? summe / trainingstage : 0;
  for (const d of unbeziffert) geplant.set(d, (geplant.get(d) ?? 0) + Math.round(typischeEinheit));

  // Grundlage der Annahme: der Tagesschnitt der geplanten Tage — sonst der
  // Tagesschnitt der letzten vier gemessenen Wochen.
  let basis: number;
  const planSumme = [...geplant.values()].reduce((s, v) => s + v, 0);
  if (planBis && planSumme > 0 && tageZwischen(heute, planBis) >= 5) {
    basis = planSumme / tageZwischen(heute, planBis);
  } else {
    basis = summe / 28;
  }

  const zukunft = new Map<string, { last: number; art: "geplant" | "angenommen" }>();
  let annahmeAb: string | null = null;
  for (let d = shiftIsoDate(heute, 1); d <= bis; d = shiftIsoDate(d, 1)) {
    if (planBis && d <= planBis) {
      zukunft.set(d, { last: geplant.get(d) ?? 0, art: "geplant" });
    } else {
      annahmeAb ??= d;
      zukunft.set(d, { last: Math.round(basis * taperFaktor(d, rennen, p.level)), art: "angenommen" });
    }
  }

  // ── Prognose: dieselbe Glaettung weitergefuehrt ───────────────────────
  const prognose: { date: string; ctl: number }[] = [];
  let ctl = letzte.ctl;
  let spitze: { ctl: number; date: string } = { ctl: letzte.ctl, date: heute };
  for (let d = shiftIsoDate(heute, 1); d <= bis; d = shiftIsoDate(d, 1)) {
    const last = zukunft.get(d)?.last ?? 0;
    ctl = ctl + (last - ctl) / 42;
    const r = Math.round(ctl * 10) / 10;
    prognose.push({ date: d, ctl: r });
    if (r > spitze.ctl) spitze = { ctl: r, date: d };
  }

  // ── Wochen ────────────────────────────────────────────────────────────
  const wochen: BogenWoche[] = [];
  for (let start = wochenstart(von); start <= bis; start = shiftIsoDate(start, 7)) {
    const ende = shiftIsoDate(start, 6);
    let last = 0;
    let art: BogenWoche["art"];
    if (ende <= heute) art = "ist";
    else if (start <= heute) art = "laufend";
    else art = "geplant";
    for (let d = start; d <= ende && d <= bis; d = shiftIsoDate(d, 1)) {
      if (d <= heute) last += daily.get(d) ?? 0;
      else {
        const z = zukunft.get(d);
        last += z?.last ?? 0;
        if (z?.art === "angenommen" && art !== "laufend") art = "angenommen";
      }
    }
    wochen.push({ start, last: Math.round(last), art, erholung: false });
  }
  // Entlastung: eine kuenftige Woche deutlich unter dem Maximum der
  // kuenftigen Wochen. Nur fuer geplante/angenommene — die Vergangenheit
  // braucht kein Etikett, sie ist gemessen.
  const kuenftig = wochen.filter((w) => w.art === "geplant" || w.art === "angenommen");
  const maxKuenftig = Math.max(0, ...kuenftig.map((w) => w.last));
  for (const w of kuenftig) w.erholung = maxKuenftig > 0 && w.last > 0 && w.last < maxKuenftig * 0.7;

  // ── Baender ──────────────────────────────────────────────────────────
  // Nur A und B steuern einen Taper (lib/framework.ts computeTaper: C = "wird
  // ins Training integriert") — ein C-Rennen steht als Linie, ohne Baender.
  const baender: BogenBand[] = [];
  if (rennen && rennen.priority !== "C") {
    const taperTage = rennen.priority === "A" ? taperFensterTage(p.level) : 5;
    const taperVon = shiftIsoDate(rennen.date, -taperTage);
    const morgen = shiftIsoDate(heute, 1);
    if (rennen.priority === "A") {
      const peakVon = shiftIsoDate(taperVon, -14);
      if (peakVon > morgen) baender.push({ art: "aufbau", von: morgen, bis: shiftIsoDate(peakVon, -1), label: "Aufbau" });
      baender.push({ art: "peak", von: peakVon > morgen ? peakVon : morgen, bis: shiftIsoDate(taperVon, -1), label: "Peak" });
    } else if (taperVon > morgen) {
      baender.push({ art: "aufbau", von: morgen, bis: shiftIsoDate(taperVon, -1), label: "Aufbau" });
    }
    baender.push({ art: "taper", von: taperVon > morgen ? taperVon : morgen, bis: rennen.date, label: "Taper" });
  }

  return {
    von,
    bis,
    heute,
    vergangen: reihe.map((d) => ({ date: d.date, ctl: d.ctl })),
    prognose,
    wochen,
    baender: baender.filter((b) => b.von <= b.bis),
    rennen,
    ctlStart: reihe[0].ctl,
    ctlHeute: letzte.ctl,
    rampProWoche: Math.round(((letzte.ctl - reihe[0].ctl) / Math.max(1, tageZwischen(reihe[0].date, heute) / 7)) * 10) / 10,
    spitze: prognose.length ? spitze : null,
    annahmeAb,
    unbeziffertTage: unbeziffert.size,
  };
}
