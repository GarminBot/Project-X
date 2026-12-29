// Der Chat-Aufruf fuer BEIDE Anbieter — mit Werkzeugen, Verlauf und Bildern.
//
// ── WARUM UEBERSETZEN STATT UMBAUEN ─────────────────────────────────────────
// Die Werkzeug-Schleife in app/api/coach/route.ts und lib/chatbot.ts ist ueber
// fuenfzehn Sessions gehaertet worden: leere Text-Bloecke filtern, Abschluss-
// Aufruf, Rueckfall ohne Werkzeuge, Nachfassen bei zugesagter Planaenderung,
// Kuerzungs-Wiederholung. Jede dieser Regeln kam aus einem echten Vorfall.
//
// Sie auf ein neutrales Nachrichtenformat umzuschreiben hiesse, genau diesen
// Code anzufassen — mit hohem Risiko und ohne fachlichen Gewinn. Deshalb
// bleibt die Schleife ANTHROPIC-NATIV und diese Datei uebersetzt nur an der
// Grenze:
//
//   Anthropic-Modell  -> unveraendert durchreichen (byte-identisch zu vorher)
//   OpenRouter-Modell -> Anfrage nach OpenAI-Form, Antwort zurueck nach Anthropic
//
// Der Aufrufer merkt den Unterschied nicht. Er bekommt IMMER Anthropics
// Block-Form zurueck und kann `final.content.filter(b => b.type === "tool_use")`
// schreiben, egal welcher Anbieter geantwortet hat.
//
// ── EINE ANGENEHME FOLGE ────────────────────────────────────────────────────
// Weil der Verlauf Anthropic-nativ bleibt, ist der MANUELLE Not-Schalter auf
// Claude (Modellwahl auf /admin, COACH_CHAT_MODEL) mitten in einer laufenden
// Werkzeug-Schleife problemlos: Claude versteht die bereits gesammelten
// tool_use- und tool_result-Bloecke ohne Umweg. Automatisch kreuzt der
// Rueckfall seit Phase 4 nur noch INNERHALB von OpenRouter (GLM<->Flash).

import Anthropic from "@anthropic-ai/sdk";
import { brauchtAnbieterPinning } from "./zyklusSchutz";
import { budgetPruefen, spurLoggen, spurFehler, BudgetUeberschritten, fristMs } from "./kontext";
import { neuErzeugen } from "../ausgabeFilter";
import { sperreBeiGesamtbudget } from "../budget";
import { begrenzeChat } from "./eingabeGrenze";
import { ANTHROPIC_FRIST_MS, OPENROUTER_FRIST_MS, OPENROUTER_URL, uebersetzeStop, type SystemBlock } from "./aufruf";
import { anbieterListeFuer, brauchtReasoning, kannBilder, maxTokensFuer, rueckfallModellFuer } from "./modelle";
import { anbieterBlock } from "./openrouterBody";
import { protokolliereNutzung } from "../usage";
import { mitWiederholung, sicherungOffen, meldeFehlschlag, meldeErfolg, istZeitueberschreitung, AnbieterNichtErreichbar, type RueckfallGrund } from "./rueckfall";

export type ChatAnfrage = {
  model: string;
  /**
   * Fuer die Abrechnung eines FEHLGESCHLAGENEN Aufrufs.
   *
   * Die Erfolgszeile schreibt der Aufrufer (er kennt das Etikett und den
   * Cache-Modus). Ein Fehlschlag erreicht ihn aber nie — ohne diese Angabe
   * bliebe der teuerste Fall der stillste.
   */
  userId?: string;
  /** Etikett fuer Log und Abrechnung. */
  label?: string;
  /**
   * Denk-Aufwand fuer OpenRouter-Modelle. `false` schaltet ab.
   *
   * Getrennt von `thinking`, weil die beiden Anbieter das grundverschieden
   * ausdruecken: Anthropic ueber ein `thinking`-Objekt, OpenAI-foermige
   * Anbieter ueber `reasoning.effort`. Ein gemeinsames Feld haette einen
   * 400 erzeugt, sobald der falsche Anbieter drankommt.
   */
  reasoning?: "low" | "medium" | "high" | false;
  /**
   * Kein Ausweichen auf einen anderen Anbieter.
   *
   * Gesetzt fuer Athleten, die Zyklusdaten teilen — besondere Kategorie nach
   * Art. 9 DSGVO. Der Empfaenger muss dann im Voraus bestimmbar sein, sonst
   * laesst sich weder ein Verarbeitungsverzeichnis fuehren noch eine
   * Transfer-Folgenabschaetzung machen.
   *
   * Kostet Zuverlaessigkeit (gemessen 3/5 statt 5/5, wenn der erste Anbieter
   * drosselt) — deshalb nur fuer die betroffenen Athleten.
   */
  nurEinAnbieter?: boolean;
  /** Woher die Modellwahl kam — nur fuers Log (siehe modelRouting.ts). */
  herkunft?: string;
  /**
   * false = Nebenaufruf: erzeugt NICHT die Antwort an den Athleten und darf
   * bei ueberschrittenem Call-Budget abgebrochen werden. Vorgabe true, damit
   * ein neuer Aufrufer nie versehentlich abgeschnitten wird.
   */
  notwendig?: boolean;
  maxTokens: number;
  thinking?: Anthropic.MessageCreateParams["thinking"];
  system: string | SystemBlock[];
  /** Anthropic-Form. Server-Werkzeuge (Tool-Search) werden fuer OpenRouter entfernt. */
  tools?: Anthropic.ToolUnion[];
  toolChoice?: Anthropic.MessageCreateParams["tool_choice"];
  messages: Anthropic.MessageParam[];
  /**
   * Wird bei jedem Text-Stueck gerufen, sobald es ankommt.
   *
   * NUR fuer die beiden Stellen gedacht, die live an den Browser schicken
   * (Rueckfall und Abschluss-Antwort). Die Werkzeug-Runden der Schleife geben
   * ihn bewusst NICHT mit: dort ist der Text vorlaeufig und wird verworfen,
   * sobald ein Werkzeug im Spiel war — gestreamt bekaeme man ihn nicht zurueck.
   */
  onText?: (stueck: string) => void;
  /**
   * Wird gerufen, wenn ein NEUER Stream-Versuch startet, obwohl ueber onText
   * bereits Text floss — der Aufrufer soll sein Fragment verwerfen (der
   * naechste Versuch liefert die volle Antwort). Ohne onText nie gerufen.
   */
  onNeustart?: () => void;
};

export type ChatAntwort = {
  /** IMMER Anthropics Block-Form — auch wenn OpenRouter geantwortet hat. */
  content: Anthropic.ContentBlock[];
  stop_reason: string | null;
  /** Roh, wie der Anbieter ihn liefert. leseVerbrauch() versteht beide Formen. */
  usage: unknown;
  /** Was TATSAECHLICH gelaufen ist — kann nach einem Rueckfall abweichen. */
  model: string;
  provider: "anthropic" | string;
  dauerMs: number;
  rueckfall: boolean;
  /** Warum gewechselt wurde — nur gesetzt, wenn rueckfall true ist. */
  rueckfallGrund?: RueckfallGrund;
};

const istOpenRouter = (model: string) => model.includes("/");

// ── Anfrage: Anthropic -> OpenAI ────────────────────────────────────────────

type OaiNachricht =
  | { role: "system" | "user" | "assistant"; content: unknown; tool_calls?: unknown[] }
  | { role: "tool"; tool_call_id: string; content: string };

/**
 * Werkzeuge uebersetzen.
 *
 * ZWEI Dinge fallen dabei weg, beide Anthropic-eigen. Seit dem 26.08.
 * schickt coachTools() weder das eine noch das andere — die Filter bleiben
 * trotzdem stehen, denn sie kosten nichts und faengen den Tag ab, an dem
 * jemand Tool Search wieder einschaltet:
 *  - das Such-Werkzeug (`tool_search_tool_regex_*`) ist ein SERVER-Werkzeug,
 *    das nur Anthropic ausfuehrt. Bei OpenRouter gaebe es nichts, was es
 *    ausfuehrt.
 *  - `defer_loading` hat bei OpenRouter keine Entsprechung. Ein so markiertes
 *    Werkzeug waere dort schlicht unerreichbar.
 */
function werkzeugeNachOpenAi(tools: Anthropic.ToolUnion[] | undefined) {
  if (!tools?.length) return undefined;
  const raus = tools
    .filter((t): t is Anthropic.Tool => "input_schema" in t && typeof (t as Anthropic.Tool).name === "string")
    .map((t) => ({
      type: "function" as const,
      function: {
        name: t.name,
        description: t.description ?? "",
        parameters: t.input_schema,
      },
    }));
  return raus.length ? raus : undefined;
}

const alsText = (s: string | SystemBlock[]): string =>
  typeof s === "string" ? s : s.map((b) => b.text).join("\n\n");

/**
 * Verlauf uebersetzen — die knifflige Stelle.
 *
 * Anthropic haelt tool_use IM content-Array der assistant-Nachricht und
 * tool_result in einer USER-Nachricht. OpenAI hat `tool_calls` als eigenes
 * Feld der assistant-Nachricht und fuer jedes Ergebnis eine EIGENE Nachricht
 * mit `role: "tool"`.
 *
 * Eine Anthropic-user-Nachricht mit drei tool_result-Bloecken wird hier also
 * zu DREI OpenAI-Nachrichten. Genau das ist der Grund, warum die Uebersetzung
 * nicht 1:1 laufen kann.
 */
function nachrichtenNachOpenAi(system: string, messages: Anthropic.MessageParam[]): OaiNachricht[] {
  const raus: OaiNachricht[] = [{ role: "system", content: system }];

  for (const m of messages) {
    if (typeof m.content === "string") {
      raus.push({ role: m.role, content: m.content });
      continue;
    }
    const textTeile: unknown[] = [];
    const toolCalls: unknown[] = [];
    const toolErgebnisse: { id: string; inhalt: string }[] = [];

    for (const b of m.content) {
      if (b.type === "text") {
        if (b.text.trim()) textTeile.push({ type: "text", text: b.text });
      } else if (b.type === "image") {
        // Seit Phase 3 der TRAGENDE Pfad fuer jedes Chat-Foto — nicht mehr
        // die Vorsichtsmassnahme, als die dieser Block gebaut wurde: die
        // vision-Route liefert mit fremdErlaubt+ENABLE_OPENROUTER GLM
        // (bilder: true in lib/llm/modelle.ts), und beide Chat-Pfade routen
        // ein Bild genau dorthin. Die harte Sperre ist NICHT dieser Block,
        // sondern brauchtBilder im Routing: ein Modell ohne Bildverstaendnis
        // (DeepSeek) kommt hier nie an. Wer diesen Block entfernt, schickt
        // ein Foto OHNE Bildteil an GLM — die "erfundene Analyse ueber ein
        // Bild, das nie ankam". tests/multimodalOpenrouter.test.mjs nagelt
        // ihn deshalb am Quelltext fest.
        const q = b.source;
        if (q.type === "base64") {
          textTeile.push({ type: "image_url", image_url: { url: `data:${q.media_type};base64,${q.data}` } });
        } else if (q.type === "url") {
          textTeile.push({ type: "image_url", image_url: { url: q.url } });
        }
      } else if (b.type === "tool_use") {
        toolCalls.push({
          id: b.id,
          type: "function",
          function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) },
        });
      } else if (b.type === "tool_result") {
        const inhalt =
          typeof b.content === "string"
            ? b.content
            : (b.content ?? [])
                .map((c) => (c.type === "text" ? c.text : ""))
                .join("\n");
        toolErgebnisse.push({ id: b.tool_use_id, inhalt });
      }
      // server_tool_use / web_search_tool_result u.ae. werden bewusst
      // verworfen: sie sind Anthropic-eigen und haben drueben keine Rolle.
    }

    if (m.role === "assistant") {
      // Eine assistant-Nachricht OHNE Inhalt UND ohne tool_calls lehnen manche
      // Anbieter ab — dann lieber ganz weglassen.
      if (textTeile.length || toolCalls.length) {
        const eintrag: OaiNachricht = {
          role: "assistant",
          content: textTeile.length ? textTeile.map((t) => (t as { text?: string }).text ?? "").join("\n") : null,
        };
        if (toolCalls.length) (eintrag as { tool_calls?: unknown[] }).tool_calls = toolCalls;
        raus.push(eintrag);
      }
      continue;
    }

    // user: erst die Werkzeug-Ergebnisse (je eine eigene Nachricht), dann der Text.
    for (const e of toolErgebnisse) raus.push({ role: "tool", tool_call_id: e.id, content: e.inhalt });
    if (textTeile.length) {
      const nurText = textTeile.every((t) => (t as { type: string }).type === "text");
      raus.push({
        role: "user",
        content: nurText ? textTeile.map((t) => (t as { text: string }).text).join("\n") : textTeile,
      });
    }
  }
  return raus;
}

// ── Antwort: OpenAI -> Anthropic ────────────────────────────────────────────

/** finish_reason auf Anthropics Vokabular — die Schleife prueft darauf. */
// Dieselbe Uebersetzung wie in aufruf.ts und strukturiert.ts — jetzt aus EINER
// Quelle. Drei Kopien derselben Tabelle sind drei Stellen, an denen ein neuer
// finish_reason vergessen werden kann.
const stopGrund = uebersetzeStop;

function antwortNachAnthropic(j: Record<string, unknown>): { content: Anthropic.ContentBlock[]; stop_reason: string | null } {
  const wahl = (
    j.choices as
      | { message?: { content?: string | null; tool_calls?: { id: string; function?: { name?: string; arguments?: string } }[] }; finish_reason?: string }[]
      | undefined
  )?.[0];
  const content: Anthropic.ContentBlock[] = [];
  const text = (wahl?.message?.content ?? "").trim();
  if (text) content.push({ type: "text", text, citations: null } as Anthropic.ContentBlock);

  for (const c of wahl?.message?.tool_calls ?? []) {
    let eingabe: unknown = {};
    try {
      eingabe = JSON.parse(c.function?.arguments || "{}");
    } catch {
      // Kaputtes JSON in den Argumenten: leeres Objekt statt Absturz. Das
      // Werkzeug lehnt dann sauber ab, statt die ganze Runde zu reissen.
      console.warn(`Werkzeug ${c.function?.name}: Argumente nicht lesbar`);
    }
    content.push({ type: "tool_use", id: c.id, name: c.function?.name ?? "", input: eingabe } as Anthropic.ContentBlock);
  }
  return { content, stop_reason: stopGrund(wahl?.finish_reason) };
}

// ── Die beiden Wege ─────────────────────────────────────────────────────────

async function ueberAnthropic(a: ChatAnfrage, model: string, rueckfall: boolean): Promise<ChatAntwort> {
  const t0 = Date.now();
  const client = new Anthropic();
  // Eigene Frist statt Vercels Beil. Ohne sie lief dieser Pfad bis
  // maxDuration (auf /api/coach 300 s) — und wird die Function dort hart
  // abgeschnitten, endet der bereits offene Antwort-Stream einfach, ohne
  // dass ein catch greift. Der Athlet sieht dann eine LEERE Blase.
  const abbruch = new AbortController();
  const timer = setTimeout(() => abbruch.abort(), fristMs(ANTHROPIC_FRIST_MS));
  try {
    // Unveraendert `.stream()` wie bisher: bei grossem max_tokens der von
    // Anthropic empfohlene Weg.
    //
    // Das signal geht als ZWEITES Argument mit — client.messages.stream(body,
    // options) nimmt RequestOptions, und die tragen ein AbortSignal (im
    // .d.ts des SDK nachgelesen, nicht angenommen). Ohne diese Zeile waere
    // der AbortController oben reine Zierde.
    const stream = client.messages.stream(
      {
        model,
        // Gestreamt: hier gilt nur die Modell-Obergrenze, nicht die 21'333er-Decke.
        max_tokens: maxTokensFuer(model, a.maxTokens, { streaming: true }),
        ...(a.thinking ? { thinking: a.thinking } : {}),
        system: a.system as Anthropic.MessageCreateParams["system"],
        ...(a.tools ? { tools: a.tools } : {}),
        ...(a.toolChoice ? { tool_choice: a.toolChoice } : {}),
        messages: a.messages,
      },
      { signal: abbruch.signal },
    );
    if (a.onText) stream.on("text", (delta) => a.onText!(delta));
    const final = await stream.finalMessage();
    return {
      content: final.content,
      stop_reason: final.stop_reason,
      usage: final.usage,
      model,
      provider: "anthropic",
      dauerMs: Date.now() - t0,
      rueckfall,
    };
  } catch (err) {
    // Am ZUSTAND pruefen, nicht am Klassennamen: das SDK wirft bei einem
    // Abbruch APIUserAbortError, dessen `name` aber schlicht "Error" ist
    // (in Session 31 gemessen). Ein Namensvergleich haette hier nie
    // getroffen.
    if (abbruch.signal.aborted) {
      throw new Error(`Anthropic-Aufruf nach ${Date.now() - t0} ms abgebrochen (eigene Frist).`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * SSE lesen und dabei Text UND Werkzeug-Aufrufe zusammensetzen.
 *
 * Die fiese Stelle: OpenAI-foermige Anbieter schicken die Argumente eines
 * Werkzeugs STUECKWEISE ueber mehrere Deltas, zusammengehalten nur durch den
 * `index`. Wer die Stuecke nicht sammelt, bekommt abgeschnittenes JSON — und
 * das wuerde hier als "Werkzeug ohne Eingabe" durchgehen.
 */
async function lieseSse(
  res: Response,
  onText?: (s: string) => void,
): Promise<{ text: string; toolCalls: { id: string; name: string; args: string }[]; finish: string | null; usage: unknown; anbieter: string | null }> {
  const leser = res.body?.getReader();
  const dekoder = new TextDecoder();
  let puffer = "";
  let text = "";
  let finish: string | null = null;
  let usage: unknown = undefined;
  // Wer tatsaechlich bedient hat — steht in jedem Stueck. Bis zum 25.10.2026
  // verbuchte der gestreamte Weg (Web-Chat) stattdessen den ERSTEN Anbieter
  // der Liste, und die Anbieter-Auswertung in api_usage war fuer den Web-Chat
  // eine Behauptung statt einer Messung.
  let anbieter: string | null = null;
  const nachIndex = new Map<number, { id: string; name: string; args: string }>();

  while (leser) {
    const { done, value } = await leser.read();
    if (done) break;
    puffer += dekoder.decode(value, { stream: true });
    const zeilen = puffer.split("\n");
    // Die letzte Zeile kann unvollstaendig sein — sie bleibt im Puffer.
    puffer = zeilen.pop() ?? "";
    for (const zeile of zeilen) {
      const t = zeile.trim();
      if (!t.startsWith("data:")) continue;
      const roh = t.slice(5).trim();
      if (!roh || roh === "[DONE]") continue;
      let j: Record<string, unknown>;
      try {
        j = JSON.parse(roh);
      } catch {
        continue; // Kommentar-Zeile oder Fragment: ueberspringen.
      }
      if (j.usage) usage = j.usage;
      if (typeof j.provider === "string" && j.provider) anbieter = j.provider;
      const wahl = (
        j.choices as
          | {
              delta?: { content?: string | null; tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[] };
              finish_reason?: string | null;
            }[]
          | undefined
      )?.[0];
      if (!wahl) continue;
      if (wahl.finish_reason) finish = wahl.finish_reason;
      const stueck = wahl.delta?.content;
      if (stueck) {
        text += stueck;
        onText?.(stueck);
      }
      for (const tc of wahl.delta?.tool_calls ?? []) {
        const idx = tc.index ?? 0;
        const bisher = nachIndex.get(idx) ?? { id: "", name: "", args: "" };
        if (tc.id) bisher.id = tc.id;
        if (tc.function?.name) bisher.name = tc.function.name;
        if (tc.function?.arguments) bisher.args += tc.function.arguments;
        nachIndex.set(idx, bisher);
      }
    }
  }
  return { text, toolCalls: [...nachIndex.values()], finish, usage, anbieter };
}

async function ueberOpenRouter(a: ChatAnfrage): Promise<ChatAntwort> {
  const t0 = Date.now();
  const abbruch = new AbortController();
  const timer = setTimeout(() => abbruch.abort(), fristMs(OPENROUTER_FRIST_MS));
  try {
    // Art.-9-Schutz: bei eingewilligten Zyklusdaten wird auf EINEN Anbieter
    // gepinnt. Hier statt an den Aufrufstellen, damit es keine geben kann, die
    // ihn vergisst (lib/llm/zyklusSchutz.ts erklaert es ausfuehrlich).
    const gepinnt = await brauchtAnbieterPinning(a.userId);
    const res = await fetch(OPENROUTER_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: a.model,
        max_tokens: maxTokensFuer(a.model, a.maxTokens, { streaming: Boolean(a.onText) }),
        messages: nachrichtenNachOpenAi(alsText(a.system), a.messages),
        ...(werkzeugeNachOpenAi(a.tools) ? { tools: werkzeugeNachOpenAi(a.tools) } : {}),
        ...(a.toolChoice?.type === "none" ? { tool_choice: "none" } : {}),
        // Denken: standardmaessig AUS, vom Aufrufer einschaltbar.
        //
        // Ohne diese Zeile lieferte DeepSeek in 2 von 4 Testlaeufen null
        // Zeichen Text bei finish_reason "length" — Denk-Tokens zaehlen gegen
        // dasselbe max_tokens wie der sichtbare Text. Mit 20'000 statt 8192
        // ist dieser Engpass weg, deshalb ist Denken jetzt eine Entscheidung
        // des Routings statt eine feste Sperre.
        //
        // AUSNAHME wie in openrouterBody.ts: ein Modell mit Reasoning-PFLICHT
        // (GLM) beantwortet `enabled: false` mit 400 — live gemessen am
        // 27.08.2026. Liefert das Routing keinen Effort (vision) oder
        // ausdruecklich false (Drosselung), faellt so ein Modell auf "low"
        // statt auf die Abschaltung, die es nicht kennt. Ohne diese Zeile
        // waere GLM als Bild-Modell auf /admin waehlbar UND jeder Aufruf ein
        // Totalausfall.
        reasoning: a.reasoning
          ? { effort: a.reasoning }
          : brauchtReasoning(a.model)
            ? { effort: "low" }
            : { enabled: false },
        // Der Block lag hier als dritte Kopie. Jetzt aus openrouterBody.ts —
        // dieselbe Stelle, die auch das Anbieter-Pinning fuer Art.-9-Daten
        // durchsetzt. Eine vergessene Kopie hiesse: Zyklusdaten gehen doch an
        // einen beliebigen Anbieter, und zwar ohne Fehlermeldung.
        provider: anbieterBlock(a.model, a.nurEinAnbieter || gepinnt),
        usage: { include: true },
        // Nur streamen, wenn der Aufrufer den Text auch live weiterreicht.
        // Sonst waere es nur zusaetzliche Bruchstelle ohne Gewinn.
        ...(a.onText ? { stream: true } : {}),
      }),
      signal: abbruch.signal,
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      throw new Error(`OpenRouter ${res.status}: ${txt.slice(0, 300)}`);
    }

    if (a.onText) {
      const s = await lieseSse(res, a.onText);
      const content: Anthropic.ContentBlock[] = [];
      if (s.text.trim()) content.push({ type: "text", text: s.text.trim(), citations: null } as Anthropic.ContentBlock);
      for (const tc of s.toolCalls) {
        let eingabe: unknown = {};
        try {
          eingabe = JSON.parse(tc.args || "{}");
        } catch {
          console.warn(`Werkzeug ${tc.name}: gestreamte Argumente nicht lesbar`);
        }
        content.push({ type: "tool_use", id: tc.id, name: tc.name, input: eingabe } as Anthropic.ContentBlock);
      }
      return {
        content,
        stop_reason: stopGrund(s.finish),
        usage: s.usage,
        model: a.model,
        provider: s.anbieter ?? anbieterListeFuer(a.model)[0] ?? "openrouter",
        dauerMs: Date.now() - t0,
        rueckfall: false,
      };
    }

    const j = (await res.json()) as Record<string, unknown>;
    const { content, stop_reason } = antwortNachAnthropic(j);
    return {
      content,
      stop_reason,
      usage: j.usage,
      model: String(j.model ?? a.model),
      provider: String(j.provider ?? anbieterListeFuer(a.model)[0] ?? "openrouter"),
      dauerMs: Date.now() - t0,
      rueckfall: false,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Ein Chat-Aufruf. Antwortet IMMER in Anthropics Block-Form.
 *
 * Bei Fehler oder Fristueberschreitung auf einem fremden Modell uebernimmt das
 * OpenRouter-Gegenmodell (rueckfallModellFuer, Phase 4) — mit Bild nur, wenn es
 * Bilder kann. Gibt es kein taugliches Gegenmodell oder faellt auch das aus,
 * fliegt AnbieterNichtErreichbar; automatisch auf Anthropic geht nichts mehr.
 * Der Aufrufer sieht den Wechsel an `rueckfall` und `model` und sollte MIT
 * DIESEN Werten abrechnen, nicht mit dem urspruenglich gewaehlten.
 */
export async function chatAufruf(a: ChatAnfrage): Promise<ChatAntwort> {
  const label = a.label ?? "chat";
  const t0 = Date.now();
  // EIN Zaehlschritt pro chatAufruf — der Rueckfall unten ist derselbe
  // logische Aufruf mit einem anderen Anbieter, kein zweiter. Wuerde er
  // doppelt zaehlen, saehe eine Provider-Stoerung wie eine
  // Budget-Ueberschreitung aus, obwohl der Athlet genau eine Antwort bekommt.
  if (!budgetPruefen(label, a.notwendig !== false)) {
    throw new BudgetUeberschritten(label, 0, 0);
  }
  // Harte Notbremse der Installation (lib/budget.ts): KEIN Weg zum Modell
  // fuehrt an ihr vorbei — auch nicht ueber Bilder, Recherche, PDF oder Plan.
  await sperreBeiGesamtbudget(label, a.userId);
  // Kein Aufruf ueber 100'000 Token Eingabe, fuer jede Aufgabe (lib/llm/eingabeGrenze.ts).
  a = begrenzeChat(a, label);
  const fertig = (r: ChatAntwort, grund?: RueckfallGrund): ChatAntwort => {
    spurLoggen({
      label,
      model: r.model,
      provider: r.provider,
      dauerMs: r.dauerMs,
      stopReason: r.stop_reason,
      rueckfallVon: r.rueckfall ? a.model : undefined,
      rueckfallGrund: r.rueckfall ? grund : undefined,
      herkunft: a.herkunft,
    });
    if (r.rueckfall) r.rueckfallGrund = grund;
    return r;
  };
  if (!istOpenRouter(a.model)) return fertig(await ueberAnthropic(a, a.model, false));

  // ── JEDER NEUE STREAM-VERSUCH MELDET SICH (Review-Befund Phase 4) ────────
  //
  // Bricht ein Stream NACH den ersten Tokens ab (Fristablauf, Netzabbruch),
  // hat der Aufrufer den Teiltext schon gesehen — und der naechste Versuch
  // (mitWiederholung ODER Kreuz-Rueckfall) streamt eine VOLLE zweite Antwort
  // hinterher. Ohne dieses Signal klebte der Halbsatz vor der Vollantwort und
  // wurde so auch PERSISTIERT. Der Wrapper merkt sich, ob Text floss; jeder
  // Versuch laeuft durch `versuch()`, das vor einem Neustart onNeustart ruft —
  // EINE Stelle fuer beide Wiederholungswege.
  let textFloss = false;
  const mitNeustart: ChatAnfrage = a.onText
    ? {
        ...a,
        onText: (stueck: string) => {
          // Nur echter Text zaehlt: ein Anbieter, der vor einem
          // Werkzeug-Aufruf Leerzeichen streamt, ist kein Abbruch, und der
          // Hinweis "Der erste Anlauf brach ab" waere dann falsch.
          if (stueck.trim()) textFloss = true;
          a.onText!(stueck);
        },
      }
    : a;
  const versuch = (model: string): Promise<ChatAntwort> => {
    if (textFloss) {
      a.onNeustart?.();
      textFloss = false;
    }
    return ueberOpenRouter(model === a.model ? mitNeustart : { ...mitNeustart, model });
  };

  // ── TOOL_CHOICE "NONE" HAELT NICHT JEDER ANBIETER EIN ────────────────────
  //
  // Der Abschluss-Aufruf der Chat-Schleifen (und der proaktiven Runde)
  // verlangt mit tool_choice "none" eine Textantwort. DeepSeek V4.1 Flash
  // lieferte dort trotzdem einen Werkzeug-Aufruf und keinen Text — belegt in
  // den Vercel-Logs: Alain 26.10. 13:55 UTC und Oswald 29.10. 18:32 UTC, beide
  // Male drei Werkzeug-Runden und dann "stop=tool_use" im Abschluss. Der
  // Athlet las "Da ist bei mir gerade etwas schiefgelaufen", obwohl die
  // Werkzeuge gelaufen waren.
  //
  // Dann EIN zweiter Anlauf ganz ohne Werkzeuge: ohne Werkzeug-Definition
  // kann kein Anbieter einen Aufruf liefern. Aufrufe und Ergebnisse gehen
  // dabei als Text mit (verlaufOhneWerkzeuge) — ein Verlauf mit
  // tool_use-Bloecken braucht das tools-Feld (siehe lib/proaktivRunde.ts),
  // und das Modell soll trotzdem sagen koennen, was es getan hat.
  //
  // Nur bei "none": in den Werkzeug-Runden ist ein Aufruf ohne Text der
  // Normalfall.
  //
  // Derselbe Fehler in anderer Schreibweise (29.12.2026): der Aufruf steht als
  // TEXT da ("<DSML invoke name=…>"). In der Gespraechsprobe kam er nach drei
  // Runden Durchrechnen, und der Athlet sollte seine Nachricht noch einmal
  // schicken. Was daneben steht, ist vorlaeufig wie der Text vor jedem Aufruf.
  const ohneAntwort = (text: string): boolean => !text.trim() || neuErzeugen(text)?.grund === "werkzeug-aufruf";
  const textZwang = async (r: ChatAntwort, modell: string): Promise<ChatAntwort> => {
    if (a.toolChoice?.type !== "none" || !ohneAntwort(textAus(r.content))) return r;
    console.warn(`[llm] ${modell} hat tool_choice "none" uebergangen (stop=${r.stop_reason}) — zweiter Anlauf ohne Werkzeuge.`);
    // Der verworfene Anlauf ist abgerechnet; der Aufrufer bucht nur den, den er
    // zurueckbekommt — ohne diese Zeile bliebe er unsichtbar.
    if (a.userId) {
      await protokolliereNutzung({
        userId: a.userId,
        model: r.model,
        label,
        usage: r.usage,
        provider: r.provider,
        durationMs: r.dauerMs,
        ...(r.rueckfall ? { fallbackFrom: a.model, fallbackGrund: r.rueckfallGrund ?? null } : {}),
      }).catch(() => {});
    }
    const ohne: ChatAnfrage = {
      ...mitNeustart,
      model: modell,
      tools: undefined,
      toolChoice: undefined,
      messages: verlaufOhneWerkzeuge(a.messages),
    };
    // Jeder Versuch durch denselben Neustart-Schutz wie versuch(): bricht der
    // Strom nach den ersten Woertern ab und mitWiederholung setzt neu an, darf
    // der Halbsatz nicht vor der vollen Antwort kleben bleiben.
    const versuchOhne = (): Promise<ChatAntwort> => {
      if (textFloss) {
        a.onNeustart?.();
        textFloss = false;
      }
      return ueberOpenRouter(ohne);
    };
    const t2 = Date.now();
    let r2: ChatAntwort;
    try {
      r2 = await mitWiederholung(versuchOhne, { label, model: modell });
    } catch (err) {
      // Auch der gescheiterte zweite Anlauf bekommt seine Nullzeile — wie die
      // Fehlversuche unten, sonst verschwaende er spurlos aus api_usage.
      spurFehler(label, `${modell} (ohne Werkzeuge)`, err);
      if (a.userId) {
        await protokolliereNutzung({
          userId: a.userId,
          model: modell,
          label,
          usage: {},
          provider: anbieterListeFuer(modell)[0] ?? "openrouter",
          durationMs: Date.now() - t2,
          fallbackGrund: istZeitueberschreitung(err) ? "timeout" : "provider_fehler",
        }).catch(() => {});
      }
      throw err;
    }
    return fertig({ ...r2, rueckfall: r.rueckfall }, r.rueckfallGrund);
  };

  // ── KREUZ-RUECKFALL (Phase 4 des GLM-Umbaus, 28.08.) ─────────────────────
  //
  // Faellt das gewaehlte OpenRouter-Modell aus, uebernimmt das GEGENMODELL
  // (Flash<->GLM, rueckfallModellFuer) — anderes Labor, andere Anbieter,
  // gleichwertig stark. Das ersetzt den Wurf vom 18.08.: dessen Begruendung
  // ("der Athlet bekam eine Antwort mit kleinerem Modell, ohne Denken, und
  // hielt den Coach fuer duemmer geworden") traf den Haiku-Rueckfall — auf
  // GLM/Flash trifft sie nicht, beide liegen im AA-Index UEBER Sonnet.
  // Automatisch auf Anthropic geht weiterhin NICHTS (Betreiber-Entscheid:
  // Haiku ist extrem teuer; Anthropic bleibt der manuelle Not-Schalter).
  //
  // Mit Bild nur, wenn das Gegenmodell Bilder kann: ein Foto an Flash
  // (bilder: false) waere die erfundene Analyse ueber ein Bild, das nie
  // ankam. Dann lieber der ehrliche Fehler.
  const kreuzOderFehler = async (grund: RueckfallGrund, urspruenglich?: unknown): Promise<ChatAntwort> => {
    const gegen = rueckfallModellFuer(a.model);
    const mitBild = hatBilder(a.messages);
    if (!gegen || sicherungOffen(gegen) || (mitBild && !kannBilder(gegen))) {
      throw new AnbieterNichtErreichbar(a.model, grund, urspruenglich ? { cause: urspruenglich } : undefined);
    }
    console.error(`[llm] ${a.model} fehlgeschlagen (${grund}), Kreuz-Rueckfall auf ${gegen}`);
    // Ab HIER messen, nicht ab t0 — sonst truege die Fehlzeile unten die
    // Primaerdauer noch einmal, und die Frist-Kalibrierung misst genau das
    // Falsche, worum es ihr geht (Review-Befund Phase 4, Runde 3).
    const t1 = Date.now();
    try {
      const r = await mitWiederholung(() => versuch(gegen), { label, model: gegen });
      meldeErfolg(gegen);
      r.rueckfall = true;
      return textZwang(fertig(r, grund), gegen);
    } catch (err2) {
      const eigenesBudget2 = err2 instanceof Error && err2.name === "ZeitbudgetErschoepft";
      if (!eigenesBudget2) meldeFehlschlag(gegen);
      spurFehler(label, `${a.model} -> ${gegen}`, err2);
      // Dieselbe Nullzeile wie fuer den Primaerversuch (Begruendung dort):
      // ein bis zu 120 s langer, moeglicherweise abgerechneter Request darf
      // nicht spurlos aus api_usage verschwinden. fallbackFrom unterscheidet
      // die beiden 0-Token-Zeilen desselben Zuges (die Primaerzeile laesst es
      // null). Bei ZeitbudgetErschoepft keine Zeile: fristMs wirft VOR dem
      // fetch, es wurde nichts abgesetzt.
      if (a.userId && !eigenesBudget2) {
        await protokolliereNutzung({
          userId: a.userId,
          model: gegen,
          label,
          usage: {},
          provider: anbieterListeFuer(gegen)[0] ?? "openrouter",
          durationMs: Date.now() - t1,
          fallbackFrom: a.model,
          fallbackGrund: istZeitueberschreitung(err2) ? "timeout" : "provider_fehler",
        }).catch(() => {});
      }
      throw new AnbieterNichtErreichbar(a.model, grund, { cause: err2 });
    }
  };

  // Sicherung: laeuft der Anbieter gerade durchgehend ins Leere, wird gar
  // nicht erst die Frist abgewartet — direkt zum Gegenmodell.
  if (sicherungOffen(a.model)) {
    spurFehler(label, a.model, "Sicherung offen (Anbieter faellt gerade durchgehend aus)");
    return kreuzOderFehler("provider_fehler");
  }

  let primaer: ChatAntwort;
  try {
    // GENAU EIN Wiederholungsversuch bei einem voruebergehenden Fehler
    // (429, 5xx, Netz). Bei 401/400 waere er nur doppelte Wartezeit.
    primaer = fertig(await mitWiederholung(() => versuch(a.model), { label, model: a.model }));
    meldeErfolg(a.model);
  } catch (err) {
    // Unser EIGENES Zeitbudget ist nicht die Schuld des Anbieters. Wuerde es
    // hier mitzaehlen, oeffnete eine Reihe knapper Anfragen die Sicherung und
    // sperrte das Modell danach fuer alle — obwohl es nie geantwortet hat,
    // weil wir nie gefragt haben.
    const eigenesBudget = err instanceof Error && err.name === "ZeitbudgetErschoepft";
    if (!eigenesBudget) meldeFehlschlag(a.model);
    const grund: RueckfallGrund = istZeitueberschreitung(err) ? "timeout" : "provider_fehler";
    const dauerMs = Date.now() - t0;
    spurFehler(label, a.model, err);

    // ── DER GESCHEITERTE VERSUCH BEKOMMT EINE ZEILE ────────────────────────
    //
    // Zwei Gruende. Erstens rechnet OpenRouter eine serverseitig fertige
    // Generierung sehr wahrscheinlich auch dann ab, wenn wir die Verbindung
    // trennen — ein Timeout waere dann unsichtbar teuer. Zweitens war die
    // Frist-Kalibrierung bisher eine Vermutung: mit der echten Dauer in der
    // Zeile ist sie beim naechsten Mal gemessen.
    //
    // Null Tokens, damit die Kostensumme nicht verfaelscht wird — was zaehlt,
    // sind `fallback_grund` und `duration_ms`.
    if (a.userId) {
      await protokolliereNutzung({
        userId: a.userId,
        model: a.model,
        label,
        usage: {},
        provider: anbieterListeFuer(a.model)[0] ?? "openrouter",
        durationMs: dauerMs,
        fallbackGrund: grund,
      }).catch(() => {});
    }

    // Eigenes Zeitbudget erschoepft: dann hat auch das Gegenmodell keine
    // Zeit — ehrlicher Fehler statt eines zweiten Versuchs, der garantiert
    // in dieselbe Grenze laeuft.
    if (eigenesBudget) throw new AnbieterNichtErreichbar(a.model, grund, { cause: err });
    // Sonst: Kreuz-Rueckfall auf das Gegenmodell (siehe kreuzOderFehler
    // oben). KEIN automatischer Anthropic-Aufruf — bleibt der manuelle
    // Not-Schalter (Modellwahl auf /admin, COACH_CHAT_MODEL).
    return kreuzOderFehler(grund, err);
  }
  // Ausserhalb des try: scheitert erst der zweite Anlauf, ist das kein
  // Ausfall des Primaermodells, und der Kreuz-Rueckfall waere der falsche Weg.
  return textZwang(primaer, a.model);
}

/**
 * Der Verlauf ohne Werkzeug-Bloecke, fuer den zweiten Anlauf des Text-Zwangs
 * (chatAufruf, textZwang).
 *
 * Ein Aufruf wird zu einem Satz des Coachs, ein Ergebnis zu Text in der
 * folgenden Nachricht — beides mit dem Namen des Werkzeugs, damit das Modell
 * sagen kann, was es getan hat. Bilder und Text bleiben, wie sie sind.
 */
export function verlaufOhneWerkzeuge(messages: Anthropic.MessageParam[]): Anthropic.MessageParam[] {
  const namen = new Map<string, string>();
  const raus: Anthropic.MessageParam[] = [];
  for (const m of messages) {
    if (typeof m.content === "string") {
      raus.push(m);
      continue;
    }
    const bloecke: (Anthropic.TextBlockParam | Anthropic.ImageBlockParam)[] = [];
    for (const b of m.content) {
      if (b.type === "text") {
        if (b.text.trim()) bloecke.push({ type: "text", text: b.text });
      } else if (b.type === "image") {
        bloecke.push(b);
      } else if (b.type === "tool_use") {
        namen.set(b.id, b.name);
        bloecke.push({ type: "text", text: `(Werkzeug ${b.name} ausgefuehrt.)` });
      } else if (b.type === "tool_result") {
        const inhalt =
          typeof b.content === "string"
            ? b.content
            : (b.content ?? []).map((c) => (c.type === "text" ? c.text : "")).join("\n");
        bloecke.push({ type: "text", text: `Ergebnis von ${namen.get(b.tool_use_id) ?? "einem Werkzeug"}:\n${inhalt}` });
      }
    }
    if (bloecke.length) raus.push({ role: m.role, content: bloecke });
  }
  return raus;
}

/**
 * Traegt der Verlauf irgendwo ein Bild? Entscheidet, ob der Kreuz-Rueckfall
 * ueberhaupt versucht werden darf — das Gegenmodell muss es tragen koennen.
 */
const hatBilder = (messages: Anthropic.MessageParam[]): boolean =>
  messages.some((m) => Array.isArray(m.content) && m.content.some((b) => (b as { type?: string }).type === "image"));

/** Text aus Anthropic-Bloecken — leere Bloecke fallen weg. */
export const textAus = (bloecke: Anthropic.ContentBlock[]): string =>
  bloecke
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
