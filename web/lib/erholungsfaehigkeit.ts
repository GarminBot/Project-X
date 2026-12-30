// Die gelernte Erholungsfaehigkeit (Fynns Delta vom 14.11.2026, Steuergroessen: «Erholungs-
// faehigkeit: Startwert aus Alter und Trainingsalter; danach gelernt aus HRV-/RHR-Reaktion auf
// harte Tage … steuert Anzahl harte Tage und Abstaende»; Register R-95).
//
// Gemessen wird, wie viele Morgen nach einem harten Tag die HRV ausserhalb des eigenen Bandes
// bleibt. Der Morgen nach zwei Tagen ist genau der Morgen, an dem bei 48 h Abstand der naechste
// harte Tag kaeme: liegt die HRV dort im Median noch unter dem Band, braucht der Athlet 72 h
// (dieselbe Grenze wie ab 45).
//
//   - Das Band: Mittel minus eine Standardabweichung der Morgenwerte der 28 Tage davor. Eine
//     Standardabweichung, weil es einzelne Morgenwerte sind: mit einer halben laege jeder dritte
//     ruhige Morgen schon darunter. Die Morgen direkt nach einem harten Tag zaehlen nicht zur
//     Basis (sie sind die Reaktion, die gemessen wird), und es braucht mindestens 10 Werte.
//   - HRV zuerst. Der Ruhepuls zaehlt nur an einem Morgen ohne HRV (mit Mittel plus eine
//     Standardabweichung, nur gegen dieselbe Messmethode, lib/restingHrMethod.ts): zwei Signale
//     mit ODER verdoppelten die Fehlalarme.
//   - Hoechstens drei Morgen. Nach dem naechsten harten Tag wird nicht weitergezaehlt (die
//     Reaktion gehoert dann ihm), und ein harter Tag direkt vor einem weiteren zaehlt gar nicht.
//
// Stufe (eine Heuristik, mit Athletendaten zu kalibrieren):
//   - «niedrig»: im Median 2 Morgen oder mehr unter dem Band. Dann gelten die Grenzen der
//     Masters: hoechstens 2 harte Tage je Woche mit 72 h Abstand (B.2-Modifikator des Deltas).
//     Wer schon langsam war, bleibt es bis zu einem Median von hoechstens 1 Morgen: sonst kippt
//     die Stufe bei 1.5 je nach dem Fall, der gerade aus dem Fenster faellt.
//   - «hoch»: im Median schon am Morgen danach im Band und die HRV hoechstens 3 % unter der
//     Basis — es aendert nichts (keine zusaetzlichen harten Tage).
//   - sonst «normal».
// Erst ab 6 Faellen. Ohne genug Faelle gibt es keine Stufe, und es gilt, was Alter und Katalog
// sagen. Grenzen setzt «niedrig» nur, wo auch die Grenzen der Masters gelten (R83_SPORTARTEN):
// bei MX und Fussball sind die festen Termine die harten Tage (Entscheid Fynn, 24.10.2026). Bei
// Athletinnen lernt die Pflege keine Stufe (lib/erholungsPflege.ts): HRV und Ruhepuls allein
// steuern dort nichts (RF-01.3, dieselbe Regel wie zweitsignalPflicht in lib/overload.ts).
//
// Reine Rechnung. Gespeichert wird das Ergebnis von der Planpflege (lib/erholungsPflege.ts).

import type { ErholungEintrag } from "@/db/schema";
import type { Sport } from "./framework";
import { istGolf } from "./lastfrei";
import { R83_SPORTARTEN } from "./masters";
import { gleicheRhrMethode } from "./restingHrMethod";

export const BASIS_TAGE = 28;
export const MIN_BASIS_WERTE = 10;
export const MIN_FAELLE = 6;
/** Wie viele Standardabweichungen unter (HRV) bzw. ueber (Ruhepuls) dem Mittel ein Morgen ausserhalb liegt. */
export const BAND_SD = 1;
export const MAX_NACHLAUF_TAGE = 3;
/** So lange gilt ein gespeicherter Stand; danach rechnet die Pflege neu oder er ruht. */
export const GUELTIG_TAGE = 14;
/** Ab so vielen Morgen unter dem Band im Median ist die Erholung langsam. */
export const LANGSAM_AB_TAGEN = 2;

export type ErholungMesstag = { date: string; hrv: number | null; ruhepuls: number | null; ruhepulsMethode?: string | null };

const plus = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const tageZwischen = (von: string, bis: string) => Math.round((Date.parse(`${bis}T00:00:00Z`) - Date.parse(`${von}T00:00:00Z`)) / 86_400_000);

function mittelUndSd(werte: readonly number[]): { mittel: number; sd: number } | null {
  if (werte.length < MIN_BASIS_WERTE) return null;
  const mittel = werte.reduce((s, w) => s + w, 0) / werte.length;
  const sd = Math.sqrt(werte.reduce((s, w) => s + (w - mittel) ** 2, 0) / (werte.length - 1));
  return sd > 0 ? { mittel, sd } : null;
}

function median(werte: readonly number[]): number {
  const s = [...werte].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export type ErholungsFall = { datum: string; tageBisZurueck: number; hrvAbfallProzent: number | null };

/**
 * Die Faelle: je harter Tag mit Messung am Morgen danach, wie viele Morgen die HRV (ohne HRV der
 * Ruhepuls) ausserhalb des Bandes blieb, und der HRV-Abfall am Morgen danach.
 */
export function erholungsFaelle(a: { tage: readonly ErholungMesstag[]; harteTage: readonly string[]; heute: string }): ErholungsFall[] {
  const jeTag = new Map(a.tage.map((t) => [t.date, t]));
  const hart = new Set(a.harteTage);
  // Die Morgen direkt nach einem harten Tag sind Reaktion, keine Basis.
  const reaktion = new Set([...hart].map((d) => plus(d, 1)));
  const out: ErholungsFall[] = [];
  for (const d of [...hart].sort()) {
    const morgen = plus(d, 1);
    if (morgen > a.heute || hart.has(morgen)) continue;
    const basis = a.tage.filter((t) => t.date >= plus(d, -BASIS_TAGE) && t.date < d && !reaktion.has(t.date));
    const hrvBasis = mittelUndSd(basis.map((t) => t.hrv).filter((x): x is number => x != null && x > 0));
    const ausserhalb = (t: ErholungMesstag | undefined): boolean | null => {
      if (!t) return null;
      if (t.hrv != null && t.hrv > 0) return hrvBasis ? t.hrv < hrvBasis.mittel - BAND_SD * hrvBasis.sd : null;
      if (t.ruhepuls == null || t.ruhepuls <= 0) return null;
      const rp = mittelUndSd(
        basis.filter((b) => b.ruhepuls != null && b.ruhepuls > 0 && gleicheRhrMethode(b.ruhepulsMethode, t.ruhepulsMethode)).map((b) => b.ruhepuls as number),
      );
      return rp ? t.ruhepuls > rp.mittel + BAND_SD * rp.sd : null;
    };
    if (ausserhalb(jeTag.get(morgen)) == null) continue;
    let tage = 0;
    for (let i = 1; i <= MAX_NACHLAUF_TAGE; i++) {
      const tag = plus(d, i);
      if (tag > a.heute) break;
      // Der Morgen nach dem naechsten harten Tag gehoert zu dessen Reaktion.
      if (i >= 2 && hart.has(plus(d, i - 1))) break;
      if (ausserhalb(jeTag.get(tag)) !== true) break;
      tage = i;
    }
    const hrvMorgen = jeTag.get(morgen)?.hrv;
    const hrvAbfallProzent = hrvBasis && hrvMorgen != null && hrvMorgen > 0 ? ((hrvBasis.mittel - hrvMorgen) / hrvBasis.mittel) * 100 : null;
    out.push({ datum: d, tageBisZurueck: tage, hrvAbfallProzent });
  }
  return out;
}

/** Die Stufe aus den Faellen — null ohne genug Faelle. */
export function erholungAus(a: {
  tage: readonly ErholungMesstag[];
  harteTage: readonly string[];
  heute: string;
  /** Der gespeicherte Stand: wer langsam war, bleibt es bis zu einem Median von hoechstens 1 Morgen. */
  vorher?: ErholungEintrag | null;
}): ErholungEintrag | null {
  const faelle = erholungsFaelle(a);
  if (faelle.length < MIN_FAELLE) return null;
  const tageBisZurueck = median(faelle.map((f) => f.tageBisZurueck));
  const abfaelle = faelle.map((f) => f.hrvAbfallProzent).filter((x): x is number => x != null);
  const hrvAbfallProzent = abfaelle.length > 0 ? Math.round(median(abfaelle) * 10) / 10 : null;
  const warLangsam = a.vorher?.stufe === "niedrig";
  const stufe: ErholungEintrag["stufe"] =
    tageBisZurueck >= LANGSAM_AB_TAGEN || (warLangsam && tageBisZurueck > LANGSAM_AB_TAGEN - 1)
      ? "niedrig"
      : tageBisZurueck === 0 && (hrvAbfallProzent == null || hrvAbfallProzent <= 3)
        ? "hoch"
        : "normal";
  return { stufe, faelle: faelle.length, tageBisZurueck, hrvAbfallProzent, am: a.heute };
}

/** Garmins Trainingseffekt, ab dem eine Aufzeichnung als harter Tag zaehlt (Firstbeat-Skala 0–5). */
export const ANAEROB_HART_AB = 2;
export const AEROB_HART_AB = 4;

export type ErholungAufzeichnung = { date: string; durationMin: number | null; teAnaerob: number | null; teAerob: number | null; type?: string | null; title?: string | null };

/**
 * Die harten Tage: was aufgezeichnet hart war (Garmins Trainingseffekt: anaerob ab 2 oder aerob
 * ab 4 — Intervalle und Schwelle), dazu geplante harte Einheiten (Schwelle, HIT, Wettkampf) und
 * Wettkaempfe an einem Tag mit Aufzeichnung ab 20 Minuten. Was geplant, aber nicht aufgezeichnet
 * ist, zaehlt nicht: ob es stattfand, weiss der Code nicht. Eine Runde Golf belegt es nicht (R-161).
 */
export function harteTageAus(a: {
  aufzeichnungen: readonly ErholungAufzeichnung[];
  vergangen: readonly { date: string; title: string; sessionTyp?: string | null; outcome?: string | null }[];
  wettkaempfe: readonly string[];
}): string[] {
  const aktiv = new Set(a.aufzeichnungen.filter((x) => (x.durationMin ?? 0) >= 20 && !istGolf(x)).map((x) => x.date));
  const hart = new Set<string>();
  for (const x of a.aufzeichnungen) {
    if ((x.teAnaerob ?? 0) >= ANAEROB_HART_AB || (x.teAerob ?? 0) >= AEROB_HART_AB) hart.add(x.date);
  }
  for (const z of a.vergangen) {
    if (z.outcome === "ausgefallen" || !aktiv.has(z.date)) continue;
    if (z.sessionTyp === "hit" || z.sessionTyp === "schwelle" || z.sessionTyp === "wettkampf") hart.add(z.date);
  }
  for (const d of a.wettkaempfe) if (aktiv.has(d)) hart.add(d);
  return [...hart].sort();
}

/** Der gespeicherte Stand, wenn er noch gilt (hoechstens 14 Tage alt). */
export function erholungWirksam(e: ErholungEintrag | null | undefined, heute: string): ErholungEintrag | null {
  if (!e || !e.am) return null;
  const alter = tageZwischen(e.am, heute);
  return alter >= 0 && alter <= GUELTIG_TAGE ? e : null;
}

/** Gelten bei dieser Sportart Grenzen aus der Erholung? Dieselben Sportarten wie die der Masters. */
export function erholungSetztGrenzen(sport: Sport | string | null | undefined): boolean {
  return sport != null && R83_SPORTARTEN.has(sport as Sport);
}

/** Erholt er langsam? Dann gelten die Grenzen der Masters (2 harte Tage, 72 h) — nur, wo sie gelten. */
export function erholtLangsam(e: ErholungEintrag | null | undefined, heute: string, sport: Sport | string | null | undefined): boolean {
  return erholungSetztGrenzen(sport) && erholungWirksam(e, heute)?.stufe === "niedrig";
}

/** Die Zeile im Athletenblock — nur mit einer Stufe. */
export function erholungZeile(e: ErholungEintrag | null | undefined, heute: string, sport: Sport | string | null | undefined): string | null {
  const w = erholungWirksam(e, heute);
  if (!w) return null;
  const morgen = w.tageBisZurueck === 1 ? "1 Morgen" : `${w.tageBisZurueck} Morgen`;
  const abfall = w.hrvAbfallProzent != null ? `, am Morgen danach im Median ${w.hrvAbfallProzent} % unter der Basis` : "";
  const basis = `Erholung nach harten Tagen (gelernt aus ${w.faelle} Fällen): die HRV liegt danach im Median ${morgen} unter dem eigenen Band${abfall}.`;
  if (w.stufe === "niedrig") {
    return erholungSetztGrenzen(sport)
      ? `${basis} Langsam: höchstens 2 harte Tage je Woche mit 72 h Abstand, wie ab 45.`
      : `${basis} Langsam — die festen Termine bleiben die harten Tage, was dazwischen liegt, locker.`;
  }
  if (w.stufe === "hoch") return `${basis} Schnell — das ändert nichts an der Zahl der harten Tage.`;
  return `${basis} Im üblichen Rahmen.`;
}
