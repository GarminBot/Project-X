// Der Langzeitwert fuer Ruhepuls und HRV (R-129, Auftrag «Stabilisierung nach Audit», 22.12.2026).
//
// WARUM: die Norm der letzten 60 Tage (lib/overload.ts) wandert mit. Steigt der Ruhepuls ueber zehn
// Wochen um fuenf Schlaege, steigt sie mit, und an keinem Morgen faellt etwas auf. Der Bezug hier
// bleibt stehen: der beste Vier-Wochen-Schnitt des letzten halben Jahres.
//
// WAS DARAUS FOLGT: genau eine Nachricht je Anlass, mit der Frage nach Krankheit, Schlaf und Essen.
// Kein Urteil ueber einen Tag und keine Aenderung am Plan, dafuer gibt es die Lastpruefung. Ein neuer
// Anlass beginnt erst, wenn beide Werte zur Haelfte zurueck sind — oder nach einem halben Jahr, wenn
// der alte Bestwert aus dem Vergleich gefallen ist.
//
// Rein, ohne Datenbank. Geladen, gemeldet und gespeichert wird in lib/langzeitPflege.ts.

import type { LangzeitEintrag, LangzeitWert } from "@/db/schema";
import { STARTWERTE } from "./startwerte";
import { tageZwischenIso } from "./time";

const L = STARTWERTE.langzeitBasis;

/** Die Zeile in sent_notifications: gesetzt beim Melden, zurueckgenommen, sobald der Anlass vorbei ist. */
export const LANGZEIT_MELDUNG = { kind: "langzeit-basis", dedupKey: "aktiv" } as const;

export type LangzeitTag = { date: string; restingHr: number | null; hrv: number | null };
export type LangzeitWerte = Pick<LangzeitEintrag, "ruhepuls" | "hrv">;

/** Verglichen wird in Zehnteln: so stimmt das Urteil mit dem ueberein, was gespeichert ist. */
const zehntel = (x: number): number => Math.round(x * 10);

function wertAus(tage: readonly LangzeitTag[], feld: "restingHr" | "hrv", heute: string): LangzeitWert | null {
  const jeTag: (number | null)[] = Array.from({ length: L.rueckblickTage }, () => null);
  for (const t of tage) {
    const vor = tageZwischenIso(t.date, heute);
    if (vor >= 0 && t[feld]) jeTag[vor] = t[feld];
  }
  const schnitt = (ab: number): number | null => {
    const w = jeTag.slice(ab, ab + L.fensterTage).filter((v): v is number => v != null);
    return w.length >= L.mindestWerte ? w.reduce((a, b) => a + b, 0) / w.length : null;
  };
  const jetzt = schnitt(0);
  if (jetzt == null) return null;
  // Nur Fenster VOR den letzten vier Wochen: sonst vergliche sich der Schnitt teilweise mit sich selbst.
  let basis: number | null = null;
  for (let ab = L.fensterTage; ab + L.fensterTage <= L.rueckblickTage; ab++) {
    const s = schnitt(ab);
    if (s != null && (basis == null || (feld === "hrv" ? s > basis : s < basis))) basis = s;
  }
  return basis == null ? null : { jetzt: zehntel(jetzt) / 10, basis: zehntel(basis) / 10 };
}

/**
 * Beide Werte gegen ihren besten Vier-Wochen-Schnitt; null, wo die Tage nicht reichen.
 * `tage` aus getErholungsTage: dort traegt eine Reihe nur Werte aus einer Quelle und einer Messart.
 */
export function langzeitAus(tage: readonly LangzeitTag[], heute: string): LangzeitWerte {
  return { ruhepuls: wertAus(tage, "restingHr", heute), hrv: wertAus(tage, "hrv", heute) };
}

const ruhepulsHoch = (w: LangzeitWert | null, anteil = 1): boolean => w != null && zehntel(w.jetzt) - zehntel(w.basis) >= 10 * L.ruhepulsSchlaege * anteil;
const hrvTief = (w: LangzeitWert | null, anteil = 1): boolean => w != null && zehntel(w.basis) - zehntel(w.jetzt) >= (zehntel(w.basis) * L.hrvProzent * anteil) / 100;

/** Nur, was weit genug vom besten Schnitt weg ist; null, wenn nichts es ist. */
export function auffaelligeWerte(w: LangzeitWerte): LangzeitWerte | null {
  const ruhepuls = ruhepulsHoch(w.ruhepuls) ? w.ruhepuls : null;
  const hrv = hrvTief(w.hrv) ? w.hrv : null;
  return ruhepuls || hrv ? { ruhepuls, hrv } : null;
}

export function anlassVorbei(w: LangzeitWerte, gemeldet: NonNullable<LangzeitEintrag["gemeldet"]>, heute: string): boolean {
  if (tageZwischenIso(gemeldet.am, heute) >= L.rueckblickTage) return true;
  // Was den Anlass gab und jetzt fehlt (Uhr nicht getragen), ist unbekannt, nicht zurueck.
  if ((gemeldet.ruhepuls && !w.ruhepuls) || (gemeldet.hrv && !w.hrv)) return false;
  return !ruhepulsHoch(w.ruhepuls, 0.5) && !hrvTief(w.hrv, 0.5);
}

const ganz = (n: number): number => Math.round(n);

/** Die Nachricht an ihn. `w` nur mit dem, was auffaellt (auffaelligeWerte). */
export function langzeitMeldungText(w: LangzeitWerte): string {
  const { ruhepuls: r, hrv: h } = w;
  const was = r && h ? "Dein Ruhepuls ist höher und deine HRV tiefer" : r ? "Dein Ruhepuls ist höher" : "Deine HRV ist tiefer";
  const eins = r ?? h;
  const zahlen =
    r && h
      ? `Ruhepuls: im Schnitt der letzten vier Wochen ${ganz(r.jetzt)}, in deinen besten vier Wochen des letzten halben Jahres ${ganz(r.basis)}. HRV: ${ganz(h.jetzt)} gegen ${ganz(h.basis)}.`
      : `Im Schnitt der letzten vier Wochen waren es ${ganz(eins!.jetzt)}, in deinen besten vier Wochen des letzten halben Jahres ${ganz(eins!.basis)}.`;
  return `Mir ist etwas aufgefallen: ${was} als in deiner besten Zeit. ${zahlen} Am Plan ändere ich deswegen nichts. Warst du zuletzt krank, schläfst du schlechter, oder isst du weniger als sonst?`;
}

/**
 * Fuer den Coach, solange der Anlass laeuft: was er schon gesagt hat, damit er es nicht wiederholt.
 * Vorher steht hier nichts, denn die Nachricht schickt der Code und nicht das Modell.
 */
export function langzeitZeile(e: LangzeitEintrag | null | undefined): string {
  const g = e?.gemeldet;
  if (!g) return "";
  const teil = (name: string, w: LangzeitWert) => `${name} ${ganz(w.jetzt)} im Schnitt der letzten vier Wochen gegen ${ganz(w.basis)} in seinen besten vier Wochen des letzten halben Jahres`;
  const teile = [g.ruhepuls ? teil("Ruhepuls", e.ruhepuls ?? g.ruhepuls) : null, g.hrv ? teil("HRV", e.hrv ?? g.hrv) : null].filter(Boolean);
  return (
    `Langzeitwert: ${teile.join("; ")}. Darauf hast du ihn am ${g.am} angesprochen und nach Krankheit, Schlaf und Essen gefragt: ` +
    "nicht von dir aus wiederholen. Antwortet er darauf, gehst du darauf ein: was er nennt, kann der Grund sein, sicher weisst du es nicht. " +
    "Also keine Entwarnung («da steckt nichts dahinter», «keine Krankheit»). Am Plan aendert dieser Wert nichts."
  );
}

/** Der Satz unter der Kurve auf der Analyse-Seite: dieselben Zahlen wie in der Nachricht. */
export function langzeitSatz(w: LangzeitWert | null | undefined, einheit: string): string {
  if (!w) return "";
  return `Im Schnitt der letzten vier Wochen ${ganz(w.jetzt)} ${einheit}, in deinen besten vier Wochen des halben Jahres davor ${ganz(w.basis)} ${einheit}.`;
}
