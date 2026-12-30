// Proaktiver Nährstoff-Check — vergleicht die per Foto geloggten Mahlzeiten
// des heutigen Tages mit dem Trainingskontext des Athleten und meldet sich
// von sich aus, wenn die Werte für das heutige Training zu knapp wirken
// (z.B. zu wenig Kohlenhydrate vor/nach einem langen Lauf). Ausgelöst von
// app/api/cron/nutrition-check, einmal täglich am Abend (Europe/Zurich).
//
// Bewusst KEINE eigene, hart codierte Formel (g Kohlenhydrate/kg Körper-
// gewicht o.ä.) — die App speichert kein Körpergewicht (siehe /analytics-
// Notizen in CLAUDE.md), eine erfundene Formel ohne diese Grundlage wäre
// unseriös. Stattdessen beurteilt Claude die Tageswerte im vollen Kontext
// (Plan, Framework-Fueling-Abschnitte, bisherige Trainingslast) — dieselbe
// Art Urteil, die app/api/meal/route.ts schon für einzelne Mahlzeiten trifft.

import type { AthleteState } from "./engines/state";
import { bilanzHinweis, wirksameTagesMahlzeiten } from "./mahlzeitenBilanz";
import { routeFuerAthlet } from "./llm/modellWahl";
import { schluesselVorhanden } from "./llm/aufruf";
import { darfProaktiv } from "./budget";
import { zustellen, zustellwege } from "./deliver";
import type { GarminSnapshot } from "./garminMetrics";
import { entscheideErnaehrung } from "./engines/decision";
import { ladeEngineSettings } from "./engines/settings";
import { buildAthleteContext, COACH_PROACTIVE_MAX_TOKENS, coachSystemBlocks, HEALTH_CONTEXT_DAYS, merkeTokenSpur } from "./coach";
import { luckeBesprochen } from "./engines/besprochen";
import { ohneAussagen } from "./engines/aussagen";
import { nurEineFrage } from "./engines/fragen";
import { pruefeAussagen } from "./aussagenPruefung";
import { fadenFuerSchreiber } from "./gespraechFuerSchreiber";
import { durchsFrageTor, durchsHinweisTor, durchsVorliebenTor } from "./gespraechsStand";
import { ladeKrankheitsVorgeschichte } from "./krankheitLaden";
import { ladeBestaetigteWochen } from "./planProtokoll";
import { strukturierterAufruf } from "./llm/strukturiert";
import { jungerVerlauf, renderProaktivVerlauf, PROAKTIV_VERLAUF_HINWEIS, PROAKTIV_VERLAUF_LADEN } from "./proaktivVerlauf";
import { leseVerbrauch } from "./pricing";
import { nutritionSections } from "./frameworkDoc";
import { INTERNE_GRUNDLAGEN_KURZ } from "./internesWissen";
import { refreshDailyNutritionTarget } from "./nutritionStore";
import { getPlanAdherence, ladePlanSicht } from "./plan";
import {
  addCoachMessage,
  getActivities,
  getAppleHealthSpur,
  getAthleteProfile,
  getCoachMessages,
  getConnectionOhneToken,
  getHealthMetrics,
  getMealsForDay,
  getOffeneNachrichten,
  getMemoryEntries,
  getRaces,
  getRennserien,
  getLatestGarminSnapshot,
  getZyklusTage,
  leseLieferung,
} from "./repo";
import { currentTimeIn, todayIsoZurich, todayRangeZurich } from "./time";
import { LAST_ZEILEN } from "./trainingLoad";
import { FORMAT_KURZ } from "./textFormat";
import { stilFuer, stilSuffix } from "./coachStil";
import { mitQuelle, tagesQuelle } from "./coachQuelle";
import { ladeMahlzeitenFenster } from "./mahlzeitenFenster";
import { abendHinweisErlaubt, essenHinweiseText } from "./essensvorschlag";
import { antwortZuerst } from "./antwortZuerst";

/**
 * Wie frisch ein Apple-Health-Eingang sein muss, damit eine externe
 * Tagesbilanz als "Stand von jetzt" gilt.
 *
 * Health Auto Export läuft typischerweise stündlich; 150 Minuten lassen einen
 * ausgefallenen Lauf durchgehen, ohne dass ein halber Tag alter Stand als
 * aktuell durchgeht.
 */
const EXPORT_FRISCH_MINUTEN = 150;

const SUFFICIENCY_SCHEMA = {
  type: "object",
  properties: {
    sufficient: {
      type: "boolean",
      description: "true, wenn die bisherige Nahrungsaufnahme für das heutige Training ausreicht/ausgereicht hat",
    },
    message: {
      type: "string",
      description:
        "Nur falls sufficient=false: eine kurze, konkrete Nachricht (2-3 Sätze, Messenger-Stil, Du-Form) direkt an den Athleten, WAS fehlt (z.B. Kohlenhydrate, Fett) und WANN er es nachholen soll (vor/nach dem Training). Leerer String falls sufficient=true.",
    },
  },
  required: ["sufficient", "message"],
  additionalProperties: false,
} as const;

/**
 * Ergebnis des Naehrstoff-Checks.
 *
 * WARUM DAS NOETIG WURDE: die Funktion gab vorher `void` zurueck und hat fuenf
 * Abbruchpfade, die alle "nichts gesendet" bedeuten. Der Aufrufer reservierte
 * den Tag trotzdem und markierte ihn als erledigt — wer erst um 19:30 isst und
 * fotografiert, bekam deshalb NIE einen Hinweis, weil um 18:00 noch nichts
 * geloggt war. Im Versandprotokoll stand dennoch taeglich eine Zeile
 * "nutrition", die es so nie gab.
 *
 * `bezahlt` unterscheidet die beiden Sorten Fehlschlag: war der Modellaufruf
 * schon draussen, darf der Tag NICHT freigegeben werden (sonst zahlt der
 * naechste Tick dasselbe erneut — die Kostenschleife aus Session 19). War er
 * es nicht, ist ein spaeterer Versuch gratis und soll stattfinden.
 */
export type NutritionCheckResult = { gesendet: boolean; grund: string; bezahlt: boolean };

export async function checkNutritionSufficiency(userId: string, state?: AthleteState): Promise<NutritionCheckResult> {

  const { fenster: mahlzeitenFenster, heute: meals } = await ladeMahlzeitenFenster(userId);
  // Ohne geloggte Mahlzeiten gibt es nichts zu vergleichen — das heisst NICHT
  // "nichts gegessen", sondern nur "nichts fotografiert". Ein Athlet, der das
  // Foto-Feature (noch) nicht nutzt, soll deshalb NIE eine "zu wenig
  // gegessen"-Nachricht bekommen — das wäre eine unbelegte Unterstellung.
  if (meals.length === 0) return { gesendet: false, grund: "Heute noch keine Mahlzeit erfasst", bezahlt: false };

  // Vor dem Modellaufruf: erreicht die Nachricht ueberhaupt jemanden?
  const wege = await zustellwege(userId);
  if (!wege.moeglich) return { gesendet: false, grund: wege.grund ?? "Zustellung nicht möglich", bezahlt: false };

  // Und darf sie ueberhaupt etwas kosten? Der Naehrstoff-Hinweis ist der am
  // ehesten entbehrliche der drei proaktiven Kanaele — er wird bei erreichtem
  // Monatsbudget als erstes still ausgelassen (anders als der Gesundheits-
  // alarm, der geschuetzt ist).
  const entscheid = await darfProaktiv(userId, "ernaehrung");
  if (!entscheid.erlaubt) return { gesendet: false, grund: entscheid.nachricht ?? "Monatsbudget erreicht", bezahlt: false };
  // OHNE fremdErlaubt: direktes SDK mit erzwungenem Schema.
  const routing = await routeFuerAthlet(userId, "proaktiv-kurz", entscheid.budget, { fremdErlaubt: true });
  // Am gewaehlten Modell statt pauschal ANTHROPIC_API_KEY (Review-Befund
  // Phase 4): der Kopf-Guard haette den Naehrstoff-Hinweis still abgeschaltet,
  // sobald der Anthropic-Schluessel faellt — der Pfad laeuft laengst auf GLM.
  if (!schluesselVorhanden(routing.model)) return { gesendet: false, grund: `Kein Schluessel fuer ${routing.model}`, bezahlt: false };

  // Eine Ladung je Phase: der proaktive Lauf gibt den Tresor-Zustand mit —
  // dieser Pfad lud vorher dieselben sechs Dinge nochmals. Ohne Zustand
  // (Aufruf von Hand) laedt er weiterhin selbst.
  const s = state;
  const [profile, activities, healthDays, races, memory, garmin] = s
    ? ([s.profile, s.rawActivities, s.healthDays, s.races, s.memory, s.garmin] as const)
    : await (async () => {
        const [p, a, h, r, m, g] = await Promise.all([
          getAthleteProfile(userId),
          getActivities(userId, LAST_ZEILEN),
          getHealthMetrics(userId, HEALTH_CONTEXT_DAYS),
          getRaces(userId),
          getMemoryEntries(userId),
          getLatestGarminSnapshot(userId),
        ]);
        // Garmins eigene Trainingsanalyse (VO2max, Trainingsstatus, Readiness,
        // Prognosen) — als jsonb abgelegt, deshalb hier einmal typisiert.
        return [p, a, h, r, m, (g?.payload ?? null) as GarminSnapshot | null] as const;
      })();
  // Seine Einstellung auf /coach — hier ein zweites Mal, nicht nur im
  // proaktiven Lauf: wer diese Funktion kuenftig von woanders ruft, kann sie
  // sonst nicht vergessen. Vor jedem Modellaufruf, also kostenlos.
  if (!abendHinweisErlaubt(profile.essenHinweise)) {
    return { gesendet: false, grund: `Ausgeschaltet — Essen von sich aus: ${essenHinweiseText(profile.essenHinweise)}`, bezahlt: false };
  }
  const { plan, roughPlan, macroOutlook, isCustom, source, roughIsCustom, currentPhase, customCoverageUntil, gemeinsameTermine } = s
    ? s.sicht
    : await ladePlanSicht(userId, profile, races);
  // R-85: die Marker der MX-Rennserien — getRaces liefert sie bewusst nicht.
  const rennserien = s ? s.rennserien : await getRennserien(userId);
  // Dieselbe Quelle wie ueberall: aus dem Zustand, sonst getZyklusTage — nie
  // aus healthDays (60 Tage, RF-08a-Schwelle unerreichbar).
  const zyklusTage = s ? s.zyklusTage : await getZyklusTage(userId);
  const krankheitsVorher = s ? s.krankheitsVorher : await ladeKrankheitsVorgeschichte(userId);
  const bestaetigteWochen = s ? s.bestaetigteWochen : await ladeBestaetigteWochen(userId, todayIsoZurich());

  // An einem Tag mit externer Tagesbilanz (Cronometer ueber Apple Health)
  // duerfen die per Foto/Chat GESCHAETZTEN Einzelmahlzeiten nicht zusaetzlich
  // gezaehlt werden — sonst urteilt die Regel auf einer ueberhoehten Summe und
  // schweigt, obwohl eine echte Luecke besteht. Die Aufloesung ist seit dem
  // 30.08. GETEILT (lib/mahlzeitenBilanz.ts) und kennt den Gegenfall: eine
  // Bilanz, die deutlich UNTER dem einzeln Erfassten liegt, ist beweisbar
  // unvollstaendig und ersetzt nichts. Genau daran ist dieser Check am 29.08.
  // gescheitert — er schrieb "nur ~594 kcal, iss mehr" ueber einen Tag mit
  // ~2'900 real geloggten kcal, weil die Teilbilanz alles verdraengte.
  const aufloesung = wirksameTagesMahlzeiten(meals);
  const hatTagesbilanz = aufloesung.bilanzGilt;
  const gezaehlt = aufloesung.wirksam;

  // EXTERNE TAGESBILANZ IST KEIN BELEG FÜR "BIS JETZT GEGESSEN".
  //
  // Eine Cronometer-Zeile ist ein Schnappschuss, der über den Tag in dieselbe
  // Zeile hineingeschrieben wird (upsertDailyNutrition, auf Tagesende datiert).
  // Wie aktuell er ist, hängt allein daran, wann der iPhone-Export zuletzt
  // gelaufen ist — nicht daran, wann der Athlet gegessen hat. Steht der Export
  // seit dem Vormittag, zeigt die Zeile um 18 Uhr das Frühstück, und die
  // zeitanteilige Regel liest daraus eine Lücke, die es nicht gibt.
  //
  // Eine "du hast zu wenig gegessen"-Nachricht auf dieser Grundlage wäre eine
  // unbelegte Unterstellung — dieselbe Klasse wie die Nachricht an jemanden,
  // der das Foto-Feature schlicht nicht nutzt. Deshalb: nur urteilen, wenn der
  // Export nachweislich frisch ist.
  const bilanzApp = aufloesung.bilanzQuelle ?? "Cronometer";
  if (hatTagesbilanz) {
    // Garmin schickt sein Protokoll selbst, alle anderen kommen ueber Apple Health.
    const at =
      bilanzApp === "Garmin"
        ? leseLieferung((await getConnectionOhneToken(userId, "garmin").catch(() => null))?.meta)?.at
        : (await getAppleHealthSpur(userId).catch(() => null))?.letzterErfolg?.at;
    const zuletzt = at ? new Date(at).getTime() : null;
    const alterMin = zuletzt == null ? null : Math.round((Date.now() - zuletzt) / 60_000);
    if (alterMin == null || alterMin > EXPORT_FRISCH_MINUTEN) {
      return {
        gesendet: false,
        grund:
          alterMin == null
            ? `Tagesbilanz aus ${bilanzApp}, aber kein belegter Eingang — der Stand könnte vom Vormittag sein.`
            : `Tagesbilanz aus ${bilanzApp}, letzter Eingang vor ${alterMin} Min — zu alt für ein Urteil über den heutigen Stand.`,
        bezahlt: false,
      };
    }
  }

  const totals = gezaehlt.reduce(
    (acc, m) => ({
      calories: acc.calories + m.calories,
      protein: acc.protein + m.protein,
      carbs: acc.carbs + m.carbs,
      fat: acc.fat + m.fat,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  );

  // Den Tagesbedarf vor der Beurteilung an das tatsächliche Training des
  // Tages anpassen — sonst würde abends gegen einen Wert geprüft, der von
  // heute Morgen stammt und die inzwischen absolvierte Einheit nicht kennt.
  const dayTarget = await refreshDailyNutritionTarget(userId).catch(() => null);

  // ── DECISION ENGINE ──────────────────────────────────────────────────────
  // Deckt das Gegessene den berechneten Bedarf, gibt es nichts zu sagen — und
  // erst recht nichts zu bezahlen. Vorher lief hier jeden Abend ein
  // Modellaufruf pro Athlet, auch für die Antwort "passt".
  const cfg = await ladeEngineSettings();
  const urteil = entscheideErnaehrung(
    { calories: totals.calories, carbs: totals.carbs },
    dayTarget ? { calories: dayTarget.calories, carbs: dayTarget.carbs } : null,
    {
      kalorienAnteil: cfg.ernaehrungKalorienAnteil,
      kohlenhydratAnteil: cfg.ernaehrungKohlenhydratAnteil,
      // Ortszeit des Athleten — die Regel setzt den Bedarf zeitanteilig an.
      stunde: currentTimeIn(profile.timezone).hour,
    },
  );
  if (!urteil.needsLlm)
    return { gesendet: false, grund: `Regel: ${urteil.message || urteil.kind}`, bezahlt: false };

  // Hat er in den letzten Stunden schon gehoert, dass heute Energie fehlt, sagt es dieser Hinweis nicht
  // noch einmal (R-141). Vor dem Modellaufruf, also kostenlos.
  const verlauf = state?.verlauf ?? (await getCoachMessages(userId, PROAKTIV_VERLAUF_LADEN.tage, PROAKTIV_VERLAUF_LADEN.zeilen).catch(() => []));
  if (luckeBesprochen(verlauf, new Date()))
    return { gesendet: false, grund: "Dass heute Energie fehlt, ist in den letzten Stunden schon besprochen", bezahlt: false };

  // mealsToday MUSS mit: ohne das schrieb der Kontext-Block "Heute noch
  // nichts erfasst", während dieselbe Anfrage weiter unten die Mahlzeiten-
  // Summe im Nutzertext mitschickte — ausgerechnet der Aufruf, der über
  // Ernährung urteilt, bekam zwei widersprüchliche Angaben.
  // Kontext-Paritaet mit den anderen proaktiven Pfaden (30.08.): Soll-Ist,
  // Wetter und Kalender fehlten nur hier. Beide Zusatzabrufe sind entbehrlich
  // und duerfen einzeln scheitern, ohne den Check zu kippen.
  const adherence = await getPlanAdherence(userId, activities).catch(() => undefined);
  // Was heute Abend schon eingeplant ist — damit der Hinweis nicht neben
  // einer Erinnerung steht, die ohnehin gleich rausgeht.
  const geplant = state ? state.geplant : await getOffeneNachrichten(userId).catch(() => undefined);
  let weather: string | undefined;
  try {
    const { getWeather, weatherToText } = await import("./weather");
    weather = weatherToText(await getWeather(profile.city));
  } catch {
    /* entbehrlich */
  }
  let kalender: Awaited<ReturnType<typeof import("./calendar/kontext").ladeKalenderFuerKontext>> = null;
  try {
    const { ladeKalenderFuerKontext } = await import("./calendar/kontext");
    kalender = await ladeKalenderFuerKontext(userId, profile.timezone);
  } catch {
    /* entbehrlich */
  }
  // Was zuletzt besprochen wurde. Relevant genau hier: sagt er "ich esse
  // gleich noch gross" oder "mir ist heute schlecht", ist das keine Luecke,
  // sondern die Erklaerung.
  const verlaufBlock = renderProaktivVerlauf(jungerVerlauf(verlauf), profile.timezone);
  const fadenBlock = fadenFuerSchreiber({ verlauf, einheiten: state?.activities ?? activities, tage: healthDays, profil: profile, geplant, plan });

  const contextBlock = buildAthleteContext({ rennserien, bestaetigteWochen, profile, memory, garmin, eigenePrognose: null /* bewusst weggelassen: Naehrstoff-Check, Wettkampfzeiten spielen keine Rolle */, activities, healthDays, krankheitsVorher, zyklusTage, races, plan, roughPlan, macroOutlook, planIsCustom: isCustom, planSource: source, planRoughIsCustom: roughIsCustom, planCoverageUntil: customCoverageUntil, currentPhase, gemeinsameTermine, adherence, weather, kalender, compact: true, tiefe: routing.kontextVoll ? "voll" : "knapp", mealsToday: meals, geplant, mahlzeitenFenster });
  const response = await strukturierterAufruf({
    userId,
    label: "ernaehrung",
    model: routing.model,
    thinking: routing.thinking,
    // Dieselbe Grenze wie die anderen proaktiven Pfade. 1500 stammte aus der
    // Haiku-Zeit; auf Sonnet 5 zaehlt adaptives Denken gegen dasselbe Budget,
    // und anders als bei Prosa ist die Ausgabe hier schema-gebunden —
    // abgeschnitten heisst unparsbar, der Tag ist verbraucht und es kommt
    // nichts. lib/coach.ts nennt den Naehrstoff-Hinweis ausdruecklich als
    // einen der Pfade, fuer die 2500 gelten. Seit Phase 2 mit dem gerouteten
    // Budget als Obergrenze-Kandidat (GLMs Pflicht-Reasoning braucht Luft).
    maxTokens: Math.max(routing.maxTokens, COACH_PROACTIVE_MAX_TOKENS),
    system: [
      // Derselbe Kern wie jeder andere Schreiber (R-141): bis zum 24.12.2026 stand hier ein eigener
      // Prompt («Du bist Sporternährungsberater»), und der Hinweis klang nach jemand anderem. Der
      // Auftrag folgt als eigener Block; beide sind für alle Athleten byte-identisch.
      ...coachSystemBlocks(),
      {
        type: "text",
        text:
          `## Dein Auftrag jetzt\n${FORMAT_KURZ} In diesem Aufruf hast du keine Werkzeuge: du beurteilst und schreibst höchstens eine Nachricht, du trägst nichts ein und kündigst nichts an.\n\n` +
          "Beurteile, ob die bisher HEUTE geloggten Mahlzeiten für das heutige Training des Athleten ausreichen (Kohlenhydrate/Protein/Fett/Kalorien gesamt). Sei grosszügig: setze sufficient=false NUR bei einer klaren, relevanten Lücke (z.B. hartes/langes Training heute, aber kaum Kohlenhydrate geloggt) — nicht bei jeder kleinen Abweichung. Der Athlet hat womöglich noch nicht jede Mahlzeit fotografiert, das ist kein Grund zur Sorge.\n\n" +
          // Siehe lib/meal.ts: der frühere Verweis auf Framework-Abschnitte
          // ging ins Leere, weil diese nie im Kontext standen.
          `Verbindliche Grundlage:\n${nutritionSections()}\n\n${INTERNE_GRUNDLAGEN_KURZ}`,
        cache_control: { type: "ephemeral" },
      },
      // Das Auftreten als EIGENER Block, damit der Breakpoint oben weiter für
      // alle Athleten gilt — stünde der Stil im Block darüber, hätte jede
      // Kombination ihren eigenen Eintrag. Hier wirkt er nur auf das
      // `message`-Feld des Schemas; alles andere an dieser Antwort ist
      // strukturiert und vom Ton unberührt.
      {
        type: "text",
        text: stilSuffix(stilFuer(profile)),
      },
    ],
    schema: SUFFICIENCY_SCHEMA,
    inhalt: [
          {
            art: "text",
            // Kein cache_control — siehe lib/briefing.ts: ein Aufruf pro Lauf,
            // der nächste frühestens am nächsten Abend. Der System-Block oben
            // BEHÄLT seinen Breakpoint: dessen Inhalt (nutritionSections) ist
            // für ALLE Athleten byte-identisch und wird deshalb quer über die
            // Athleten desselben Laufs gelesen.
            text: `<athlete_context>\n${contextBlock}\n</athlete_context>`,
          },
          // Bedingt: ein LEERER Textblock wird von der API abgelehnt — die
          // Fehlerklasse, die in Session 7 tagelang jeden Chat gebrochen hat.
          ...(verlaufBlock ? [{ art: "text" as const, text: verlaufBlock }] : []),
          ...(fadenBlock ? [{ art: "text" as const, text: fadenBlock }] : []),
          {
            art: "text",
            text:
              (hatTagesbilanz
                ? `Heute bisher erfasst (Tagesbilanz aus ${bilanzApp}, laufend exportiert — der Stand ist so aktuell wie der letzte Export): insgesamt ~${totals.calories} kcal, ${totals.carbs} g Kohlenhydrate, ${totals.protein} g Protein, ${totals.fat} g Fett.\n`
                : `Heute bisher erfasste Mahlzeiten (${gezaehlt.length}, Foto/Chat): insgesamt ~${totals.calories} kcal, ${totals.carbs} g Kohlenhydrate, ${totals.protein} g Protein, ${totals.fat} g Fett.\n`) +
              // Die verworfene Teilbilanz gehoert benannt: sonst sieht das
              // Modell in <athlete_context> denselben Hinweis und im
              // Nutzertext eine Summe ohne Erklaerung — zwei Angaben, die es
              // selbst zusammenreimen muesste.
              (bilanzHinweis(aufloesung) ? `${bilanzHinweis(aufloesung)}\n` : "") +
              (dayTarget
                ? `Bedarf für HEUTE (aus dem Training dieses Tages abgeleitet): ${dayTarget.calories} kcal, ${dayTarget.carbs} g Kohlenhydrate, ${dayTarget.protein} g Protein, ${dayTarget.fat} g Fett.\n` +
                  `Grundlage: ${dayTarget.trainingSummary.replace(/\n/g, " ")}\n`
                : "") +
              "Reicht das für das heutige Training? Falls nicht, formuliere eine kurze Nachricht direkt an den Athleten. " +
              `${PROAKTIV_VERLAUF_HINWEIS} Hat er dort gerade angekündigt, gleich noch zu essen, oder einen Grund für wenig Appetit genannt, ist das keine Lücke — dann sufficient=true.`,
          },
    ],
  });

  // Belegt, ob dieser Pfad je aus dem Cache liest — Grundlage der
  // Entscheidung, den Athletenkontext hier ohne Breakpoint zu schicken.
  // Die api_usage-Zeile schreibt strukturierterAufruf selbst; das hier ist nur
  // noch die Momentaufnahme fuer /admin.
  merkeTokenSpur(userId, "ernaehrung", leseVerbrauch(response.usage));

  const text = response.text || "{}";
  let result: { sufficient: boolean; message: string };
  try {
    result = JSON.parse(text);
  } catch {
    // Bezahlt, aber unbrauchbar — nicht erneut versuchen, sonst zahlt jeder
    // weitere Tick bis Mitternacht dasselbe noch einmal.
    return { gesendet: false, grund: "Antwort des Modells nicht lesbar", bezahlt: true };
  }
  const text1 = result.message?.trim();
  if (result.sufficient || !text1)
    return { gesendet: false, grund: "Ernaehrung reicht heute — kein Hinweis noetig", bezahlt: true };
  // Dieselbe letzte Pruefung wie am Ende der Werkzeug-Runde (lib/proaktivRunde.ts), die dieser Pfad nicht nutzt.
  const falsch = await pruefeAussagen(userId, text1, "");
  const { text: gefragt } = await durchsFrageTor(userId, nurEineFrage(falsch ? ohneAussagen(text1, falsch) : text1));
  const geprueft = await durchsVorliebenTor(userId, (await durchsHinweisTor(userId, gefragt)).text);
  if (!geprueft) return { gesendet: false, grund: "Nach der Pruefung blieb nichts zu sagen", bezahlt: true };
  // Der Bedarf haengt an Einheiten und Gewicht von der Uhr (lib/coachQuelle.ts).
  const message = mitQuelle(geprueft, tagesQuelle({ einheiten: activities.slice(0, 10), tage: healthDays.slice(0, 7) }, verlauf));

  // Der teure Claude-Aufruf ist bereits erfolgt und bezahlt — Zustellung ist
  // best-effort und darf bei einem Fehler die Funktion NICHT werfen lassen,
  // sonst überspringt der Aufrufer (app/api/cron/nutrition-check)
  // markNutritionCheckSent und derselbe Check wird noch stündlich bis
  // Tagesende erneut abgerechnet (dieselbe Fehlerklasse wie in
  // lib/sync.ts sendPostWorkoutFeedback, dort mit deutlich grösserem Schaden).
  await antwortZuerst(userId);
  const zustellung = await zustellen(wege, message, `Nährstoff-Check ${userId}`);
  try {
    await addCoachMessage(userId, "assistant", message);
  } catch (err) {
    console.error(`Nährstoff-Check: Speichern im Chatverlauf fehlgeschlagen für ${userId}:`, err);
  }
  // Das Ergebnis auswerten statt verwerfen: der Tag bleibt in beiden Fällen
  // verbraucht (der Aufruf ist bezahlt), aber ein Zustellfehler darf nicht als
  // Erfolg protokolliert werden — sonst behauptet /admin einen Versand, den es
  // nie gab, und die nächste Fehlersuche startet an der falschen Stelle.
  if (!zustellung.ok) {
    return { gesendet: false, grund: `Text erstellt, aber Zustellung fehlgeschlagen: ${zustellung.fehler}`, bezahlt: true };
  }
  return {
    gesendet: true,
    grund: zustellung.kanal === "web" ? "Hinweis steht im Web-Chat (kein Messenger)" : "Hinweis verschickt",
    bezahlt: true,
  };
}
