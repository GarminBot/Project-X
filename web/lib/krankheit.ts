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
// Importfrei bis auf die Tabellen, ohne Datenbank pruefbar.

import type { TagesDetail } from "@/db/schema";
import { SYMPTOM_NAMEN, SYMPTOME_OBERHALB_HALS, SYMPTOME_UNTERHALB_HALS } from "./healthkit/typen";

/** Ab hier gilt die Koerpertemperatur als Fieber (11.2: Fieber = unterhalb). */
export const FIEBER_AB_C = 38.0;
/** 11.2: "bis 48 h symptomfrei" — zwei volle Kalendertage ohne Symptom. */
export const SYMPTOMFREI_TAGE = 2;
/** Nur so weit zurueck wird gesucht; aeltere Eintraege sind fuer heute ohne Folge. */
const FENSTER_TAGE = 3;

export type KrankheitsLage = {
  lage: "keine" | "oberhalb" | "unterhalb";
  /** Die beteiligten Symptome mit Stufe, neueste zuerst. */
  symptome: string[];
  /** Hoechste gemessene Temperatur im Fenster, falls ueber der Fieber-Grenze. */
  fieberC: number | null;
  /** Der juengste Tag mit einem Zeichen der jeweiligen Lage. */
  letzterTag: string | null;
  /** Bei "unterhalb": fruehestens ab diesem Tag wieder trainieren (ISO). */
  freiAb: string | null;
  /** Fertiger Satz fuer den Kontext; leer bei "keine". */
  text: string;
};

const NAME_ZU_TYP: ReadonlyMap<string, string> = new Map(Object.entries(SYMPTOM_NAMEN).map(([typ, name]) => [name, typ]));
export const UNTERHALB_NAMEN: ReadonlySet<string> = new Set([...SYMPTOME_UNTERHALB_HALS].map((t) => SYMPTOM_NAMEN[t]).filter(Boolean));
const OBERHALB_NAMEN: ReadonlySet<string> = new Set([...SYMPTOME_OBERHALB_HALS].map((t) => SYMPTOM_NAMEN[t]).filter(Boolean));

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
 * `tage`: Gesundheitszeilen mit tagesDetail, Reihenfolge beliebig. Geprueft
 * werden heute und die zwei Vortage — 11.2 zaehlt in Symptomtagen, nicht in
 * Eintraegen.
 */
export function krankheitAus(tage: { date: string; tagesDetail?: TagesDetail | null }[], heute: string): KrankheitsLage {
  const aeltester = shift(heute, -(FENSTER_TAGE - 1));
  const relevant = tage.filter((t) => t.date >= aeltester && t.date <= heute).sort((a, b) => b.date.localeCompare(a.date));

  let unterhalbTag: string | null = null;
  let oberhalbTag: string | null = null;
  let fieberC: number | null = null;
  const symptome: string[] = [];
  for (const t of relevant) {
    const td = t.tagesDetail;
    if (!td) continue;
    const temp = td.koerpertempC;
    if (temp != null && temp >= FIEBER_AB_C) {
      fieberC = fieberC == null ? temp : Math.max(fieberC, temp);
      unterhalbTag = unterhalbTag ?? t.date;
      symptome.push(`Fieber ${temp.toFixed(1)} °C (${t.date})`);
    }
    for (const [name, stufe] of Object.entries(td.symptome ?? {})) {
      if (!NAME_ZU_TYP.has(name) && !name.startsWith("Appetit")) continue;
      if (UNTERHALB_NAMEN.has(name)) {
        unterhalbTag = unterhalbTag ?? t.date;
        symptome.push(`${name} (${STUFE[stufe] ?? stufe}, ${t.date})`);
      } else if (OBERHALB_NAMEN.has(name)) {
        oberhalbTag = oberhalbTag ?? t.date;
        symptome.push(`${name} (${STUFE[stufe] ?? stufe}, ${t.date})`);
      }
    }
  }

  if (unterhalbTag) {
    const freiAb = shift(unterhalbTag, SYMPTOMFREI_TAGE + 1);
    return {
      lage: "unterhalb",
      symptome,
      fieberC,
      letzterTag: unterhalbTag,
      freiAb,
      text:
        `Symptome unterhalb des Halses (${symptome.join(", ")}) — Trainingsstopp, bis 48 h symptomfrei (Abschnitt 11.2); ` +
        `bei Symptomfreiheit ab ${shift(unterhalbTag, 1)} fruehestens am ${freiAb} wieder locker einsteigen (Abschnitt 11, Return to Training).`,
    };
  }
  // Oberhalb zaehlt nur, was heute oder gestern steht — ein Schnupfen von
  // vorgestern ohne Eintrag seither ist vorbei.
  if (oberhalbTag && oberhalbTag >= shift(heute, -1)) {
    return {
      lage: "oberhalb",
      symptome,
      fieberC: null,
      letzterTag: oberhalbTag,
      freiAb: null,
      text: `Erkaeltungszeichen oberhalb des Halses (${symptome.join(", ")}) — leichtes Training moeglich, Intensitaet meiden (Abschnitt 11.2).`,
    };
  }
  return { lage: "keine", symptome: [], fieberC: null, letzterTag: null, freiAb: null, text: "" };
}
