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
// aufruf.ts ist Text rein / Text raus. chatAufruf.ts kann Werkzeuge und
// Verlauf. Diese Datei kann erzwungene Schemata, Bilder und Dokumente — alle
// drei koennen BEIDE Anbieter bedienen, aber in unterschiedlicher Form.
//
// Anthropic: output_config.format.json_schema, Bild-/Dokument-Bloecke im
// Content-Array. OpenRouter: response_format.json_schema, Text als String.
// Beides steht unten, die Weiche ist eine Zeile.
//
// WAS NUR ANTHROPIC KANN: Bilder und Dokumente. DeepSeek hat gar kein
// Bildverstaendnis (input_modalities: ["text"], live geprueft), und eine
// PDF-Auswertung gibt es dort nicht. pruefeFaehigkeit unten wirft deshalb
// laut, wenn ein Anhang bei einem fremden Modell ankommt — ohne diese Pruefung
// waere es ein stiller Ausfall in einem Hintergrund-Job.

import Anthropic from "@anthropic-ai/sdk";
import { anbieterVon, anbieterListeFuer, maxTokensFuer, modellLabel } from "./modelle";
import { ANTHROPIC_FRIST_MS, OPENROUTER_FRIST_MS, OPENROUTER_URL, uebersetzeStop } from "./aufruf";
import { protokolliereNutzung } from "../usage";
import { budgetPruefen, fristMs, spurLoggen, spurFehler, BudgetUeberschritten } from "./kontext";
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

/**
 * Was NUR Anthropic kann — und was inzwischen beide koennen.
 *
 * Frueher stand hier eine pauschale Sperre gegen jedes fremde Modell. Das war
 * zu grob: ein erzwungenes JSON-Schema koennen die OpenRouter-Anbieter unserer
 * Liste ebenfalls (live geprueft, response_format json_schema). Nur Bilder und
 * Dokumente bleiben Anthropic vorbehalten — DeepSeek hat gar kein
 * Bildverstaendnis (input_modalities: ["text"]), und eine PDF-Auswertung gibt
 * es dort nicht.
 */
function pruefeFaehigkeit(model: string, label: string, inhalt: InhaltsTeil[]): void {
  if (anbieterVon(model) === "anthropic") return;
  const anhang = inhalt.find((t) => t.art !== "text");
  if (!anhang) return;
  throw new Error(
    `${label}: ${modellLabel(model)} kann ${anhang.art === "bild" ? "keine Bilder" : "keine Dokumente"} lesen. ` +
      "Das Routing haette das verhindern muessen — siehe brauchtBilder in lib/llm/modelle.ts.",
  );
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
  pruefeFaehigkeit(a.model, a.label, a.inhalt);
  if (!budgetPruefen(a.label, a.notwendig !== false)) {
    throw new BudgetUeberschritten(a.label, 0, 0);
  }
  if (anbieterVon(a.model) !== "anthropic") return ueberOpenRouter(a);
  const t0 = Date.now();
  const client = new Anthropic();
  // Eigene Frist, wenn der Aufrufer keine mitgibt. Ohne sie lief dieser
  // Zweig bis zu Vercels Beil — und ein harter Abbruch umgeht jedes catch
  // und finally, es bliebe also weder Antwort noch Spur.
  const eigener = new AbortController();
  const timer = a.signal ? null : setTimeout(() => eigener.abort(), fristMs(ANTHROPIC_FRIST_MS));
  const signal = a.signal ?? eigener.signal;
  const params: Anthropic.MessageCreateParamsNonStreaming = {
    model: a.model,
    // GEKLAMMERT wie in aufruf.ts und chatAufruf.ts: ein max_tokens ueber
    // der Modellgrenze ist ein 400, kein stilles Kappen. Heute liegt jeder
    // strukturierte Aufrufer (2000-16000) unter jeder Grenze; ein kuenftiges
    // Modell mit kleiner Ausgabegrenze wuerde hier sonst jede Anfrage
    // abweisen.
    max_tokens: maxTokensFuer(a.model, a.maxTokens, { streaming: Boolean(a.stream) }),
    ...(a.thinking ? { thinking: a.thinking } : {}),
    system: a.system as Anthropic.MessageCreateParams["system"],
    messages: [{ role: "user", content: nachAnthropic(a.inhalt) }],
    ...(a.schema ? { output_config: { format: { type: "json_schema" as const, schema: a.schema } } } : {}),
  };

  let antwort: Anthropic.Message;
  try {
    if (a.stream) {
      const stream = client.messages.stream(params, { signal });
      if (a.onText) stream.on("text", (stueck) => a.onText!(stueck));
      antwort = await stream.finalMessage();
    } else {
      antwort = await client.messages.create(params, { signal });
    }
  } catch (err) {
    // Ohne diese Zeile verschwindet ein gescheiterter Aufruf spurlos aus dem
    // Log, obwohl er gegen das Budget gezaehlt hat.
    spurFehler(a.label, a.model, err);
    if (eigener.signal.aborted) {
      // Am ZUSTAND erkannt, nicht am Klassennamen: das SDK wirft
      // APIUserAbortError, dessen `name` aber schlicht "Error" ist.
      throw new Error(`${modellLabel(a.model)}: Aufruf nach ${Date.now() - t0} ms abgebrochen (eigene Frist).`);
    }
    throw err;
  } finally {
    // Sonst haelt der Timer die Function offen, nachdem die Arbeit fertig ist.
    if (timer) clearTimeout(timer);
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


// ── OPENROUTER: erzwungenes Schema in OpenAI-Form ──────────────────────────
//
// Live geprueft: DeepInfra (unser Flash-Anbieter) und die Pro-Anbieter unserer
// Liste unterstuetzen `response_format: { type: "json_schema" }` — genau das,
// was diese Pfade brauchen. Der guenstigste Pro-Anbieter (DeepSeek selbst)
// kann es NICHT und steht deshalb nicht in der Liste.

/** SSE lesen und die Textstuecke durchreichen. */
async function leseStrom(res: Response, onText?: (t: string) => void) {
  const leser = res.body?.getReader();
  if (!leser) throw new Error("OpenRouter: kein Antwortstrom");
  const dec = new TextDecoder();
  let rest = "";
  let text = "";
  let usage: unknown = null;
  let finish: string | null = null;
  // Der tatsaechlich servierende Anbieter, aus demselben Grund wie im
  // nicht-gestreamten Zweig: ohne ihn schreibt api_usage.provider den ERSTEN
  // Eintrag der Kandidatenliste — also eine Vermutung in genau der Spalte, die
  // nach einem Vorfall beantworten soll, wer serviert hat. OpenRouter schickt
  // das Feld auf oberster Ebene, nicht im choices-Objekt.
  let provider: string | null = null;
  for (;;) {
    const { done, value } = await leser.read();
    if (done) break;
    rest += dec.decode(value, { stream: true });
    const zeilen = rest.split(String.fromCharCode(10));
    rest = zeilen.pop() ?? "";
    for (const z of zeilen) {
      if (!z.startsWith("data: ")) continue;
      const roh = z.slice(6).trim();
      if (roh === "[DONE]") continue;
      let j: Record<string, unknown>;
      try { j = JSON.parse(roh); } catch { continue; }
      const w = (j.choices as Array<Record<string, unknown>> | undefined)?.[0];
      const stueck = (w?.delta as { content?: string } | undefined)?.content;
      if (stueck) { text += stueck; onText?.(stueck); }
      if (w?.finish_reason) finish = String(w.finish_reason);
      if (j.usage) usage = j.usage;
      if (typeof j.provider === "string") provider = j.provider;
    }
  }
  return { text, usage, finish, provider };
}

/** Leerzeile als Trenner zwischen den Textteilen. */
const TRENNER = String.fromCharCode(10, 10);

async function ueberOpenRouter(a: StrukturAnfrage): Promise<StrukturAntwort> {
  const t0 = Date.now();
  const schluessel = process.env.OPENROUTER_API_KEY;
  if (!schluessel) throw new Error(`${a.label}: OPENROUTER_API_KEY fehlt.`);

  // Nur Text — Bilder und Dokumente hat pruefeFaehigkeit schon abgewiesen.
  const inhalt = a.inhalt.map((t) => (t.art === "text" ? t.text : "")).join(TRENNER);
  const system = typeof a.system === "string" ? a.system : a.system.map((b) => b.text).join(TRENNER);

  // Eigene Frist statt endlosem Warten. Ein uebergebenes Signal (Plan-Frist)
  // hat Vorrang — sonst kaeme der Abbruch aus der falschen Ecke und die
  // Fehlermeldung waere irrefuehrend.
  const eigener = new AbortController();
  // fristMs statt der rohen Konstante — wie in aufruf.ts und chatAufruf.ts.
  //
  // Dieser Weg ist aus dem CHAT erreichbar (manage_nutrition_targets ->
  // nutritionStore -> strukturierterAufruf), laeuft also innerhalb der Spur
  // mit budgetEndetUm. Mit der rohen Konstante konnte ein Aufruf mit 15 s
  // Restzeit starten und trotzdem 35 s laufen wollen; Vercel beendet die
  // Function dann hart, und ein harter Abbruch umgeht jedes catch und
  // finally — keine Antwort, keine Fehlermeldung, keine Spur. Genau die
  // Fehlerklasse, gegen die budgetEndetUm gebaut wurde. Verschaerfend:
  // mitSparModell macht bei durchgefallener Pruefung einen ZWEITEN Aufruf.
  const timer = setTimeout(() => eigener.abort(), fristMs(OPENROUTER_FRIST_MS));
  try {
    const res = await fetch(OPENROUTER_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${schluessel}`, "content-type": "application/json" },
      signal: a.signal ?? eigener.signal,
      body: JSON.stringify({
        model: a.model,
        max_tokens: maxTokensFuer(a.model, a.maxTokens, { streaming: Boolean(a.stream) }),
        // IMMER aus: Denk-Tokens zaehlen gegen max_tokens und koennten die
        // JSON-Antwort abschneiden — dann wirft JSON.parse, und der Aufrufer
        // sieht einen Parse-Fehler statt der eigentlichen Ursache.
        reasoning: { enabled: false },
        provider: {
          only: anbieterListeFuer(a.model),
          // allow_fallbacks: TRUE, und das ist der Kern des Phase-4-Fixes.
          //
          // Die urspruengliche Sorge ("kein stiller Wechsel auf einen teureren
          // Anbieter") erledigt bereits `only`: in der Liste stehen nur
          // Anbieter, die wir ausdruecklich wollen, und sie kosten dasselbe
          // (Flash 0.08-0.09, Pro alle 1.32). Mit false blieb es beim ERSTEN
          // Eintrag — gemessen: 3/5 statt 5/5, weil Fireworks rate-limitiert
          // war und Together/Cloudflare gar nicht erst probiert wurden.
          allow_fallbacks: true,
          data_collection: "deny",
        },
        // OHNE DAS bleibt usage.cost leer, leseVerbrauch setzt
        // gemeldeteKosten nicht, und kosten() faellt auf die eigene
        // Preistabelle zurueck. Die Zahlen auf /admin und die Grundlage des
        // Budget-Waechters waeren fuer JEDEN strukturierten Aufruf (Plan,
        // Essensfoto, Ernaehrungsziele, Uhr-Schrittfolge, PDF) eine
        // Schaetzung statt des abgerechneten Betrags — bei
        // allow_fallbacks:true auf einen Anbieter mit anderem Preis auch der
        // Hoehe nach falsch. aufruf.ts setzt es seit jeher.
        usage: { include: true },
        ...(a.stream ? { stream: true, stream_options: { include_usage: true } } : {}),
        ...(a.schema
          ? { response_format: { type: "json_schema", json_schema: { name: "antwort", strict: true, schema: a.schema } } }
          : {}),
        messages: [
          { role: "system", content: system },
          { role: "user", content: inhalt },
        ],
      }),
    });
    if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${(await res.text()).slice(0, 300)}`);

    let text: string;
    let usage: unknown;
    let finish: string | null;
    // Der TATSAECHLICH servierende Anbieter, sofern die Antwort ihn nennt.
    // Geraten wurde bisher der erste Listeneintrag — obwohl
    // allow_fallbacks:true genau dazu fuehrt, dass es ein anderer sein kann.
    // Wer nach einem Vorfall fragt, welcher Anbieter das serviert hat,
    // bekam damit eine Fiktion in api_usage.provider, also genau in der
    // Spalte, die es beantworten soll.
    let gemeldeterAnbieter: string | null = null;
    if (a.stream) {
      ({ text, usage, finish, provider: gemeldeterAnbieter } = await leseStrom(res, a.onText));
    } else {
      const j = (await res.json()) as Record<string, unknown>;
      if (j.error) throw new Error(`OpenRouter: ${JSON.stringify(j.error).slice(0, 300)}`);
      const w = (j.choices as Array<Record<string, unknown>>)[0];
      text = String((w?.message as { content?: string } | undefined)?.content ?? "");
      usage = j.usage;
      finish = w?.finish_reason ? String(w.finish_reason) : null;
      if (typeof j.provider === "string") gemeldeterAnbieter = j.provider;
    }

    // OpenRouter meldet Abschneiden als "length", Anthropic als "max_tokens" —
    // die Aufrufer pruefen auf Anthropics Vokabular.
    const stopReason = uebersetzeStop(finish);
    const anbieter = gemeldeterAnbieter ?? anbieterListeFuer(a.model)[0] ?? "openrouter";

    if (a.userId) {
      await protokolliereNutzung({ userId: a.userId, model: a.model, label: a.label, usage, provider: anbieter, durationMs: Date.now() - t0 });
    }
    spurLoggen({ label: a.label, model: a.model, provider: anbieter, dauerMs: Date.now() - t0, stopReason, herkunft: a.herkunft });

    return { text: text.trim(), stopReason, usage: usage as Anthropic.Usage, model: a.model, dauerMs: Date.now() - t0 };
  } catch (err) {
    spurFehler(a.label, a.model, err);
    // KEIN stiller Rueckfall auf Claude: der Aufrufer hat ein Schema erwartet
    // und faengt den Fehler selbst ab (mitSparModell wiederholt mit dem
    // starken Modell). Ein Rueckfall hier wuerde diese Entscheidung verstecken.
    throw err;
  } finally {
    clearTimeout(timer);
  }
}