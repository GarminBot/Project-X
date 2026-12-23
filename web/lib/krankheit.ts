// Krankheitszeichen aus Apples Symptom-Protokoll und der Koerpertemperatur —
// als Regel gerechnet, damit das Tages-Gate (lib/gating.ts) sie anwenden kann,
// ohne dass das Modell daran denken muss.
//
// Seit dem 31.10.2026 auch aus dem Chat: was der Athlet dem Coach erzaehlt
// ("Husten, Druck auf der Brust, muss beim Gehen Pausen machen"), traegt
// log_health_metric unter denselben Namen in die manuelle Zeile desselben
// Tages, und healthMerge vereinigt die Symptome aller Quellen. Vorher sah die
// Sperre nur Apples Protokoll — Fynn meldete am 26.09. genau das im Chat und
// bekam 20 Minuten spaeter Rad eingetragen, zwei Tage spaeter einen Longrun.
//
// Abschnitt 11.2 des Referenzdokuments: Symptome UNTERHALB des Halses (Fieber,
// Husten, Gliederschmerzen) heissen Trainingsstopp, bis 48 h symptomfrei;
// Symptome OBERHALB (Schnupfen, Halsweh, Kopfschmerzen) erlauben leichtes
// Training, aber keine Intensitaet. Welche Symptome wohin gehoeren, steht in
// lib/healthkit/typen.ts (SYMPTOME_UNTERHALB_HALS / _OBERHALB_HALS) — die
// Einordnung ueber die drei Beispiele des Dokuments hinaus ist unsere.
//
// OFFEN, BIS ER SICH GESUND MELDET (22.12.2026). Bis dahin verfiel ein Symptom
// ohne neuen Eintrag nach zwei bis drei Tagen. Ein Athlet hustete drei Wochen,
// der Coach strich am 19.12. jedes Training bis zur Abklaerung — und drei Tage
// spaeter stand wieder ein langer Lauf im Plan, weil niemand nachgetragen hatte.
// Schweigen heisst nicht gesund: ein Infektzeichen bleibt offen, bis eine
// Entwarnung dasteht (tagesDetail.symptomfrei, log_health_metric), und solange
// fragt der Coach nach. Die 48 h zaehlen ab der Entwarnung.
//
// Importfrei bis auf die Tabellen, ohne Datenbank pruefbar. Wer die Tage nicht
// ohnehin ueber HEALTH_CONTEXT_DAYS geladen hat, nimmt ladeKrankheitsLage
// (lib/krankheitLaden.ts) — mit drei Tagen gerechnet waere alles Offene weg.

import type { TagesDetail } from "@/db/schema";
import { SYMPTOM_NAMEN, SYMPTOME_OBERHALB_HALS, SYMPTOME_UNTERHALB_HALS } from "./healthkit/typen";

/** Ab hier gilt die Koerpertemperatur als Fieber (11.2: Fieber = unterhalb). */
export const FIEBER_AB_C = 38.0;
/** 11.2: "bis 48 h symptomfrei" — zwei volle Kalendertage ohne Symptom. */
export const SYMPTOMFREI_TAGE = 2;
/** So lange gilt ein Infektzeichen ohne Entwarnung als offen — so weit reicht der Kontext (HEALTH_CONTEXT_DAYS). */
export const OFFEN_HOECHSTENS_TAGE = 60;
/**
 * Erst Eintraege ab diesem Tag bleiben offen; aeltere verfallen nach der alten
 * Regel (unterhalb drei Tage, oberhalb heute und gestern).
 *
 * WARUM EIN STICHTAG: vorher konnte niemand eine Entwarnung eintragen. Ohne ihn
 * waeren beim Ausliefern Konten gesperrt, deren Husten oder Erbrechen Wochen her
 * ist und nie abgemeldet werden konnte (Produktion am 22.12.2026: fuenf Konten mit
 * Eintraegen seit Ende Oktober). Der Fall, um den es geht, ist vom 19.12.
 */
export const OFFEN_AB = "2026-12-19";

export type KrankheitsLage = {
  lage: "keine" | "oberhalb" | "unterhalb";
  /** Die beteiligten Symptome mit Stufe und juengstem Tag, neueste zuerst. */
  symptome: string[];
  /** Hoechste beteiligte Temperatur, falls ueber der Fieber-Grenze. */
  fieberC: number | null;
  /** Der juengste Tag mit einem Zeichen der jeweiligen Lage. */
  letzterTag: string | null;
  /**
   * Bei "unterhalb": fruehestens ab diesem Tag wieder trainieren (ISO). Solange die
   * Krankheit offen ist, unter der Annahme "ab heute symptomfrei" — er wandert mit.
   */
  freiAb: string | null;
  /** Seit wann die Krankheit ohne Entwarnung offen ist; null, wenn nichts offen ist. */
  offenSeit: string | null;
  /** Steht fuer heute schon ein Infektzeichen da? Dann wird heute nicht nochmals gefragt. */
  heuteEingetragen: boolean;
  /** Offene Brust-, Atem- oder Herzbeschwerden ohne gemeldete aerztliche Abklaerung. */
  arztOffen: string[];
  /** Fertiger Satz fuer den Kontext; leer bei "keine". */
  text: string;
};

export const UNTERHALB_NAMEN: ReadonlySet<string> = new Set([...SYMPTOME_UNTERHALB_HALS].map((t) => SYMPTOM_NAMEN[t]).filter(Boolean));
export const OBERHALB_NAMEN: ReadonlySet<string> = new Set([...SYMPTOME_OBERHALB_HALS].map((t) => SYMPTOM_NAMEN[t]).filter(Boolean));

/**
 * Die Symptome, die der Coach aus dem Chat eintragen kann — genau die, die die
 * Sperre kennt (unterhalb zuerst). Feste Reihenfolge: die Liste steht im
 * Werkzeug-Schema, und das gehoert zum Prompt-Cache.
 */
export const KRANKHEITS_SYMPTOME: readonly string[] = [...UNTERHALB_NAMEN, ...OBERHALB_NAMEN];

/**
 * Die Tage mit einem Krankheitszeichen — ein Symptom aus der Liste (ober- oder
 * unterhalb des Halses) oder Fieber ab 38 °C. Fuer Rueckblicke ueber Wochen
 * (lib/fundament.ts, Kriterium 3: "ohne Krankheitswarnung danach"); fuer heute gilt
 * krankheitAus mit seinen Regeln. Dieselben Zeichen, dieselben Namen.
 */
export function krankheitsTage(tage: { date: string; tagesDetail?: TagesDetail | null }[]): string[] {
  const out = new Set<string>();
  for (const t of tage) {
    const td = t.tagesDetail;
    if (!td) continue;
    if (td.koerpertempC != null && td.koerpertempC >= FIEBER_AB_C) out.add(t.date);
    for (const name of Object.keys(td.symptome ?? {})) {
      if (UNTERHALB_NAMEN.has(name) || OBERHALB_NAMEN.has(name)) out.add(t.date);
    }
  }
  return [...out].sort();
}

/**
 * Kein Infektzeichen: Kopfschmerzen allein haben meist einen anderen Grund und
 * verfallen wie bisher nach einem Tag, statt offen zu bleiben.
 */
const VERFAELLT_IMMER: ReadonlySet<string> = new Set(["Kopfschmerzen"]);

/** Bei diesen gehoert der Rat dazu, aerztlich abzuklaeren (Herz und Lunge). */
export const ARZT_SYMPTOME: ReadonlySet<string> = new Set([
  "Engegefuehl/Schmerz in der Brust",
  "Atemnot",
  "Herzrasen/-stolpern",
  "Ausgelassener Herzschlag",
]);

/** Gehoert dieses Symptom zur strengeren Regel? (Fuer Rueckmeldungen ausserhalb von krankheitAus.) */
export function istUnterhalbDesHalses(name: string): boolean {
  return UNTERHALB_NAMEN.has(name);
}

const STUFE: Readonly<Record<number, string>> = { 1: "vorhanden", 2: "leicht", 3: "mittel", 4: "stark" };

function shift(iso: string, tage: number): string {
  const [j, m, t] = iso.split("-").map(Number);
  return new Date(Date.UTC(j, m - 1, t + tage)).toISOString().slice(0, 10);
}

/**
 * Offen, aber fuer heute nichts gesagt. Ein Auftrag zu FRAGEN: auf "noch nichts
 * eingetragen" hin schrieb das Chat-Modell den Husten vom 19.12. ungefragt fuer den
 * 22.12. fort (Modellprobe, 22.12.2026). "Im Chat", weil derselbe Kontext auch in den
 * Planlauf und in die Nachricht nach der Einheit geht.
 */
const HEUTE_OFFEN =
  "Wie es heute ist, hat er noch nicht gesagt: im Chat fragst du ihn das kurz in dieser Antwort (ausser er sagt es gerade oder du hast heute schon gefragt). " +
  "Fuer heute wird nur eingetragen, was er heute selbst sagt, nie ein alter Eintrag fortgeschrieben.";

const spaeter = (a: string, b: string): string => (a > b ? a : b);

type Zeichen = { tag: string; name: string; text: string; tempC: number | null; unterhalb: boolean; verfaellt: boolean };

function zeichenAus(tag: string, td: TagesDetail): Zeichen[] {
  const alt = tag < OFFEN_AB;
  const out: Zeichen[] = [];
  const temp = td.koerpertempC;
  if (temp != null && temp >= FIEBER_AB_C) {
    out.push({ tag, name: "Fieber", text: `Fieber ${temp.toFixed(1)} °C (${tag})`, tempC: temp, unterhalb: true, verfaellt: alt });
  }
  for (const [name, stufe] of Object.entries(td.symptome ?? {})) {
    const unterhalb = UNTERHALB_NAMEN.has(name);
    if (!unterhalb && !OBERHALB_NAMEN.has(name)) continue;
    out.push({ tag, name, text: `${name} (${STUFE[stufe] ?? stufe}, ${tag})`, tempC: null, unterhalb, verfaellt: alt || VERFAELLT_IMMER.has(name) });
  }
  return out;
}

/**
 * `tage`: Gesundheitszeilen mit tagesDetail, Reihenfolge beliebig, auch mehrere je
 * Tag. Geprueft werden heute und die letzten OFFEN_HOECHSTENS_TAGE.
 *
 * Eine Entwarnung schliesst alles bis und mit ihrem Tag; ein Symptom an einem
 * spaeteren Tag oeffnet wieder. Meldet er sich am selben Tag erst gesund und dann
 * doch wieder krank, nimmt log_health_metric die Entwarnung zurueck.
 */
export function krankheitAus(tage: { date: string; tagesDetail?: TagesDetail | null }[], heute: string): KrankheitsLage {
  const aeltester = shift(heute, -OFFEN_HOECHSTENS_TAGE);
  const relevant = tage
    .filter((t) => t.tagesDetail != null && t.date >= aeltester && t.date <= heute)
    .sort((a, b) => b.date.localeCompare(a.date));
  const zeichen = relevant.flatMap((t) => zeichenAus(t.date, t.tagesDetail!));
  // Neueste zuerst, wie die Tage.
  const entwarnungen = relevant.filter((t) => t.tagesDetail!.symptomfrei === true).map((t) => t.date);
  const entwarnt = (tag: string) => entwarnungen.length > 0 && entwarnungen[0] >= tag;
  const offen = zeichen.filter((z) => !z.verfaellt && !entwarnt(z.tag));

  // 11.2: zwei volle Tage symptomfrei — ab der ERSTEN Entwarnung nach dem Symptom (eine
  // zweite "immer noch gesund" verlaengert nichts), nie frueher als nach der alten Regel.
  const freiNach = (z: Zeichen): string => {
    const nachSymptom = shift(z.tag, SYMPTOMFREI_TAGE + 1);
    if (z.verfaellt) return nachSymptom;
    return spaeter(nachSymptom, shift(entwarnungen.filter((d) => d >= z.tag).at(-1) ?? heute, SYMPTOMFREI_TAGE));
  };
  const unterhalb = zeichen.filter((z) => z.unterhalb && freiNach(z) > heute);
  // Oberhalb: was offen ist, dazu Verfallendes von heute oder gestern.
  const oberhalb = zeichen.filter((z) => !z.unterhalb && !entwarnt(z.tag) && (!z.verfaellt || z.tag >= shift(heute, -1)));

  const lage = unterhalb.length > 0 ? "unterhalb" : oberhalb.length > 0 ? "oberhalb" : "keine";
  if (lage === "keine") {
    return { lage, symptome: [], fieberC: null, letzterTag: null, freiAb: null, offenSeit: null, heuteEingetragen: false, arztOffen: [], text: "" };
  }

  // Je Symptom nur der juengste Eintrag: ueber Wochen staende derselbe Husten sonst zehnmal da.
  const beteiligt = new Map<string, string>();
  for (const z of zeichen) if ((unterhalb.includes(z) || oberhalb.includes(z)) && !beteiligt.has(z.name)) beteiligt.set(z.name, z.text);
  const symptome = [...beteiligt.values()];
  const temperaturen = unterhalb.map((z) => z.tempC).filter((t): t is number => t != null);
  const offenSeit = offen.at(-1)?.tag ?? null;
  const heuteEingetragen = offen[0]?.tag === heute;

  // Eine gemeldete Abklaerung deckt ab, was bis dahin schon da war. Kommt danach ein
  // anderes dieser Zeichen dazu, gilt der Rat wieder.
  const abgeklaert = relevant.find((t) => t.tagesDetail!.arztAbgeklaert === true)?.date ?? null;
  const arztOffen = [...new Set(offen.map((z) => z.name))].filter(
    (n) => ARZT_SYMPTOME.has(n) && !(abgeklaert && offen.some((z) => z.name === n && z.tag <= abgeklaert)),
  );

  const offenSatz = offenSeit
    ? ` Offen seit ${offenSeit}, letzter Eintrag ${offen[0].tag}: das gilt, bis er sagt, dass er wieder gesund ist, auch ohne neuen Eintrag. ` +
      (heuteEingetragen ? "Fuer heute ist es eingetragen." : HEUTE_OFFEN)
    : "";
  const arztSatz =
    arztOffen.length > 0
      ? ` Nicht aerztlich abgeklaert: ${arztOffen.join(", ")} — der Rat zur aerztlichen Abklaerung bleibt, bis er sagt, dass sie erfolgt ist, oder bis er symptomfrei ist.`
      : "";

  if (lage === "unterhalb") {
    const freiAb = unterhalb.map(freiNach).reduce(spaeter);
    return {
      lage,
      symptome,
      fieberC: temperaturen.length > 0 ? Math.max(...temperaturen) : null,
      letzterTag: unterhalb[0].tag,
      freiAb,
      offenSeit,
      heuteEingetragen,
      arztOffen,
      text:
        `Symptome unterhalb des Halses (${symptome.join(", ")}) — Trainingsstopp, bis 48 h symptomfrei (Abschnitt 11.2); ` +
        `bei Symptomfreiheit ab ${shift(freiAb, -SYMPTOMFREI_TAGE)} fruehestens am ${freiAb} wieder locker einsteigen (Abschnitt 11, Return to Training).` +
        (offenSatz || (entwarnt(unterhalb[0].tag) ? ` Gesund gemeldet am ${entwarnungen[0]}, die 48 h laufen noch.` : "")) +
        arztSatz,
    };
  }
  return {
    lage,
    symptome,
    fieberC: null,
    letzterTag: oberhalb[0].tag,
    freiAb: null,
    offenSeit,
    heuteEingetragen,
    arztOffen,
    text: `Erkaeltungszeichen oberhalb des Halses (${symptome.join(", ")}) — leichtes Training moeglich, Intensitaet meiden (Abschnitt 11.2).${offenSatz}`,
  };
}

/**
 * Die Zeile fuer die Morgennachricht, wenn eine Krankheit offen ist und er heute noch
 * nichts dazu gesagt hat — sonst null. Die Morgennachricht kommt einmal am Tag, damit
 * auch die Frage.
 */
export function krankheitsNachfrage(k: KrankheitsLage): string | null {
  if (!k.offenSeit || k.heuteEingetragen) return null;
  return (
    `Krankheit offen seit ${k.offenSeit} (${k.symptome.join(", ")}), heute noch nichts dazu gehoert: frag in EINEM kurzen Satz, ob es noch da ist. ` +
    (k.lage === "unterhalb"
      ? "Bis er sich gesund meldet und 48 h symptomfrei ist, ist Trainingspause — kuendige kein Training an, als waere er gesund."
      : "Bis er sich gesund meldet, nur locker, nichts Intensives.") +
    (k.arztOffen.length > 0 ? ` Dazu der Rat, ${k.arztOffen.join(", ")} aerztlich abklaeren zu lassen.` : "")
  );
}
