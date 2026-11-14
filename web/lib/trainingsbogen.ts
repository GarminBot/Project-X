/**
 * Der Trainingsbogen: wo die Fitness herkommt, und wohin der Plan sie traegt.
 *
 * Links die gemessene Fitness (CTL) der letzten Wochen, rechts die Prognose
 * aus dem, was WIRKLICH geplant ist — und nur das. Dazu je Kalenderwoche die
 * Last als Balken, mit den Einheiten und Tagen dahinter, damit die Seite auf
 * Nachfrage sagen kann, woraus eine Woche besteht und was sie bewirkt hat.
 *
 * DIESELBE RECHNUNG WIE UEBERALL: die Vergangenheit kommt aus
 * computeLoadSeries/activityLoad (lib/trainingLoad.ts), also aus genau der
 * Reihe, die /analytics und der Coach-Kontext benutzen. Hier entsteht keine
 * zweite Fitness-Zahl.
 *
 * NUR VORHANDENE DATEN. Die erste Fassung schrieb den Plan ueber sein Ende
 * hinaus fort ("angenommen") — sechs Wochen identischer Balken, die aussahen
 * wie ein Plan und keiner waren. Jetzt endet das Wissen dort, wo der Plan
 * endet. Die Achse laeuft bis zum Ende dieser Kalenderwoche, damit keine
 * halbe Woche wie eine leichte Woche aussieht: die Tage nach dem Planende
 * sind ausdruecklich "offen", nicht null.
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
import { activityLoad, computeLoadSeries, mxLast, type LoadActivity } from "./trainingLoad";
import { istLastfreiTitel } from "./lastfrei";
import { istFahrtagTitel } from "./rennserie";
import { MX_FAHRZEIT_ANTEIL } from "./mx";

export type BogenPlanTag = {
  date: string;
  title?: string | null;
  durationMin: number | null;
  sessionTyp?: string | null;
  /** Reine Arbeitszeit der Planzeile (planned_workouts.arbeit_min) — beim Fahrtag die Fahrzeit. */
  arbeitMin?: number | null;
};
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

export type BogenTagDetail = {
  date: string;
  /** gemessen = bis heute; geplant = im Plan; offen = nach dem Planende, nichts bekannt. */
  art: "gemessen" | "geplant" | "offen";
  einheiten: BogenEinheit[];
  last: number;
  /** Fitness am Ende des Tages; null, wenn nichts bekannt. */
  ctl: number | null;
  /** Veraenderung gegen den Vortag. */
  deltaCtl: number | null;
};

export type BogenWoche = {
  /** Montag der Woche (ISO). */
  start: string;
  /** ISO-Kalenderwoche und das Jahr, zu dem sie gehoert. */
  kw: number;
  jahr: number;
  last: number;
  /** ist = gemessen; laufend = diese Woche (gemessen + geplant); geplant = aus dem Plan. */
  art: "ist" | "laufend" | "geplant";
  /** Letzter Tag der Woche, ueber den etwas bekannt ist (Sonntag, oder das Planende). */
  bisTag: string;
  /** Tage der Woche, ueber die etwas bekannt ist — unter 7 heisst: der Plan endet in dieser Woche. */
  tage: number;
  /** Tage nach dem Planende in dieser Woche — nicht null, sondern unbekannt. */
  offeneTage: number;
  /** Geplante Einheiten ohne Dauer in dieser Woche. */
  geschaetzt: number;
  einheiten: BogenEinheit[];
  /** Alle sieben Tage, auch die offenen — fuer die genaue Ansicht. */
  tageDetail: BogenTagDetail[];
  /** Fitness am Vorabend der Woche und an ihrem letzten bekannten Tag. */
  ctlVon: number | null;
  ctlBis: number | null;
  /** Deutlich leichter als die uebrigen vollen Planwochen — eine Entlastung. */
  erholung: boolean;
};

export type BogenTag = { date: string; ctl: number; atl: number; tsb: number; last: number };

export type Trainingsbogen = {
  von: string;
  /** Letzter Tag, ueber den etwas bekannt ist (heute, oder das Planende). */
  bis: string;
  /** Ende der Achse: der Sonntag der Woche, in der `bis` liegt. */
  bisAchse: string;
  heute: string;
  vergangen: BogenTag[];
  prognose: BogenTag[];
  wochen: BogenWoche[];
  /** Der naechste Wettkampf, wenn er auf der Achse liegt — nur dann ist er eine Linie. */
  rennen: BogenRennen | null;
  /** Der naechste Wettkampf HINTER der Achse — ein Satz, keine Linie. */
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

/**
 * Geschaetzte Last einer geplanten Einheit — Stunden x IF² x 100, wie hrTSS.
 *
 * Zwei Arten von Zeilen rechnet der Typ allein falsch (Lastmethode je
 * Aktivitaetstyp, wie activityLoad fuer die Aufzeichnung):
 *
 *   - STRETCHING UND MOBILITAET tragen keine Last. Der Plan hat dafuer keinen
 *     Typ, das Modell fuehrt sie als lockere Ausdauer — eine halbe Stunde Dehnen
 *     stand so mit der Last eines halbstuendigen Dauerlaufs in der Vorausschau.
 *   - EIN MX-FAHRTAG ist ein fester Termin (Typ "fix") und bekam den Faktor einer
 *     lockeren Ausfahrt. Gerechnet wird er wie die aufgezeichnete Moto ohne
 *     Selbsteinschaetzung (mxLast), auf die reine Fahrzeit: die Arbeitszeit der
 *     Zeile, sonst ein Anteil der Dauer.
 */
export function geplanteLast(durationMin: number | null | undefined, sessionTyp?: string | null, titel?: string | null, arbeitMin?: number | null): number {
  if (!durationMin || durationMin <= 0) return 0;
  if (sessionTyp !== "ruhe" && istLastfreiTitel(titel)) return 0;
  if (sessionTyp !== "ruhe" && sessionTyp !== "wettkampf" && titel && istFahrtagTitel(titel)) {
    const fahrzeit = arbeitMin != null && arbeitMin > 0 ? Math.min(arbeitMin, durationMin) : durationMin * MX_FAHRZEIT_ANTEIL;
    return Math.round(mxLast(fahrzeit, null, false));
  }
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

/**
 * ISO-8601-Kalenderwoche: die Woche beginnt am Montag, KW 1 ist die Woche mit
 * dem ersten Donnerstag des Jahres. Deshalb kann der 1. Januar noch zur
 * KW 52/53 des Vorjahres gehoeren und der 30. Dezember schon zur KW 1 — das
 * `jahr` sagt, zu welchem Jahr die Woche zaehlt.
 */
export function kalenderwoche(iso: string): { kw: number; jahr: number } {
  const [j, m, t] = iso.split("-").map(Number);
  const d = new Date(Date.UTC(j, m - 1, t));
  const tag = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - tag); // der Donnerstag dieser Woche entscheidet
  const jahr = d.getUTCFullYear();
  const jahresanfang = Date.UTC(jahr, 0, 1);
  const kw = Math.ceil(((d.getTime() - jahresanfang) / 86_400_000 + 1) / 7);
  return { kw, jahr };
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
      liste.push({ date: t.date, titel, dauerMin: t.durationMin, last: geplanteLast(t.durationMin, typ, t.title, t.arbeitMin), art: "geplant", sessionTyp: typ });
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
  const bisAchse = shiftIsoDate(wochenstart(bis), 6);

  const lastAm = (d: string) => (geplant.get(d) ?? []).reduce((s, e) => s + e.last, 0);

  // Ein Wettkampf ist eine Linie, wenn er auf der Achse liegt; dahinter ein Satz.
  const rennen = p.rennen && p.rennen.date > heute && p.rennen.date <= bisAchse ? p.rennen : null;
  const rennenDanach = p.rennen && p.rennen.date > bisAchse ? { ...p.rennen, tageNachPlan: tageZwischen(bis, p.rennen.date) } : null;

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

  const ctlAm = new Map<string, number>();
  for (const t of reihe) ctlAm.set(t.date, t.ctl);
  for (const t of prognose) ctlAm.set(t.date, t.ctl);

  // ── Wochen ────────────────────────────────────────────────────────────
  const wochen: BogenWoche[] = [];
  for (let start = wochenstart(von); start <= bis; start = shiftIsoDate(start, 7)) {
    const ende = shiftIsoDate(start, 6);
    const bisTag = ende <= bis ? ende : bis;
    let last = 0;
    let geschaetzt = 0;
    const einheiten: BogenEinheit[] = [];
    const tageDetail: BogenTagDetail[] = [];
    for (let i = 0; i < 7; i++) {
      const d = shiftIsoDate(start, i);
      if (d > bis) {
        tageDetail.push({ date: d, art: "offen", einheiten: [], last: 0, ctl: null, deltaCtl: null });
        continue;
      }
      const istGeplant = d > heute;
      const liste = istGeplant ? (geplant.get(d) ?? []) : (gemessen.get(d) ?? []);
      const lastTag = istGeplant ? lastAm(d) : Math.round(daily.get(d) ?? 0);
      last += lastTag;
      einheiten.push(...liste);
      if (istGeplant) for (const e of liste) if (e.art === "geschaetzt") geschaetzt++;
      const ctlTag = ctlAm.get(d) ?? null;
      const vortag = ctlAm.get(shiftIsoDate(d, -1)) ?? null;
      tageDetail.push({
        date: d,
        art: istGeplant ? "geplant" : "gemessen",
        einheiten: liste,
        last: lastTag,
        ctl: ctlTag,
        deltaCtl: ctlTag != null && vortag != null ? Math.round((ctlTag - vortag) * 10) / 10 : null,
      });
    }
    const art: BogenWoche["art"] = ende <= heute ? "ist" : start <= heute ? "laufend" : "geplant";
    const { kw, jahr } = kalenderwoche(start);
    const tage = tageZwischen(start, bisTag) + 1;
    wochen.push({
      start,
      kw,
      jahr,
      last: Math.round(last),
      art,
      bisTag,
      tage,
      offeneTage: 7 - tage,
      geschaetzt,
      einheiten,
      tageDetail,
      ctlVon: ctlAm.get(shiftIsoDate(start, -1)) ?? ctlAm.get(start) ?? null,
      ctlBis: ctlAm.get(bisTag) ?? null,
      erholung: false,
    });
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
    bisAchse,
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

/**
 * Die Woche, in der HEUTE liegt — was der Bogen ohne Zeiger zeigt.
 *
 * Bewusst NICHT ueber `art === "laufend"`: das steht nur, solange das
 * Wochenende NACH heute liegt. An einem Sonntag ist die laufende Woche
 * vollstaendig gemessen und heisst deshalb "ist" — der Bogen fiel dann auf
 * `wochen[letzte]` zurueck und markierte den letzten Tag des PLANS statt
 * heute (gemeldet am 06.09.2026, einem Sonntag: Marker auf "Sa 19.09.").
 *
 * Der Rueckfall auf die letzte Woche bleibt fuer den Fall, dass heute
 * ausserhalb der Achse liegt — dann ist irgendeine Woche besser als keine.
 */
export function wocheMitHeute(bogen: Trainingsbogen): BogenWoche | null {
  return (
    bogen.wochen.find((w) => bogen.heute >= w.start && bogen.heute <= shiftIsoDate(w.start, 6)) ??
    bogen.wochen[bogen.wochen.length - 1] ??
    null
  );
}
