// Nachschlagewerk: gibt dem Coach Zugriff auf JEDEN Abschnitt des
// sportwissenschaftlichen Referenzdokuments, ohne dass die 13'000 Tokens bei
// jeder Nachricht mitgehen müssen.
//
// Der tägliche Entscheidungsteil (Abschnitt 5, Adaptive Steuerung) steht
// ohnehin dauerhaft im Kontext — den soll der Coach nie erst holen müssen.
// Alles andere (Tapering, Return-to-Training, Wettkampf-Fueling, RED-S,
// Hydration/Übertraining, Makrozyklus, A-B-C-Wettkämpfe, KPI-Tests …) ist
// situativ und wird hier auf Zuruf geliefert.

import type Anthropic from "@anthropic-ai/sdk";
import { frameworkSection, frameworkTableOfContents } from "./frameworkDoc";

export const FRAMEWORK_TOOL: Anthropic.Tool = {
  name: "consult_framework",
  description:
    "Schlägt einen Abschnitt des sportwissenschaftlichen Referenzdokuments im Volltext nach — mit allen Tabellen, Schwellenwerten und Zahlen. Nutze das, BEVOR du zu einem dieser Themen etwas Konkretes sagst, statt aus dem Gedächtnis zu antworten: Tapering vor einem Wettkampf, Wiedereinstieg nach Pause/Krankheit/Verletzung, Kohlenhydrat-Zufuhr während langer Belastungen, Ernährung rund um harte Einheiten, Hydration/Elektrolyte, Anzeichen von Übertraining, Energieverfügbarkeit/RED-S, Jahres-/Makroplanung, Priorisierung mehrerer Wettkämpfe, KPI-Tests und Zonenmodell. Die tägliche Belastungssteuerung (Abschnitt 5) steht bereits in deinem Kontext — die musst du nicht nachschlagen.\n\nVerfügbare Abschnitte:\n" +
    frameworkTableOfContents(),
  input_schema: {
    type: "object",
    properties: {
      abschnitt: {
        type: "integer",
        description: "Nummer des Abschnitts aus der Liste oben.",
      },
    },
    required: ["abschnitt"],
  },
};

export type FrameworkToolInput = { abschnitt?: number };

export async function executeFrameworkTool(_userId: string, input: FrameworkToolInput): Promise<string> {
  const nummer = input.abschnitt;
  if (nummer == null || !Number.isFinite(nummer)) {
    return `Kein Abschnitt angegeben. Verfügbar:\n${frameworkTableOfContents()}`;
  }
  const section = frameworkSection(nummer);
  if (!section) {
    return `Abschnitt ${nummer} gibt es nicht. Verfügbar:\n${frameworkTableOfContents()}`;
  }
  return section.inhalt;
}
