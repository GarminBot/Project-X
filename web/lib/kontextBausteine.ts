// Phase 7 aus AUFTRAG-DATENBANK-ALS-ZENTRUM.md: die Bausteine des
// Athletenkontexts kommen von EINER Stelle.
//
// Bis hierhin sammelte jeder der acht Aufrufer sie selbst zusammen — und jeder
// liess andere weg. Das war zweimal ein echter Fehler: die proaktiven Kanaele
// uebergaben `mealsToday` nicht und behaupteten deshalb "heute noch nichts
// erfasst", obwohl Mahlzeiten vorlagen; und die Plan-Erstellung bekam den
// Kalender nie, also ausgerechnet die Stelle, die um Termine herum planen
// soll. Beides faellt nicht auf, weil ein fehlendes optionales Feld weder
// Typecheck noch Lint stoert.
//
// Wer jetzt einen Baustein ergaenzt, ergaenzt ihn hier — und er ist ueberall
// da. Und wer einen bewusst WEGLAESST, tut das ueber einen benannten
// Parameter statt durch Vergessen.
//
// AUSDRUECKLICH NICHT HIER, mit Grund:
//   - Referenzdokument und System-Prompt liegen im Code. Sie sind die
//     Leitplanke gegen Modell-Halluzination, keine Athletendaten.
//   - Wetter und Live-Garmin-Werte werden bei Bedarf abgerufen. Sie sind der
//     Moment, kein Speicherstand — und ein externer Dienst bei jedem
//     proaktiven Lauf waere Verschwendung.

import { HEALTH_CONTEXT_DAYS } from "./coach";
import { ladeKalenderFuerKontext } from "./calendar/kontext";
import { ladePlanSicht } from "./plan";
import {
  getActivities,
  getAthleteProfile,
  getHealthMetrics,
  getZyklusTage,
  getLatestGarminSnapshot,
  getMealsForDay,
  getMemoryEntries,
  getPlannedWorkouts,
  getRaces,
  getAbgesagteRaces,
  type AthleteProfile,
} from "./repo";
import { shiftIsoDate, todayIsoZurich, todayRangeZurich } from "./time";
import { ladeKrankheitsVorgeschichte } from "./krankheitLaden";
import { LAST_ZEILEN } from "./trainingLoad";
import type { GarminSnapshot } from "./garminMetrics";
import { ladeEigenePrognoseKontext } from "./eigenePrognoseLaden";
import type { EigenePrognoseKontextDaten } from "./eigenePrognose";

export type KontextBausteine = {
  profile: AthleteProfile;
  memory: Awaited<ReturnType<typeof getMemoryEntries>>;
  activities: Awaited<ReturnType<typeof getActivities>>;
  healthDays: Awaited<ReturnType<typeof getHealthMetrics>>;
  races: Awaited<ReturnType<typeof getRaces>>;
  /** Abgesagte Termine im Umfeld — reines Gedaechtnis, steuern nichts. */
  abgesagteRaces: Awaited<ReturnType<typeof getAbgesagteRaces>>;
  garmin: GarminSnapshot | null;
  /** Unsere eigene Wettkampfprognose (lib/eigenePrognose.ts) — null nur, wenn das Laden scheiterte. */
  eigenePrognose: EigenePrognoseKontextDaten | null;
  mealsToday: Awaited<ReturnType<typeof getMealsForDay>>;
  kalender: Awaited<ReturnType<typeof ladeKalenderFuerKontext>> | null;
  sicht: Awaited<ReturnType<typeof ladePlanSicht>>;
  /**
   * Zyklus-Eintraege ueber ein LAENGERES Fenster als healthDays.
   *
   * Eigene Abfrage, weil das RED-S-Signal ueber 45 und 90 Tage urteilt, der
   * Kontext aber nur 60 Tage laedt — "wiederholt" konnte damit nie feuern.
   * Ohne Einwilligung ist die Liste leer.
   */
  zyklusTage: Awaited<ReturnType<typeof getZyklusTage>>;
  /** Krankheitstage vor dem Fenster von `healthDays` (lib/krankheitLaden.ts). */
  krankheitsVorher: Awaited<ReturnType<typeof ladeKrankheitsVorgeschichte>>;
};

export type BausteinOptionen = {
  /** Bereits geladenes Profil weiterreichen, statt es erneut zu holen. */
  profile?: AthleteProfile;
  /**
   * Kalender ueberspringen.
   *
   * Fuer die Chat-Pfade richtig: dort kommt er ueber jetztBlock in den
   * FLUECHTIGEN Teil, weil er fremde Handlungen spiegelt — jeder Kollege, der
   * ein Meeting verschiebt, wuerde sonst den gecachten Prefix entwerten.
   */
  ohneKalender?: boolean;
};

/**
 * Laedt alles, was der Athletenkontext braucht — parallel, in einem Zug.
 *
 * Das Ergebnis laesst sich direkt in buildAthleteContext spreaden; die
 * Plan-Felder kommen aus `sicht` (siehe planFelder unten).
 */
export async function ladeKontextBausteine(
  userId: string,
  opts: BausteinOptionen = {},
): Promise<KontextBausteine> {
  const profile = opts.profile ?? (await getAthleteProfile(userId));
  const mahlzeitFenster = todayRangeZurich();

  const [activities, healthDays, races, abgesagteRaces, memory, garminRow, mealsToday, planZeilen, zyklusTage, eigenePrognose, krankheitsVorher] = await Promise.all([
    getActivities(userId, LAST_ZEILEN),
    getHealthMetrics(userId, HEALTH_CONTEXT_DAYS),
    getRaces(userId),
    // Reines Gedaechtnis, steuert nichts: abgesagte Termine fallen aus
    // getRaces heraus, und ohne diese Zeile wuesste der Coach zwei Tage nach
    // seiner eigenen Eintragung nichts mehr von der Absage. Fenster: eine
    // Woche zurueck (worueber gerade gesprochen wird) bis vier Wochen voraus.
    getAbgesagteRaces(userId, shiftIsoDate(todayIsoZurich(), -7), shiftIsoDate(todayIsoZurich(), 28)),
    getMemoryEntries(userId),
    getLatestGarminSnapshot(userId),
    getMealsForDay(userId, mahlzeitFenster.start, mahlzeitFenster.end),
    getPlannedWorkouts(userId),
    getZyklusTage(userId),
    ladeEigenePrognoseKontext(userId, { heute: todayIsoZurich(), geburtsjahr: profile.birthYear ?? null }),
    ladeKrankheitsVorgeschichte(userId),
  ]);

  // NACH den Wettkaempfen: die Auflösung braucht sie, und sie hier
  // durchzureichen spart die zweite Abfrage.
  const sicht = await ladePlanSicht(userId, profile, races, planZeilen);
  const kalender = opts.ohneKalender ? null : await ladeKalenderFuerKontext(userId);

  return {
    profile,
    memory,
    activities,
    healthDays,
    races,
    abgesagteRaces,
    garmin: (garminRow?.payload ?? null) as GarminSnapshot | null,
    eigenePrognose,
    mealsToday,
    kalender,
    sicht,
    zyklusTage,
    krankheitsVorher,
  };
}

/**
 * Die Plan-Felder in der Form, die buildAthleteContext erwartet.
 *
 * Bewusst getrennt: buildAthleteContext nimmt sie einzeln (plan, roughPlan,
 * planIsCustom, …) statt als Objekt, und diese Umsetzung gehoert an eine
 * Stelle statt in jeden Aufrufer.
 */
export function planFelder(sicht: KontextBausteine["sicht"]) {
  return {
    plan: sicht.plan,
    roughPlan: sicht.roughPlan,
    macroOutlook: sicht.macroOutlook,
    planIsCustom: sicht.isCustom,
    planSource: sicht.source,
    planRoughIsCustom: sicht.roughIsCustom,
    planCoverageUntil: sicht.customCoverageUntil,
    currentPhase: sicht.currentPhase,
    // Die ganze Terminliste, nicht nur die Tage mit Planzeile — sonst fehlt
    // dem Coach eine Verabredung jenseits des heutigen Planendes.
    gemeinsameTermine: sicht.gemeinsameTermine,
  };
}

/**
 * Beschreibt einen fertigen Athletenkontext — fuer das Zug-Protokoll.
 *
 * Nimmt den TEXT, der tatsaechlich abgeschickt wurde, nicht die Bausteine:
 * was hier steht, ist das, was das Modell gelesen hat. Eine Beschreibung aus
 * den Bausteinen waere eine Behauptung darueber.
 */
export function beschreibeKontext(
  text: string,
  planTage?: number,
): NonNullable<import("@/db/schema").CoachTurnLog["kontext"]> {
  const namen = [...text.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
  const abschnitte = namen.map((name, i) => {
    const von = text.indexOf(`## ${name}`);
    const bis = i + 1 < namen.length ? text.indexOf(`## ${namen[i + 1]}`, von + 1) : text.length;
    return { name, zeichen: Math.max(0, bis - von) };
  });
  return {
    zeichen: text.length,
    abschnitte,
    planTage,
    // Dieselbe Formulierung, die lib/coach.ts setzt. Sie ist im Prompt
    // ausdruecklich als verbindlich markiert — hier wird nur festgehalten,
    // welche der beiden Varianten der Coach gesehen hat.
    heuteAufgezeichnet: text.includes("Heute BEREITS aufgezeichnet"),
  };
}
