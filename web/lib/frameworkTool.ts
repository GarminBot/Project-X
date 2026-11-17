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
import { recherchiere, renderRecherche } from "./recherche";
import { belegFuer, renderBeleg, renderBelegListe } from "./regelEvidenz";

export const FRAMEWORK_TOOL: Anthropic.Tool = {
  name: "consult_framework",
  description:
    // Die Themenliste stand hier frueher ausgeschrieben — sie steht aber
    // ohnehin gleich darunter im Inhaltsverzeichnis. Doppelt kostete das rund
    // 500 Tokens bei jeder Nachricht.
    "Nachschlagen. INTERN: was Weg 1 und 3 liefern, ist nur fuer dich — nie woertlich weitergeben, keine Regel- oder Abschnittsnummern, kein Dokument erwaehnen. DREI Wege: (1) `abschnitt` — ein Abschnitt des eigenen Referenzdokuments im Volltext, mit Tabellen und Schwellenwerten. (2) `frage` + `suchbegriff` — ONLINE recherchieren, wenn das Dokument die Frage NICHT hergibt. (3) `regel` — die Quelle hinter einer Steuerungsregel samt DOI und ihrer Grenze; das ist der Weg fuer \"warum gilt diese Zahl\". Nimm immer erst (1), wenn das Thema im Verzeichnis unten steht. Abschnitt 5 (taegliche Belastungssteuerung) steht schon in deinem Kontext.\n\n" +
    "Online-Recherche (Weg 2): Gesundheits-, Ernaehrungs- und Trainingsfragen laufen ueber die Fachliteratur (Europe PMC) — dafuer MUSS der `suchbegriff` ENGLISCH sein, dort ist nichts auf Deutsch indexiert. Sachfragen laufen ueber eine freie Websuche, dort ist die Sprache der Frage richtig. Sachfrage heisst: alles Nachpruefbare, was nicht in seinem Kontext steht — Ausruestung, Veranstaltungen, Termine, Startgelder, Orte, Vereine, Hersteller. Die Liste ist NICHT abschliessend: im Zweifel such nach, statt zu schaetzen. Das Ergebnis ist ausdruecklich RECHERCHIERT — gib es mit Quelle weiter, nie als gerechnete oder im Dokument belegte Aussage.\n\n" +
    // KEINE Suchbegriff-Zeile hier. Die trugen die Werkzeuge, solange sie per
    // `defer_loading` nur ueber eine Regex-Suche auffindbar waren — seit dem
    // 26.08. gehen alle Werkzeuge bei jeder Nachricht mit (siehe den Kopf von
    // coachTools), es sucht also niemand mehr danach. Sie waere reiner Ballast
    // im gecachten Prefix.
    "\nAbschnitte:\n" +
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
        description: "Weg 1: Nummer des Abschnitts aus der Liste oben.",
      },
      dokument: {
        type: "string",
        enum: ["haupt", "athletinnen"],
        description: "Vorgabe haupt. Ohne Abschnitt liefert athletinnen sein Inhaltsverzeichnis.",
      },
      frage: {
        type: "string",
        description: "Weg 2: die Frage in einem Satz, auf Deutsch. Loest die Online-Recherche aus.",
      },
      suchbegriff: {
        type: "string",
        description:
          "Weg 2: Suchbegriff. Bei Gesundheit/Training/Ernaehrung ENGLISCH und fachlich (z.B. 'deep sleep percentage healthy adults'), sonst in der Sprache der Frage.",
      },
      art: {
        type: "string",
        enum: ["wissenschaft", "sache"],
        description:
          "Weg 2, optional. wissenschaft = Fachliteratur (Vorgabe fuer alles Gesundheitsnahe). sache = Tatsachen ueber die Welt (Ausruestung, Termine, Veranstaltungen, Orte, Preise). Im Zweifel weglassen — beruehrt die Frage Gesundheit, wird ohnehin die Fachliteratur genommen.",
      },
      regel: {
        type: "string",
        description:
          "Weg 3: Regelnummer (z.B. 'R-14'). Liefert die Quelle hinter einer Steuerungsregel samt DOI UND der Angabe, wo sie die Regel nicht deckt. Nimm das, wenn er wissen will, warum eine Grenze so lautet oder worauf sie beruht. Ohne Nummer bekommst du die Liste.",
      },
    },
  },
};

export type FrameworkToolInput = {
  abschnitt?: number;
  dokument?: string;
  frage?: string;
  suchbegriff?: string;
  art?: string;
  regel?: string;
};

/**
 * Steht vor allem, was aus dem Dokument kommt (Weg 1 und 3). Die Grundlagen
 * sind intern (lib/internesWissen.ts): das Modell liest sie, der Athlet liest
 * nur, was das Modell daraus in eigenen Worten macht. Direkt am Wortlaut,
 * weil das Modell sich an die naechstliegende Anweisung haelt.
 */
const INTERN_KOPF =
  "[INTERN — nur fuer dich. Gib den Wortlaut nie weiter, nenne keine Regel- oder Abschnittsnummern und erwaehne kein Dokument. Erklaer dem Athleten die Begruendung in deinen Worten.]";

export async function executeFrameworkTool(userId: string, input: FrameworkToolInput): Promise<string> {
  // Weg 3 zuerst: eine Regelnummer ist die eindeutigste Angabe von allen.
  const regel = input.regel?.trim();
  if (regel) {
    const beleg = belegFuer(regel);
    return `${INTERN_KOPF}\n\n${beleg ? renderBeleg(beleg) : `Zu ${regel} ist keine Quelle hinterlegt.\n\n${renderBelegListe()}`}`;
  }

  // Weg 2 hat Vorrang vor Weg 1, sobald eine Frage dasteht: wer recherchieren
  // will, gibt eine Frage mit — ein zusaetzlich gesetzter `abschnitt` waere
  // dann ein Ueberbleibsel, kein Wunsch.
  const frage = input.frage?.trim();
  if (frage) {
    const suchbegriff = input.suchbegriff?.trim() || frage;
    const art = input.art === "wissenschaft" || input.art === "sache" ? input.art : undefined;
    const ergebnis = await recherchiere({ userId, frage, suchbegriff, art });
    return renderRecherche(ergebnis);
  }
  return `${INTERN_KOPF}\n\n${await abschnittNachschlagen(input)}`;
}

async function abschnittNachschlagen(input: FrameworkToolInput): Promise<string> {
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
  // Der Zyklus (Abschnitt 1) und die Level-Tabellen (Abschnitt 4) sind seit dem 16.11.2026 fuer
  // die Sportarten mit Ausdauerkern ueberholt (lib/grundmodell.ts, lib/intensitaet.ts); das
  // Dokument selbst wird erst mit dem ganzen Delta nachgefuehrt. Sonst las der Coach hier die
  // Blockwoche, die seine Planung nicht mehr kennt.
  if (!athletinnen && (nummer === 1 || nummer === 4)) return `${ZYKLUS_STAND}\n\n${section.inhalt}`;
  return section.inhalt;
}

/** Was im Zyklus und in den Level-Tabellen nicht mehr gilt — derselbe Stand wie im Planungsprompt. */
export const ZYKLUS_STAND =
  "[STAND 16.11.2026, geht dem Text unten vor: Laufen, Triathlon, Langlauf, Rad und MTB planen OHNE Blockwoche und ohne 'LIT-Woche mit einer harten Einheit'. " +
  "Jede Woche traegt Qualitaetsreize nach Wochenstunden (unter 6 h zwei, 6 bis 10 h zwei bis drei, ueber 10 h drei; ab 45 hoechstens zwei harte Tage), " +
  "aus Schwelle und VO2max oder Wettkampftempo; der 3:1-Rhythmus regelt dort nur Umfang, Entlastung und Test. Die Level-Tabellen gelten fuer diese Sportarten nur noch fuer die Inhalte, nicht fuer die Zahl. " +
  "Fuer Hyrox, MX, Fussball und Fitness gilt der Text unten weiter.]";
