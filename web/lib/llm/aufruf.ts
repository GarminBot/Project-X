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
import { anbieterListeFuer } from "./modelle";
import { leseVerbrauch, type Verbrauch } from "../pricing";
import { protokolliereNutzung } from "../usage";
import { budgetPruefen, spurLoggen, spurFehler, BudgetUeberschritten } from "./kontext";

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
// Die Liste haengt jetzt am MODELL (anbieterListeFuer in modelle.ts) — eine
// globale Liste war falsch, weil nicht jeder Anbieter jedes Modell fuehrt:
// Pro gibt es bei DeepInfra gar nicht, eine Pro-Wahl waere still in
// "no allowed providers" gelaufen. Bleibt exportiert, weil es die Vorgabe
// fuer Flash beschreibt und anderswo als Anzeigewert dient.
export const OPENROUTER_ANBIETER = anbieterListeFuer("deepseek/deepseek-v4-flash-0731");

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

// ttl ist optional: OHNE Angabe gilt Anthropics Standard von 5 Minuten, MIT
// "1h" die lange Frist. Beide Varianten kommen im Projekt vor und meinen
// Verschiedenes — der geteilte System-Block laeuft auf 1h (alle Athleten lesen
// denselben Eintrag), ein Aufruf, der pro Lauf genau einmal stattfindet, auf
// dem Standard. Die Frist hier zu erzwingen wuerde die zweite Sorte still
// verteuern (Schreibaufschlag 2x statt 1.25x).
// Bewusst der SDK-Typ selbst statt einer eigenen Nachbildung: coachSystemBlocks()
// und bauePlanRequest() liefern ihn, und jede handgeschriebene Variante war an
// den Randfeldern unvereinbar (cache_control darf dort auch null sein). Das ist
// ein reiner TYP-Import — die Provider-Schicht bleibt die einzige Stelle, die
// das SDK tatsaechlich ausfuehrt.
export type SystemBlock = Anthropic.TextBlockParam;

/** Bloecke zu einem Text zusammenfuegen — fuer Anbieter ohne Block-Form. */
const alsText = (s: string | SystemBlock[]): string =>
  typeof s === "string" ? s : s.map((b) => b.text).join("\n\n");

export type ModellAufruf = {
  /** Fuer die Kostenzuordnung. */
  userId: string;
  /** Label in api_usage ("verdichtung", "alert", "morning", …). */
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
  /**
   * Entweder ein einfacher Text oder Anthropics Block-Form.
   *
   * Die Bloecke sind KEIN Luxus: coachSystemBlocks() setzt den 1h-Breakpoint
   * auf dem gemeinsamen Teil, damit sich alle proaktiven Pfade und alle
   * Athleten EINEN Cache-Eintrag teilen. Wuerde man das hier zu einem String
   * flachklopfen, ginge genau diese Ersparnis verloren — lautlos, als hoehere
   * Rechnung statt als Fehler.
   *
   * Fuer OpenRouter werden die Bloecke zusammengefuegt: die Block-Struktur ist
   * anthropic-spezifisch, und DeepSeek cached ohnehin automatisch ueber den
   * Prefix. Der zusammengefuegte Text IST dieser stabile Prefix.
   */
  system: string | SystemBlock[];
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
  /**
   * Normalisierte Token-Zahlen — damit der Aufrufer die /admin-Spur fuellen
   * kann, OHNE die Zeile ein zweites Mal in api_usage zu schreiben.
   */
  verbrauch: Verbrauch;
};

const istOpenRouter = (model: string) => model.includes("/");

/**
 * Kann dieses Modell ueberhaupt aufgerufen werden?
 *
 * Die Aufrufer hatten diese Pruefung als `if (!process.env.ANTHROPIC_API_KEY)`
 * fest verdrahtet — richtig, solange es nur einen Anbieter gab. Mit einem
 * OpenRouter-Modell waere der Pfad dann still ausgefallen, obwohl der noetige
 * Schluessel vorliegt: kein Fehler, keine Nachricht, keine Spur. Ein
 * OpenRouter-Modell braucht ENTWEDER seinen eigenen Schluessel ODER den von
 * Anthropic (dorthin faellt frageModell zurueck).
 */
export function schluesselVorhanden(model: string): boolean {
  return istOpenRouter(model)
    ? Boolean(process.env.OPENROUTER_API_KEY || process.env.ANTHROPIC_API_KEY)
    : Boolean(process.env.ANTHROPIC_API_KEY);
}

/** Was die beiden Anbieter-Funktionen liefern — ohne den normalisierten
 *  Verbrauch, den erst frageModell daraus ableitet. */
type RohAntwort = Omit<ModellAntwort, "verbrauch"> & { usage: unknown };

/** Ein Aufruf gegen OpenRouter. Wirft bei Fehler oder Fristablauf. */
async function ueberOpenRouter(a: ModellAufruf): Promise<RohAntwort> {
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
          only: anbieterListeFuer(a.model),
          // Kein stiller Wechsel auf einen teureren Anbieter: lieber ein
          // Fehler, den wir sehen, als eine Rechnung, die niemand erklaeren
          // kann.
          allow_fallbacks: false,
          data_collection: "deny",
        },
        messages: [
          { role: "system", content: alsText(a.system) },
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
      text: (wahl?.message?.content ?? "").trim(),
      model: String(j.model ?? a.model),
      provider: String(j.provider ?? anbieterListeFuer(a.model)[0] ?? "openrouter"),
      dauerMs: Date.now() - t0,
      // Auf Anthropics Vokabular vereinheitlicht: OpenRouter nennt das
      // Abschneiden "length". Ohne diese Zeile wuerde jede Pruefung auf
      // "max_tokens" (Morgengruss, Alarm) bei DeepSeek stillschweigend
      // ausfallen — genau die Fehlerklasse aus Session 37, nur eine Ebene
      // hoeher.
      stopReason: wahl?.finish_reason === "length" ? "max_tokens" : (wahl?.finish_reason ?? null),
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
async function ueberAnthropic(a: ModellAufruf, model: string): Promise<RohAntwort> {
  const t0 = Date.now();
  const client = new Anthropic();
  const antwort = await client.messages.create({
    model,
    max_tokens: a.maxTokens,
    // Bloecke gehen unveraendert durch (sie tragen ihre Breakpoints selbst).
    // Ein blosser String bekommt nur dann einen, wenn der Aufrufer es verlangt.
    system:
      typeof a.system !== "string"
        ? a.system
        : a.cache
          ? [{ type: "text" as const, text: a.system, cache_control: { type: "ephemeral" as const, ttl: "1h" as const } }]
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
  // Zaehlt VOR dem Absenden: eine fehlgeschlagene Anfrage kostet Zeit und
  // taucht beim Anbieter auf, sie gehoert also mitgezaehlt.
  if (!budgetPruefen(a.label, a.notwendig !== false)) {
    throw new BudgetUeberschritten(a.label, 0, 0);
  }
  let r: RohAntwort | null = null;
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
  if (!r) {
    try {
      r = await ueberAnthropic(a, rueckfall ? HAIKU : a.model);
    } catch (err) {
      spurFehler(a.label, rueckfall ? `${a.model} -> ${HAIKU}` : a.model, err);
      throw err;
    }
  }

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
  spurLoggen({
    label: a.label,
    model: r.model,
    provider: r.provider,
    dauerMs: r.dauerMs,
    stopReason: r.stopReason,
    rueckfallVon: rueckfall ? a.model : undefined,
    herkunft: a.herkunft,
  });

  return {
    text: r.text,
    model: r.model,
    provider: r.provider,
    dauerMs: r.dauerMs,
    stopReason: r.stopReason,
    rueckfall,
    verbrauch: leseVerbrauch(r.usage),
  };
}
