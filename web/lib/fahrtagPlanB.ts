// Ein Fahrtag haengt an Bedingungen, die der Athlet nicht in der Hand hat (Fynns Delta vom
// 14.11.2026, «äussere Bedingungen»; die Nummer kommt mit dem Register).
//
// Strecke, Wetter, Motorrad, Transport: faellt ein Fahrtag kurzfristig aus, blieb bisher ein
// lockerer Lauf oder gar nichts. Regel: jeder Fahrtag hat einen vorab benannten Ersatz («Plan B»)
// mit gleichem Reizcharakter — Intervalle mit Oberkoerperanteil (Ruder- oder Ski-Ergometer) oder
// auf dem Rad, dazu Griff- und Haltearbeit —, nie nur einen lockeren Lauf. Technik laesst sich
// nicht ersetzen und kommt beim naechsten Fahrtag zuerst. Und zwei Tage vor einem Fahrtag fragt
// der Coach nach, ob er stattfindet: dann wandert der Reiz bei einer Absage frueh genug ins Rad.
//
// Seit dem 26.12.2026 (Fynn) nur vor dem ersten Tag eines Blocks: vier Fahrtage in einer Woche
// Trainingslager hiessen viermal derselbe Text.
//
// Hier die reinen Teile: der Auftrag an den Neuaufbau, der Befund fuer den Coach und die
// Rueckfrage mit festem Text. Gesendet wird sie aus dem Planlauf (lib/fahrtagFragePflege.ts).

import { istFahrtagTitel } from "./rennserie";
import { STARTWERTE } from "./startwerte";
import { shiftIsoDate, wochenMontag, weekdayShortZurich } from "./time";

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
/** So weit zurueck braucht die Frage den Plan: Tage vor heute. */
export const FAHRTAG_FRAGE_RUECKBLICK = STARTWERTE.fahrtagFrage.blockTage;

const { pauseTage, blockTage } = STARTWERTE.fahrtagFrage;

export type FahrtagFrage = FahrtagZeile & {
  /** Die weiteren Fahrtage desselben Blocks: nach ihnen fragt niemand mehr einzeln, deshalb nennt sie der Text. */
  weitere: string[];
};

/**
 * Der Fahrtag, nach dem heute gefragt wird: der in genau zwei Tagen, wenn mit ihm ein Block beginnt.
 * Fahrtage mit hoechstens einem Tag dazwischen sind ein Block. Sonst null.
 *
 * Wer schon eine ganze Woche ohne laengere Pause faehrt, haette keinen Blockanfang mehr und wuerde nie
 * wieder gefragt: dann zaehlt der erste Fahrtag der Kalenderwoche.
 *
 * `zeilen` reicht FAHRTAG_FRAGE_RUECKBLICK Tage zurueck; `abgesagt` sind Tage, die er selbst abgesagt hat.
 * Faellt der erste Tag aus, beginnt der Block mit dem naechsten, und nach dem wird gefragt.
 */
export function fahrtagFuerFrage(zeilen: readonly FahrtagZeile[], heute: string, abgesagt: readonly string[] = []): FahrtagFrage | null {
  const ziel = shiftIsoDate(heute, FAHRTAG_FRAGE_TAGE_VORHER);
  const fahrten = zeilen.filter((z) => z.outcome !== "ausgefallen" && istFahrtagTitel(z.title) && !abgesagt.includes(z.date));
  const fahrtag = fahrten.find((z) => z.date === ziel);
  if (!fahrtag) return null;
  const tage = new Set(fahrten.map((z) => z.date));
  /** Der naechste Fahrtag desselben Blocks vor (-1) oder nach (+1) diesem Tag. */
  const nachbar = (tag: string, richtung: 1 | -1): string | null => {
    for (let i = 1; i <= pauseTage + 1; i++) if (tage.has(shiftIsoDate(tag, richtung * i))) return shiftIsoDate(tag, richtung * i);
    return null;
  };
  const vorher = nachbar(ziel, -1);
  if (vorher) {
    let anfang = vorher;
    for (let t: string | null = vorher; t; t = nachbar(t, -1)) anfang = t;
    const laeuftSchonLange = anfang <= shiftIsoDate(ziel, -blockTage);
    if (!laeuftSchonLange || vorher >= wochenMontag(ziel)) return null;
  }
  const weitere: string[] = [];
  for (let t = nachbar(ziel, 1); t && t < shiftIsoDate(ziel, blockTage); t = nachbar(t, 1)) weitere.push(t);
  return { ...fahrtag, weitere };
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

const aufzaehlung = (t: readonly string[]) => (t.length < 2 ? t.join("") : `${t.slice(0, -1).join(", ")} und ${t[t.length - 1]}`);

/**
 * Die Rueckfrage, fest formuliert, mit zwei Antwort-Knoepfen. Sie gilt dem ersten Tag; die weiteren Tage
 * des Blocks stehen dabei, samt dem Satz, dass er sich bei ihnen selbst meldet. Sonst verliesse er sich
 * auf eine Frage, die nicht mehr kommt.
 */
export function fahrtagFrageText(z: FahrtagZeile & { weitere?: readonly string[] }): string {
  const planB = planBAus(z.detail);
  const weitere = z.weitere ?? [];
  return (
    `Am ${kurz(z.date)} steht ein Fahrtag im Plan («${z.title}»)${weitere.length > 0 ? `, danach noch ${aufzaehlung(weitere.map(kurz))}` : ""}`.replace(/\.?$/, ".") +
    ` Klappt es${weitere.length > 0 ? " am ersten Tag" : ""} mit Strecke, Wetter, Motorrad und Transport? ` +
    (planB
      ? `Wenn nicht, sag es mir jetzt — dann lege ich den Reiz frühzeitig um. Fällt er kurzfristig aus, gilt dein Plan B: ${planB}.`
      : "Wenn nicht, sag es mir jetzt — dann lege ich den Reiz frühzeitig aufs Rad oder aufs Ergometer.") +
    (weitere.length > 0 ? ` ${weitere.length === 1 ? "Vor dem zweiten Tag" : "Vor den weiteren Tagen"} frage ich nicht noch einmal: Fällt ${weitere.length === 1 ? "er" : "einer davon"} aus, schreib es mir kurz.` : "") +
    `\n\n${fahrtagMarker(z.date)}\n[[antworten: ${FAHRTAG_FRAGE_ANTWORTEN.join("|")}]]`
  );
}
