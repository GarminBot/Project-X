// Aufrufe mit erzwungenem Antwort-Schema, Bild oder Dokument.
//
// ── WAS HIER ZUSAMMENKOMMT ──────────────────────────────────────────────────
// Sieben Stellen bauten ihren Anthropic-Client bisher selbst: Essensfoto,
// Naehrstoff-Urteil, Naehrwertziele (zweimal), Uhr-Schrittfolge, Plan-Erstellung
// und die PDF-Auswertung. Alle machen im Kern dasselbe — Inhalt rein, JSON nach
// Schema raus — und unterscheiden sich nur in Details, die hier Parameter sind:
// Bild statt Text, Dokument statt Text, Streaming statt einem Rutsch, eine
// eigene Frist.
//
// ── WARUM GETRENNT VON aufruf.ts UND chatAufruf.ts ──────────────────────────
// aufruf.ts ist Text rein / Text raus und kann BEIDE Anbieter. chatAufruf.ts
// kann Werkzeuge und Verlauf, ebenfalls beide. Diese Datei ist bewusst
// ANTHROPIC-ONLY: erzwungene Schemas, Dokumente und Bilder haben bei OpenRouter
// eine andere Form (response_format, andere Inhaltsteile), und keiner der
// Aufrufer hier darf heute ein fremdes Modell bekommen — die Bild-Sperre und
// `fremdErlaubt` in lib/llm/modelle.ts sorgen dafuer.
//
// Verlassen wollen wir uns darauf trotzdem nicht: `pruefeAnthropic` unten wirft
// laut, wenn doch eine OpenRouter-ID ankommt. Ohne diese Pruefung ginge sie an
// Anthropic und ergaebe einen 404 — in einem Hintergrund-Job, wo ihn niemand
// sieht. Genau diese stille Fehlerklasse ist der Grund fuer den ganzen Umbau.

import Anthropic from "@anthropic-ai/sdk";
import { anbieterVon, modellLabel } from "./modelle";
import { protokolliereNutzung } from "../usage";
import { budgetPruefen, spurLoggen, spurFehler, BudgetUeberschritten } from "./kontext";
import type { SystemBlock } from "./aufruf";

/** Ein Teil der Nutzernachricht. */
export type InhaltsTeil =
  | { art: "text"; text: string }
  | { art: "bild"; mediaType: "image/jpeg" | "image/png" | "image/webp"; base64: string }
  | { art: "dokument"; mediaType: "application/pdf"; base64: string };

export type StrukturAnfrage = {
  /**
   * Fuer die Kostenzeile. Fehlt er, wird NICHT protokolliert — das ist bewusst
   * moeglich, weil api_usage einen Fremdschluessel auf users hat und ein
   * Aufruf ohne Athletenbezug sonst gar nicht laufen koennte.
   */
  userId?: string;
  /** Label in api_usage ("meal", "plan", "ernaehrung", …). */
  label: string;
  /**
   * false = Nebenaufruf: erzeugt NICHT die Antwort an den Athleten und darf
   * bei ueberschrittenem Call-Budget abgebrochen werden. Vorgabe true, damit
   * ein neuer Aufrufer nie versehentlich abgeschnitten wird.
   */
  notwendig?: boolean;
  /** Woher die Modellwahl kam — nur fuers Log (siehe modelRouting.ts). */
  herkunft?: string;
  model: string;
  maxTokens: number;
  /**
   * Wird unveraendert durchgereicht. Die Form unterscheidet sich je Modell und
   * ist genau die Stelle, an der ein Copy-Paste einen 400er erzeugt — deshalb
   * kommt sie vom Routing (denkenFuer) und wird hier nicht geraten.
   */
  thinking?: Anthropic.MessageCreateParams["thinking"];
  /**
   * String oder Anthropics Block-Form. Die Bloecke sind kein Luxus: sie tragen
   * die Cache-Breakpoints, und ein Flachklopfen zu einem String wuerde die
   * Ersparnis lautlos kosten.
   */
  system: string | SystemBlock[];
  inhalt: InhaltsTeil[];
  /** Erzwungenes Antwort-Schema. Ohne Angabe kommt freier Text zurueck. */
  schema?: Record<string, unknown>;
  /**
   * Eigene Frist. Der AUFRUFER haelt den Controller, damit er im catch am
   * `signal.aborted` zweifelsfrei erkennt, dass SEINE Frist abgelaufen ist —
   * das SDK wirft APIUserAbortError, und auf den Namen der Fehlerklasse zu
   * tippen ist genau einmal schiefgegangen.
   */
  signal?: AbortSignal;
  /**
   * Streaming statt einem Rutsch. Anthropic empfiehlt es ab grossem max_tokens
   * (vermeidet SDK-seitige Anfrage-Timeouts). `onText` sieht dabei mit, wieviel
   * schon angekommen ist — die einzige Zahl, an der sich nach einem Abbruch
   * ablesen laesst, ob die Zeit im Prefill oder in der Ausgabe verging.
   */
  stream?: boolean;
  onText?: (stueck: string) => void;
};

export type StrukturAntwort = {
  text: string;
  stopReason: string | null;
  usage: Anthropic.Usage;
  model: string;
  dauerMs: number;
};

function pruefeAnthropic(model: string, label: string): void {
  if (anbieterVon(model) !== "anthropic") {
    throw new Error(
      `${label}: ${modellLabel(model)} kann dieser Pfad nicht ausfuehren (erzwungenes Schema/Bild/Dokument gibt es hier nur bei Anthropic). ` +
        "Das Routing haette das verhindern muessen — siehe fremdErlaubt in lib/llm/modelle.ts.",
    );
  }
}

function nachAnthropic(teile: InhaltsTeil[]): Anthropic.ContentBlockParam[] {
  return teile.map((t) => {
    if (t.art === "text") return { type: "text" as const, text: t.text };
    if (t.art === "bild") {
      return { type: "image" as const, source: { type: "base64" as const, media_type: t.mediaType, data: t.base64 } };
    }
    return { type: "document" as const, source: { type: "base64" as const, media_type: t.mediaType, data: t.base64 } };
  });
}

/**
 * Ein Aufruf mit Schema, Bild oder Dokument.
 *
 * Protokolliert den Verbrauch selbst — genau wie frageModell. Vorher taten das
 * von diesen sieben Aufrufern SECHS nicht, und der teuerste Einzelaufruf des
 * Projekts lief damit an der Kostenerfassung UND am Budget-Waechter vorbei.
 */
export async function strukturierterAufruf(a: StrukturAnfrage): Promise<StrukturAntwort> {
  pruefeAnthropic(a.model, a.label);
  if (!budgetPruefen(a.label, a.notwendig !== false)) {
    throw new BudgetUeberschritten(a.label, 0, 0);
  }
  const t0 = Date.now();
  const client = new Anthropic();
  const params: Anthropic.MessageCreateParamsNonStreaming = {
    model: a.model,
    max_tokens: a.maxTokens,
    ...(a.thinking ? { thinking: a.thinking } : {}),
    system: a.system as Anthropic.MessageCreateParams["system"],
    messages: [{ role: "user", content: nachAnthropic(a.inhalt) }],
    ...(a.schema ? { output_config: { format: { type: "json_schema" as const, schema: a.schema } } } : {}),
  };

  let antwort: Anthropic.Message;
  try {
    if (a.stream) {
      const stream = client.messages.stream(params, a.signal ? { signal: a.signal } : undefined);
      if (a.onText) stream.on("text", (stueck) => a.onText!(stueck));
      antwort = await stream.finalMessage();
    } else {
      antwort = await client.messages.create(params, a.signal ? { signal: a.signal } : undefined);
    }
  } catch (err) {
    // Ohne diese Zeile verschwindet ein gescheiterter Aufruf spurlos aus dem
    // Log, obwohl er gegen das Budget gezaehlt hat.
    spurFehler(a.label, a.model, err);
    throw err;
  }

  const text = (antwort.content ?? [])
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");

  if (a.userId) {
    // Wirft nie — Buchfuehrung darf die Antwort nicht kippen.
    await protokolliereNutzung({
      userId: a.userId,
      model: a.model,
      label: a.label,
      usage: antwort.usage,
      provider: "anthropic",
      durationMs: Date.now() - t0,
    });
  }

  spurLoggen({
    label: a.label,
    model: a.model,
    provider: "anthropic",
    dauerMs: Date.now() - t0,
    stopReason: antwort.stop_reason,
    input: antwort.usage.input_tokens,
    cacheRead: antwort.usage.cache_read_input_tokens ?? undefined,
    output: antwort.usage.output_tokens,
    herkunft: a.herkunft,
  });
  return { text, stopReason: antwort.stop_reason ?? null, usage: antwort.usage, model: a.model, dauerMs: Date.now() - t0 };
}
