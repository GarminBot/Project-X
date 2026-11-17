// Ein Fahrtag haengt an Bedingungen, die der Athlet nicht in der Hand hat (Fynns Delta vom
// 14.11.2026, «äussere Bedingungen»; die Nummer kommt mit dem Register).
//
// Strecke, Wetter, Motorrad, Transport: faellt ein Fahrtag kurzfristig aus, blieb bisher ein
// lockerer Lauf oder gar nichts. Regel: jeder Fahrtag hat einen vorab benannten Ersatz («Plan B»)
// mit gleichem Reizcharakter — Intervalle mit Oberkoerperanteil (Ruder- oder Ski-Ergometer) oder
// auf dem Rad, dazu Griff- und Haltearbeit —, nie nur einen lockeren Lauf. Technik laesst sich
// nicht ersetzen und kommt beim naechsten Fahrtag zuerst. Und zwei Tage vor jedem Fahrtag fragt
// der Coach nach, ob er stattfindet: dann wandert der Reiz bei einer Absage frueh genug ins Rad.
//
// Hier die reinen Teile: der Auftrag an den Neuaufbau, der Befund fuer den Coach und die
// Rueckfrage mit festem Text. Gesendet wird sie aus dem Planlauf (lib/fahrtagFragePflege.ts).

import { istFahrtagTitel } from "./rennserie";
import { shiftIsoDate, weekdayShortZurich } from "./time";

/** Der Auftrag am Kontextende des Neuaufbaus — nur fuer MX. */
export const MX_PLAN_B_AUFTRAG =
  "\n\nPLAN B JE FAHRTAG: Jeder Fahrtag endet im detail mit «Plan B: …» — der Ersatz, falls Strecke, Wetter, Motorrad oder Transport ausfallen. " +
  "Gleicher Reizcharakter: Intervalle mit Oberkoerperanteil auf dem Ruder- oder Ski-Ergometer oder Intervalle auf dem Rad, dazu Griff- und Haltearbeit; " +
  "nie nur ein lockerer Lauf. Technik laesst sich nicht ersetzen: sie kommt beim naechsten Fahrtag zuerst.";

const kurz = (iso: string) => `${weekdayShortZurich(iso)} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

export type FahrtagZeile = { date: string; title: string; detail?: string | null; outcome?: string | null };

const PLAN_B = /plan\s*-?\s*b\b/i;

/** Fahrtage ab `ab` ohne «Plan B» im detail — ein Befund fuer den Coach (auf /plan nicht sichtbar). */
export function fahrtageOhnePlanB(zeilen: readonly FahrtagZeile[], ab: string): { datum: string; text: string }[] {
  return zeilen
    .filter((z) => z.date >= ab && z.outcome !== "ausgefallen" && istFahrtagTitel(z.title) && !PLAN_B.test(`${z.title} ${z.detail ?? ""}`))
    .map((z) => ({
      datum: z.date,
      text: `${kurz(z.date)} «${z.title}»: kein Plan B — falls Strecke, Wetter oder Motorrad ausfallen, steht vorab ein Ersatz mit gleichem Reizcharakter da (Ergometer- oder Rad-Intervalle mit Griffarbeit), nie nur ein lockerer Lauf.`,
    }));
}

// ── Die Rueckfrage zwei Tage vorher ────────────────────────────────────────

export const FAHRTAG_FRAGE_KIND = "fahrtag-frage";
/** So viele Tage vor dem Fahrtag kommt die Frage («spaetestens 48 h vorher»). */
export const FAHRTAG_FRAGE_TAGE_VORHER = 2;
export const FAHRTAG_FRAGE_ANTWORTEN = ["Klappt", "Klappt nicht"] as const;

/** Der Fahrtag, nach dem heute gefragt wird — der in genau zwei Tagen, sonst null. */
export function fahrtagFuerFrage(zeilen: readonly FahrtagZeile[], heute: string): FahrtagZeile | null {
  const ziel = shiftIsoDate(heute, FAHRTAG_FRAGE_TAGE_VORHER);
  return zeilen.find((z) => z.date === ziel && z.outcome !== "ausgefallen" && istFahrtagTitel(z.title)) ?? null;
}

/** Der Plan B aus dem detail eines Fahrtags, wenn er dort steht. */
export function planBAus(detail: string | null | undefined): string | null {
  const m = /plan\s*-?\s*b\s*:\s*([^\n]+)/i.exec(detail ?? "");
  return m ? m[1].trim().replace(/\s*[.;]\s*$/, "") : null;
}

/**
 * Welcher Fahrtag gefragt wurde, steht als Marker in der gespeicherten Frage. Setzt nur der Code;
 * die Anzeige nimmt ihn heraus (RE_RESTMARKER), fuer das Modell ohneCodeMarker. Die Antwort
 * «Klappt»/«Klappt nicht» liest lib/fahrtagAntwort.ts daran.
 */
export const fahrtagMarker = (datum: string) => `[[fahrtag-frage: ${datum}]]`;

export function fahrtagMarkerDatum(inhalt: string | null | undefined): string | null {
  const m = /\[\[\s*fahrtag-frage\s*:\s*(\d{4}-\d{2}-\d{2})\s*\]\]/i.exec(inhalt ?? "");
  return m ? m[1] : null;
}

/** Die Rueckfrage, fest formuliert, mit zwei Antwort-Knoepfen. */
export function fahrtagFrageText(z: FahrtagZeile): string {
  const planB = planBAus(z.detail);
  return (
    `Am ${kurz(z.date)} steht ein Fahrtag im Plan («${z.title}»). Klappt es mit Strecke, Wetter, Motorrad und Transport? ` +
    (planB
      ? `Wenn nicht, sag es mir jetzt — dann lege ich den Reiz frühzeitig um. Fällt er kurzfristig aus, gilt dein Plan B: ${planB}.`
      : "Wenn nicht, sag es mir jetzt — dann lege ich den Reiz frühzeitig aufs Rad oder aufs Ergometer.") +
    `\n\n${fahrtagMarker(z.date)}\n[[antworten: ${FAHRTAG_FRAGE_ANTWORTEN.join("|")}]]`
  );
}
