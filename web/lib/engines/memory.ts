// ── EBENE 4: MEMORY ENGINE ──────────────────────────────────────────────────
//
// Wählt aus, WAS das Modell über den Athleten wissen muss — statt jedes Mal
// alles mitzuschicken.
//
// WARUM: Bisher gab es zwei Extreme. Entweder ging das komplette Gedächtnis
// mit (bei einem echten Konto 41'093 Zeichen, rund 12'000 Tokens — dominiert
// von einem einzigen eingelesenen PDF), oder eine einmalig verdichtete
// Fassung (lib/brain.ts), die zwar klein ist, aber IMMER dieselbe: Fragt der
// Athlet nach seinem Knie, bekommt er dieselben 1'400 Tokens wie bei einer
// Frage zur Ernährung. Beides ist verschwenderisch.
//
// Diese Datei arbeitet wie ein Mensch, der in einen Ordner greift: Ein paar
// Dinge weiss man immer (Ziel, Verletzungen, feste Termine), den Rest sucht
// man nach Stichwort und Aktualität. Ergebnis sind typisch 2-3 KB statt 300.
//
// Der Rückfall ist bewusst grosszügig: Findet die Auswahl nichts, geht das
// verdichtete Gehirn mit. Lieber etwas zu viel Kontext als ein Coach, der
// wichtige Dinge über den Athleten "vergisst" — dieser Fehler ist teurer als
// ein paar hundert Tokens.

import type { MemoryEntry } from "../repo";

// Stichwörter, die einen Eintrag IMMER relevant machen — unabhängig von der
// Frage. Das sind die Dinge, deren Vergessen einen Coach unbrauchbar macht.
const IMMER_WICHTIG = [
  "verletz",
  "schmerz",
  "knie",
  "achilles",
  "rücken",
  "ruecken",
  "operation",
  "krank",
  "allergi",
  "unverträglich",
  "unvertraeglich",
  "medikament",
  "asthma",
  "ziel",
  "wettkampf",
  "fix",
  "immer",
  "jeden",
];

// Wie viele Einträge höchstens mitgehen, wenn nichts Bestimmtes gefragt wurde.
const BASIS_ANZAHL = 12;
// Zusätzliche Treffer, wenn die Frage konkrete Stichwörter enthält.
const TREFFER_ANZAHL = 6;
// Länge pro Eintrag. Lange PDF-Extrakte werden gekürzt — der Kern steht vorn.
const MAX_ZEICHEN = 500;

export type MemorySelection = {
  eintraege: MemoryEntry[];
  /** Fertiger Textblock für den Prompt. */
  text: string;
  /** Für die Kostenmessung/Diagnose. */
  ausgewaehlt: number;
  gesamt: number;
};

function normalisiere(s: string): string {
  return s
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss");
}

/** Wörter ab 4 Zeichen aus der Frage — kürzere sind als Suchbegriff wertlos. */
function stichworte(frage: string): string[] {
  return [...new Set(normalisiere(frage).split(/[^a-z0-9]+/).filter((w) => w.length >= 4))];
}

function istImmerWichtig(inhalt: string): boolean {
  const n = normalisiere(inhalt);
  return IMMER_WICHTIG.some((w) => n.includes(normalisiere(w)));
}

/**
 * Wählt die Gedächtnis-Einträge aus, die für DIESE Anfrage zählen.
 * `frage` leer lassen für proaktive Nachrichten (dann zählt nur Wichtigkeit
 * und Aktualität).
 */
export function selectRelevantMemory(memory: MemoryEntry[], frage = ""): MemorySelection {
  if (memory.length === 0) {
    return { eintraege: [], text: "Noch nichts hinterlegt.", ausgewaehlt: 0, gesamt: 0 };
  }

  const worte = stichworte(frage);
  const bewertet = memory.map((e, index) => {
    let punkte = 0;
    // Aktualität: die neuesten Einträge zählen am meisten (memory kommt
    // neueste-zuerst aus dem Tresor).
    punkte += Math.max(0, 20 - index);
    if (istImmerWichtig(e.content)) punkte += 50;
    // Vom Athleten selbst geschriebene Einträge wiegen schwerer als das, was
    // der Coach sich nebenbei gemerkt hat.
    if (e.source === "manual" || e.source === "coach-memo") punkte += 15;
    if (worte.length > 0) {
      const n = normalisiere(e.content);
      const treffer = worte.filter((w) => n.includes(w)).length;
      punkte += treffer * 25;
    }
    return { e, punkte, index };
  });

  const grenze = worte.length > 0 ? BASIS_ANZAHL + TREFFER_ANZAHL : BASIS_ANZAHL;
  const ausgewaehlt = bewertet
    .sort((a, b) => b.punkte - a.punkte || a.index - b.index)
    .slice(0, grenze)
    // Für die Ausgabe wieder in die ursprüngliche (zeitliche) Reihenfolge.
    .sort((a, b) => a.index - b.index)
    .map((x) => x.e);

  const text = ausgewaehlt
    .map((e) => {
      const inhalt = e.content.length > MAX_ZEICHEN ? `${e.content.slice(0, MAX_ZEICHEN)}…` : e.content;
      return `- [${e.source}] ${inhalt}`;
    })
    .join("\n");

  const hinweis =
    memory.length > ausgewaehlt.length
      ? `\n\n(${ausgewaehlt.length} von ${memory.length} Gedächtnis-Einträgen ausgewählt — die für diese Frage relevantesten. Fehlt dir etwas, das der Athlet früher gesagt hat, frag ihn kurz oder hol es mit manage_memory 'list'.)`
      : "";

  return { eintraege: ausgewaehlt, text: text + hinweis, ausgewaehlt: ausgewaehlt.length, gesamt: memory.length };
}
