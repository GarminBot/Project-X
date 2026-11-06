// Die Kapitel der Analyse-Seite (/analytics) und der Zeitraum dazu — EINE
// Stelle fuer Seite (app/analytics/page.tsx) und Reiter
// (components/analytics/klartext/KapitelReiter.tsx).
//
// Seit dem 06.11.2026 stehen die Abschnitte der Seite nicht mehr alle
// untereinander, sondern als Reiter (Fynn: „sehr sehr unübersichtlich …
// dass sich leute auch getrauen dort zu schauen“; aus drei Entwuerfen C).
// Oben bleibt der Stand von heute, darunter immer EIN Kapitel.
//
// Reine Daten und Funktionen, kein React — damit die Regeln (Reihenfolge,
// Fragen nur fuer Einsteiger, der Link des Zeitraums) im Test ohne Browser
// pruefbar sind.

import type { Level } from "./framework";

export type AnalyseKapitelId = "belastung" | "intensitaet" | "leistung" | "erholung" | "koerper" | "uhr" | "einheiten";

/**
 * Die Kapitel in ihrer Reihenfolge. `frage` ist die Zeile in Alltagssprache
 * am Anfang des Kapitels — nur fuer Einsteiger (Entscheid vom 06.11.2026:
 * „Nur bei leuten mit einsteiger level“), siehe kapitelFrage.
 */
export const ANALYSE_KAPITEL: readonly { id: AnalyseKapitelId; name: string; frage: string }[] = [
  { id: "belastung", name: "Belastung", frage: "Trainierst du im richtigen Mass?" },
  { id: "intensitaet", name: "Intensität", frage: "Wie viel locker, wie viel hart?" },
  { id: "leistung", name: "Leistung", frage: "Wirst du schneller?" },
  { id: "erholung", name: "Erholung", frage: "Erholst du dich genug?" },
  { id: "koerper", name: "Körper und Ernährung", frage: "Wie entwickeln sich Gewicht und Essen?" },
  { id: "uhr", name: "Deine Uhr", frage: "Was rechnet deine Uhr selbst?" },
  { id: "einheiten", name: "Einheiten", frage: "Was hast du trainiert?" },
];

/** Die Frage eines Kapitels — nur fuer Einsteiger, sonst keine. */
export function kapitelFrage(id: AnalyseKapitelId, level: Level | string | null | undefined): string | undefined {
  if (level !== "einsteiger") return undefined;
  return ANALYSE_KAPITEL.find((k) => k.id === id)?.frage;
}

/** Das Kapitel aus der Adresse, wenn es eines gibt — sonst null (dann das erste). */
export function kapitelAusAdresse(teil: string | null | undefined): AnalyseKapitelId | null {
  return ANALYSE_KAPITEL.some((k) => k.id === teil) ? (teil as AnalyseKapitelId) : null;
}

export const ZEITRAEUME = [
  { wochen: 4, label: "4 Wochen" },
  { wochen: 12, label: "12 Wochen" },
  { wochen: 26, label: "6 Monate" },
  { wochen: 52, label: "1 Jahr" },
] as const;

/** Ohne Angabe in der Adresse: 12 Wochen. */
export const STANDARD_WOCHEN = 12;

export function zeitraumAusAdresse(wochen: string | null | undefined): number {
  return ZEITRAEUME.some((z) => z.wochen === Number(wochen)) ? Number(wochen) : STANDARD_WOCHEN;
}

/** Das Sprungziel ueber den Reitern: ein Zeitraum-Link landet dort statt ganz oben. */
export const KAPITEL_ANKER = "kapitel";

/**
 * Der Link eines Zeitraum-Knopfs. Er behaelt das offene Kapitel (?teil=) und
 * springt zu den Reitern — ohne beides landete der Athlet nach dem Klick im
 * ersten Kapitel ganz oben, dort, wo sich per Konstruktion nichts aendert
 * (genau der Eindruck, der am 20.09.2026 gemeldet wurde).
 */
export function kapitelHref(p: { wochen: number; teil: string }): string {
  const q = new URLSearchParams();
  if (p.wochen !== STANDARD_WOCHEN) q.set("wochen", String(p.wochen));
  q.set("teil", p.teil);
  return `/analytics?${q.toString()}#${KAPITEL_ANKER}`;
}
