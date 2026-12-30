// Gezaehlt, nicht erzaehlt (R-153, 23.12.2026).
//
// Der Coach schrieb einem Athleten "12 Tage in Folge", in den Aufzeichnungen waren es deutlich
// weniger. Die Zahl hatte das Modell aus der Liste der Einheiten selbst gezaehlt. Jetzt zaehlt der
// Code: das Ergebnis steht im Kontext (lib/coach.ts), und was die Antwort behauptet, wird dagegen
// gelesen (lib/engines/einheitAussage.ts). Rein, ohne Datenbank.

import { istGolf } from "./lastfrei";
import { STARTWERTE } from "./startwerte";
import { shiftIsoDate, weekdayShortZurich } from "./time";

export type GezaehlteEinheit = { date: string; durationMin?: number | null; type?: string | null; title?: string | null };

const tagText = (iso: string): string => `${weekdayShortZurich(iso)} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

/** Die Tage mit mindestens einer Einheit. Eine Aufzeichnung unter zwei Minuten ist keine (R-153), eine Runde Golf auch nicht (R-161). */
export function trainingsTage(einheiten: readonly GezaehlteEinheit[]): Set<string> {
  return new Set(einheiten.filter((e) => (e.durationMin ?? 0) >= STARTWERTE.auswertung.mindestMin && !istGolf(e)).map((e) => e.date));
}

export type Trainingsserie = {
  /** Trainingstage hintereinander, bis heute oder bis gestern. */
  tage: number;
  von: string | null;
  bis: string | null;
  letzterFreierTag: string;
};

/** Wer heute noch nicht trainiert hat, dessen Serie reicht bis gestern. */
export function trainingsserie(tage: ReadonlySet<string>, heute: string): Trainingsserie {
  const bis = tage.has(heute) ? heute : shiftIsoDate(heute, -1);
  let n = 0;
  while (tage.has(shiftIsoDate(bis, -n))) n++;
  const frei = shiftIsoDate(bis, -n);
  return n === 0 ? { tage: 0, von: null, bis: null, letzterFreierTag: bis } : { tage: n, von: shiftIsoDate(bis, 1 - n), bis, letzterFreierTag: frei };
}

/** Die laengste Serie, die an einem der letzten `spielraum` Tage noch lief. */
export function laengsteSerie(tage: ReadonlySet<string>, heute: string, spielraum: number): Trainingsserie {
  let beste = trainingsserie(tage, heute);
  for (let i = 1; i <= spielraum; i++) {
    const s = trainingsserie(tage, shiftIsoDate(heute, -i));
    if (s.tage > beste.tage) beste = s;
  }
  return beste;
}

export const serieInWorten = (s: Trainingsserie): string =>
  s.tage === 0 || !s.von || !s.bis
    ? "keine laufende Serie"
    : s.tage === 1
      ? `1 Trainingstag (${tagText(s.von)})`
      : `${s.tage} Trainingstage in Folge (${tagText(s.von)} bis ${tagText(s.bis)})`;

/** Die Zeile unter den letzten Trainings. null ohne Einheiten. */
export function trainingsserieZeile(einheiten: readonly GezaehlteEinheit[], heute: string): string | null {
  const tage = trainingsTage(einheiten);
  if (tage.size === 0) return null;
  const s = trainingsserie(tage, heute);
  const seit = (n: number): number => [...tage].filter((t) => t <= heute && t > shiftIsoDate(heute, -n)).length;
  return `Gezaehlt aus den Aufzeichnungen: ${serieInWorten(s)}, letzter Tag ohne Einheit ${tagText(s.letzterFreierTag)}; Trainingstage in den letzten 7 Tagen: ${seit(7)}, in den letzten 14: ${seit(14)}.`;
}

export type Nachtwerte = { date: string; sleepHours?: number | null; restingHr?: number | null; hrv?: number | null };

/** Unter einer halben Einheit ist die Abweichung Rauschen — dieselbe Grenze wie bei den Morgenzahlen. */
const RAUSCHEN = 0.5;
const NORM_TAGE = 30;
const NORM_MIN = 5;

/**
 * Wie viele Naechte Schlaf, Ruhepuls und HRV schon auf derselben Seite der Norm liegen. Genannt wird
 * erst ab zwei Naechten: vorher ist es keine Serie. Fehlt eine Nacht, endet sie dort.
 */
export function naechteInFolgeZeile(tage: readonly Nachtwerte[], heute: string): string | null {
  const je = new Map(tage.map((t) => [t.date, t]));
  const teile = (
    [
      ["Schlaf", "sleepHours", " h", 1],
      ["Ruhepuls", "restingHr", "", 0],
      ["HRV", "hrv", "", 0],
    ] as const
  ).flatMap(([name, feld, einheit, stellen]) => {
    const wert = (iso: string): number | null => je.get(iso)?.[feld] ?? null;
    const bis = wert(heute) != null ? heute : shiftIsoDate(heute, -1);
    const vorher = Array.from({ length: NORM_TAGE }, (_, i) => wert(shiftIsoDate(heute, -1 - i))).filter((v): v is number => v != null);
    const letzter = wert(bis);
    if (letzter == null || vorher.length < NORM_MIN) return [];
    const norm = vorher.reduce((a, b) => a + b, 0) / vorher.length;
    const seite = (v: number | null): number => (v == null || Math.abs(v - norm) < RAUSCHEN ? 0 : Math.sign(v - norm));
    const richtung = seite(letzter);
    if (richtung === 0) return [];
    let n = 0;
    while (seite(wert(shiftIsoDate(bis, -n))) === richtung) n++;
    return n >= 2 ? [`${name} ${n} Naechte ${richtung > 0 ? "ueber" : "unter"} der Norm ${norm.toFixed(stellen)}${einheit}`] : [];
  });
  return teile.length > 0 ? `Gezaehlt in Folge: ${teile.join(", ")}.` : null;
}
