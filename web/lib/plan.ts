// Entscheidet, welcher Plan gerade gilt: ein hochgeladener Phasenplan
// (planned_workouts, siehe lib/phasePlan.ts) hat Vorrang vor dem generierten
// Standardplan (lib/planner.ts) — aber nur für den Zeitraum, den er
// tatsächlich abdeckt. Von ALLEN Stellen verwenden, die "den Plan" zeigen
// oder dem Coach mitgeben (Dashboard, /plan, /api/coach, /api/meal,
// lib/chatbot.ts), damit nirgends unterschiedliche Pläne angezeigt werden.

import { nurAusfuehrung } from "./nurAusfuehrung";
import { geplanteMinuten } from "./grosserTag";
import type { SollZeile } from "./auswertung";
import { intensitaetsProfil } from "./intensitaetsProfil";
import { slotReihenfolge, type TrainingSkeleton } from "@/db/schema";
import type { GarminSnapshot } from "./garminMetrics";
import { after } from "next/server";
import { internerAuthHeader } from "./internalAuth";
import { buildAthleteContext, HEALTH_CONTEXT_DAYS } from "./coach";
import { mesocyclePhase, type Level, type MesocycleWeek } from "./framework";
import { mastersRahmenAusProfil } from "./masters";
import { KURZAUFZEICHNUNG_MIN, mergeDuplicateActivities } from "./analyticsShaping";
import { gelaendeAuftrag, gelaendeFuerFuss, gelaendeLageFuer } from "./gelaendeRegeln";
import { istSessionTyp, sessionTypAusText, type SessionTyp } from "./gating";
import { arbeitMinFuer, ohneArbeitszeit } from "./reiz";
import { fundamentAuftrag, fundamentSteuerungAus, KRITERIEN_WOCHEN, type EinhaltungsTag } from "./fundament";
import { blockZyklusWoche, derivedMesocycleWeek, istBlockwoche, zyklusLage } from "./zyklus";
import { pushEligibleWorkoutsToWatch, removeStaleWatchEntries, zuRaeumendeUhrZeilen } from "./garminWorkouts";
import { routeFuerAthlet } from "./llm/modellWahl";
import { darfProaktiv, leseBudget } from "./budget";
import { generatePlanFromKnowledge, type ExtractedWorkout } from "./phasePlan";
import { startePlanBatch } from "./planBatch";
import { generateWeekPlan, standardplanMitAbstand, type PlanDay } from "./planner";
import { fremdeSchritte, uhrHinweis } from "./uhr/strukturPruefung";
import { baueAufbau } from "./uhr/aufbau";
import { uhrTestOhneZiel } from "./uhr/testZiel";
import { startzeitAusSpalte, startzeitText } from "./planStartzeit";
import { istGolf, istLastfreiTitel } from "./lastfrei";
import { passtZurEinheit, sportDerEinheit, sportFamilie, watchSportHinweis } from "./sportFamilie";
import { planStatus } from "./planRender";
import {
  getActivities,
  getAthleteProfile,
  getGarminAutoPush,
  hatGarminVerbindung,
  getWriteTargetCalendar,
  getHealthMetrics,
  getZyklusTage,
  getMemoryEntries,
  getPastPlannedWorkouts,
  getPlannedWorkouts,
  getPinnedWorkouts,
  korrigierePlanStruktur,
  getRaces,
  getRennserien,
  prunePlannedWorkoutsBefore,
  replacePlannedWorkouts,
  updateAthleteProfile,
  type AthleteProfile,
  getLatestGarminSnapshot,
  beanspruchePlanNeuplanung,
  gibPlanNeuplanungFrei,
  saeeStandardZeilen,
  verwerfeStandardZeilen,
} from "./repo";
import { beanspruchePlanAnstoss, ladeAnstossLage, PLAN_SPERRE_GILT_MS, vermerkePlanAnstoss } from "./repo";
import { ANSTOSS_TAKT_MS, ANSTOSS_WARTEN_MAX_MS, NEUAUFBAU_LAEUFT_MS, laeuftNeuaufbau, naechsterAnstossSchritt, nimmAnstossAuf, type OffenerAnstoss } from "./planAnstoss";
import { normalisierePlan, zusammenhaengendGeplantBis, type NormalisierbarerTag } from "./planNormalize";
import { ladeBestaetigteWochen, laufendesGespraech, mitPlanProtokoll, vermerkeKonflikt } from "./planProtokoll";
import { baueWochenKontext } from "./planPruefKontext";
import { abstandKontextAus, abstandZeilen, folgetageBefunde, kraftKontextAus, makroBefundeFuer, regelLageAus, umfangKontextAus, wochenBilanzenFuer, type PruefKontext } from "./planSanity";
import { alleUmfangsVerstoesse, lastJeSportartAuftrag } from "./lastJeSportart";
import { zuletztTrainiert } from "./wiedereinstieg";
import { nenntEntlastung, umfangAuftrag } from "./wochenumfang";
import { abstandAuftrag, abstandsVerstoesse } from "./harteTage";
import { kraftAbstandAuftrag, kraftVerstoesse } from "./kraftAbstand";
import { TEST_AUFTRAG, testsMitZielwert } from "./testOhneZiel";
import { MX_WOCHE_AUFTRAG } from "./mx";
import { zielwertAuftrag, zielwertBefunde } from "./zielBaender";
import { kontrollwertBefunde } from "./kontrollwert";
import { katalogLuecke, kraftBefund, mxLuecke, qualitaetBefund, langerLaufBefund, sportBefunde, vo2maxBefund, wochenvertragAuftrag } from "./wochenvertrag";
import { arbeitszeitAuftrag } from "./arbeitszeit";
import { pflichtterminAuftrag, pflichtterminBefunde } from "./pflichttermin";
import { rennenZurZeile, aufwaermWort, mitDistanz, renntagAthlet, renntagZeiten, type RenntagRennen } from "./renntag";
import { renntagAuftrag, type Renntage } from "./renntagPlan";
import { nurDrumherum } from "./renntagAufzeichnung";
import { familienAuftrag } from "./einheitenFamilien";
import { MX_PLAN_B_AUFTRAG } from "./fahrtagPlanB";
import { fahrtagTrotzAbsage, verfuegbarkeitAuftrag, verfuegbarkeitGeaendertAm } from "./verfuegbarkeit";
import { chatAuftragFuer } from "./chatAuftrag";
import { festeRegelnAuftrag, regelVerstoesse } from "./festeRegelnPruefung";
import { makroplanAuftrag } from "./makroplan";
import { blockmodellAm, katalogAm, wirksameBlockOption, type BlockOption } from "./grundmodell";
import { lockerStattHart, netzFuerNeuaufbau } from "./wochenvertragNetz";
import { zaehleGeliefertenPlan } from "./messgroessenPlan";
import { aktiveTerminTage, decktTerminAb, istAktiv } from "./partnerTermine";
import { rennserieAuftrag, rennserieBefunde } from "./rennserie";
import { phasenTextOhneWiedereinstieg } from "./engines/phasenBehauptung";
import { krankheitAus } from "./krankheit";
import { ladeKrankheitsLage, ladeKrankheitsVorgeschichte } from "./krankheitLaden";
import { GRUNDLAGE_GEAENDERT, gespraechsGrund, mitAusloeser, neuaufbauVorgang } from "./planAusloeser";

import { imTrainingsstopp, krankheitsAuftrag, krankheitsFenster, krankheitsVerstoesse, wendeKrankheitAn } from "./krankheitSperre";
import { setzeKrankheitDurch } from "./krankheitAblauf";
import { heuteGemachtAus } from "./heuteGemacht";
import { beschwerdenAuftrag, gemachteSlots, sperrVerstoesseImVorschlag, wendeSperreAn } from "./beschwerden";
import { sperreFuer } from "./aufnahmeSperre";
import { aufnahmeAuftrag, torOffen, torText, type AufnahmeProfil } from "./aufnahme";
import { aufnahmeLage } from "./aufnahmeLage";
import { testAuftrag } from "./kalibrierung";
import { testLageAus } from "./kalibrierungPflege";
import { sportwechselAuftragFuer } from "./sportwechsel";
import { setzeSperreDurch, sperrLageFuer } from "./beschwerdenAblauf";
import {
  hatAusschluss,
  istWeicherVerstoss,
  normalisiereSkelett,
  pruefeVereinbarungen,
  vereinbarungenAuftrag,
  wettkampfDaten,
  type VereinbarungsVerstoss,
} from "./skeleton";
import { ladeGemeinsameTermine, ladePartnerschaften } from "./partnerRepo";
import {
  galtImPlanfenster,
  gemeinsameTermineAuftrag,
  verwaisteEinheitenAuftrag,
  verwaisteGemeinsameEinheiten,
  type GemeinsamerTermin,
} from "./partnerTermine";
import { uhrSportFuerStandardplan } from "./watchStepSchema";
import { ladeKalenderFuerKontext } from "./calendar/kontext";
import { dauerAusText } from "./nutritionRules";
import { shiftIsoDate, todayIsoZurich, weekdayShortZurich, wochenMontag, zurichDayKey } from "./time";
import {
  fensterLaenge,
  fensterTage,
  genauBisAm,
  geplantAbTag,
  planFenster,
  VORSCHAU_TAGE,
  wochenplanungFaellig,
  zuletztGeplantAm,
  type PlanArt,
  type PlanFenster,
} from "./planFenster";
import { stehendeZeilen } from "./umplanung";
import { ladeEigenePrognoseKontext } from "./eigenePrognoseLaden";
import { ladeReizDaten } from "./reizDatenLaden";
import { LAST_ZEILEN } from "./trainingLoad";
import { ladeMahlzeitenFenster } from "./mahlzeitenFenster";

export type PlanPhase = { label: string; focus: string };
export type ActivePlan = {
  /** Der genaue Teil: heute bis `genauBis`. */
  plan: PlanDay[];
  /**
   * Der letzte genau geplante Tag — der Sonntag der laufenden Woche, am Sonntag
   * nach der Wochenplanung der naechste (lib/planFenster.ts genauBisAm). Danach
   * beginnt die Vorschau. Fuer Anzeige, Coach und Uhr dieselbe Grenze.
   */
  genauBis: string;
  isCustom: boolean;
  source: string | null;
  currentPhase: PlanPhase;
  // Bis wann reicht die Planung des Coachs? Ein individueller Plan deckt 14
  // Tage ab und lief bisher STILL aus: ab Tag 15 blieben einfach immer
  // weniger Tage uebrig, waehrend Seite und Kontext unveraendert "Eigener
  // Phasenplan" behaupteten. Mit diesem Datum ist der Rand sichtbar - und der
  // plan-review-Cron erneuert rechtzeitig, bevor er erreicht wird.
  customCoverageUntil: string | null;
};

type PhaseProfileFields = Pick<
  AthleteProfile,
  | "sport"
  | "level"
  | "memberSince"
  | "planPhaseLabel"
  | "planPhaseFocus"
  | "planPhaseWoche"
  | "planMacroOutlook"
  | "planLastRegeneratedAt"
  | "trainingSkeleton"
  // Fuer die Saat (Phase 1): solange das Kennenlernen laeuft, stehen Sportart
  // und Level noch nicht fest — ein daraus gesaeter Plan waere sofort veraltet.
  | "coachIntroCompleted"
> &
  // R-83: die reduzierte Blockwoche fuer Masters im Phasen-Rueckfall und im
  // Makro-Ausblick. Optional, damit kein Aufrufer neu bauen muss — fehlen die
  // Felder, bleibt es bei der Blockwoche aus Abschnitt 1.
  // R-86: die Fundamentphase (zyklusLevelFuer). Fehlen die Felder, gilt das Level.
  // Beschwerden und Zweitsportarten: die Gesundheits-Sperren des Standardplans
  // (mitGesundheitsSperren). Fehlen sie, laedt die Funktion das Profil selbst.
  Partial<Pick<AthleteProfile, "birthYear" | "weeklyGoalHours" | "fundament" | "setupCompletedAt" | "beschwerden" | "secondarySports" | "aufnahme">>;

/**
 * Das Level, nach dem Zyklus, Phase und Standardplan gerechnet werden: waehrend der
 * Fundamentphase das der Einsteiger (`zyklusLevel` aus lib/fundament.ts), sonst das
 * des Profils. Dieselbe Abbildung wie der Kontext (lib/coach.ts) und der
 * Pruefkontext (lib/planPruefKontext.ts) — sonst stuende auf /plan im Rueckfall
 * "HIT-Block", waehrend der Coach "Lineare Progression" liest.
 */
export function zyklusLevelFuer(
  profile: Pick<AthleteProfile, "level"> & Partial<Pick<AthleteProfile, "fundament" | "setupCompletedAt">>,
  heute: string,
): Level {
  return fundamentSteuerungAus({
    eintrag: profile.fundament ?? null,
    level: profile.level as Level,
    setupAm: profile.setupCompletedAt ? zurichDayKey(profile.setupCompletedAt) : null,
    heute,
  }).zyklusLevel;
}

/**
 * Verhindert zwei Zeilen fuer dieselbe (Datum, Tagesabschnitt)-Kombination.
 *
 * Die Quelle dieser Duplikate ist NICHT der Athlet, sondern das Modell: liefert
 * es denselben Tag zweimal ohne Tagesabschnitt, entstuenden zwei
 * "ganztags"-Zeilen — ein Zustand, den kein Lesepfad sinnvoll darstellen kann
 * und den auch niemand mehr gezielt loeschen koennte (beide haben denselben
 * Schluessel). Der erste Eintrag gewinnt; der zweite wird verworfen und
 * geloggt, statt still die Anzeige zu verdoppeln.
 */
/** Ganze Kalendertage zwischen zwei ISO-Daten — reine Datums-Arithmetik. */
function tageZwischen(von: string, bis: string): number {
  return Math.round((Date.parse(`${bis}T00:00:00Z`) - Date.parse(`${von}T00:00:00Z`)) / 86_400_000);
}

/**
 * Modell-Tage gegen die vereinbarten (gepinnten) Zeilen verrechnen.
 *
 * Die 8.4-Invariante muss dabei halten: ein Tag hat ENTWEDER eine Einheit ODER
 * ein AM/PM-Paar, nie beides. Ein blosser Slot-Vergleich reicht deshalb nicht —
 * eine Modell-Einheit mit slot "am" haette sich sonst neben eine vereinbarte
 * Ganztags-Einheit gesetzt.
 */
function verschmelzeMitPins<T extends { date: string; slot?: string | null }>(
  modell: T[],
  gepinnt: { date: string; slot: string | null }[],
): T[] {
  const proTag = new Map<string, { ganztags: boolean; slots: Set<string> }>();
  for (const g of gepinnt) {
    const e = proTag.get(g.date) ?? { ganztags: false, slots: new Set<string>() };
    if ((g.slot ?? "ganztags") === "ganztags") e.ganztags = true;
    else e.slots.add(g.slot!);
    proTag.set(g.date, e);
  }
  return modell.filter((w) => {
    const e = proTag.get(w.date);
    if (!e) return true;
    // Der ganze Tag ist vereinbart — das Modell hat hier nichts zu suchen.
    if (e.ganztags) return false;
    const s = w.slot ?? "ganztags";
    // Neben einem vereinbarten Paar darf keine Ganztags-Einheit stehen.
    if (s === "ganztags") return false;
    return !e.slots.has(s);
  });
}

/**
 * Je Tag und Tagesabschnitt eine Zeile — aber ein Paar bleibt ein Paar.
 *
 * Liefert das Modell fuer einen Tag ZWEI VERSCHIEDENE Einheiten unter demselben
 * Tagesabschnitt ("Lauf" und "Kraft", beide "am" oder beide ohne slot), dann hat
 * es einen Doppeltag gemeint und den Abschnitt falsch gesetzt — GLM setzt slot
 * oft pauschal auf "am" (lib/planNormalize.ts). Vorher fiel die zweite still weg,
 * nur ein console.warn wusste davon: so verschwand die Kraft neben dem Lauf
 * (Audit 10.11.2026, S-1). Der fruehere Nachtlauf machte aus denselben zwei Zeilen
 * seit dem 29.10. ein Paar (rollZeilenJeTag, mit dem Rollen am 12.11. entfernt) —
 * hier gilt dasselbe: die erste ist der Morgen, die zweite der Abend; die
 * Reihenfolge-Regel der Normalisierung ordnet danach.
 *
 * Verworfen wird weiter, was wirklich doppelt ist: derselbe Titel zweimal, oder
 * eine dritte Zeile neben zweien.
 *
 * KEIN PAAR wird daraus (Pruefer-Befunde 11.11.2026):
 *   - mit einem Ruhetag: "Ruhetag" neben einer Einheit ist ein Widerspruch des
 *     Modells, kein Doppeltag. Als Paar bliebe "morgens Ruhetag, abends Matchli"
 *     stehen — die Normalisierung raeumt einen Ruhetag nur weg, wenn ALLE Zeilen
 *     des Tages Ruhe sind;
 *   - wo `paarErlaubt` nein sagt: an einem Tag mit "hoechstens eine Einheit" und
 *     fuer Einsteiger (keine Doppeltage, 8.4). Dort entstuende aus dem Entdoppeln
 *     ein Verstoss, den es vorher nicht gab.
 * In beiden Faellen bleibt es beim alten Verhalten: die erste Zeile gewinnt.
 */
export function entdoppelt<T extends { date: string; slot?: string | null; title: string; sessionTyp?: string | null }>(
  workouts: T[],
  paarErlaubt: (date: string) => boolean = () => true,
): T[] {
  const istRuhe = (w: T) => w.sessionTyp === "ruhe" || (!w.sessionTyp && /^\s*(ruhetag|ruhe|pause|frei)\b/i.test(w.title));
  const amTag = new Map<string, number>();
  for (const w of workouts) amTag.set(w.date, (amTag.get(w.date) ?? 0) + 1);
  const platz = new Map<string, number>();
  const raus: T[] = [];
  for (const w of workouts) {
    const schluessel = `${w.date}|${w.slot ?? "ganztags"}`;
    const i = platz.get(schluessel);
    if (i === undefined) {
      platz.set(schluessel, raus.length);
      raus.push(w);
      continue;
    }
    const erste = raus[i];
    const verschieden = erste.title.trim().toLowerCase() !== w.title.trim().toLowerCase();
    if (verschieden && amTag.get(w.date) === 2 && !istRuhe(erste) && !istRuhe(w) && paarErlaubt(w.date)) {
      console.warn(`Plan-Erstellung lieferte ${schluessel} zweimal mit verschiedenen Einheiten ("${erste.title}", "${w.title}") — als Paar uebernommen.`);
      raus[i] = { ...erste, slot: "am" };
      platz.set(`${w.date}|am`, i);
      platz.set(`${w.date}|pm`, raus.length);
      raus.push({ ...w, slot: "pm" });
      continue;
    }
    console.warn(`Plan-Erstellung lieferte ${schluessel} doppelt ("${w.title}") — zweiter Eintrag verworfen.`);
  }
  return raus;
}

/**
 * Verletzt ein Vorschlag des Modells eine feste Vereinbarung (Doppeltag,
 * "hoechstens eine Einheit", "nie vormittags")?
 *
 * Gerechnet wie spaeter geschrieben wird — durch DIESELBE Normalisierung wie
 * wendePlanAn, sonst bezahlt der zweite Versuch fuer etwas, das gar nicht in
 * der Datenbank landet, oder uebersieht, was erst die Normalisierung erzeugt:
 * vereinbarte Tage verdraengen das Modell (verschmelzeMitPins), Regel 0c
 * behebt eine fruehe Startzeit selbst, und Regel 2 haengt einen festen Termin
 * an — an einem "nie vormittags"-Tag rutscht die eigene Einheit dabei auf den
 * Morgen (Pruefer-Befund 26.10.2026).
 */
type VorschlagTag = { date: string; day?: string; title: string; detail?: string; watchEligible?: boolean; slot?: string | null; startTime?: string | null; sessionTyp?: string | null; durationMin?: number | null; arbeitMin?: number | null };
type VereinbarterTag = { id: string; date: string; title: string; detail?: string | null; slot: string | null; startTime?: string | null; sessionTyp?: string | null; durationMin?: number | null; arbeitMin?: number | null };
type VorschlagNorm = {
  von: string;
  tage: number;
  termine?: GemeinsamerTermin[];
  wettkampfTage?: Map<string, string>;
  /** Die Rennen, deren Tag der Code auf eine Zeile bringt (lib/renntagPlan.ts). */
  renntage?: Renntage;
  /** Wettkampftage (ohne Lager): dort kein Paar verlangt. */
  ohnePaar?: ReadonlySet<string>;
};

/**
 * Darf aus zwei Zeilen desselben Tagesabschnitts ein Paar werden (entdoppelt)? Nicht
 * fuer Einsteiger (keine Doppeltage, 8.4) und nicht an einem Tag mit "hoechstens eine
 * Einheit" — eine Fassung fuer die Zaehlung des Vorschlags und fuer das Schreiben.
 */
const paarErlaubtAm = (skelett: TrainingSkeleton | null | undefined, level: Level) => (date: string) =>
  level !== "einsteiger" && !hatAusschluss(skelett, weekdayShortZurich(date), "doppel");

/**
 * Der Endzustand eines Vorschlags — so, wie er nach Pins, Entdoppeln und
 * Normalisierung in der Datenbank landen wuerde. EINE Fassung fuer beide
 * Zaehlungen (Vereinbarungen, Wochenvertrag), damit sie denselben Plan sehen.
 */
function normalisiereVorschlag(
  vorschlag: VorschlagTag[],
  vereinbart: VereinbarterTag[],
  skelett: TrainingSkeleton | null | undefined,
  level: Level,
  norm: VorschlagNorm,
): NormalisierbarerTag[] {
  const modell = verschmelzeMitPins(entdoppelt(vorschlag.map((w) => ({ ...w })), paarErlaubtAm(skelett, level)), vereinbart);
  const eingabe: NormalisierbarerTag[] = [
    ...vereinbart.map((v) => ({
      id: v.id,
      date: v.date,
      day: weekdayShortZurich(v.date),
      title: v.title,
      detail: v.detail ?? "",
      watchEligible: false,
      slot: (v.slot ?? "ganztags") as "am" | "pm" | "ganztags",
      sessionTyp: v.sessionTyp ?? undefined,
      durationMin: v.durationMin ?? undefined,
      arbeitMin: v.arbeitMin ?? null,
      startTime: v.startTime ?? null,
    })),
    ...modell.map((w) => ({
      ...w,
      day: weekdayShortZurich(w.date),
      detail: w.detail ?? "",
      watchEligible: Boolean(w.watchEligible),
      slot: (w.slot ?? "ganztags") as "am" | "pm" | "ganztags",
      sessionTyp: w.sessionTyp ?? undefined,
      durationMin: w.durationMin ?? undefined,
      arbeitMin: w.arbeitMin ?? null,
    })),
  ];
  const letzter = modell.reduce((m, w) => (w.date > m ? w.date : m), "");
  const { workouts } = normalisierePlan(eingabe, {
    von: norm.von,
    tage: norm.tage,
    skelett,
    level,
    termine: norm.termine,
    wettkampfTage: norm.wettkampfTage,
    renntage: norm.renntage,
    fuelleBisTag: letzter ? Math.min(norm.tage, tageZwischen(norm.von, letzter) + 1) : norm.tage,
  });
  return workouts;
}

export function vereinbarungsVerstoesseImVorschlag(
  vorschlag: VorschlagTag[],
  vereinbart: VereinbarterTag[],
  skelett: TrainingSkeleton | null | undefined,
  level: Level,
  norm: VorschlagNorm,
): VereinbarungsVerstoss[] {
  if (!skelett) return [];
  const workouts = normalisiereVorschlag(vorschlag, vereinbart, skelett, level, norm);
  return pruefeVereinbarungen(
    skelett,
    workouts.map((w) => ({ ...w, pinned: w.id != null })),
    level,
    { ohnePaar: norm.ohnePaar },
  );
}

/**
 * Wochen eines Vorschlags, in denen die Kraft fehlt — als Zeilen fuer den
 * Zweitversuch. Gezaehlt wird auf dem Endzustand (wie die Vereinbarungen) und
 * mit demselben Wochenvertrag wie /plan und das naechtliche Netz (lib/planSanity.ts):
 * nur ausgeplante Kalenderwochen, nie eine mit Ausnahme.
 *
 * Auch OHNE Skelett — vorher lief der Zweitversuch nur mit einem, und Kraft
 * zaehlte gar nicht. Bei Fynn fehlte sie in drei von fuenf Wochen.
 */
export function wochenLueckenImVorschlag(
  vorschlag: VorschlagTag[],
  vereinbart: VereinbarterTag[],
  skelett: TrainingSkeleton | null | undefined,
  level: Level,
  norm: VorschlagNorm,
  kontext: PruefKontext,
  /** Ohne die Untergrenze nach Wochenstunden: die kleine Umplanung darf eine harte Einheit verfallen lassen (lib/umplanung.ts). */
  o: { ohneKatalog?: boolean } = {},
): string[] {
  const workouts = normalisiereVorschlag(vorschlag, vereinbart, skelett, level, norm);
  // Am Sonntagabend plant die Wochenplanung ab Montag: an der endenden Woche aendert der Vorschlag
  // nichts mehr, und ihretwegen lief ein zweiter Versuch (27.12.2026, zwei von zehn Konten).
  const heute = kontext.wochen?.heute ?? norm.von;
  const ab = heute > norm.von ? heute : norm.von;
  return wochenBilanzenFuer(
    workouts.map((w) => ({ date: w.date, title: w.title, detail: w.detail, durationMin: w.durationMin, arbeitMin: w.arbeitMin, sessionTyp: w.sessionTyp, slot: w.slot, startTime: w.startTime, pinned: w.id != null })),
    kontext,
  )
    .filter((b) => b.sonntag >= ab && b.vollstaendig)
    // Die fehlende Kraft (im Text der Phase: in der Wettkampfphase die Erhaltungsdosis),
    // eine unterschrittene VEREINBARTE Qualitaetszahl, ein vereinbarter VO2max-
    // Entwicklungsblock ohne sein Format (R-83) und seit dem 16.11.2026 die Untergrenze nach
    // Wochenstunden bei Sportarten mit Ausdauerkern (katalogLuecke, nicht in der
    // Fundamentphase). Auf /plan bleibt diese ein Hinweis.
    // Eine vereinbarte Sportart ("Rad 1x pro Woche") ist eine Abmachung wie die Qualitaetszahl.
    .flatMap((b) => [
      kraftBefund(b, { erhalt: kontext.kraftphase === "erhalt" })?.text,
      // In einer Woche der Blockphase von Rad/MTB gilt das Zyklus-Budget, nicht der Katalog (lib/grundmodell.ts).
      qualitaetBefund(b)?.text ??
        (!o.ohneKatalog && katalogAm(kontext.sport, b.montag, kontext.blockOption) && !kontext.fundament ? katalogLuecke(b) : null) ??
        // MX ausserhalb einer Rennserie: was die Fahrtage der Woche verlangen.
        mxLuecke(b)?.text ??
        null,
      vo2maxBefund(b)?.text,
      ...sportBefunde(b).map((s) => s.text),
      langerLaufBefund(b)?.text,
    ])
    .filter((t): t is string => typeof t === "string");
}

/**
 * Paare harter Tage im Vorschlag, die zu dicht liegen und die ein zweiter Versuch
 * beheben kann (lib/harteTage.ts) — als Zeilen fuer den Zweitversuch. Gezaehlt auf dem
 * Endzustand wie die Vereinbarungen, mit den vergangenen Tagen davor: der harte Tag
 * von gestern zaehlt fuer morgen. Was danach noch steht, behebt das Netz vor dem
 * Schreiben (lib/wochenvertragNetz.ts).
 */
export function abstandsVerstoesseImVorschlag(
  vorschlag: VorschlagTag[],
  vereinbart: VereinbarterTag[],
  skelett: TrainingSkeleton | null | undefined,
  level: Level,
  norm: VorschlagNorm,
  kontext: PruefKontext,
): string[] {
  const k = abstandKontextAus(kontext);
  if (!k) return [];
  const workouts = normalisiereVorschlag(vorschlag, vereinbart, skelett, level, norm);
  const zeilen = abstandZeilen(
    workouts.map((w) => ({ date: w.date, title: w.title, detail: w.detail, durationMin: w.durationMin, arbeitMin: w.arbeitMin, sessionTyp: w.sessionTyp, slot: w.slot, startTime: w.startTime, pinned: w.id != null })),
    kontext,
  );
  return abstandsVerstoesse(zeilen, k)
    .filter((v) => v.behebbar)
    .map((v) => v.text);
}

/**
 * Schwere Beinkraft im Vorschlag, die zu dicht vor einer harten Einheit, an Folgetagen
 * oder zu oft liegt und die ein zweiter Versuch beheben kann (lib/kraftAbstand.ts).
 * Gezaehlt auf dem Endzustand wie der Abstand; was danach noch steht, macht das Netz
 * vor dem Schreiben leicht.
 */
export function kraftVerstoesseImVorschlag(
  vorschlag: VorschlagTag[],
  vereinbart: VereinbarterTag[],
  skelett: TrainingSkeleton | null | undefined,
  level: Level,
  norm: VorschlagNorm,
  kontext: PruefKontext,
): string[] {
  const k = kraftKontextAus(kontext);
  if (!k) return [];
  const workouts = normalisiereVorschlag(vorschlag, vereinbart, skelett, level, norm);
  const zeilen = abstandZeilen(
    workouts.map((w) => ({ date: w.date, title: w.title, detail: w.detail, durationMin: w.durationMin, arbeitMin: w.arbeitMin, sessionTyp: w.sessionTyp, slot: w.slot, startTime: w.startTime, pinned: w.id != null })),
    kontext,
  );
  return kraftVerstoesse(zeilen, k)
    .filter((v) => v.behebbar)
    .map((v) => v.text);
}

/**
 * Was im Vorschlag gegen eine feste Regel des Athleten oder gegen den abgemachten Makroplan
 * steht (lib/festeRegeln.ts, lib/makroplan.ts), und zu viele Fahrtage oder harte Tage in Folge
 * (lib/folgetage.ts, auch ohne Skelett) — fuer den Zweitversuch, auf dem Endzustand
 * gezaehlt. Was fest steht, kann ein zweiter Versuch nicht beheben und zaehlt nicht.
 */
export function regelVerstoesseImVorschlag(
  vorschlag: VorschlagTag[],
  vereinbart: VereinbarterTag[],
  skelett: TrainingSkeleton | null | undefined,
  level: Level,
  norm: VorschlagNorm,
  kontext: PruefKontext,
): string[] {
  const heute = kontext.wochen?.heute;
  if (!heute) return [];
  const zeilen = normalisiereVorschlag(vorschlag, vereinbart, skelett, level, norm).map((w) => ({
    date: w.date,
    title: w.title,
    detail: w.detail,
    durationMin: w.durationMin,
    arbeitMin: w.arbeitMin,
    sessionTyp: w.sessionTyp,
    slot: w.slot,
    startTime: w.startTime,
    pinned: w.id != null,
    watchSport: w.watchSport,
  }));
  return [
    ...regelVerstoesse(abstandZeilen(zeilen, kontext), skelett?.festeRegeln, regelLageAus({ ...kontext, skelett }, heute))
      .filter((v) => !v.fest)
      .map((v) => v.text),
    ...makroBefundeFuer(zeilen, { ...kontext, skelett }).map((b) => b.text),
    ...folgetageBefunde(zeilen, { ...kontext, skelett }).filter((b) => b.offen).map((b) => `${b.text} Leg einen davon auf einen anderen Tag.`),
  ];
}

/**
 * Wochen des Vorschlags, die mehr tragen als der reale Schnitt plus Rampe, zusammen oder in
 * einer Sportart mit Stossbelastung (lib/lastJeSportart.ts), oder eine Entlastungswoche, die
 * keine ist (lib/wochenumfang.ts) — als Zeilen fuer den
 * Zweitversuch. Nennt der Vorschlag die erste Woche seines Fensters Entlastung oder
 * Regeneration, wird sie geprueft wie eine: Name und Zahlen passen zusammen, oder es
 * ist ein Verstoss. Zu viel weggenommen zaehlt nicht (eine Abwaegung).
 */
export function umfangsVerstoesseImVorschlag(
  vorschlag: VorschlagTag[],
  vereinbart: VereinbarterTag[],
  skelett: TrainingSkeleton | null | undefined,
  level: Level,
  norm: VorschlagNorm,
  kontext: PruefKontext,
  phase: string | null | undefined,
): string[] {
  const k = umfangKontextAus(kontext);
  if (!k) return [];
  const workouts = normalisiereVorschlag(vorschlag, vereinbart, skelett, level, norm);
  // Das Label meint die erste GANZE Woche des Fensters. Beginnt das Fenster mitten in der
  // Woche (Neuaufbau aus einem Ereignis), ist unklar, welche Woche es meint: dann zaehlt
  // nur die Entlastungswoche des Zyklus (Pruefer-Befund 16.11.2026).
  const benannt = nenntEntlastung(phase) && wochenMontag(norm.von) === norm.von ? norm.von : null;
  return alleUmfangsVerstoesse(
    // Vereinbarte Zeilen kann ein zweiter Versuch nicht kuerzen.
    workouts.map((w) => ({ date: w.date, title: w.title, detail: w.detail, watchSport: w.watchSport, sessionTyp: w.sessionTyp, durationMin: w.durationMin, pinned: w.id != null })),
    k,
    benannt,
  )
    .filter((v) => v.hart)
    .map((v) => v.text);
}

/**
 * Wettkampf- und Lagertage im Fenster, Datum -> Name — so, wie die
 * Normalisierung sie braucht (ein solcher Tag wird nie als Ruhetag gefuellt).
 * Eine Rechnung fuer wendePlanAn und die Pruefung des Vorschlags.
 */
export function wettkampfTageAus(races: { date: string; endDate?: string | null; name: string }[], von: string, bis: string): Map<string, string> {
  const tage = new Map<string, string>();
  for (const r of races) {
    const ende = r.endDate ?? r.date;
    for (let d = r.date; d <= ende && d <= bis; d = shiftIsoDate(d, 1)) {
      if (d >= von) tage.set(d, r.name);
    }
  }
  return tage;
}

/**
 * Ist der zweite Vorschlag besser? Nur mit WENIGER Verstoessen UND mindestens
 * denselben Tagen — ein Plan, der den betroffenen Mittwoch einfach weglaesst
 * oder nach neun Tagen endet, hat auch weniger Verstoesse (Pruefer-Befund
 * 26.10.2026); die Normalisierung fuellte den Tag dann als "Ruhetag" oder
 * liesse den Plan dort enden.
 */
export function nimmZweitenVorschlag(
  erster: { date: string }[],
  ersteVerstoesse: number,
  zweiter: { date: string }[],
  zweiteVerstoesse: number,
): boolean {
  const tage = new Set(zweiter.map((w) => w.date));
  return zweiteVerstoesse < ersteVerstoesse && erster.every((w) => tage.has(w.date));
}

/** Wie viel Zeit fuer einen zweiten Planungsaufruf mindestens bleiben muss (GLM brauchte bis 370 s). */
const ZWEITVERSUCH_MIN_MS = 240_000;
/**
 * Was nach einem abgebrochenen zweiten Versuch fuer das Schreiben des ERSTEN
 * Plans bleiben muss: Uhr aufraeumen (Garmin, nacheinander), Normalisieren,
 * Ersetzen. Ohne Reserve lief der zweite Aufruf bis 9 s vor dem Ende der
 * Function — und ein harter Abbruch dort verliert den bezahlten ersten Plan.
 */
export const SCHREIBRESERVE_MS = 90_000;

function shiftDateStr(iso: string, days: number): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Die im Gespraech vereinbarten Tage fuer den Planungs-Prompt.
 *
 * Diese Tage sind bereits durch den Pin-Schutz gesichert (replacePlannedWorkouts
 * ruehrt sie nicht an). Das Modell MUSS sie trotzdem kennen, sonst plant es die
 * Woche an ihnen vorbei: es wuesste nichts vom vereinbarten Rad-Abend und legte
 * denselben Tag nochmal mit einer harten Einheit daneben.
 *
 * Leer bei den allermeisten Athleten — dann kostet der Block gar nichts.
 */
async function vereinbarteTageBlock(userId: string, today: string): Promise<string> {
  const gepinnt = await getPinnedWorkouts(userId, today).catch(() => []);
  if (gepinnt.length === 0) return "";
  const zeilen = gepinnt
    .map((w) => `- ${w.date}${w.slot && w.slot !== "ganztags" ? ` (${w.slot})` : ""}: ${w.title} — ${w.detail}`)
    .join("\n");
  return `

## Mit dem Athleten vereinbart — NICHT aendern
Diese Tage hat er im Gespraech selbst festgelegt. Uebernimm sie unveraendert und
plane die uebrigen Tage darum herum (Abstand, Belastungsverteilung, Wochenvolumen).
Sie stehen bereits so im Plan; liefere fuer diese Daten KEINE eigene Einheit.
${zeilen}`;
}

// Zyklus-Woche des FALLBACK-Plans (nur relevant, solange noch nie ein
// individueller Plan erstellt wurde). Aus dem Anmeldedatum abgeleitet statt
// aus athlete_profiles.mesocycle_week: diese Spalte wird nirgends
// fortgeschrieben und stand deshalb für jeden Nutzer dauerhaft auf 1 — der
// 3:1-Rhythmus aus dem Referenzdokument fand faktisch nie statt, jeder
// Nicht-Einsteiger bekam endlos die härteste Blockwoche. Aus einem Datum
// gerechnet läuft der Zyklus von selbst weiter und kann nicht steckenbleiben.
export function currentCycleWeek(profile: Pick<AthleteProfile, "memberSince">, today = todayIsoZurich()): MesocycleWeek {
  return derivedMesocycleWeek(profile.memberSince, today);
}

/**
 * Der Zusatz hinter der Sportart auf Dashboard und /plan.
 *
 * ── WARUM NICHT EINFACH DIE ZYKLUS-WOCHE ───────────────────────────────────
 *
 * In der Deloadwoche stand dort verlaesslich "Zyklus-Woche 1/4" — und das ist
 * nicht nur unpassend, sondern das Gegenteil der Wahrheit: Woche 1 ist die
 * HIT-Blockwoche. Der Athlet las also "Reizsetzung", waehrend der Plan das
 * Volumen um ein Drittel senkte.
 *
 * Ursache ist die dokumentierte Divergenz zweier Zaehler (derivedMesocycleWeek
 * gegen zyklusLage). Angleichen wuerde Deload- und Testtermine lebender
 * Konten verschieben — siehe die Begruendung an istBlockwoche in
 * lib/zyklus.ts. Also die Ausgabe korrigieren, nicht die Zaehler: in der
 * Deloadwoche gewinnt ihr Name, sonst bleibt alles wie bisher.
 *
 * An EINER Stelle, weil beide Seiten denselben Zusatz zeigen — zwei Kopien
 * derselben Regel driften auseinander.
 */
export function zyklusAnzeige(
  profile: Pick<AthleteProfile, "memberSince" | "level" | "planPhaseLabel"> & Partial<Pick<AthleteProfile, "fundament" | "setupCompletedAt">>,
  today = todayIsoZurich(),
): string {
  // Hat der Coach selbst eine Phase bestimmt, ist die Rotation bedeutungslos.
  if (profile.planPhaseLabel) return "";
  if (zyklusLage(profile.memberSince, today, zyklusLevelFuer(profile, today)).testwoche) return " · Deloadwoche";
  return ` · Zyklus-Woche ${currentCycleWeek(profile, today)}/4`;
}

/**
 * Was in der Deloadwoche STATT des Phasen-Fokus steht.
 *
 * Nicht leer, sondern die tatsaechliche Vorgabe: der Fokus der Rotation
 * ("70-80 % Volumen, bis 5 HIT-Einheiten") ist in der Deloadwoche schlicht
 * falsch, und ein leerer Platz waere nur weniger falsch.
 */
export const DELOAD_FOKUS = "Volumen um 30-35 % senken, Intensität nur kurz antippen";

/**
 * Phase fuer die ANZEIGE — mit derselben Deload-Regel wie der Prompt.
 *
 * ── WARUM DAS NOETIG WURDE ─────────────────────────────────────────────────
 *
 * Der erste Anlauf hat nur den Framework-Block im Prompt bereinigt. Auf dem
 * Bildschirm blieb `phase.focus` unveraendert — und weil daneben jetzt
 * " · Deloadwoche" steht, war der Widerspruch danach SICHTBARER als vorher:
 * "Deloadwoche" direkt ueber "70-80 % Volumen, bis 5 HIT-Einheiten —
 * Reizsetzung".
 *
 * Betroffen ist nur der Fallback-Zustand (kein individueller Plan, also
 * `planPhaseLabel` leer) — bei einem laufenden Coach-Plan liefert
 * resolveCurrentPhase ohnehin dessen eigenen Text. Das sind vor allem NEUE
 * Konten, bei denen der Fallback der Normalzustand ist.
 */
export function phasenAnzeige(
  profile: Pick<AthleteProfile, "memberSince" | "level" | "planPhaseLabel"> & Partial<Pick<AthleteProfile, "fundament" | "setupCompletedAt">>,
  phase: PlanPhase,
  today = todayIsoZurich(),
): PlanPhase {
  if (profile.planPhaseLabel) return phase;
  if (!zyklusLage(profile.memberSince, today, zyklusLevelFuer(profile, today)).testwoche) return phase;
  return { label: phase.label, focus: DELOAD_FOKUS };
}


// Die aktuelle Phase kommt vom Coach selbst (aus der letzten erfolgreichen
// Plan-Regenerierung, siehe generatePlanFromKnowledge), NICHT mehr aus der
// starren 4-Wochen-Rotation — die driftete permanent vom tatsächlich
// generierten Plan weg: sie sass auf einer Spalte, die nirgends
// fortgeschrieben wurde und deshalb fuer immer auf 1 stand.
// Fallback auf die deterministische Rotation nur, solange noch nie ein
// individueller Plan erstellt wurde (planPhaseLabel ist dann null).
export function resolveCurrentPhase(profile: PhaseProfileFields, today = todayIsoZurich()): PlanPhase {
  if (profile.planPhaseLabel) {
    return { label: profile.planPhaseLabel, focus: profile.planPhaseFocus ?? "" };
  }
  const level = zyklusLevelFuer(profile, today);
  const option = blockOptionFuer(profile, today, level);
  return mesocyclePhase(
    blockZyklusWoche(profile.memberSince, today, profile.sport, option),
    level,
    mastersRahmenAusProfil({ ...profile, level }),
    profile.sport,
    blockmodellAm(profile.sport, today, option),
  );
}

/**
 * Die wirksame Blockphase von Rad/MTB aus dem Profil (lib/grundmodell.ts) — fuer Phase,
 * Ausblick und Standardplan dieselbe Regel wie im Kontext und in der Pruefung.
 */
function blockOptionFuer(profile: PhaseProfileFields, heute: string, level: Level): BlockOption | null {
  return wirksameBlockOption(normalisiereSkelett(profile.trainingSkeleton)?.wochenregeln, heute, { sport: profile.sport, level });
}

/**
 * Wie weit die Saat reicht: bis zum Sonntag der Vorschau-Woche — genau so weit,
 * wie getExtendedPlan einen Plan zeigt (lib/planFenster.ts). Bis zum 12.11.2026
 * waren es 14 Tage ab heute; mit den Kalenderwochen waere die Vorschau eines
 * Standardplans dann bis zu 13 Tage lang gewesen, unter der Ueberschrift
 * "Vorschau-Woche". Exportiert fuer den Test.
 */
export function saatEnde(today: string, planLastRegeneratedAt: Date | null | undefined): string {
  return shiftDateStr(genauBisAm(today, planLastRegeneratedAt), VORSCHAU_TAGE);
}

/**
 * Legt den Standardplan als echte Zeilen an, statt ihn bei jedem Lesen neu zu
 * rechnen. Gibt zurueck, ob geschrieben wurde.
 *
 * DAS PROBLEM, DAS SIE LOEST. generateWeekPlan lief bei jedem Seitenaufruf und
 * jedem Kontextaufbau neu und wurde nie gespeichert. Ein Athlet ohne
 * individuellen Plan sah damit Einheiten, zu denen es keine Zeile gab: der
 * Coach konnte sie nennen, aber nicht aendern (`edit_planned_workouts` braucht
 * eine id), nicht auf die Uhr schieben und nicht als erledigt markieren.
 *
 * VIER GRENZEN, jede aus einem eigenen Grund:
 *
 * 1. NICHT WAEHREND DES KENNENLERNENS. Sportart und Level bestimmen den
 *    gesamten Rhythmus und stehen dort noch nicht fest — die Saat waere
 *    veraltet, bevor der Athlet sie sieht.
 *
 * 2. NIE UEBER ETWAS HINWEG. Gesaet wird (ohne Plan des Coachs, Grenze 4) auf jeden Tag im Fenster, der KEINE
 *    Zeile hat; belegte Tage bleiben unangetastet (saeeStandardZeilen prueft
 *    das nochmals selbst).
 *
 *    Der erste Entwurf war hier vorsichtiger und saete nur nach hinten, aus
 *    Sorge, eine Luecke koennte ein bewusst frei gelassener Tag sein. Beim
 *    Testen zeigte sich, dass diese Sorge ins Leere greift: ein bewusst
 *    freier Tag ist in diesem Projekt keine Luecke, sondern eine Zeile —
 *    normalisierePlan ergaenzt Ruhetage, und `clear` im Chat legt einen
 *    Ruhetag-Eintrag an, statt die Zeile zu loeschen. Eine echte Luecke
 *    heisst also "hier wurde nie geplant". Die vorsichtige Variante liess
 *    dafuer nach jedem Verwerfen der Saat die ersten Tage leer, was der
 *    Athlet direkt zu sehen bekommen haette.
 *
 * 3. NUR EINER GLEICHZEITIG. Ohne Reservierung saeen fuenf parallele
 *    Seitenaufrufe fuenf Plaene. Es ist bewusst DIESELBE Reservierung wie fuer
 *    die KI-Neuplanung: laeuft die gerade, soll hier nichts entstehen, das sie
 *    Sekunden spaeter ohnehin ersetzt.
 *
 * 4. NIE IN EINEN PLAN DES COACHS (24.10.2026, Entscheid Fynn: "dass dann nie
 *    mehr eine Standardeinheit reinkommt"). Hat der Coach einen Plan gebaut,
 *    bleibt ein leerer Tag leer. Erkennbar an der Phase (planPhaseLabel): sie
 *    setzt nur ein gelungener Neuaufbau (das Antwortschema verlangt sie), und
 *    "Zurueck zum Standardplan" wie der Neustart des Kennenlernens loeschen
 *    sie. Bewusst NICHT an einzelnen Coach-Zeilen: wer den Standardplan
 *    gewaehlt hat und im Chat einen Tag aendert, behaelt den Standardplan
 *    drumherum. Grenze 2 hat die Saat bis dahin
 *    auch hinter einen Coach-Plan gesetzt — genau auf den Tag, den der
 *    damalige naechtliche Lauf anhaengen sollte. Er fand das Ende deshalb zwei
 *    Monate lang immer voll, und die Vorschau der zweiten Woche wurde Tag fuer
 *    Tag zum allgemeinen Rhythmus. Die naechste Woche plant seit dem 12.11.2026
 *    die Wochenplanung am Sonntagabend (lib/wochenplanung.ts); scheitert das,
 *    schrumpft die Abdeckung, und
 *    planRefreshNeed stoesst unter PLAN_MIN_COVERAGE_DAYS den Neuaufbau an —
 *    das Netz, das die Saat bis dahin unsichtbar zugedeckt hatte.
 *    Gesaet wird also nur noch, solange es keinen Plan des Coachs gibt: nach
 *    der Einrichtung bis zum ersten Neuaufbau, und nach "Zurueck zum
 *    Standardplan".
 */
async function saeeStandardplan(
  userId: string,
  profile: PhaseProfileFields,
  vorhandene: Awaited<ReturnType<typeof getPlannedWorkouts>>,
  today: string,
): Promise<boolean> {
  if (!profile.coachIntroCompleted) return false;
  // Fehlt einem neuen Konto die Rolle der Zweitsportart oder die Zeit, gibt es auch keinen
  // Standardplan (lib/aufnahme.ts): er waere aus denselben Angaben gebaut, die fehlen.
  if (!torOffen(profile)) return false;

  const zielEnde = saatEnde(today, profile.planLastRegeneratedAt);
  // Grenze 4: in einen Plan des Coachs wird nie gesaet.
  if (profile.planPhaseLabel) return false;
  const belegt = new Set(vorhandene.filter((w) => w.date >= today && w.date <= zielEnde).map((w) => w.date));
  const saatTage = Math.round((Date.parse(`${zielEnde}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000) + 1;
  if (belegt.size >= saatTage) return false;

  // Erst hier die Datenbankrunde: die Entscheidung oben braucht keine, und
  // eine Reservierung bei JEDEM Seitenaufruf waere ein Schreibzugriff fuer
  // nichts.
  if (!(await beanspruchePlanNeuplanung(userId))) return false;
  try {
    // Ganze Kalenderwochen ab dem Montag dieser Woche mit dem Abstand harter Tage — dieselbe
    // Rechnung wie die Rueckfaelle ohne Zeile (standardplanBis).
    const zuSaeen = (await mitGesundheitsSperren(userId, profile, standardplanBis(profile, today, zielEnde, harteDatenAus(vorhandene), belegt), today))
      .map((t) => ({
        date: t.date,
        day: t.day,
        title: t.title,
        detail: t.detail,
        sessionTyp: t.sessionTyp ?? null,
        // generateWeekPlan traegt die Dauer nur im Fliesstext. Beim Schreiben
        // aufgeloest, damit die Zeile vollstaendig ist — sonst muesste jeder
        // Lesepfad sie erneut aus dem Text raten, und die Wochensummen
        // zaehlten Ruhetage als volle Einheiten.
        durationMin: t.durationMin ?? dauerAusText(t.detail, t.title),
        // R-35: pushbar ist der Regelfall, nicht die Ausnahme. Die
        // Schrittfolge bleibt leer und entsteht erst beim Push aus dem
        // detail-Text — dieselbe Form, die edit_planned_workouts schreibt.
        // Ohne das waere eine gesaete Einheit dauerhaft unpushbar gewesen,
        // waehrend jede vom Coach geplante es ist.
        watchPlan: (() => {
          // Eine Ersatzeinheit (aufs Rad statt Laufen) traegt ihre eigene Sportart.
          const uhrSport = t.watchSport ?? uhrSportFuerStandardplan(profile.sport, t.sessionTyp as SessionTyp | undefined);
          return uhrSport ? { sport: uhrSport, steps: [] } : null;
        })(),
      }));

    if (zuSaeen.length === 0) return false;
    // Die Belegt-Pruefung steht bewusst zweimal: hier auf dem Stand, der schon
    // geladen war, und in saeeStandardZeilen frisch aus der Datenbank. Zwischen
    // beiden liegt der Modell- bzw. Netzwerkweg, auf dem eine Zeile entstanden
    // sein kann.
    const geschrieben = await saeeStandardZeilen(userId, zuSaeen);
    return geschrieben > 0;
  } catch (err) {
    // Eine misslungene Saat darf keine Seite abschiessen: der Rueckfall unten
    // liefert denselben Plan wie vorher, nur eben ohne ids.
    console.error(`saeeStandardplan(${userId}):`, err);
    return false;
  } finally {
    await gibPlanNeuplanungFrei(userId);
  }
}

/**
 * Der Standardplan durch dieselben Sperren wie ein Plan des Coachs (wendePlanAn): gemeldete
 * Beschwerden, zuletzt eine offene Krankheit. Ohne das stand nach dem Saeen ein VO2max im Plan
 * eines krank gemeldeten Athleten, bis das Netz (Planpflege, proaktiver Lauf) ihn holte, und der
 * Athlet bekam eine Meldung ueber eine Aenderung an Einheiten, die er nie gesehen hatte. In der
 * Sichtpruefung vom 23.12.2026 gefunden. Scheitert eine Abfrage, bleibt das Netz dahinter.
 *
 * Das Profil kommt vom Aufrufer: jede Ansicht hat es schon geladen (tests/einmalLaden).
 */
async function mitGesundheitsSperren(userId: string, profile: PhaseProfileFields, tage: readonly PlanDay[], today: string) {
  type SaatTag = Omit<PlanDay, "watchSport" | "durationMin" | "slot"> & NormalisierbarerTag;
  let zeilen: SaatTag[] = tage.map(({ watchSport: _uhr, durationMin, slot, ...t }) => ({
    ...t,
    slot: slot === "am" || slot === "pm" ? slot : "ganztags",
    watchEligible: t.watchEligible ?? false,
    durationMin: durationMin ?? dauerAusText(t.detail, t.title) ?? undefined,
  }));
  if (zeilen.length === 0) return zeilen;
  try {
    const [profil, krankheit] = await Promise.all([
      profile.beschwerden === undefined || profile.secondarySports === undefined
        ? getAthleteProfile(userId)
        : { sport: profile.sport, beschwerden: profile.beschwerden, secondarySports: profile.secondarySports, aufnahme: profile.aufnahme ?? null },
      ladeKrankheitsLage(userId, today),
    ]);
    const sperre = sperreFuer(profil, today);
    const krank = krankheitsFenster(krankheit, today) != null;
    if (sperre.leer && !krank) return zeilen;
    const lage = await sperrLageFuer(userId, profil, today);
    if (!sperre.leer) zeilen = wendeSperreAn(zeilen, sperre, { heute: today, hauptsport: profil.sport, ...lage }).zeilen;
    if (krank) {
      const gemacht = gemachteSlots(zeilen, { heute: today, hauptsport: profil.sport, heuteGemacht: lage.heuteGemacht });
      zeilen = wendeKrankheitAn(zeilen, krankheit, { heute: today, gemacht }).zeilen;
    }
  } catch (err) {
    console.error(`Standardplan ${userId}: Gesundheits-Sperren nicht angewendet:`, err);
  }
  return zeilen;
}

/** Die Tage mit einer harten Zeile (Schwelle, HIT) — fuer den Abstand des Standardplans. */
function harteDatenAus(zeilen: readonly { date: string; sessionTyp: string | null }[]): string[] {
  return zeilen.filter((w) => w.sessionTyp === "hit" || w.sessionTyp === "schwelle").map((w) => w.date);
}

/**
 * Der Standardplan von `von` bis `bis`: ganze Kalenderwochen ab dem Montag der Woche von `von`,
 * jede mit ihrer eigenen Zyklus-Lage, und der Abstand harter Tage ueber die Wochengrenze und zu
 * schon gespeicherten harten Tagen (`vorherHart`, lib/planner.ts standardplanMitAbstand). Tage in
 * `ausser` (schon belegt) fallen vor dem Abstand weg; ihre harten Zeilen stehen in `vorherHart`.
 *
 * EINE Rechnung fuer die Saat und die beiden Rueckfaelle ohne Zeile (getActivePlan, Vorschau in
 * getExtendedPlan): ein Rueckfall liefert denselben Plan wie die Saat, nur ohne ids. Bis zum
 * 16.11.2026 begannen die Fenster am heutigen Tag. Damit bekam eine Entlastungswoche des Zyklus
 * die Reize der Woche davor, und nachdem die Saat auf Kalenderwochen umgestellt war, rechneten
 * die Rueckfaelle noch ab heute ohne Abstand (Pruefer-Befund, tests/standardplanSaat).
 */
function standardplanBis(
  profile: PhaseProfileFields,
  von: string,
  bis: string,
  vorherHart: readonly string[] = [],
  ausser: ReadonlySet<string> = new Set(),
): PlanDay[] {
  const wochen: PlanDay[] = [];
  // Die vereinbarte Blockphase von Rad/MTB: in ihren Wochen das Muster des Blockmodells, ihr
  // Zyklus zaehlt ab ihrem Beginn, und die Blockwoche haelt keinen Abstand (lib/grundmodell.ts).
  const option = blockOptionFuer(profile, von, zyklusLevelFuer(profile, von));
  const blockwoche = new Set<string>();
  for (let start = wochenMontag(von); start <= bis; start = shiftDateStr(start, 7)) {
    // In der Fundamentphase der Plan der Einsteiger (kein Blockzyklus, kein HIT).
    const level = zyklusLevelFuer(profile, start);
    const woche = generateWeekPlan(
      profile.sport,
      level,
      blockZyklusWoche(profile.memberSince, start, profile.sport, option),
      start,
      profile.trainingSkeleton,
      zyklusLage(profile.memberSince, start, level).testwoche,
      // Die Doppeltage gehoeren zur Leistungsklasse (lib/planner.ts, skelettLevel).
      profile.level as Level,
      level !== "einsteiger" && blockmodellAm(profile.sport, start, option),
    );
    if (istBlockwoche(profile.memberSince, start, level, profile.sport, option)) for (const t of woche) blockwoche.add(t.date);
    wochen.push(...woche);
  }
  return standardplanMitAbstand(
    wochen.filter((t) => t.date >= von && t.date <= bis && !ausser.has(t.date)),
    profile.sport,
    vorherHart,
    (datum) => blockwoche.has(datum),
  ).map((t) => ({
    ...t,
    // generateWeekPlan setzt "heute" an den ersten Tag SEINES Fensters — das ist hier der
    // Montag, nicht heute. Der Status kommt deshalb aus dem Datum, wie bei jeder Planzeile.
    status: planStatus(t.date, von),
  }));
}

/**
 * Wirft die Saat weg, weil sich ihre Grundlage geaendert hat.
 *
 * Aufzurufen, wenn Sportart, Level oder Wochenskelett geschrieben wurden. Bis
 * Phase 1 erledigte sich das von selbst — der Standardplan wurde bei jedem
 * Lesen neu gerechnet und war damit automatisch aktuell. Jetzt steht er fest:
 * ohne diesen Aufruf trainiert ein Athlet, der von Laufsport auf Rad wechselt,
 * weiter nach Laufplan, bis irgendwann eine Neuplanung durchkommt.
 *
 * Beim naechsten Lesen wird neu gesaet, solange es keinen Plan des Coachs gibt
 * (Grenze 4 von saeeStandardplan); in einem solchen gibt es ohnehin keine Saat
 * mehr, die verworfen werden koennte. Zeilen vom Coach bleiben unberuehrt —
 * sie sind eine Entscheidung und nicht aus der Sportart abgeleitet.
 */
export async function verwerfeVeralteteSaat(userId: string): Promise<void> {
  try {
    await verwerfeStandardZeilen(userId, todayIsoZurich());
  } catch (err) {
    // Eine misslungene Bereinigung darf das Speichern des Profils nicht
    // kippen: der Athlet hat seine Aenderung gemacht, sie ist gesichert, und
    // die naechste Neuplanung raeumt die Saat ohnehin ab.
    console.error(`verwerfeVeralteteSaat(${userId}):`, err);
  }
}

/**
 * Laedt die Planzeilen — und saet den Standardplan, falls noch keiner steht.
 *
 * Der einzige Ort, an dem gesaet wird. getActivePlan und getExtendedPlan rufen
 * ihn, wenn ihnen kein `preloaded` uebergeben wurde; wer vorlaedt, hat die
 * Entscheidung schon getroffen (die Planungs-Pfade schreiben gleich selbst).
 */
async function ladePlanzeilen(userId: string, profile: PhaseProfileFields, today: string) {
  const zeilen = await getPlannedWorkouts(userId);
  if (await saeeStandardplan(userId, profile, zeilen, today)) {
    return getPlannedWorkouts(userId);
  }
  return zeilen;
}

// preloaded: bereits geladene planned_workouts weiterreichen statt erneut zu
// fragen. In der Planungs-Invocation wurde dieselbe Abfrage sonst dreimal
// hintereinander gestellt (hier, in getExtendedPlan und beim Aufrufer) —
// jedes Mal Netzwerk-Latenz zur Datenbank, in einem Zeitbudget, das ohnehin
// zu knapp war.
export async function getActivePlan(
  userId: string,
  profile: PhaseProfileFields,
  preloaded?: Awaited<ReturnType<typeof getPlannedWorkouts>>,
): Promise<ActivePlan> {
  // Tagesgrenzen in Europe/Zurich, nicht UTC: zwischen Mitternacht und 1 bzw.
  // 2 Uhr Ortszeit war "heute" sonst noch der Vortag — die gestrige Einheit
  // stand als heutige da, und das Modell bekam Datum UND Wochentag von
  // gestern, ausgerechnet die Werte, an denen "nächsten Samstag" hängt.
  const today = todayIsoZurich();
  // ── GENAU BIS ZUM SONNTAG, NICHT SIEBEN TAGE (12.11.2026) ──────────────────
  //
  // Hier stand today + 6: der genaue Teil glitt mit jedem Tag weiter, weil ein
  // naechtlicher Lauf jeden Tag einen Tag ausbaute. Seither plant ein Aufruf eine
  // ganze Kalenderwoche, und genau ist, was er genau geplant hat — bis zum
  // Sonntag dieser Woche, am Sonntagabend nach der Wochenplanung bis zum
  // naechsten (lib/planFenster.ts). Dieselbe Grenze lesen Seite, Coach und Uhr.
  const genauBis = genauBisAm(today, profile.planLastRegeneratedAt);
  const endIso = genauBis;
  const currentPhase = resolveCurrentPhase(profile, today);

  const custom = preloaded ?? (await ladePlanzeilen(userId, profile, today));
  const relevant = custom.filter((w) => w.date >= today && w.date <= endIso);

  if (relevant.length > 0) {
    // Innerhalb eines Tages nach Tagesabschnitt (8.4: morgens vor abends).
    // Ausdruecklich statt auf die stabile Sortierung zu vertrauen: die
    // Reihenfolge traegt hier eine Aussage ("die Prioritaets-Einheit zuerst"),
    // und sie darf nicht daran haengen, in welcher Reihenfolge die Zeilen
    // zufaellig aus der Datenbank kamen.
    const sorted = [...relevant].sort(
      (a, b) => a.date.localeCompare(b.date) || slotReihenfolge(a.slot) - slotReihenfolge(b.slot),
    );
    // Schritte, die nicht zur Zeile gehoeren, zaehlen als keine: die Karte holt dann neue.
    const eigene = sorted.map((w) => (w.watchPlan && fremdeSchritte(w) ? { ...w, watchPlan: { ...w.watchPlan, steps: [] } } : w));
    const plan: PlanDay[] = eigene.map((w) => ({
      date: w.date,
      day: w.day,
      title: w.title,
      // Nur die Ausfuehrung (lib/nurAusfuehrung.ts): auch Zeilen, die vor dem
      // 23.11.2026 mit Begruendungen und Bezuegen auf andere Tage gespeichert
      // wurden, kommen ohne sie an — auf /plan, beim Coach und in der KI-App.
      detail: nurAusfuehrung(w.detail),
      status: planStatus(w.date, today),
      id: w.id,
      watchEligible: w.watchEligible,
      watchStatus: w.watchStatus as PlanDay["watchStatus"],
      watchPushError: w.watchPushError,
      watchSport: w.watchPlan?.sport ?? null,
      // Zur LESEZEIT gerechnet, nicht gespeichert: die Antwort haengt am
      // detail-Text UND an der Struktur, beide koennen sich aendern, und ein
      // gespeicherter Befund waere ab der naechsten Planaenderung veraltet.
      // So gilt die Pruefung ausserdem sofort fuer die Strukturen, die vor
      // ihrer Einfuehrung entstanden sind — darunter die gemeldete vom 19.09.
      // Seit dem 07.11.2026 mit der geplanten Dauer: dieselbe Pruefung der
      // GANZEN Einheit wie vor dem Push (lib/uhr/strukturPruefung.ts), und
      // der Hinweis, wenn auf der Uhr der vereinfachte Ersatz steht.
      uhrStrukturHinweis: uhrHinweis({ detail: w.detail, durationMin: w.durationMin, watchPlan: w.watchPlan }),
      // Der Aufbau zum Lesen (/plan, Handy): dieselbe Schrittfolge, die auf
      // die Uhr geht — Seite und Uhr sagen dasselbe. Zur Lesezeit gerechnet
      // wie der Hinweis darueber, auch ohne Zielwert im Test (lib/uhr/testZiel.ts):
      // eine gespeicherte Struktur traegt ihn, bis sie neu auf die Uhr geht.
      aufbau: w.watchEligible ? baueAufbau(w.watchPlan ? uhrTestOhneZiel(w.watchPlan, w.title).plan : null) : null,
      // Das Intervall-Profil der Tageskarte aus derselben Struktur (lib/intensitaetsProfil.ts).
      profil: w.watchEligible ? intensitaetsProfil(w.watchPlan, w.sessionTyp, w.durationMin) : null,
      pinned: w.pinned,
      // Die Rueckmeldung des Athleten ("abgesagt", "teilweise") gehoert an die
      // Zeile, damit das Band sie am selben Tag zeigen kann.
      outcome: w.outcome,
      outcomeNote: w.outcomeNote,
      // Damit die Auflösung (ladePlanSicht) Saat von Entscheidung
      // unterscheiden kann, ohne die Zeilen ein zweites Mal zu laden.
      herkunft: w.herkunft,
      // Gespeicherter Typ gewinnt; nur fuer Zeilen aus der Zeit vor der Spalte
      // wird er aus Titel und Detail abgeleitet (16.1).
      sessionTyp: istSessionTyp(w.sessionTyp) ? w.sessionTyp : sessionTypAusText(w.title, w.detail),
      // Gespeicherte Dauer gewinnt; fuer Zeilen aus der Zeit vor der Spalte
      // wird sie aus dem Freitext gelesen (dauerAusText).
      durationMin: w.durationMin ?? dauerAusText(w.detail, w.title),
      // Die Arbeitszeit wird NICHT aus dem Text geraten: ohne Zahl ist sie unbekannt (lib/reiz.ts).
      arbeitMin: w.arbeitMin ?? null,
      slot: w.slot,
      // Gesetzte Startzeit gewinnt; sonst wird sie aus dem Freitext gelesen.
      // HIER, in der einen Aufloesung — nicht in den Verbrauchern.
      startTime: startzeitText(w),
    }));
    return {
      plan,
      genauBis,
      // ── isCustom HEISST JETZT ETWAS ANDERES ────────────────────────────────
      //
      // Vorher: "es gibt ueberhaupt Zeilen". Das reichte, solange der
      // Standardplan nie gespeichert wurde — Zeilen konnten nur vom Coach
      // stammen. Seit der Saat (Phase 1) hat JEDER Athlet Zeilen, und die
      // Frage ist eine andere geworden: steht hier eine Entscheidung, oder
      // nur der Rhythmus?
      //
      // Daran haengen unter anderem der "Zurueck zum Standard-Plan"-Knopf,
      // planRefreshNeed und die Herkunftszeile im Coach-Kontext. Wuerde eine
      // Saat als individueller Plan gelten, wuerde der Coach behaupten, der
      // Plan sei fuer den Athleten gemacht — und die Neuplanung bliebe aus.
      isCustom: relevant.some((w) => w.herkunft !== "standard"),
      source: sorted.find((w) => w.herkunft !== "standard")?.note ?? null,
      currentPhase,
      customCoverageUntil: zusammenhaengendGeplantBis(custom, today),
    };
  }

  // ── NOTFALL, NICHT NORMALFALL ─────────────────────────────────────────────
  //
  // Seit Phase 1 wird der Standardplan gesaet, dieser Zweig ist also nur noch
  // fuer die Faelle da, in denen das nicht ging (fuer einen Plan des Coachs
  // siehe gleich darunter): waehrend des Kennenlernens
  // (Sportart steht noch nicht fest), waehrend eine Neuplanung laeuft, oder
  // wenn das Schreiben fehlgeschlagen ist.
  //
  // Er liefert denselben Plan wie die Saat — nur ohne ids. Der Coach kann ihn
  // also nennen, aber nicht anfassen. Genau deshalb ist er der Notfall.
  //
  // Nicht fuer einen Plan des Coachs (24.10.2026): in den kommt keine Saat
  // mehr (saeeStandardplan, Grenze 4), also auch kein gerechneter Rhythmus.
  // Eine leere erste Woche heisst dort, dass Planlauf und Neuaufbau eine
  // Woche lang ausgefallen sind — das steht ehrlich leer da, und die fehlende
  // Abdeckung stoesst den Neuaufbau an (planRefreshNeed).
  if (profile.planPhaseLabel) {
    return { plan: [], genauBis, isCustom: true, source: null, currentPhase, customCoverageUntil: null };
  }
  // Tor der Aufnahme: ohne Rolle oder Zeit gibt es keinen Plan, auch keinen gerechneten. /plan sagt, was fehlt.
  if (!torOffen(profile)) {
    return { plan: [], genauBis, isCustom: false, source: null, currentPhase, customCoverageUntil: null };
  }
  return {
    // `today` MUSS mit: ohne Startdatum nimmt generateWeekPlan die Uhr des
    // Servers (auf Vercel UTC). Zwischen 00:00 und 02:00 Zuerich begann der
    // Fallback-Plan dadurch GESTERN — und das Dashboard sucht die heutige
    // Einheit ueber `plan.find(p => p.date === todayIso)`, haette also gar
    // keine gefunden.
    // R-35: das Skelett geht MIT in den Fallback. Ohne Skelett ist das
    // Ergebnis byte-identisch zu vorher (Frueh-Rueckkehr in generateWeekPlan).
    // Bis zum Sonntag: was danach kommt, rechnet getExtendedPlan als Vorschau-Woche.
    // Dieselbe Rechnung wie die Saat (standardplanBis): Kalenderwochen ab Montag, Abstand
    // harter Tage auch zu den gespeicherten Zeilen.
    plan: (await mitGesundheitsSperren(userId, profile, standardplanBis(profile, today, genauBis, harteDatenAus(custom)), today)) as PlanDay[],
    genauBis,
    isCustom: false,
    source: null,
    currentPhase,
    customCoverageUntil: null,
  };
}

// --- Braucht der Plan eine Auffrischung? ------------------------------------
// Bis jetzt wurde ein Plan AUSSCHLIESSLICH neu erstellt, wenn der Athlet etwas
// tat: Profil speichern, Button druecken, oder der Coach rief im Gespraech ein
// Werkzeug. Passierte nichts davon, blieb derselbe 14-Tage-Plan stehen, lief
// still aus und fiel unbemerkt auf den Formelplan zurueck. Genau das war
// gemeint mit "der Plan soll nicht in Stein gemeisselt sein" - er muss sich
// von selbst weiterentwickeln. Diese Funktion entscheidet, wann.
/**
 * `reason` fuers Log, `athlet` derselbe Grund in einem Satz fuer ihn (lib/planAusloeser.ts).
 * `klein`: der Anlass betrifft eine Woche, nicht den ganzen Plan (reichtUmplanung).
 */
export type PlanRefreshNeed = { needed: boolean; reason: string; athlet?: string; klein?: true };

/**
 * Reicht fuer diesen Anlass die Umplanung der Woche (lib/umplanung.ts)?
 *
 * `sonst` ist dieselbe Pruefung ohne die Anlaesse der Woche: steht auch dort etwas an, gehoert beides in
 * EINEN Neuaufbau. Nach einem gescheiterten Versuch ebenso, denn er kann ein Neuaufbau gewesen sein, und
 * ein Erfolg loescht den Fehler.
 */
export function reichtUmplanung(need: PlanRefreshNeed, sonst: PlanRefreshNeed, profile: Pick<AthleteProfile, "planLastRegenerationError">): boolean {
  return need.needed && need.klein === true && !sonst.needed && !profile.planLastRegenerationError;
}

/**
 * Ab wann ein Plan turnusmaessig komplett neu gebaut wird.
 *
 * Seit dem 12.11.2026 ein NETZ: die Wochenplanung baut jeden Sonntagabend neu
 * (lib/wochenplanung.ts), ein Plan ist also hoechstens eine Woche alt. Greift nur,
 * wenn sie drei Wochen in Folge ausgefallen ist. (Angehoben von 7 auf 21 am
 * 18.08.2026, als ein naechtlicher Lauf den Plan Tag fuer Tag verlaengerte.)
 */
export const PLAN_MAX_AGE_DAYS = 21;
/**
 * Reicht der Plan weniger Tage, wird komplett neu gebaut.
 *
 * Mit der Wochenplanung reicht der Plan im Normalbetrieb nie unter acht Tage
 * (Sonntag vor 18 Uhr: heute und die Vorschau-Woche) — diese Schranke ist das
 * NETZ, wenn die Wochenplanung bis Dienstag 18 Uhr nicht gelungen ist: ab
 * Donnerstag reicht der Plan keine vier Tage mehr, und der Neuaufbau kommt.
 */
export const PLAN_MIN_COVERAGE_DAYS = 4;

/**
 * Mindestabstand zwischen zwei VERSUCHEN, den Turnus-Neuaufbau zu fahren.
 *
 * Sechs Stunden, weil der Pflegelauf dreimal taeglich im Abstand von acht
 * Stunden laeuft — damit bekommt ein Athlet hoechstens einen Anlauf pro Lauf.
 * Braucht es, seit der Erfolgs-Zeitstempel bei einem Fehlschlag NICHT mehr
 * gesetzt wird: sonst bliebe ein scheiterndes Konto dauerhaft "faellig" und
 * wuerde bei jedem Lauf den einen verfuegbaren Platz belegen.
 */
export const PLAN_RETRY_STUNDEN = 6;

/**
 * Laeuft gerade eine Neuplanung — und wenn ja, wie lange schon?
 *
 * Ein Anstoss vermerkt nur den Versuchs-Zeitstempel und leert das Fehlerfeld.
 * Steht danach weder ein Erfolg noch ein Fehler, ist er unterwegs; bleibt er
 * ueber die Batch-Geduld hinaus stehen, ist er nicht zurueckgekommen. Beides
 * ist etwas anderes als "fehlgeschlagen" — und genau das las der Athlet
 * bisher unmittelbar nach dem Klick.
 *
 * Steht hier und nicht in der Seite, weil `Date.now()` im Render einer
 * Komponente unrein ist (der Linter meldet es zu Recht).
 */
export function planVersuchLage(
  profile: Pick<AthleteProfile, "planLastAttemptAt" | "planLastRegeneratedAt"> & { planUmgeplantAm?: Date | null },
  geduldMs: number,
): { laeuftSeitMinuten: number | null; ohneErgebnis: boolean } {
  const versuch = profile.planLastAttemptAt;
  const zuletzt = zuletztGeplantAm(profile);
  const offen = versuch && (!zuletzt || versuch > zuletzt);
  if (!offen) return { laeuftSeitMinuten: null, ohneErgebnis: false };
  const minuten = Math.max(0, Math.floor((Date.now() - versuch!.getTime()) / 60_000));
  return minuten < geduldMs / 60_000
    ? { laeuftSeitMinuten: minuten, ohneErgebnis: false }
    : { laeuftSeitMinuten: null, ohneErgebnis: true };
}

/** R-61: ab dieser Einheitendichte je Woche wird ein Ausfall uebersprungen statt umverteilt. */
export const HOHE_DICHTE_EINHEITEN = 8;

export function planRefreshNeed(
  profile: Pick<AthleteProfile, "coachIntroCompleted" | "planLastRegeneratedAt" | "planLastAttemptAt" | "trainingSkeleton" | "settingsChangedAt"> & {
    /** Die Verfuegbarkeit je Fahrtag (lib/verfuegbarkeit.ts): ein abgesagter Fahrtag ist ein Ausloeser. */
    verfuegbarkeit?: unknown;
    /** Die letzte Umplanung einer Woche (lib/umplanungAblauf.ts). */
    planUmgeplantAm?: Date | null;
    /** Bis wann er trainiert hat, ohne es aufzuzeichnen (lib/wiedereinstieg.ts zuletztTrainiert). */
    fundament?: { ohnePauseBis?: string | null } | null;
  } & AufnahmeProfil,
  customCoverageUntil: string | null,
  today = todayIsoZurich(),
  /**
   * Der Soll-Ist-Abgleich der laufenden Woche (5.5, Punkt 6).
   *
   * Faellt eine Einheit aus, soll die Engine den REST DER WOCHE neu planen,
   * statt den Plan unveraendert stehen zu lassen. Vorher passierte genau das:
   * ein ausgefallener Dienstag blieb ein ausgefallener Dienstag, die
   * Schluesseleinheit verfiel ersatzlos, und das Wochenziel des Zyklus war
   * still aufgegeben — ohne dass jemand es bemerkte.
   */
  adherence?: PlanAdherenceDay[],
  /**
   * Die Wettkaempfe des Athleten. Ohne sie bleibt der Wettkampf-Ausloeser
   * stumm — ein Aufrufer, der sie nicht laedt, bekommt schlicht das bisherige
   * Verhalten.
   */
  races?: { date: string; priority: string; kind?: string | null; createdAt?: Date | null; updatedAt?: Date | null }[],
  /**
   * NFOR-Verdacht nach 12.2 (drei Wochen in Folge mit aktivem Injury-Risk-Flag).
   *
   * Der ganze Block passt nicht mehr zum Athleten: eine vollstaendige Entlastungswoche
   * ist Planung und wartet nicht bis zur naechsten Wochenplanung. Schlaegt die
   * Ueberlastungs-Pruefung nur an ("reduzieren"), baut niemand neu: die Lastpruefung
   * nimmt selbst Umfang heraus (lib/lastpruefungAblauf.ts, seit 25.12.2026).
   */
  nfor?: boolean,
  /** Die letzten Aktivitaeten — nur fuer die Wiedereinstiegs-Erkennung (11). */
  activities?: { date: string }[],
  /**
   * R-61 (16.5.2), dichteabhaengige Verfeinerung zu R-06: ab
   * HOHE_DICHTE_EINHEITEN Einheiten pro Woche wird ein verpasster Einzeltag
   * UEBERSPRUNGEN, nicht umverteilt — "die Woche laeuft normal weiter".
   * Umverteilung wuerde bei dieser Dichte andere Tage ueberladen. Ohne den
   * Wert gilt das bisherige Verhalten (Rebalancing).
   */
  einheitenProWoche?: number,
  /**
   * Die gemeinsamen Termine (Verabredungen) im Planfenster — aus ladePlanSicht
   * (`gemeinsameTermine`). Legt ein Freund eine Verabredung an oder aendert
   * ihren Status, kennt der Plan DIESES Athleten sie noch nicht: der Ausloeser
   * unten holt das bei der naechsten Planpflege nach — und er faengt auch
   * einen gescheiterten Sofort-Anstoss auf.
   */
  termine?: { datum: string; geaendertAm?: Date | null; eingetragen: boolean; mit: string }[],
  /**
   * Das Ende der letzten Abo-Pause (athlete_profiles.abo_pause_bis,
   * lib/aboPause.ts). In der Pause wurde nichts geplant, der Plan stammt von
   * davor — nach dem Ende plant der Coach neu (Entscheid Fynn, 03.11.2026).
   */
  pauseEnde?: Date | null,
  /**
   * R-85: die MX-Rennserien (getRennserien, durch wirksameRennserien). Eine neue oder
   * geaenderte Serie, die noch laeuft oder kommt, ist ein Ausloeser wie ein Lager — so holt
   * die Planpflege einen verworfenen oder gescheiterten Sofort-Anstoss nach.
   */
  rennserien?: readonly { name: string; bis: string; geaendertAm?: Date | null }[],
  /**
   * Wann sich zuletzt geaendert hat, was eine gemeldete Beschwerde sperrt
   * (lib/beschwerden.ts beschwerdenGeaendertAm). Das Werkzeug stoesst den Neuaufbau
   * selbst an; hier holt die Planpflege einen verworfenen oder gescheiterten Anstoss
   * nach — und den Fall, dass die Beschwerde ausserhalb einer Anfrage gesetzt wurde.
   */
  beschwerdenGeaendert?: Date | null,
  /**
   * Wann er sich nach einer Krankheit selbst freigegeben hat (lib/krankheit.ts freigegebenAm).
   * Ab dann laeuft der gestufte Wiedereinstieg, und der alte Plan passt nicht dazu. Auch hier
   * nur das Netz: log_health_metric stoesst den Neuaufbau selbst an.
   */
  freigegebenAm?: Date | null,
): PlanRefreshNeed {
  if (!profile.coachIntroCompleted) return { needed: false, reason: "Kennenlernphase noch nicht abgeschlossen" };
  if (!torOffen(profile)) return { needed: false, reason: "Aufnahme unvollständig: vor dem ersten Plan fehlt noch eine Angabe" };

  if (!customCoverageUntil) {
    return { needed: true, reason: "Es existiert noch kein vom Coach erstellter Plan" };
  }

  // R-35: ein neu vereinbartes Wochenskelett muss sich SOFORT im Plan zeigen —
  // sonst sagt der Coach "notiert" und der Athlet sieht tagelang die alte
  // Struktur. Bewusst VOR den Turnus-Gruenden und NICHT unter der
  // 20-Stunden-Sperre: der plan-review-Cron erneuert nur EINEN Plan pro Lauf
  // (siehe MAX_REGENERATIONS_PER_RUN), und dieser Grund soll dabei gewinnen.
  if (
    profile.trainingSkeleton?.gesetztAm &&
    (!profile.planLastRegeneratedAt ||
      Date.parse(profile.trainingSkeleton.gesetztAm) > profile.planLastRegeneratedAt.getTime())
  ) {
    return { needed: true, reason: "Wochenskelett wurde geändert, der Plan folgt ihm noch nicht", athlet: "Deine Wochenstruktur hat sich geändert, der Plan folgt ihr jetzt." };
  }

  // ── EREIGNISSE, DIE DEN GANZEN BLOCK ENTWERTEN ──────────────────────────
  //
  // Hier steht der Unterschied zwischen "der Plan ist ALT" und "der Plan ist
  // FALSCH". Alt reicht die Wochenplanung am Sonntagabend aus (lib/wochenplanung.ts).
  // Falsch wird er, wenn sich die Grundlage aendert, auf der die ganze Struktur
  // beruht — dann wartet der Neuaufbau nicht bis Sonntag.
  //
  // Beide Pruefungen brauchen einen Zeitstempel, den es bis zum 18.08.2026
  // nicht gab (races.created_at/updated_at, athlete_profiles.
  // settings_changed_at). Ohne ihn liesse sich "seit der letzten Planung
  // dazugekommen" prinzipiell nicht feststellen.
  const seitLetzterPlanung = (t: Date | null | undefined): boolean =>
    Boolean(t) && (!profile.planLastRegeneratedAt || t!.getTime() > profile.planLastRegeneratedAt.getTime());
  // Beschwerde, abgesagter Fahrtag, Verabredung und Ausfall betreffen eine Woche (`klein`): fuer sie zaehlt
  // auch die Umplanung (lib/umplanungAblauf.ts). Alles andere wartet auf den Neuaufbau.
  const zuletztGeplant = zuletztGeplantAm(profile);
  const seitUmplanung = (t: Date | null | undefined): boolean => Boolean(t) && (!zuletztGeplant || t!.getTime() > zuletztGeplant.getTime());

  // Die Abo-Pause ist vorbei: waehrend der Pause wurde nichts geplant, der Plan
  // beruht auf dem Stand von davor. Einmal — sobald nach dem
  // Ende neu geplant wurde, ist der Fall erledigt. Gemessen an der Mittagszeit
  // von `today` wie die Sperren unten: eine Pause, die um Mitternacht endet,
  // zaehlt im ersten Lauf danach, eine laufende nie.
  if (pauseEnde && pauseEnde.getTime() <= new Date(`${today}T12:00:00Z`).getTime() && seitLetzterPlanung(pauseEnde)) {
    return { needed: true, reason: "Abo-Pause vorbei — der Coach plant neu, statt den Plan von vor der Pause weiterzuführen", athlet: "Deine Pause ist vorbei, darum habe ich neu geplant." };
  }

  // 12.2 — NFOR. Sticht das Turnus-Intervall wie die Ueberlastung, mit
  // derselben 20-Stunden-Sperre gegen mehrfache Neuplanung am selben Tag.
  // ── DIE SPERREN DROSSELN VERSUCHE, NICHT ERFOLGE ────────────────────────
  //
  // Hier stand planLastRegeneratedAt. Der Zweck dieser Sperren ist aber, nicht
  // mehrmals taeglich eine BEZAHLTE Neuplanung anzustossen — und ein
  // gescheiterter Versuch kostet dasselbe wie ein gelungener. Seit der Anker
  // nur noch bei Erfolg gesetzt wird, waere er hier zudem die falsche Groesse:
  // ein dauerhaft scheiterndes Konto haette eine unendlich alte Sperre und
  // wuerde bei jedem Lauf erneut versuchen.
  const letzterVersuch = profile.planLastAttemptAt ?? profile.planLastRegeneratedAt;
  const stundenSeitLetzter = letzterVersuch
    ? (new Date(`${today}T12:00:00Z`).getTime() - letzterVersuch.getTime()) / 3_600_000
    : Infinity;
  if (nfor && stundenSeitLetzter >= 20) {
    return { needed: true, reason: "NFOR-Verdacht (drei Wochen in Folge auffällig) — der Block braucht eine echte Entlastungswoche", athlet: "Drei Wochen in Folge waren deine Werte auffällig, darum plane ich jetzt Entlastung ein." };
  }

  // Eine gemeldete Beschwerde ist neu oder hat ihre Stufe gewechselt (Pause, nur
  // locker, vorbei). Die gesperrten Zeilen ersetzt der Code sofort (lib/beschwerdenAblauf.ts);
  // WIE die Wochen ohne die Sportart aussehen, plant der Coach — und zwar jetzt, nicht
  // erst am Sonntag. Dieselbe Wiederhol-Sperre wie bei der Verabredung: ein Neuaufbau,
  // der seit der Aenderung schon gescheitert ist, wird nicht bei jedem Lauf neu bezahlt.
  if (beschwerdenGeaendert && seitUmplanung(beschwerdenGeaendert)) {
    const versuchtSeither = Boolean(profile.planLastAttemptAt && profile.planLastAttemptAt.getTime() > beschwerdenGeaendert.getTime());
    if (!versuchtSeither || stundenSeitLetzter >= PLAN_RETRY_STUNDEN) {
      return { needed: true, klein: true, reason: "Gemeldete Beschwerde ist neu oder hat sich geändert — der Plan muss ihr folgen", athlet: "Bei deiner gemeldeten Beschwerde hat sich etwas geändert, der Plan folgt ihr." };
    }
  }

  if (freigegebenAm && seitLetzterPlanung(freigegebenAm)) {
    const versuchtSeither = Boolean(profile.planLastAttemptAt && profile.planLastAttemptAt.getTime() > freigegebenAm.getTime());
    if (!versuchtSeither || stundenSeitLetzter >= PLAN_RETRY_STUNDEN) {
      return { needed: true, reason: "Nach der Krankheit freigegeben — der Plan braucht den gestuften Wiedereinstieg", athlet: "Du bist wieder gesund, darum steht jetzt der gestufte Wiedereinstieg im Plan." };
    }
  }

  // Ein abgesagter Fahrtag (lib/verfuegbarkeit.ts): die Antwort auf die Rueckfrage und das
  // Werkzeug stossen den Neuaufbau selbst an; hier holt die Planpflege einen verworfenen oder
  // gescheiterten Anstoss nach. Dieselbe Wiederhol-Sperre wie bei der Beschwerde.
  const fahrtagAbgesagt = verfuegbarkeitGeaendertAm(profile.verfuegbarkeit, today);
  if (fahrtagAbgesagt && seitUmplanung(fahrtagAbgesagt)) {
    const versuchtSeither = Boolean(profile.planLastAttemptAt && profile.planLastAttemptAt.getTime() > fahrtagAbgesagt.getTime());
    if (!versuchtSeither || stundenSeitLetzter >= PLAN_RETRY_STUNDEN) {
      return { needed: true, klein: true, reason: "Ein Fahrtag ist abgesagt — der Plan muss ihn umlegen", athlet: "Ein Fahrtag fällt aus, darum habe ich die Woche umgestellt." };
    }
  }

  // Abschnitt 11 — Wiedereinstieg. Ein Plan, der vor der Pause entstanden ist,
  // steigt mit dem Umfang von davor wieder ein; das Dokument verlangt 60 % und
  // einen stufenweisen Aufbau. Bewusst nur EINMAL nach der Pause: sobald
  // wieder trainiert wird, ist die Luecke geschlossen und der Fall vorbei.
  if (activities && activities.length > 0) {
    const letzte = zuletztTrainiert(activities.map((a) => a.date).sort().pop()!, profile.fundament?.ohnePauseBis);
    const pauseTage = daysBetweenIso(letzte, today);
    const geplantNachPause = geplantAbTag(profile.planLastRegeneratedAt, shiftIsoDate(letzte, 7));
    if (pauseTage >= 7 && !geplantNachPause) {
      return { needed: true, reason: `${pauseTage} Tage kein Training — Wiedereinstieg nach Abschnitt 11 statt Weiterlaufen des alten Umfangs`, athlet: `Seit ${pauseTage} Tagen ist kein Training aufgezeichnet, darum steigst du mit weniger Umfang wieder ein.` };
    }
  }

  // Sportart, Level, Zweitsportarten, Wochenbudget, Saisonziel oder Fundamentphase geaendert. Die Phase
  // beginnt und endet auch ohne ihn (lib/fundamentPflege.ts): der Satz sagt nie, ER habe etwas geaendert.
  if (seitLetzterPlanung(profile.settingsChangedAt)) {
    return { needed: true, reason: "Grundeinstellungen geändert (Sportart, Level oder Ziel) — der Plan beruht noch auf den alten", athlet: GRUNDLAGE_GEAENDERT };
  }

  // Ein neuer oder verschobener Wettkampf. Nur A und B sowie Trainingslager:
  // ein C-Rennen wird mitgenommen, ohne den Block umzuwerfen (10.2), und der
  // Taper haengt an A/B. Vergangene Termine zaehlen nicht.
  const relevant = (races ?? []).filter(
    (r) => r.date >= today && (r.priority === "A" || r.priority === "B" || r.kind === "trainingslager"),
  );
  const neuerTermin = relevant.find((r) => seitLetzterPlanung(r.updatedAt ?? r.createdAt));
  if (neuerTermin) {
    const was = neuerTermin.kind === "trainingslager" ? "Trainingslager" : `${neuerTermin.priority}-Wettkampf`;
    return { needed: true, reason: `${was} am ${neuerTermin.date} ist neu oder wurde verschoben — Aufbau und Taper müssen darauf zeigen`, athlet: `Dein ${was} am ${datumKurz(neuerTermin.date)} ist neu oder verschoben, darum habe ich den Aufbau angepasst.` };
  }
  const neueSerie = (rennserien ?? []).find((s) => s.bis >= today && seitLetzterPlanung(s.geaendertAm ?? null));
  if (neueSerie) {
    return { needed: true, reason: `Rennserie "${neueSerie.name}" ist neu oder wurde geändert — die Wochen der Serie folgen ihrem eigenen Rhythmus`, athlet: `Die Rennserie «${neueSerie.name}» ist neu oder geändert, darum habe ich die Wochen angepasst.` };
  }

  // Eine neue oder geaenderte Verabredung im Planfenster (Trainingspartner).
  // Nur bis zum Planende: dahinter plant die Wochenplanung sie ohnehin ein.
  // Hat die Planung es seit der Aenderung schon versucht (und ist
  // gescheitert — sonst laege der Anker danach), wartet der naechste Versuch
  // die Wiederhol-Sperre ab, damit ein dauerhaft scheiternder Neuaufbau nicht
  // dreimal taeglich bezahlt wird.
  // Und nur, wenn der Tag schon bei der Aenderung im Planfenster lag (dann hat
  // planeBeideNeu angestossen): was spaeter ins Fenster kommt, plant die
  // Wochenplanung ein — ein Neuaufbau deswegen waere doppelt bezahlt (Review 23.09.2026).
  const neueVerabredung = (termine ?? []).find(
    (t) =>
      t.eingetragen &&
      t.datum >= today &&
      t.datum <= customCoverageUntil &&
      seitUmplanung(t.geaendertAm) &&
      galtImPlanfenster(t.datum, zurichDayKey(t.geaendertAm!), PLAN_TAGE),
  );
  if (neueVerabredung) {
    const versuchtSeither = Boolean(
      profile.planLastAttemptAt && neueVerabredung.geaendertAm && profile.planLastAttemptAt.getTime() > neueVerabredung.geaendertAm.getTime(),
    );
    if (!versuchtSeither || stundenSeitLetzter >= PLAN_RETRY_STUNDEN) {
      return {
        needed: true,
        klein: true,
        reason: `Gemeinsame Einheit mit ${neueVerabredung.mit} am ${neueVerabredung.datum} ist neu oder geändert — die eigene Einheit muss darauf eingeplant werden`,
        athlet: `Die gemeinsame Einheit mit ${neueVerabredung.mit} am ${datumKurz(neueVerabredung.datum)} ist neu oder geändert, darum habe ich deine Woche darauf abgestimmt.`,
      };
    }
  }

  // 5.5 Punkt 6 — Rebalancing nach einem Ausfall. Bewusst NUR in der laufenden
  // Woche: das Dokument spricht davon, den "Rest der Woche" neu zu planen, und
  // eine Einheit, die vor zehn Tagen ausgefallen ist, laesst sich nicht mehr
  // nachholen. Die 20-Stunden-Sperre verhindert, dass derselbe Ausfall mehrmals
  // taeglich eine (bezahlte) Neuplanung ausloest.
  const hoursSinceLast = stundenSeitLetzter;
  const hoheDichte = einheitenProWoche != null && einheitenProWoche >= HOHE_DICHTE_EINHEITEN;
  if (adherence && hoursSinceLast >= 20 && !hoheDichte) {
    const wochenStart = shiftIsoDate(today, -6);
    // Eine Einheit ohne Aufzeichnung ist kein Ausfall: die Uhr hat vielleicht noch
    // nicht synchronisiert, oder er trainiert ohne Uhr (seit 15.11.2026, ohneAufzeichnung).
    // Sagt er, dass sie ausgefallen ist, steht das als Urteil an der Zeile.
    const ausgefallen = adherence.filter(
      (a) => a.date >= wochenStart && a.date < today && ((a.outcome === "ausgefallen" && !a.ohneAufzeichnung) || a.outcome === "teilweise"),
    );
    // NUR Ausfaelle, die bei der letzten Neuplanung noch nicht bekannt waren.
    //
    // WARUM: die 20-Stunden-Sperre begrenzt nur, wie oft am selben TAG neu
    // geplant wird — sie merkt sich nicht, ob dieser Ausfall schon eingeplant
    // wurde. Ein einziger verpasster Dienstag loeste dadurch an bis zu sechs
    // aufeinanderfolgenden Tagen je eine Neuplanung aus, solange er im
    // 6-Tage-Fenster lag. Bei ~$0.10 je Plan-Lauf ist das der teuerste
    // Einzelposten im System, und die zweite bis sechste Planung aendert
    // nichts mehr: der Ausfall ist beim ersten Mal umverteilt worden.
    //
    // Der Stichtag kommt ohne neue Spalte aus: ein Ausfall vom Tag D ist
    // fruehestens ab D+1 ueberhaupt erkennbar (getPlanAdherence wertet nur
    // vergangene Tage, a.date < today). Liegt die letzte Planung danach
    // (auch die einer Woche), hat sie ihn gesehen.
    const neu = ausgefallen.filter((a) => !geplantAbTag(zuletztGeplant, shiftIsoDate(a.date, 1)));
    if (neu.length > 0) {
      const wann = neu.map((a) => a.day).join(", ");
      return {
        needed: true,
        klein: true,
        reason: `Einheit ausgefallen (${wann}) — Rest der Woche neu verteilen statt ersatzlos verfallen lassen`,
        athlet: `Eine Einheit ist ausgefallen oder kürzer geworden (${wann}), darum habe ich den Rest der Woche neu verteilt.`,
      };
    }
  }

  const daysLeft = daysBetweenIso(today, customCoverageUntil);
  if (daysLeft < PLAN_MIN_COVERAGE_DAYS) {
    const tage = Math.max(0, daysLeft);
    return { needed: true, reason: `Plan reicht nur noch ${tage} ${tage === 1 ? "Tag" : "Tage"} (bis ${customCoverageUntil})` };
  }

  const last = profile.planLastRegeneratedAt;
  if (!last) return { needed: true, reason: "Plan wurde noch nie erfolgreich neu erstellt" };
  const ageDays = Math.floor((new Date(`${today}T12:00:00Z`).getTime() - last.getTime()) / 86_400_000);
  if (ageDays >= PLAN_MAX_AGE_DAYS) {
    // Das ALTER haengt am Erfolg, die WIEDERHOLUNG am Versuch. Ohne diese
    // Sperre wuerde ein dauerhaft scheiternder Neuaufbau bei jedem der drei
    // taeglichen Laeufe erneut anlaufen und dabei jedes Mal den einen
    // verfuegbaren Platz belegen.
    if (stundenSeitLetzter < PLAN_RETRY_STUNDEN) {
      return {
        needed: false,
        reason: `Plan ist ${ageDays} Tage alt, aber der letzte Versuch liegt erst ${Math.round(stundenSeitLetzter)} h zurück`,
      };
    }
    return { needed: true, reason: `Letzte Aktualisierung ist ${ageDays} Tage her` };
  }

  return { needed: false, reason: `Aktuell (vor ${ageDays} Tagen aktualisiert, reicht noch ${daysLeft} Tage)` };
}

const datumKurz = (iso: string): string => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

function daysBetweenIso(fromIso: string, toIso: string): number {
  return Math.round(
    (new Date(`${toIso}T00:00:00Z`).getTime() - new Date(`${fromIso}T00:00:00Z`).getTime()) / 86_400_000,
  );
}

// --- Soll-Ist-Abgleich ------------------------------------------------------
// Wurde das, was geplant war, tatsaechlich gemacht? Bewusst zur LESEZEIT aus
// den Aktivitaeten abgeleitet und NICHT als zweiter Status in die Tabelle
// geschrieben: ein gespeicherter Haken muesste laufend nachgefuehrt werden und
// wuerde bei jedem verspaeteten Sync falsch stehen. Die Aktivitaeten sind die
// einzige Wahrheit darueber, was passiert ist.
export type PlanAdherenceDay = {
  date: string;
  day: string;
  planned: string;
  // "trotzdem trainiert" ist der Fall, der beim Testen aufgefallen ist: fuer
  // einen Ruhetag lag eine Aktivitaet vor. Als "gemacht" zu zeigen waere
  // irrefuehrend gewesen (geplant war ja Ruhe) - und genau dieses Muster ist
  // fuer die Ueberlastungs-Frage das interessanteste von allen.
  // "teilweise" gibt es nur als ausdrueckliche Rueckmeldung des Athleten
  // ("nach 20 Minuten abgebrochen") - ableiten laesst sich das nicht.
  outcome: "gemacht" | "ausgefallen" | "ruhetag" | "trotzdem trainiert" | "teilweise";
  actual: string | null;
  // Der Grund, den der Athlet genannt hat (krank, keine Zeit, abgebrochen).
  // Nur gesetzt, wenn er sich ausdruecklich zurueckgemeldet hat.
  note?: string | null;
  /**
   * "ausgefallen" ist hier nur ABGELEITET: zu der Einheit kam keine Aufzeichnung an,
   * und der Athlet hat nichts dazu gesagt. Das ist nicht dasselbe wie ausgefallen —
   * die Uhr hat vielleicht noch nicht synchronisiert, oder er trainiert ohne Geraet.
   * Am 11.–13.11.2026 hielt der Coach einem Athleten ohne Uhr viermal "ausgefallene"
   * Einheiten vor, die er gelaufen war; bei zwei anderen stellte er deswegen den Plan um.
   * Wer dem Athleten etwas sagt, unterscheidet (lib/coach.ts, lib/engines/decision.ts).
   */
  ohneAufzeichnung?: boolean;
  /** Die Planzeile dahinter, nur fuer die letzten Tage (MASSSTAB_TAGE): woran die Einheit gemessen wird (lib/auswertung.ts). */
  einheit?: PlanDay & SollZeile;
  /** Die geplanten Minuten, null ohne feste Dauer; fehlt bei Ruhetag und Standardplan (lib/grosserTag.ts). */
  geplanteMin?: number | null;
};

/** Der Plan im Kontext beginnt heute. Was gestern und vorgestern dran war, kommt von hier. */
const MASSSTAB_TAGE = 2;

// Exportiert, weil das Dashboard dieselbe Frage stellt. Vorher stand dort eine
// abgeschriebene Fassung ohne "regeneration ohne" — an einem Tag mit diesem
// Titel sagte das Dashboard "kein Ruhetag" und der Rueckblick "Ruhetag,
// trotzdem trainiert".
export const REST_TITLE = /ruhetag|ruhe|pause|regeneration ohne|frei\b/i;

/**
 * Ordnet die Aktivitaeten eines Tages den geplanten Einheiten zu (8.4).
 *
 * Bei EINER geplanten Einheit bekommt sie alles — das ist der bisherige und
 * bei Weitem haeufigste Fall, und er bleibt unveraendert.
 *
 * Bei ZWEI Einheiten (AM/PM) wird nach der STARTZEIT getrennt, wo sie vorliegt:
 * vor 12 Uhr zaehlt zur Morgen-, ab 12 Uhr zur Abendeinheit. Liegt keine
 * Startzeit vor (nicht jede Quelle liefert eine), wird NICHT geraten — dann
 * bekommen beide Einheiten dieselbe Liste, und die Auswertung unten macht
 * daraus ehrlich "teilweise" statt zwei Mal "gemacht".
 */
function ordneZu<A extends { startZeit?: string | null }>(
  geplantAmTag: { slot?: string | null }[],
  done: A[],
  slot: string | null | undefined,
): { eigene: A[]; zuordnungSicher: boolean } {
  if (geplantAmTag.length < 2 || slot === "ganztags" || !slot) {
    return { eigene: done, zuordnungSicher: true };
  }
  const mitZeit = done.map((a) => stundeAus(a.startZeit));
  if (mitZeit.some((s) => s == null) || done.length === 0) {
    return { eigene: done, zuordnungSicher: false };
  }
  return {
    eigene: done.filter((_, i) => (slot === "am" ? (mitZeit[i] as number) < 12 : (mitZeit[i] as number) >= 12)),
    zuordnungSicher: true,
  };
}

/**
 * Die Stunde aus einer Ortszeit-Zeichenkette — ohne new Date().
 *
 * ── WARUM NICHT new Date(...).getHours() ───────────────────────────────────
 *
 * Hier stand `new Date(a.startZeit).getHours()`, und das ist von der Zeitzone
 * des SERVERS abhaengig. Die beiden Quellen schreiben ihre Ortszeit naemlich
 * unterschiedlich:
 *
 *   Garmin: "2026-08-30T08:28:54.0"   (ohne Zonenangabe -> als Serverzeit gedeutet)
 *   Strava: "2026-08-30T08:28:54Z"    (mit Z -> als UTC gedeutet)
 *
 * Auf Vercel laeuft der Server in UTC, dort liefern beide zufaellig 8. Auf
 * einem Entwicklungsrechner in Zuerich liefert der eine 8 und der andere 10 —
 * dieselbe Einheit landet also je nach Quelle vormittags oder nachmittags.
 * Ein Fehler, der in Produktion nicht auftritt und im Test zuschlaegt, ist
 * die unangenehmste Sorte.
 *
 * Beide Formate MEINEN dieselbe Wanduhrzeit, und die steht in beiden an
 * derselben Stelle der Zeichenkette. Also wird sie dort gelesen.
 */
export function stundeAus(wert: string | null | undefined): number | null {
  if (!wert) return null;
  const treffer = /^\d{4}-\d{2}-\d{2}[T ](\d{2}):/.exec(wert);
  if (!treffer) return null;
  const stunde = Number(treffer[1]);
  return stunde >= 0 && stunde <= 23 ? stunde : null;
}

export function comparePlanToActual(
  pastPlanned: {
    date: string;
    day: string;
    title: string;
    slot?: string | null;
    outcome?: string | null;
    outcomeNote?: string | null;
    /** Sportart der Uhr (watchPlan.sport) und Session-Typ — fuer die Sportart-Zuordnung. */
    watchSport?: string | null;
    sessionTyp?: string | null;
  }[],
  activities: {
    date: string;
    title: string;
    distanceKm: number;
    durationMin: number;
    /** ISO-Zeitstempel, falls die Quelle einen liefert (Garmin: garminDetail.startZeit). */
    startZeit?: string | null;
    /** Typ der Quelle ("cycling", "Rad", "strength_training", …). */
    type?: string | null;
  }[],
): PlanAdherenceDay[] {
  const byDate = new Map<string, typeof activities>();
  for (const a of activities) {
    // EINE KURZAUFZEICHNUNG ERFUELLT KEINE EINHEIT. Wer die Einheit auf der Uhr
    // startet, nach zwei Minuten abbricht und neu beginnt, hinterlaesst zwei
    // Zeilen: den Stummel mit dem Titel der geplanten Einheit und die echte
    // Aufzeichnung mit einem allgemeinen Namen. Der Stummel galt als "gemacht",
    // die echte Einheit stand daneben als eigene, ungeplante Fahrt.
    if (a.durationMin < KURZAUFZEICHNUNG_MIN) continue;
    const list = byDate.get(a.date) ?? [];
    list.push(a);
    byDate.set(a.date, list);
  }
  const geplantProTag = new Map<string, typeof pastPlanned>();
  for (const p of pastPlanned) {
    const list = geplantProTag.get(p.date) ?? [];
    list.push(p);
    geplantProTag.set(p.date, list);
  }

  // Sportart je Seite (lib/sportFamilie.ts). Ein Ruhetag oder eine
  // Einheit ohne erkennbare Sportart hat null und passt zu allem — die
  // bisherige Zuordnung bleibt dort unveraendert.
  const familiePlan = (q: (typeof pastPlanned)[number]) =>
    sportDerEinheit(q.title, watchSportHinweis(q.watchSport), q.sessionTyp === "kraft" ? "kraft" : null);
  // Stravas generischer Typ "Workout" landet als "Kraft" in der Datenbank
  // (lib/strava.ts TYPE_MAP) — auch fuer eine MX-Moto oder eine Ausfahrt,
  // die jemand so hochgeladen hat. Traegt eine "Kraft"-Zeile Kilometer, ist
  // der Typ nicht belastbar; dann entscheidet nur der Titel.
  const familieAkt = (a: (typeof activities)[number]) =>
    sportDerEinheit(a.title, a.distanceKm > 2 && /^kraft$/i.test(a.type ?? "") ? null : a.type);

  return pastPlanned.map((p) => {
    // ── SPORTART ZUERST ─────────────────────────────────────────────────────
    // Vorher zaehlte irgendeine Bewegung am Tag als "geplante Einheit
    // gemacht": eine Radfahrt am Morgen erfuellte das Krafttraining am Abend,
    // und das Dashboard sagte "Alles gemacht heute". Jetzt kommen nur
    // Aktivitaeten in Frage, deren Sportart zur Einheit passt — und beim
    // Zaehlen der geplanten Einheiten desselben Tages nur die, die dieselbe
    // Aktivitaet ueberhaupt beanspruchen koennten. Sonst meldete ein Tag
    // "Rad vormittags + Kraft abends" mit EINER Radfahrt weiterhin "teilweise"
    // fuer beide, obwohl die Sportart die Zuordnung laengst entschieden hat.
    const fp = familiePlan(p);
    const tag = geplantProTag.get(p.date) ?? [p];
    // ── DEHNEN NIMMT DEM TRAINING NICHTS WEG ────────────────────────────────
    // Eine Dehneinheit hat keine Sportart und passt deshalb zu allem. Am 26.12.2026 stand die Kraft
    // am Morgen und das Stretching am Abend im Plan, trainiert wurde um 13:10 — und die Aufzeichnung
    // galt als Stretching, die Kraft als offen. Nennt eine Aufzeichnung die Sportart der
    // Trainingseinheit, gehoert sie ihr, egal um welche Zeit. Unter mehreren Trainingseinheiten
    // entscheidet weiter die Startzeit, und ohne Tageshaelfte bleibt alles wie bisher.
    const halbtag = p.slot === "am" || p.slot === "pm";
    const nenntSportart = (q: (typeof pastPlanned)[number], a: (typeof activities)[number]) => {
      const f = familiePlan(q);
      return !istLastfreiTitel(q.title) && f != null && f !== "sonst" && f === familieAkt(a);
    };
    // Eine Runde Golf ersetzt keine Einheit (R-161): sie erfuellt nur eine geplante Runde, und ein
    // Ruhetag mit Golf bleibt ein Ruhetag.
    const passend = (byDate.get(p.date) ?? []).filter(
      (a) =>
        (!istGolf(a) || istGolf({ title: p.title })) &&
        passtZurEinheit(fp, familieAkt(a)) &&
        !(halbtag && istLastfreiTitel(p.title) && tag.some((q) => nenntSportart(q, a))),
    );
    // Am Renntag ist das Einlaufen noch nicht das Rennen (R-155).
    const amTag = passend.every((a) => nurDrumherum(p, a)) ? [] : passend;
    const eindeutig = halbtag && tag.some((q) => istLastfreiTitel(q.title)) ? amTag.filter((a) => nenntSportart(p, a)) : [];
    const geplantAmTag = tag.filter(
      (q) => q === p || (passtZurEinheit(familiePlan(q), fp) && !(eindeutig.length > 0 && istLastfreiTitel(q.title))),
    );
    const { eigene, zuordnungSicher } = ordneZu(geplantAmTag, eindeutig.length > 0 ? eindeutig : amTag, p.slot);
    const done = eigene;
    const wasRestDay = REST_TITLE.test(p.title);

    // Eine ausdrückliche Rückmeldung des Athleten (über 'mark' in
    // lib/planEditTool.ts) schlägt die Ableitung. Die matcht nämlich nur über
    // das Datum: irgendeine Bewegung an dem Tag zählte bisher automatisch als
    // "geplante Einheit gemacht" — auch 20 Minuten Ausrollen statt des
    // geplanten 25-km-Longruns, und niemand konnte das korrigieren.
    if (p.outcome) {
      const gemessen = done
        .map((a) => `${a.title}${a.distanceKm > 0 ? ` ${a.distanceKm} km` : ""}, ${a.durationMin} Min`)
        .join(" + ");
      // "erledigt" ist dasselbe wie das abgeleitete "gemacht" — nicht zwei
      // Namen fuer denselben Zustand durch die UI schleppen.
      const outcome: PlanAdherenceDay["outcome"] =
        p.outcome === "erledigt" ? "gemacht" : p.outcome === "teilweise" ? "teilweise" : "ausgefallen";
      return {
        date: p.date,
        day: p.day,
        planned: p.title,
        outcome,
        actual: gemessen || null,
        note: p.outcomeNote ?? null,
      };
    }

    if (done.length > 0) {
      // 8.4: zwei geplante Einheiten, aber die Aktivitaeten lassen sich nicht
      // sauber zuordnen (keine Startzeiten). Beide als "gemacht" zu zaehlen
      // waere eine Behauptung — sind es weniger Aktivitaeten als geplante
      // Einheiten, ist mindestens eine ausgefallen, und WELCHE wissen wir
      // nicht. "teilweise" sagt genau das, und der Athlet kann es mit 'mark'
      // pro Slot richtigstellen.
      const unklar = !zuordnungSicher && geplantAmTag.length > done.length;
      return {
        date: p.date,
        day: p.day,
        planned: p.title,
        outcome: wasRestDay
          ? ("trotzdem trainiert" as const)
          : unklar
            ? ("teilweise" as const)
            : ("gemacht" as const),
        actual:
          done
            .map((a) => `${a.title}${a.distanceKm > 0 ? ` ${a.distanceKm} km` : ""}, ${a.durationMin} Min`)
            .join(" + ") +
          (unklar
            ? ` — an dem Tag waren ${geplantAmTag.length} Einheiten geplant und ${done.length} aufgezeichnet; ohne Startzeit ist nicht zuzuordnen, welche gemacht wurde.`
            : ""),
      };
    }
    return {
      date: p.date,
      day: p.day,
      planned: p.title,
      outcome: wasRestDay ? ("ruhetag" as const) : ("ausgefallen" as const),
      actual: null,
      ...(wasRestDay ? {} : { ohneAufzeichnung: true }),
    };
  });
}

/**
 * Wie weit ein Termin den laufenden Plan betreffen kann: die naechsten 14 Tage.
 *
 * Bis zum 12.11.2026 war das die Laenge jedes Plans. Seither plant ein Neuaufbau
 * in Kalenderwochen (lib/planFenster.ts): genau bis Sonntag und eine Woche
 * Vorschau, je nach Wochentag 8 bis 15 Tage. Die Laenge eines Plans kommt von
 * dort (fensterLaenge). Diese Zahl bleibt die Schwelle der Trainingspartner
 * (planeBeideNeu, planRefreshNeed): eine Verabredung in den naechsten 14 Tagen
 * stoesst die Neuplanung an — liegt sie hinter dem Fenster, plant die
 * Wochenplanung sie am Sonntagabend ein.
 */
export const PLAN_TAGE = 14;


// Rueckblickfenster fuer den Soll-Ist-Vergleich. 14 Tage, damit ein Muster
// sichtbar wird ("dritte Woche in Folge faellt der Longrun aus") und nicht nur
// ein Einzelfall.
export const ADHERENCE_DAYS = 14;

/**
 * So lange bleiben vergangene Planzeilen stehen: die laufende Woche plus die vier
 * ganzen Wochen davor — das Fenster der Kriterien der Fundamentphase (lib/fundament.ts
 * KRITERIEN_WOCHEN). Bis zum 11.11.2026 waren es 21 Tage (ADHERENCE_DAYS + 7):
 * Kriterium 1 ("Erfuellung ueber vier bis sechs Wochen") war damit nie rechenbar.
 */
export const PLAN_RUECKBLICK_TAGE = 7 * (KRITERIEN_WOCHEN + 1);

/**
 * Die bewerteten Planeinheiten der vier ganzen Wochen vor der laufenden — fuer die
 * Kriterien der Fundamentphase und den Plan-Teil des Waechters. Dieselbe Zuordnung
 * wie getPlanAdherence (comparePlanToActual), nur ueber das Fenster der Kriterien,
 * und je Zeile mit Typ und Arbeitszeit. Wirft nie: ohne sie wartet die Pruefung.
 */
export async function getFundamentEinhaltung(
  userId: string,
  activities: Parameters<typeof getPlanAdherence>[1],
  today = todayIsoZurich(),
): Promise<EinhaltungsTag[] | null> {
  try {
    const von = shiftDateStr(wochenMontag(today), -7 * KRITERIEN_WOCHEN);
    const bis = shiftDateStr(today, -1);
    // Platzhalter des Standardplans sind keine Vorgabe des Coachs (CLAUDE.md, Regel 1):
    // wer stattdessen den Coach-Plan befolgte, haette sie sonst als "ausgefallen" in der
    // Erfuellung — wie im Netz und in der Planung zaehlen sie nicht.
    const past = (await getPastPlannedWorkouts(userId, von, bis)).filter((p) => p.herkunft !== "standard");
    const bewertet = comparePlanToActual(
      past.map((p) => ({ ...p, watchSport: p.watchPlan?.sport ?? null })),
      activities.map((a) => ({ ...a, startZeit: a.startedAt ?? null })),
    );
    // comparePlanToActual bildet die Zeilen in derselben Reihenfolge ab.
    return bewertet.map((b, i) => ({
      date: b.date,
      outcome: b.outcome,
      sessionTyp: past[i]?.sessionTyp ?? null,
      arbeitMin: past[i]?.arbeitMin ?? null,
      title: past[i]?.title ?? null,
      detail: past[i]?.detail ?? null,
    }));
  } catch (err) {
    console.warn(`Fundament-Einhaltung fuer ${userId} nicht ladbar:`, err);
    return null;
  }
}

export async function getPlanAdherence(
  userId: string,
  activities: {
    date: string;
    title: string;
    distanceKm: number;
    durationMin: number;
    startedAt?: string | null;
    garminDetail?: { startZeit?: string } | null;
  }[],
  today = todayIsoZurich(),
): Promise<PlanAdherenceDay[]> {
  const from = shiftDateStr(today, -ADHERENCE_DAYS);
  const to = shiftDateStr(today, -1);
  const past = await getPastPlannedWorkouts(userId, from, to);
  // Die Startzeit ist der einzige belastbare Weg, eine Aktivitaet der Morgen-
  // oder der Abendeinheit zuzuordnen (8.4).
  //
  // Sie kommt aus activities.started_at — EINE Spalte fuer alle Quellen. Vorher
  // stand sie nur im Garmin-Detail-jsonb, und das hatte zwei Folgen: Strava
  // hatte GAR KEINE (391 von 391 Zeilen leer, gemessen), und selbst bei Garmin
  // kam sie erst mit dem Detail-Abruf, der auf wenige Einheiten pro Lauf
  // gedeckelt ist. Der Bestand wurde in Migration 0079 uebernommen, ein
  // Rueckfall auf das jsonb-Feld ist deshalb nicht noetig — und waere ein
  // zweiter Leser fuer denselben Fakt.
  const abhier = shiftDateStr(today, -MASSSTAB_TAGE);
  return comparePlanToActual(
    past.map((p) => ({ ...p, watchSport: p.watchPlan?.sport ?? null })),
    activities.map((a) => ({ ...a, startZeit: a.startedAt ?? null })),
  ).map((b, i) => {
    // comparePlanToActual bildet die Zeilen in derselben Reihenfolge ab.
    const z = past[i];
    const geplanteMin = geplanteMinuten(z);
    if (z.date < abhier) return { ...b, geplanteMin };
    const einheit: PlanDay & SollZeile = {
      date: z.date, day: z.day, title: z.title, detail: nurAusfuehrung(z.detail), status: "geplant", slot: z.slot, startTime: z.startTime,
      durationMin: z.durationMin, sessionTyp: istSessionTyp(z.sessionTyp) ? z.sessionTyp : sessionTypAusText(z.title, z.detail), watchSport: z.watchPlan?.sport ?? null, watchPlan: z.watchPlan, outcome: z.outcome, herkunft: z.herkunft,
    };
    return { ...b, geplanteMin, einheit };
  });
}

/**
 * Was von HEUTE schon erledigt ist.
 *
 * ── WARUM DAS NICHT EINFACH getPlanAdherence MIT EINEM TAG MEHR IST ────────
 *
 * getPlanAdherence laeuft bis GESTERN, und das ist richtig: es beantwortet
 * "wie gut hast du den Plan eingehalten", und diese Frage stellt sich fuer
 * einen laufenden Tag nicht. Waere heute dabei, zaehlte die Bilanz jede noch
 * nicht gemachte Einheit als ausgefallen — um 10 Uhr morgens.
 *
 * Hier geht es um etwas anderes: der Athlet hat die Radtour gemacht, und der
 * Plan zeigt sie trotzdem, als muesste er sie noch machen. Deshalb dieselbe
 * Zuordnung (comparePlanToActual, damit es keine zweite gibt), aber NUR die
 * positiven Ergebnisse. "ausgefallen" und "ruhetag" sind fuer einen Tag, der
 * noch laeuft, keine Aussage, sondern eine Vorverurteilung — sie entstehen
 * hier zwangsläufig fuer alles, was am Abend noch ansteht.
 *
 * Fliesst NICHT in die Bilanz ein: die bleibt bei getPlanAdherence.
 */
export async function getHeuteErledigt(
  userId: string,
  activities: Parameters<typeof getPlanAdherence>[1],
  today = todayIsoZurich(),
): Promise<PlanAdherenceDay[]> {
  const heutige = await getPastPlannedWorkouts(userId, today, today);
  if (heutige.length === 0) return [];
  const roh = comparePlanToActual(
    heutige.map((p) => ({ ...p, watchSport: p.watchPlan?.sport ?? null })),
    activities.map((a) => ({ ...a, startZeit: a.startedAt ?? null })),
  );
  return roh.filter(
    (r) => r.outcome === "gemacht" || r.outcome === "teilweise" || r.outcome === "trotzdem trainiert",
  );
}

/**
 * Welche geplante Einheit hat DIESE Aktivitaet erfuellt? — fuer die
 * Strava-Beschreibung (lib/stravaBeschreibungAblauf.ts).
 *
 * Dieselbe Zuordnung wie getPlanAdherence und getHeuteErledigt
 * (comparePlanToActual: Sportart zuerst, am Doppeltag die Startzeit), nur von
 * der Aktivitaet aus gefragt statt vom Plan. Eine eigene Zuordnung waere die
 * zweite Antwort auf dieselbe Frage — und auf Strava stuende dann eine andere
 * Einheit, als /plan abhakt.
 *
 * null, wenn es keine eindeutige gibt: kein Plan an dem Tag, ein Ruhetag
 * ("trotzdem trainiert" ist keine Einheit, die man nennen koennte), eine
 * andere Sportart, eine vom Athleten als ausgefallen gemeldete Einheit — oder
 * zwei, die dieselbe Aktivitaet beanspruchen.
 */
export async function erfuellteEinheit(
  userId: string,
  a: { date: string; title: string; distanceKm: number; durationMin: number; startedAt?: string | null; type?: string | null },
): Promise<{ title: string } | null> {
  const amTag = await getPastPlannedWorkouts(userId, a.date, a.date);
  if (amTag.length === 0) return null;
  const urteil = comparePlanToActual(
    amTag.map((p) => ({ ...p, watchSport: p.watchPlan?.sport ?? null })),
    [{ ...a, startZeit: a.startedAt ?? null }],
  );
  // comparePlanToActual antwortet je Planzeile in derselben Reihenfolge.
  const treffer = amTag.filter(
    (_, i) => (urteil[i]?.outcome === "gemacht" || urteil[i]?.outcome === "teilweise") && urteil[i]?.actual != null,
  );
  return treffer.length === 1 ? { title: treffer[0].title } : null;
}

export type MacroWeekOutlook = { weekOffset: number; label: string; focus: string };
export type ExtendedPlan = ActivePlan & {
  roughPlan: PlanDay[];
  // Kommt der grobe Horizont (die Vorschau-Woche) tatsächlich vom Coach, oder ist er
  // schon der Formel-Fallback? Ab Tag 8 nach einer Regenerierung war das
  // regelmässig der Fall, während die Seite unverändert "Eigener Phasenplan"
  // darüberschrieb — die zweite Woche war also Standardware, sah aber aus wie
  // vom Coach geplant.
  roughIsCustom: boolean;
  macroOutlook: MacroWeekOutlook[];
};

/**
 * Ein Wettkampf oder Trainingslager, das auf einen Plantag faellt.
 *
 * WEG A — AUFGELOEST, NICHT DUPLIZIERT. `races` bleibt die Quelle; hier steht
 * nur, was an diesem Tag zusaetzlich gilt. Eine Kopie in `planned_workouts`
 * waere eine zweite Wahrheit, die auseinanderlaufen kann — an genau so einer
 * Duplizierung sind schon einmal vierzehn doppelte Fussballmatches entstanden.
 *
 * `raceId` geht mit, damit der Coach weiss, womit er es aendern kann: ein
 * Wettkampf gehoert `manage_races`, nicht `edit_planned_workouts`.
 */
export type PlantagWettkampf = {
  raceId: string;
  name: string;
  priority: string;
  kind: string | null;
  /**
   * Abgesagt — nur gesetzt, wenn der Aufrufer abgesagte Termine ausdruecklich
   * mitgibt (das tut allein /plan, wo sie gekennzeichnet sichtbar bleiben
   * sollen). Alles andere liest Wettkaempfe ueber getRaces und bekommt sie
   * gar nicht erst.
   */
  abgesagt?: boolean;
};

export type PlanSichtTag = PlanDay & {
  /** "coach" (Entscheidung) oder "standard" (Saat) — siehe planned_workouts.herkunft. */
  herkunft: string;
  /**
   * Wettkaempfe an diesem Tag — NUR am ersten Slot, sonst stuende der Match
   * bei einem AM/PM-Paar zweimal da.
   */
  wettkaempfe: PlantagWettkampf[];
  /**
   * Gemeinsame Termine an diesem Tag — Verabredungen mit einem Trainingspartner
   * und Clublaeufe, aufgeloest aus ihren Tabellen (lib/partnerTermine.ts).
   * Derselbe Weg A wie bei den Wettkaempfen: kein Duplikat in planned_workouts,
   * nur am ersten Slot. Was der Athlet an dem Tag selbst trainiert, steht in
   * der Zeile; DASS es zu zweit stattfindet, steht hier.
   */
  gemeinsam: GemeinsamerTermin[];
  /** Nur an der Rennzeile, sobald die Startzeit am Rennen steht: Start und Beginn des Aufwaermens (`wort`: «Einlaufen»). */
  rennzeiten?: { start: string; ab: string | null; wort: string };
  /** Gehoert dieser Tag zur Vorschau-Woche nach `genauBis` (lib/planFenster.ts)? */
  grob: boolean;
};

/** Wie weit die Plansicht gemeinsame Termine aufloest — ueber beide Horizonte hinaus, damit auch eine spaete Vereinbarung ihren Termin traegt. */
const TERMIN_FENSTER_TAGE = 27;

export type PlanSicht = Omit<ExtendedPlan, "plan" | "roughPlan"> & {
  /** Genauer Horizont und grobe Vorschau in EINER Liste, chronologisch. */
  tage: PlanSichtTag[];
  /** Getrennt, solange Aufrufer die alte Aufteilung brauchen. */
  plan: PlanSichtTag[];
  roughPlan: PlanSichtTag[];
  /**
   * ALLE gemeinsamen Termine im Terminfenster (TERMIN_FENSTER_TAGE) — auch an
   * Tagen, die der Plan noch gar nicht hat. `gemeinsam` an den Tagen oben
   * kennt nur Tage MIT Planzeile; eine Verabredung in zwei Wochen fiel dort
   * durch, und weder /freunde noch der Coach sahen sie (23.09.2026).
   */
  gemeinsameTermine: GemeinsamerTermin[];
};

/**
 * DIE Auflösung: aus Datenbankzeilen wird ein Plan — an genau einer Stelle.
 *
 * Vorher baute jeder Aufrufer seine eigene Sicht zusammen, und die Overlays
 * lagen zweimal unabhaengig im Code: `/plan` filterte `races` beim Rendern,
 * `buildAthleteContext` baute dieselbe Zuordnung nochmal als Map. Zwei
 * Rechenwege fuer dieselbe Frage sind zwei Antworten, sobald einer sich
 * aendert — und niemand merkt es, weil nirgends ein Fehler auftritt.
 *
 * Wer eine Plansicht braucht, ruft ab jetzt diese Funktion. Wer `races` fuer
 * etwas anderes braucht (Taper, Saisonlage), laedt sie weiterhin selbst — das
 * ist eine andere Frage als "was steht an diesem Tag an".
 */
export async function ladePlanSicht(
  userId: string,
  profile: PhaseProfileFields,
  /** Bereits geladene Wettkaempfe weiterreichen, statt erneut zu fragen. */
  races?: (RenntagRennen & { id: string; priority: string })[],
  preloaded?: Awaited<ReturnType<typeof getPlannedWorkouts>>,
  /** Bereits geladene gemeinsame Termine (Verabredungen, Clublaeufe) weiterreichen. */
  termine?: GemeinsamerTermin[],
): Promise<PlanSicht> {
  const heute = todayIsoZurich();
  const [ext, wettkaempfe, gemeinsam] = await Promise.all([
    getExtendedPlan(userId, profile, preloaded),
    races ? Promise.resolve(races) : getRaces(userId),
    termine
      ? Promise.resolve(termine)
      : ladeGemeinsameTermine(userId, heute, shiftIsoDate(heute, TERMIN_FENSTER_TAGE)).catch((err) => {
          // Ein Fehler hier darf den Plan nicht verstecken — dann eben ohne Overlay.
          console.error(`ladePlanSicht ${userId}: gemeinsame Termine nicht ladbar:`, err);
          return [] as GemeinsamerTermin[];
        }),
  ]);

  const amTag = new Map<string, PlantagWettkampf[]>();
  for (const r of wettkaempfe) {
    const liste = amTag.get(r.date) ?? [];
    liste.push({ raceId: r.id, name: r.name, priority: r.priority, kind: r.kind ?? null, abgesagt: Boolean(r.cancelledAt) });
    amTag.set(r.date, liste);
  }
  const gemeinsamAmTag = new Map<string, GemeinsamerTermin[]>();
  for (const t of gemeinsam) {
    const liste = gemeinsamAmTag.get(t.datum) ?? [];
    liste.push(t);
    gemeinsamAmTag.set(t.datum, liste);
  }

  // Der erste Slot eines Tages traegt den Wettkampf. Ueber die ganze Liste
  // gerechnet, nicht je Horizont: sonst bekaeme ein Tag, der genau an der
  // Grenze zwischen "genau" und "grob" liegt, den Eintrag zweimal.
  const gesehen = new Set<string>();
  const athlet = renntagAthlet(profile);
  const auflösen = (tage: PlanDay[], grob: boolean): PlanSichtTag[] =>
    tage.map((p) => {
      const erster = !gesehen.has(p.date);
      gesehen.add(p.date);
      // Die Startzeit gehoert dem Rennen: an seiner Zeile gilt sie vor einer Uhrzeit aus dem Text («Einlaufen ab 10:50»).
      const rennen = rennenZurZeile(p, wettkaempfe);
      const zeiten = rennen ? renntagZeiten(mitDistanz(rennen, p.title), p.detail, athlet) : null;
      return {
        ...p,
        ...(zeiten ? { startTime: zeiten.start, rennzeiten: { ...zeiten, wort: aufwaermWort(rennen!, athlet) } } : {}),
        herkunft: (p as PlanDay & { herkunft?: string }).herkunft ?? "coach",
        wettkaempfe: erster ? (amTag.get(p.date) ?? []) : [],
        gemeinsam: erster ? (gemeinsamAmTag.get(p.date) ?? []) : [],
        grob,
      };
    });

  const plan = auflösen(ext.plan, false);
  const roughPlan = auflösen(ext.roughPlan, true);
  return { ...ext, plan, roughPlan, tage: [...plan, ...roughPlan], gemeinsameTermine: gemeinsam };
}

// Erweitert getActivePlan() um zwei weitere Horizonte — genutzt von /plan
// und buildAthleteContext (lib/coach.ts), damit Dashboard, Trainingsplan-
// Seite UND Coach-Chat exakt dieselben drei Zeiträume sehen:
// - plan (heute bis genauBis, dem Sonntag der laufenden Woche): GENAU, wird ggf.
//   auf die Uhr gepusht (lib/garminWorkouts.ts)
// - roughPlan (die Vorschau-Woche danach, Mo-So): GROB. Der BULK-Push endet an
//   der Grenze zum genauen Teil (Nutzeranweisung: die Vorschau kommt nie auf die
//   Uhr, und die inoffizielle Garmin-Schnittstelle hat ein Rate-Limit), aber
//   EINZELN ist auch hier jede Einheit pushbar — seit die Schrittfolge erst beim
//   Push entsteht (lib/watchStepGen.ts). Deshalb gehen die Uhr-Felder unten mit.
// - macroOutlook (bis zu 4 Wochen): SEHR grob — vom Coach selbst mitgeplant
//   (planMacroOutlook), Fallback auf die Mesozyklus-Rotation (lib/framework.ts)
//   nur ohne jeden individuellen Plan, keine Tagesgenauigkeit
export async function getExtendedPlan(
  userId: string,
  profile: PhaseProfileFields,
  preloaded?: Awaited<ReturnType<typeof getPlannedWorkouts>>,
): Promise<ExtendedPlan> {
  const today = todayIsoZurich();
  // Einmal laden, zweimal benutzt (hier und in getActivePlan) — und an genau
  // dieser Stelle wird ggf. gesaet, damit beide Horizonte denselben Stand
  // sehen. Wuerde getActivePlan selbst saeen, haette es die frischen Zeilen
  // und wir hier noch die alten.
  const custom = preloaded ?? (await ladePlanzeilen(userId, profile, today));
  const precise = await getActivePlan(userId, profile, custom);

  // Die Vorschau beginnt am Tag nach dem genauen Teil (lib/planFenster.ts) — am
  // Montag nach dem Sonntag, bis zu dem genau geplant ist.
  const roughStart = shiftDateStr(precise.genauBis, 1);
  // ── BIS ZUM ENDE DES PLANS, NICHT BIS ZUM ENDE DER VORSCHAU-WOCHE ─────────
  //
  // Vorher war hier hart shiftDateStr(today, 13). Alles danach existierte nur
  // in der Datenbank: weder /plan noch der Coach sahen es. An echten
  // Produktionsdaten belegt — ein Konto hatte Vereinbarungen bis zum 16.09.
  // ("Social Ride jede Woche bis Mitte September", vom Athleten ausdruecklich
  // so gewollt und gepinnt), sichtbar waren davon drei von sieben.
  //
  // Die Untergrenze ist der Sonntag der Vorschau-Woche, damit der Formel-Rueckfall
  // darunter unveraendert eine volle Woche erzeugt.
  const letzterEintrag = custom.reduce((m, w) => (w.date > m ? w.date : m), shiftDateStr(precise.genauBis, VORSCHAU_TAGE));
  const roughEnd = letzterEintrag;
  const roughCustom = custom.filter((w) => w.date >= roughStart && w.date <= roughEnd);
  // ── ZWEI FRAGEN, DIE VORHER EINE WAREN ────────────────────────────────────
  //
  // "Gibt es Zeilen?" steuert die AUSWAHL (Datenbank oder Formel-Rueckfall).
  // "Sind sie eine Entscheidung?" steuert die AUSSAGE im Kontext und auf
  // /plan. Bis zur Saat fielen beide zusammen, weil es Zeilen nur vom Coach
  // gab. Jetzt nicht mehr: eine gesaete zweite Woche IST in der Datenbank,
  // ist aber nicht "vom Coach geplant" — und wuerde man beide Fragen weiter
  // gleich beantworten, ignorierte der Rueckfall die gerade gesaeten Zeilen.
  const roughVorhanden = roughCustom.length > 0;
  const roughIsCustom = roughCustom.some((w) => w.herkunft !== "standard");

  const roughPlan: PlanDay[] = roughVorhanden
    ? [...roughCustom]
        .sort((a, b) => a.date.localeCompare(b.date) || slotReihenfolge(a.slot) - slotReihenfolge(b.slot))
        .map((w) => ({
          date: w.date,
          day: w.day,
          title: w.title,
          detail: nurAusfuehrung(w.detail),
          status: planStatus(w.date, today),
          slot: w.slot,
          // Uhr-Felder MITGEBEN. Sie fehlten hier — und damit konnte /plan fuer
          // die zweite Woche gar nichts anzeigen, auch nachdem die Sektion die
          // Uhr-Zeile rendert. In Produktion lagen 12 von 14 wartenden
          // Einheiten in diesem Bereich, bei zwei Konten also alle: der Athlet
          // sah weder Plakette noch Knopf noch den Hinweis, dass etwas wartet.
          id: w.id,
          watchEligible: w.watchEligible,
          watchStatus: w.watchStatus as PlanDay["watchStatus"],
          watchPushError: w.watchPushError,
          watchSport: w.watchPlan?.sport ?? null,
          // Wie oben: die Auflösung braucht sie, um Saat von Entscheidung zu
          // unterscheiden. Genau dieses Mapping hat schon zweimal ein Feld
          // verloren, weil optionale Felder beim Typecheck nicht auffallen.
          herkunft: w.herkunft,
          pinned: w.pinned,
          outcome: w.outcome,
          outcomeNote: w.outcomeNote,
          // ── DIESELBEN ZWEI FELDER WIE OBEN IN getActivePlan ──────────────
          //
          // Sie fehlten hier, und weil beide optional sind, fiel es weder beim
          // Typecheck noch beim Lint auf. Die Folge war eine falsche Zahl im
          // Kontext: wochenSummen rechnet in KALENDERWOCHEN, das Plan-Fenster
          // laeuft aber ab heute — an jedem Tag ausser Montag enthaelt dieselbe
          // Woche Zeilen aus beiden Quellen. Die aus `plan` brachten ihre
          // Minuten mit, die aus `roughPlan` nicht, und die Ruhetage der
          // zweiten Woche zaehlten mangels sessionTyp als volle Einheiten.
          // Herausgekommen ist so etwas wie "2,5 h in 7 Einheiten — 65 % unter
          // dem Budget" fuer eine Woche, die in Wahrheit voll ist.
          //
          // Derselbe blinde Fleck traf den Sanity-Check auf /plan, der mit
          // [...plan, ...roughPlan] aufgerufen wird.
          sessionTyp: istSessionTyp(w.sessionTyp) ? w.sessionTyp : sessionTypAusText(w.title, w.detail),
          durationMin: w.durationMin ?? dauerAusText(w.detail, w.title),
          arbeitMin: w.arbeitMin ?? null,
          startTime: startzeitText(w),
        }))
    // Ein Plan des Coachs ohne zweite Woche zeigt keine: dort stuende sonst
    // der Standard-Rhythmus, gerechnet statt gesaet und ohne Zeile — dieselben
    // Platzhalter, die Grenze 4 der Saat (saeeStandardplan) nicht mehr
    // hineinlaesst. Der Kontext sagt dann "Danach ist nichts geplant".
    // Dasselbe Merkmal wie die Saat und der Planlauf: die Phase vom Coach.
    : profile.planPhaseLabel || !torOffen(profile)
      ? []
      // Ab roughStart, nicht ab heute: die Aussage gilt fuer die ZWEITE Woche. Gerechnet wird
      // ab heute wie in der Saat (standardplanBis), damit der Abstand ueber die Wochengrenze
      // derselbe ist; Tage mit Zeile fallen weg, ihre harten Zeilen zaehlen fuer den Abstand.
      : ((await mitGesundheitsSperren(
          userId,
          profile,
          standardplanBis(profile, today, shiftDateStr(roughStart, 6), harteDatenAus(custom), new Set(custom.map((w) => w.date))).filter(
            (t) => t.date >= roughStart,
          ),
          today,
        )) as PlanDay[]);

  const macroOutlook = buildMacroOutlook(profile, precise.currentPhase, today);

  return { ...precise, roughPlan, roughIsCustom, macroOutlook };
}

// Der Ausblick des Coachs ist auf den Tag SEINER Erstellung bezogen
// (weekOffset 0 = die Woche, in der er geplant hat). Ohne Umrechnung zeigte
// die Seite den Ausblick noch Wochen später unverändert an: die abgelaufene
// Woche stand weiter als "diese Woche" da, und die letzte Woche war längst
// vorbei. Jetzt werden die Offsets um die seither vergangenen Wochen
// verschoben und abgelaufene Einträge fallen raus.
function buildMacroOutlook(profile: PhaseProfileFields, currentPhase: PlanPhase, today: string): MacroWeekOutlook[] {
  const stored = profile.planMacroOutlook;
  if (stored && stored.length > 0) {
    const anchor = profile.planLastRegeneratedAt;
    const elapsed = anchor
      ? Math.max(0, Math.floor((new Date(`${today}T12:00:00Z`).getTime() - anchor.getTime()) / (7 * 24 * 3600_000)))
      : 0;
    const upcoming = stored
      .map((w) => ({ ...w, weekOffset: w.weekOffset - elapsed }))
      .filter((w) => w.weekOffset > 0)
      .sort((a, b) => a.weekOffset - b.weekOffset);
    // ── AUFGEBRAUCHT HEISST AUFGEBRAUCHT ──────────────────────────────────
    //
    // Der Coach plant den Ausblick fuer drei Folgewochen. Sind die vorbei und
    // wurde seither nicht neu geplant, blieb genau EINE Kachel uebrig: die
    // aktuelle Phase, ohne jeden Ausblick. Das sieht aus wie "danach kommt
    // nichts mehr", ist aber nur "der Ausblick ist alt".
    //
    // Seit der Wochenplanung (12.11.2026) wird der Ausblick jeden Sonntag neu
    // geschrieben; dieser Zustand tritt nur noch ein, wenn sie mehrere Wochen
    // ausgefallen ist.
    //
    // Dann lieber der deterministische Rhythmus darunter: er ist ehrlich als
    // Standard-Rhythmus erkennbar und zeigt wieder vier Wochen.
    if (upcoming.length > 0) {
      return [{ weekOffset: 0, label: currentPhase.label, focus: currentPhase.focus }, ...upcoming];
    }
  }

  const base = derivedMesocycleWeek(profile.memberSince, today);
  // ── DIESELBE DELOAD-REGEL WIE IM FRAMEWORK-BLOCK ────────────────────────
  //
  // Der erste Anlauf hat sie nur dort angewendet — und den Widerspruch damit
  // an einer zweiten Stelle desselben Prompts stehen lassen: der Ausblick
  // rendert Label UND Fokus aus derselben Rotation, also woertlich
  // "Woche +0: HIT-Block — 70-80 % Volumen, bis 5 HIT-Einheiten", waehrend
  // wenige Zeilen darueber "DELOADWOCHE. Volumen um 30-35 % senken" steht.
  // Genau die zwei widersprechenden Volumenvorgaben, wegen derer die
  // Aenderung ueberhaupt gemacht wurde.
  //
  // Nur weekOffset 0: die Folgewochen sind keine Deloadwoche.
  // In der Fundamentphase rechnet der Ausblick wie fuer Einsteiger (zyklusLevelFuer).
  const level = zyklusLevelFuer(profile, today);
  const inDeload = zyklusLage(profile.memberSince, today, level).testwoche;
  // Rad/MTB in einer vereinbarten Blockphase: ihre Wochen zaehlen ab ihrem Beginn, die anderen
  // nach der Rotation (lib/zyklus.ts blockZyklusWoche) — ohne Phase dasselbe wie `base + offset`.
  const option = blockOptionFuer(profile, today, level);
  return [0, 1, 2, 3].map((offset) => {
    const datum = shiftDateStr(today, 7 * offset);
    const weekNumber: MesocycleWeek = option
      ? blockZyklusWoche(profile.memberSince, datum, profile.sport, option)
      : ((((base - 1 + offset) % 4) + 1) as MesocycleWeek);
    const phase = mesocyclePhase(weekNumber, level, mastersRahmenAusProfil({ ...profile, level }), profile.sport, blockmodellAm(profile.sport, datum, option));
    const focus = offset === 0 && inDeload ? DELOAD_FOKUS : phase.focus;
    return { weekOffset: offset, label: phase.label, focus };
  });
}

export type PlanRegenerationResult =
  /** `ohneModell`: angesehen und stehen gelassen, ohne das Modell zu fragen (lib/umplanungAblauf.ts). */
  | { ok: true; ohneModell?: true }
  | { ok: false; error: string }
  /**
   * Der Plan wird ueber die Batches API erstellt und ist noch nicht fertig.
   * Kein Fehler — der Aufrufer soll dem Athleten genau das sagen.
   */
  | { ok: false; batchLaeuft: true; error: string }
  /**
   * Bewusst nicht gelaufen: Probezeit abgelaufen oder eine Notbremse des
   * Budgets (darfProaktiv). Kein Fehler — der Planlauf zaehlt es unter
   * "uebersprungen".
   */
  | { ok: false; ausgesetzt: true; error: string }
  /**
   * Fuer diesen Athleten laeuft schon eine Neuplanung (eine andere Invocation,
   * etwa die Wochenplanung am Sonntagabend). Kein Fehler: der laufende Neuaufbau
   * plant aus demselben Kontext, und was danach geaendert wurde, holt die
   * Planpflege nach (planRefreshNeed liest den Stand, den er gelesen hat).
   */
  | { ok: false; laeuftBereits: true; error: string };

// Lässt den Coach den Plan aus ALLEM neu erstellen, was er über den
// Athleten weiss — Profil, Gedächtnis-Einträge, letzte Trainings,
// Gesundheitsdaten, Wettkämpfe (siehe lib/coach.ts buildAthleteContext).
// Wird aufgerufen, sobald sich das Wissen über den Athleten ändert
// (lib/actions.ts submitAthleteKnowledgeAction) oder wenn der Coach selbst
// im Chat entscheidet, den Plan anzupassen (app/api/coach/route.ts,
// lib/chatbot.ts, über das update_training_plan-Tool). So bestimmt die KI
// die Planung, nicht nur eine feste Sport/Level-Formel.
/**
 * Laufende Neuplanungen pro Athlet — Schutz gegen zwei gleichzeitige Laeufe.
 *
 * Die Neuplanung ist der teuerste und folgenreichste Vorgang im ganzen System:
 * sie ersetzt den GESAMTEN Zeitraum ab heute (Delete-all-then-insert). Zwei
 * gleichzeitige Laeufe — etwa das Chat-Werkzeug und der plan-review-Cron im
 * selben Moment — koennen sich gegenseitig ueberschreiben; im ungluecklichsten
 * Fall loescht der zweite Lauf die Zeilen des ersten, waehrend der noch
 * schreibt, und /plan faellt kommentarlos auf den generierten Standardplan
 * zurueck.
 *
 * ZWEISTUFIG, und die zweite Stufe kam dazu, weil die Annahme der ersten
 * nicht stimmte.
 *
 * Hier stand: "KEINE Datenbank-Reservierung — die Neuplanung laeuft ueber
 * eine eigene interne Route, also genau EINE Invocation pro Anstoss". An den
 * Abrechnungsdaten ist das widerlegt: am 19.08. um 12:11 stehen ZWEI
 * Plan-Zeilen mit identischer Eingangsgroesse (91'597 Tokens) und identischen
 * Kosten (0.2138 $) eine Sekunde auseinander. Ueber 30 Tage sind es 11
 * Mehrfachlaeufe fuer rund 1 $.
 *
 * Das Set bleibt als billige Vorpruefung — es faengt den haeufigsten Fall
 * ohne Datenbankrunde. Die Reservierung in beanspruchePlanNeuplanung faengt
 * den, den es nicht sehen kann: zwei Invocations mit getrenntem Speicher.
 *
 * Geld ist dabei der kleinere Teil. Der Grund ist, dass
 * replacePlannedWorkouts den GESAMTEN Zeitraum ab heute ersetzt — zwei
 * gleichzeitige Laeufe schreiben denselben Plan, und welcher gewinnt,
 * entscheidet die Reihenfolge.
 */
const laufendeNeuplanungen = new Set<string>();

export async function regeneratePlanFromFullContext(
  userId: string,
  source: string,
  forcePush = false,
  /** Ende des Zeitbudgets der aufrufenden Invocation (ms seit Epoche). */
  budgetEndetUm?: number,
  /**
   * Direkt rechnen statt ueber die Batches API.
   *
   * Gesetzt vom Batch-Rueckfall (der Job war zu langsam) — sonst liefe die
   * Neuplanung im Kreis: Batch anlegen, zu langsam, Batch anlegen, ...
   */
  direktErzwingen = false,
  /**
   * "neuaufbau" (Ereignis, ab heute) oder "wochenplanung" (die Woche am
   * Sonntagabend, ab Montag) — siehe lib/planFenster.ts planFenster.
   */
  art: PlanArt = "neuaufbau",
  /** Der Anlass betrifft vielleicht nur eine Woche: dann reicht die kleine Umplanung (lib/umplanung.ts). */
  darfKlein = false,
): Promise<PlanRegenerationResult> {
  // Stufe 1: derselbe Prozess. Billig, keine Datenbankrunde.
  if (laufendeNeuplanungen.has(userId)) {
    return { ok: false, laeuftBereits: true, error: "Es läuft bereits eine Neuplanung für diesen Athleten." };
  }
  laufendeNeuplanungen.add(userId);
  try {
    // Stufe 2: eine ANDERE Invocation. Der Prozessspeicher kann sie nicht
    // sehen — genau das ist am 19.08. passiert.
    if (!(await beanspruchePlanNeuplanung(userId))) {
      console.log(`Plan-Neuplanung fuer ${userId} uebersprungen ("${source}") — eine andere laeuft bereits.`);
      return { ok: false, laeuftBereits: true, error: "Es läuft bereits eine Neuplanung für diesen Athleten." };
    }
    try {
      return await neuplanungAusfuehren(userId, source, forcePush, budgetEndetUm, direktErzwingen, art, darfKlein);
    } finally {
      // IMMER freigeben, auch bei einem Fehler: sonst bleibt der Athlet bis
      // zum Ablauf der Frist gesperrt.
      await gibPlanNeuplanungFrei(userId);
    }
  } finally {
    laufendeNeuplanungen.delete(userId);
  }
}

/**
 * Was eine Planung liest, und der Zeitpunkt davor — gemeinsam fuer den Neuaufbau und die kleine
 * Umplanung (lib/umplanungAblauf.ts).
 */
async function ladeEingaben(userId: string) {
  // ── DER ANKER IST DER STAND, DEN DIESER LAUF GELESEN HAT ────────────────
  //
  // planLastRegeneratedAt wurde am ENDE gesetzt — Minuten nachdem die
  // Eingaben gelesen waren. Was dazwischen geschah (eine zweite Verabredung,
  // eine Korrektur des falschen Tages), galt danach als "schon eingeplant",
  // obwohl dieser Lauf es nie gesehen hat; der zweite Anstoss war zudem von
  // der 90-Sekunden-Sperre verworfen worden. Mit dem Stand vom Lesen holt die
  // Planpflege (planRefreshNeed) solche Aenderungen nach (Review 23.09.2026).
  const stand = new Date();
  const [profile, activities, healthDays, races, memory, oldWorkouts, garminRow, zyklusTage, rennserien, krankheitsVorher, bestaetigteWochen] = await Promise.all([
    getAthleteProfile(userId),
    getActivities(userId, LAST_ZEILEN),
    // 14 statt Default 7 — mind. 14 Tage Gesundheitsdaten für die Planung.
    getHealthMetrics(userId, HEALTH_CONTEXT_DAYS),
    getRaces(userId),
    getMemoryEntries(userId),
    getPlannedWorkouts(userId),
    getLatestGarminSnapshot(userId),
    // 150 Tage statt der 60 aus healthDays — sonst kann die Planung das
    // RED-S-Zyklussignal (RF-08a, 90-Tage-Schwelle) nie sehen.
    getZyklusTage(userId),
    // R-85: die Marker der MX-Rennserien — getRaces liefert sie bewusst nicht.
    getRennserien(userId),
    ladeKrankheitsVorgeschichte(userId),
    ladeBestaetigteWochen(userId, todayIsoZurich()),
  ]);
  return { stand, profile, activities, healthDays, races, memory, oldWorkouts, garminRow, zyklusTage, rennserien, krankheitsVorher, bestaetigteWochen };
}

export type PlanEingaben = Awaited<ReturnType<typeof ladeEingaben>>;

/** Ein Vorschlag, soweit ihn die Pruefung liest: die Zeilen und, beim Neuaufbau, die Phase. */
export type PlanVorschlag = { workouts: ExtractedWorkout[]; currentPhase?: PlanPhase };

/**
 * Der Kontext einer Planung fuer ein Fenster, und die Pruefung eines Vorschlags dagegen.
 *
 * EINE Fassung fuer beide Wege: der Neuaufbau und die kleine Umplanung lesen dieselben Auftraege und
 * zaehlen dieselben Verstoesse. Zwei Fassungen liefen auseinander, und eine Regel gaelte dann nur auf
 * dem einen Weg.
 */
export async function baueLage(
  userId: string,
  eingaben: PlanEingaben,
  fenster: PlanFenster,
  today: string,
  /** Die Zeilen, die stehen bleiben. Beim Neuaufbau die vereinbarten ab dem ersten Tag. */
  gepinnt = eingaben.oldWorkouts.filter((w) => w.pinned && w.date >= fenster.von),
) {
  const { profile, activities, healthDays, races, memory, oldWorkouts, garminRow, zyklusTage, rennserien, krankheitsVorher } = eingaben;
  // Garmins eigene Trainingsanalyse (VO2max, Trainingsstatus, Readiness,
  // Prognosen) — als jsonb abgelegt, deshalb hier einmal typisiert.
  const garmin = (garminRow?.payload ?? null) as GarminSnapshot | null;
  const planDaten = fensterTage(fenster);
  const planTage = fensterLaenge(fenster);
  const {
    plan: currentPlan,
    roughPlan,
    macroOutlook,
    isCustom,
    source: currentSource,
    roughIsCustom,
    currentPhase,
    customCoverageUntil,
    // oldWorkouts ist dieselbe Abfrage — weiterreichen statt dreimal stellen.
  } = await getExtendedPlan(userId, profile, oldWorkouts);

  const { fenster: mahlzeitenFenster } = await ladeMahlzeitenFenster(userId);
  // ── DIE VERABREDUNGEN GEHOEREN IN DIE PLANUNG ───────────────────────────
  //
  // getExtendedPlan liefert Tage OHNE Overlay; der Block "Gemeinsame
  // Einheiten" im Kontext blieb hier deshalb immer leer. Die Neuplanung sah
  // keine einzige Verabredung, und erst die Normalisierung haengte danach eine
  // zweite Einheit an den Tag — neben die Schwelle, die dort schon lag
  // (23.09.2026). Jetzt plant der Coach die gemeinsame Einheit selbst hinein.
  const gemeinsameTermine = await ladeGemeinsameTermine(userId, fenster.von, fenster.bis).catch((err) => {
    console.error(`Plan ${userId}: gemeinsame Termine fuer den Kontext nicht ladbar:`, err);
    return [] as GemeinsamerTermin[];
  });
  // Die Prognose gehoert in die Planung: sie sagt, ob Tempo oder Umfang fehlt.
  const eigenePrognose = await ladeEigenePrognoseKontext(userId, { heute: today, geburtsjahr: profile.birthYear ?? null });
  // Und das Ist der Intensitaet (lib/reizBilanz.ts): die Planung legt die Qualitaet fest,
  // sie soll sehen, wieviel davon wirklich ueber der Schwelle lag.
  const reizDaten = await ladeReizDaten(userId, profile.performanceSettings, today, profile.sourcePriority);
  // Die Kriterien der Fundamentphase brauchen die bewerteten Planeinheiten der letzten vier Wochen.
  const fundamentEinhaltung = await getFundamentEinhaltung(userId, activities, today);
  const basisKontext = buildAthleteContext({
    gemeinsameTermine,
    reizDaten,
    fundamentEinhaltung,
    eigenePrognose,
    // Ohne das Fenster ist die Domaene "energie" des REDs-Screenings blind,
    // und genau dieses Urteil traegt die Progressionssperre (6.1-6.3).
    mahlzeitenFenster,
    profile,
    garmin,
    memory,
    activities,
    healthDays,
    krankheitsVorher,
    zyklusTage,
    races,
    rennserien,
    bestaetigteWochen: eingaben.bestaetigteWochen,
    plan: currentPlan,
    roughPlan,
    macroOutlook,
    planIsCustom: isCustom,
    planSource: currentSource,
    planRoughIsCustom: roughIsCustom,
    planCoverageUntil: customCoverageUntil,
    currentPhase,
    // Die Neuplanung MUSS sehen, was von der letzten Planung tatsaechlich
    // umgesetzt wurde - sonst schreibt sie dieselbe Einheit zum vierten Mal
    // hin, die schon dreimal ausgefallen ist.
    adherence: await getPlanAdherence(userId, activities, today),
    // R-67: die Plyo-Stufe steht in den vergangenen Planzeilen.
    vergangenePlanzeilen: oldWorkouts,
    // ── DER KALENDER GEHOERT IN DIE PLANUNG ─────────────────────────────
    //
    // Er wurde hier nie uebergeben: die Neuplanung sah weder Fussballspiele
    // noch belegte Abende und legte Einheiten mitten hinein. Der Chat kannte
    // den Kalender laengst — ausgerechnet die Stelle, die den Plan MACHT,
    // nicht. Ein Ausfall des Kalenders darf die Planung nicht aufhalten.
    kalender: await ladeKalenderFuerKontext(userId, profile.timezone).catch((err) => {
      console.error(`Plan ${userId}: Kalender-Kontext nicht ladbar:`, err);
      return null;
    }),
  });

  // ── VEREINBARTE TAGE ANS ENDE DES KONTEXTS ───────────────────────────────
  //
  // Der Pin-Schutz in replacePlannedWorkouts sorgt dafuer, dass diese Tage
  // ueberleben. Er allein reicht aber nicht: die Neuplanung wuesste sonst
  // nichts von ihnen und legte die Woche daneben — zwei harte Einheiten
  // hintereinander, weil sie den vereinbarten Rad-Abend nicht kennt.
  // Und die festen gemeinsamen Termine GANZ ans Ende, mit Soll-Typ und Dauer:
  // mitten im langen Kontext uebersah das Modell die Regel (siehe
  // gemeinsameTermineAuftrag in lib/partnerTermine.ts).
  // Und was der bisherige Plan noch als gemeinsame Einheit fuehrt, obwohl die
  // Verabredung abgesagt, geloescht oder die Freundschaft beendet ist — sonst
  // schreibt das Modell "Locker mit …" aus dem alten Plan ab (24.09.2026).
  const partnerNamen = await ladePartnerschaften(userId)
    .then(({ aktive, beendete }) => [...aktive, ...beendete].map((p) => p.partnerName))
    .catch(() => [] as string[]);
  const verwaist = verwaisteGemeinsameEinheiten(
    [...currentPlan, ...(roughPlan ?? [])].filter((p) => p.date >= fenster.von),
    gemeinsameTermine,
    [...new Set([...partnerNamen, ...gemeinsameTermine.map((t) => t.mit)])],
  );
  // Die gerechneten Grenzen aus Abschnitt 19 und 5.4.1 (R-69, R-72, R-73,
  // R-74, R-81) ebenfalls ans Ende: dieselbe Lage wie der Block
  // "## Gelaende-Regeln" im Kontext, aus denselben zusammengefuehrten Einheiten.
  const gelaendeLage = gelaendeLageFuer({
    einheiten: mergeDuplicateActivities(activities, profile.sourcePriority ?? undefined),
    races,
    sport: profile.sport,
    level: (profile.level ?? "amateur") as Level,
    heute: today,
  });
  const gelaendeGrenzen = gelaendeAuftrag(gelaendeLage, { gelaende: gelaendeFuerFuss(profile.sport, gelaendeLage) });
  // Die festen Vereinbarungen aus dem Wochenskelett — Doppeltage, "hoechstens
  // eine Einheit", "nie vormittags", Ruhetage — fuer GENAU die Tage dieses
  // Plans, ganz ans Ende. Am 26.10.2026 standen sie nur im Skelett-Block und
  // im Gedaechtnis, rund 107'000 Tokens vor der Antwort, und die Neuplanung
  // legte Kraft auf einen Dienstagmorgen, an dem der Athlet arbeitet.
  const planLevel = (profile.level ?? "amateur") as Level;
  // ── DER WOCHENVERTRAG: KRAFT UND QUALITAET JE KALENDERWOCHE ──────────────
  //
  // Kraft war eine Bitte im Prompt unter rund 39 Regelpunkten und einem
  // Trainingsdokument von 225'000 Zeichen (Audit 10.11.2026, K-1). Hier steht je
  // Woche die Zahl, die in ihr gilt, und was in der laufenden Woche schon erledigt
  // ist — am Ende des Kontexts, dort, wo das Modell zu schreiben anfaengt.
  //
  // Abgefangen: der Wochenvertrag ist eine Zugabe zum Plan, kein Teil davon. Wirft
  // seine Rechnung, entsteht der Plan ohne ihn — das Netz in wendePlanAn faengt
  // seinen eigenen Fehler ohnehin ab.
  const krankheit = krankheitAus([...healthDays, ...krankheitsVorher], today);
  let wochenKontext: ReturnType<typeof baueWochenKontext> | null = null;
  let wochenAuftrag = "";
  try {
    // `vergangen`: vor dem FENSTER, nicht nur vor heute. Am Sonntagabend plant die
    // Wochenplanung ab Montag, und die Zeilen des Sonntags zaehlen fuer Abstand und Kraft am
    // Montag (Pruefer-Befund 16.11.2026). Bei einem Neuaufbau aus einem Ereignis ist beides heute.
    wochenKontext = baueWochenKontext({
      profile,
      races,
      heute: today,
      vergangen: oldWorkouts.filter((w) => w.date < fenster.von),
      aktivitaeten: activities,
      krankheit,
      terminTage: aktiveTerminTage(gemeinsameTermine),
      rennserien,
      bestaetigteWochen: eingaben.bestaetigteWochen,
    });
    wochenAuftrag =
      wochenvertragAuftrag({
        soll: wochenKontext.soll,
        heute: fenster.von,
        tage: planTage,
        bisher: wochenBilanzenFuer([], wochenKontext.kontext).find((b) => b.montag === wochenMontag(today)) ?? null,
      }) +
      fundamentAuftrag(wochenKontext.fundament) +
      // MX ausserhalb einer Rennserie: die Fahrtage zaehlen zuerst (lib/mx.ts MX_WOCHE_AUFTRAG).
      (profile.sport === "mx" ? MX_WOCHE_AUFTRAG : "");
    // Der Abstand harter Tage samt den harten Tagen, die schon feststehen (vereinbart,
    // fester Termin, Wettkampf, gestern geschehen) — direkt hinter den Wochenzahlen,
    // gegen die er sonst verliert.
    const abstandK = abstandKontextAus(wochenKontext.kontext);
    if (abstandK) {
      const vereinbarteZeilen = gepinnt
        .map((w) => ({ date: w.date, title: w.title, detail: w.detail ?? "", sessionTyp: w.sessionTyp, arbeitMin: w.arbeitMin, slot: w.slot, pinned: true }));
      wochenAuftrag += abstandAuftrag(abstandZeilen(vereinbarteZeilen, wochenKontext.kontext), abstandK, fenster.von, fenster.bis);
    }
    // Schwere Beinkraft nie in den 24 h vor einer harten Einheit (lib/kraftAbstand.ts).
    const kraftK = kraftKontextAus(wochenKontext.kontext);
    if (kraftK) wochenAuftrag += kraftAbstandAuftrag(kraftK, { mx: profile.sport === "mx" });
    // Der Wochenumfang aus dem Ist: Schnitt, Grenze je Woche, Entlastung (lib/wochenumfang.ts).
    const umfangK = umfangKontextAus(wochenKontext.kontext);
    if (umfangK) wochenAuftrag += umfangAuftrag(umfangK, fenster.von, fenster.bis, profile.weeklyGoalHours);
    // Dazu Laufen und Fussball je fuer sich: Radstunden verrechnet er nicht (lib/lastJeSportart.ts).
    if (umfangK?.jeSportart) wochenAuftrag += lastJeSportartAuftrag(umfangK.jeSportart, today, fenster.von, fenster.bis);
    // Ein Leistungstest nennt keinen Zielwert und keinen Bezug auf den letzten Wert (lib/testOhneZiel.ts).
    wochenAuftrag += TEST_AUFTRAG;
    // Watt und Pace der Einheiten aus den gerechneten Zielbaendern (lib/zielBaender.ts).
    if (wochenKontext.kontext.zielbaender) wochenAuftrag += zielwertAuftrag(wochenKontext.kontext.zielbaender);
    // Die Arbeitszeit je Reizart steigt ueber den Block (lib/arbeitszeit.ts).
    const az = wochenKontext.kontext.arbeitszeit;
    if (az) wochenAuftrag += arbeitszeitAuftrag(az.stand, az.stufen);
    // Pflichttermine von Dritten im Fenster: darum herum planen (lib/pflichttermin.ts).
    wochenAuftrag += pflichtterminAuftrag(wochenKontext.kontext.pflichttermine ?? [], fenster.von, fenster.bis);
    // Die Einheitenfamilien je Kalenderwoche: der Reiz neben der Schwelle, die lange Einheit mit
    // Block, Antritt und Sprint (lib/einheitenFamilien.ts).
    const familien = wochenKontext.kontext.familien;
    if (familien) wochenAuftrag += familienAuftrag(familien.wochen(fenster.von, fenster.bis));
    // Jeder Fahrtag mit einem vorab benannten Ersatz (lib/fahrtagPlanB.ts).
    if (profile.sport === "mx") wochenAuftrag += MX_PLAN_B_AUFTRAG;
    // Ein Fahrtag, den der Athlet abgesagt hat, wandert (lib/verfuegbarkeit.ts).
    if (profile.sport === "mx") wochenAuftrag += verfuegbarkeitAuftrag(profile.verfuegbarkeit, fenster.von, fenster.bis);
  } catch (err) {
    console.error(`Plan ${userId}: Wochenvertrag nicht rechenbar — der Plan entsteht ohne ihn:`, err);
    wochenKontext = null;
    wochenAuftrag = "";
  }
  // Was die beiden in den letzten Tagen abgemacht haben, woertlich (lib/chatAuftrag.ts) — nach
  // dem catch, damit es auch ohne rechenbaren Wochenvertrag dasteht.
  wochenAuftrag += await chatAuftragFuer(userId, profile.timezone);
  // Der Makroplan und die festen Regeln: ans Ende, wo ein Modell sie am ehesten haelt. Beide prueft
  // der Code nach dem Vorschlag, und die Regeln setzt er vor dem Schreiben selbst durch.
  wochenAuftrag += makroplanAuftrag(profile.trainingSkeleton?.makroplan, fenster.von, fenster.bis);
  wochenAuftrag += festeRegelnAuftrag(profile.trainingSkeleton?.festeRegeln, fenster.von, fenster.bis);
  // Je Rennen eine Zeile, mit dem Aufwaermen am Anfang (R-155): auch das setzt der Code danach durch.
  wochenAuftrag += renntagAuftrag({ rennen: races, athlet: renntagAthlet(profile) }, fenster.von, fenster.bis);
  // Was einem neuen Konto noch fehlt (lib/aufnahme.ts): Fitness erhalten, wenig Umfang, keine Spruenge.
  wochenAuftrag += aufnahmeAuftrag(profile, aufnahmeLage(profile, { einheiten: mergeDuplicateActivities(activities, profile.sourcePriority), races, heute: today }));
  // Und in der zweiten Woche je Zielsportart ein Test (lib/kalibrierung.ts).
  wochenAuftrag += testAuftrag(
    profile,
    testLageAus({ profil: profile, heute: today, zeilen: oldWorkouts.map((w) => ({ ...w, watchSport: w.watchPlan?.sport ?? null })), races, terminTage: aktiveTerminTage(gemeinsameTermine), krankheit }),
  );
  const context =
    basisKontext +
    // Ein Sportartwechsel der letzten 28 Tage (lib/sportwechsel.ts): der Grund des
    // Neuaufbaus und was er bedeutet — vor dem Skelett, das gilt, was er bestaetigt hat.
    sportwechselAuftragFuer(profile, today) +
    // R-85: in der MX-Rennserie die Rolle jedes Plantags aus der Schablone, in der
    // Bike-Pause "keine Motos" — fuer genau die Tage dieses Plans. Vor allem, was der
    // Athlet vereinbart hat: vereinbarte Tage, Termine und Abmachungen stehen naeher am Ende.
    rennserieAuftrag({ sport: profile.sport, serien: rennserien, races, tage: planDaten }) +
    (await vereinbarteTageBlock(userId, fenster.von)) +
    gemeinsameTermineAuftrag(gemeinsameTermine, fenster.von, fenster.bis) +
    verwaisteEinheitenAuftrag(verwaist) +
    gelaendeGrenzen +
    vereinbarungenAuftrag(profile.trainingSkeleton, planDaten, planLevel, { ohnePaar: wettkampfDaten(races) }) +
    wochenAuftrag +
    // Gemeldete Beschwerden (lib/beschwerden.ts) ganz zuletzt: was sie sperren, gilt fuer
    // jeden Tag dieses Plans — und der Code ersetzt, was der Vorschlag trotzdem bricht.
    beschwerdenAuftrag(profile.beschwerden, today) +
    // Eine offene Krankheit (lib/krankheitSperre.ts), ebenso: Auftrag, Zweitversuch, Netz.
    krankheitsAuftrag(krankheit, today);

  const norm = {
    von: fenster.von,
    tage: planTage,
    termine: gemeinsameTermine,
    wettkampfTage: wettkampfTageAus(races, fenster.von, fenster.bis),
    renntage: { rennen: races, athlet: renntagAthlet(profile) },
    ohnePaar: wettkampfDaten(races),
  };
  // Gezaehlt wird, was der Code als Verstoss kennt: eine gebrochene Vereinbarung
  // UND eine ausgeplante Woche ohne Kraft (Wochenvertrag, R-66/R-68). Ein fehlendes
  // Paar zaehlt nicht, wo die STRUKTUR es begruendet (Taper, Deload, Test, Lager) —
  // nicht mehr nach dem Phasen-Label des Vorschlags, das das Modell selbst schreibt.
  //
  // NACH dem bezahlten Aufruf darf hier nichts mehr werfen (Pruefer-Befund 11.11.2026):
  // der Block lief frueher nur mit Skelett, jetzt fuer jedes Konto. Ein Datum aus dem
  // Modell, das die Wochenrechnung nicht lesen kann, haette den fertigen Plan gekostet.
  // Kann nicht gezaehlt werden, gilt der Vorschlag als unbeanstandet und wird geschrieben.
  // R-85: die Zeilen, die geschrieben wuerden, und welche davon fest sind — die des
  // Modells nach den vereinbarten Tagen (feste Termine und die Einheit einer Verabredung
  // sind fest), dazu die vereinbarten selbst.
  const serienZeilen = (r: PlanVorschlag) => [
    ...verschmelzeMitPins(r.workouts, gepinnt).map((w) => ({
      date: w.date,
      title: w.title,
      detail: w.detail ?? "",
      sessionTyp: w.sessionTyp ?? null,
      fest: w.sessionTyp === "fix" || w.sessionTyp === "wettkampf" || gemeinsameTermine.some((t) => t.datum === w.date && istAktiv(t) && decktTerminAb(w, t)),
    })),
    ...gepinnt.map((v) => ({ date: v.date, title: v.title, detail: v.detail ?? "", sessionTyp: v.sessionTyp, fest: true })),
  ];
  const zaehlend = (r: PlanVorschlag, o: { ohneKatalog?: boolean } = {}): string[] => {
    try {
      return [
        ...vereinbarungsVerstoesseImVorschlag(r.workouts, gepinnt, profile.trainingSkeleton, planLevel, norm)
          .filter((v) => !istWeicherVerstoss(v.art) || !(wochenKontext?.wenigerBegruendetAm(v.datum) ?? false))
          // Ruhe im Trainingsstopp ist richtig, auch an einem Tag ohne vereinbarten Ruhetag.
          .filter((v) => v.art !== "ruhetag" || !imTrainingsstopp(krankheit, v.datum, today))
          .map((v) => v.text),
        ...(wochenKontext ? wochenLueckenImVorschlag(r.workouts, gepinnt, profile.trainingSkeleton, planLevel, norm, wochenKontext.kontext, o) : []),
        // Abstand geht vor Anzahl: zwei harte Tage zu dicht beieinander, soweit die
        // Planung eine der beiden Einheiten aendern darf (lib/harteTage.ts).
        ...(wochenKontext ? abstandsVerstoesseImVorschlag(r.workouts, gepinnt, profile.trainingSkeleton, planLevel, norm, wochenKontext.kontext) : []),
        // Schwere Beinkraft vor einer harten Einheit, an Folgetagen oder zu oft (lib/kraftAbstand.ts).
        ...(wochenKontext ? kraftVerstoesseImVorschlag(r.workouts, gepinnt, profile.trainingSkeleton, planLevel, norm, wochenKontext.kontext) : []),
        // Feste Regeln des Athleten und der abgemachte Makroplan (lib/festeRegeln.ts, lib/makroplan.ts).
        ...(wochenKontext ? regelVerstoesseImVorschlag(r.workouts, gepinnt, profile.trainingSkeleton, planLevel, norm, wochenKontext.kontext) : []),
        // Der Wochenumfang aus dem Ist und die Entlastung, auch die nur so genannte (lib/wochenumfang.ts).
        ...(wochenKontext ? umfangsVerstoesseImVorschlag(r.workouts, gepinnt, profile.trainingSkeleton, planLevel, norm, wochenKontext.kontext, r.currentPhase?.label) : []),
        // Eine harte Einheit des Modells ohne Arbeitszeit (Pflichtfeld, 6.4) — nur, was
        // geschrieben wird: an einem vereinbarten Tag faellt die Zeile des Modells weg.
        ...ohneArbeitszeit(verschmelzeMitPins(r.workouts, gepinnt)),
        // Ein Leistungstest des Modells mit Zielwert oder Bezug auf den letzten Wert (lib/testOhneZiel.ts).
        ...testsMitZielwert(verschmelzeMitPins(r.workouts, gepinnt)),
        // Eine Watt- oder Pace-Vorgabe ausserhalb ihres gerechneten Bands (lib/zielBaender.ts) — nur,
        // was das Modell schreibt: eine vereinbarte Zeile bleibt, wie sie ist.
        ...(wochenKontext?.kontext.zielbaender
          ? zielwertBefunde(r.workouts, wochenKontext.kontext.zielbaender, { ab: fenster.von, hauptFamilie: sportFamilie(profile.sport ?? undefined) }).map((b) => b.text)
          : []),
        // Tempo und Pulsgrenze derselben Einheit, die nicht zusammenpassen (lib/kontrollwert.ts, R-149).
        ...(wochenKontext?.kontext.kontrolle
          ? kontrollwertBefunde(r.workouts, wochenKontext.kontext.kontrolle, { ab: fenster.von, hauptFamilie: sportFamilie(profile.sport ?? undefined) }).map((b) => b.text)
          : []),
        // Eine harte Einheit in den zwei Tagen vor einem Pflichttermin (lib/pflichttermin.ts).
        ...pflichtterminBefunde(r.workouts, wochenKontext?.kontext.pflichttermine ?? [], { ab: fenster.von }).map((b) => b.text),
        // Eine Einheit, die eine gemeldete Beschwerde sperrt (lib/beschwerden.ts): der Code
        // ersetzte sie vor dem Schreiben ohnehin — der zweite Versuch gibt dem Coach die
        // Gelegenheit, die Woche selbst ohne die Sportart zu gestalten.
        ...sperrVerstoesseImVorschlag(verschmelzeMitPins(r.workouts, gepinnt), profile.beschwerden, { heute: today, hauptsport: profile.sport }),
        // Training trotz offener Krankheit (lib/krankheitSperre.ts) — auch das ersetzt der Code sonst selbst.
        ...krankheitsVerstoesse(verschmelzeMitPins(r.workouts, gepinnt), krankheit, {
          heute: today,
          gemacht: gemachteSlots(verschmelzeMitPins(r.workouts, gepinnt), { heute: today, hauptsport: profile.sport, heuteGemacht: heuteGemachtAus(activities, today) }),
        }),
        // R-85 (Frische-Hierarchie, Dirt-Bike-Pause), nur bei MX: gezaehlt wird, was ein
        // zweiter Versuch beheben kann. Vereinbarte Zeilen, feste Termine und die Einheit
        // einer Verabredung bleiben stehen — stehen beide Seiten fest, meldet es /plan.
        ...rennserieBefunde(serienZeilen(r), { sport: profile.sport, serien: rennserien, ab: fenster.von })
          .filter((b) => b.behebbar)
          .map((b) => b.text),
        // Ein Fahrtag an einem Tag, den der Athlet abgesagt hat (lib/verfuegbarkeit.ts) — nur,
        // was das Modell schreibt: ein vereinbarter Tag bleibt, dann sagt es /plan.
        ...fahrtagTrotzAbsage(
          verschmelzeMitPins(r.workouts, gepinnt).filter((w) => !gepinnt.some((g) => g.date === w.date)),
          profile.verfuegbarkeit,
          fenster.von,
        ).map((b) => b.text),
      ];
    } catch (err) {
      console.error(`Plan ${userId}: Vorschlag liess sich nicht gegen die Vorgaben zaehlen — er wird so geschrieben:`, err);
      return [];
    }
  };
  return { context, zaehlend, gemeinsameTermine, krankheit, wochenKontext, gepinnt };
}

async function neuplanungAusfuehren(
  userId: string,
  source: string,
  forcePush = false,
  budgetEndetUm?: number,
  direktErzwingen = false,
  art: PlanArt = "neuaufbau",
  darfKlein = false,
): Promise<PlanRegenerationResult> {
  const eingaben = await ladeEingaben(userId);
  const { stand, profile, oldWorkouts } = eingaben;
  const today = todayIsoZurich();
  // Das letzte Netz des Tors (lib/aufnahme.ts): alle Wege zu einem neuen Plan enden hier, auch der
  // Knopf auf /plan, die Wochenplanung und der Rueckfall nach einem Batch. Kein Modellaufruf.
  if (!torOffen(profile)) return { ok: false, ausgesetzt: true, error: torText(profile) };
  // Eine Woche anpassen statt alles neu zu planen, wo der Anlass das zulaesst. Dynamisch geladen: das
  // Modul braucht baueLage und wendePlanAn von hier.
  if (darfKlein && art === "neuaufbau") {
    const { kleineUmplanung } = await import("./umplanungAblauf");
    // Bricht sie ab, uebernimmt der Neuaufbau gleich: sonst scheiterte derselbe Anlass bei jedem Planlauf wieder.
    const klein = await kleineUmplanung({ userId, eingaben, today, forcePush, source, budgetEndetUm }).catch((err) => {
      console.error(`Umplanung ${userId} abgebrochen, der Neuaufbau uebernimmt:`, err);
      return null;
    });
    if (klein) return klein;
  }
  // ── DAS FENSTER KOMMT AUS DEMSELBEN ZEITPUNKT WIE DER ANKER ──────────────
  //
  // Welche Tage genau und welche als Vorschau geplant werden, haengt an der Uhr:
  // ab Sonntag 18 Uhr ist die naechste Woche dran (lib/planFenster.ts). Gerechnet
  // aus `stand`, demselben Zeitpunkt, der bei Erfolg der Anker wird — so zeigt die
  // Anzeige (genauBisAm liest den Anker) genau die Grenze, mit der hier geplant
  // wurde, auch wenn der Aufruf ueber 18 Uhr hinaus laeuft.
  const fenster = planFenster(stand, art);
  // Die Wochenplanung kann veraltet ankommen: zwischen Anstoss und Lauf hat ein
  // anderer Neuaufbau die Woche schon geplant (jeder ab Sonntag 18 Uhr plant sie
  // genau). Dann gibt es nichts zu tun — kein zweiter bezahlter Aufruf.
  if (art === "wochenplanung" && !wochenplanungFaellig(stand, profile.planLastRegeneratedAt).faellig) {
    console.log(`Wochenplanung fuer ${userId} entfaellt — die Woche ist schon geplant oder nicht mehr dran.`);
    return { ok: true };
  }
  const { context, zaehlend } = await baueLage(userId, eingaben, fenster, today);

  // ── NOTBREMSE ────────────────────────────────────────────────────────────
  //
  // Der Plan war der EINZIGE Modellaufruf des Projekts ohne diese Pruefung.
  // Alle anderen haben sie: lib/briefing.ts, lib/healthAlert.ts,
  // lib/nutrition.ts und lib/sync.ts rufen `darfProaktiv`,
  // hier stand nur `leseBudget` — und das waehlt bloss das Modell, es
  // verweigert nie.
  //
  // Ausgerechnet am groessten Posten. An der Abrechnungstabelle gemessen
  // (api_usage, 11.-23.08., dieselben vier Athleten): 35 Plan-Laeufe = 80.8
  // im Monat = 20 je Athlet, 4.58 $ von 11.88 $ Gesamtkosten — 39 %, mehr als
  // der gesamte Chat. Zwei Athleten standen dabei bei 87 % und 78 % ihres
  // Monatsbudgets.
  //
  // Die Folge war eine stille Verschlechterung in der falschen Reihenfolge:
  // laeuft ein Konto ueber, faellt zuerst der Morgengruss aus, dann die
  // Rueckmeldung nach dem Training — waehrend der Plan ungebremst
  // weiterlaeuft und das Budget aufbraucht, das jene gebraucht haetten.
  //
  // Die Schwelle ist bewusst die Notbremse (das Zehnfache des Budgets), nicht
  // eine Drosselung: ein Athlet ohne aktuellen Plan ist schlimmer als ein
  // teurer Plan. Was hier abgefangen wird, ist der Ausreisser — am 15.08.
  // liefen acht Laeufe an einem Tag.
  const budgetEntscheid = await darfProaktiv(userId, "plan");
  if (!budgetEntscheid.erlaubt) {
    console.warn(`Plan-Neuaufbau fuer ${userId} ausgesetzt: ${budgetEntscheid.nachricht}`);
    return { ok: false, ausgesetzt: true, error: budgetEntscheid.nachricht ?? "Budget aufgebraucht." };
  }

  // ── BATCH-WEG: halber Preis, dafuer asynchron ────────────────────────────
  // Die Plan-Erstellung ist der einzige Aufruf im Projekt, der nicht
  // zeitkritisch ist — der Athlet bekommt ohnehin sofort eine Zwischenantwort
  // ("wird im Hintergrund erstellt") und schaut spaeter auf /plan. Genau
  // dafuer ist die Batches API da.
  //
  // Zusaetzlicher Nebeneffekt, der mehr wiegt als der Preis: der Batch laeuft
  // NICHT in dieser Invocation und kann deshalb nicht am 60-Sekunden-Deckel
  // sterben — die Fehlerklasse, an der die Plan-Erstellung in den Sessions 20
  // und 31 zweimal gescheitert ist.
  if (!direktErzwingen) {
    const batchId = await startePlanBatch(userId, context, fenster);
    if (batchId) {
      // Den VERSUCH protokollieren, nicht erst das Ergebnis.
      //
      // Die Rotation im plan-review-Cron sortiert nach planLastAttemptAt.
      // Ohne diese Zeile bleibt der Wert alt, solange der Batch laeuft —
      // und faellt die Abholung aus (externer Cron weg), steht derselbe
      // Athlet in JEDEM Lauf wieder vorn. startePlanBatch hat keine Sperre
      // gegen einen bereits laufenden Batch, es entstuenden also
      // verwaiste, bezahlte Jobs. Dieselbe Buchfuehrung wie in
      // deferPlanRegeneration.
      await updateAthleteProfile(userId, { planLastAttemptAt: new Date() }).catch((err) =>
        console.error("planLastAttemptAt nach Batch-Start:", err),
      );
      return {
        ok: false,
        batchLaeuft: true,
        error: "Plan wird gerade erstellt — das dauert ein paar Minuten, dann steht er unter «Plan».",
      };
    }
    // Kein Batch moeglich (kein Schluessel, API-Fehler): weiter wie bisher.
  }

  // Routen wie der Batch-Weg: sonst laeuft der direkte Weg immer auf dem
  // starken Modell, unabhaengig von Budget-Stand und Modellwahl des Kontos.
  // Der Budget-Stand kommt aus der Notbremse oben statt aus einer zweiten
  // Abfrage — und ist damit garantiert derselbe, der die Entscheidung getragen
  // hat.
  // fremdErlaubt: der Direktweg laeuft ueber strukturierterAufruf (Text +
  // Schema, kein Anhang) — der kann fremde Modelle ausfuehren. Ohne diese
  // Zusage bliebe die GLM-Vorgabe aus Phase 1 wirkungslos und das Routing
  // lieferte weiter Sonnet.
  const planRouting = await routeFuerAthlet(userId, "plan", budgetEntscheid.budget, { fremdErlaubt: true });
  let result = await generatePlanFromKnowledge(context, fenster, budgetEndetUm, userId, planRouting.model, planRouting.reasoning || undefined, planRouting.maxTokens);
  // Was auch nach dem zweiten Versuch gegen eine Vorgabe steht: es kommt ins Protokoll. Ohne Plan
  // stehen zu lassen waere fuer den Athleten schlimmer; was die Sicherheit betrifft, ersetzt der
  // Code beim Schreiben ohnehin (lib/beschwerdenAblauf.ts, lib/krankheitAblauf.ts).
  let uebrig: string[] = [];

  // ── FESTE VEREINBARUNGEN: GENAU EIN ZWEITER VERSUCH ──────────────────────
  //
  // Ein Vorschlag, der eine Abmachung ueber Anzahl oder Tageszeit bricht, wird
  // einmal mit dem Befund zurueckgegeben. Behebbar ist das nur im Modell —
  // welche von zwei Einheiten an einem "hoechstens eine"-Tag weichen muss, ist
  // eine Trainingsentscheidung, keine Formatfrage. Genommen wird der zweite
  // Vorschlag nur, wenn er WENIGER Verstoesse hat UND mindestens dieselben
  // Tage plant — ein Plan, der den betroffenen Mittwoch einfach weglaesst, hat
  // auch weniger Verstoesse. Sonst bleibt der erste, und /plan meldet den Rest.
  //
  // Ein fehlendes Paar zaehlt nicht, wenn die Phase des Vorschlags weniger
  // begruendet (Taper, Deload): dort ist die Kuerzung die Absicht. Und der Weg
  // ueber die Batches API (nur Anthropic-Modelle) hat diesen Versuch nicht —
  // sein Ergebnis kommt erst Stunden spaeter in holePlanBatchErgebnis an.
  if (result.ok) {
    const erste = zaehlend(result);
    uebrig = erste;
    const restMs = budgetEndetUm ? budgetEndetUm - Date.now() : Number.POSITIVE_INFINITY;
    if (erste.length > 0 && restMs > ZWEITVERSUCH_MIN_MS + SCHREIBRESERVE_MS) {
      console.warn(`Plan ${userId}: Vorschlag verletzt ${erste.length} feste Vorgabe(n), zweiter Versuch. ${erste.join(" | ")}`);
      const korrektur =
        "\n\n## Dein erster Vorschlag bricht feste Vorgaben\n" +
        erste.map((t) => `- ${t}`).join("\n") +
        "\nErzeuge den GANZEN Plan noch einmal so, dass jede Vereinbarung und der Wochenvertrag oben eingehalten sind. Was nicht betroffen ist, darf bleiben, wie es war.";
      const zweite = await generatePlanFromKnowledge(
        context + korrektur,
        fenster,
        budgetEndetUm ? budgetEndetUm - SCHREIBRESERVE_MS : undefined,
        userId,
        planRouting.model,
        planRouting.reasoning || undefined,
        planRouting.maxTokens,
      );
      if (zweite.ok) {
        const danach = zaehlend(zweite);
        const nehmen = nimmZweitenVorschlag(result.workouts, erste.length, zweite.workouts, danach.length);
        console.log(`Plan ${userId}: zweiter Versuch ${danach.length} statt ${erste.length} Verstoesse — ${nehmen ? "genommen" : "verworfen"}.`);
        if (nehmen) {
          result = zweite;
          uebrig = danach;
        }
      }
    }
  }
  // HIER WIRD NICHT PROTOKOLLIERT — das tut die LLM-Schicht.
  //
  // Frueher stimmte das Gegenteil ("nur der Batch protokollierte"), und diese
  // Stelle war die Korrektur dazu. Seit generatePlanFromKnowledge ueber
  // strukturierterAufruf laeuft (lib/llm/strukturiert.ts), schreibt die
  // Schicht die Zeile selbst — mit Anbieter und Dauer, die es hier gar nicht
  // gibt. Beides zusammen ergab ZWEI Zeilen fuer einen Aufruf: identische
  // Tokenzahlen, Sekundenbruchteile auseinander, die zweite mit
  // provider=null. In Produktion 8.3 % zu hohe Plan-Kosten — und der
  // Budget-Waechter sah sie ebenso.
  //
  // Der Batch-Weg (lib/planBatch.ts) protokolliert weiterhin selbst: er
  // umgeht die Schicht und reicht seine Requests direkt bei der Batches-API
  // ein, dort gibt es also nichts, was fuer ihn buchen koennte.
  if (!result.ok) {
    // JEDER Versuch (Erfolg oder Misserfolg) wird hier festgehalten, sichtbar
    // auf /plan — vorher hing die Sichtbarkeit eines Fehlschlags komplett
    // davon ab, ob das Modell im Chat zufällig konkret genug darüber
    // berichtete (das Tool-Result landet nur als Kontext beim Modell, nicht
    // garantiert wortgetreu beim Athleten).
    await recordRegenerationOutcome(userId, result.error);
    return result;
  }

  return wendePlanAn(userId, result, forcePush, oldWorkouts, fenster, source, stand, uebrig);
}

// Die Garmin-Phase als eigener Schritt — aufgerufen aus der internen Route im
// Modus "watch" (app/api/internal/plan-regenerate), also in einer eigenen
// Invocation mit eigenem Zeitbudget.
//
// GARMIN NUR MIT VERBINDUNG UND FREIGABE — hier, nicht beim Ausloeser.
//
// pushEligibleWorkoutsToWatch prueft beides nicht; es verliess sich darauf,
// dass jeder Ausloeser es tut. Die Route wird aber auch fuer den Kalender und
// fuer Intervals, Wahoo und COROS angestossen. Belegt am 29.10.2026 an einem
// Konto ganz ohne Garmin (Apple Health, WhatsApp): sechs Einheiten standen
// seit dem 25.10. auf „Garmin-Sitzung abgelaufen — bitte neu verbinden“, auf
// /plan, im Dashboard und im Kontext des Coachs. Und wer Garmin MIT
// ausgeschaltetem Auto-Push hat und Intervals verbindet, haette ungefragt
// Einheiten ueber die inoffizielle Anbindung bekommen — genau das
// Konto-Risiko, fuer das der Schalter existiert.
//
// `garminFreigabe` traegt die ausdrueckliche Freigabe des Ausloesers
// (forcePush: der Athlet hat die Neuplanung selbst angestossen). Ohne sie
// entscheidet der Auto-Push.
export async function syncPlanToWatch(userId: string, opts: { garminFreigabe?: boolean } = {}): Promise<void> {
  try {
    // Dieselbe Antwort wie im Push selbst (hatGarminVerbindung, lib/repo.ts).
    if ((await hatGarminVerbindung(userId)) && (opts.garminFreigabe || (await getGarminAutoPush(userId)))) {
      await pushEligibleWorkoutsToWatch(userId);
    }
  } catch (err) {
    console.error(`syncPlanToWatch fehlgeschlagen für User ${userId}:`, err);
  }
  // Die Fern-Ziele (Intervals.icu, spaeter Wahoo/Apple) laufen daneben, nicht
  // danach in einer eigenen Invocation: sie sprechen offizielle APIs mit
  // grosszuegigen Ratengrenzen, kosten also weder Zeitbudget noch Risiko wie
  // die inoffizielle Garmin-Anbindung. pusheAlleZiele wirft nie.
  const { pusheAlleZiele } = await import("./uhr/zieleLauf");
  await pusheAlleZiele(userId);
}

// Gemeinsamer "fire in the background"-Wrapper für alle drei Auslöser
// (Chat-Tool in lib/planTool.ts, /profil in lib/actions.ts, der manuelle
// "Jetzt anpassen"-Button auf /plan) — regeneratePlanFromFullContext ist ein
// weiterer Sonnet-Aufruf mit bis zu 16000 Tokens; synchron abgewartet und
// zusammen mit anderen Aufrufen in derselben Anfrage (Tool-Use-Schleife,
// mehrere PDF-Extraktionen) hat das ein reales FUNCTION_INVOCATION_TIMEOUT
// ausgelöst (Session 11).
//
// WICHTIG (Nachtrag): der ursprüngliche Fix — regeneratePlanFromFullContext
// direkt in Next.js' after() laufen zu lassen — hat dasselbe Problem nur
// verschoben, nicht gelöst. after() gewährt KEIN zusätzliches Zeitbudget:
// die Gesamtlaufzeit (sichtbare Antwort + after()-Callback) bleibt weiterhin
// durch das maxDuration DER AUSLÖSENDEN ROUTE begrenzt (60s). Live an
// echten Produktionsdaten bestätigt: zwei per Chat ausgelöste Regenerierungen
// blieben tagelang spurlos wirkungslos (plan_last_regenerated_at blieb
// unverändert, kein Fehler protokolliert) — ein harter Vercel-Timeout killt
// die Function, BEVOR irgendein try/catch greifen kann.
//
// Fix: after() ruft regeneratePlanFromFullContext NICHT mehr direkt auf,
// sondern stösst per HTTP nur den DISPATCH zu app/api/internal/plan-
// regenerate an — diese Route läuft als GANZ EIGENE, frisch getaktete
// Vercel-Invocation mit vollem 60s-Budget, unabhängig davon, wie viel Zeit
// die auslösende Anfrage bereits verbraucht hat. Der Dispatch-Fetch selbst
// wartet nur kurz (10s) auf den Verbindungsaufbau, nicht auf das Ergebnis
// der eigentlichen (womöglich lang laufenden) Neuplanung — ein Timeout hier
// ist der ERWARTETE Normalfall, kein Fehler.
/**
 * Anstoesse, die in DIESEM Prozess noch nicht abgeschickt sind — je Athlet einer.
 *
 * ── WARUM DAS NOETIG IST (gemessen, 11.08.2026) ─────────────────────────────
 * Der Athlet trug abends vier Fussballmatches ein. `manage_races` stoesst bei
 * JEDER Operation eine Neuplanung an — also viermal in derselben Minute. In
 * der Abrechnung stehen fuer diesen Abend zwei durchgelaufene Plan-Aufrufe zu
 * je 0.226 $. Das war der GROESSTE Sonnet-Posten des Tages (0.45 $ von 0.70 $),
 * und beide erzeugten denselben Plan.
 *
 * ── UND WARUM NICHT MEHR VERWERFEN (30.11.2026) ─────────────────────────────
 * Hier stand eine 90-Sekunden-Sperre je Prozess und in der Datenbank. Sie fasste
 * nicht nur die vier Aufrufe EINER Runde zusammen, sondern verwarf auch jeden
 * Klick der naechsten anderthalb Minuten — waehrend der laufende Neuaufbau seine
 * Eingaben laengst gelesen hatte. Konto 9bb8c1ed: ein Velo-Plan und danach ein
 * Laufplan aus Zwischenstaenden von /profil, und ein verschluckter Auftrag aus dem
 * Chat (lib/planAnstoss.ts erzaehlt es ganz).
 *
 * Jetzt fasst der Prozess nur zusammen, was noch nicht abgeschickt ist: ein
 * weiterer Anstoss, waehrend der erste auf sein after() wartet, faehrt mit (der
 * Neuaufbau liest seine Eingaben ohnehin erst danach). Alles andere entscheidet der
 * Nachlauf in der eigenen Invocation (planeNachAnstoss): er wartet auf einen
 * laufenden Neuaufbau und plant danach genau einmal mit dem neusten Stand.
 */
const offeneAnstoesse = new Map<string, OffenerAnstoss>();
/**
 * Wird sein Plan gerade neu gemacht, oder gleich? Dann stimmt der Plan, den der Coach vor sich hat, in ein paar
 * Minuten nicht mehr. Im selben Zug ist der Anstoss noch nicht abgeschickt, danach steht er in der Datenbank.
 */
export async function neuaufbauLaeuft(userId: string): Promise<boolean> {
  // Befristet: lief das after() eines Anstosses nie, bliebe er sonst fuer immer offen.
  const offen = offeneAnstoesse.get(userId);
  if (offen && Date.now() - offen.angestossenUm < NEUAUFBAU_LAEUFT_MS) return true;
  const lage = await ladeAnstossLage(userId).catch(() => null);
  return lage != null && laeuftNeuaufbau(lage, Date.now(), PLAN_SPERRE_GILT_MS);
}

/** Fremde Anstoesse (Trainingspartner) dieses Prozesses — nur fuer ihren Mindestabstand. */
const fremdeAnstoesse = new Map<string, number>();
/** Anstoss aus einem fremden Konto (Trainingspartner): hoechstens so oft. */
export const FREMD_ANSTOSS_MINDESTABSTAND_MS = 30 * 60_000;

export function deferPlanRegeneration(
  userId: string,
  source: string,
  forcePush = false,
  /** Direkt rechnen statt ueber die Batches API — fuer den Batch-Rueckfall. */
  direktErzwingen = false,
  /**
   * NUR fuer den Anstoss aus einem FREMDEN Konto (Trainingspartner): hoechstens einer
   * je Abstand, der Rest wird verworfen — sonst koennte ein Freund durch Anlegen und
   * Loeschen bezahlte Neuaufbauten auf das Budget des anderen ausloesen. Was die Sperre
   * verwirft, holt die Planpflege nach (planRefreshNeed, Ausloeser "gemeinsame
   * Einheit"). Ein eigener Anstoss (0, der Standard) wird nie verworfen (30.11.2026).
   */
  mindestabstandMs = 0,
  /** Der Anlass betrifft eine Woche (deferUmplanung). Faehrt ein anderer mit, gilt der Neuaufbau. */
  klein = false,
): void {
  // Der Zeitpunkt NACH dem Schreiben des Ausloesers — jeder Aufrufer ruft hier erst,
  // wenn seine Aenderung in der Datenbank steht. Ein Neuaufbau, der danach liest, sieht sie.
  const angestossenUm = Date.now();
  // Kam er aus einer Antwort des Coachs, erfaehrt er danach, was sich geaendert hat (lib/planMeldungPflege.ts meldeNachGespraech).
  const gespraech = laufendesGespraech();
  const grund = gespraech ? (gespraech.grund ?? gespraechsGrund(source)) : null;
  if (gespraech) gespraech.angestossen = true;

  if (mindestabstandMs > 0) {
    const zuletzt = fremdeAnstoesse.get(userId);
    if (zuletzt != null && Date.now() - zuletzt < mindestabstandMs) {
      console.log(`Plan-Neuplanung fuer ${userId} uebersprungen ("${source}") — fremder Anstoss vor ${Math.round((Date.now() - zuletzt) / 1000)}s.`);
      return;
    }
    fremdeAnstoesse.set(userId, angestossenUm);
  } else {
    const offen = offeneAnstoesse.get(userId);
    if (offen) {
      offeneAnstoesse.set(userId, nimmAnstossAuf(offen, { quelle: source, forcePush, direktErzwingen, klein, angestossenUm, grund }));
      console.log(`Plan-Neuplanung fuer ${userId}: "${source}" faehrt mit dem offenen Anstoss mit.`);
    } else {
      offeneAnstoesse.set(userId, { quellen: [source], forcePush, direktErzwingen, klein, angestossenUm, ...(grund ? { gruende: [grund] } : {}) });
    }
  }
  // JEDER Anstoss registriert sein after(), auch der mitfahrende: das erste, das laeuft, schickt
  // alles Offene ab (unten), die anderen schweigen. Vorher kehrte ein Anstoss innert 30 s ohne
  // after() zurueck und hing am after() des ersten — kam er aus einer anderen Anfrage, wartete er
  // auf deren Ende (eine lange Chat-Antwort), und lief jenes after() nie, ging er verloren.

  after(async () => {
    let anstoss: OffenerAnstoss;
    if (mindestabstandMs > 0) {
      anstoss = { quellen: [source], forcePush, direktErzwingen, klein, angestossenUm };
    } else {
      // Was bis jetzt dazukam, faehrt mit; ein spaeterer Anstoss beginnt einen eigenen. Ist keiner
      // mehr offen, hat ein frueheres after() ihn schon abgeschickt — mit diesem darin, denn er
      // wurde beim Aufruf aufgenommen. Ein zweites Abschicken waere ein doppelter Nachlauf (und
      // nach "erledigt" ein zweiter Abgleich mit der Uhr).
      const offen = offeneAnstoesse.get(userId);
      if (!offen) return;
      anstoss = offen;
      offeneAnstoesse.delete(userId);
    }
    const quelle = anstoss.quellen.join(" + ");
    let darfKlein = false;

    // ── WAEHREND DES KENNENLERNENS WIRD NICHT GEPLANT ──────────────────────
    //
    // An einem echten Konto nachgemessen (17.08., Registrierung 17:58): das
    // Kennenlernen lief von 18:04 bis 18:31, und die EINZIGE Neuplanung lief
    // um 18:18:35 — ausgeloest davon, dass der Coach Ziel und Wochenstunden
    // eintrug. Zu dem Zeitpunkt waren Geburtsjahr, der hochgeladene Plan des
    // bisherigen Coachs, der abgetippte Wochenplan und die Gym-Verschiebung
    // noch nicht bekannt. Genau die Angaben also, auf die es beim Planen
    // ankommt.
    //
    // Und danach kam nichts mehr: `plan_last_regenerated_at` steht bis heute
    // auf 18:18:35. Der Plan des Athleten beruht dauerhaft auf dem
    // Zwischenstand nach Frage 5 von 11.
    //
    // Das Problem ist also nicht "zu oft", sondern "einmal zu frueh, und dann
    // gesperrt". Deshalb die Sperre HIER und nicht in den vier Ausloesern
    // (settingsTool, raceTool, planEditTool, submitAthleteKnowledgeAction) —
    // jeder kuenftige Ausloeser erbt sie, ohne dass jemand daran denken muss.
    //
    // Der Abschluss selbst kommt durch: settingsTool schreibt das Profil
    // (inkl. coachIntroCompleted) VOR diesem Aufruf, die Pruefung sieht also
    // bereits true. Eine Ausnahme braucht es nicht.
    try {
      const profil = await getAthleteProfile(userId);
      if (!profil.coachIntroCompleted) {
        console.log(`Plan-Neuplanung fuer ${userId} uebersprungen ("${quelle}") — Kennenlernen laeuft noch.`);
        // Der fremde Abstand gilt nur fuer einen Anstoss, der wirklich hinausging.
        if (mindestabstandMs > 0) fremdeAnstoesse.delete(userId);
        return;
      }
      // Das Tor der Aufnahme (lib/aufnahme.ts), aus demselben Grund an derselben Stelle: ein neues
      // Konto bekommt seinen ERSTEN Plan erst, wenn Rolle und Zeit bekannt sind. Wer schon einen
      // Plan hat oder vor der Aufnahme eingerichtet war, kommt immer durch.
      if (!torOffen(profil)) {
        console.log(`Plan-Neuplanung fuer ${userId} uebersprungen ("${quelle}") — Aufnahme unvollstaendig.`);
        if (mindestabstandMs > 0) fremdeAnstoesse.delete(userId);
        return;
      }
      // Hier und nicht spaeter gefragt: der Vermerk unten loescht den Fehler (siehe reichtUmplanung).
      darfKlein = anstoss.klein && !profil.planLastRegenerationError;
    } catch (err) {
      // Profil nicht ladbar: lieber planen als gar nichts tun.
      console.error(`Plan-Neuplanung fuer ${userId}: Profil-Pruefung fehlgeschlagen, planne trotzdem:`, err);
    }

    // Den VERSUCH sofort protokollieren, bevor irgendetwas schiefgehen kann.
    // Ohne das sah /plan nach einem verpufften Hintergrund-Lauf weiterhin den
    // letzten ERFOLG von vor Tagen — der Athlet konnte also nicht erkennen,
    // dass seine Anweisung nie angekommen ist (live genau so passiert: der
    // Coach kündigte eine Umplanung an, plan_last_regenerated_at blieb drei
    // Tage alt, kein Fehler). Die eigentliche Neuplanung überschreibt diesen
    // Eintrag gleich darauf mit Erfolg oder konkretem Fehler.
    //
    // Nur den Versuch vermerken, keinen Fehler erfinden: ist der Zeitstempel frisch
    // und steht kein Ergebnis daneben, zeigt /plan "laeuft gerade"; bleibt er stehen,
    // wird daraus "angestossen, aber nicht zurueckgekommen".
    try {
      if (mindestabstandMs > 0) {
        // Der fremde Anstoss: atomar ueber Instanzen hinweg hoechstens einer je Abstand.
        const frei = await beanspruchePlanAnstoss(userId, mindestabstandMs);
        if (!frei) {
          console.log(`Plan-Neuplanung fuer ${userId} uebersprungen ("${quelle}") — laut Datenbank vor <${Math.round(mindestabstandMs / 1000)} s bereits angestossen.`);
          return;
        }
      } else {
        // Der eigene: vermerkt, nie verworfen — der Nachlauf entscheidet (planeNachAnstoss).
        await vermerkePlanAnstoss(userId);
      }
    } catch {
      // Reine Buchfuehrung — darf den Dispatch nie verhindern.
    }

    await dispatchInternal(userId, {
      source: quelle,
      forcePush: anstoss.forcePush,
      direktErzwingen: anstoss.direktErzwingen,
      angestossenUm: anstoss.angestossenUm,
      ...(darfKlein ? { klein: true } : {}),
      ...(anstoss.gruende ? { gespraech: anstoss.gruende.join(" ") } : {}),
    });
  });
}

/**
 * Ein Anstoss, dessen Anlass eine Woche betrifft und in der Datenbank steht, wenn er hier ankommt: ein
 * abgesagter Fahrtag, eine Verabredung, eine Beschwerde (lib/umplanung.ts umplanungsAnlaesse). Was keine
 * Spur laesst (geloescht, abgeschlossen, im Gespraech vereinbart), geht ueber deferPlanRegeneration.
 */
export function deferUmplanung(userId: string, source: string, forcePush = false, mindestabstandMs = 0): void {
  deferPlanRegeneration(userId, source, forcePush, false, mindestabstandMs, true);
}

/**
 * Der Nachlauf eines Anstosses, in der eigenen Invocation (app/api/internal/plan-regenerate).
 *
 * Wartet auf einen laufenden Neuaufbau und eine kurze Ruhe der Einstellungen, plant dann
 * selbst — oder gar nicht, wenn ein Lauf die Eingaben schon nach dem Anstoss gelesen hat
 * (lib/planAnstoss.ts naechsterAnstossSchritt). Hatte der Anstoss die Uhr freigegeben
 * (forcePush) und plante ein anderer Lauf fuer ihn, geht die Freigabe danach an die Uhr —
 * sonst verloere ein Wunsch aus dem Chat seine Freigabe an einen Klick auf /profil.
 */
export async function planeNachAnstoss(
  userId: string,
  a: { source: string; forcePush: boolean; direktErzwingen: boolean; angestossenUm: number; budgetEndetUm: number; klein?: boolean; gespraech?: string },
): Promise<PlanRegenerationResult & { nachlauf?: "erledigt" | "verpasst" | "aufgegeben" }> {
  // Fuer den Neuaufbau selbst bleibt genug Zeit: hoechstens ANSTOSS_WARTEN_MAX_MS warten,
  // und nie so lange, dass dem Modellaufruf weniger als die Haelfte des Budgets bliebe.
  const frist = Math.min(Date.now() + ANSTOSS_WARTEN_MAX_MS, a.budgetEndetUm - (a.budgetEndetUm - Date.now()) / 2);
  // Der Beginn des letzten Laufs, der die Sperre nach dem Anstoss hielt (lib/planAnstoss.ts).
  let laufNachAnstossSeit: number | null = null;
  for (;;) {
    let lage: Awaited<ReturnType<typeof ladeAnstossLage>>;
    try {
      lage = await ladeAnstossLage(userId);
    } catch (err) {
      // Ein Aussetzer der Datenbank (Pooler) beendet das Warten nicht: bis zu 100 Blicke in fuenf
      // Minuten, einer davon darf scheitern (Review 30.11.2026). Erst an der Frist ist Schluss.
      console.warn(`Plan-Nachlauf fuer ${userId}: Blick auf die Datenbank fehlgeschlagen, naechster Versuch:`, err);
      if (Date.now() + ANSTOSS_TAKT_MS > frist) return { ok: false, nachlauf: "aufgegeben", error: "Der Neuaufbau konnte nicht nachgeholt werden." };
      await new Promise((r) => setTimeout(r, ANSTOSS_TAKT_MS));
      continue;
    }
    if (!lage) return { ok: false, error: "Kein Profil zu diesem Konto." };
    const schritt = naechsterAnstossSchritt(lage, a.angestossenUm, { jetzt: Date.now(), sperreGiltMs: PLAN_SPERRE_GILT_MS, laufNachAnstossSeit, klein: a.klein });
    if (schritt.art === "erledigt") {
      console.log(`Plan-Nachlauf fuer ${userId} ("${a.source}"): ein Neuaufbau hat danach gelesen — erledigt.`);
      if (a.forcePush) await syncPlanToWatch(userId, { garminFreigabe: true }).catch((err) => console.error(`Plan-Nachlauf ${userId}: Uhr-Freigabe fehlgeschlagen:`, err));
      return { ok: true, nachlauf: "erledigt" };
    }
    if (schritt.art === "verpasst") {
      console.warn(`Plan-Nachlauf fuer ${userId} ("${a.source}"): der Neuaufbau nach dem Anstoss ist gescheitert — die Planpflege holt nach.`);
      return { ok: false, nachlauf: "verpasst", error: "Der Neuaufbau nach diesem Anstoss ist gescheitert." };
    }
    if (schritt.art === "warten") {
      if (schritt.grund === "lauf" && schritt.nachDemAnstoss) laufNachAnstossSeit = Math.max(laufNachAnstossSeit ?? 0, schritt.sperreSeit);
      if (Date.now() + schritt.ms > frist) {
        console.warn(`Plan-Nachlauf fuer ${userId} ("${a.source}"): nach ${Math.round((Date.now() - a.angestossenUm) / 1000)} s aufgegeben (${schritt.grund === "lauf" ? "ein Neuaufbau haelt die Sperre" : "keine Ruhe auf /profil"}) — die Planpflege holt nach.`);
        return { ok: false, nachlauf: "aufgegeben", error: "Der Neuaufbau konnte nicht nachgeholt werden." };
      }
      await new Promise((r) => setTimeout(r, schritt.ms));
      continue;
    }
    // Selbst planen: der Versuch gilt ab jetzt (/plan zeigt "laeuft gerade").
    await vermerkePlanAnstoss(userId).catch(() => undefined);
    const r = await mitAusloeser(a.gespraech, () => regeneratePlanFromFullContext(userId, a.source, a.forcePush, a.budgetEndetUm, a.direktErzwingen, "neuaufbau", a.klein));
    // Zwischen dem Blick und der Sperre kam ein anderer: dann auf ihn warten. Einen Takt Pause,
    // denn ein Lauf im selben Prozess setzt seine Sperre in der Datenbank erst gleich.
    if ("laeuftBereits" in r && r.laeuftBereits) {
      if (Date.now() + ANSTOSS_TAKT_MS > frist) return { ...r, nachlauf: "aufgegeben" };
      await new Promise((res) => setTimeout(res, ANSTOSS_TAKT_MS));
      continue;
    }
    return r;
  }
}

// Stösst die interne Route an, ohne auf ihr Ergebnis zu warten.
//
// Reihenfolge bewusst: APP_URL (falls vom Nutzer korrekt in Vercels Env-Vars
// gesetzt) zuerst, sonst Vercels EIGENE, immer automatisch gesetzte
// VERCEL_URL (garantiert die echte Domain DIESES Deployments, unabhängig
// davon, ob APP_URL dort überhaupt konfiguriert wurde). localhost nur als
// letzter Fallback für die lokale Entwicklung.
//
// Der Fetch wartet nur kurz auf den Verbindungsaufbau, nicht auf das
// Ergebnis — ein Timeout hier ist der ERWARTETE Normalfall. Dass das
// Grundmuster trägt, ist inzwischen belegt: bei der letzten Messung lief die
// angestossene Invocation nachweislich 58 Sekunden weiter, lange nachdem der
// auslösende Fetch abgebrochen war.
// Stoesst den Uhr-Abgleich in einer EIGENEN Invocation an (Session-31-Muster:
// 10-20 Garmin-Requests plus Struktur-Erzeugung gehoeren nie ins Zeitbudget
// des Ausloesers). Kurzes Warte-Timeout: der Request ist nach dem
// Verbindungsaufbau draussen, die Ziel-Invocation arbeitet weiter.
export function dispatchWatchSync(userId: string): Promise<void> {
  // Mindestabstand wie bei deferPlanRegeneration. Ein Chat-Zug mit mehreren
  // Plan-Operationen loest sonst mehrere Abgleiche in derselben Sekunde aus,
  // und jeder davon geht 10-20 Requests gegen Garmins inoffizielle
  // Schnittstelle. Die eigentliche Doppel-Sicherung sitzt zwar tiefer
  // (beanspruchePush pro Einheit), aber die spart die Invocation nicht — hier
  // schon.
  const zuletzt = letzteWatchAnstoesse.get(userId) ?? 0;
  const jetzt = Date.now();
  if (jetzt - zuletzt < WATCH_ANSTOSS_MINDESTABSTAND_MS) return Promise.resolve();
  letzteWatchAnstoesse.set(userId, jetzt);
  return dispatchInternal(userId, { mode: "watch" }, 4_000);
}

// Prozessspeicher, bewusst: der Anstoss geht immer aus EINER Invocation raus
// (Chat-Zug, Seitenaufruf, Cron-Tick), und der realistische Kollisionsfall ist
// der mehrfache Anstoss aus genau dieser einen. Gegen invocation-uebergreifende
// Kollisionen wirkt die DB-Reservierung in beanspruchePush.
const letzteWatchAnstoesse = new Map<string, number>();
const WATCH_ANSTOSS_MINDESTABSTAND_MS = 20_000;

/**
 * Stoesst die Wochenplanung eines Athleten in einer EIGENEN Invocation an
 * (app/api/internal/plan-regenerate) — ein Neuaufbau braucht 30-70 Sekunden, und
 * am Sonntagabend sind alle Konten dran (lib/wochenplanung.ts). Ob sie faellig ist,
 * hat der Aufrufer entschieden und atomar beansprucht; die Route prueft es vor dem
 * Modellaufruf noch einmal (neuplanungAusfuehren).
 */
/**
 * Den ersten Plan nachholen (lib/wochenplanung.ts ersterPlanAnstossen): ein
 * gewoehnlicher Neuaufbau ab heute in einer eigenen Invocation, 4 Sekunden
 * Wartezeit wie bei der Wochenplanung.
 */
export function dispatchErsterPlan(userId: string): Promise<void> {
  return dispatchInternal(userId, { source: "Erster Plan (nachgeholt)" }, 4_000);
}

export function dispatchWochenplanung(userId: string): Promise<void> {
  // 4 statt 10 Sekunden Wartezeit, wie beim Uhr-Abgleich: der Takt stoesst bis zu
  // zehn Konten nacheinander an, und die Antwort der Zielroute kommt ohnehin erst
  // nach dem Neuaufbau — die Invocation laeuft nach dem Abbruch weiter.
  return dispatchInternal(userId, { source: "Wochenplanung", wochenplanung: true }, 4_000);
}

function dispatchInternal(
  userId: string,
  payload: {
    source?: string;
    forcePush?: boolean;
    mode?: "plan" | "watch";
    direktErzwingen?: boolean;
    wochenplanung?: boolean;
    /** Der Zeitpunkt des Anstosses (deferPlanRegeneration) — die Route plant dann als Nachlauf (planeNachAnstoss). */
    angestossenUm?: number;
    /** Die Umplanung der Woche reicht (deferUmplanung). */
    klein?: boolean;
    /** Kam der Anstoss aus dem Gespraech: warum neu geplant wird, in einem Satz fuer ihn. */
    gespraech?: string;
  },
  timeoutMs = 10_000,
): Promise<void> {
  const appUrl =
    process.env.APP_URL ?? (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000");
  return fetch(`${appUrl}/api/internal/plan-regenerate`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...internerAuthHeader() },
    body: JSON.stringify({ userId, ...payload }),
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  }).then(
    () => undefined,
    (err) => {
      // Der Abbruch nach timeoutMs ist der Normalfall: die Zielroute rechnet in einer
      // eigenen Invocation weiter, nur ihre Antwort wird nicht abgewartet. Als Fehler
      // geloggt stand er bei Vercel als eigene Fehlergruppe je Athlet — mit der
      // Wochenplanung (12.11.2026) jeden Sonntag rund zwoelf neue. Ein echter Fehler
      // (keine Verbindung, falsche Adresse) bleibt ein Fehler.
      const name = (err as { name?: unknown } | null)?.name;
      if (name === "TimeoutError" || name === "AbortError") {
        console.log(`dispatchInternal (${payload.mode ?? "plan"}) für User ${userId}: angestossen, Antwort nicht abgewartet (${timeoutMs} ms).`);
        return;
      }
      console.error(`dispatchInternal (${payload.mode ?? "plan"}) für User ${userId} fehlgeschlagen:`, err);
    },
  );
}

export async function recordRegenerationOutcome(
  userId: string,
  error: string | null,
  currentPhase?: PlanPhase,
  macroOutlook?: MacroWeekOutlook[],
  /**
   * Wann der Lauf seine Eingaben las. Bei Erfolg der Anker — und dann auch der
   * Versuch, sonst hielte planVersuchLage (Versuch juenger als Anker) den Lauf
   * fuer noch offen. Ohne Wert (Batch-Weg) gilt wie bisher "jetzt".
   */
  stand?: Date,
  /**
   * Der Montag der Woche, die das Label meint (die erste ganze Woche des Fensters), sonst
   * null. Nur zusammen mit dem Label geschrieben (athlete_profiles.plan_phase_woche): daran
   * pruefen /plan, Edit-Werkzeug, Netz und Chat eine "Entlastungswoche" wie der Neuaufbau.
   */
  phaseWoche?: string | null,
): Promise<void> {
  const jetzt = new Date();
  const anker = !error && stand ? stand : jetzt;
  try {
    await updateAthleteProfile(userId, {
      // Der VERSUCH wird immer festgehalten — daran haengen die Reihenfolge im
      // Cron und die Wiederhol-Sperre.
      planLastAttemptAt: anker,
      // Der ANKER nur bei Erfolg. Vorher setzte ihn auch ein Fehlschlag und
      // sogar der blosse Anstoss: damit stellte jeder gescheiterte Lauf die
      // Turnusuhr zurueck (PLAN_MAX_AGE_DAYS) und liess einen Makro-Ausblick
      // wieder aktuell aussehen, den niemand angefasst hatte. Ein dauerhaft
      // scheiternder Neuaufbau wurde so NIE als veraltet erkannt — die
      // Buchfuehrung verdeckte genau den Zustand, den sie sichtbar machen soll.
      ...(error ? {} : { planLastRegeneratedAt: anker }),
      planLastRegenerationError: error,
      // Nur bei Erfolg mitgegeben — ein Fehlschlag darf die zuletzt bekannte,
      // vom Coach bestimmte Phase nicht überschreiben/löschen.
      ...(currentPhase ? { planPhaseLabel: currentPhase.label, planPhaseFocus: currentPhase.focus, planPhaseWoche: phaseWoche ?? null } : {}),
      ...(macroOutlook ? { planMacroOutlook: macroOutlook } : {}),
    });
  } catch (err) {
    // Diese Buchführung darf selbst bei einem Fehler nicht die eigentliche
    // Rückmeldung an den Aufrufer verhindern — nur loggen.
    console.error(`recordRegenerationOutcome fehlgeschlagen für User ${userId}:`, err);
  }
}

/**
 * Eine Woche ist umgeplant oder angesehen und fuer gut befunden (lib/umplanungAblauf.ts). Der Anker des
 * Neuaufbaus, Phase und Ausblick bleiben: sie gehoeren dem ganzen Plan.
 */
export async function vermerkeUmplanung(userId: string, stand: Date): Promise<void> {
  try {
    await updateAthleteProfile(userId, { planUmgeplantAm: stand, planLastAttemptAt: stand, planLastRegenerationError: null });
  } catch (err) {
    console.error(`vermerkeUmplanung fehlgeschlagen für User ${userId}:`, err);
  }
}

/**
 * Wendet ein fertiges Plan-Ergebnis an — gemeinsam fuer den Direktweg und
 * den Batch-Weg.
 *
 * Extrahiert, weil der Batch das Ergebnis MINUTEN spaeter in einer ganz
 * anderen Invocation bekommt: ohne diese Funktion muesste der komplette
 * Anwendungs-Teil (Uhr aufraeumen, Zeilen ersetzen, Ergebnis protokollieren,
 * Uhr/Kalender anstossen) ein zweites Mal existieren — und zwei Kopien
 * waeren zwei Wege, auf denen ein Plan halb angewendet werden kann.
 */
/** Der Neuaufbau der Nacht: ohne Zutun des Athleten — was er aendert, sagt ihm die Nachricht (lib/planMeldung.ts). */
export const PLANPFLEGE = "automatische Planpflege";

/** Was geschrieben wird: die Zeilen, und beim Neuaufbau Phase und Ausblick. Ohne sie bleiben die, die gelten. */
type PlanZumSchreiben = PlanVorschlag & { macroOutlook?: MacroWeekOutlook[] };

/** Ein Vorgang im Protokoll (lib/planProtokoll.ts); was darin sperrt oder ersetzt, steht mit eigenem Grund. */
export async function wendePlanAn(
  ...args: [
    userId: string,
    result: PlanZumSchreiben,
    forcePush: boolean,
    oldWorkouts?: Awaited<ReturnType<typeof getPlannedWorkouts>>,
    fenster?: PlanFenster,
    source?: string,
    stand?: Date,
    /** Vorgaben, die der Vorschlag bricht und die kein zweiter Versuch behob. */
    uebrig?: readonly string[],
    /** `result` nennt nur die Tage, die sich aendern (lib/umplanung.ts); jede andere Zeile bleibt. */
    nurGenannteTage?: boolean,
  ]
): Promise<PlanRegenerationResult> {
  const quelle = args[5] ?? "Neuplanung";
  const geschrieben = await mitPlanProtokoll(
    args[0],
    neuaufbauVorgang(quelle, quelle === PLANPFLEGE),
    () => {
      vermerkeKonflikt(args[7] ?? []);
      const [userId, result, forcePush, oldWorkouts, fenster, source, stand, , nurGenannteTage] = args;
      return schreibePlan(userId, result, forcePush, oldWorkouts, fenster, source, stand, nurGenannteTage);
    },
  );
  // Was an dem Plan, der jetzt gilt, noch gegen die Pruefung steht (Messgroessen auf /admin/technik).
  if (geschrieben.ok) await zaehleGeliefertenPlan(args[0], args[4]);
  return geschrieben;
}

async function schreibePlan(
  userId: string,
  result: PlanZumSchreiben,
  forcePush: boolean,
  /** Zum Aufraeumen der alten Uhr-Eintraege; leer = nichts aufzuraeumen. */
  oldWorkouts: Awaited<ReturnType<typeof getPlannedWorkouts>> = [],
  /**
   * Die Tage, fuer die der Plan entstand (lib/planFenster.ts). Geschrieben wird
   * ab `von`, und nur, was in das Fenster faellt — ein Tag davor (der Sonntag bei
   * der Wochenplanung) bleibt, wie er ist.
   */
  fenster: PlanFenster = planFenster(new Date()),
  source = "Neuplanung",
  /** Wann die Eingaben gelesen wurden — wird bei Erfolg der Anker (siehe neuplanungAusfuehren). */
  stand?: Date,
  nurGenannteTage = false,
): Promise<PlanRegenerationResult> {
  const today = todayIsoZurich();
  const von = fenster.von;
  // Die kleine Umplanung (lib/umplanung.ts) nennt nur die Tage, die sich aendern. Jede andere Zeile
  // geht unten als feste Zeile mit (stehendeZeilen) und behaelt ihre id, ihre Notiz und ihren Uhr-Eintrag.
  const genannt = nurGenannteTage ? new Set(result.workouts.map((w) => w.date)) : null;
  // Alte Uhr-Einträge MÜSSEN entfernt werden, BEVOR replacePlannedWorkouts die
  // Zeilen (und damit garminWorkoutId/garminScheduleId) löscht — sonst wären
  // sie unwiederbringlich verwaist. Best effort: ein liegen gebliebener
  // Uhr-Eintrag ist kein Grund, die Regenerierung scheitern zu lassen.
  //
  // Diese eine Aufräum-Runde bleibt hier, weil sie zwingend VOR dem Ersetzen
  // laufen muss. Der viel längere Teil (das Pushen der neuen Einheiten) läuft
  // dagegen in einer eigenen Invocation, siehe unten.
  try {
    // FRISCH LADEN statt den mitgereichten Stand zu nehmen.
    //
    // oldWorkouts wurde beim Aufrufer VOR dem Modellaufruf geladen, und der
    // darf fast eine Minute dauern. Laeuft in diesem Fenster ein Uhr-Abgleich
    // oder eine Chat-Aenderung, tragen die Zeilen inzwischen NEUE Garmin-IDs.
    // Aufgeraeumt wuerde dann die alte (laengst weg, 404) — das inzwischen
    // erzeugte Workout bliebe auf der Uhr liegen, und gleich darauf loescht
    // replacePlannedWorkouts die Zeile samt seiner ID. Eine Leiche mehr.
    const aktuell = await getPlannedWorkouts(userId).catch(() => oldWorkouts);
    // NUR die Zeilen, die replacePlannedWorkouts unten wirklich loescht (ab
    // dem ersten Tag des Fensters, nicht gepinnt). Vorher gingen ALLE Zeilen
    // hinein — vergangene und vereinbarte verloren ihren Uhr-Eintrag, behielten
    // aber Status "pushed" mit toten IDs, und der Bulk-Push liess sie liegen.
    await removeStaleWatchEntries(userId, zuRaeumendeUhrZeilen(aktuell.length > 0 ? aktuell : oldWorkouts, von).filter((w) => !genannt || genannt.has(w.date)));
  } catch (err) {
    console.error(`regeneratePlanFromFullContext: removeStaleWatchEntries fehlgeschlagen für User ${userId}:`, err);
  }

  // Deterministische Nachbearbeitung, BEVOR geschrieben wird: fixe
  // Skelett-Termine erzwingen und Luecken als Ruhetag fuellen. Der KI-Plan
  // hielt das Skelett an einem echten Konto nur in der ersten Woche ein und
  // liess einen Samstag ganz aus — siehe lib/planNormalize.ts.
  // Profil hier frisch laden statt durchzureichen: wendePlanAn hat zwei
  // Aufrufer (direkter Weg und Batch-Rueckfall), und der Batch kann Stunden
  // nach dem Anlegen zurueckkommen — ein damals mitgegebenes Skelett waere
  // dann moeglicherweise nicht mehr das vereinbarte.
  const normProfil = await getAthleteProfile(userId).catch(() => null);

  // ── DIE NORMALISIERUNG BRAUCHT DEN ENDZUSTAND, NICHT DIE MODELLANTWORT ────
  //
  // Sie lief bisher NUR auf `result.workouts`. Danach wirft
  // replacePlannedWorkouts alles weg, was auf einen vereinbarten (gepinnten)
  // Tag faellt — an einem echten Konto waren das 17 von 20 Zeilen. Der
  // Normalisierer rechnete also korrekt und sein Ergebnis wurde zu 85 %
  // verworfen: die fixen Fussballtermine am 20.08. und 25.08. entstanden in
  // seiner Ausgabe und erreichten die Datenbank nie.
  //
  // Jetzt bekommt er die vereinbarten Zeilen MIT id als Eingabe. Ihr INHALT
  // bleibt unangetastet — nur Struktur (Wochentag, Slot) darf er korrigieren,
  // und einen fehlenden Vereinstermin daneben setzen.
  const gepinnt = genannt ? stehendeZeilen(await getPlannedWorkouts(userId), fenster, genannt) : await getPinnedWorkouts(userId, von).catch(() => []);
  // Nur die Tage des Fensters: was das Modell davor oder danach liefert, plant es
  // ausserhalb seines Auftrags. Davor laege es neben der stehenden Zeile (der
  // Sonntag bei der Wochenplanung), danach jenseits der Vorschau.
  const imFenster = result.workouts.filter((w) => w.date >= von && w.date <= fenster.bis);
  const modellTage = verschmelzeMitPins(
    entdoppelt(imFenster, paarErlaubtAm(normProfil?.trainingSkeleton, (normProfil?.level ?? "amateur") as Level)) as NormalisierbarerTag[],
    gepinnt,
  );
  const eingabe: NormalisierbarerTag[] = [
    ...gepinnt.map((g) => ({
      id: g.id,
      date: g.date,
      day: g.day,
      title: g.title,
      detail: g.detail,
      watchEligible: g.watchEligible ?? false,
      slot: (g.slot ?? "ganztags") as "am" | "pm" | "ganztags",
      sessionTyp: g.sessionTyp ?? undefined,
      // DAUER UND SPORTART GEHOEREN MIT. Sie fehlten hier, obwohl
      // getPinnedWorkouts sie liefert (db.select() ohne Spaltenliste) und
      // NormalisierbarerTag sie fuehrt.
      //
      // Folgenlos war das nur, WEIL gepinnte Zeilen nachher ausschliesslich
      // korrigierePlanStruktur bekommen (Wochentag und Slot) und nie neu
      // geschrieben werden — sonst waere es Datenverlust gewesen.
      //
      // Sichtbar wird es an der Wochensumme: eine vereinbarte 180-Minuten-
      // Ausfahrt zaehlte hier als Tag ohne Dauerangabe. Nachgestellt ergab
      // dieselbe Woche 365 statt 485 Minuten — 25 % zu wenig. Jede Rechnung,
      // die an dieser Stelle ansetzt, saehe einen anderen Plan als den, der
      // gleich in der Datenbank steht.
      durationMin: g.durationMin ?? undefined,
      arbeitMin: g.arbeitMin ?? null,
      watchSport: g.watchPlan?.sport,
    })),
    ...modellTage,
  ];
  // Das Fenster muss auch spaetere Vereinbarungen abdecken, sonst blieben sie
  // ungeprueft — genau das Loch, durch das der 29.08. gefallen ist.
  const planTage = fensterLaenge(fenster);
  const letzterTag = eingabe.reduce((m, w) => (w.date > m ? w.date : m), fenster.bis);
  // Bei der kleinen Umplanung endet es mit der Woche: die Tage danach stehen nur zum Vergleich dabei.
  const tage = genannt ? planTage : Math.max(planTage, tageZwischen(von, letzterTag) + 1);

  // ── WIE WEIT DARF GEFUELLT WERDEN? ──────────────────────────────────────
  //
  // Bis hierher: fest bis zum Ende des Fensters. Liefert das Modell aber zwei
  // Tage weniger, wurden die letzten zwei mit "Kein Training — bewusst frei.
  // Erholung ist Teil des Plans, kein Loch darin." aufgefuellt. An echten Daten
  // nachgesehen: genau drei solche Zeilen standen in Produktion, alle am ENDE des
  // jeweiligen Plans. Das ist die Falschaussage — dort hat niemand "frei"
  // entschieden, dort endet der Plan.
  //
  // Jetzt endet die Fuellung mit dem letzten Tag, den das Modell wirklich
  // geliefert hat. Dahinter bleibt der Plan leer, und die Anzeige sagt das
  // ehrlich (customCoverageUntil).
  const letzterModellTag = modellTage.reduce((m, w) => (w.date > m ? w.date : m), "");
  const fuelleBisTag = letzterModellTag
    ? Math.min(planTage, tageZwischen(von, letzterModellTag) + 1)
    : planTage;

  // Wettkampftage im Fenster — ein Tag mit Wettkampf wird NIE als Ruhetag
  // gefuellt. Am 29.08. lag genau so eine Zeile ueber einem C-Wettkampf.
  let wettkampfTage = new Map<string, string>();
  let renntage: Renntage | undefined;
  try {
    const { getRaces } = await import("./repo");
    const rennen = await getRaces(userId);
    wettkampfTage = wettkampfTageAus(rennen, von, shiftIsoDate(von, tage - 1));
    renntage = { rennen, athlet: renntagAthlet(normProfil ?? {}) };
  } catch (err) {
    console.error(`Plan ${userId}: Wettkaempfe fuer die Normalisierung nicht ladbar:`, err);
  }

  // Gemeinsame Termine im Fenster (Verabredungen, Clublaeufe) — sie werden
  // wie fixe Skelett-Termine erzwungen, nie kopiert (3.1 des Auftrags).
  let termine: GemeinsamerTermin[] = [];
  try {
    termine = await ladeGemeinsameTermine(userId, von, shiftIsoDate(von, tage - 1));
  } catch (err) {
    console.error(`Plan ${userId}: gemeinsame Termine fuer die Normalisierung nicht ladbar:`, err);
  }

  const { workouts: normalisiertOhneNetz, bericht: normBericht } = normalisierePlan(eingabe, {
    von,
    tage,
    skelett: normProfil?.trainingSkeleton,
    termine,
    // Fuer Regel 3 (Grundlage/Athletik aus dem Skelett an leeren Tagen):
    // Einsteiger bekommen aus einem am/pm-Paar eine Einheit (8.4).
    level: normProfil?.level,
    // Ruhetage NUR im eigentlichen Planungszeitraum. `tage` reicht bis zur
    // spaetesten Vereinbarung, damit auch die noch strukturell geprueft wird —
    // aber die Tage dazwischen sind ungeplant, nicht frei. In Produktion
    // erzeugte das 19 Ruhetage bis Mitte September.
    fuelleBisTag,
    wettkampfTage,
    renntage,
  });
  if (normBericht.renntagGeordnet.length > 0) console.log(`Plan ${userId}: Renntag auf eine Zeile gebracht (${normBericht.renntagGeordnet.join(", ")}).`);
  if (
    normBericht.fixErgaenzt.length > 0 ||
    normBericht.skelettErgaenzt.length > 0 ||
    normBericht.ruhetageErgaenzt.length > 0 ||
    normBericht.tageKorrigiert.length > 0
  ) {
    console.log(
      `Plan ${userId}: ${normBericht.fixErgaenzt.length} fixe Termine ergänzt ` +
        `(${normBericht.fixErgaenzt.join(", ")}), ${normBericht.skelettErgaenzt.length} Skelett-Tage ` +
        `(${normBericht.skelettErgaenzt.join(", ")}), ${normBericht.ruhetageErgaenzt.length} Ruhetage ` +
        `(${normBericht.ruhetageErgaenzt.join(", ")}), ${normBericht.wettkampfErgaenzt.length} Wettkampftage ` +
        `(${normBericht.wettkampfErgaenzt.join(", ")}), ${normBericht.tageKorrigiert.length} Wochentage korrigiert.`,
    );
  }

  // ── DAS LETZTE NETZ: KRAFT NIE AUF NULL (R-66, R-68) ─────────────────────
  //
  // Nach der Normalisierung und vor dem Schreiben: steht in einer ausgeplanten
  // Woche keine Krafteinheit, tritt eine Erhaltungseinheit an den besten freien
  // Tag (lib/wochenvertragNetz.ts) — dieselbe Auswahl wie das naechtliche Netz im
  // Planlauf. Der Coach hat davor den Auftrag und einen Zweitversuch bekommen; das
  // hier greift nur, wenn er die Kraft nirgends hingelegt hat. Vereinbarte Tage (id)
  // bleiben stehen. `today`, nicht `von`: die Wochen vor heute sind vorbei, die
  // laufende zaehlt mit ihren vergangenen Tagen.
  const netz = await netzFuerNeuaufbau(userId, normalisiertOhneNetz, today, await getPlannedWorkouts(userId).catch(() => oldWorkouts), termine);
  // ── GEMELDETE BESCHWERDEN: KEINE GESPERRTE EINHEIT ERREICHT DEN PLAN ─────
  //
  // Nach Normalisierung und Netz, vor dem Schreiben (lib/beschwerden.ts): eine Einheit
  // in einer pausierten Sportart wird zur lockeren Ersatzeinheit, eine harte in einer
  // Sportart, die nur locker erlaubt ist, wird locker. Der Auftrag stand am Ende des
  // Kontexts und ein zweiter Versuch war moeglich — das hier ist die Zusage, dass der
  // Plan der Meldung folgt, egal was das Modell geschrieben hat. Vereinbarte Zeilen (id)
  // bleiben in dieser Liste, wie sie sind; die prueft setzeSperreDurch nach dem Schreiben.
  let normalisiert = netz.zeilen;
  const beschwerdenSperre = sperreFuer(normProfil, today);
  if (!beschwerdenSperre.leer && normProfil) {
    try {
      const frei = normalisiert.filter((w) => !w.id);
      const gesperrt = wendeSperreAn(frei, beschwerdenSperre, {
        heute: today,
        hauptsport: normProfil.sport,
        // Womit ersetzt wird, und was heute schon aufgezeichnet ist (die Zeile bleibt dann).
        ...(await sperrLageFuer(userId, normProfil, today)),
      });
      if (gesperrt.geaendert.length > 0) {
        const nach = new Map(frei.map((w, i) => [w, gesperrt.zeilen[i]]));
        normalisiert = normalisiert.map((w) => nach.get(w) ?? w);
        console.log(`Plan ${userId}: Beschwerden-Sperre — ${gesperrt.geaendert.map((g) => g.text).join(" | ")}`);
      }
    } catch (err) {
      // Der bezahlte Plan geht nicht verloren: setzeSperreDurch prueft nach dem Schreiben.
      console.error(`Plan ${userId}: Beschwerden-Sperre vor dem Schreiben fehlgeschlagen:`, err);
    }
  }
  // Dieselbe Zusage fuer eine offene Krankheit (lib/krankheitSperre.ts), zuletzt: ein
  // Trainingsstopp geht jeder Ersatzeinheit vor. Vereinbarte Zeilen (id) kommen nach dem
  // Schreiben dran (setzeKrankheitDurch unten): Gesundheit steht ueber jeder Abmachung.
  let krankheitGilt = false;
  try {
    const krankheit = await ladeKrankheitsLage(userId, today);
    krankheitGilt = krankheitsFenster(krankheit, today) != null;
    if (krankheitGilt) {
      const [aufgezeichnet, profil] = await Promise.all([getActivities(userId, 10), getAthleteProfile(userId)]);
      const gemacht = gemachteSlots(normalisiert, { heute: today, hauptsport: profil.sport, heuteGemacht: heuteGemachtAus(aufgezeichnet, today) });
      const sperre = wendeKrankheitAn(normalisiert, krankheit, { heute: today, gemacht });
      normalisiert = sperre.zeilen;
      if (sperre.geaendert.length > 0) console.warn(`Plan ${userId}: Krankheit offen — ${sperre.geaendert.join(" | ")}`);
    }
  } catch (err) {
    console.error(`Plan ${userId}: Krankheits-Sperre vor dem Schreiben fehlgeschlagen:`, err);
  }
  if (netz.eingetragen.length > 0) console.log(`Plan ${userId}: Kraft-Netz — ${netz.eingetragen.join(", ")}.`);
  // Protokolliert, wie der Auftrag es verlangt: ein Verstoss gegen den Abstand harter
  // Tage, den das Modell nach dem zweiten Versuch stehen liess und der Code behoben hat.
  if (netz.verlegt.length > 0) console.warn(`Plan ${userId}: Abstand harter Tage erzwungen — auf einen anderen Tag derselben Woche: ${netz.verlegt.join(", ")}.`);
  if (netz.abstand.length > 0) console.warn(`Plan ${userId}: Abstand harter Tage erzwungen — locker statt hart: ${netz.abstand.join(", ")}.`);
  if (netz.kraft.length > 0) console.warn(`Plan ${userId}: schwere Kraft erzwungen leicht — vor einer harten Einheit, an Folgetagen oder zu oft: ${netz.kraft.join(", ")}.`);
  if (netz.test.length > 0) console.warn(`Plan ${userId}: Zielwert aus dem Leistungstest gestrichen: ${netz.test.join(", ")}.`);
  if (netz.kontrolle.length > 0) console.warn(`Plan ${userId}: Tempo und Pulsgrenze passten nicht zusammen, eine Zahl gestrichen: ${netz.kontrolle.join(", ")}.`);
  if (netz.gekuerzt.length > 0) console.warn(`Plan ${userId}: Last einer Sportart ueber der Grenze, lockere Einheiten gekuerzt: ${netz.gekuerzt.join(", ")}.`);
  // Der Umfang ueber alle Sportarten wird nicht vom Code gekuerzt: was nach dem zweiten
  // Versuch noch zu viel ist, steht im Protokoll und auf /plan beim Coach.
  if (netz.umfang.length > 0) console.warn(`Plan ${userId}: Wochenumfang nach dem zweiten Versuch weiter ueber der Grenze — ${netz.umfang.join(" | ")}`);

  // Vereinbarte Zeilen bekommen nur die Struktur-Korrektur, keinen neuen Inhalt.
  const zuAktualisieren = normalisiert
    .filter((w) => w.id && (!genannt || w.date <= fenster.bis))
    .map((w) => ({ id: w.id!, day: w.day, slot: w.slot ?? "ganztags" }));
  if (zuAktualisieren.length > 0) {
    await korrigierePlanStruktur(userId, zuAktualisieren).catch((err) =>
      console.error(`Plan ${userId}: Struktur-Korrektur gepinnter Zeilen fehlgeschlagen:`, err),
    );
  }

  try {
    await replacePlannedWorkouts(
      userId,
      // Zeilen MIT id existieren bereits (vereinbart) — sie wurden oben
      // strukturell korrigiert und duerfen hier nicht ein zweites Mal
      // eingefuegt werden.
      normalisiert
        .filter((w) => !w.id)
        .map((w) => ({
        date: w.date,
        // Der Wochentag ist aus dem Datum ableitbar und kommt deshalb NIE vom
        // Modell: in Produktion stimmten 4 von 20 Labels nicht zum Datum
        // (20.08. stand als "Mi", ist ein Donnerstag).
        day: weekdayShortZurich(w.date),
        title: w.title,
        detail: w.detail,
        note: source,
        watchEligible: w.watchEligible,
        // Nur die Trainingsart, noch KEINE Schritte: die entstehen erst beim
        // tatsaechlichen Push (lib/watchStepGen.ts ensureWatchPlan) und
        // werden dort in dieselbe Zeile zurueckgeschrieben. Ein leeres
        // steps-Array ist genau das Signal "eligible, aber noch nicht
        // strukturiert".
        watchPlan: w.watchEligible && w.watchSport ? { sport: w.watchSport, steps: [] } : null,
        // "pending_approval" statt "pushed", auch wenn Auto-Push aktiv ist —
        // der eigentliche Push passiert danach separat (pushEligibleWorkoutsToWatch)
        // und setzt den Status erst nach echtem Erfolg um.
        watchStatus: w.watchEligible ? "pending_approval" : "none",
        // 16.1: der Coach hat den Typ beim Planen selbst gesetzt. Faellt er aus
        // (aeltere Antwort ohne das Feld), leiten wir ihn aus dem Text ab,
        // statt die Gate-Matrix ohne Grundlage laufen zu lassen.
        sessionTyp: istSessionTyp(w.sessionTyp) ? w.sessionTyp : sessionTypAusText(w.title, w.detail),
        durationMin: w.durationMin ?? null,
        arbeitMin: arbeitMinFuer(w),
        // Nur uebernehmen, wenn sie als "HH:MM" lesbar ist — ein freier Text
        // in dieser Spalte waere schlimmer als gar keine Uhrzeit.
        startTime: startzeitAusSpalte(w.startTime) != null ? w.startTime : null,
        // 8.4: nur wenn der Coach wirklich zwei Einheiten fuer den Tag geplant
        // hat. Ein einzelner am/pm-Eintrag ohne Partner waere unsinnig — dann
        // ist es schlicht die Einheit des Tages.
        // Gegen `normalisiert` gezaehlt, NICHT gegen result.workouts: die
        // Nachbearbeitung kann einen fixen Termin als zweite Einheit des Tages
        // ergaenzt und die vorhandene auf "am" gezogen haben. Gegen die
        // Rohantwort geprueft faende man dort nur EINEN Eintrag und wuerde
        // beide wieder auf "ganztags" zuruecksetzen — der Split waere weg.
        slot: w.slot && w.slot !== "ganztags" && normalisiert.filter((x) => x.date === w.date).length > 1 ? w.slot : "ganztags",
      })),
      // Nur ab dem ersten Tag des Fensters ersetzen: die vergangenen Tage sind die
      // Aufzeichnung des Solls und Grundlage des Soll-Ist-Vergleichs
      // (getPlanAdherence) — und bei der Wochenplanung am Sonntagabend auch der
      // Sonntag selbst (lib/planFenster.ts planFenster).
      von,
      genannt ? [...genannt] : undefined,
    );
    // Aelter als das Rueckblickfenster braucht niemand mehr.
    await prunePlannedWorkoutsBefore(userId, shiftDateStr(today, -PLAN_RUECKBLICK_TAGE));
  } catch (err) {
    // Ohne dieses try/catch würde ein DB-Fehler hier unkontrolliert nach oben
    // durchschlagen (bis in die Tool-Use-Schleife von app/api/coach/route.ts /
    // lib/chatbot.ts, die diesen Aufruf NICHT absichert) statt als sauberes
    // {ok:false} zurückzukommen.
    console.error(`regeneratePlanFromFullContext: replacePlannedWorkouts fehlgeschlagen für User ${userId}:`, err);
    const error = err instanceof Error ? err.message : "Plan konnte nicht gespeichert werden.";
    await recordRegenerationOutcome(userId, error);
    return { ok: false, error };
  }

  // Phase und Ausblick schreibt das Modell frei, und sie stehen danach auf /plan und in
  // jedem Kontext: ein "Wiedereinstieg", der gerechnet nicht laeuft, kommt dort nicht an
  // (lib/engines/phasenBehauptung.ts). Ohne den gerechneten Stand bleibt der Text, wie er ist.
  // Eine laufende Fundamentphase der Art "wiedereinstieg" IST ein Wiedereinstieg — dann
  // bleibt das Wort stehen (dieselbe Steuerung, die der Neuaufbau als Auftrag gelesen hat).
  const w = netz.wiedereinstieg;
  const f = netz.fundament;
  const phase = w && result.currentPhase ? phasenTextOhneWiedereinstieg(result.currentPhase, w, f) : result.currentPhase;
  const ausblick = w && result.macroOutlook ? result.macroOutlook.map((m) => phasenTextOhneWiedereinstieg(m, w, f)) : result.macroOutlook;
  // Die vereinbarten Zeilen (und alles, was oben nicht griff) gegen die gemeldeten
  // Beschwerden: geschrieben ist geschrieben, aber eine gesperrte Einheit bleibt nicht stehen.
  if (!beschwerdenSperre.leer) await setzeSperreDurch(userId, { heute: today });
  if (krankheitGilt) await setzeKrankheitDurch(userId, { heute: today });
  // Das Label meint die erste GANZE Woche des Fensters — dieselbe Regel wie im Zweitversuch
  // (umfangsVerstoesseImVorschlag). Beginnt das Fenster mitten in der Woche, meint es keine.
  if (genannt) await vermerkeUmplanung(userId, stand ?? new Date());
  else {
    await recordRegenerationOutcome(userId, null, phase, ausblick, stand, wochenMontag(von) === von ? von : null);
  }

  // Push auf die Uhr, wenn entweder der Nutzer Auto-Push auf /verbindungen
  // aktiviert hat, ODER dieser Aufruf explizit "forcePush" ist — genutzt vom
  // Chat-Tool (lib/planTool.ts) und dem manuellen "Jetzt abgleichen"-Button
  // (/plan): beides sind Momente, in denen der Athlet gerade selbst und
  // bewusst eine Anpassung ausgelöst hat — das zählt als Freigabe, analog
  // zum expliziten push_workout_to_watch-Tool. Eine /profil-Änderung
  // (submitAthleteKnowledgeAction) ist das NICHT und respektiert daher
  // weiterhin nur die Einstellung. Best effort: ein Fehlschlag hier darf die
  // Regenerierung selbst nicht rückgängig machen (der Plan-Inhalt ist
  // bereits gespeichert).
  //
  // NEU: nur noch ANSTOSSEN, nicht mehr hier ausführen. Der Push macht 10 bis
  // 20 sequenzielle Garmin-Requests und erzeugt seit Neuestem pro Einheit
  // auch noch die Schrittfolge — das sind leicht 15 bis 30 Sekunden, die
  // bisher zusätzlich zum Modellaufruf in dieselben 60 Sekunden mussten.
  // Der Plan ist an dieser Stelle bereits gespeichert und der Erfolg
  // protokolliert; die Uhr-Zustände hängen ohnehin an der jeweiligen Zeile
  // (watchStatus/watchPushError) und sind dort einzeln sichtbar.
  //
  // Der Kalender haengt am selben Anstoss (die Zielroute macht beides). Eine
  // Neuplanung aendert IMMER den Planinhalt, also muss der Schreibkalender
  // hier immer nachgezogen werden — unabhaengig davon, ob eine Uhr im Spiel
  // ist. Ohne diese zweite Bedingung bliebe der Kalender bei einem Athleten
  // ohne Garmin dauerhaft auf dem alten Stand.
  try {
    const kalenderZiel = !!(await getWriteTargetCalendar(userId));
    if (forcePush || kalenderZiel || (await getGarminAutoPush(userId))) {
      // forcePush geht mit: es ist die ausdrueckliche Freigabe fuer Garmin,
      // die die Route sonst nicht kennt (syncPlanToWatch).
      dispatchInternal(userId, { mode: "watch", ...(forcePush ? { forcePush: true } : {}) });
    }
  } catch (err) {
    console.error(`regeneratePlanFromFullContext: Anstoss des Uhr-Abgleichs fehlgeschlagen für User ${userId}:`, err);
  }

  return { ok: true };
}
/**
 * Holt ein fertiges Batch-Ergebnis ab und wendet es an.
 *
 * Wird von den bestehenden proaktiven Laeufen aufgerufen (lib/proactive.ts) —
 * es braucht keinen eigenen Zeitplan, weil ohnehin alle paar Minuten einer
 * laeuft. Ein Athlet ohne laufenden Batch kostet hier nichts (eine Abfrage
 * auf ein Profilfeld).
 */
export async function holePlanBatchErgebnis(userId: string): Promise<
  { status: "nichts" } | { status: "laeuft" } | { status: "angewendet" } | { status: "fehler"; error: string }
> {
  const { holePlanBatch } = await import("./planBatch");
  const abholung = await holePlanBatch(userId);
  if (abholung.status === "kein-batch") return { status: "nichts" };
  if (abholung.status === "laeuft") return { status: "laeuft" };
  // Ein anderer Lauf hat den Batch uebernommen — wie "laeuft" behandeln.
  //
  // Der Unterschied ist bezahlt: ohne diesen Zweig fiele der Verlierer des
  // Wettrennens in den "zu-langsam"-Pfad darunter und rechnete den teuersten
  // Einzelposten der Rechnung ein zweites Mal direkt durch.
  if (abholung.status === "anderer-lauf") return { status: "laeuft" };

  if (abholung.status === "zu-langsam") {
    // Rueckfall auf den Direktweg, wie zugesagt. `direktErzwingen` verhindert,
    // dass daraus wieder ein Batch wird — sonst liefe das im Kreis.
    // ── EIGENE INVOCATION, NICHT HIER ────────────────────────────────────
    //
    // Der Rueckfall lief frueher INLINE — und zwar als erster Schritt jedes
    // proaktiven Laufs, also mitten im activity-check-Schleifenkoerper, nach
    // einem Sync von 17-24 Sekunden. Ohne budgetEndetUm fiel er auf die feste
    // Frist von 38 Sekunden zurueck (lib/phasePlan.ts). Zusammen war das mehr,
    // als die Invocation noch hatte: harter Vercel-Abbruch, und der umgeht
    // jedes catch und finally.
    //
    // Besonders teuer, weil holePlanBatch den Zustand VOR dem Rueckfall
    // freigibt: danach war beides weg — das bezahlte Batch-Ergebnis und der
    // bezahlte Direktaufruf, ohne recordRegenerationOutcome und ohne Logzeile.
    //
    // Als eigene Invocation hat der Aufruf seine vollen 60 Sekunden fuer sich.
    // Genau das Muster, das fuer denselben Aufruf an allen anderen Stellen
    // laengst gilt (Session 20/31).
    console.warn(`Plan-Batch fuer User ${userId} zu langsam — stosse Direktrechnung an.`);
    deferPlanRegeneration(userId, "Batch-Rueckfall", true, true);
    return { status: "laeuft" };
  }

  const ergebnis = abholung.ergebnis;
  if (!ergebnis.ok) {
    await recordRegenerationOutcome(userId, ergebnis.error);
    return { status: "fehler", error: ergebnis.error };
  }
  // Die alten Uhr-Eintraege muessen auch hier VOR dem Ersetzen weg.
  const oldWorkouts = await getPlannedWorkouts(userId);
  // Das Fenster des Auftrags, nicht das von jetzt: das Ergebnis kann am naechsten
  // Tag ankommen, und es gilt fuer die Tage, fuer die es geplant wurde.
  const fenster = abholung.fenster;
  // ── FESTE VEREINBARUNGEN AUCH IM BATCH-WEG ─────────────────────────────
  //
  // Der zweite Versuch des Direktwegs (neuplanungAusfuehren) fehlt hier: das
  // Ergebnis kommt Stunden nach dem Auftrag. Bricht es eine harte Abmachung
  // ("hoechstens eine Einheit", "nie vormittags"), wird es trotzdem
  // angewendet — ein Plan ist besser als keiner — und danach einmal direkt
  // neu gerechnet, mit Zweitversuch. Der Direktweg geht nie in den Batch,
  // es kann also nicht im Kreis laufen.
  let verstoesse: VereinbarungsVerstoss[] = [];
  try {
    const profil = await getAthleteProfile(userId);
    if (profil.trainingSkeleton) {
      const races = await getRaces(userId);
      verstoesse = vereinbarungsVerstoesseImVorschlag(
        ergebnis.workouts.filter((w) => w.date >= fenster.von && w.date <= fenster.bis),
        oldWorkouts.filter((w) => w.pinned && w.date >= fenster.von),
        profil.trainingSkeleton,
        (profil.level ?? "amateur") as Level,
        {
          von: fenster.von,
          tage: fensterLaenge(fenster),
          termine: await ladeGemeinsameTermine(userId, fenster.von, fenster.bis).catch(() => [] as GemeinsamerTermin[]),
          wettkampfTage: wettkampfTageAus(races, fenster.von, fenster.bis),
          renntage: { rennen: races, athlet: renntagAthlet(profil) },
          ohnePaar: wettkampfDaten(races),
        },
      ).filter((v) => !istWeicherVerstoss(v.art));
    }
  } catch (err) {
    console.error(`Plan-Batch ${userId}: Vereinbarungs-Pruefung fehlgeschlagen:`, err);
  }
  const angewendet = await wendePlanAn(userId, ergebnis, true, oldWorkouts, fenster, "Batch");
  if (angewendet.ok && verstoesse.length > 0) {
    console.warn(`Plan-Batch ${userId}: ${verstoesse.length} Vereinbarung(en) verletzt — Direktrechnung angestossen. ${verstoesse.map((v) => v.text).join(" | ")}`);
    deferPlanRegeneration(userId, "Batch verletzte Vereinbarungen", true, true);
  }
  return angewendet.ok ? { status: "angewendet" } : { status: "fehler", error: angewendet.error };
}
