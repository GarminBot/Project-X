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
import { brauchtAnbieterPinning } from "./zyklusSchutz";
import { anbieterListeFuer, maxTokensFuer, rueckfallModellFuer } from "./modelle";
import { openrouterGrundgeruest } from "./openrouterBody";
import { mitWiederholung, sicherungOffen, meldeFehlschlag, meldeErfolg, istZeitueberschreitung, type RueckfallGrund } from "./rueckfall";
import { leseVerbrauch, type Verbrauch } from "../pricing";
import { protokolliereNutzung } from "../usage";
import { budgetPruefen, spurLoggen, spurFehler, BudgetUeberschritten, fristMs } from "./kontext";
import { sperreBeiGesamtbudget } from "../budget";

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
 * Adresse des OpenRouter-Endpunkts.
 *
 * Umlenkbar, damit die Nachweis-Laeufe aus Phase 6 gegen einen lokalen
 * Attrappen-Anbieter laufen koennen — ohne echte Aufrufe, ohne Kosten und
 * ohne dass ein Test von der Verfuegbarkeit eines fremden Dienstes abhaengt.
 * Anthropics SDK kann dasselbe von Haus aus (ANTHROPIC_BASE_URL).
 */
const OPENROUTER_BASIS = (process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1").replace(/\/+$/, "");
export const OPENROUTER_URL = `${OPENROUTER_BASIS}/chat/completions`;

/**
 * Obergrenze fuer die Dauer EINES Aufrufs, wenn kein Zeitbudget bekannt ist.
 *
 * VON 20 AUF 35 SEKUNDEN (18.08.). Die alten 20 s stammten aus einer Messung
 * mit einer kleinen Testanfrage (3.4-6 s) und passten nicht zu echten
 * Chat-Requests: in Produktion liefen erfolgreiche Aufrufe bei 19'064 /
 * 18'957 / 19'562 ms durch — eine halbe Sekunde unter dem Abbruch. Die Frist
 * schnitt damit Aufrufe ab, die durchgelaufen waeren.
 *
 * Der tatsaechliche Wert kommt aus `fristMs()`: liegt ein Zeitbudget der
 * Function vor, wird der Rest anteilig auf die noch offenen Aufrufe verteilt
 * und diese Zahl ist nur noch die Obergrenze.
 *
 * VON 35 AUF 60 SEKUNDEN (22.08.). Derselbe Fehler eine Stufe spaeter, und
 * diesmal an der Abrechnung gemessen statt geschaetzt: von 52 abgebrochenen
 * Chat-Aufrufen der letzten 14 Tage liegen 37 bei exakt 35'001-35'004 ms,
 * also punktgenau auf dieser Konstante. Das sind keine haengenden Anfragen,
 * das ist die Frist selbst.
 *
 * 60 s deckt den gemessenen Latenz-Schwanz ab (einzelne erfolgreiche Aufrufe
 * brauchten 21, 33 und 48 s) und haelt zugleich den Abstand zur
 * Anthropic-Frist, den tests/chatWartezeit.test.mjs einfordert: der dortige
 * Pfad faehrt Reasoning und braucht nachweislich mehr.
 *
 * WICHTIG — das ist ein Sicherheitsnetz, keine Loesung. Ein Modell, das eine
 * Minute braucht, ist im Chat auch dann schlecht, wenn es nicht mehr
 * abgeschnitten wird. Die eigentliche Antwort auf 33 % Abbruchquote ist die
 * Modellwahl, nicht die Frist.
 *
 * VON 60 AUF 90 SEKUNDEN (26.08.) — die dritte Anhebung, und der Absatz
 * darueber behaelt recht. Auf ausdrueckliche Entscheidung des Betreibers
 * ("chat auf deepseek lassen, werkzeuge immer alle mitschicken ... wenn es
 * nicht geht, frist erhoehen"). Was dazu bekannt ist, damit die naechste
 * Anhebung nicht wieder blind passiert:
 *
 *   - Die Abbruchquote haengt fast linear an der EINGABEGROESSE, nicht an
 *     der Frist. Gemessen ueber acht Tage: 16k Tokens -> 3 %, 21k -> 6 %,
 *     23k -> 11-44 %, 30k -> 29-60 %. Am 26.08. kam der Werkzeug-Katalog
 *     dazu (+11'500 Tokens), die Eingabe stieg auf 33-43k, und die Quote
 *     sprang von 6 % auf 43 %.
 *   - Erfolgreiche Aufrufe brauchten 6.3-33.5 s. Ein Aufruf, der nach 60 s
 *     kein einziges Token geliefert hat, haengt — er ist nicht langsam.
 *     Diese 30 Sekunden mehr kaufen also wenig. Was wirklich hilft, ist die
 *     Wiederholung MIT Werkzeugen im catch-Block der Werkzeug-Schleife
 *     (lib/chatbot.ts, app/api/coach/route.ts): in ALLEN DREI gemessenen
 *     Faellen gelang der unmittelbar folgende Aufruf.
 *   - Der Preis ist Wartezeit: haengen beide Versuche, wartet der Athlet im
 *     Messenger bis zu drei Minuten auf eine Antwort.
 *
 * Wer hier weiter dreht, sollte stattdessen den Kontext verkleinern oder das
 * Modell wechseln. Ueber OPENROUTER_FRIST_MS ist der Wert ohne Deploy
 * aenderbar.
 *
 * VON 90 AUF 120 SEKUNDEN (Phase 4 des GLM-Umbaus, 28.08.) — die vierte
 * Anhebung, ausdruecklicher Betreiber-Entscheid: "dann muessen wir halt
 * laenger auf eine antwort warten, das ist ja kein problem, aber haiku ist
 * extrem teuer." Der Rueckfall geht seit Phase 4 nicht mehr auf Haiku,
 * sondern auf das OpenRouter-Gegenmodell (rueckfallModellFuer) — laenger
 * warten ist damit die bewusst gewaehlte Waehrung, nicht mehr Geld.
 */
export const OPENROUTER_FRIST_MS = Number(process.env.OPENROUTER_FRIST_MS || "120000");

/**
 * Frist fuer einen gestreamten Anthropic-Chat-Aufruf.
 *
 * Der Anthropic-Pfad war der EINZIGE ohne eigene Frist: dort griff nur der
 * SDK-Standard bzw. Vercels Beil bei maxDuration. Auf /api/coach sind das
 * 300 s — der Athlet sah bis dahin "Coach denkt nach…" und konnte nicht
 * abbrechen.
 *
 * DEUTLICH HOEHER ALS OPENROUTER_FRIST_MS (120 s), und das mit Absicht:
 * dieser Pfad faehrt Reasoning, und dafuer sind in Produktion 32-55 s
 * gemessen (siehe app/api/coach/route.ts). Eine Frist in der
 * OpenRouter-Groessenordnung wuerde hier Aufrufe abschneiden, die
 * durchlaufen — derselbe Fehler, den fristMs bereits einmal korrigiert hat.
 *
 * fristMs() kuerzt den Wert zusaetzlich auf den Anteil am Restbudget, der
 * Deckel ist also eine Obergrenze und keine Zusage.
 */
export const ANTHROPIC_FRIST_MS = Number(process.env.ANTHROPIC_FRIST_MS || "180000");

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
  /**
   * Erzwungenes Ausgabeschema (JSON Schema). Ist es gesetzt, ist die Antwort
   * garantiert JSON nach diesem Schema — kein Parsen von Fliesstext.
   *
   * Beide Anbieter koennen das, druecken es aber verschieden aus:
   *   Anthropic  output_config.format = { type: "json_schema", schema }
   *   OpenRouter response_format      = { type: "json_schema", json_schema: { name, strict, schema } }
   * Genau deshalb steht die Umsetzung HIER und nicht beim Aufrufer — ein
   * Copy-Paste zwischen den beiden Formen ist ein 400er.
   *
   * NUR bei Anbietern, die `structured_outputs` koennen. Die Anbieterliste in
   * lib/llm/modelle.ts ist danach ausgewaehlt; wer sie aendert, pruefe das mit.
   */
  schema?: Record<string, unknown>;
  /** Name des Schemas — OpenRouter verlangt einen. */
  schemaName?: string;
  /**
   * Denk-Aufwand fuer Modelle mit Reasoning-Pflicht (GLM). Bei Modellen mit
   * abschaltbarem Reasoning ohne Wirkung — siehe openrouterGrundgeruest.
   */
  reasoningEffort?: "low" | "medium" | "high";
};

export type ModellAntwort = {
  text: string;
  model: string;
  /** "anthropic" oder der OpenRouter-Anbieter-Slug aus der Antwort. */
  provider: string;
  dauerMs: number;
  stopReason: string | null;
  /** Wurde wegen Fehler oder Frist auf das Gegenmodell (rueckfallModellFuer) gekreuzt? */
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
 * Schluessel vorliegt: kein Fehler, keine Nachricht, keine Spur.
 *
 * SEIT PHASE 4 braucht ein OpenRouter-Modell seinen EIGENEN Schluessel:
 * der automatische Anthropic-Rueckfall ist abgebaut (Kreuz-Rueckfall
 * GLM<->Flash laeuft ueber denselben OPENROUTER_API_KEY). Die alte
 * ODER-Logik haette "Schluessel vorhanden" gemeldet und den Aufruf danach
 * an beiden Versuchen mit "OPENROUTER_API_KEY fehlt" scheitern lassen —
 * bei den proaktiven Pfaden NACH der Tages-Reservierung.
 */
export function schluesselVorhanden(model: string): boolean {
  return istOpenRouter(model)
    ? Boolean(process.env.OPENROUTER_API_KEY)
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
  const timer = setTimeout(() => abbruch.abort(), fristMs(OPENROUTER_FRIST_MS));
  try {
    // Art.-9-Schutz: bei eingewilligten Zyklusdaten wird auf EINEN Anbieter
    // gepinnt. Hier statt an den Aufrufstellen, damit es keine geben kann, die
    // ihn vergisst (lib/llm/zyklusSchutz.ts erklaert es ausfuehrlich).
    const gepinnt = await brauchtAnbieterPinning(a.userId);
    const res = await fetch(OPENROUTER_URL, {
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
        ...openrouterGrundgeruest(a.model, {
          schema: a.schema,
          schemaName: a.schemaName,
          reasoningEffort: a.reasoningEffort,
          // Art.-9-Schutz, HIER und nicht an den Aufrufstellen — siehe
          // lib/llm/zyklusSchutz.ts. Kein Aufrufer kann ihn vergessen.
          nurEinAnbieter: gepinnt,
        }),
        messages: [
          { role: "system", content: alsText(a.system) },
          { role: "user", content: a.frage },
        ],
        max_tokens: maxTokensFuer(a.model, a.maxTokens, { streaming: false }),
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
      stopReason: uebersetzeStop(wahl?.finish_reason),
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
  // Eigene Frist wie bei OpenRouter oben (und wie in chatAufruf.ts und
  // strukturiert.ts — dieser Transport war der einzige ohne): der SDK-Standard
  // sind zehn Minuten, laenger als jede Function hier lebt. Ein haengender
  // Aufruf soll als fangbarer Fehler enden (Rueckfall, Protokoll), nicht als
  // harter Vercel-Abbruch ohne Spur.
  const abbruch = new AbortController();
  const timer = setTimeout(() => abbruch.abort(), fristMs(ANTHROPIC_FRIST_MS));
  try {
    const antwort = await client.messages.create(
      {
        model,
        // Geklammert statt roh: dieser Pfad streamt NICHT, hier gilt zusaetzlich
        // zur Modell-Obergrenze die 21'333er-Decke des SDK.
        max_tokens: maxTokensFuer(model, a.maxTokens, { streaming: false }),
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
        ...(a.schema ? { output_config: { format: { type: "json_schema" as const, schema: a.schema } } } : {}),
      },
      { signal: abbruch.signal },
    );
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
  } finally {
    // Ohne clearTimeout haelt der Timer die Function offen, nachdem die Arbeit
    // fertig ist — derselbe Fehler wie beim Plan-Aufruf in Session 31.
    clearTimeout(timer);
  }
}

/**
 * OpenAIs finish_reason in Anthropics Vokabular.
 *
 * Die Aufrufer pruefen durchgehend auf Anthropics Namen ("max_tokens",
 * "end_turn"). Bisher wurde nur "length" uebersetzt — "stop" blieb stehen,
 * und wer auf "end_turn" prueft, haette ausgerechnet den Normalfall nicht
 * erkannt.
 */
export const uebersetzeStop = (f: string | null | undefined): string | null =>
  f === "length" ? "max_tokens" : f === "stop" ? "end_turn" : f === "tool_calls" ? "tool_use" : (f ?? null);

/**
 * Fragt ein Modell und protokolliert den Aufruf.
 *
 * Das Protokollieren passiert HIER und nicht beim Aufrufer — damit sitzt die
 * Latenzmessung an einer Stelle statt an elf, und ein neuer Aufrufer kann sie
 * nicht vergessen.
 *
 * Scheitert das gewaehlte OpenRouter-Modell (Fehler, Frist), uebernimmt das
 * OpenRouter-GEGENMODELL aus rueckfallModellFuer (GLM<->Flash) — Phase 4.
 * Faellt auch das aus oder ist seine Sicherung offen, WIRFT der Aufruf:
 * Anthropic wird nur noch bei ausdruecklicher Modellwahl erreicht (manueller
 * Not-Schalter). Der Wechsel steht in api_usage (fallback_from/-grund).
 */
export async function frageModell(a: ModellAufruf): Promise<ModellAntwort> {
  // Zaehlt VOR dem Absenden: eine fehlgeschlagene Anfrage kostet Zeit und
  // taucht beim Anbieter auf, sie gehoert also mitgezaehlt.
  if (!budgetPruefen(a.label, a.notwendig !== false)) {
    throw new BudgetUeberschritten(a.label, 0, 0);
  }
  // Harte Notbremse der Installation (lib/budget.ts): KEIN Weg zum Modell
  // fuehrt an ihr vorbei — auch nicht ueber Bilder, Recherche, PDF oder Plan.
  await sperreBeiGesamtbudget(a.label, a.userId);
  let r: RohAntwort | null = null;
  let rueckfall = false;
  let grund: RueckfallGrund | undefined;

  if (istOpenRouter(a.model)) {
    if (sicherungOffen(a.model)) {
      rueckfall = true;
      grund = "provider_fehler";
    } else {
      try {
        r = await mitWiederholung(() => ueberOpenRouter(a), { label: a.label, model: a.model });
        meldeErfolg(a.model);
      } catch (err) {
        // Das eigene Zeitbudget ist weder die Schuld des Anbieters (es darf
        // die Sicherung nicht oeffnen) noch ein Fall fuer das Gegenmodell:
        // wenn keine Zeit mehr da ist, hat auch der zweite Versuch keine.
        if (err instanceof Error && err.name === "ZeitbudgetErschoepft") {
          spurFehler(a.label, a.model, err);
          throw err;
        }
        meldeFehlschlag(a.model);
        grund = istZeitueberschreitung(err) ? "timeout" : "provider_fehler";
        // console.error, nicht warn (Phase 4, Spec Punkt 5): der Rueckfall
        // ist das Signal, an dem sich die Frist-Kalibrierung und die
        // Anbieter-Gesundheit ablesen lassen.
        console.error(
          `[llm] ${a.model} fehlgeschlagen (${grund}), Kreuz-Rueckfall auf ${rueckfallModellFuer(a.model)}: ${String(err).slice(0, 200)}`,
        );
        rueckfall = true;
      }
    }
    // ── KREUZ-RUECKFALL (Phase 4 des GLM-Umbaus, 28.08.) ───────────────────
    //
    // Auf das OpenRouter-GEGENMODELL (GLM<->Flash, siehe rueckfallModellFuer)
    // statt wie bisher auf Haiku bei Anthropic. Gemessen: der Haiku-Rueckfall
    // kostete in 14 Tagen $2.25 — mehr als alle Flash-Aufrufe zusammen — und
    // deckte denselben Ausfall schlechter ab (gleiches Problem, wenn der
    // GETEILTE OpenRouter-Schluessel klemmt, waere auch bei Anthropic ein
    // eigener Ausfallgrund). Faellt auch das Gegenmodell, gibt es einen
    // EHRLICHEN Fehler: die proaktiven Aufrufer duerfen scheitern (der
    // naechste Tick wiederholt, die Reservierungen geben frei — bestehendes
    // Muster), und Anthropic bleibt der MANUELLE Not-Schalter
    // (Modellwahl auf /admin bzw. COACH_CHAT_MODEL, ohne Deploy).
    if (!r && rueckfall) {
      const gegen = rueckfallModellFuer(a.model);
      if (!gegen || sicherungOffen(gegen)) {
        const e = new Error(
          `${a.label}: ${a.model} nicht erreichbar (${grund}), Gegenmodell ${gegen ?? "-"} ${gegen ? "gesperrt (Sicherung offen)" : "nicht definiert"}.`,
        );
        spurFehler(a.label, a.model, e);
        throw e;
      }
      try {
        r = await mitWiederholung(() => ueberOpenRouter({ ...a, model: gegen }), { label: a.label, model: gegen });
        meldeErfolg(gegen);
      } catch (err) {
        if (!(err instanceof Error && err.name === "ZeitbudgetErschoepft")) meldeFehlschlag(gegen);
        spurFehler(a.label, `${a.model} -> ${gegen}`, err);
        throw err;
      }
    }
  }
  if (!r) {
    // Nur noch echte Anthropic-Modelle landen hier — der manuelle
    // Not-Schalter. Ein OpenRouter-Modell erreicht diesen Zweig seit
    // Phase 4 nie mehr (Erfolg, Kreuz-Erfolg oder geworfener Fehler).
    try {
      r = await ueberAnthropic(a, a.model);
    } catch (err) {
      spurFehler(a.label, a.model, err);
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
    fallbackFrom: rueckfall ? a.model : null,
    fallbackGrund: grund ?? null,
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
    rueckfallGrund: grund,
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
