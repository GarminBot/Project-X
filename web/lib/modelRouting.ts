// Wer beantwortet was — seit dem 25.10.2026: im Normalbetrieb
// (ENABLE_OPENROUTER=1) laufen der CHAT und die PROAKTIVEN NACHRICHTEN auf
// DeepSeek V4.1 Flash, Planung, Bilder und interne Umformungen auf GLM 5.3
// Flash (vom GLM-Umbau, 28.08.2026, bis zum 25.10. lief dort auch alles
// Proaktive; der Chat lief auf V4 Flash 0731). Anthropic (Haiku/Sonnet) ist nur
// noch der Rueckfall OHNE OpenRouter und der manuelle Not-Schalter — der
// Guard-Test in tests/routing.test.mjs nagelt fest, dass bei aktivem
// OpenRouter KEIN Task-Default auf ein Anthropic-Modell zeigt.
//
// AUSGANGSLAGE der Kostenarbeit (echte Messung, 09.08.): ein Wortwechsel
// kostete auf Sonnet 5 rund 0.076 $ — bei 20 Nachrichten am Tag ueber 45 $
// im Monat. Die Stationen: erst Haiku als Chat-Standard (12.08.), dann
// DeepSeek Flash (22.08., ~0.001 $/Nachricht), dann GLM fuer alles andere
// (27./28.08., Prognose ~4-6 $/Monat gesamt statt ~28).
//
// DREI HEBEL, in der Reihenfolge ihrer Wirkung:
//   1. Modell   — GLM/Flash kosten rund ein Fuenfzehntel von Sonnet.
//   2. Cache    — ein Treffer kostet 10 % des Inputs (Anthropic; GLM cached
//                 implizit). Siehe die Warnung unten zur Mindestgroesse,
//                 die auf Haiku ANDERS ist.
//   3. Batch    — halber Preis, aber asynchron: nur fuer Plaene, und nur
//                 auf dem Anthropic-Weg (eine bewusste Sonnet-Wahl).

import type Anthropic from "@anthropic-ai/sdk";
import { COACH_MAX_TOKENS } from "./coach";
import type { BudgetLage } from "./budget";
import { anbieterVon, brauchtReasoning, kontextVollFuer, modellErlaubt, modellLabel, openrouterAktiv, CHAT_AUSWEICH, FLASH, GLM, HAIKU, MINIMAX, MISTRAL_FLASH, PLAN_1214, PRO, SONNET } from "./llm/modelle";
import type { ModellWahl } from "./llm/modellWahl";
import { STARTWERTE } from "./startwerte";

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
 * einzige tragende Grund war der zweite: Tool Search laeuft serverseitig
 * und wird als ZWEITE Inferenz abgerechnet.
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

/**
 * Der Aufgabentyp — als Enum, nicht als Freitext, und JEDER Aufrufer erklaert
 * seinen. Er ist der erste Eingang in die Modellwahl (siehe entscheideModell).
 *
 * "summary" fehlt hier bewusst: die Gespraechs-Verdichtung, die diesen Typ
 * gebraucht haette, ist entfernt (sie kostete einen Modellaufruf pro Nachricht
 * und stand mit ihrem eigenen Modell mitten im Nachrichtenpfad). Einen Typ zu
 * fuehren, den kein Aufrufer benutzt, waere genau die Sorte Attrappe, die das
 * Aufraeumen beseitigen soll.
 */
export type TaskTyp =
  /** Normale Chat-Nachricht (Text). */
  | "chat"
  /** Chat-Nachricht mit Bild — Bildverstehen ist der Fall, wo Haiku spuerbar abfaellt. */
  | "vision"
  /**
   * Vollstaendige Plan-Neuerstellung — aus einem Ereignis und als Wochenplanung
   * am Sonntagabend. Bis zum 12.11.2026 gab es daneben "plan-roll", den rollenden
   * Tageslauf; die Wochenplanung hat ihn ersetzt (lib/planFenster.ts).
   */
  | "plan"
  /** Der Morgengruss — die eine Nachricht, die der Athlet jeden Tag liest. */
  | "proaktiv"
  /**
   * Kurze proaktive Nachricht: Post-Workout, Gesundheitsalarm, Naehrstoff.
   *
   * WARUM GETRENNT VOM MORGENGRUSS: alle drei bekommen seit Session 35 einen
   * fertig GERECHNETEN Faktenblock (Vergleich zum eigenen Schnitt, Plan-Soll,
   * Form, Ueberlastungsurteil) — das Modell formuliert ihn nur noch, waehrend
   * der Morgengruss frei komponiert und die Nachricht ist, an der der Athlet
   * die Qualitaet misst ("bis jetzt habe ich noch nie eine gute
   * Morgen-Nachricht bekommen", Session 33).
   *
   * SEIT PHASE 2 DES GLM-UMBAUS laufen BEIDE Aufgaben auf GLM (AA-Index 57,
   * ueber Sonnet) — die Trennung bleibt, weil sie verschiedene /admin-Felder
   * und Budgets tragen koennen, nicht wegen einer Modell-Hierarchie.
   * Historisch: Haiku fuer kurz / Sonnet fuer den Morgengruss; Post-Workout
   * kostete am 11.08. 0.064 $ pro Nachricht auf Sonnet, auf GLM ~0.003 $.
   */
  | "proaktiv-kurz"
  /**
   * Die Nachricht nach dem Training (lib/sync.ts, postWorkoutRueckmeldung).
   *
   * EIGENE AUFGABE seit dem 20.12.2026, abgetrennt von "proaktiv-kurz":
   * nur diese Nachricht laeuft auf MiniMax M4 (Begruendung und Messung an
   * MINIMAX in lib/llm/modelle.ts). Alarm, Naehrstoff-Hinweis und
   * Willkommen bleiben auf FLASH — sie sind nicht geprueft, und zwei davon
   * gehen ueber Schemata, bei denen das Denken sonst abgeschaltet wird, was
   * MiniMax nicht zulaesst. Gesteuert vom /admin-Feld "proaktiv" wie die
   * beiden anderen ungefragten Nachrichten.
   */
  | "nach-einheit"
  /**
   * Interne Ableitung ohne Nutzertext, die in den Datensatz des Athleten
   * schreibt: Uhr-Schrittfolge, Naehrwertziele. (Die Auswertung eines
   * Dokuments lief bis zum 20.12.2026 auch hier, heute "dokument".)
   */
  | "profile_update"
  /**
   * Das Lesen eines hochgeladenen Dokuments — PDF oder Foto eines Plans
   * (lib/trainingHistory.ts), aus Chat, Telegram, WhatsApp, /profil und der
   * Einrichtung.
   *
   * EIGENE AUFGABE seit dem 20.12.2026, abgetrennt von "profile_update": das
   * Lesen laeuft auf Mistral 5 Flash, ein PDF als Seitenbilder (Begruendung
   * und Messung an MISTRAL_FLASH in lib/llm/modelle.ts). Gesteuert vom
   * /admin-Feld "intern" wie vorher.
   */
  | "dokument"
  /**
   * Der Wochen-Ernaehrungsplan (lib/essplanErstellen.ts): sieben Tage
   * Mahlzeiten nach Schema, danach maschinell gegen Ernaehrungsform und
   * Allergien geprueft.
   *
   * EIGENE AUFGABE seit dem 24.09.2026, mit eigener Grenze (12'000 Tokens
   * statt der 4'000 einer Umformung) und einem Modell, das sich an EINER
   * Stelle umstellen laesst. Vorgabe GLM, wie die uebrigen internen
   * Ableitungen — DeepSeek war es am 24.09. fuer ein paar Stunden (Wunsch
   * des Betreibers) und ging zurueck: in zwei echten Laeufen fiel sein
   * Entwurf beide Male durch, einmal mit 60-71 g Protein bei 110 g Ziel an
   * fuenf von sieben Tagen; GLM traf im Plan des Betreibers 120-146 g bei
   * 113 g. Gesteuert vom /admin-Feld "intern", wie "profile_update".
   */
  | "essplan";

/**
 * Alle Typen in einer Liste — fuer den Trockenlauf auf /admin und die Tests.
 * Wer einen Typ ergaenzt und ihn hier vergisst, sieht ihn dort nicht.
 */
export const ALLE_TASK_TYPEN: TaskTyp[] = ["chat", "vision", "plan", "proaktiv", "proaktiv-kurz", "nach-einheit", "profile_update", "dokument", "essplan"];

/** Alter Name, damit bestehende Signaturen lesbar bleiben. */
export type Aufgabe = TaskTyp;

/**
 * WOHER die Modellwahl kommt. Reihenfolge ist die Aufloesungsreihenfolge:
 * eine hoehere Stufe gewinnt immer gegen eine niedrigere.
 *
 *  1. capability_lock — harte Sperre. Ein Bild geht nie an ein Modell ohne
 *     Bildverstaendnis, egal was eingestellt ist. Streng genommen kein
 *     Fallback, sondern eine Sperre, und wird auch so protokolliert.
 *  2. user_override  — Eintrag in user_model_settings fuer diesen Athleten.
 *  3. global_default — Eintrag in app_settings, gilt fuer alle.
 *  4. code_default   — die Vorgabe aus dem Code bzw. einer Umgebungsvariable.
 *
 * Dazu "budget": der Chat laeuft auf dem Ausweichmodell, weil das Konto 80 %
 * seines Monatsbudgets erreicht hat (R-137, siehe chatAusweich unten).
 *
 * "cohort" (Plan-/Gruppen-Einstellung) gibt es in diesem Projekt nicht — es
 * gibt keine Tarife und keine Nutzergruppen. Die Stufe steht deshalb bewusst
 * NICHT in der Liste, statt als leerer Platzhalter mitzulaufen.
 */
export type EntscheidungsHerkunft = "capability_lock" | "user_override" | "global_default" | "code_default" | "fallback" | "budget";

/** Das Ergebnis der Modellwahl — eine Entscheidung, die sich erklaeren kann. */
export type ModelEntscheidung = {
  taskTyp: TaskTyp;
  modelKey: string;
  provider: "anthropic" | "openrouter";
  herkunft: EntscheidungsHerkunft;
  /** Klartext, taucht auf /admin und in der Diagnose-Spur auf. */
  grund: string;
  /**
   * Was eingestellt WAR, falls eine Sperre es verworfen hat. Ohne dieses Feld
   * sieht eine wirkungslose Einstellung auf /admin aus wie gar keine.
   */
  verworfen?: { modelKey: string; grund: string };
};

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
   * Bekommt der Athletenkontext seine volle Tiefe (alle Trainings, alle
   * Gesundheitstage, ganzes Gedaechtnis) oder die gekuerzte Fassung?
   *
   * Haengt am PREIS des gewaehlten Modells, nicht an der Aufgabe — siehe
   * kontextVollFuer() in lib/llm/modelle.ts. lib/coach.ts liest das als
   * `tiefe`.
   */
  kontextVoll: boolean;
  /**
   * Denk-Aufwand fuer OpenRouter-Modelle (`reasoning.effort`).
   *
   * Getrennt von `thinking`: Anthropic und OpenAI-foermige Anbieter druecken
   * dasselbe grundverschieden aus, und ein gemeinsames Feld erzeugt beim
   * falschen Anbieter einen 400. Undefined heisst "nicht anwendbar" (Anthropic
   * steuert es ueber `thinking`), `false` heisst ausdruecklich aus.
   */
  reasoning?: "low" | "medium" | "high" | false;
  /** Ueber die Batch API schicken (halber Preis, dafuer asynchron)? */
  batch: boolean;
  /** Kurze Begruendung fuer /admin und die Diagnose-Spur. */
  grund: string;
  /** Die Modellwahl mit ihrer Herkunft — siehe ModelEntscheidung. */
  entscheidung: ModelEntscheidung;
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


/**
 * Denk-Aufwand im Chat fuer fremde Modelle.
 *
 * GEMESSEN am 18.08. mit einer echten Athletenfrage gegen DeepSeek V4 Flash:
 *   aus     -> 10.3 s, korrektes Hochdeutsch
 *   low     -> 29.5 s, korrektes Hochdeutsch
 *   medium  -> 32.6 s, teils Schweizerdeutsch
 *   auto    -> 55.2 s, durchgehend Schweizerdeutsch
 *
 * Der Dialekt war KEIN Modellfehler, sondern eine Luecke im System-Prompt:
 * dort stand nur "Deutsch", und je laenger das Modell nachdachte, desto eher
 * entschied es sich fuer die vermeintlich passendere Variante bei einem
 * Schweizer Athleten. Die Sprachregel ist deshalb ausdruecklich geworden
 * (lib/coach.ts) — ohne sie waere "high" hier nicht vertretbar.
 *
 * Bei Vercels 60 s waeren 55 s unhaltbar gewesen; mit 300 s (siehe
 * app/api/coach/route.ts) ist der Aufwand tragbar. Notausgang ohne Deploy:
 * COACH_REASONING_EFFORT=low|medium|off.
 */
function chatReasoning(): "low" | "medium" | "high" | false {
  const v = (process.env.COACH_REASONING_EFFORT || "high").toLowerCase();
  if (v === "off" || v === "false" || v === "aus") return false;
  return v === "low" || v === "medium" ? v : "high";
}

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
/**
 * Die eigentliche Aufloesung fuer EIN Feld.
 *
 * Gibt neben dem Modell auch zurueck, welche Stufe gewonnen hat — und, falls
 * eine Sperre die Einstellung verworfen hat, WAS verworfen wurde. Ohne das
 * sieht eine wirkungslose Einstellung von aussen aus wie gar keine.
 */
function waehleModell(
  vorgabe: string,
  gewaehlt: string | null | undefined,
  opts: { brauchtBilder?: boolean; fremdErlaubt?: boolean },
  herkunftDerWahl?: "user_override" | "global_default",
): { model: string; hinweis: string; herkunft: EntscheidungsHerkunft; verworfen?: { modelKey: string; grund: string } } {
  if (!gewaehlt || gewaehlt === vorgabe) return { model: vorgabe, hinweis: "", herkunft: gewaehlt ? (herkunftDerWahl ?? "code_default") : "code_default" };
  const erlaubt = modellErlaubt(gewaehlt, opts);
  if (!erlaubt.ok) {
    return {
      model: vorgabe,
      hinweis: ` · ${modellLabel(gewaehlt)} ignoriert: ${erlaubt.grund}`,
      // Eine verworfene Einstellung ist eine SPERRE, keine Vorgabe — genau
      // die Unterscheidung, die der Auftrag verlangt.
      herkunft: "capability_lock",
      verworfen: { modelKey: gewaehlt, grund: erlaubt.grund },
    };
  }
  return { model: gewaehlt, hinweis: " · Modellwahl", herkunft: herkunftDerWahl ?? "user_override" };
}

type Gewaehlt = ReturnType<typeof waehleModell>;

/**
 * Laeuft DIESE Chat-Nachricht auf dem Ausweichmodell? (R-137, S-29)
 *
 * AUSGESCHALTET (STARTWERTE.kosten.ausweichAn): Fynn will jeden Modellwechsel
 * samt Kosten zuerst sehen (26.12.2026). Bis dahin behaelt der Chat bei jedem
 * Budgetstand sein Modell.
 *
 * Fynn, 22.12.2026: «Bei 80 % des Monatsbudgets wechselt der Chat auf das
 * Ausweichmodell; Plan und Sicherheit bleiben unberuehrt.» Das hebt den Entscheid
 * vom 07.09.2026 («keine Drosselung», lib/budget.ts) in genau diesem Punkt auf:
 * nur das Modell, nur die Aufgabe "chat". Antwortlaenge, Werkzeuge, Kontext und
 * alle Nachpruefungen bleiben gleich, und der Athlet erfaehrt davon nichts.
 *
 * Der Entscheid faellt einmal je Nachricht: beide Chat-Wege routen genau einmal,
 * vor der Werkzeug-Schleife. Eine Unterhaltung wechselt also nie mitten in der
 * Antwort.
 *
 * WANN NICHT gewechselt wird:
 *   - COACH_CHAT_MODEL ist gesetzt: der Notausgang gewinnt immer.
 *   - Es gilt ein Anthropic-Modell (manueller Not-Schalter, oder OpenRouter aus).
 *   - Fynn hat fuer DIESES Konto ein anderes Modell als die Vorgabe gewaehlt: das
 *     ist ein bewusster Entscheid (z. B. ein Modelltest), das Budget kippt ihn
 *     nicht. Eine gespeicherte Wahl, die der Vorgabe entspricht, sagt nichts
 *     anderes als die Vorgabe und wechselt mit; ebenso die globale Vorgabe.
 */
function chatAusweich(w: Gewaehlt, vorgabe: string, budget: BudgetLage | undefined): Gewaehlt {
  if (!STARTWERTE.kosten.ausweichAn) return w;
  if (!budget || !(budget.anteil >= STARTWERTE.kosten.ausweichAb)) return w;
  if (process.env.COACH_CHAT_MODEL || !istFremdesModell(w.model) || w.model === CHAT_AUSWEICH) return w;
  if (w.herkunft === "user_override" && w.model !== vorgabe) return w;
  return {
    model: CHAT_AUSWEICH,
    hinweis: ` · Ausweichmodell ab ${Math.round(STARTWERTE.kosten.ausweichAb * 100)} % des Monatsbudgets`,
    herkunft: "budget",
  };
}

/** Aus der Feld-Aufloesung eine vollstaendige, erklaerbare Entscheidung machen. */
function entscheidungAus(taskTyp: TaskTyp, w: Gewaehlt, grund: string): ModelEntscheidung {
  return {
    taskTyp,
    modelKey: w.model,
    provider: anbieterVon(w.model) === "anthropic" ? "anthropic" : "openrouter",
    herkunft: w.herkunft,
    grund,
    ...(w.verworfen ? { verworfen: w.verworfen } : {}),
  };
}

/**
 * Welches Modell, welche Grenzen.
 *
 * `budget` darf fehlen (z.B. interne Aufrufe ohne Athletenbezug). Gelesen wird
 * es nur im Chat-Zweig (chatAusweich): jede andere Aufgabe laeuft bei jedem
 * Budgetstand gleich.
 */
export function route(
  aufgabe: Aufgabe,
  budget?: BudgetLage,
  opts: {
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
    /** Welche Stufe je Feld gewonnen hat — siehe lib/llm/modellWahl.ts. */
    wahlHerkunft?: Partial<Record<"chat" | "bild" | "plan" | "proaktiv" | "intern", "user_override" | "global_default">>;
  } = {},
): Routing {
  // Eine ausdrueckliche Umgebungsvariable gewinnt immer: sie ist der
  // Notausgang, wenn Haiku im echten Betrieb doch nicht reicht.
  const erzwungen = process.env.COACH_CHAT_MODEL;

  // `budget` liest NUR der Chat-Zweig ganz unten (chatAusweich, R-137, seit
  // 26.12.2026). Die Drosselstufen von frueher (kein Sonnet ab 80 %, kurze
  // Antworten ab 85 %) bleiben abgeschafft, und die harten Notbremsen in
  // lib/budget.ts stoppen weiter VOR dem Routing (darfChatten/darfProaktiv,
  // sperreBeiGesamtbudget).
  const fremd = { fremdErlaubt: opts.fremdErlaubt };

  if (aufgabe === "plan") {
    // VORGABE GLM (27.08.2026, Phase 1 des GLM-Umbaus, ausdrueckliche
    // Entscheidung des Betreibers): Artificial-Analysis-Index 57 gegen 53-55
    // bei Sonnet, im Live-Test 3.7-5.1 s und $0.012-0.017 je Lauf statt
    // ~$0.14 — der teuerste Einzelposten des Systems faellt damit um ~90 %.
    // Der Batch-Umweg (gebaut, weil Sonnet-Plaene an Vercels 60-Sekunden-
    // Deckel starben) ist fuer GLM unnoetig: der Direktweg ist schneller, als
    // der Batch-Banner ueberhaupt erscheinen kann.
    //
    // Die Athletenwahl ist WIEDER angeschlossen (sie war entfernt, als es nur
    // Sonnet-ueber-Batch gab): wer auf /admin ein Anthropic-Modell waehlt,
    // bekommt automatisch wieder den Batch-Weg — `batch` haengt am
    // gewaehlten Modell, nicht an der Aufgabe.
    //
    // SEIT DEM 20.12.2026 V4.1 FLASH 1214 statt GLM (Betreiber-Entscheid nach
    // echten Neuaufbauten, blind 6.75 gegen 5.75 — Messung an PLAN_1214 in
    // lib/llm/modelle.ts). Faellt 1214 aus, uebernimmt GLM (Kreuz-Rueckfall).
    const planVorgabe = opts.fremdErlaubt && openrouterAktiv() ? PLAN_1214 : SONNET;
    const w = waehleModell(planVorgabe, opts.wahl?.plan, fremd, opts.wahlHerkunft?.plan);
    return {
      model: w.model,
      // 100'000 fuer fremde Modelle (Betreiber 20.12.2026: "Kontext nicht
      // begrenzen, Grenze ruhig auf 100000"): 1214 denkt mit "high" bis
      // ~23'000 Tokens und schreibt den Plan danach; mit 16'000 wurden 3 von 4
      // Plaenen abgeschnitten, mit 32'000 lag die Spitze bei 28'666. Ein
      // hoeherer Deckel kostet fuer sich nichts. Anthropic bleibt bei 16'000
      // (Haiku erlaubt hoechstens 64'000, und dort denkt der Direktweg nicht).
      maxTokens: istFremdesModell(w.model) ? 100_000 : 16000,
      // BEWUSST NICHT denkenFuer(): Sonnet denkt hier NICHT (ohne
      // thinking-Feld denkt Sonnet 5 adaptiv, und die Denk-Tokens haben in
      // Session 31 die eigene 38-Sekunden-Frist gerissen). Fuer fremde
      // Modelle ist das Feld wirkungslos — bei GLM gilt stattdessen das
      // Pflicht-Reasoning ueber `reasoning` unten.
      thinking: w.model === HAIKU ? haikuThinking(HAIKU_THINKING_TOKENS) : { type: "disabled" },
      kontextVoll: kontextVollFuer(w.model),
      // "high" seit dem 20.12.2026 (1214): gemessen und bewertet ist nur
      // diese Stufe. Mit "medium" brach 1214 bei 16'000 Tokens unzuverlaessig
      // ab, und der Plan ist die eine Aufgabe, bei der Qualitaet vor Tempo
      // geht. Bis dahin "medium" fuer GLM.
      reasoning: istFremdesModell(w.model) ? "high" : undefined,
      // Nur Anthropic hat eine Batch API. Ein fremdes Modell muss synchron
      // laufen — sonst wanderte es in einen Batch-Pfad, den es nicht gibt.
      batch: anbieterVon(w.model) === "anthropic",
      // Am TATSAECHLICH aufgeloesten Modell formuliert, nicht an der Lage:
      // mit offener Wahl kann hier auch Haiku stehen, und "Sonnet ueber
      // Batch" neben der Modellspalte "Haiku 4.5" waere genau die
      // widerspruechliche Diagnose, an der dieses Projekt schon Zeit
      // verloren hat (Runde-3-Notiz des Reviews).
      grund:
        (anbieterVon(w.model) !== "anthropic"
          ? `Plan: ${modellKurz(w.model)} direkt (Sekunden statt Batch)`
          : `Plan: ${modellKurz(w.model)} ueber Batch (halber Preis)`) + w.hinweis,
      entscheidung: entscheidungAus(aufgabe, w, "Plan"),
    };
  }

  // OHNE `&& sonnetErlaubt` — und das ist der Kern dieses Zweigs.
  //
  // Die Bedingung stand hier und liess den Zweig ab 80 % Budget einfach
  // UEBERSPRINGEN. Danach faellt die Anfrage weiter unten in den normalen
  // Chat-Zweig, und der liest opts.wahl?.chat OHNE brauchtBilder. Beide
  // Chat-Pfade rufen mit fremdErlaubt:true auf, die Chat-Wahl steht in
  // Produktion bei allen Konten auf DeepSeek, und BEIDE DeepSeek-Modelle
  // haben bilder:false — ab 80 % ging ein Foto also an ein Modell, das
  // keine Bilder sieht. Der Athlet bekommt darauf keine Fehlermeldung,
  // sondern eine frei erfundene Antwort ueber ein Bild, das nie ankam.
  //
  // Bildverstehen ist eine FAEHIGKEITS-Anforderung, keine Komfortstufe:
  // sie darf nie am Budgetstand haengen. Gespart wird deshalb ueber das
  // Modell INNERHALB des Zweigs (Sonnet -> Haiku, beide koennen Bilder),
  // nicht ueber das Verlassen des Zweigs.
  if (aufgabe === "vision") {
    // VORGABE GLM (Phase 3 des GLM-Umbaus, 27.08.2026): GLM versteht Bilder
    // (input_modalities live geprueft; im E2E ein erzeugtes PNG per Schema
    // korrekt beschrieben — ein ECHTES Essensfoto ist noch offen) — bei einem Fuenfzehntel des Sonnet-Preises. brauchtBilder
    // bleibt die harte Sperre: hier faellt DeepSeek durch, auch wenn jemand
    // es eintraegt. Ohne fremdErlaubt/OpenRouter wie bisher Sonnet.
    const visionVorgabe = opts.fremdErlaubt && openrouterAktiv() ? GLM : SONNET;
    const w = waehleModell(visionVorgabe, opts.wahl?.bild, { ...fremd, brauchtBilder: true }, opts.wahlHerkunft?.bild);
    return {
      model: w.model,
      // KEIN `gedrosselt ? 1500` mehr (Phase 3): bei GLM zaehlt das
      // Pflicht-Reasoning gegen dieselbe Grenze wie die Antwort — 1500
      // haette das Schema-JSON der Foto-Analyse abgeschnitten, und
      // max_tokens ist laut lib/budget.ts ohnehin kein Sparhebel
      // (abgerechnet wird, was entsteht, nicht die Obergrenze). meal.ts
      // hat sich bisher mit einer eigenen Untergrenze dagegen gewehrt;
      // die bleibt als Netz, noetig ist sie nicht mehr.
      maxTokens: COACH_MAX_TOKENS,
      thinking: denkenFuer(w.model, HAIKU_THINKING_TOKENS),
      kontextVoll: kontextVollFuer(w.model),
      reasoning: istFremdesModell(w.model) ? "low" : undefined,
      batch: false,
      // Am TATSAECHLICHEN Modell formuliert statt an sonnetErlaubt — mit der
      // GLM-Vorgabe entscheidet das Budget hier im Normalfall gar nichts
      // mehr, und "Sonnet" neben der Modellspalte "GLM" waere die
      // widerspruechliche Diagnose aus der Runde-3-Notiz des Plan-Zweigs.
      grund:
        `Bild im Chat: ${modellKurz(w.model)} (Bildverstehen)` +
        w.hinweis,
      entscheidung: entscheidungAus(aufgabe, w, "Bild: Modell muss Bilder verstehen"),
    };
  }

  if (aufgabe === "proaktiv-kurz") {
    // Ueber COACH_PROAKTIV_KURZ_MODEL umstellbar, falls die Qualitaet im
    // Alltag doch abfaellt — der Wechsel ist dann eine Umgebungsvariable,
    // kein Code-Umbau.
    // AUF V4.1 FLASH seit dem 25.10.2026 (Betreiber-Entscheid), wie der
    // Morgengruss und der Chat — dieselbe Stimme in jeder Nachricht. Vorher
    // GLM (Phase 2 des GLM-Umbaus, 27.08.2026); gemessen 27.09.-25.10.: alle
    // sieben Coach-Nachrichten mit chinesischen Schriftzeichen mitten im
    // Deutsch kamen von GLM, eine davon nach dem Training.
    const kurzVorgabe =
      process.env.COACH_PROAKTIV_KURZ_MODEL || (opts.fremdErlaubt && openrouterAktiv() ? FLASH : HAIKU);
    const w = waehleModell(kurzVorgabe, opts.wahl?.proaktiv, fremd, opts.wahlHerkunft?.proaktiv);
    return {
      model: w.model,
      // 12'000 fuer fremde Modelle: Denken "high" zaehlt gegen dieselbe Grenze
      // wie die Nachricht (im Vergleichstest bis 4'759 Denk-Tokens bei einer
      // Planfrage). Abgerechnet wird, was entsteht, nicht die Obergrenze.
      maxTokens: istFremdesModell(w.model) ? 12_000 : 4000,
      thinking: denkenFuer(w.model, THINKING_MINIMUM),
      kontextVoll: kontextVollFuer(w.model),
      // Wirkt in den Werkzeug-Runden (Post-Workout, Gesundheitsalarm). Die
      // Schema-Wege (Naehrstoff-Hinweis, Willkommen) schalten das Denken bei
      // DeepSeek ab (lib/llm/openrouterBody.ts) — dort formt es nur um.
      reasoning: istFremdesModell(w.model) ? "high" : undefined,
      batch: false,
      grund: `Kurze proaktive Nachricht: ${modellKurz(w.model)}` + w.hinweis,
      entscheidung: entscheidungAus(aufgabe, w, "Kurze proaktive Nachricht"),
    };
  }

  if (aufgabe === "nach-einheit") {
    // AUF MINIMAX M4 seit dem 20.12.2026 (Betreiber-Entscheid nach einer
    // Blindprobe, siehe MINIMAX in lib/llm/modelle.ts). Ohne OpenRouter wie
    // "proaktiv-kurz" auf Haiku. Dasselbe Feld "proaktiv" auf /admin wie die
    // anderen ungefragten Nachrichten; eine Wahl dort gilt auch hier.
    const vorgabe = opts.fremdErlaubt && openrouterAktiv() ? MINIMAX : HAIKU;
    const w = waehleModell(vorgabe, opts.wahl?.proaktiv, fremd, opts.wahlHerkunft?.proaktiv);
    return {
      model: w.model,
      // Wie "proaktiv-kurz": Luft fuer Denken "high". In der Probe brauchte
      // MiniMax hoechstens 2'317 Ausgabe-Tokens samt Denken.
      maxTokens: istFremdesModell(w.model) ? 12_000 : 4000,
      thinking: denkenFuer(w.model, THINKING_MINIMUM),
      kontextVoll: kontextVollFuer(w.model),
      reasoning: istFremdesModell(w.model) ? "high" : undefined,
      batch: false,
      grund: `Nach dem Training: ${modellKurz(w.model)}` + w.hinweis,
      entscheidung: entscheidungAus(aufgabe, w, "Nachricht nach dem Training"),
    };
  }

  if (aufgabe === "proaktiv") {
    // Proaktive Nachrichten sind das Aushaengeschild (Session 33: "noch nie
    // eine gute Morgen-Nachricht bekommen").
    // VORGABE V4.1 FLASH seit dem 25.10.2026 (Betreiber-Entscheid), vorher
    // GLM (Phase 2 des GLM-Umbaus). Gemessen 27.09.-25.10.: an 59 von 189
    // Tagen (31 %) brach der erste Versuch des Morgengrusses an der Frist ab,
    // der Text kam im Schnitt 11 Minuten spaeter; und fuenf Morgengruesse
    // trugen chinesische Schriftzeichen mitten im Deutsch ("继续 schlafen").
    const proaktivVorgabe = opts.fremdErlaubt && openrouterAktiv() ? FLASH : SONNET;
    const w = waehleModell(proaktivVorgabe, opts.wahl?.proaktiv, fremd, opts.wahlHerkunft?.proaktiv);
    return {
      model: w.model,
      // Siehe proaktiv-kurz: Luft fuer Denken "high".
      maxTokens: istFremdesModell(w.model) ? 12_000 : 4000,
      thinking: denkenFuer(w.model, THINKING_MINIMUM),
      kontextVoll: kontextVollFuer(w.model),
      reasoning: istFremdesModell(w.model) ? "high" : undefined,
      batch: false,
      // Am aufgeloesten Modell formuliert, nicht an der Lage — der alte Text
      // ("Proaktiv: Sonnet") stand nach dem GLM-Wechsel neben model=GLM.
      grund: `Proaktiv: ${modellKurz(w.model)}` + w.hinweis,
      entscheidung: entscheidungAus(aufgabe, w, "Morgengruss"),
    };
  }

  if (aufgabe === "dokument") {
    // AUF MISTRAL 5 FLASH seit dem 20.12.2026 (Betreiber-Entscheid nach
    // einem Lesetest, siehe MISTRAL_FLASH in lib/llm/modelle.ts). Ohne
    // OpenRouter Haiku, das PDFs selbst liest. Dasselbe Feld "intern" auf
    // /admin wie bis dahin unter "profile_update"; eine Wahl dort gilt auch
    // hier (in Produktion am 20.12.2026 keine gespeichert, nur lesend geprueft).
    const vorgabe = opts.fremdErlaubt && openrouterAktiv() ? MISTRAL_FLASH : HAIKU;
    const w = waehleModell(vorgabe, opts.wahl?.intern, fremd, opts.wahlHerkunft?.intern);
    return {
      model: w.model,
      // 100'000 (Betreiber, 20.12.2026: "um sicher zu sein"). Ein
      // abgeschnittenes Dokument faellt niemandem auf — es fehlt einfach der
      // Rest. Gemessen brauchte ein 20-Wochen-Plan 7'368 Tokens samt Denken.
      // Abgerechnet wird nur, was entsteht; maxTokensFuer klemmt auf die
      // Grenze des Modells (Haiku 64'000).
      maxTokens: istFremdesModell(w.model) ? 100_000 : 20_000,
      // Haiku wie bisher unter "profile_update" ohne Denken.
      thinking: { type: "disabled" },
      kontextVoll: kontextVollFuer(w.model),
      // Mistral denkt Pflicht; "low" wie im Lesetest.
      reasoning: istFremdesModell(w.model) ? "low" : undefined,
      batch: false,
      grund: `Dokument lesen: ${modellKurz(w.model)}` + w.hinweis,
      entscheidung: entscheidungAus(aufgabe, w, "Dokument lesen"),
    };
  }

  if (aufgabe === "profile_update") {
    // Seit strukturiert.ts auch OpenRouter kann, ist dieser Pfad waehlbar —
    // vorher stand hier hart HAIKU, und eine Einstellung auf /admin hatte
    // keine Wirkung.
    // AUF GLM (Phase 2 des GLM-Umbaus, 27.08.2026): schema-gebundene
    // Umformungen mit maschineller Pruefung (mitSparModell) — GLM traf im
    // Werkzeug-Livetest die Schemata exakt, und je seltener die Pruefung
    // durchfaellt, desto seltener zahlt der teure Sonnet-Zweitversuch.
    const internVorgabe = opts.fremdErlaubt && openrouterAktiv() ? GLM : HAIKU;
    const w = waehleModell(internVorgabe, opts.wahl?.intern, fremd, opts.wahlHerkunft?.intern);
    return {
      model: w.model,
      // 4000 statt 2000 (27.08.2026): GLM ist ab Phase 0 als intern-Modell
      // waehlbar, und sein Pflicht-Reasoning zaehlt gegen max_tokens (im
      // Werkzeug-Test 40, im Plan-Test bis 1'700 Denk-Tokens). Bei 2000
      // haette eine nachdenkliche Uhr-Schrittfolge das Schema-JSON
      // abgeschnitten — und ein abgeschnittenes JSON wirft beim Parsen,
      // nicht beim Modell. Kostenfrei: abgerechnet wird, was entsteht.
      maxTokens: 4000,
      // Reine Umformung nach festem Schema — Denken bringt hier nichts und
      // wuerde nur das knappe max_tokens auffressen.
      // Reine Umformung nach festem Schema — Denken bringt nichts und wuerde
      // nur das knappe max_tokens auffressen. Gilt fuer beide Anbieter.
      thinking: { type: "disabled" },
      kontextVoll: kontextVollFuer(w.model),
      // Explizit statt Grundgeruest-Default (Review-Befund Phase 3): der
      // Wert ist derselbe ("low"), aber so hat die reasoningEffort-
      // Durchreichung der Aufrufer (trainingHistory) einen echten Leser —
      // und eine kuenftige Aenderung wirkt an EINER Stelle.
      reasoning: istFremdesModell(w.model) ? "low" : undefined,
      batch: false,
      grund: `Interne Umformung: ${modellKurz(w.model)} ohne Denken` + w.hinweis,
      entscheidung: entscheidungAus(aufgabe, w, "Interne Ableitung"),
    };
  }

  if (aufgabe === "essplan") {
    // VORGABE GLM (24.09.2026: nach einem Versuch mit DeepSeek auf Wunsch des
    // Betreibers zurueck, Begruendung am Aufgabentyp oben). Der Rueckfall
    // ueber Kreuz (lib/llm/modelle.ts) macht DeepSeek zum zweiten Entwurf.
    // Ohne OpenRouter Haiku, wie bei den internen Ableitungen — eine
    // Vorgabe, die der Aufruf nicht erreichen kann, liesse den Plan lautlos
    // ausfallen.
    const essplanVorgabe = opts.fremdErlaubt && openrouterAktiv() ? GLM : HAIKU;
    const w = waehleModell(essplanVorgabe, opts.wahl?.intern, fremd, opts.wahlHerkunft?.intern);
    return {
      model: w.model,
      // Sieben Tage mit je vier bis fuenf Mahlzeiten, Einkaufsliste und Tipps
      // — und GLMs Pflicht-Reasoning obendrauf, das gegen dieselbe Grenze
      // zaehlt. Abgerechnet wird, was entsteht.
      maxTokens: 12_000,
      thinking: { type: "disabled" },
      kontextVoll: kontextVollFuer(w.model),
      // Gilt nur fuer GLM (Pflicht-Reasoning): DeepSeek bekommt im
      // strukturierten Aufruf `reasoning: {enabled: false}`
      // (lib/llm/openrouterBody.ts).
      reasoning: istFremdesModell(w.model) ? "low" : undefined,
      batch: false,
      grund: `Wochen-Ernaehrungsplan: ${modellKurz(w.model)}` + w.hinweis,
      entscheidung: entscheidungAus(aufgabe, w, "Wochen-Ernaehrungsplan"),
    };
  }

  // Normaler Chat.
  // VORGABE FLASH (22.08.2026, ausdrueckliche Entscheidung des Betreibers).
  // Seit dem 25.10.2026 ist Flash V4.1 (1017) ueber Fireworks, Together als
  // Ausweich — die Messung dazu steht bei FLASH in lib/llm/modelle.ts.
  //
  // Der Rueckfall auf Haiku ist kein Geschmack, sondern eine Notwendigkeit:
  // ohne eingeschaltetes OpenRouter ist Flash gar nicht erreichbar, und eine
  // Vorgabe, die der Aufruf nicht erreichen kann, laesst den Chat lautlos
  // ausfallen. Dasselbe Muster wie beim Plan weiter oben.
  const chatVorgabe = opts.fremdErlaubt && openrouterAktiv() ? FLASH : HAIKU;
  const wChat = chatAusweich(
    waehleModell(erzwungen || chatVorgabe, opts.wahl?.chat, fremd, opts.wahlHerkunft?.chat),
    chatVorgabe,
    budget,
  );
  const model = wChat.model;
  // Das Ausweichmodell denkt laenger, und Denken zaehlt gegen dieselbe Grenze
  // wie die Antwort: mehr Luft, damit keine Antwort abgeschnitten wird.
  const maxTokens = wChat.herkunft === "budget" ? Math.max(COACH_MAX_TOKENS, STARTWERTE.kosten.ausweichMaxTokens) : COACH_MAX_TOKENS;
  // Das Denk-Budget muss echt kleiner als max_tokens sein, sonst lehnt die
  // API ab.
  const denkBudget = Math.min(HAIKU_THINKING_TOKENS, Math.floor(maxTokens / 2));
  return {
    model,
    maxTokens,
    thinking: denkenFuer(model, denkBudget),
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
    // Denken nur bei fremden Modellen — Anthropic steuert das ueber `thinking`.
    reasoning: istFremdesModell(model) ? chatReasoning() : undefined,
    kontextVoll: kontextVollFuer(model),
    batch: false,
    grund: `Chat: ${modellKurz(model)}` + wChat.hinweis,
    // DIE ZENTRALE REGEL DIESES UMBAUS: task_type "chat" benutzt das
    // konfigurierte Chat-Modell. Punkt. Kein Aufstieg auf ein staerkeres
    // Modell wegen Nachrichtenlaenge, Stichwoertern, Werkzeug-Bedarf oder
    // einer Komplexitaets-Schaetzung — solche Heuristiken gibt es hier nicht
    // und sollen auch nicht zurueckkommen.
    entscheidung: entscheidungAus(aufgabe, wChat, "Chat"),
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
 * Seit dem 26.08. ist das entschieden: es gehen IMMER alle Werkzeuge mit.
 * Der Grund steht in lib/coachTools.ts — ein Werkzeug, das der Coach nicht
 * sieht, ist fuer den Athleten dasselbe wie eines, das es nicht gibt, und
 * genau das ist in Produktion passiert (Strava-Segmente). Der Schalter dafuer
 * ist entfernt; Zurueckhaltung waere hier am falschen Ende gespart.
 */

/** Nur fuer die Anzeige: kurzer Modellname. */
export function modellKurz(model: string): string {
  // Registrierte Modelle tragen ihr Label selbst — die Liste darunter bleibt
  // nur fuer IDs, die (noch) nicht in MODELLE stehen.
  const label = modellLabel(model);
  if (label !== model) return label;
  if (model.includes("haiku")) return "Haiku 4.5";
  if (model.includes("sonnet")) return "Sonnet 5";
  if (model.includes("opus")) return "Opus";
  return model;
}


// ── MARKETING-ZENTRALE (AUFTRAG-MARKETING-AGENTUR.md) ───────────────────────
//
// Bewusst KEIN TaskTyp: die Rollen des Marketing-Teams sind keine Athleten-
// Aufgabe, haengen an keinem /admin-Modellfeld (das ist je Athlet in Spalten
// gespeichert) und tauchen deshalb auch nicht in ALLE_TASK_TYPEN auf. Die
// Wahl trifft trotzdem DIESE Datei, nicht die Rolle — derselbe Grundsatz.
//
// VORGABE (09.10.2026): Routine auf DeepSeek V4 Flash, die „starken“ Rollen
// (Texte nach aussen, CMO, Marke & Recht) auf DeepSeek V4 Pro — beide ueber
// den gepruefen OpenRouter-Weg. Im Plan stand Sonnet 5; das Projekt fuehrt
// Anthropic aber nur als bewusste Wahl (Phase-5-Guard in tests/routing),
// deshalb ist Sonnet in /admin/marketing/einstellungen waehlbar statt
// Vorgabe. Ohne OpenRouter faellt beides auf Anthropic zurueck, wie ueberall.
export type MarketingRouting = {
  model: string;
  maxTokens: number;
  reasoning: "low" | false;
  thinking: Anthropic.MessageCreateParams["thinking"];
  grund: string;
};

export function routeMarketing(art: "schnell" | "stark", wahlStark?: string | null): MarketingRouting {
  const mitOpenRouter = openrouterAktiv();
  let model = art === "schnell" ? (mitOpenRouter ? FLASH : HAIKU) : mitOpenRouter ? PRO : SONNET;
  let grund = art === "schnell" ? "Marketing-Routine" : "Marketing: Texte und Strategie";
  if (art === "stark" && wahlStark && wahlStark !== model) {
    const erreichbar = anbieterVon(wahlStark) === "anthropic" ? Boolean(process.env.ANTHROPIC_API_KEY) : mitOpenRouter;
    const erlaubt = modellErlaubt(wahlStark, { fremdErlaubt: true });
    if (erlaubt.ok && erreichbar) {
      model = wahlStark;
      grund += " · Wahl auf /admin/marketing";
    } else {
      grund += ` · ${modellLabel(wahlStark)} ignoriert (${erlaubt.ok ? "nicht erreichbar" : erlaubt.grund})`;
    }
  }
  return {
    model,
    maxTokens: art === "schnell" ? 6000 : 12_000,
    reasoning: istFremdesModell(model) && brauchtReasoning(model) ? "low" : false,
    thinking: { type: "disabled" },
    grund: `${grund}: ${modellKurz(model)}`,
  };
}
