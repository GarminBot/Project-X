// Die zweite Meinung von „Marke & Recht“ — fuer das, was sich nicht als
// Muster schreiben laesst (irrefuehrender Gesamteindruck, Koerperbild-Druck,
// ein Versprechen zwischen den Zeilen).
//
// Erst NACH der Pruefung im Code (lib/marketing/pruefung.ts): was dort
// gesperrt wurde, kostet keinen Modellaufruf. Das Urteil ist schemagebunden —
// freigeben, aendern oder sperren —, und „aendern“ nimmt der Rolle die
// Selbstfreigabe (lib/marketing/aktionenRepo.ts): dann liest du es.
//
// Mit Motor „abo“ fuer recht (seit 11.10.2026) wird diese Datei nicht
// gerufen: dann urteilt die Claude-Code-Routine (werkzeuge.ts urteil_abgeben)
// am selben Bezugsrahmen (rechtRahmen.ts).

import { frageModell } from "../llm/aufruf";
import { routeMarketing } from "../modelRouting";
import type { Pruefbare } from "./aktionen";
import { betreiberId } from "./betreiber";
import type { MarketingEinstellungen } from "./einstellungen";
import { MARKETING_LABEL_PRAEFIX } from "./kennzahlenLaden";
import { rechtRahmen } from "./rechtRahmen";

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["urteil", "gruende", "aenderung"],
  properties: {
    urteil: { type: "string", enum: ["freigeben", "aendern", "sperren"] },
    gruende: { type: "array", items: { type: "string" }, maxItems: 8 },
    aenderung: { type: "string" },
  },
};

export function zweiteMeinungFuer(einst: MarketingEinstellungen) {
  return async (p: Pruefbare) => {
    const userId = await betreiberId();
    if (!userId) throw new Error("kein Betreiber-Konto für die Kostenbuchung");
    const r = routeMarketing("stark", einst.modellStark);
    const system = [
      await rechtRahmen(),
      "",
      "Antworte als JSON nach dem Schema. „aenderung“ ist die konkrete Umformulierung (leer, wenn du freigibst).",
    ].join("\n");
    const frage = [
      `Aktion: ${p.eintrag.typ} — ${p.titel}`,
      "",
      ...p.texte.map((t, i) => `### Text ${i + 1} (${t.art})\n${t.text}`),
    ].join("\n");
    const a = await frageModell({
      userId,
      label: `${MARKETING_LABEL_PRAEFIX}recht`,
      model: r.model,
      system,
      frage,
      maxTokens: 2000,
      schema: SCHEMA,
      schemaName: "pruefung",
      notwendig: false,
      herkunft: r.grund,
    });
    const roh = JSON.parse(a.text) as { urteil?: string; gruende?: unknown; aenderung?: unknown };
    const urteil = roh.urteil === "freigeben" || roh.urteil === "sperren" ? roh.urteil : "aendern";
    return {
      urteil,
      gruende: Array.isArray(roh.gruende) ? roh.gruende.map(String).slice(0, 8) : [],
      aenderung: typeof roh.aenderung === "string" ? roh.aenderung.slice(0, 2000) : "",
    } as const;
  };
}
