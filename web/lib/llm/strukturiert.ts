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
// Content-Array. OpenRouter: response_format.json_schema, Bilder als
// image_url-Data-URLs, PDFs als file-Teil mit file-parser-Plugin.
// Beides steht unten, die Weiche ist eine Zeile.
//
// FAEHIGKEITEN SEIT PHASE 3 DES GLM-UMBAUS (27.08.2026): Bilder kann jedes
// Modell, dessen Registereintrag `bilder: true` traegt (GLM ja, DeepSeek
// nein — input_modalities live geprueft). Dokumente kann JEDES
// OpenRouter-Modell: der file-parser (mistral-ocr) extrahiert den Inhalt
// VOR dem Modell, das Ergebnis ist Text. pruefeFaehigkeit unten wirft
// weiterhin laut, wenn ein Bild bei einem Modell ohne Bildverstaendnis
// ankommt — ohne diese Pruefung waere es ein stiller Ausfall in einem
// Hintergrund-Job.

import Anthropic from "@anthropic-ai/sdk";
import { brauchtAnbieterPinning } from "./zyklusSchutz";
import { anbieterVon, anbieterListeFuer, kannAudio, kannBilder, maxTokensFuer, modellLabel, rueckfallModellFuer } from "./modelle";
import { openrouterGrundgeruest } from "./openrouterBody";
import { ANTHROPIC_FRIST_MS, OPENROUTER_FRIST_MS, OPENROUTER_URL, uebersetzeStop } from "./aufruf";
import { protokolliereNutzung } from "../usage";
import { budgetPruefen, fristMs, spurLoggen, spurFehler, BudgetUeberschritten } from "./kontext";
import { sperreBeiGesamtbudget } from "../budget";
import { begrenzeStruktur } from "./eingabeGrenze";
import { sicherungOffen, meldeErfolg, meldeFehlschlag, istZeitueberschreitung, type RueckfallGrund } from "./rueckfall";
import type { SystemBlock } from "./aufruf";

/**
 * Audio-Formate, wie OpenRouter sie im input_audio-Teil erwartet
 * (Doku "Audio inputs", geprueft 03.09.2026: wav, mp3, aiff, aac, ogg, flac,
 * m4a, pcm16, pcm24). Telegram-Sprachnachrichten sind OGG/Opus — als "ogg"
 * live gegen Gemini belegt. Audio geht NUR eingebettet (base64), nie als URL.
 */
//
// "webm" steht NICHT in OpenRouters Liste, ist aber live belegt (03.09.2026):
// eine echte Chromium-MediaRecorder-Aufnahme (audio/webm;codecs=opus) kam
// ueber google-vertex/eu UND AI Studio woertlich richtig zurueck. Das ist
// das Format, das Chrome und Android liefern — ohne es braeuchte der
// Web-Chat eine Umwandlung im Browser. Am 29.10.2026 fuer Gemini 3.1 und 3.5
// Flash-Lite ueber google-vertex/eu nachgeprueft, mit OGG, WAV, WebM und M4A.
export type AudioFormat = "ogg" | "mp3" | "wav" | "m4a" | "aac" | "flac" | "aiff" | "webm";

/** Ein Teil der Nutzernachricht. */
export type InhaltsTeil =
  | { art: "text"; text: string }
  | { art: "bild"; mediaType: "image/jpeg" | "image/png" | "image/webp"; base64: string }
  /** `seiten`, falls bekannt: daran haengt die Schaetzung der Eingabe (lib/llm/eingabeGrenze.ts). */
  | { art: "dokument"; mediaType: "application/pdf"; base64: string; seiten?: number }
  | { art: "audio"; format: AudioFormat; base64: string };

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
   * Denk-Aufwand fuer Modelle mit Reasoning-Pflicht (GLM). Bei Modellen mit
   * abschaltbarem Reasoning ohne Wirkung — siehe openrouterGrundgeruest.
   * Anthropic-Denken laeuft weiterhin ueber `thinking`.
   */
  reasoningEffort?: "low" | "medium" | "high";
  /**
   * Denken auch bei abschaltbarem Reasoning, mit `reasoningEffort` als Stufe
   * — siehe `denkenAn` in openrouterGrundgeruest. Nur die Planung setzt es.
   */
  denkenAn?: boolean;
  /**
   * Websuche fuer DIESEN Aufruf zuschalten (nur OpenRouter).
   *
   * Der Aufruf bleibt dabei quarantaeniert: dieser Weg kennt keine Werkzeuge,
   * das Modell liest den fremden Text also, ohne etwas ausloesen zu koennen,
   * und gibt nur eine schemagebundene Zusammenfassung zurueck. Genutzt von
   * lib/recherche.ts — siehe dort, warum Gesundheitsfragen NICHT hierueber,
   * sondern ueber Europe PMC laufen.
   */
  webSuche?: { treffer?: number; nurFachdomains?: boolean };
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
  /** NUR intern vom Kreuz-Rueckfall gesetzt: das urspruenglich gewaehlte Modell, fuer fallback_from in der Kostenzeile. */
  rueckfallVon?: string;
  /** NUR intern: warum gekreuzt wurde — sonst stuende in api_usage bei jedem Timeout "provider_fehler". */
  rueckfallGrund?: RueckfallGrund;
};

export type StrukturAntwort = {
  text: string;
  stopReason: string | null;
  usage: Anthropic.Usage;
  model: string;
  dauerMs: number;
  /**
   * Die Adressen, die die Websuche gefunden hat — aus OpenRouters
   * `annotations`, also vom SUCHDIENST und nicht aus dem Modelltext. Nur
   * dort vorhanden, wo `webSuche` lief und nicht gestreamt wurde.
   *
   * Gebraucht von der Streckensuche (lib/streckenSuche.ts): eine Adresse, die
   * das Modell nennt, zaehlt nur, wenn sie hier steht — so kann es keine
   * erfinden, genau wie bei den Europe-PMC-Fundstellen in lib/recherche.ts.
   */
  fundadressen?: { url: string; titel: string }[];
};

/** Die Fundadressen aus OpenRouters `annotations` (url_citation). */
export function fundadressenAus(nachricht: unknown): { url: string; titel: string }[] {
  const liste = (nachricht as { annotations?: unknown } | null)?.annotations;
  if (!Array.isArray(liste)) return [];
  const raus: { url: string; titel: string }[] = [];
  for (const a of liste) {
    const u = (a as { url_citation?: { url?: unknown; title?: unknown } })?.url_citation;
    if (typeof u?.url !== "string" || !/^https?:\/\//i.test(u.url)) continue;
    if (raus.some((r) => r.url === u.url)) continue;
    raus.push({ url: u.url, titel: typeof u.title === "string" ? u.title.slice(0, 200) : "" });
  }
  return raus;
}

/**
 * Was das gewaehlte Modell mit den Anhaengen anfangen kann.
 *
 * Die Geschichte in zwei Lockerungen: zuerst stand hier eine pauschale Sperre
 * gegen jedes fremde Modell — zu grob, ein erzwungenes JSON-Schema koennen die
 * OpenRouter-Anbieter unserer Liste ebenfalls. Dann blieb "Bilder und
 * Dokumente nur Anthropic" — auch das traegt seit GLM nicht mehr (Phase 3):
 * GLM versteht Bilder (input_modalities live geprueft; im E2E ein erzeugtes
 * PNG per Schema korrekt beschrieben — ein ECHTES Essensfoto ist noch offen), und PDFs liest bei OpenRouter der file-parser (mistral-ocr)
 * VOR dem Modell — das funktioniert damit fuer jedes OpenRouter-Modell.
 *
 * Was bleibt, ist die BILD-Sperre pro Modell: DeepSeek hat kein
 * Bildverstaendnis, ein Foto dorthin ergaebe eine erfundene Analyse.
 */
function pruefeFaehigkeit(model: string, label: string, inhalt: InhaltsTeil[]): void {
  // Audio VOR der Anthropic-Abkuerzung: kein Claude-Modell hoert, und ein
  // Audio-Block wuerde dort mit einem 400 enden — oder, schlimmer, ohne
  // Audio ankommen und eine erfundene Transkription liefern.
  if (inhalt.some((t) => t.art === "audio") && !kannAudio(model)) {
    throw new Error(
      `${label}: ${modellLabel(model)} kann kein Audio hoeren. ` +
        "Sprachnachrichten laufen ueber TRANSKRIPTION (lib/llm/modelle.ts, lib/transkription.ts).",
    );
  }
  if (anbieterVon(model) === "anthropic") return;
  const bild = inhalt.find((t) => t.art === "bild");
  if (bild && !kannBilder(model)) {
    throw new Error(
      `${label}: ${modellLabel(model)} kann keine Bilder lesen. ` +
        "Das Routing haette das verhindern muessen — siehe brauchtBilder in lib/llm/modelle.ts.",
    );
  }
}

function nachAnthropic(teile: InhaltsTeil[]): Anthropic.ContentBlockParam[] {
  return teile.map((t) => {
    if (t.art === "text") return { type: "text" as const, text: t.text };
    if (t.art === "bild") {
      return { type: "image" as const, source: { type: "base64" as const, media_type: t.mediaType, data: t.base64 } };
    }
    // Unerreichbar — pruefeFaehigkeit weist Audio fuer Anthropic ab. Der
    // Wurf bleibt, damit ein kuenftiger Aufrufer, der die Pruefung umgeht,
    // laut scheitert statt einen Block ohne Ton zu schicken.
    if (t.art === "audio") throw new Error("Anthropic-Modelle koennen kein Audio — siehe pruefeFaehigkeit.");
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
  // Harte Notbremse der Installation (lib/budget.ts): KEIN Weg zum Modell
  // fuehrt an ihr vorbei — auch nicht ueber Bilder, Recherche, PDF oder Plan.
  await sperreBeiGesamtbudget(a.label, a.userId);
  // Kein Aufruf ueber 100'000 Token Eingabe, fuer jede Aufgabe (lib/llm/eingabeGrenze.ts).
  a = begrenzeStruktur(a);
  if (anbieterVon(a.model) !== "anthropic") return ueberOpenRouterMitRueckfall(a);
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

/**
 * KREUZ-RUECKFALL (Phase 4 des GLM-Umbaus, 28.08.): faellt das gewaehlte
 * OpenRouter-Modell aus, uebernimmt das Gegenmodell (GLM<->Flash) — sofern
 * es die Anhaenge tragen kann (Bild an Flash geht nicht; ein Dokument geht,
 * der file-parser liest es modellunabhaengig). Schemata koennen beide (die
 * gepinnten Anbieter beider Modelle sind struct-faehig, siehe modelle.ts).
 *
 * KEIN automatischer Anthropic-Aufruf — Betreiber-Entscheid Phase 4; die
 * proaktiven Aufrufer duerfen scheitern (der naechste Tick wiederholt, die
 * Reservierungen geben frei), und die Plan-Erstellung hat ihre eigene
 * Wiederholungslogik obendrauf.
 *
 * BEWUSST OHNE mitWiederholung auf dem Primaermodell: ein transienter 429
 * heilt hier schneller durch den Wechsel des Labors als durch Backoff auf
 * dasselbe Modell — und der Aufrufer mit eigener Frist (Plan) verliert
 * keine Wartezeit an einen Backoff, der in seine Frist frisst.
 */
async function ueberOpenRouterMitRueckfall(a: StrukturAnfrage): Promise<StrukturAntwort> {
  // UNSERE eigene Zeit ist nie die Schuld des Anbieters (Invariante aus
  // chatAufruf.ts): weder die Frist des Aufrufers (a.signal — der
  // Gegenversuch laeuft unter DERSELBEN, siehe `a.signal ?? eigener.signal`
  // unten) noch das erschoepfte Zeitbudget der Invocation. EIN Praedikat
  // fuer beide Stellen — Review-Befund Phase 4, Runde 2: der Gegenversuch
  // prufte nur die halbe Bedingung und haette bei ablaufender Plan-Frist
  // meldeFehlschlag(gegen) gebucht; drei solche Ereignisse sperren das
  // Gegenmodell prozessweit fuer ALLE Pfade, obwohl es nie ausgefallen ist.
  const eigeneZeit = (err: unknown): boolean =>
    Boolean(a.signal?.aborted) || (err instanceof Error && err.name === "ZeitbudgetErschoepft");
  const gegenFuer = (): string | null => {
    const gegen = rueckfallModellFuer(a.model);
    if (!gegen || sicherungOffen(gegen)) return null;
    const bild = a.inhalt.some((t) => t.art === "bild");
    if (bild && !kannBilder(gegen)) return null;
    // Audio: hoert das Gegenmodell nicht (GLM), gibt es KEINEN Rueckfall,
    // und der Aufrufer meldet dem Athleten ehrlich einen Fehler. Ein
    // Kreuz-Versuch ohne Ton lieferte sonst eine erfundene Transkription. Die
    // Transkription selbst hat ein hoerendes Gegenmodell
    // (TRANSKRIPTION_RUECKFALL in lib/llm/modelle.ts).
    const audio = a.inhalt.some((t) => t.art === "audio");
    if (audio && !kannAudio(gegen)) return null;
    return gegen;
  };
  const gegenversuch = async (gegen: string, grund: RueckfallGrund): Promise<StrukturAntwort> => {
    try {
      const r = await ueberOpenRouter({ ...a, model: gegen, rueckfallVon: a.model, rueckfallGrund: grund });
      meldeErfolg(gegen);
      return r;
    } catch (err) {
      if (!eigeneZeit(err)) meldeFehlschlag(gegen);
      spurFehler(a.label, `${a.model} -> ${gegen}`, err);
      throw err;
    }
  };

  if (sicherungOffen(a.model)) {
    const gegen = gegenFuer();
    if (!gegen) {
      const e = new Error(`${a.label}: ${a.model} nicht erreichbar (Sicherung offen), kein taugliches Gegenmodell.`);
      spurFehler(a.label, a.model, e);
      throw e;
    }
    console.error(`[llm] ${a.label}: Sicherung fuer ${a.model} offen, Kreuz-Rueckfall auf ${gegen}`);
    return gegenversuch(gegen, "provider_fehler");
  }
  try {
    const r = await ueberOpenRouter(a);
    meldeErfolg(a.model);
    return r;
  } catch (err) {
    // Die EIGENE Frist des Aufrufers (Plan) oder das erschoepfte Zeitbudget:
    // dann hat auch das Gegenmodell keine Zeit — Fehler durchreichen, die
    // Wiederholungslogik des Aufrufers entscheidet.
    if (eigeneZeit(err)) throw err;
    meldeFehlschlag(a.model);
    const gegen = gegenFuer();
    if (!gegen) throw err;
    console.error(
      `[llm] ${a.label}: ${a.model} fehlgeschlagen, Kreuz-Rueckfall auf ${gegen}: ${String(err).slice(0, 200)}`,
    );
    // Dieselbe Ableitung wie aufruf.ts/chatAufruf — ein Fristablauf darf in
    // api_usage nicht als Anbieterfehler erscheinen (Spec Punkt 5: an dieser
    // Spalte haengt die Frist-Kalibrierung).
    return gegenversuch(gegen, istZeitueberschreitung(err) ? "timeout" : "provider_fehler");
  }
}

async function ueberOpenRouter(a: StrukturAnfrage): Promise<StrukturAntwort> {
  const t0 = Date.now();
  const schluessel = process.env.OPENROUTER_API_KEY;
  if (!schluessel) throw new Error(`${a.label}: OPENROUTER_API_KEY fehlt.`);

  // Reiner Text geht wie bisher als EIN String (byte-identisch zur Fassung
  // vor Phase 3 — kein Grund, funktionierende Requests umzuformen). Sobald
  // ein Bild oder Dokument dabei ist, wird es ein Content-Array in OpenAIs
  // Form: Bilder als image_url-Data-URL, PDFs als file-Teil. Fuer PDFs geht
  // zusaetzlich das file-parser-Plugin mit (mistral-ocr, ~2 $ je 1000
  // Seiten): es liest auch reine Bild-Scans, waehrend die kostenlose
  // pdf-text-Engine nur eine vorhandene Textebene extrahiert — und ein
  // gescannter Trainingsplan ist genau der Fall, den der Athlet schickt.
  const nurText = a.inhalt.every((t) => t.art === "text");
  const hatDokument = a.inhalt.some((t) => t.art === "dokument");
  const inhalt = nurText
    ? a.inhalt.map((t) => (t.art === "text" ? t.text : "")).join(TRENNER)
    : a.inhalt.map((t) =>
        t.art === "text"
          ? { type: "text" as const, text: t.text }
          : t.art === "bild"
            ? { type: "image_url" as const, image_url: { url: `data:${t.mediaType};base64,${t.base64}` } }
            : t.art === "audio"
              ? // OpenAIs Form fuer Audio: base64 plus Formatkennung, KEINE
                // URL (OpenRouter nimmt Audio nur eingebettet). Live gegen
                // Gemini belegt: wav und ogg (Opus, wie Telegram es liefert).
                { type: "input_audio" as const, input_audio: { data: t.base64, format: t.format } }
              : {
                  type: "file" as const,
                  file: { filename: "dokument.pdf", file_data: `data:${t.mediaType};base64,${t.base64}` },
                },
      );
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
    // Art.-9-Schutz: bei eingewilligten Zyklusdaten wird auf EINEN Anbieter
    // gepinnt. Hier statt an den Aufrufstellen, damit es keine geben kann, die
    // ihn vergisst (lib/llm/zyklusSchutz.ts erklaert es ausfuehrlich).
    const gepinnt = await brauchtAnbieterPinning(a.userId);
    const res = await fetch(OPENROUTER_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${schluessel}`, "content-type": "application/json" },
      signal: a.signal ?? eigener.signal,
      body: JSON.stringify({
        model: a.model,
        max_tokens: maxTokensFuer(a.model, a.maxTokens, { streaming: Boolean(a.stream) }),
        ...openrouterGrundgeruest(a.model, {
          schema: a.schema,
          reasoningEffort: a.reasoningEffort,
          denkenAn: a.denkenAn,
          // Art.-9-Schutz — siehe lib/llm/zyklusSchutz.ts.
          nurEinAnbieter: gepinnt,
          // Beide Plugins bauen dort EINE Liste. Stuenden sie hier als
          // zweiter `plugins`-Spread, wuerde einer den anderen ueberschreiben.
          dokument: hatDokument,
          webSuche: a.webSuche,
        }),
        ...(a.stream ? { stream: true, stream_options: { include_usage: true } } : {}),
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
    let fundadressen: { url: string; titel: string }[] | undefined;
    if (a.stream) {
      ({ text, usage, finish, provider: gemeldeterAnbieter } = await leseStrom(res, a.onText));
    } else {
      const j = (await res.json()) as Record<string, unknown>;
      if (j.error) throw new Error(`OpenRouter: ${JSON.stringify(j.error).slice(0, 300)}`);
      const w = (j.choices as Array<Record<string, unknown>>)[0];
      text = String((w?.message as { content?: string } | undefined)?.content ?? "");
      if (a.webSuche) fundadressen = fundadressenAus(w?.message);
      usage = j.usage;
      finish = w?.finish_reason ? String(w.finish_reason) : null;
      if (typeof j.provider === "string") gemeldeterAnbieter = j.provider;
    }

    // OpenRouter meldet Abschneiden als "length", Anthropic als "max_tokens" —
    // die Aufrufer pruefen auf Anthropics Vokabular.
    const stopReason = uebersetzeStop(finish);
    const anbieter = gemeldeterAnbieter ?? anbieterListeFuer(a.model)[0] ?? "openrouter";

    if (a.userId) {
      await protokolliereNutzung({ userId: a.userId, model: a.model, label: a.label, usage, provider: anbieter, durationMs: Date.now() - t0, fallbackFrom: a.rueckfallVon ?? null, fallbackGrund: a.rueckfallVon ? (a.rueckfallGrund ?? "provider_fehler") : null });
    }
    spurLoggen({ label: a.label, model: a.model, provider: anbieter, dauerMs: Date.now() - t0, stopReason, herkunft: a.herkunft, rueckfallVon: a.rueckfallVon, rueckfallGrund: a.rueckfallGrund });

    return {
      text: text.trim(),
      stopReason,
      usage: usage as Anthropic.Usage,
      model: a.model,
      dauerMs: Date.now() - t0,
      ...(fundadressen ? { fundadressen } : {}),
    };
  } catch (err) {
    spurFehler(a.label, a.model, err);
    // KEIN Rueckfall auf Anthropic (rueckfallModellFuer liefert fuer
    // Anthropic-Modelle null, gekreuzt wird nur GLM<->Flash) — und KEIN
    // zusaetzlicher Rueckfall an DIESER Stelle: der Kreuz-Rueckfall sitzt eine
    // Ebene hoeher in ueberOpenRouterMitRueckfall, und dieser throw ist genau
    // das Signal, an dem er entscheidet. Erst wenn auch das Gegenmodell
    // ausfaellt (oder keins taugt), erreicht der Fehler den Aufrufer.
    throw err;
  } finally {
    clearTimeout(timer);
  }
}