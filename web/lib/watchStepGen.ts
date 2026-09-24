// Erzeugt die strukturierte Uhr-Form EINER Einheit — erst dann, wenn sie
// wirklich gebraucht wird (beim Push auf die Garmin-Uhr).
//
// WARUM AUSGELAGERT: Die Plan-Neuerstellung erzeugte diese Strukturen bisher
// für alle 14 Tage im Voraus, in demselben Modellaufruf. Gemessen machten sie
// 48-68 % des gesamten erzeugten JSON aus — der mit Abstand grösste Posten.
// Zusammen mit rund 36'000 Input-Tokens brauchte der Aufruf dadurch mehr als
// die 60 Sekunden, die Vercel einer Function zugesteht, und wurde mitten drin
// abgeschossen (live gemessen: 58,296 Sekunden, danach 499 "Client
// disconnected"). Der Athlet sah davon nichts ausser einer roten Meldung.
//
// Und der Aufwand war grösstenteils umsonst: gepusht wird immer nur eine
// einzelne Einheit, auf ausdrücklichen Wunsch. Für dreizehn andere Tage
// entstand eine vollständige Schrittstruktur, die nie jemand angesehen hat.
//
// NEBENEFFEKT, DER ETWAS BESSER MACHT: weil die Struktur jetzt bei Bedarf
// entsteht, ist JEDE Einheit pushbar — auch eine aus der zweiten Woche, die
// erst später ins Sieben-Tage-Fenster rutscht. Vorher hätte genau die keine
// Struktur mehr gehabt.
//
// MODELL UND REGELN BEWUSST UNVERÄNDERT: derselbe Modell-Tier wie bei der
// Planung und die Strukturregeln wortgleich aus lib/phasePlan.ts übernommen.
// Eine schwächere Variante hätte hier gespart, aber genau die Regression
// riskiert, die schon einmal gemeldet wurde ("es sollte genauer sein" — aus
// einer mehrschrittigen Einheit wurde ein einziger Block über die Gesamtdauer).

import type { WatchPlan, WatchSport, WatchStep } from "@/db/schema";
import { mitSparModell } from "./coach";
import { routeFuerAthlet } from "./llm/modellWahl";
import { rueckfallModellFuer } from "./llm/modelle";
import { schluesselVorhanden } from "./llm/aufruf";
import { strukturierterAufruf } from "./llm/strukturiert";
import { WATCH_STEPS_ARRAY_SCHEMA } from "./watchStepSchema";
import { pruefeKraftStruktur, pruefeStrukturTreue, strukturHinweisOderNull } from "./uhrStrukturTreue";
import { bereinigeZiele, zielePlausibel } from "./uhr/zielPlausibilitaet";
import { ohnePaceBergauf } from "./uhr/bergaufZiel";
import type { Schwellen, Verlust } from "./uhr/abbildung";

// Ein einzelnes Workout ist klein (gemessen 90-280 Output-Tokens). Grosszügig
// gedeckelt, damit auch ein langer Kraft-Zirkel vollständig durchkommt.
// Seit dem 27.08. nur noch die UNTERGRENZE — das tatsaechliche Budget kommt
// aus dem Routing (siehe generateWatchSteps), damit ein Pflicht-Reasoning-
// Modell (GLM) Luft fuer seine Denk-Tokens hat.
const MAX_TOKENS = 2000;
// Deutlich unter dem 60-Sekunden-Deckel: hier laufen ggf. mehrere Workouts
// nacheinander, und danach kommen noch die Garmin-Requests.
const DEADLINE_MS = 20_000;

// Wortgleich aus lib/phasePlan.ts übernommen. Diese Regeln sind der eigentliche
// Wirkmechanismus, nicht das JSON-Schema: das Schema erzwingt nur die FORM
// (Zeit oder Distanz, gültige Schritttypen), nicht die inhaltliche Struktur.
export const WATCH_STRUCTURE_RULES =
  "- watchSteps muss ein ECHTES strukturiertes Workout sein, so wie es auf einer Sportuhr angezeigt würde. Nennt der Text eine Struktur wie \"45-50 Min locker, danach 6x100m Steigerungen mit vollständiger Erholung\", wird daraus exakt: ein warmup-Schritt (~45-50 Min, lockeres Ziel), ein repeat-Block (6x: interval-Schritt über 100m ohne enges Zeitziel + recovery-Schritt), optional cooldown falls genannt. Intervalle/Steigerungen/Sprints IMMER als eigene Schritte modellieren, nicht in die Gesamtdauer verrechnen; nur eine wirklich durchgehende Einheit ohne jede Struktur (Longrun, lockerer Dauerlauf) darf ein einzelner interval-Schritt über die Gesamtdauer sein.\n" +
  "- Kraft/Core/Cardio/HIIT/Yoga modellierst du als zeitbasierte Schritte MIT description je Übung, z.B. \"3x60s Plank, 60s Pause\" als repeat(3x: [interval 1 Min 'Plank', rest 1 Min 'Pause']) — die Uhr misst dann jede Halte- und Pausenzeit; reps-basierte Übungen als realistische Zeitschätzung mit der Wiederholungszahl in der description.\n" +
  // Gemessen am 21.09.2026 an den Kraft-Strukturen der Produktion: Saetze in
  // einen 12-Minuten-Schritt gefaltet ("Kniebeuge: 4 Saetze a 8-12 Wdh."),
  // Schritte ganz ohne Uebungsnamen, und Zielwerte wie "Puls 80-90" (die
  // "% 1RM" aus dem Text) oder "Watt 0-0". lib/uhrStrukturTreue.ts und
  // lib/uhr/zielPlausibilitaet.ts fangen das ab — die Regel hier soll es gar
  // nicht erst entstehen lassen.
  // Seit dem 23.09.2026 geht Kraft so auf die Garmin-Uhr, wie Garmin selbst
  // Kraft beschreibt (lib/uhr/garminKraft.ts): Uebung aus dem Katalog,
  // Wiederholungen statt Countdown. Dafuer braucht jeder Satz einen
  // erkennbaren Uebungsnamen und die Wiederholungszahl im Feld reps.
  "- KRAFT im Detail: JEDER SATZ ist ein eigener Schritt — pro Übung ein repeat-Block mit iterations = Anzahl Sätze, darin ein interval-Schritt und ein rest-Schritt (NIE recovery) für die Satzpause. Der interval-Schritt trägt: description = gängiger Übungsname zuerst (Kniebeuge, Kreuzheben, Ausfallschritt, Bulgarian Split Squat, Hip Thrust, Bankdrücken, Rudern, Klimmzug, Liegestütze, Plank, Dead Bug …), dann Zusätze; reps = Wiederholungen je Satz (bei '8-12' die 8); gewichtKg, wenn ein Gewicht genannt ist; durationMinutes = realistische Satzdauer. Halteübungen (Plank, Wandsitz, Hängen) ohne reps, mit durationMinutes. NIE mehrere Sätze in einen langen Schritt packen ('Kniebeuge: 4 Sätze, 12 Min' ist falsch). Kraft, Yoga und Pilates bekommen KEIN target.\n" +
  // 23.09.2026: der Athlet liest den Aufbau auf /plan (lib/uhr/aufbau.ts)
  // statt des ganzen Coach-Textes — "viel zu lange, und bei Krafttrainings
  // verstehe ich teils nicht, was ich machen muss". Dafuer braucht jede
  // Uebung einen sauberen Namen und einen knappen Hinweis getrennt von der
  // Uhr-Beschriftung.
  "- Bei Kraft/Core/HIIT/Yoga trägt jeder interval-Schritt zusätzlich: uebung = NUR der Übungsname, wie ihn ein Athlet sucht ('Kniebeuge', 'Bulgarian Split Squat', 'Pallof Press'), ohne Zahlen und ohne Zusätze; hinweis = der wichtigste Ausführungshinweis aus dem Text in höchstens 60 Zeichen ('kontrolliert absenken', '2 Wdh. in Reserve'), ohne Wiederholungen, Gewicht oder Dauer — die stehen in eigenen Feldern. 'pro Bein'/'pro Seite' gehört in die description, nicht in den hinweis.\n" +
  "- kurz: EIN Satz, höchstens 110 Zeichen, für den Athleten — worum es in der Einheit geht und wie sie sich anfühlen soll ('Maximalkraft Beine: schwer, aber sauber — zwei Wiederholungen in Reserve.'). Keine Zahlen aus dem Aufbau wiederholen, keine Quellen, keine Regel-Kennungen wie 'R-66'.\n" +
  "- Zielwerte sind IMMER absolute Werte in bpm, Watt oder min/km — nie Zonennummern (3-4), nie Anteile (0.6-0.7), nie Prozent (80-90 % 1RM) und nie 0. Passt kein Wert, dann KEIN target-Feld.\n" +
  // R-79 (19.11): am Berg sagt das Tempo nichts ueber die Anstrengung. Eine
  // feste Nachpruefung (lib/uhr/bergaufZiel.ts) nimmt ein Pace-Ziel bergauf
  // ohnehin weg — die Regel hier soll es gar nicht erst entstehen lassen.
  "- BERGAUF (Bergintervalle, Anstiege, Hügel): NIE ein pace-Ziel. Leistung (power), wenn Watt-Schwellen fürs Laufen bekannt sind und die Steigung höchstens 10 % ist; sonst heart_rate bei Intervallen ab 2-3 Min; sonst kein target. Die Anstrengung steht dann in der description ('Bergauf 4 Min, RPE 17'). Ausnahme nur das Laufband mit fester Steigung.\n" +
  // Der gemeldete Fehler vom 19.09.2026, woertlich: "10 Min Z1 einlaufen,
  // 28 Min Z2, DARIN 6 Antritte à 50 m mit vollen Pausen, letzte 10 Min
  // auslaufen" wurde zu warmup 10 / interval 28 / cooldown 10 — die sechs
  // Antritte fehlten ganz. Das Woertchen "darin" ist die Falle: es liest sich
  // wie eine Beschreibung des 28-Minuten-Blocks, meint aber eine Unterteilung.
  "- ACHTUNG bei \"darin\", \"eingestreut\", \"dazwischen\", \"mit\": das sind KEINE blossen Beschreibungen eines Blocks, sondern eine Unterteilung. \"28 Min Z2, darin 6 Antritte à 50 m mit vollen Pausen\" wird NICHT ein 28-Min-Schritt, sondern: Grundlagenanteil + repeat(6x: [interval 50 m 'Antritt' + recovery]) + Restanteil. Die Wiederholungszahl aus dem Text MUSS sich in den Schritten wiederfinden — wenn der Text 6 sagt, steht auf der Uhr 6x oder sechs Einzelschritte.\n" +
  "- Pro Schritt GENAU EINE Mass-Angabe: entweder durationMinutes (Zeit) ODER distanceMeters (Distanz), nie beides und nie keines von beidem. Eine Meterangabe ist distanceMeters (50 m Antritt = distanceMeters 50), Sekunden sind Dezimalminuten (20 Sek = 0.33, 30 Sek = 0.5) — NICHT auf eine ganze Minute aufrunden, das macht aus einer Steigerung ein Intervall.\n" +
  "- Zielwerte (target) pro Schritt nur setzen, wenn aus den Leistungsschwellen unten sinnvoll ableitbar — sonst weglassen (kein target-Feld). Wird dort \"Watt-Ziele bevorzugen\" genannt: bevorzuge type 'power' vor 'heart_rate'/'pace', wenn die passende Watt-Schwelle (FTP fürs Rad, Stryd-CP fürs Laufen) bekannt ist.\n" +
  // 2.1: das Kadenz-Zielband gehoert in die VORGABE ("Kadenz-Zielband als
  // Teil der Session-Vorgabe ausgeben"). NICHT als target: das SDK erlaubt
  // GENAU EIN Ziel je Schritt (WorkoutExecutableStepInput.target, Singular),
  // ein Kadenz-Ziel verdraengte also das Puls- oder Watt-Ziel — die primaere
  // Intensitaetssteuerung. Die description existiert auf beiden Schritt-Typen
  // und wird bereits durchgereicht; auf der Uhr steht dann "Z2 locker, 85-95
  // U/min" als Schrittname, das Puls-Ziel bleibt unangetastet.
  "- Bei LOCKEREN Schritten (warmup, recovery, cooldown und Z1/Z2-Grundlage) haengst du das Kadenz-Zielband an die description: Rad/MTB \"85-95 U/min\", Laufen \"170-180 Schritte/min\". Nur dort — fuer harte Intervalle und Schwellenarbeit nennt das Referenzdokument keine Kadenz, dann bleibt sie weg statt geraten zu werden. Sie ersetzt NIE ein target.";

const STEPS_SCHEMA = {
  type: "object",
  properties: {
    steps: WATCH_STEPS_ARRAY_SCHEMA,
    kurz: { type: "string", description: "Ein Satz, max. 110 Zeichen: worum es in der Einheit geht. Keine Zahlen aus dem Aufbau." },
  },
  required: ["steps", "kurz"],
  additionalProperties: false,
} as const;

export type WatchStepGenResult = { ok: true; steps: WatchStep[]; kurz?: string } | { ok: false; error: string };

export async function generateWatchSteps(params: {
  title: string;
  detail: string;
  sport: WatchSport;
  /** Kurzfassung der Leistungsschwellen, damit Zielbereiche real sind statt geraten. */
  thresholds: string;
  /**
   * Der Athlet, dessen Einheit das ist.
   *
   * WAR BIS ZUM 19.09.2026 NICHT DA, und das hatte zwei Folgen, die beide
   * nicht auffielen: `api_usage.user_id` ist NOT NULL, der Insert warf also
   * bei jedem einzelnen Aufruf — und protokolliereNutzung faengt das im catch
   * ab. In der gesamten Produktionshistorie steht deshalb KEINE einzige Zeile
   * mit dem Label "uhr-schritte", obwohl 45 Strukturen so entstanden sind.
   * Unsichtbar waren damit die Kosten UND der Budget-Waechter.
   */
  userId?: string;
  /**
   * Die Leistungsschwellen als Zahlen — fuer die Plausibilitaet der Zielwerte
   * (lib/uhr/zielPlausibilitaet.ts). `thresholds` ist derselbe Stand als Text
   * fuer das Modell; ohne die Zahlen gelten die absoluten Grenzen.
   */
  schwellen?: Schwellen | null;
}): Promise<WatchStepGenResult> {

  // Guenstiges Modell mit Netz: aus einem fertigen detail-Text eine
  // Schrittfolge machen ist Umformen nach festem Schema, kein Abwaegen — genau
  // die Aufgabe, fuer die Haiku reicht. Ob es geklappt hat, ist maschinell
  // pruefbar (istBrauchbareSchritte unten, dieselben Regeln, an denen auch das
  // SDK die Schritte ablehnen wuerde). Faellt die Pruefung durch, laeuft
  // derselbe Aufruf mit dem starken Modell — der Athlet sieht auf der Uhr also
  // nie eine schlechtere Struktur, hoechstens eine minimal spaetere.
  // Mit userId (seit 19.09.2026): die Modellwahl des Athleten greift, der
  // Aufruf geht auf sein Budget, und er steht in der Kostenuebersicht. Vorher
  // stand hier `undefined` mit der Begruendung, die Schrittfolge haenge am
  // Trainingstext und nicht an der Person — das stimmt fuer die AUFGABE, nicht
  // fuer die Abrechnung.
  const routing = await routeFuerAthlet(params.userId, "profile_update", undefined, { fremdErlaubt: true });
  // Am GEWAEHLTEN Modell statt pauschal ANTHROPIC_API_KEY (Review-Befund
  // Phase 4): der alte Kopf-Guard haette diesen Pfad still stillgelegt,
  // sobald der Anthropic-Schluessel faellt — obwohl er laengst auf GLM laeuft.
  if (!schluesselVorhanden(routing.model)) return { ok: false, error: `Kein Schluessel fuer ${routing.model} konfiguriert.` };
  return mitSparModell(
    // stark = das OpenRouter-GEGENMODELL, nicht mehr SONNET (Review-Befund
    // Phase 4): mitSparModell war die vierte Rueckfall-Kette, die bei jedem
    // Fehlschlag automatisch bei Anthropic landete — am Budget-Waechter
    // vorbei. Bei einem Anthropic-Routing (Not-Schalter) ist das Gegenmodell
    // null, guenstig === stark, und es bleibt bei EINEM Aufruf.
    { guenstig: routing.model, stark: rueckfallModellFuer(routing.model) ?? routing.model },
    // MAX_TOKENS bleibt als Untergrenze (Muster aus lib/meal.ts): faellt das
    // geroutete Budget je unter den erprobten Wert, gewinnt der erprobte.
    (model) => generateWatchStepsMitModell(params, model, Math.max(routing.maxTokens, MAX_TOKENS)),
    // Vier Haken, nicht einer: die FORM (nimmt das SDK die Schritte an?), die
    // TREUE (steht die im Text genannte Struktur ueberhaupt drin?), bei Kraft
    // die NAMEN und SAETZE (heisst jeder Schritt wie seine Uebung, ist jeder
    // Satz ein Schritt?) und die ZIELE (sind es Schlagzahlen, nicht
    // Zonennummern?). Der zweite fehlte bis zum 19.09.2026, die letzten beiden
    // bis zum 21.09.2026 — siehe lib/uhrStrukturTreue.ts und
    // lib/uhr/zielPlausibilitaet.ts.
    (r) => r.ok && istBrauchbareSchritte(r.steps) && pruefeStrukturTreue(params.detail, r.steps).treu && pruefeKraftStruktur(params.sport, r.steps).ok && zielePlausibel(params.sport, r.steps, params.schwellen),
    `generateWatchSteps("${params.title}")`,
  );
}

/**
 * Prueft, was das SDK spaeter ohnehin prueft (lib/garminWorkouts.ts): jeder
 * Schritt braucht GENAU EINE Massangabe, Wiederholungsbloecke duerfen nicht
 * leer sein. Ein Modell, das das verfehlt, hat die Aufgabe nicht verstanden —
 * dann lieber gleich das starke Modell, als spaeter einen Push-Fehler auf
 * /plan anzuzeigen.
 */
function istBrauchbareSchritte(steps: WatchStep[]): boolean {
  if (steps.length === 0) return false;
  const einzelnOk = (s: { durationMinutes?: number | null; distanceMeters?: number | null }) => {
    const zeit = typeof s.durationMinutes === "number" && s.durationMinutes > 0;
    const dist = typeof s.distanceMeters === "number" && s.distanceMeters > 0;
    return zeit !== dist; // genau eine Angabe, nicht beide und nicht keine
  };
  for (const s of steps) {
    if (s.kind === "repeat") {
      if (!Array.isArray(s.steps) || s.steps.length === 0) return false;
      if (!(typeof s.iterations === "number" && s.iterations > 0)) return false;
      if (!s.steps.every(einzelnOk)) return false;
    } else if (!einzelnOk(s)) return false;
  }
  return true;
}

async function generateWatchStepsMitModell(
  params: { title: string; detail: string; sport: WatchSport; thresholds: string; userId?: string },
  model: string,
  // Aus dem Routing (Review-Befund 27.08.): die Anhebung der intern-Route auf
  // 4000 stand sonst nur in modelRouting.ts, waehrend hier fest MAX_TOKENS
  // rausgingen — bei GLM (Pflicht-Reasoning zaehlt gegen dieselbe Grenze)
  // haette das die Schrittfolge abschneiden koennen. mitSparModell ruft
  // diesen Callback fuer BEIDE Modelle auf; fuer das Gegenmodell ist der
  // hoehere Wert unschaedlich (abgerechnet wird, was entsteht).
  maxTokens: number,
): Promise<WatchStepGenResult> {

  // Eigener Controller statt AbortSignal.timeout(), damit der Abbruch im catch
  // zweifelsfrei erkennbar ist — siehe dieselbe Stelle in lib/phasePlan.ts.
  const controller = new AbortController();
  const deadline = setTimeout(() => controller.abort(), DEADLINE_MS);

  try {
    const response = await strukturierterAufruf({
        // Streaming wie bisher — bei knappem max_tokens harmlos, und es haelt
        // diesen Pfad byte-gleich zu vorher.
        stream: true,
        signal: controller.signal,
        label: "uhr-schritte",
        // Ohne diese Zeile wirft der Insert in api_usage (user_id NOT NULL)
        // und protokolliereNutzung schluckt ihn — der Aufruf kostet dann Geld
        // und existiert nirgends. Genau so war es bis zum 19.09.2026.
        userId: params.userId,
        model,
        maxTokens,
        // Ohne dieses Feld denkt Sonnet 5 adaptiv — und Denk-Tokens zaehlen
        // gegen max_tokens. Beim hier knappen Budget haette das die
        // Schrittfolge abschneiden koennen (stop_reason "max_tokens", danach
        // scheitert JSON.parse), noch bevor die Frist ueberhaupt greift.
        // Denken ist hier auch sachlich entbehrlich: aus einem fertigen
        // detail-Text eine Schrittfolge machen ist Umformen, kein Abwaegen.
        // Fuer GLM greift das Feld nicht (nur Anthropic liest thinking) —
        // dort gilt das Pflicht-Reasoning mit effort low, und genau dafuer
        // ist das geroutete maxTokens die Luft.
        thinking: { type: "disabled" },
        system: [
          {
            type: "text",
            text:
              "Du übersetzt eine geplante Trainingseinheit in die Schrittfolge eines Garmin-Workouts. Antworte ausschliesslich über das vorgegebene Schema.\n\n" +
              WATCH_STRUCTURE_RULES,
            // Für alle Athleten und alle Einheiten identisch — jeder weitere
            // Aufruf liest den Block nur noch, statt ihn neu zu bezahlen.
            cache_control: { type: "ephemeral" },
          },
        ],
        schema: STEPS_SCHEMA,
        inhalt: [
          {
            art: "text",
            text:
              `Trainingsart auf der Uhr: ${params.sport}\n` +
              `Titel: ${params.title}\n` +
              `Beschreibung: ${params.detail}\n\n` +
              `Leistungsschwellen des Athleten:\n${params.thresholds}\n\n` +
              "Erzeuge die Schrittfolge.",
          },
        ],
    });

    const raw = response.text;
    if (!raw) return { ok: false, error: `Leere Antwort (stop_reason=${response.stopReason}).` };

    const parsed = JSON.parse(raw) as { steps?: WatchStep[]; kurz?: unknown };
    const steps = parsed.steps ?? [];
    if (steps.length === 0) return { ok: false, error: "Es konnte keine Uhr-Struktur abgeleitet werden." };
    // Der Einzeiler ist eine Zugabe fuer die Anzeige — fehlt er oder ist er
    // uebermaessig lang, wird die Struktur deshalb nicht verworfen.
    const kurz = typeof parsed.kurz === "string" && parsed.kurz.trim() ? parsed.kurz.trim().slice(0, 160) : undefined;
    return { ok: true, steps, ...(kurz ? { kurz } : {}) };
  } catch (err) {
    console.error(`generateWatchSteps fehlgeschlagen für "${params.title}":`, err);
    return {
      ok: false,
      error: controller.signal.aborted
        ? "Die Uhr-Struktur konnte nicht rechtzeitig erstellt werden — bitte nochmal versuchen."
        : err instanceof Error
          ? err.message
          : "Unbekannter Fehler beim Erstellen der Uhr-Struktur.",
    };
  } finally {
    clearTimeout(deadline);
  }
}

// Liefert den fertigen WatchPlan einer Zeile: entweder den bereits
// gespeicherten, oder einen frisch erzeugten. Der Aufrufer speichert ihn
// danach, damit ein zweiter Push nichts mehr kostet.
//
// `strukturHinweis` ist gesetzt, wenn die Schrittfolge die im Text genannte
// Struktur NICHT abbildet — beide Modelle haben es dann verfehlt. Gepusht wird
// trotzdem: eine grobe Struktur auf der Uhr ist besser als keine. Aber der
// Athlet muss es WISSEN, sonst laeuft er los und merkt es auf der Strecke —
// genau das ist am 19.09.2026 passiert.
export async function ensureWatchPlan(
  row: { title: string; detail: string; watchEligible: boolean; watchPlan: WatchPlan | null; watchSport?: WatchSport | null },
  thresholds: string,
  userId?: string,
  opts?: {
    /**
     * Eine gespeicherte, aber unvollstaendige Struktur verwerfen und neu
     * erzeugen.
     *
     * NUR fuer den bewussten Einzel-Push (Klick auf /plan, Coach-Werkzeug):
     * dort hat jemand gerade diese eine Einheit gemeint, und ein Aufruf von
     * ein paar hundert Tokens ist die richtige Antwort auf "bau sie nochmal".
     *
     * Der Bulk-Push laesst es bewusst bleiben. Er laeuft ueber bis zu sieben
     * Einheiten und wird von Planaenderungen ausgeloest, nicht von einer
     * Bitte — dort waeren es sieben Aufrufe fuer etwas, das niemand
     * angefordert hat.
     */
    neuBeiUnvollstaendig?: boolean | "einmal";
    /**
     * Die Leistungsschwellen als Zahlen — fuer die Plausibilitaet der
     * Zielwerte (lib/uhr/zielPlausibilitaet.ts). `thresholds` ist derselbe
     * Stand als Text fuer das Modell; ohne die Zahlen gelten die absoluten
     * Grenzen (60-230 bpm usw.), mit ihnen die relativen.
     */
    schwellen?: Schwellen | null;
  },
): Promise<
  | { ok: true; watchPlan: WatchPlan; erzeugt: boolean; strukturHinweis?: string; verluste?: Verlust[] }
  | { ok: false; error: string }
> {
  // JEDER Rueckgabeweg laeuft durch die Zielwert-Bereinigung — die
  // gespeicherte Struktur genauso wie die frisch erzeugte. Die 21 unplausiblen
  // Ziele vom 21.09.2026 lagen alle in GESPEICHERTEN Strukturen; nur die
  // Erzeugung zu pruefen liesse sie fuer immer stehen.
  const fertig = (plan: WatchPlan, erzeugt: boolean, strukturHinweis: string | undefined) => {
    // R-79 zuerst: bergauf nie ein Pace-Ziel — auch fuer Strukturen, die vor
    // der Regel gespeichert wurden.
    const berg = ohnePaceBergauf(plan, row.title);
    const b = bereinigeZiele(berg.plan, opts?.schwellen);
    const verluste = [...berg.verluste, ...b.verluste];
    if (verluste.length > 0) {
      console.warn(`ensureWatchPlan: Zielwerte bereinigt fuer "${row.title}" — ${verluste.map((v) => v.text).join(" | ")}`);
    }
    return {
      ok: true as const,
      watchPlan: b.plan,
      erzeugt,
      ...(strukturHinweis ? { strukturHinweis } : {}),
      ...(verluste.length > 0 ? { verluste } : {}),
    };
  };

  // Die gespeicherte Struktur, falls es eine gibt — sie bleibt bis zuletzt der
  // Rueckfall, auch wenn wir gerade versuchen, sie zu ersetzen.
  const gespeichert = row.watchPlan && row.watchPlan.steps?.length > 0 ? row.watchPlan : null;
  if (gespeichert) {
    // Auch eine GESPEICHERTE Struktur wird geprueft: die 45 Strukturen, die
    // vor dieser Pruefung entstanden sind, liegen weiterhin in der Datenbank.
    const treue = pruefeStrukturTreue(row.detail, gespeichert.steps);
    const kraft = pruefeKraftStruktur(gespeichert.sport, gespeichert.steps);
    const hinweis = !treue.treu ? treue.hinweis : !kraft.ok ? kraft.hinweis : undefined;
    // "einmal" (Bulk-Push): nur, wenn diese Struktur noch nie nachgebaut
    // wurde — der Bulk laeuft bei jeder Planaenderung, und eine Struktur, die
    // beide Modelle nicht besser hinbekommen, darf nicht bei jedem Lauf zwei
    // Aufrufe kosten. `true` (bewusster Einzel-Push): immer.
    const darfNeu =
      opts?.neuBeiUnvollstaendig === true || (opts?.neuBeiUnvollstaendig === "einmal" && !gespeichert.nachgebaut);
    if (!hinweis || !darfNeu || !row.watchEligible) {
      return fertig(gespeichert, false, hinweis);
    }
    console.warn(`ensureWatchPlan: gespeicherte Struktur fuer "${row.title}" unvollstaendig, erzeuge neu — ${hinweis}`);
  }
  if (!row.watchEligible) {
    return { ok: false, error: "Diese Einheit ist nicht für die Uhr vorgesehen (Ruhetag oder fester externer Termin)." };
  }

  const sport = row.watchSport ?? row.watchPlan?.sport ?? "other";
  const generated = await generateWatchSteps({
    title: row.title,
    detail: row.detail,
    sport,
    thresholds,
    userId,
    schwellen: opts?.schwellen,
  });
  if (!generated.ok) {
    // EIN NETZFEHLER DARF DEN NORMALFALL NICHT VERSCHLECHTERN: lag schon eine
    // Struktur vor, bleibt es bei ihr. Ohne diesen Rueckfall haette der
    // Verbesserungsversuch aus "unvollstaendig, aber auf der Uhr" ein "gar
    // nicht pushbar" gemacht — schlimmer als der Zustand, den er behebt.
    if (gespeichert) {
      console.warn(`ensureWatchPlan: Neuversuch fuer "${row.title}" fehlgeschlagen (${generated.error}) — behalte die gespeicherte Struktur.`);
      return fertig(gespeichert, false, strukturHinweisOderNull(row.detail, gespeichert.steps, gespeichert.sport) ?? undefined);
    }
    return { ok: false, error: generated.error };
  }
  const hinweis = strukturHinweisOderNull(row.detail, generated.steps, sport) ?? undefined;
  if (hinweis) {
    console.warn(`ensureWatchPlan: Struktur unvollstaendig fuer "${row.title}" — ${hinweis}`);
  }
  // Hat diese Erzeugung eine gespeicherte Struktur ERSETZT, traegt die neue
  // den Tag — daran erkennt der Bulk-Push, dass sein einer Versuch verbraucht
  // ist (siehe WatchPlan.nachgebaut in db/schema.ts).
  const nachgebaut = gespeichert ? { nachgebaut: new Date().toISOString().slice(0, 10) } : {};
  return fertig({ sport, steps: generated.steps, ...(generated.kurz ? { kurz: generated.kurz } : {}), ...nachgebaut }, true, hinweis);
}
