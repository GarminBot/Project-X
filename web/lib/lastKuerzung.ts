// Was eine Massnahme der Lastpruefung am Plan aendert, und in welcher Reihenfolge (R-128, 25.12.2026).
//
// ── DER ANLASS (R-128, Auftrag «Stabilisierung nach Audit») ─────────────────
// Schlug die Ueberlastungs-Pruefung an, stand die Massnahme als Bitte im Kontext: 10–20 % weniger
// Umfang UND die naechste harte Einheit eine Stufe tiefer. Umgesetzt hat sie das Modell, je nach
// Nachricht anders, und an jedem Tag wieder, solange die Werte auffaellig blieben: im Audit sank die
// Qualitaet Tag fuer Tag, waehrend der Umfang stehen blieb.
//
// Jetzt rechnet der Code, einmal fuer sieben Tage:
//   1. UMFANG: lockere Einheiten werden kuerzer, dann die lange. Keine faellt weg. Ziel sind 15 %
//      weniger; ab 10 % reicht es, und es passiert nichts weiter.
//   2. DICHTE, nur wenn das nicht reicht: die naechste harte Einheit liegt einen Tag spaeter, sonst zwei.
//   3. INTENSITAET, zuletzt: sie hat eine Wiederholung weniger. Nie «locker statt hart»: der
//      Mindestreiz (Stufe 3) geht vor der Last (Stufe 4).
//
// ── WOMIT VERGLICHEN WIRD ───────────────────────────────────────────────────
// Mit dem Groesseren von zwei: was fuer diese Tage geplant ist, und was an denselben Wochentagen
// davor trainiert wurde. Liegt der Plan schon tiefer (Entlastungswoche, Taper, die Rueckkehr nach
// einem vollen Wochenende), kuerzt niemand ein zweites Mal.
//
// Dieselbe Rechnung zweimal: im Planlauf auf dem gespeicherten Plan (lib/lastpruefungAblauf.ts) und im
// Netz auf dem neuen, wenn eine Planung in die sieben Tage faellt (lib/wochenvertragNetz.ts). Rein.

import { eineWiederholungWeniger, KUERZE_SCHRITT_MIN, nimmUmfang } from "./kuerzen";
import type { Kuerzung } from "./lastJeSportart";
import type { PlanOperation } from "./planAenderung";
import { STARTWERTE } from "./startwerte";
import { shiftIsoDate, wochenMontag } from "./time";
import { minutenVonZeile, type UmfangPlanZeile } from "./wochenumfang";

const L = STARTWERTE.lastpruefung;

export type KuerzZeile = UmfangPlanZeile & { detail: string; slot?: string | null; arbeitMin?: number | null };

export type KuerzRahmen<T> = {
  /** Die Tage, die sich aendern duerfen: der erste und der letzte. */
  von: string;
  bis: string;
  /** Trainierte Minuten je Tag (lib/wochenumfang.ts vergangeneMinutenJeTag). */
  gemachtProTag: ReadonlyMap<string, number>;
  /** Vereinbartes, Termine, Verabredungen. */
  istFest: (z: T) => boolean;
  /** Trainingslager, Rennserie, Krankheit: dort gilt eine eigene Regel. */
  ausgenommenAm?: (montag: string) => boolean;
};

/** "leer": in diesen Tagen steht nichts. "schonWeniger": der Plan liegt tief genug. "zuWenig": aus dem Umfang war nicht genug zu holen. */
export type UmfangLage = "leer" | "schonWeniger" | "reicht" | "zuWenig";

const istOffen = (z: KuerzZeile) => z.sessionTyp !== "ruhe" && z.outcome == null;
const istHart = (z: UmfangPlanZeile) => z.sessionTyp === "hit" || z.sessionTyp === "schwelle";
const darf = <T extends KuerzZeile>(z: T, k: KuerzRahmen<T>) => z.date >= k.von && z.date <= k.bis && istOffen(z) && k.ausgenommenAm?.(wochenMontag(z.date)) !== true;

/** Schritt 1. `lage` sagt, ob der Umfang gereicht hat. */
export function kuerzeUmfang<T extends KuerzZeile>(zeilen: readonly T[], k: KuerzRahmen<T>): { zeilen: T[]; gekuerzt: Kuerzung[]; minuten: number; lage: UmfangLage } {
  const im = zeilen.filter((z) => darf(z, k));
  if (im.length === 0) return { zeilen: [...zeilen], gekuerzt: [], minuten: 0, lage: "leer" };
  const geplant = im.reduce((s, z) => s + minutenVonZeile(z), 0);
  // Eine Einheit ohne Dauer macht die Summe zu klein: dann laesst sich nicht sagen, der Plan liege schon tiefer.
  const alleBekannt = im.every((z) => minutenVonZeile(z) > 0 || z.sessionTyp === "fix" || z.sessionTyp === "wettkampf");
  // Auch der Wochentag eines Ruhetags zaehlt davor, aber keiner, fuer den noch gar nichts geplant ist.
  const tage = [...new Set(zeilen.map((z) => z.date))].filter((d) => d >= k.von && d <= k.bis && k.ausgenommenAm?.(wochenMontag(d)) !== true);
  const davor = tage.reduce((s, d) => s + (k.gemachtProTag.get(shiftIsoDate(d, -7)) ?? 0), 0);
  const bezug = alleBekannt ? Math.max(geplant, davor) : geplant;
  const reicht = (minuten: number) => minuten <= bezug * (1 - L.reichtAbAnteil);
  if (alleBekannt && reicht(geplant)) return { zeilen: [...zeilen], gekuerzt: [], minuten: 0, lage: "schonWeniger" };

  const locker = zeilen.map((z, i) => ({ z, i })).filter(({ z }) => z.sessionTyp === "z1z2" && istOffen(z));
  const lange = new Set(
    [...new Set(locker.map(({ z }) => wochenMontag(z.date)))].flatMap((montag) => {
      const woche = locker.filter(({ z }) => wochenMontag(z.date) === montag);
      return woche.length > 1 ? [woche.reduce((a, b) => ((b.z.durationMin ?? 0) > (a.z.durationMin ?? 0) ? b : a)).i] : [];
    }),
  );
  const kandidaten = locker.filter(({ z }) => darf(z, k) && !k.istFest(z) && z.pinned !== true && z.fest !== true).map(({ i }) => i);
  const r = nimmUmfang(zeilen, kandidaten, lange, geplant - bezug * (1 - L.umfangWenigerAnteil));
  return {
    zeilen: r.zeilen,
    gekuerzt: [...r.gekuerzt].map(([i, von]) => ({ datum: zeilen[i].date, titel: zeilen[i].title, von, auf: r.zeilen[i].durationMin ?? 0 })),
    minuten: r.minuten,
    lage: reicht(geplant - r.minuten) ? "reicht" : "zuWenig",
  };
}

/**
 * Nimmt eine Aenderung in den Tagen der Massnahme noch einmal Last heraus? Weniger Minuten, weniger
 * harte Einheiten oder weniger Trainings als vorher. Verschoben, getauscht oder gleich lang ersetzt
 * zaehlt nicht. Nennt die neue Fassung keine Dauer, entscheiden die Zahl der Einheiten und der harten.
 */
export function nimmtNochmalsHeraus(vorher: readonly UmfangPlanZeile[], nachher: readonly UmfangPlanZeile[], von: string, bis: string): boolean {
  const zaehle = (zeilen: readonly UmfangPlanZeile[]) => {
    const im = zeilen.filter((z) => z.date >= von && z.date <= bis && z.sessionTyp !== "ruhe" && z.outcome == null);
    return { minuten: im.reduce((s, z) => s + minutenVonZeile(z), 0), ohneDauer: im.filter((z) => minutenVonZeile(z) === 0).length, harte: im.filter(istHart).length, einheiten: im.length };
  };
  const [a, b] = [zaehle(vorher), zaehle(nachher)];
  return b.harte < a.harte || b.einheiten < a.einheiten || (b.ohneDauer <= a.ohneDauer && a.minuten - b.minuten >= KUERZE_SCHRITT_MIN);
}

const beweglich = <T extends KuerzZeile>(z: T, k: KuerzRahmen<T>) => !k.istFest(z) && z.pinned !== true && z.fest !== true && z.sessionTyp !== "fix" && z.sessionTyp !== "wettkampf" && z.outcome == null;

/** Die naechste harte Einheit, die sich aendern darf. */
function naechsteHarte<T extends KuerzZeile>(zeilen: readonly T[], k: KuerzRahmen<T>): T[] {
  return zeilen.filter((z) => darf(z, k) && istHart(z) && beweglich(z, k)).sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Schritt 2: die Tausche, die die naechste harte Einheit spaeter legen, der kleinste zuerst. Sie tauscht
 * den Tag mit dem, was dort steht, und nur in derselben Woche: in der naechsten plant die Wochenplanung
 * neu, und die Einheit waere verloren. Ob ein Tausch etwas anderes bricht (Abstand harter Tage, feste
 * Regeln), prueft der Aufrufer auf dem ganzen Plan.
 */
export function spaeterVersuche<T extends KuerzZeile>(zeilen: readonly T[], k: KuerzRahmen<T>): { zeile: T; op: PlanOperation }[] {
  const [zeile] = naechsteHarte(zeilen, k);
  if (!zeile) return [];
  const amTag = (d: string) => zeilen.filter((z) => z.date === d);
  if (!amTag(zeile.date).every((z) => beweglich(z, k))) return [];
  return Array.from({ length: L.spaeterHoechstensTage }, (_, i) => shiftIsoDate(zeile.date, i + 1))
    .filter((ziel) => ziel <= k.bis && wochenMontag(ziel) === wochenMontag(zeile.date))
    .filter((ziel) => amTag(ziel).length > 0 && amTag(ziel).every((z) => beweglich(z, k) && !istHart(z)))
    .map((ziel) => ({ zeile, op: { action: "swap", date: zeile.date, toDate: ziel, vereinbart: false } }));
}

/** Schritt 3: die naechste harte Einheit, deren Text eine Wiederholung weniger sicher mitmacht. */
export function eineWenigerIn<T extends KuerzZeile>(zeilen: readonly T[], k: KuerzRahmen<T>): { zeile: T; neu: T } | null {
  for (const zeile of naechsteHarte(zeilen, k)) {
    const neu = eineWiederholungWeniger(zeile);
    if (neu) return { zeile, neu };
  }
  return null;
}
