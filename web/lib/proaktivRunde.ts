// ── EINE Werkzeug-Runde fuer proaktive Nachrichten ──────────────────────────
//
// Das Muster (Aufruf mit Werkzeugen -> tool_use ausfuehren -> Abschluss-Aufruf)
// existierte nur in lib/sync.ts (Post-Workout, seit Session 30: "der Kanal
// darf HANDELN, nicht nur kommentieren"). Morgengruss und Gesundheitsalarm
// hatten dieselbe Luecke, die dort geschlossen wurde: sie konnten eine
// Ueberlastung FESTSTELLEN und mussten zusehen, wie der Plan unveraendert
// weiterlief. Jetzt liegt die Runde einmal hier, und alle drei Prosa-Pfade
// benutzen sie — eine dritte Kopie waere die naechste Stelle gewesen, an der
// sie auseinanderlaufen (die Mahlzeiten-Regel stand viermal im Code, und die
// vierte Kopie war fehlerhaft).
//
// BEWUSST NUR EINE RUNDE UND NUR HANDLUNGS-WERKZEUGE:
//  - Eine Runde, weil proaktive Pfade im Zeitbudget eines Cron-Laufs leben
//    (60 s, harter Vercel-Abbruch umgeht jedes catch) — zwei Modellaufrufe
//    sind das Maximum, das dort zuverlaessig Platz hat.
//  - Nur edit_planned_workouts und schedule_message, KEINE Lese-Werkzeuge:
//    alles Lesbare steht bereits im Kontext (dafuer sorgt die Kontext-
//    Paritaet der proaktiven Pfade), und ein Lese-Aufruf wuerde die eine
//    Runde verbrauchen, bevor gehandelt wurde. schedule_message ist dabei,
//    damit der Coach aus einer Morgen- oder Trainingsnachricht heraus selbst
//    eine spaetere Nachricht einplanen kann ("melde mich um 17:00 nochmal").

import type Anthropic from "@anthropic-ai/sdk";
import { chatAufruf, type ChatAnfrage, type ChatAntwort } from "./llm/chatAufruf";
import { dispatchCoachTool, withClosingRequest } from "./coachTools";
import { PLAN_EDIT_TOOL } from "./planEditTool";
import { SCHEDULE_TOOL } from "./scheduleTool";

export const PROAKTIV_WERKZEUGE: Anthropic.Tool[] = [PLAN_EDIT_TOOL, SCHEDULE_TOOL];

/**
 * Der Satz, der den Kanaelen sagt, DASS sie handeln koennen — einmal
 * formuliert. Zum Handeln VERPFLICHTET nur das harte Signal (REDUZIEREN aus
 * der Ueberlastungs-Pruefung); weichere Gate-Downgrades bleiben ein Angebot an
 * den Athleten — diese Abstufung steht so in den Kanal-Anweisungen selbst.
 */
export const PROAKTIV_WERKZEUG_HINWEIS =
  "Du kannst handeln, nicht nur schreiben: steht im Kontext bei der Ueberlastungs-Pruefung REDUZIEREN, " +
  "fuehre die dort genannte Massnahme mit edit_planned_workouts wirklich aus, statt sie nur zu erwaehnen — " +
  "und schreib in einem Satz, was du geaendert hast und warum. " +
  "Und wenn es hilft, spaeter am Tag nachzuhaken (z.B. nach dem geplanten Training oder am fruehen Abend), " +
  "plane mit schedule_message eine kurze Nachricht fuer eine konkrete Uhrzeit ein — sparsam, " +
  "hoechstens eine pro Tag, und nie fuer Dinge, die auch in dieser Nachricht Platz haben.";

export type ProaktivErgebnis = {
  text: string;
  /** stop_reason des LETZTEN Aufrufs — fuer die Abschneide-Behandlung des Aufrufers. */
  stopReason: string | null;
  benutzteWerkzeuge: string[];
  /**
   * Verbrauch je tatsaechlichem Aufruf — der Aufrufer bucht mit seinem Etikett
   * (merkeTokens). `unknown` wie in ChatAntwort: die beiden Anbieter liefern
   * verschiedene usage-Formen, normalisiert wird erst in leseVerbrauch.
   */
  aufrufe: { usage: unknown; model: string }[];
};

export async function proaktiveWerkzeugRunde(p: {
  userId: string;
  /** Etikett fuer Log/Abrechnung des chatAufruf-Fehlerpfads. */
  label: string;
  model: string;
  thinking?: Anthropic.MessageCreateParams["thinking"];
  reasoning?: ChatAnfrage["reasoning"];
  maxTokens: number;
  system: ChatAnfrage["system"];
  messages: Anthropic.MessageParam[];
  tools?: Anthropic.Tool[];
  /** Test-Naehte: echte Vorgaben sind chatAufruf/dispatchCoachTool. */
  aufruf?: (a: ChatAnfrage) => Promise<ChatAntwort>;
  dispatch?: typeof dispatchCoachTool;
}): Promise<ProaktivErgebnis> {
  const rufe = p.aufruf ?? chatAufruf;
  const fuehreAus = p.dispatch ?? dispatchCoachTool;
  // Eine LEERE Liste heisst "diese Runde ausdruecklich ohne Werkzeuge" (z.B.
  // der Wiederholungsversuch nach einer abgeschnittenen Antwort, wenn die
  // Werkzeuge im ersten Versuch schon gelaufen sind — sonst wuerde ein
  // schedule_message doppelt eingeplant). Dann geht das Feld gar nicht mit.
  const tools = p.tools ?? PROAKTIV_WERKZEUGE;
  const aufrufe: ProaktivErgebnis["aufrufe"] = [];
  const messages = [...p.messages];

  const basis = {
    userId: p.userId,
    label: p.label,
    model: p.model,
    thinking: p.thinking,
    ...(p.reasoning !== undefined ? { reasoning: p.reasoning } : {}),
    maxTokens: p.maxTokens,
    system: p.system,
  };

  let response = await rufe({ ...basis, ...(tools.length > 0 ? { tools } : {}), messages });
  aufrufe.push({ usage: response.usage, model: response.model });

  const toolUses = response.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
  const benutzteWerkzeuge = toolUses.map((t) => t.name);
  if (toolUses.length > 0) {
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const t of toolUses) {
      results.push({ type: "tool_result", tool_use_id: t.id, content: await fuehreAus(p.userId, t) });
    }
    messages.push(
      // Leere Text-Bloecke rausfiltern, BEVOR die Antwort als Input
      // zurueckgeht — die API lehnt sie ab (die 400er-Klasse aus Session 7).
      { role: "assistant", content: response.content.filter((b) => b.type !== "text" || b.text.trim().length > 0) },
      { role: "user", content: results },
    );
    // Abschluss mit tools + tool_choice "none", NICHT ohne tools: ein Verlauf
    // mit tool_use/tool_result-Bloecken verlangt bei Anthropic das tools-Feld
    // (Session-38-Befund, in beiden Chat-Pfaden so geloest). Der alte
    // Abschluss-Aufruf in lib/sync.ts liess beides weg — auf GLM toleriert
    // von OpenRouters Uebersetzung, mit einer Anthropic-Modellwahl ein 400er
    // in einem Hintergrund-Job, wo ihn niemand sieht.
    response = await rufe({ ...basis, tools, toolChoice: { type: "none" }, messages: withClosingRequest(messages, true) });
    aufrufe.push({ usage: response.usage, model: response.model });
  }

  const block = response.content.find((b) => b.type === "text");
  return {
    text: block && block.type === "text" ? block.text.trim() : "",
    stopReason: response.stop_reason ?? null,
    benutzteWerkzeuge,
    aufrufe,
  };
}
