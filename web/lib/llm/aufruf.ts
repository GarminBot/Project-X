// Die eine Stelle, an der ein Modellaufruf tatsaechlich stattfindet — egal
// bei welchem Anbieter.
//
// ── WARUM ES DIESE DATEI GIBT ───────────────────────────────────────────────
// Bisher baut jeder der 17 Aufrufer seinen Request selbst und instanziiert
// `new Anthropic()`. Das war richtig, solange es genau einen Anbieter gab.
// Mit einem zweiten waeren es 17 Stellen, an denen man `reasoning`,
// Provider-Pinning oder ein Zeitbudget vergessen kann.
//
// ── BEWUSST SCHMAL ──────────────────────────────────────────────────────────
// KEIN Streaming, KEINE Werkzeuge, KEIN erzwungenes Schema in dieser Fassung.
// Text rein, Text raus. Das deckt die drei risikoarmen Kandidaten ab
// (Verlaufs-Verdichtung, Gesundheitsalarm, Morgengruss) und laesst Chat,
// Telegram, Plan-Batch und alle Bild-Pfade unangetastet. Wer hier Werkzeuge
// ergaenzt, muss vorher die Werkzeug-Schleife mitdenken — die ist der Teil,
// an dem dieses Projekt in den Sessionen 25-29 wiederholt gescheitert ist.
//
// ── WIE DER ANBIETER BESTIMMT WIRD ──────────────────────────────────────────
// Am Modellnamen, ohne zusaetzliches Feld: OpenRouter-IDs tragen immer einen
// Schraegstrich ("deepseek/deepseek-v4-flash-0731"), unsere Anthropic-IDs nie
// ("claude-haiku-4-5"). Damit kann ein Aufrufer den Anbieter nicht versehentlich
// falsch setzen — er waehlt ein Modell, der Rest folgt daraus.

import Anthropic from "@anthropic-ai/sdk";
import { HAIKU } from "../modelRouting";
import { protokolliereNutzung } from "../usage";

/**
 * Auf welche OpenRouter-Anbieter gepinnt wird.
 *
 * ⚠️ NICHT OPTIONAL. Flash servieren 28 Anbieter zwischen $0.08 und $0.28 pro
 * Mio. Eingabe — ohne Pinning weiss niemand, was ein Aufruf gekostet hat, und
 * die Preistabelle in lib/pricing.ts waere Fiktion. Vier der 28 koennen
 * ausserdem keine erzwungenen Schemas, einer keine Werkzeuge.
 *
 * DeepInfra ist der guenstigste mit Werkzeugen UND Schemas, und sitzt in den
 * USA — nicht bei DeepSeek in China. Das war fuer Flash die angenehme
 * Ueberraschung: anders als bei Pro haengt der niedrige Preis hier nicht am
 * chinesischen Erstanbieter.
 */
export const OPENROUTER_ANBIETER = (process.env.OPENROUTER_PROVIDER || "deepinfra")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

/**
 * Wie lange ein Aufruf hoechstens dauern darf, bevor auf Claude
 * zurueckgefallen wird.
 *
 * GEMESSEN (14.08., 20 Aufrufe gegen DeepInfra): im Normalfall 3.4 bis 6
 * Sekunden, aber einzelne Laeufe brauchten 21, 33 und 48 Sekunden. Bei Vercels
 * 60-Sekunden-Deckel ist das kein theoretisches Risiko — es ist genau die
 * Fehlerklasse, an der die Plan-Erstellung dreimal gestorben ist (Sessionen
 * 20, 31, 40). Ein harter Abbruch ist billiger als eine tote Function.
 */
export const OPENROUTER_FRIST_MS = Number(process.env.OPENROUTER_FRIST_MS || "20000");

export type ModellAufruf = {
  /** Fuer die Kostenzuordnung. */
  userId: string;
  /** Label in api_usage ("verdichtung", "alert", "morning", …). */
  label: string;
  model: string;
  system: string;
  /** Reiner Text — Bilder und Dokumente gehen hier bewusst nicht durch. */
  frage: string;
  maxTokens: number;
  /** Nur fuer Anthropic; OpenRouter-Aufrufe denken grundsaetzlich nicht. */
  thinking?: Anthropic.MessageCreateParams["thinking"];
  /** Auf dem System-Prompt einen Cache-Breakpoint setzen (nur Anthropic). */
  cache?: boolean;
};

export type ModellAntwort = {
  text: string;
  model: string;
  /** "anthropic" oder der OpenRouter-Anbieter-Slug aus der Antwort. */
  provider: string;
  dauerMs: number;
  stopReason: string | null;
  /** Wurde wegen Fehler oder Frist auf Claude zurueckgefallen? */
  rueckfall: boolean;
};

const istOpenRouter = (model: string) => model.includes("/");

/** Ein Aufruf gegen OpenRouter. Wirft bei Fehler oder Fristablauf. */
async function ueberOpenRouter(a: ModellAufruf): Promise<ModellAntwort & { usage: unknown }> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error("OPENROUTER_API_KEY fehlt.");
  const t0 = Date.now();
  const abbruch = new AbortController();
  const timer = setTimeout(() => abbruch.abort(), OPENROUTER_FRIST_MS);
  try {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        // Attribution, damit die Aufrufe im OpenRouter-Konto zuordenbar sind.
        "HTTP-Referer": process.env.APP_URL || "https://ai-coach.local",
        "X-Title": "AI-Coach",
      },
      body: JSON.stringify({
        model: a.model,
        provider: {
          only: OPENROUTER_ANBIETER,
          // Kein stiller Wechsel auf einen teureren Anbieter: lieber ein
          // Fehler, den wir sehen, als eine Rechnung, die niemand erklaeren
          // kann.
          allow_fallbacks: false,
          data_collection: "deny",
        },
        messages: [
          { role: "system", content: a.system },
          { role: "user", content: a.frage },
        ],
        max_tokens: a.maxTokens,
        // ⚠️ DIE WICHTIGSTE ZEILE DER DATEI.
        //
        // Ohne sie denkt Flash von sich aus und verbraucht bei knappem
        // max_tokens die GESAMTE Ausgabe fuers Denken: gemessen 2 von 4
        // Laeufen mit `finish_reason: "length"` und null Zeichen Text. Mit
        // ausdrucklich abgeschaltetem Reasoning: 0 von 8 Fehlschlaegen.
        //
        // Dieselbe Fehlerklasse wie in Session 37, nur bei einem anderen
        // Modell — und dort hat sie tagelang Morgennachrichten verschluckt.
        reasoning: { enabled: false },
        // Liefert usage.cost mit — den tatsaechlich abgerechneten Betrag,
        // den lib/pricing.ts unserer eigenen Tabelle vorzieht.
        usage: { include: true },
      }),
      signal: abbruch.signal,
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      throw new Error(`OpenRouter ${res.status}: ${txt.slice(0, 300)}`);
    }
    const j = (await res.json()) as Record<string, unknown>;
    const wahl = (j.choices as { message?: { content?: string }; finish_reason?: string }[] | undefined)?.[0];
    return {
      text: wahl?.message?.content ?? "",
      model: String(j.model ?? a.model),
      provider: String(j.provider ?? OPENROUTER_ANBIETER[0] ?? "openrouter"),
      dauerMs: Date.now() - t0,
      stopReason: wahl?.finish_reason ?? null,
      rueckfall: false,
      usage: j.usage,
    };
  } finally {
    // Ohne clearTimeout haelt der Timer die Function offen, nachdem die Arbeit
    // fertig ist — derselbe Fehler wie beim Plan-Aufruf in Session 31.
    clearTimeout(timer);
  }
}

/** Ein Aufruf gegen Anthropic — genau wie bisher, Verhalten unveraendert. */
async function ueberAnthropic(a: ModellAufruf, model: string): Promise<ModellAntwort & { usage: unknown }> {
  const t0 = Date.now();
  const client = new Anthropic();
  const antwort = await client.messages.create({
    model,
    max_tokens: a.maxTokens,
    system: a.cache
      ? [{ type: "text", text: a.system, cache_control: { type: "ephemeral", ttl: "1h" } }]
      : a.system,
    messages: [{ role: "user", content: a.frage }],
    ...(a.thinking ? { thinking: a.thinking } : {}),
  });
  const text = (antwort.content ?? [])
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
  return {
    text,
    model,
    provider: "anthropic",
    dauerMs: Date.now() - t0,
    stopReason: antwort.stop_reason ?? null,
    rueckfall: false,
    usage: antwort.usage,
  };
}

/**
 * Fragt ein Modell und protokolliert den Aufruf.
 *
 * Das Protokollieren passiert HIER und nicht beim Aufrufer — damit sitzt die
 * Latenzmessung an einer Stelle statt an elf, und ein neuer Aufrufer kann sie
 * nicht vergessen.
 *
 * Scheitert OpenRouter (Fehler, Frist, fehlender Schluessel), faellt der Aufruf
 * auf Claude Haiku zurueck. Der Athlet bekommt dann eine Antwort statt eines
 * Fehlers; dass es teurer war, steht in api_usage.
 */
export async function frageModell(a: ModellAufruf): Promise<ModellAntwort> {
  let r: (ModellAntwort & { usage: unknown }) | null = null;
  let rueckfall = false;

  if (istOpenRouter(a.model)) {
    try {
      r = await ueberOpenRouter(a);
    } catch (err) {
      console.warn(`[llm] ${a.model} fehlgeschlagen, Rueckfall auf ${HAIKU}: ${String(err).slice(0, 200)}`);
      rueckfall = true;
    }
  }
  // Beim Rueckfall MUSS das Modell getauscht werden: a.model ist dann eine
  // OpenRouter-ID, die Anthropic nicht kennt.
  if (!r) r = await ueberAnthropic(a, rueckfall ? HAIKU : a.model);

  // Wirft nie — Buchfuehrung darf die Antwort nicht kippen.
  await protokolliereNutzung({
    userId: a.userId,
    model: r.model,
    label: a.label,
    usage: r.usage,
    provider: r.provider,
    durationMs: r.dauerMs,
    // Der Breakpoint steht auf dem System-Block mit ttl "1h".
    ...(a.cache ? { cacheTtl: "1h" as const } : {}),
  });

  return { text: r.text, model: r.model, provider: r.provider, dauerMs: r.dauerMs, stopReason: r.stopReason, rueckfall };
}
