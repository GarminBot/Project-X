// Die Rad-Bestwerte ueber feste Dauern (Fynns Delta vom 14.11.2026, Limiter-Profil, Register
// R-110): die beste Durchschnittsleistung ueber 5, 20 und 60 Minuten je Fahrt mit Leistungsmesser,
// gerechnet aus dem Watt-Verlauf (Garmin, Strava, Apple Health), gespeichert in
// activities.leistungskurve. Nachgefuellt von der Planpflege (lib/leistungskurvePflege.ts).
//
// Wozu: das Limiter-Gespraech nach einem Test braucht beim Rad den Wert ueber 5 Minuten neben der
// FTP (lib/limiter.ts). Bis hierher fehlte er immer, und der Coach plante einen Zusatztest.
//
// Gerechnet wird zeitgewichtet: jeder Messpunkt gilt bis zum naechsten, eine Luecke (Pause,
// Aussetzer) zaehlt mit 0 Watt. Ein Fenster muss mindestens 5 Messpunkte tragen — Garmins Verlauf
// ist verdichtet, und ein zu grober Verlauf ergaebe einen erfundenen Bestwert. Kuerzere Dauern als
// 5 Minuten rechnet der Code deshalb nicht.
//
// Reine Rechnung.

import type { Leistungskurve } from "@/db/schema";

export const KURVE_DAUERN_SEK = [300, 1200, 3600] as const;
/** So viele Messpunkte muss ein Fenster im Median mindestens tragen. */
export const MIN_PUNKTE_JE_FENSTER = 5;
/** Ab dieser Luecke zwischen zwei Punkten (mindestens dreimal der uebliche Abstand) gilt der Abschnitt als Pause. */
export const LUECKE_SEK = 30;
/** Ueber so viele Tage gelten die Bestwerte. */
export const BESTWERTE_TAGE = 90;

type Reihe = readonly (number | null)[];

function median(werte: readonly number[]): number {
  const s = [...werte].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Die beste Durchschnittsleistung ueber `dauerSek` — null, wenn der Verlauf zu kurz oder zu grob ist. */
export function besteLeistung(sek: Reihe, watt: Reihe, dauerSek: number): number | null {
  const t: number[] = [];
  const p: number[] = [];
  for (let i = 0; i < sek.length; i++) {
    const s = sek[i];
    if (s == null || !Number.isFinite(s)) continue;
    if (t.length > 0 && s <= t[t.length - 1]) continue;
    t.push(s);
    const w = watt[i];
    p.push(w != null && Number.isFinite(w) && w > 0 ? w : 0);
  }
  if (t.length < 2) return null;
  const abstaende = t.slice(1).map((x, i) => x - t[i]);
  const ueblich = median(abstaende);
  if (ueblich * MIN_PUNKTE_JE_FENSTER > dauerSek) return null;
  // Der letzte Messpunkt gilt einen ueblichen Abstand lang: eine Stunde im 5-Sekunden-Takt hat
  // 720 Punkte, der letzte bei 59:55.
  t.push(t[t.length - 1] + ueblich);
  p.push(0);
  const n = t.length;
  if (t[n - 1] - t[0] < dauerSek) return null;
  const luecke = Math.max(LUECKE_SEK, 3 * ueblich);
  // Die Leistung eines Abschnitts: der Messwert bis zum naechsten Punkt, in einer Luecke 0.
  const q = p.map((w, i) => (i < n - 1 && t[i + 1] - t[i] > luecke ? 0 : w));
  const F: number[] = new Array(n).fill(0);
  for (let i = 1; i < n; i++) F[i] = F[i - 1] + q[i - 1] * (t[i] - t[i - 1]);
  // Das Integral bis zur Zeit x (t[0] <= x <= t[n-1]).
  const integral = (x: number): number => {
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (t[mid] <= x) lo = mid;
      else hi = mid - 1;
    }
    return lo >= n - 1 ? F[n - 1] : F[lo] + q[lo] * (x - t[lo]);
  };
  // Bei einer Treppenfunktion liegt das Maximum an einem Fenster, das an einem Punkt beginnt oder endet.
  let best = 0;
  for (let i = 0; i < n; i++) {
    if (t[i] + dauerSek <= t[n - 1]) best = Math.max(best, (integral(t[i] + dauerSek) - F[i]) / dauerSek);
    if (t[i] - dauerSek >= t[0]) best = Math.max(best, (F[i] - integral(t[i] - dauerSek)) / dauerSek);
  }
  return best > 0 ? Math.round(best) : null;
}

/** Die Kurve einer Fahrt. Ohne brauchbaren Watt-Verlauf mit leeren Bestwerten (gilt als geholt). */
export function leistungskurveAus(verlauf: { sek: Reihe; watt: Reihe | null } | null, quelle: Leistungskurve["quelle"]): Leistungskurve {
  const bestwerte: Record<string, number> = {};
  if (verlauf?.watt) {
    for (const d of KURVE_DAUERN_SEK) {
      const w = besteLeistung(verlauf.sek, verlauf.watt, d);
      if (w != null) bestwerte[String(d)] = w;
    }
  }
  return { bestwerte, quelle };
}

export type Bestwert = { watt: number; datum: string };
export type RadBestwerte = { p5: Bestwert | null; p20: Bestwert | null; p60: Bestwert | null; fahrten: number };

/** Die Bestwerte der letzten 90 Tage ueber alle Fahrten. */
export function radBestwerte(zeilen: readonly { date: string; leistungskurve: Leistungskurve | null }[], heute: string): RadBestwerte {
  const seit = new Date(Date.parse(`${heute}T00:00:00Z`) - BESTWERTE_TAGE * 86_400_000).toISOString().slice(0, 10);
  const mit = zeilen.filter((z) => z.date >= seit && z.date <= heute && z.leistungskurve && Object.keys(z.leistungskurve.bestwerte ?? {}).length > 0);
  const bester = (dauer: number): Bestwert | null => {
    let b: Bestwert | null = null;
    for (const z of mit) {
      const w = z.leistungskurve!.bestwerte[String(dauer)];
      if (typeof w === "number" && w > 0 && (!b || w > b.watt)) b = { watt: w, datum: z.date };
    }
    return b;
  };
  return { p5: bester(300), p20: bester(1200), p60: bester(3600), fahrten: mit.length };
}

const datumKurz = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

/** Die Zeile fuer den Coach — null ohne Bestwert. */
export function radBestwerteZeile(b: RadBestwerte | null | undefined): string | null {
  if (!b || b.fahrten === 0) return null;
  const teile = [
    b.p5 && `5 Min ${b.p5.watt} W (${datumKurz(b.p5.datum)})`,
    b.p20 && `20 Min ${b.p20.watt} W (${datumKurz(b.p20.datum)})`,
    b.p60 && `60 Min ${b.p60.watt} W (${datumKurz(b.p60.datum)})`,
  ].filter(Boolean);
  if (teile.length === 0) return null;
  return `Rad-Bestwerte der letzten ${BESTWERTE_TAGE} Tage (beste Durchschnittsleistung aus ${b.fahrten} ${b.fahrten === 1 ? "Fahrt" : "Fahrten"} mit Leistungsmesser, kein Test): ${teile.join(", ")}.`;
}
