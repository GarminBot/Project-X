// Zugriff auf das vollständige sportwissenschaftliche Referenzdokument
// (web/docs/TRAININGSWISSENSCHAFT.md, 16 Abschnitte, alle 9 Sportarten).
//
// WARUM ES DAS BRAUCHT: Bis hierher bekam WEDER der Chat NOCH die
// Planerstellung das Dokument je zu sehen — beide erhielten nur die
// ~15-zeilige Zusammenfassung aus lib/framework.ts buildFrameworkContext
// (Sportart, Level, Zonen-Stichwort, Cocktail, Phase, ein Satz zur adaptiven
// Steuerung). Die konkreten, handlungsrelevanten Schwellenwerte — HRV unter
// Baseline an 2 Tagen, Ruhepuls +5 bpm, Load-Ratio > 1,5, Volumensprung
// > 10 %, die 2-von-3-Regel für automatische Volumenreduktion — standen NIE
// im Kontext. Der Bot konnte Regeln also gar nicht anwenden, die er nie
// gesehen hat. Genau das war die Rückmeldung des Nutzers: "er soll so planen
// wie mit dem PDF".
//
// AUFTEILUNG NACH KOSTEN: Das ganze Dokument sind ~13'000 Tokens — zu viel
// für JEDE Chat-Nachricht. Deshalb dreistufig:
//   1. Abschnitt 5 (Adaptive Steuerung, ~1'700 Tokens) geht IMMER mit — das
//      ist der Teil, der über "merkt Überlastung und schraubt zurück"
//      entscheidet.
//   2. Alle übrigen Abschnitte holt sich der Coach bei Bedarf selbst über
//      das Werkzeug consult_framework (lib/frameworkTool.ts).
//   3. Die Planerstellung (lib/phasePlan.ts) bekommt das VOLLE Dokument —
//      sie läuft selten, dort zählt Vollständigkeit mehr als der Preis.

import { readFileSync } from "node:fs";
import path from "node:path";

// Modul-Scope: einmal pro Prozess gelesen, nicht pro Anfrage. Der Pfad ist
// statisch, damit Next.js die Datei beim Bauen mitverfolgt (zusätzlich in
// next.config.ts über outputFileTracingIncludes abgesichert — ohne das läge
// die Datei auf Vercel nicht neben dem Code).
const DOC_PATH = path.join(process.cwd(), "docs", "TRAININGSWISSENSCHAFT.md");

function loadDoc(): string {
  try {
    return readFileSync(DOC_PATH, "utf8");
  } catch (err) {
    // Nie werfen: fehlt das Dokument, arbeitet der Coach wie bisher mit der
    // Zusammenfassung weiter, statt dass der ganze Chat ausfällt.
    console.error("Trainingswissenschafts-Dokument nicht lesbar:", err);
    return "";
  }
}

const DOC = loadDoc();

export type FrameworkSection = { nummer: number; titel: string; inhalt: string };

// Zerlegt das Dokument an den "## <n>. <Titel>"-Überschriften.
function splitSections(doc: string): FrameworkSection[] {
  const lines = doc.split(/\r?\n/);
  const sections: FrameworkSection[] = [];
  let current: FrameworkSection | null = null;

  for (const line of lines) {
    const match = /^##\s+(\d+)\.\s+(.+)$/.exec(line);
    if (match) {
      if (current) sections.push(current);
      current = { nummer: Number(match[1]), titel: match[2].trim(), inhalt: line };
      continue;
    }
    if (current) current.inhalt += `\n${line}`;
  }
  if (current) sections.push(current);
  return sections;
}

const SECTIONS = splitSections(DOC);

export function frameworkSections(): FrameworkSection[] {
  return SECTIONS;
}

export function frameworkSection(nummer: number): FrameworkSection | null {
  return SECTIONS.find((s) => s.nummer === nummer) ?? null;
}

// Inhaltsverzeichnis für den System-Prompt: der Coach muss wissen, WAS er
// nachschlagen kann, sonst nutzt er das Werkzeug nie.
export function frameworkTableOfContents(): string {
  return SECTIONS.map((s) => `${s.nummer}. ${s.titel}`).join("\n");
}

// Abschnitt 5 "Adaptive Steuerung" — die tägliche Entscheidungslogik:
// CTL/ATL/TSB, Recovery-Trigger mit Schwellenwerten, Session-RPE,
// Injury-Risk-Flag mit automatischer Volumenreduktion, und die
// Kurzfassung der Entscheidungslogik.
export function adaptiveControlSection(): string {
  return frameworkSection(5)?.inhalt ?? "";
}

// Ernährungs-Abschnitte im Volltext (12 Wettkampf-Fueling, 13 Peri-Workout
// Nutrition, 14 Hydration/Elektrolyte, 6 RED-S).
//
// WARUM: Die Ernährungs-Prompts (lib/meal.ts, lib/nutrition.ts) verwiesen
// wörtlich auf "die Fueling-Abschnitte im Framework-Kontext" — die dort aber
// gar nicht standen: buildAthleteContext bettet nur Abschnitt 5 ein. Das
// Modell hat die Anweisung also befolgt, so gut es ging, und die Zahlen aus
// allgemeinem Wissen genommen. Genau das soll dieses Projekt vermeiden.
// Beide Aufrufer sind selten (pro Essensfoto bzw. einmal täglich), die
// zusätzlichen Tokens fallen dort nicht ins Gewicht.
//
// NUMMERN GEPRUEFT GEGEN DIE UEBERARBEITETE FASSSUNG (2026-08-09): sie haben
// sich verschoben. Frueher war 12 = Wettkampf-Fueling, 13 = Peri-Workout,
// 14 = Hydration + Overreaching. Jetzt ist 12 = "Overreaching vs.
// Uebertrainingssyndrom" (kein Ernaehrungsthema), 13 = Wettkampf-Fueling,
// 14 = Peri-Workout UND Hydration/Elektrolyte zusammen. Die alte Liste
// [6, 12, 13, 14] haette dem Ernaehrungs-Prompt also den
// Uebertrainings-Abschnitt untergeschoben und gleichzeitig nichts verloren
// gemeldet — genau die Sorte stiller Fehler, die eine Umnummerierung
// erzeugt. Bei jeder weiteren Ueberarbeitung des Dokuments hier nachsehen.
export function nutritionSections(): string {
  return [6, 13, 14]
    .map((n) => frameworkSection(n)?.inhalt)
    .filter(Boolean)
    .join("\n\n");
}

/**
 * Abschnitt 0.2 "Tages-Gate" im Volltext — die Regeln R-10 bis R-17.
 *
 * WARUM DIESER EINE UNTERABSCHNITT IMMER MITGEHT: der Architektur-Grundsatz
 * des Dokuments (v3, Kopfzeile) teilt ausdrücklich auf — 0.1/0.3/0.6 sind
 * deterministischer Code, 0.2 und 0.4 dagegen "Claudes eigentliche Aufgabe zur
 * Laufzeit": die berechneten Zahlen werden ihm übergeben, und Abschnitt 0
 * dient als Reasoning-Grundlage, "nicht als starre if/else-Kette, die die
 * Nuancen eines menschlichen Coaches verliert".
 *
 * Wir berechnen das Gate weiterhin in Code (lib/gating.ts) — aus einem an
 * echten Daten belegten Grund: ohne gerechnetes Urteil hat das Modell die
 * Zahlen übersehen und nach 58 km Rad bei Form −58 weiter den Longrun
 * empfohlen. Das Ergebnis trägt jetzt aber die Regel-ID, und mit diesem
 * Abschnitt im Kontext weiss der Coach, WAS hinter der ID steht. Damit kann er
 * die Empfehlung begründen und im Einzelfall abwägen, statt sie nur
 * weiterzureichen — genau die Arbeitsteilung, die das Dokument verlangt.
 *
 * Kosten: rund 250 Tokens, im gecachten Prefix.
 */
export function tagesGateRegeln(): string {
  const nullter = frameworkSection(0)?.inhalt ?? "";
  const start = nullter.indexOf("### 0.2");
  if (start < 0) return "";
  const rest = nullter.slice(start);
  const ende = rest.indexOf("\n### ", 1);
  return (ende < 0 ? rest : rest.slice(0, ende)).trim();
}

export function fullFrameworkDoc(): string {
  return DOC;
}
