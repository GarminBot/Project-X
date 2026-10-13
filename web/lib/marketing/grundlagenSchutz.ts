// Die Trainingsgrundlagen sind die Quelle der Marketing-Rollen, nie ihr Text.
//
// Entscheid des Inhabers (13.10.2026): die Rollen "müssen es sogar lesen.
// aber nie 1zu1 erwähnen. so dass es nicht kopiert werden kann". Gelesen wird
// ueber regeln_lesen (lib/marketing/werkzeuge.ts); was nach aussen geht,
// prueft lib/marketing/pruefung.ts — die Nennung mit nenntGrundlagen
// (lib/internesWissen.ts), den Wortlaut hier.
//
// WARUM ACHT WOERTER. Gemessen am 13.10. an den zwei veroeffentlichten
// Wissensartikeln, die aus dem Dokument geschrieben sind, und an zwei Seiten
// der Website: ab acht Woertern am Stueck kein einziger Treffer, ab sechs zwei
// (Allerweltswendungen). Ein abgeschriebener Satz hat fast immer mehr als acht.

import { athletinnenSections, fullFrameworkDoc } from "../frameworkDoc";

export const WOERTLICH_AB = 8;

/** Kleinbuchstaben, nur Buchstaben und Ziffern — Satzzeichen, Tabellenstriche und Markdown zaehlen nicht. */
function woerter(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

// Zustand im Modul, bewusst: die Schindeln sind eine reine Ableitung aus den
// zwei Dokumenten, die mit dem Deploy ausgeliefert werden (web/docs) — fuer
// alle Aufrufe gleich, ohne Bezug zu einem Athleten oder einer Anfrage. Jede
// Vercel-Invocation baut sie hoechstens einmal (gut 20'000 Eintraege, wenige
// Millisekunden); falsch werden kann der Speicher dabei nicht, nur kalt.
let schindeln: Set<string> | null = null;

/** Jede Folge von WOERTLICH_AB Woertern aus beiden Dokumenten, einmal je Prozess gebaut. */
function grundlagenSchindeln(): Set<string> {
  if (schindeln) return schindeln;
  const ws = woerter([fullFrameworkDoc(), ...athletinnenSections().map((s) => s.inhalt)].join("\n"));
  const s = new Set<string>();
  for (let i = 0; i + WOERTLICH_AB <= ws.length; i++) s.add(ws.slice(i, i + WOERTLICH_AB).join(" "));
  schindeln = s;
  return s;
}

/**
 * Die erste Folge von WOERTLICH_AB Woertern, die ein Text woertlich aus den
 * Trainingsgrundlagen uebernimmt — oder null. Wirft, wenn die Grundlagen
 * nicht lesbar sind: die Pruefung sperrt dann, statt ungeprueft durchzulassen.
 */
export function woertlichAusGrundlagen(text: string): string | null {
  const ws = woerter(text);
  if (ws.length < WOERTLICH_AB) return null;
  const s = grundlagenSchindeln();
  for (let i = 0; i + WOERTLICH_AB <= ws.length; i++) {
    const folge = ws.slice(i, i + WOERTLICH_AB).join(" ");
    if (s.has(folge)) return folge;
  }
  return null;
}
