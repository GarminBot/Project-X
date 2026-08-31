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
import {
  athletinnenSection,
  athletinnenTableOfContents,
  frameworkSection,
  frameworkTableOfContents,
} from "./frameworkDoc";

export const FRAMEWORK_TOOL: Anthropic.Tool = {
  name: "consult_framework",
  description:
    // Die Themenliste stand hier frueher ausgeschrieben — sie steht aber
    // ohnehin gleich darunter im Inhaltsverzeichnis. Doppelt kostete das rund
    // 500 Tokens bei jeder Nachricht.
    "Abschnitt des Referenzdokuments im Volltext nachschlagen (Tabellen, Schwellenwerte, Zahlen). Nutze das, BEVOR du zu einem dieser Themen konkret wirst, statt aus dem Gedaechtnis zu antworten. Abschnitt 5 (taegliche Belastungssteuerung) steht schon in deinem Kontext.\n\nAbschnitte:\n" +
    frameworkTableOfContents() +
    // Das zweite Inhaltsverzeichnis steht BEWUSST NICHT hier: es ginge bei
    // jeder Nachricht JEDES Athleten mit, obwohl es nur eine Athletin
    // betrifft. Ein Satz reicht, damit der Coach weiss, dass es existiert;
    // die Liste liefert der Aufruf ohne Abschnitt.
    "\n\nZweites Dokument 'athletinnen' (Zyklus, hormonelle Verhuetung, Perimenopause/Menopause, Regeln RF-01 bis RF-16): mit dokument='athletinnen' und ohne Abschnitt bekommst du dessen Inhaltsverzeichnis.",
  input_schema: {
    type: "object",
    properties: {
      abschnitt: {
        type: "integer",
        description: "Nummer des Abschnitts aus der Liste oben.",
      },
      dokument: {
        type: "string",
        enum: ["haupt", "athletinnen"],
        description: "Vorgabe haupt. Ohne Abschnitt liefert athletinnen sein Inhaltsverzeichnis.",
      },
    },
    required: ["abschnitt"],
  },
};

export type FrameworkToolInput = { abschnitt?: number; dokument?: string };

export async function executeFrameworkTool(_userId: string, input: FrameworkToolInput): Promise<string> {
  // Das Begleitdokument nummeriert ab 0 wie das Hauptdokument und hat mehrere
  // Nummern doppelt (0, 6, 8) — deshalb entscheidet ausschliesslich dieser
  // Schalter, welches Verzeichnis gilt. Ein Rueckfall "erst hier, dann dort"
  // haette bei Abschnitt 6 stillschweigend das falsche Dokument geliefert.
  const athletinnen = input.dokument === "athletinnen";
  const verzeichnis = athletinnen ? athletinnenTableOfContents() : frameworkTableOfContents();
  const nummer = input.abschnitt;
  if (nummer == null || !Number.isFinite(nummer)) {
    return `Kein Abschnitt angegeben. Verfügbar:\n${verzeichnis}`;
  }
  const section = athletinnen ? athletinnenSection(nummer) : frameworkSection(nummer);
  if (!section) {
    return `Abschnitt ${nummer} gibt es nicht. Verfügbar:\n${verzeichnis}`;
  }
  return section.inhalt;
}
