// Wer beantwortet was: Haiku 4.5 als Standard, Sonnet 5 nur wo es zaehlt.
//
// AUSGANGSLAGE (echte Messung aus Produktion, 09.08.): ein einziger
// Wortwechsel kostete auf Sonnet 5 rund 0.076 $ — 4'951 frische, 26'866
// gelesene und 13'433 geschriebene Input-Tokens plus 670 Output ueber zwei
// Aufrufe. Bei 20 Nachrichten am Tag waeren das ueber 45 $ im Monat.
//
// DREI HEBEL, in der Reihenfolge ihrer Wirkung:
//   1. Modell   — Haiku kostet ein Drittel von Sonnet (regulaer), die Haelfte
//                 des Einfuehrungspreises.
//   2. Cache    — ein Treffer kostet 10 % des Inputs. Siehe die Warnung unten
//                 zur Mindestgroesse, die auf Haiku ANDERS ist.
//   3. Batch    — halber Preis, aber asynchron: nur fuer Plaene.

import type Anthropic from "@anthropic-ai/sdk";
import { COACH_CHAT_MODEL, COACH_MAX_TOKENS } from "./coach";
import { HAIKU_MAX_TOKENS_GEDROSSELT, type BudgetLage } from "./budget";
import { anbieterVon, modellErlaubt, modellLabel, HAIKU, SONNET } from "./llm/modelle";
import type { ModellWahl } from "./llm/modellWahl";

// Die IDs selbst stehen in lib/llm/modelle.ts — hier nur weitergereicht, damit
// die bisherigen Importeure sich nicht aendern mussten.
export { HAIKU, SONNET };

/**
 * ⚠️ MINDESTGROESSE DES GECACHTEN PREFIX — auf Haiku 4.5 ANDERS ALS AUF SONNET.
 *
 * Sonnet 5 cached ab 1'024 Tokens, Haiku 4.5 erst ab **4'096**. Das ist die
 * gefaehrlichste Zahl in diesem Umbau: liegt der Prefix darunter, wird
 * NICHT gecacht — ohne Fehler, ohne Warnung, `cache_creation_input_tokens`
 * bleibt schlicht 0. Jede Nachricht zahlt dann den vollen Input-Preis, und
 * von aussen sieht alles normal aus.
 *
 * NACHGEMESSEN (echter Kontext aus Produktion, 11.08.): System-Prompt 2'481 +
 * Athletenkontext 3'633 + Werkzeuge 6'274 (ohne Nachladen) bzw. 6'364 (mit)
 * ergeben 12'388 bzw. 12'478 Tokens. BEIDE Varianten liegen also weit ueber
 * der Grenze — die Grenze ist hier real kein Problem.
 *
 * Das korrigiert eine erste, falsche Annahme in diesem Modul: ich hatte
 * geschrieben, `defer_loading` muesse auf Haiku auch deshalb aus, weil der
 * Prefix sonst unter 4'096 faellt. Das stimmt nicht (siehe Messung oben);
 * die Zahl aus Session 39 galt fuer einen deutlich kleineren Kontext. Der
 * einzige tragende Grund ist der zweite in `werkzeugeNachladenAufHaiku`.
 *
 * Der Wert bleibt trotzdem hier: sobald jemand den Kontext weiter kuerzt
 * (das war zwei Sessions lang das erklaerte Ziel), wird die Grenze wieder
 * relevant — und dann faellt der Cache lautlos aus.
 */
export const HAIKU_CACHE_MINIMUM_TOKENS = 4096;

/**
 * Denk-Budget fuer Haiku.
 *
 * Haiku 4.5 ist ein Modell VOR der adaptiven Umstellung: es braucht
 * `thinking: {type: "enabled", budget_tokens: N}` — `output_config.effort`
 * wird von diesem Modell mit einem Fehler abgelehnt. Das ist der haeufigste
 * Stolperstein beim Wechsel von Sonnet 5 herunter.
 *
 * WARUM UEBERHAUPT DENKEN LASSEN: ausdrueklicher Wunsch — der Abstand zu
 * Sonnet soll klein bleiben. Denk-Tokens zaehlen als OUTPUT (5 $/Mio.), also
 * ist das der teuerste Posten pro Nachricht. `budget_tokens` ist aber eine
 * OBERGRENZE, kein Fixverbrauch: eine kurze Rueckfrage denkt kaum, eine
 * Planfrage schoepft aus. Der Wert unten ist die Grenze fuer den schwierigen
 * Fall, nicht der Normalverbrauch.
 */
export const HAIKU_THINKING_TOKENS = Number(process.env.COACH_HAIKU_THINKING || "2048");
/** Anthropics Untergrenze fuer `budget_tokens`. Darunter lehnt die API ab. */
const THINKING_MINIMUM = 1024;

export type Aufgabe =
  /** Normale Chat-Nachricht (Text). */
  | "chat"
  /** Chat-Nachricht mit Bild — Bildverstehen ist der Fall, wo Haiku spuerbar abfaellt. */
  | "chat-bild"
  /** Vollstaendige Plan-Neuerstellung. */
  | "plan"
  /** Der Morgengruss — die eine Nachricht, die der Athlet jeden Tag liest. */
  | "proaktiv"
  /**
   * Kurze proaktive Nachricht: Post-Workout, Gesundheitsalarm, Naehrstoff.
   *
   * WARUM GETRENNT VOM MORGENGRUSS: alle drei bekommen seit Session 35 einen
   * fertig GERECHNETEN Faktenblock (Vergleich zum eigenen Schnitt, Plan-Soll,
   * Form, Ueberlastungsurteil) — das Modell formuliert ihn nur noch. Das ist
   * deutlich weniger anspruchsvoll als frei aus Rohdaten zu komponieren, und
   * genau dafuer reicht Haiku.
   *
   * Der Morgengruss bleibt bewusst auf Sonnet: er ist die Nachricht, an der
   * der Athlet die Qualitaet misst ("bis jetzt habe ich noch nie eine gute
   * Morgen-Nachricht bekommen", Session 33 — daraufhin wurde er ueberhaupt
   * erst auf Sonnet gehoben).
   *
   * Gemessen am 11.08.: Post-Workout kostete 0.064 $ pro Nachricht auf Sonnet.
   */
  | "proaktiv-kurz"
  /** Interne Umformung ohne Nutzertext (Uhr-Schritte, Naehrwertziele). */
  | "intern";

export type Routing = {
  model: string;
  maxTokens: number;
  /**
   * Fertiges `thinking`-Feld fuer den Request — die Form unterscheidet sich
   * je Modell und ist genau die Stelle, an der ein Copy-Paste zwischen
   * Haiku und Sonnet einen 400er erzeugt.
   */
  thinking: Anthropic.MessageCreateParams["thinking"];
  /**
   * Budget-Drosselung aktiv (ab 60 %) — der Aufrufer haengt dann
   * KURZFASSEN_SUFFIX an den System-Prompt. Ohne diese Anweisung spart die
   * Stufe nichts: eine niedrigere Obergrenze schneidet nur ab, sie macht die
   * Antwort nicht kuerzer.
   */
  kurz: boolean;
  /** Werkzeug-Definitionen nachladen (`defer_loading`)? Siehe Kommentar oben. */
  werkzeugeNachladen: boolean;
  /** Ueber die Batch API schicken (halber Preis, dafuer asynchron)? */
  batch: boolean;
  /** Kurze Begruendung fuer /admin und die Diagnose-Spur. */
  grund: string;
};

/**
 * `thinking` fuer ein Modell, das gar nicht von Anthropic kommt.
 *
 * OpenRouter-IDs tragen einen Schraegstrich. Ohne diese Pruefung fielen sie in
 * den `{ type: "adaptive" }`-Zweig und das Routing wuerde eine Denk-Einstellung
 * behaupten, die fuer dieses Modell nicht existiert. lib/llm/aufruf.ts ignoriert
 * das Feld dort zwar, aber ein Routing, das etwas Falsches BEHAUPTET, ist genau
 * die Sorte latenter Widerspruch, die spaeter jemand als Wahrheit liest.
 */
const istFremdesModell = (model: string) => model.includes("/");

function haikuThinking(budgetTokens: number): Anthropic.MessageCreateParams["thinking"] {
  if (budgetTokens < THINKING_MINIMUM) return { type: "disabled" };
  return { type: "enabled", budget_tokens: budgetTokens };
}

/**
 * Das `thinking`-Feld fuer das TATSAECHLICH gewaehlte Modell.
 *
 * Bisher stand diese Fallunterscheidung viermal fast gleich im Code. Mit einer
 * Modellwahl pro Konto wird sie gefaehrlich: das Modell steht erst nach der
 * Aufloesung fest, und wer `thinking` vorher bestimmt, schickt Haikus
 * `budget_tokens` an Sonnet (400er) oder Anthropics `adaptive` an DeepSeek.
 *
 * NICHT fuer den Plan-Zweig verwenden — der laesst Sonnet bewusst NICHT denken
 * (siehe dort), und das waere hier eingeebnet.
 */
function denkenFuer(model: string, haikuBudget: number): Anthropic.MessageCreateParams["thinking"] {
  if (istFremdesModell(model)) return { type: "disabled" };
  if (model === HAIKU) return haikuThinking(haikuBudget);
  return { type: "adaptive" };
}

/**
 * Vorgabe gegen gewaehltes Modell — mit Begruendung, wenn die Wahl nicht greift.
 *
 * Der Hinweis ist kein Beiwerk: eine ignorierte Einstellung, die nirgends
 * auftaucht, ist genau die stille Fehlerklasse, an der dieses Projekt schon
 * mehrfach hing. Er landet in `grund` und damit auf /admin.
 */
function waehleModell(
  vorgabe: string,
  gewaehlt: string | null | undefined,
  opts: { brauchtBilder?: boolean; fremdErlaubt?: boolean },
): { model: string; hinweis: string } {
  if (!gewaehlt || gewaehlt === vorgabe) return { model: vorgabe, hinweis: "" };
  const erlaubt = modellErlaubt(gewaehlt, opts);
  if (!erlaubt.ok) return { model: vorgabe, hinweis: ` · ${modellLabel(gewaehlt)} ignoriert: ${erlaubt.grund}` };
  return { model: gewaehlt, hinweis: " · Modellwahl" };
}

/**
 * Welches Modell, welche Grenzen.
 *
 * `budget` darf fehlen (z.B. interne Aufrufe ohne Athletenbezug) — dann gilt
 * keine Drosselung.
 */
export function route(
  aufgabe: Aufgabe,
  budget?: BudgetLage,
  /**
   * Aus den Engine-Einstellungen (/admin, `werkzeugeNachladen`).
   *
   * Wichtig: dieser Schalter existierte in der Oberflaeche laengst und stand
   * auf 1 — gelesen hat ihn aber nur die Mess-Route, nie das Routing. Der
   * Knopf tat also nichts. Ohne Angabe gilt jetzt der Default aus
   * lib/engines/settings.ts.
   */
  opts: {
    werkzeugeNachladen?: boolean;
    /**
     * Aufgeloeste Modellwahl (Athlet, sonst global). Siehe lib/llm/modellWahl.ts.
     * Ohne Angabe gilt ueberall die Wahl aus dem Code — dann verhaelt sich
     * route() byte-identisch zu vorher.
     */
    wahl?: ModellWahl;
    /**
     * Der AUFRUFER erklaert, dass er ein Nicht-Anthropic-Modell ausfuehren kann.
     *
     * Heute geht das nur ueber lib/llm/aufruf.ts. Wer weiter direkt
     * `new Anthropic()` benutzt (Chat, Plan, Post-Workout, Naehrstoff, Bild),
     * darf das NICHT setzen — eine OpenRouter-ID an Anthropic ergibt einen 404,
     * und zwar in einem Hintergrund-Job, wo ihn niemand sieht.
     */
    fremdErlaubt?: boolean;
  } = {},
): Routing {
  // Eine ausdrueckliche Umgebungsvariable gewinnt immer: sie ist der
  // Notausgang, wenn Haiku im echten Betrieb doch nicht reicht.
  const erzwungen = process.env.COACH_CHAT_MODEL;

  const sonnetErlaubt = !budget?.sonnetGesperrt;
  const gedrosselt = Boolean(budget?.kurzfassen);
  const fremd = { fremdErlaubt: opts.fremdErlaubt };

  if (aufgabe === "plan") {
    // Plaene laufen ueber die Batch API (halber Preis) und sind der eine
    // Fall, wo Sonnet den Aufpreis wert ist: ein schlechter 14-Tage-Plan
    // kostet den Athleten zwei Wochen, eine schlechte Chat-Antwort eine Zeile.
    const w = waehleModell(sonnetErlaubt ? SONNET : HAIKU, opts.wahl?.plan, fremd);
    return {
      model: w.model,
      maxTokens: 16000,
      // BEWUSST NICHT denkenFuer(): Sonnet denkt hier NICHT. Ohne
      // thinking-Feld denkt Sonnet 5 adaptiv, und die Denk-Tokens haben in
      // Session 31 die eigene 38-Sekunden-Frist gerissen.
      thinking: w.model === HAIKU ? haikuThinking(HAIKU_THINKING_TOKENS) : { type: "disabled" },
      kurz: false,
      werkzeugeNachladen: false,
      // Nur Anthropic hat eine Batch API. Ein fremdes Modell muss synchron
      // laufen — sonst wanderte es in einen Batch-Pfad, den es nicht gibt.
      batch: anbieterVon(w.model) === "anthropic",
      grund:
        (sonnetErlaubt ? "Plan: Sonnet ueber Batch (halber Preis)" : "Plan: Budget ueber 80 % — vereinfachte Version auf Haiku") +
        w.hinweis,
    };
  }

  if (aufgabe === "chat-bild" && sonnetErlaubt) {
    // brauchtBilder: hier faellt DeepSeek durch, auch wenn jemand es einträgt.
    const w = waehleModell(SONNET, opts.wahl?.bild, { ...fremd, brauchtBilder: true });
    return {
      model: w.model,
      maxTokens: gedrosselt ? 1500 : COACH_MAX_TOKENS,
      thinking: denkenFuer(w.model, HAIKU_THINKING_TOKENS),
      kurz: false,
      werkzeugeNachladen: false,
      batch: false,
      grund: "Bild im Chat: Sonnet (Bildverstehen)" + w.hinweis,
    };
  }

  if (aufgabe === "proaktiv-kurz") {
    // Ueber COACH_PROAKTIV_KURZ_MODEL umstellbar, falls die Qualitaet im
    // Alltag doch abfaellt — der Wechsel ist dann eine Umgebungsvariable,
    // kein Code-Umbau.
    const w = waehleModell(process.env.COACH_PROAKTIV_KURZ_MODEL || HAIKU, opts.wahl?.proaktiv, fremd);
    return {
      model: w.model,
      maxTokens: gedrosselt ? 1200 : 4000,
      thinking: denkenFuer(w.model, THINKING_MINIMUM),
      kurz: false,
      werkzeugeNachladen: false,
      batch: false,
      grund: `Kurze proaktive Nachricht: ${modellKurz(w.model)}` + w.hinweis,
    };
  }

  if (aufgabe === "proaktiv") {
    // Proaktive Nachrichten sind das Aushaengeschild (Session 33: "noch nie
    // eine gute Morgen-Nachricht bekommen") — aber sie sind auch selten.
    // Sonnet bleibt hier, solange das Budget es hergibt.
    const w = waehleModell(sonnetErlaubt ? SONNET : HAIKU, opts.wahl?.proaktiv, fremd);
    return {
      model: w.model,
      maxTokens: gedrosselt ? 1200 : 4000,
      thinking: denkenFuer(w.model, THINKING_MINIMUM),
      kurz: false,
      werkzeugeNachladen: false,
      batch: false,
      grund: (sonnetErlaubt ? "Proaktiv: Sonnet" : "Proaktiv: Budget ueber 80 % — Haiku") + w.hinweis,
    };
  }

  if (aufgabe === "intern") {
    return {
      model: HAIKU,
      maxTokens: 2000,
      // Reine Umformung nach festem Schema — Denken bringt hier nichts und
      // wuerde nur das knappe max_tokens auffressen.
      thinking: { type: "disabled" },
      kurz: false,
      werkzeugeNachladen: false,
      batch: false,
      grund: "Interne Umformung: Haiku ohne Denken",
    };
  }

  // Normaler Chat.
  const wChat = waehleModell(erzwungen || HAIKU, opts.wahl?.chat, fremd);
  const model = wChat.model;
  const istHaiku = model === HAIKU;
  const maxTokens = gedrosselt && istHaiku ? HAIKU_MAX_TOKENS_GEDROSSELT : COACH_MAX_TOKENS;
  // Das Denk-Budget muss echt kleiner als max_tokens sein, sonst lehnt die
  // API ab. Bei gedrosselten 400 Tokens bleibt fuer Denken nichts uebrig —
  // dann laeuft der Chat bewusst ohne.
  const denkBudget = Math.min(HAIKU_THINKING_TOKENS, Math.floor(maxTokens / 2));
  return {
    model,
    maxTokens,
    // Bei Drosselung KEIN Denken — aus zwei Gruenden, und der erste ist der
    // wichtigere: Denk-Tokens zaehlen gegen max_tokens. Bei 2500 blieben sonst
    // 1250 fuers Denken uebrig, und eine laengere Antwort (das beobachtete
    // Maximum liegt bei 2051) waere trotz der angehobenen Grenze wieder
    // abgeschnitten — genau der Fehler, den diese Stufe nicht mehr machen soll.
    // Zweitens sind Denk-Tokens der teuerste Posten pro Nachricht
    // (Output-Preis), und die Stufe soll ja sparen.
    thinking: gedrosselt ? { type: "disabled" } : denkenFuer(model, denkBudget),
    // ── NACHLADEN: jetzt eine Einstellung statt einer festen Entscheidung ──
    //
    // Bisher stand hier hart `istHaiku ? false : true`. Die Doku zum
    // Tool-Search-Werkzeug ist inzwischen eindeutig und korrigiert zwei
    // Annahmen aus Session 39/42:
    //   - Deferred-Werkzeuge werden vom Prefix AUSGESCHLOSSEN, zaehlen also
    //     nicht als Input-Tokens, solange sie nicht gesucht wurden.
    //   - Das Prompt-Caching bleibt dabei erhalten ("The prefix is untouched").
    //   - Haiku 4.5 unterstuetzt beide Such-Varianten.
    // Was bleibt: die Suche laeuft serverseitig und erzeugt einen zweiten
    // Sampling-Durchgang im selben Request — in Session 39 an einer echten
    // Rechnung als zweite Abrechnungszeile beobachtet.
    //
    // GEMESSEN am 11.08. fuer EINEN Athleten: die Definitionen kosten rund
    // 0.10 $/Tag (7 Kaltstarts, dabei voller Schreibpreis). Nachladen wuerde
    // davon etwa die Haelfte sparen und dafuer bei jedem Werkzeug-Zug einen
    // zusaetzlichen Durchgang kosten — netto rund 1.50-2 $ im Monat. Sobald
    // mehrere Tester aktiv sind, bleibt der gemeinsame Kopf ohnehin warm und
    // Nachladen lohnt sich nicht mehr.
    //
    // Gesteuert wird das jetzt ueber /admin (werkzeugeNachladen), ohne Deploy.
    // NUR hier: der normale Chat ist der einzige Zweig, den die Stufe betrifft.
    kurz: gedrosselt,
    // Fremde Modelle NIE mit Nachladen: das Such-Werkzeug ist ein
    // SERVER-Werkzeug von Anthropic. Bei OpenRouter gaebe es nichts, was es
    // ausfuehrt — die uebrigen Definitionen blieben als `defer_loading`
    // markiert liegen und waeren fuer das Modell unerreichbar. Genau die
    // stille Sorte Ausfall, gegen die dieser ganze Umbau gebaut ist.
    werkzeugeNachladen: istFremdesModell(model) ? false : istHaiku ? (opts.werkzeugeNachladen ?? true) : true,
    batch: false,
    grund: (gedrosselt ? `Chat: ${modellKurz(model)}, gedrosselt (Budget ueber 60 %)` : `Chat: ${modellKurz(model)}`) + wChat.hinweis,
  };
}

/**
 * WERKZEUG-NACHLADEN: was die Doku sagt, und was daraus folgt.
 *
 * Zwei Annahmen standen hier frueher falsch und sind an der offiziellen Doku
 * (Tool search tool) korrigiert:
 *   1. Deferred-Werkzeuge werden vom Prompt-Prefix AUSGESCHLOSSEN — sie zaehlen
 *      also NICHT als Input-Tokens, solange das Modell sie nicht gesucht hat.
 *   2. Das Prompt-Caching bleibt dabei erhalten ("The prefix is untouched, so
 *      prompt caching is preserved"). Die frueher hier vermutete
 *      Cache-Mindestgroesse spielt fuer diese Entscheidung keine Rolle.
 * Haiku 4.5 steht ausserdem in der Kompatibilitaetstabelle beider Varianten.
 *
 * Was bleibt: die Suche laeuft serverseitig und erzeugt einen zweiten
 * Sampling-Durchgang im selben Request — in Session 39 an einer echten
 * Rechnung als zweite Abrechnungszeile mit derselben Request-ID beobachtet.
 *
 * GEMESSEN (11.08., ein Athlet): die Definitionen kosten rund 0.10 USD/Tag,
 * weil sie bei sieben Kaltstarts zum doppelten Schreibpreis in den Prefix
 * gehen. Nachladen spart davon etwa die Haelfte. Bei mehreren aktiven Testern
 * bleibt der gemeinsame Kopf ohnehin warm und der Vorteil verschwindet wieder.
 *
 * Deshalb steht hier kein fester Wert mehr, sondern die Einstellung
 * `werkzeugeNachladen` auf /admin — siehe route().
 */

/** Nur fuer die Anzeige: kurzer Modellname. */
export function modellKurz(model: string): string {
  if (model.includes("haiku")) return "Haiku 4.5";
  if (model.includes("sonnet")) return "Sonnet 5";
  if (model.includes("opus")) return "Opus";
  return model;
}

export { COACH_CHAT_MODEL };
