// Daten-Zugriffsschicht — löst lib/mockdata.ts vollständig ab. Jede Funktion
// ist nach userId gescoped (Row-Level-Trennung, siehe KONZEPT.md §3.2).

import { and, asc, desc, eq, getTableColumns, gt, gte, inArray, isNotNull, isNull, like, lt, lte, ne, notInArray, notLike, or, sql } from "drizzle-orm";
import type { InferSelectModel, SQL } from "drizzle-orm";
import { cache } from "react";
import { schlafGuete } from "./engines/schlafGuete";
import { istZyklusMemo } from "./zyklusMemo";
import { endeAusText, istErsetzt, ohneEtikett, type GedaechtnisFelder } from "./engines/gedaechtnisStruktur";
import { istHarterEintrag } from "./engines/memory";
import { garminZusatz, GARMIN_TRESOR_PRAEFIX } from "./garminWeg";
import { ERSETZBARE_QUELLEN, ersetztVermerk, istGemerkt } from "./engines/episodisch";
import type { Messwert } from "./messreihen";
import { BETREIBER_ROLLE, hatAdminZugang } from "./rollen";
import { db } from "@/db";
import {
  ART9_HEALTH_FELDER,
  activities as activitiesTable,
  athleteProfiles,
  calendarEvents as calendarEventsTable,
  calendars as calendarsTable,
  coachMessages,
  connections as connectionsTable,
  garminMetrics,
  healthMetrics,
  healthkitSamples,
  healthkitSeries,
  healthkitSyncState,
  meals as mealsTable,
  memoryEntries,
  messwerte,
  plannedWorkouts,
  races as racesTable,
  deletedActivities,
  sentNotifications,
  verarbeiteteUpdates,
  scheduledMessages,
  tagesbloecke as tagesbloeckeTable,
  users,
  watchZiele,
  type WettkampfDaten,
  type WettkampfEckdaten,
} from "@/db/schema";
import { istWorkoutSlot } from "@/db/schema";
import { gespeicherterText, pruefeAusgabe } from "./ausgabeFilter";
import { STRAVA_QUELLE, stravaAb } from "./stravaGrenze";
import { nurAusfuehrung } from "./nurAusfuehrung";
import { mitKontrolle } from "./fuehrendeVorgabe";
import { mitUmlauten } from "./umlaute";
import { mitStimmigerDauer } from "./planDauer";
import { imPlanProtokoll } from "./planProtokoll";
import { FALSCHE_TAGESZEIT } from "./planTitel";
import { kadenzAlsGefuehl, nenntKadenz, schritteOhneKadenz, uhrNenntKadenz } from "./kadenz";
import { kadenzLage, type KadenzLage } from "./messbar";
import { sportFamilie } from "./sportFamilie";
import { STARTWERTE } from "./startwerte";
import type { AufnahmeEintrag, Beschwerde, ErholungEintrag, FundamentEintrag, GarminRunde, GarminZonenMinuten, LangzeitEintrag, LastMassnahme, Leistungskurve, MorgenCheck, MxMessung, SportwechselEreignis, TextVorliebe, VerfuegbarkeitEintrag } from "@/db/schema";
import type { ReizDatenZeile } from "./reiz";
import { MARKER_FENSTER_TAGE, ZYKLUS_MARKER_TYPEN, zyklusMarkerAus, type ZyklusMarker } from "./zyklusMarker";
import { loeseCoachStyle, loeseReplyLength, loeseTrainingApproach } from "./coachStil";
import { loeseEssenHinweise, type EssenHinweise } from "./essensvorschlag";
import { betrifftVorlieben, normalisiereVorlieben, ohneVorlieben } from "./textVorlieben";
import type { AboZustand } from "./abo";
import { BAND as PROGNOSE_BAND, type PrognoseKey, type PrognoseVerlaufStand } from "./prognoseVerlauf";
import type { PrognoseLauf } from "./eigenePrognose";
import type { TestEintrag } from "./fortschrittspfad";
import { RUN_WORDS, classifySport } from "./trainingLoad";
import type { CoachStyle, ReplyLength, TrainingApproach } from "./coachStil";
import type {
  CoachTurnLog,
  ProactiveRunLog,
  GarminActivityDetail,
  WorkoutVerlauf,
  NutritionTargets,
  PerformanceSettings,
  WakeState,
  TrainingSkeleton,
  KiZweitmeinung,
  WatchPlan,
  Tagesblock,
  TagesDetail,
  NachtMeldung,
  Naehrstoffe,
  ErnaehrungVorlieben,
  EssplanSpur,
  StravaBeschreibungStand,
  Wiederholung,
} from "@/db/schema";
import { PLANRELEVANTE_RENNFELDER, SPORTS, rennAenderungBetrifftPlan, type Level, type Race, type RacePriority, type Sport } from "./framework";
import { rennserienAusZeilen, serieDesRennens, type RennserieMarker } from "./rennserie";
import type { Streckenprofil, Streckenspur } from "./gpx";
import { hatSpur, startZielAusRoute, type Route } from "./route";
import { istVorbereitungstyp } from "./mx";
import { naechsterRedsMarker } from "./koerperkomposition";
// Zyklusfrei: lib/engines/wettkampf.ts importiert nur den Sport-Typ aus
// ../framework, nichts aus repo.ts.
import { wettkampfSchluessel } from "./engines/wettkampf";
import {
  ersteMit,
  genauererFluss,
  fuehreGesundheitsTageZusammen,
  ohneGemeldeteNacht,
  type HealthTag as MergeHealthTag,
} from "./healthMerge";
import { filtereUnplausible, type VerworfenerWert } from "./healthLimits";
// Die Fern-Ziele (Intervals, Wahoo, COROS) halten ihren Zustand in
// watch_ziele; wer eine Planzeile an Ort und Stelle aendert, muss ihn dort
// mitziehen. zielSpeicher importiert nur die Datenbank — kein Kreis.
import { markiereZieleVeraltet, verwaiseZiele, ZIEL_CLAIM_TTL_MS } from "./uhr/zielSpeicher";
import { RHR_DEVICE, RHR_ESTIMATED, RHR_MANUAL } from "./restingHrMethod";
import { rpeOffen } from "./rpePruefung";
import {
  IMMER_MITLESEN,
  MANUAL_SOURCE,
  mitManuell,
  resolveSourceOrder,
  sortiereNachQuelle,
  waehlePrimaerquelle,
} from "./sourcePriority";
import { normalisiereSkelett, skelettNachSportwechselFolge } from "./skeleton";
import { ohneSkelettFolge, sportwechselBuendeln, sportwechselEreignis } from "./sportwechsel";
import { sportartenNachWahl, sportMenge } from "./sportwahl";
import { loeseZeitraum, type TagesblockAufgeloest } from "./tagesbloecke";
import { shiftIsoDate, todayIsoZurich, weekdayShortZurich, zeitzoneOderZurich } from "./time";
// Rein (rechnet nur Termine), importiert nichts aus repo — kein Kreis.
import { naechsterTermin } from "./wiederholung";
import { STRECKENSUCHE_HAENGT_NACH_MS, STRECKENSUCHE_WIEDER_NACH_FEHLER_MS } from "./streckenSucheFristen";

export type AthleteProfile = {
  name: string;
  goal: string;
  experience: string;
  constraints: string;
  preferences: string;
  city: string;
  // IANA-Zeitzone (Standard Europe/Zurich) — bestimmt die "Jetzt"-Uhrzeit des
  // Coachs und die Faelligkeit der Morgennachricht.
  timezone: string;
  /**
   * Wann in die Erhebung von Zyklusdaten eingewilligt wurde — null = nie/widerrufen.
   * Steuert drei Dinge: Annahme im Ingest, Anzeige im Kontext und das
   * Anbieter-Pinning (siehe db/schema.ts und lib/llm/zyklusSchutz.ts).
   */
  cycleConsentAt: Date | null;
  /**
   * Wann in Gesundheitsdaten samt KI-Auswertung, AGB und Mindestalter
   * eingewilligt wurde (/einwilligung, lib/einwilligung.ts) — null = noch nie.
   */
  einwilligungAm: Date | null;
  /** Koerperdaten fuer den Grundumsatz (6.5). Optional — ohne sie wird nicht gerechnet. */
  birthYear: number | null;
  /**
   * Volles Geburtsdatum (JJJJ-MM-TT) oder null — aelteren Konten fehlt es, sie
   * haben nur den Jahrgang. Seit dem 29.09.2026 im Profil, weil der
   * Geburtstagsgruss und die Kontextzeile am Tag selbst es brauchen
   * (lib/geburtstag.ts). Fuer den Kalorienbedarf bleibt birthYear die Groesse.
   */
  birthDate: string | null;
  heightCm: number | null;
  sex: string | null;
  /** Jahre systematisches Training (§2). null = nie gefragt. */
  trainingAgeYears: number | null;
  /** Aus dem Kalender erkannte, noch nicht hinterlegte Wettkaempfe. */
  raceCandidates: RaceCandidateRow[] | null;
  /** Uhr-Eintraege, deren Loeschung bei Garmin nicht bestaetigt wurde. */
  watchOrphans: { workoutId: string | null; scheduleId: string | null }[] | null;
  /** Wochenbudget in Stunden — null heisst: der Coach bestimmt es selbst. */
  weeklyGoalHours: number | null;
  sport: Sport;
  /** Hybrid-Training: weitere Sportarten neben der Hauptsportart. */
  secondarySports: Sport[];
  level: Level;
  // Anmeldedatum — Anker für die Zyklus-Woche des Fallback-Plans. Es gab
  // dafür einmal eine Spalte (mesocycle_week), die NIRGENDS fortgeschrieben
  // wurde und deshalb für immer auf 1 stand: jeder Nicht-Einsteiger bekam
  // dauerhaft die härteste Blockwoche vorgeschlagen. Aus einem Datum
  // berechnet kann sie dagegen nicht steckenbleiben (siehe lib/plan.ts).
  memberSince: Date;
  onboardingCompleted: boolean;
  methodologyPreference: string;
  coachIntroCompleted: boolean;
  /** Letzter abgeschlossener Schritt auf /einrichten (lib/einrichten.ts). null = nicht begonnen. */
  setupSchritt: string | null;
  /** Abschluss der Einrichtung — Anker der Probezeit und Grenze fuer Post-Workout-Nachrichten. */
  setupCompletedAt: Date | null;
  /** Die Fundamentphase (lib/fundament.ts) — der aktuelle oder zuletzt beendete Eintrag. null = nie einer. */
  fundament: FundamentEintrag | null;
  /**
   * Gemeldete Beschwerden (lib/beschwerden.ts) — roh aus der Datenbank, gelesen wird
   * ueber normalisiereBeschwerden. null = nie eine gemeldet.
   */
  beschwerden: Beschwerde[] | null;
  /** Der letzte Sportartwechsel nach der Einrichtung (lib/sportwechsel.ts). null = keiner. */
  letzterSportwechsel: SportwechselEreignis | null;
  /** Die gelernte Erholungsfaehigkeit (lib/erholungsfaehigkeit.ts), von der Planpflege. null = nie gerechnet. */
  erholung: ErholungEintrag | null;
  /** Was die Lastpruefung zuletzt herausgenommen hat (lib/massnahmeHorizont.ts). null = noch nie. */
  lastMassnahme: LastMassnahme | null;
  /** Ruhepuls und HRV gegen den besten Vier-Wochen-Schnitt (lib/langzeitBasis.ts). null = nie gerechnet. */
  langzeitBasis: LangzeitEintrag | null;
  /** Die Aufnahme (lib/aufnahme.ts). null oder ohne `ab` = Bestandskonto. */
  aufnahme: AufnahmeEintrag | null;
  /** Die Verfuegbarkeit je Fahrtag (lib/verfuegbarkeit.ts). null = nichts angegeben. */
  verfuegbarkeit: VerfuegbarkeitEintrag[] | null;
  /** RF-12: Beginn der laufenden REDs-Verdachts-Episode (lib/koerperkomposition.ts). */
  redsVerdachtSeit: Date | null;
  /** RF-12: von der Athletin gemeldete aerztliche Klaerung — hebt die Ausblendung auf. */
  koerperkompositionGeklaertAm: Date | null;
  /** Vom Abo-Modell dauerhaft ausgenommen (lib/probezeit.ts). Setzt nur der Betreiber. */
  probezeitFreiDauerhaft: boolean;
  /** Empfehlungsbonus: zusaetzliche Probetage (lib/empfehlungen.ts). */
  probezeitBonusTage: number;
  /** Vom Abo-Modell ausgenommen bis zu diesem Tag (einschliesslich). */
  probezeitFreiBis: Date | null;
  /** Wie der Coach redet — Ton, nicht Trainingsentscheidung (lib/coachStil.ts). */
  coachStyle: CoachStyle;
  replyLength: ReplyLength;
  trainingApproach: TrainingApproach;
  /** Wann der Coach Essen und Trinken von sich aus anspricht (lib/essensvorschlag.ts). */
  essenHinweise: EssenHinweise;
  /** Was er in keinem Text des Coachs lesen will (lib/textVorlieben.ts). */
  textVorlieben: TextVorliebe[];
  morningBriefingEnabled: boolean;
  morningBriefingTime: string;
  /** Spaetester Zeitpunkt des Morgenberichts (HH:MM), null = Vorgabe (lib/engines/wake.ts). */
  morningBriefingLatest: string | null;
  morningBriefingLastSentDate: string | null;
  // Nur lesend, fuer die Zustandszeile auf /profil und /admin
  // (lib/briefingLage.ts). Die Spalten kommen ohnehin aus dem select() —
  // sie wurden bisher nur weggelassen.
  morningBriefingClaimedAt: Date | null;
  proactiveLastRun: ProactiveRunLog | null;
  performanceSettings: PerformanceSettings | null;
  indexFingerCm: number | null;
  planLastRegeneratedAt: Date | null;
  planLastAttemptAt: Date | null;
  /** Die letzte Umplanung einer Woche (lib/umplanungAblauf.ts); der Neuaufbau steht in planLastRegeneratedAt. */
  planUmgeplantAm: Date | null;
  /** Wann zuletzt Sportart, Level, Zweitsportarten, Wochenbudget oder Ziel
   *  geaendert wurden — Ausloeser fuer einen vollstaendigen Neuaufbau
   *  (siehe planRefreshNeed). */
  settingsChangedAt: Date | null;
  planLastRegenerationError: string | null;
  planPhaseLabel: string | null;
  planPhaseFocus: string | null;
  /** Der Montag der Woche, die planPhaseLabel meint (Migration 0124) — null, wenn keine. */
  planPhaseWoche: string | null;
  planMacroOutlook: { weekOffset: number; label: string; focus: string }[] | null;
  nutritionTargets: NutritionTargets | null;
  lastBackgroundCheckAt: Date | null;
  wakeState: WakeState | null;
  /** "user" | "admin" — Admins sehen die Engine-Ansicht unter /admin. */
  role: string;
  /**
   * Die Quellen-Reihenfolge, bereits aufgelöst (nie leer, nie mit Lücken) —
   * Aufrufer, die das Profil ohnehin laden, sparen sich damit getSourceOrder.
   */
  sourcePriority: string[];
  /** R-35: dauerhaftes Wochenskelett, oder null wenn nie vereinbart. */
  trainingSkeleton: TrainingSkeleton | null;
  /** Tages-Analyse der rohen 60-Tage-Serie (lib/zweitmeinung.ts), oder null. */
  kiZweitmeinung: KiZweitmeinung | null;
  /** Wochen-Ernaehrungsplan (lib/essplan.ts): "Mo" … "So", "aus", oder null = nie gefragt. */
  essplanVersandtag: string | null;
  /** Was er isst und was nicht — fuer den Wochenplan. */
  ernaehrungVorlieben: ErnaehrungVorlieben | null;
  /** Was der letzte Plan-Lauf getan hat, und wann das Angebot rausging. */
  essplanSpur: EssplanSpur | null;
};

/**
 * Spaltenliste OHNE das, was getAthleteProfile ohnehin nie ins Ergebnis nimmt.
 *
 * Die Funktion laeuft auf praktisch jeder Seite und in jedem Kontext-Aufbau
 * — in Produktion tausende Male am Tag — und lud mit `select()` alle 55
 * Spalten, Ø 6'800 Byte je Zeile. Sechs davon tauchen im Objektliteral unten
 * gar nicht auf; die groesste ist coach_last_turn (Ø 896 Byte, ein
 * Diagnose-Protokoll, das nur /admin und ein eigener Getter lesen).
 *
 * Der Schnitt ist bewusst NUR das Ungemappte. ki_zweitmeinung und
 * nutrition_targets sind groesser, werden aber vom haeufigsten Aufrufer (dem
 * Athletenkontext) gelesen — sie wegzulassen hiesse, den Coach blind zu
 * machen, nicht Egress zu sparen.
 *
 * birth_date stand bis zum 29.09.2026 ebenfalls hier (zehn Byte je Zeile).
 * Seither ist es gemappt: der Geburtstagsgruss und die Kontextzeile am Tag
 * selbst lesen es (lib/geburtstag.ts).
 */
function ohneSpalten<T extends Record<string, unknown>, K extends keyof T>(spalten: T, weg: readonly K[]): Omit<T, K> {
  const kopie: Record<string, unknown> = { ...spalten };
  for (const k of weg) delete kopie[k as string];
  return kopie as Omit<T, K>;
}
const PROFIL_SPALTEN = ohneSpalten(getTableColumns(athleteProfiles), [
  "coachLastTurn",
  "planRegenClaimedAt",
  "nutritionCheckLastSentDate",
  "ohneBudgetlimit",
  "planBatch",
] as const);

export async function getAthleteProfile(userId: string): Promise<AthleteProfile> {
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  let [profile] = await db
    .select(PROFIL_SPALTEN)
    .from(athleteProfiles)
    .where(eq(athleteProfiles.userId, userId))
    .limit(1);

  // Selbstheilung statt Totalausfall: Registrierung legt Nutzer und Profil in
  // ZWEI getrennten Inserts an (app/api/auth/signup). Scheitert der zweite
  // (Netzwerkabbruch, DB-Aussetzer), existiert ein Konto ohne Profil — und da
  // getAthleteProfile praktisch auf JEDER angemeldeten Seite läuft, wäre das
  // Konto damit dauerhaft unbenutzbar, mit einem 500er auf jeder Seite und
  // ohne jeden Weg zurück. Bei zehn Testern ist ein einzelner solcher Fall
  // wahrscheinlich genug, um ihn einzuplanen. Alle Spalten haben Defaults, ein
  // nachträglich angelegtes Profil ist also exakt das, was die Registrierung
  // erzeugt hätte.
  if (user && !profile) {
    console.warn(`Athletenprofil für ${userId} fehlte — wird nachträglich angelegt.`);
    await db.insert(athleteProfiles).values({ userId }).onConflictDoNothing();
    [profile] = await db.select().from(athleteProfiles).where(eq(athleteProfiles.userId, userId)).limit(1);
  }

  if (!user || !profile) {
    throw new Error("Athletenprofil nicht gefunden.");
  }

  return {
    name: user.name,
    goal: profile.goal,
    experience: profile.experience,
    constraints: profile.constraints,
    preferences: profile.preferences,
    city: profile.city,
    timezone: profile.timezone,
    cycleConsentAt: profile.cycleConsentAt ?? null,
    einwilligungAm: profile.einwilligungAm ?? null,
    birthYear: profile.birthYear ?? null,
    birthDate: profile.birthDate ?? null,
    heightCm: profile.heightCm ?? null,
    sex: profile.sex ?? null,
    trainingAgeYears: profile.trainingAgeYears ?? null,
    raceCandidates: (profile.raceCandidates ?? null) as RaceCandidateRow[] | null,
    watchOrphans: (profile.watchOrphans ?? null) as { workoutId: string | null; scheduleId: string | null }[] | null,
    weeklyGoalHours: profile.weeklyGoalHours ?? null,
    sport: profile.sport as Sport,
    secondarySports: (profile.secondarySports ?? []) as Sport[],
    level: profile.level as Level,
    memberSince: user.createdAt,
    onboardingCompleted: profile.onboardingCompleted,
    methodologyPreference: profile.methodologyPreference,
    coachIntroCompleted: profile.coachIntroCompleted,
    setupSchritt: profile.setupSchritt ?? null,
    setupCompletedAt: profile.setupCompletedAt ?? null,
    fundament: profile.fundament ?? null,
    beschwerden: profile.beschwerden ?? null,
    letzterSportwechsel: profile.letzterSportwechsel ?? null,
    erholung: profile.erholung ?? null,
    lastMassnahme: profile.lastMassnahme ?? null,
    langzeitBasis: profile.langzeitBasis ?? null,
    aufnahme: profile.aufnahme ?? null,
    verfuegbarkeit: profile.verfuegbarkeit ?? null,
    redsVerdachtSeit: profile.redsVerdachtSeit ?? null,
    koerperkompositionGeklaertAm: profile.koerperkompositionGeklaertAm ?? null,
    probezeitFreiDauerhaft: profile.probezeitFreiDauerhaft ?? false,
    probezeitBonusTage: profile.probezeitBonusTage ?? 0,
    probezeitFreiBis: profile.probezeitFreiBis ?? null,
    morningBriefingEnabled: profile.morningBriefingEnabled,
    morningBriefingTime: profile.morningBriefingTime,
    morningBriefingLatest: profile.morningBriefingLatest ?? null,
    morningBriefingLastSentDate: profile.morningBriefingLastSentDate,
    morningBriefingClaimedAt: profile.morningBriefingClaimedAt ?? null,
    proactiveLastRun: profile.proactiveLastRun ?? null,
    performanceSettings: profile.performanceSettings ?? null,
    indexFingerCm: profile.indexFingerCm ?? null,
    planLastRegeneratedAt: profile.planLastRegeneratedAt,
    planLastAttemptAt: profile.planLastAttemptAt ?? null,
    planUmgeplantAm: profile.planUmgeplantAm ?? null,
    settingsChangedAt: profile.settingsChangedAt ?? null,
    planLastRegenerationError: profile.planLastRegenerationError,
    planPhaseLabel: profile.planPhaseLabel,
    planPhaseFocus: profile.planPhaseFocus,
    planPhaseWoche: profile.planPhaseWoche ?? null,
    planMacroOutlook: profile.planMacroOutlook ?? null,
    nutritionTargets: zieleNachVorlieben(profile.nutritionTargets ?? null, normalisiereVorlieben(profile.textVorlieben)),
    lastBackgroundCheckAt: profile.lastBackgroundCheckAt ?? null,
    wakeState: profile.wakeState ?? null,
    role: profile.role ?? "user",
    sourcePriority: resolveSourceOrder(profile.sourcePriority ?? null),
    // Defensiv beim LESEN, nicht nur beim Schreiben: das Feld kann auch von
    // Hand in der DB landen, und getAthleteProfile laeuft auf praktisch jeder
    // angemeldeten Seite. Ein kaputtes JSON darf hier nichts umwerfen.
    trainingSkeleton: normalisiereSkelett(profile.trainingSkeleton),
    // Aufloesen statt casten: NOT NULL schuetzt gegen NULL, nicht gegen einen
    // falschen Wert. `coach_style = 'kumpel'` (Korrektur von Hand, Altbestand,
    // oder ein Modell, das "balanciert" statt "balanced" schreibt) kaeme sonst
    // als Union-Typ durch, ohne einer zu sein — dieselbe Vorsicht wie zwei
    // Zeilen darueber und bei sourcePriority.
    coachStyle: loeseCoachStyle(profile.coachStyle),
    replyLength: loeseReplyLength(profile.replyLength),
    trainingApproach: loeseTrainingApproach(profile.trainingApproach),
    essenHinweise: loeseEssenHinweise(profile.essenHinweise),
    textVorlieben: normalisiereVorlieben(profile.textVorlieben),
    kiZweitmeinung: profile.kiZweitmeinung ?? null,
    essplanVersandtag: profile.essplanVersandtag ?? null,
    ernaehrungVorlieben: profile.ernaehrungVorlieben ?? null,
    essplanSpur: profile.essplanSpur ?? null,
  };
}

type RaceCandidateRow = { name: string; datum: string; endDatum: string; signal: string; sport: string | null; sicherheit: string };

/** Die Begruendung der Ernaehrungsziele steht auf /ernaehrung und im Kontext: ohne das, was er nicht lesen will. */
function zieleNachVorlieben(n: NutritionTargets | null, vorlieben: readonly TextVorliebe[]): NutritionTargets | null {
  if (!n || vorlieben.length === 0) return n;
  return {
    ...n,
    ...(typeof n.rationale === "string" ? { rationale: ohneVorlieben(n.rationale, vorlieben) } : {}),
    ...(typeof n.day?.rationale === "string" ? { day: { ...n.day, rationale: ohneVorlieben(n.day.rationale, vorlieben) } } : {}),
  };
}

/**
 * Phase, Vorschau und Ernaehrungs-Begruendung ohne Verweis auf die internen
 * Grundlagen und ohne Namen aus dem Code (lib/ausgabeFilter.ts) — Dashboard, /plan und /ernaehrung
 * zeigen sie wortwoertlich. Felder, die nicht im Patch stehen, bleiben weg.
 */
function profilTexteIntern<
  P extends {
    planPhaseLabel?: string | null;
    planPhaseFocus?: string | null;
    planMacroOutlook?: { weekOffset: number; label: string; focus: string }[] | null;
    nutritionTargets?: NutritionTargets | null;
  },
>(patch: P): P {
  const neu = { ...patch };
  if (typeof neu.planPhaseLabel === "string") neu.planPhaseLabel = gespeicherterText(neu.planPhaseLabel);
  if (typeof neu.planPhaseFocus === "string") neu.planPhaseFocus = gespeicherterText(neu.planPhaseFocus);
  if (Array.isArray(neu.planMacroOutlook)) {
    neu.planMacroOutlook = neu.planMacroOutlook.map((w) => ({ ...w, label: gespeicherterText(w.label), focus: gespeicherterText(w.focus) }));
  }
  const n = neu.nutritionTargets;
  if (n) {
    neu.nutritionTargets = {
      ...n,
      ...(typeof n.rationale === "string" ? { rationale: gespeicherterText(n.rationale) } : {}),
      ...(n.day
        ? { day: { ...n.day, rationale: gespeicherterText(n.day.rationale), trainingSummary: gespeicherterText(n.day.trainingSummary) } }
        : {}),
    };
  }
  return neu;
}

export async function updateAthleteProfile(
  userId: string,
  patch: Partial<{
    goal: string;
    experience: string;
    constraints: string;
    preferences: string;
    city: string;
    timezone: string;
    birthYear: number | null;
    birthDate: string | null;
    heightCm: number | null;
    sex: string | null;
    trainingAgeYears: number | null;
    weeklyGoalHours: number | null;
    secondarySports: string[];
    sport: Sport;
    level: Level;
    onboardingCompleted: boolean;
    methodologyPreference: string;
    coachIntroCompleted: boolean;
    coachStyle: CoachStyle;
    replyLength: ReplyLength;
    trainingApproach: TrainingApproach;
    essenHinweise: EssenHinweise;
    textVorlieben: TextVorliebe[];
    morningBriefingEnabled: boolean;
    morningBriefingTime: string;
    morningBriefingLatest: string | null;
    // performanceSettings fehlt hier ABSICHTLICH (seit 17.10.2026): wer die
    // Leistungsschwellen schreibt, nimmt aendereLeistungsschwellen. Ueber
    // diesen Weg las jeder Aufrufer vorher das Profil und schrieb das ganze
    // Objekt zurueck — was dazwischen ein anderer Weg gesetzt hatte, war weg.
    indexFingerCm: number | null;
    planLastRegeneratedAt: Date;
    planLastAttemptAt: Date;
    planUmgeplantAm: Date;
    planLastRegenerationError: string | null;
    planPhaseLabel: string | null;
    planPhaseFocus: string | null;
    /** Nur zusammen mit planPhaseLabel schreiben (lib/plan.ts recordRegenerationOutcome). */
    planPhaseWoche: string | null;
    planMacroOutlook: { weekOffset: number; label: string; focus: string }[] | null;
    nutritionTargets: NutritionTargets | null;
    lastBackgroundCheckAt: Date | null;
    wakeState: WakeState | null;
    role: string;
    /** null = zurück auf die Werkseinstellung aus lib/sourcePriority.ts. */
    sourcePriority: string[] | null;
    /** R-35. null = Skelett aufheben. */
    trainingSkeleton: TrainingSkeleton | null;
    /** Tages-Analyse aus lib/zweitmeinung.ts — wird taeglich ueberschrieben. */
    kiZweitmeinung: KiZweitmeinung | null;
    raceCandidates: RaceCandidateRow[] | null;
    watchOrphans: { workoutId: string | null; scheduleId: string | null }[] | null;
    /** Einrichtung (/einrichten): letzter abgeschlossener Schritt, null = von vorn. */
    setupSchritt: string | null;
    /** Einrichtung abgeschlossen — setzt nur lib/einrichtenActions.ts, zusammen mit coachIntroCompleted. */
    setupCompletedAt: Date | null;
    /** RF-12: aerztliche Klaerung des Energie-Verdachts — setzt die Athletin selbst (update_athlete_settings). */
    koerperkompositionGeklaertAm: Date | null;
    /** Die Fundamentphase (lib/fundament.ts): Einrichtung, Werkzeug und Planpflege schreiben sie hier. */
    fundament: FundamentEintrag | null;
    /** Die gelernte Erholungsfaehigkeit (lib/erholungsfaehigkeit.ts): schreibt nur die Planpflege. */
    erholung: ErholungEintrag | null;
    /** Was die Lastpruefung herausgenommen hat: schreibt nur lib/lastpruefungAblauf.ts. */
    lastMassnahme: LastMassnahme | null;
    /** Der Langzeitwert fuer Ruhepuls und HRV: schreibt nur lib/langzeitPflege.ts. */
    langzeitBasis: LangzeitEintrag | null;
    /** Die Aufnahme (lib/aufnahme.ts). null oder ohne `ab` = Bestandskonto. */
    aufnahme: AufnahmeEintrag | null;
    /** Die Verfuegbarkeit je Fahrtag (lib/verfuegbarkeit.ts). */
    verfuegbarkeit: VerfuegbarkeitEintrag[] | null;
  }>,
): Promise<ProfilSchreibErgebnis> {
  // ── EIN ZEITSTEMPEL FUER PLAN-RELEVANTE AENDERUNGEN ──────────────────────
  //
  // Nur diese Felder entwerten den GANZEN Plan: Sportart und Level bestimmen
  // Zonenmodell und Cocktail, die Zweitsportarten das Mehrsport-Kontingent
  // (R-41), Wochenbudget und Ziel den Aufbau. Ein geaenderter Wohnort oder
  // eine neue Notiz gehoeren ausdruecklich NICHT dazu — sonst loeste jedes
  // Profil-Speichern einen Neuaufbau fuer ~0.12 $ aus.
  //
  // Hier und nicht beim Aufrufer: updateAthleteProfile ist der einzige
  // Schreibweg, damit kann es niemand vergessen. Ohne den Zeitstempel bliebe
  // der Ausloeser in planRefreshNeed dauerhaft stumm — ein Sportartwechsel
  // wuerde nie bemerkt, und der Plan schoebe weiter Laufeinheiten nach.
  // ── GEGEN DIE AKTUELLEN WERTE, NICHT GEGEN DIE SCHLUESSEL ────────────────
  //
  // Hier stand `PLAN_RELEVANT.some((f) => f in patch)` — also eine Pruefung auf
  // SCHLUESSEL-ANWESENHEIT. `updateProfile` (lib/actions.ts, das /profil-
  // Formular) baut seinen Patch unbedingt und hat alle fuenf Felder bei JEDEM
  // Speichern dabei. Wer nur den Wohnort aenderte, setzte damit den Zeitstempel
  // — und loeste genau den Neuaufbau aus, den der Kommentar oben ausschliesst.
  //
  // Gemessen am 18.08.: 16 Neuaufbauten in drei Tagen, 1.67 $, obwohl
  // PLAN_MAX_AGE_DAYS auf 21 steht. Ein Vergleich kostet eine Leseabfrage auf
  // Profil-Schreibwegen; ein unnoetiger Neuaufbau kostet 0.12 $.
  //
  // trainingApproach gehoert dazu (Phase 5): er verschiebt die Position
  // innerhalb der Baender und wirkt damit auf den naechsten Plan. Ueber das
  // Werkzeug loest er sofort eine Neuplanung aus; ueber das Formular greift
  // der Zeitstempel, und plan-review holt es beim naechsten Lauf nach.
  // Was der Athlet auf Dashboard, /plan und /ernaehrung liest, ohne Verweis
  // auf die internen Grundlagen (lib/internesWissen.ts). Hier, weil das der
  // einzige Schreibweg ist — Planung, Werkzeug und Tagesbedarf laufen durch.
  patch = profilTexteIntern(patch);
  // Die Fundamentphase gehoert dazu: ihr Beginn und ihr Ende aendern Zyklus, Qualitaet und Test.
  const PLAN_RELEVANT = ["sport", "level", "secondarySports", "weeklyGoalHours", "goal", "trainingApproach", "fundament"] as const;
  // `undefined` zaehlt nicht: Drizzle laesst solche Felder beim Schreiben weg,
  // es kann sich also nichts aendern.
  const kandidaten = PLAN_RELEVANT.filter((f) => f in patch && patch[f] !== undefined);

  let planRelevant = false;
  let skelettNachWechsel: TrainingSkeleton | null | undefined;
  // undefined = das Ereignis bleibt, wie es ist; null = es gibt danach keins.
  let wechsel: SportwechselEreignis | null | undefined;
  const ergebnis: ProfilSchreibErgebnis = { sportwechsel: null, sportartenGeaendert: false, hauptsportGeaendert: false, getauscht: false, nachEinrichtung: false };
  if (kandidaten.length > 0) {
    const [alt] = await db
      .select({
        sport: athleteProfiles.sport,
        level: athleteProfiles.level,
        secondarySports: athleteProfiles.secondarySports,
        weeklyGoalHours: athleteProfiles.weeklyGoalHours,
        goal: athleteProfiles.goal,
        trainingApproach: athleteProfiles.trainingApproach,
        trainingSkeleton: athleteProfiles.trainingSkeleton,
        fundament: athleteProfiles.fundament,
        setupCompletedAt: athleteProfiles.setupCompletedAt,
        setupSchritt: athleteProfiles.setupSchritt,
        letzterSportwechsel: athleteProfiles.letzterSportwechsel,
      })
      .from(athleteProfiles)
      .where(eq(athleteProfiles.userId, userId))
      .limit(1);

    // ── HAUPT- UND ZWEITSPORTART: EINE REGEL FUER JEDEN WEG (30.11.2026) ────
    //
    // lib/sportwahl.ts: wird eine Zweitsportart zur Hauptsportart, tauschen die beiden (nach
    // der Einrichtung), und die Hauptsportart steht nie zugleich unter den Zweitsportarten.
    // Hier und nicht in /profil allein: das Werkzeug des Coachs setzt `sport` ebenso, und dort
    // fiel die bisherige Hauptsportart genauso weg.
    const sportPatch = (patch.sport !== undefined || patch.secondarySports !== undefined) && alt;
    if (sportPatch) {
      // Getauscht wird nur, wenn die Einrichtung abgeschlossen ist UND nicht neu laeuft: nach «Von
      // vorne beginnen» bleibt setup_completed_at stehen (Anker der Probezeit), die Einrichtung
      // fragt die Sportarten aber neu, und ihre Liste «Dazu noch» fuehrt den eigenen Stand
      // (components/einrichten/SchrittSport.tsx) — ein Tausch dort waere unsichtbar (Review 30.11.2026).
      const einrichtungLaeuft = alt.setupSchritt != null && alt.setupSchritt !== "abschluss";
      const wahl = sportartenNachWahl({
        altSport: alt.sport,
        altZweit: alt.secondarySports ?? [],
        neuSport: patch.sport,
        neuZweit: patch.secondarySports,
        tauschen: !!alt.setupCompletedAt && !einrichtungLaeuft,
      });
      // `sport` nur, wenn er im Auftrag stand: ohne neue Hauptsportart bleibt sie, wie sie ist, und ein
      // Mitschreiben des eben gelesenen Werts koennte eine gleichzeitige Aenderung zuruecksetzen.
      patch = { ...patch, ...(patch.sport !== undefined ? { sport: wahl.sport as Sport } : {}), secondarySports: wahl.secondarySports };
      ergebnis.getauscht = wahl.getauscht;
    }
    // Ohne Zeile (kann bei einem Rennen zwischen Anlegen und Schreiben
    // vorkommen) gilt jede Angabe als Aenderung — lieber einmal zu viel neu
    // planen als einen Sportartwechsel verschlucken.
    const geprueft = PLAN_RELEVANT.filter((f) => f in patch && patch[f] !== undefined);
    planRelevant = !alt || geprueft.some((f) => vergleichswert(alt[f]) !== vergleichswert(patch[f]));

    // ── SPORTARTWECHSEL RAEUMT DAS SKELETT AUF (26.10.2026) ────────────────
    //
    // Hier, im einzigen Schreibweg, damit Werkzeug, /profil und Einrichtung
    // es nicht einzeln vergessen koennen: ein fester Termin der abgelegten
    // Sportart ("Di fix, MX Technik") faellt aus dem Skelett, sonst erzwingt
    // ihn die Normalisierung bei jedem Neuaufbau weiter. Setzt der Patch das
    // Skelett selbst, gilt seins.
    const vorher = alt ? [alt.sport, ...(alt.secondarySports ?? [])] : [];
    const nachher = alt ? [patch.sport ?? alt.sport, ...((patch.secondarySports ?? alt.secondarySports) ?? [])] : [];
    const jetzt = new Date().toISOString();
    if (sportPatch) {
      ergebnis.nachEinrichtung = !!alt.setupCompletedAt;
      ergebnis.hauptsportGeaendert = (patch.sport ?? alt.sport) !== alt.sport;
      const v = sportMenge(vorher[0], vorher.slice(1));
      const n = sportMenge(nachher[0], nachher.slice(1));
      ergebnis.sportartenGeaendert = ergebnis.hauptsportGeaendert || v.size !== n.size || [...v].some((x) => !n.has(x));
      // Der Schritt selbst, fuer den Grund des Neuaufbaus ("Sportarten geändert: Radsport neu").
      ergebnis.sportwechsel = sportwechselEreignis(vorher, nachher, jetzt);
    }
    // ── DER WECHSEL ALS EREIGNIS (lib/sportwechsel.ts, 16.11.2026) ──────────
    //
    // Fynns Delta vom 14.11.2026: ein Wechsel ist nie still. Was die abgelegte Sportart
    // noch nennt, steht danach als "von vor dem Wechsel" im Kontext, und jeder Neuaufbau
    // nennt den Grund. Erst nach der Einrichtung — dort ist die Wahl kein Wechsel.
    // Seit dem 30.11.2026 die NETTO-Aenderung einer Folge (sportwechselBuendeln): wer kurz
    // ab- und wieder ankreuzt, hat keinen Wechsel.
    const bisher = (alt?.letzterSportwechsel as SportwechselEreignis | null | undefined) ?? null;
    const folge = sportPatch && alt.setupCompletedAt ? sportwechselBuendeln({ vorher, nachher, am: jetzt, bisher }) : null;
    if (folge) wechsel = folge.ereignis;
    const sportGeaendert = sportPatch && !("trainingSkeleton" in patch);
    const geleert = bisher?.skelettFolge ?? null;
    if (sportGeaendert && (alt.trainingSkeleton || geleert)) {
      const beschreibe = (id: string) => ({
        id,
        name: SPORTS.find((x) => x.id === id)?.label ?? id,
        worte: [id, ...(SPORTS.find((x) => x.id === id)?.label.split(/[\s/]+/) ?? [])].filter((w) => w.length >= 2 && w.toLowerCase() !== "allgemein"),
      });
      // Nicht still (Fynns Delta vom 14.11.2026) — was wegfaellt und was nur ueber sein Wort die abgelegte
      // Sportart nennt ("Matchli"), steht danach im Skelett (sportwechsel): der Coach
      // fragt, /profil zeigt es, die Werkzeug-Rueckmeldung nennt es. Gerechnet vom Stand vor
      // der Folge (skelettNachSportwechselFolge): eine zurueckkehrende Sportart bringt zurueck,
      // was ihr kurzer Abschied entfernt hat.
      const s = skelettNachSportwechselFolge({
        aktuell: normalisiereSkelett(alt.trainingSkeleton),
        ereignisVorher: geleert ? { skelett: geleert.vorher, basis: geleert.basis, am: geleert.am } : null,
        vorherSportarten: vorher,
        sportarten: nachher,
        am: jetzt,
        kontingent: !!alt.setupCompletedAt,
        beschreibe,
      });
      skelettNachWechsel = s.skelett;
      // ── DER STAND EINES GELEERTEN SKELETTS (30.11.2026) ──────────────────
      //
      // Bleibt nichts uebrig, faehrt der Stand vor der Folge im Ereignis mit, sonst kaeme er nie
      // zurueck. Auch nach einem reinen Tausch, der kein Wechsel ist: ein Skelett aus nur einer
      // Blockphase leert sich, wenn Laufen die Hauptsportart wird — und der Tausch zurueck
      // Sekunden spaeter fand vorher nichts mehr. Ohne Ereignis traegt ihn eines ohne Kern
      // (sportwechselLaeuft uebergeht es). Bleibt ein Skelett, traegt es den Stand selbst.
      const traeger = wechsel !== undefined ? wechsel : bisher;
      if (s.vorherFuerEreignis) {
        wechsel = { ...(traeger ?? { am: jetzt, abgelegt: [], neu: [] }), skelettFolge: { ...s.vorherFuerEreignis, am: jetzt } };
      } else if (traeger?.skelettFolge) {
        wechsel = ohneSkelettFolge(traeger);
      }
    }
  }
  // Wer das Skelett selbst setzt, beantwortet einen geleerten Stand: er kehrt danach nicht zurueck.
  const skelettGesetzt = "trainingSkeleton" in patch && patch.trainingSkeleton !== undefined;
  if (skelettGesetzt && wechsel) wechsel = ohneSkelettFolge(wechsel);

  const mitSkelett = {
    ...patch,
    ...(skelettNachWechsel !== undefined ? { trainingSkeleton: skelettNachWechsel } : {}),
    ...(wechsel !== undefined
      ? { letzterSportwechsel: wechsel }
      : skelettGesetzt
        ? // Ohne gelesenes Ereignis: nur den gemerkten Stand entfernen, in derselben Anweisung.
          { letzterSportwechsel: sql`${athleteProfiles.letzterSportwechsel} - 'skelettFolge'` }
        : {}),
  };
  const werte = planRelevant ? { ...mitSkelett, settingsChangedAt: new Date() } : mitSkelett;
  // Drizzle wirft "No values to set", wenn nichts Schreibbares uebrig bleibt.
  // Vorher verdeckte der Zeitstempel diesen Fall bei plan-relevanten Feldern —
  // seit dem Vergleich oben tut er das nicht mehr, und ein Patch aus lauter
  // `undefined` (oder ein leerer) wuerde die Funktion zum Werfen bringen.
  if (!Object.values(werte).some((v) => v !== undefined)) return ergebnis;

  await db.update(athleteProfiles).set(werte).where(eq(athleteProfiles.userId, userId));
  if (patch.textVorlieben?.length) await planNachTextVorlieben(userId, patch.textVorlieben);
  return ergebnis;
}

/**
 * Was ein Schreiben an den Sportarten bewirkt hat — fuer den Neuaufbau, den /profil danach
 * anstoesst (lib/actions.ts planeNachSportwechsel), und die Rueckmeldung des Werkzeugs.
 */
export type ProfilSchreibErgebnis = {
  /** Der Schritt dieses Schreibens (nicht die Folge) — null, wenn die Menge gleich blieb. */
  sportwechsel: SportwechselEreignis | null;
  /** Hauptsportart oder Menge der Sportarten hat sich geaendert. */
  sportartenGeaendert: boolean;
  hauptsportGeaendert: boolean;
  /** Die bisherige Hauptsportart ist unter «Dazu noch» gerueckt (lib/sportwahl.ts). */
  getauscht: boolean;
  /** Die Einrichtung war abgeschlossen. */
  nachEinrichtung: boolean;
};

/**
 * Leistungsschwellen lesen, aendern und schreiben UNTER EINER ZEILENSPERRE.
 *
 * Warum nicht getAthleteProfile + updateAthleteProfile: die zwei
 * Chat-Schleifen (app/api/coach/route.ts, lib/chatbot.ts) fuehren die
 * Werkzeugaufrufe EINER Antwort parallel aus (Promise.all). Zwei
 * update_performance_settings in derselben Antwort — seit dem 17.10.2026 der
 * richtige Weg fuer einen Rad- UND einen Lauftest, weil ein Protokoll nur
 * noch die Felder seiner Sportart fuellt — lasen denselben Stand, und der
 * zweite schrieb den ersten wieder weg, waehrend beide "aktualisiert"
 * meldeten. Mit FOR NO KEY UPDATE wartet der zweite, bis der erste
 * geschrieben hat, und baut auf dessen Stand auf.
 *
 * Der EINZIGE Schreibweg der App in dieses Feld: Werkzeug, Garmin-Abgleich,
 * Schaetzung im Sync, Formular auf /analytics, FTP aus Apple Health und das
 * Trennen von Garmin gehen alle hierueber; updateAthleteProfile nimmt das Feld
 * nicht mehr an. Die Faelle stehen in tests/schwellenSchreibwege.test.mjs.
 *
 * Nur performance_settings wird geschrieben; die Plan-Zeitstempel und
 * Textfilter in updateAthleteProfile betreffen dieses Feld nicht.
 * Gibt `aendern` null zurueck, wird nichts geschrieben (nichts zu tun).
 * Rueckgabe: der Stand danach; null = es gibt kein Profil.
 */
export async function aendereLeistungsschwellen(
  userId: string,
  aendern: (alt: PerformanceSettings | null) => PerformanceSettings | null,
): Promise<PerformanceSettings | null> {
  return db.transaction(async (tx) => {
    const [zeile] = await tx
      .select({ s: athleteProfiles.performanceSettings })
      .from(athleteProfiles)
      .where(eq(athleteProfiles.userId, userId))
      .for("no key update");
    if (!zeile) return null;
    const neu = aendern(zeile.s ?? null);
    if (neu == null) return zeile.s ?? {};
    await tx.update(athleteProfiles).set({ performanceSettings: neu }).where(eq(athleteProfiles.userId, userId));
    return neu;
  });
}

/**
 * Die gemeldeten Beschwerden aendern (lib/beschwerden.ts) — lesen, aendern und
 * schreiben in EINER Transaktion mit Zeilensperre, wie aendereLeistungsschwellen.
 *
 * Der einzige Schreibweg der Spalte. Zwei Werkzeug-Aufrufe aus demselben Zug
 * (eine Meldung und ihr Nachtrag) laufen gleichzeitig an; ohne die Sperre gewinnt
 * der spaetere mit dem Stand von vorher, und die erste Meldung ist weg.
 *
 * `aendern` bekommt den rohen Stand und gibt die neue Liste zurueck, oder null fuer
 * "nichts zu schreiben". Rueckgabe: was `aendern` zusaetzlich mitgibt.
 */
export async function aendereBeschwerden<T>(
  userId: string,
  aendern: (alt: Beschwerde[] | null) => { liste: Beschwerde[] | null; ergebnis: T },
): Promise<T | null> {
  return db.transaction(async (tx) => {
    const [zeile] = await tx
      .select({ b: athleteProfiles.beschwerden })
      .from(athleteProfiles)
      .where(eq(athleteProfiles.userId, userId))
      .for("no key update");
    if (!zeile) return null;
    const { liste, ergebnis } = aendern(zeile.b ?? null);
    if (liste != null) {
      await tx.update(athleteProfiles).set({ beschwerden: liste }).where(eq(athleteProfiles.userId, userId));
    }
    return ergebnis;
  });
}

/**
 * Die Aufnahme aendern (lib/aufnahme.ts) — lesen, aendern und schreiben in EINER Transaktion mit
 * Zeilensperre, wie aendereBeschwerden: die Einrichtung, das Werkzeug und der Planlauf schreiben
 * verschiedene Teile desselben Felds. `aendern` gibt null zurueck, wenn nichts zu tun ist.
 * Rueckgabe: der Stand danach; null = es gibt kein Profil.
 */
export async function aendereAufnahme(userId: string, aendern: (alt: AufnahmeEintrag) => AufnahmeEintrag | null): Promise<AufnahmeEintrag | null> {
  return db.transaction(async (tx) => {
    const [zeile] = await tx
      .select({ a: athleteProfiles.aufnahme })
      .from(athleteProfiles)
      .where(eq(athleteProfiles.userId, userId))
      .for("no key update");
    if (!zeile) return null;
    const alt = zeile.a ?? {};
    const neu = aendern(alt);
    if (neu == null) return alt;
    await tx.update(athleteProfiles).set({ aufnahme: neu }).where(eq(athleteProfiles.userId, userId));
    return neu;
  });
}

/**
 * Ein Wert der fuenf plan-relevanten Felder als vergleichbare Zeichenkette.
 *
 * Drei Eigenheiten, die hier bewusst so behandelt werden:
 * - **Leere Liste und `null` gelten als gleich.** `secondary_sports` ist
 *   nullable: ein Athlet ohne Zweitsportart hat dort `null`, das Formular
 *   schickt aber `[]`. Ohne diese Gleichsetzung haette JEDES Speichern bei
 *   genau diesen Athleten einen Neuaufbau ausgeloest — also derselbe Fehler,
 *   den der Vergleich verhindern soll, nur fuer eine Teilmenge.
 * - Die Zweitsportarten werden sortiert verglichen — die Reihenfolge der
 *   Checkboxen ist Darstellung, keine Aussage.
 * - Bei `weeklyGoalHours` bleiben `0` und `null` UNTERSCHIEDLICH: 0 heisst
 *   "offen, der Coach bestimmt", null heisst "nie gefragt" (Session 44). Das
 *   ist der einzige Fall, in dem eine leere Angabe eine Aussage ist.
 */
export function vergleichswert(v: unknown): string {
  if (Array.isArray(v)) return v.length === 0 ? "" : JSON.stringify([...v].map(String).sort());
  // Objekte (Wochenskelett, Leistungsschwellen) ueber ihre JSON-Form. Fuer die
  // Felder in PLAN_RELEVANT aendert das nichts — keines davon ist ein Objekt —
  // aber lib/settingsTool.ts vergleicht damit auch `trainingSkeleton`, und
  // `String({})` waere dort fuer JEDEN Wert "[object Object]", also nie eine
  // Aenderung.
  if (v && typeof v === "object") return JSON.stringify(v);
  if (v === null || v === undefined) return "";
  return String(v);
}

// Für den Morgen-Briefing-Cron (app/api/cron/morning-briefing): alle Profile
// mit aktiviertem Briefing, die heute noch nicht beschickt wurden.
export async function getProfilesDueForMorningBriefing(todayIso: string) {
  const rows = await db
    .select({
      userId: athleteProfiles.userId,
      morningBriefingTime: athleteProfiles.morningBriefingTime,
      morningBriefingLastSentDate: athleteProfiles.morningBriefingLastSentDate,
    })
    .from(athleteProfiles)
    .where(eq(athleteProfiles.morningBriefingEnabled, true))
    // Wer am laengsten keine Morgennachricht bekommen hat, kommt zuerst dran
    // (NULL = noch nie, deshalb ausdruecklich NULLS FIRST — Postgres sortiert
    // NULL bei ASC sonst ans Ende). Vorher gab es gar keine Sortierung: bei
    // knappem Zeitbudget entschied damit die Reihenfolge aus der Datenbank,
    // wer eine Nachricht bekommt und wer nicht — und die ist ueber Laeufe
    // hinweg faktisch stabil.
    .orderBy(sql`${athleteProfiles.morningBriefingLastSentDate} asc nulls first`);
  return rows.filter((r) => r.morningBriefingLastSentDate !== todayIso);
}

export async function markMorningBriefingSent(userId: string, todayIso: string) {
  await db
    .update(athleteProfiles)
    .set({ morningBriefingLastSentDate: todayIso })
    .where(eq(athleteProfiles.userId, userId));
}

/**
 * Reserviert EINE ungefragte Nachricht. Nur der erste Aufrufer bekommt true.
 *
 * Funktioniert über Serverless-Invocations hinweg — im Gegensatz zu einem Set
 * im Prozessspeicher, das genau daran gescheitert ist: zwei gleichzeitig
 * laufende Hintergrund-Läufe schickten dieselbe Alarm-Nachricht in derselben
 * Sekunde, weil keiner den anderen sehen konnte.
 */
export async function claimNotification(userId: string, kind: string, dedupKey: string): Promise<boolean> {
  const rows = await db
    .insert(sentNotifications)
    .values({ userId, kind, dedupKey })
    // MIT FRIST. Eine Reservierung, die nie bestaetigt wurde und aelter ist als
    // CLAIM_TIMEOUT_MS, stammt von einem Lauf, der es nicht bis zum Versand
    // geschafft hat — meist ein harter Function-Abbruch, der weder catch noch
    // finally durchlaeuft. Ohne diese Uebernahme blieb sie fuer immer stehen
    // und der Tag war ohne Nachricht verbraucht. Eine BESTAETIGTE Zeile wird
    // dagegen nie uebernommen: dann ist die Nachricht wirklich raus.
    .onConflictDoUpdate({
      target: [sentNotifications.userId, sentNotifications.kind, sentNotifications.dedupKey],
      set: { createdAt: new Date() },
      setWhere: and(
        isNull(sentNotifications.confirmedAt),
        lt(sentNotifications.createdAt, new Date(Date.now() - CLAIM_TIMEOUT_MS)),
      ),
    })
    .returning({ id: sentNotifications.id });
  return rows.length > 0;
}

/**
 * Bestaetigt: die Nachricht ist wirklich raus.
 *
 * Erst danach ist die Zeile ein Versandbeleg statt einer Reservierung — und
 * erst danach ist sie gegen Uebernahme durch einen spaeteren Lauf geschuetzt.
 */
export async function confirmNotification(userId: string, kind: string, dedupKey: string): Promise<void> {
  try {
    await db
      .update(sentNotifications)
      .set({ confirmedAt: new Date() })
      .where(
        and(
          eq(sentNotifications.userId, userId),
          eq(sentNotifications.kind, kind),
          eq(sentNotifications.dedupKey, dedupKey),
        ),
      );
  } catch (err) {
    // Eine fehlende Bestaetigung darf nie einen erfolgreichen Versand kippen —
    // schlimmstenfalls darf ein spaeterer Lauf die Zeile uebernehmen.
    console.error(`Versandbestaetigung (${kind}) fuer ${userId} fehlgeschlagen:`, err);
  }
}

/**
 * Wurde diese Nachricht heute nachweislich ZUGESTELLT?
 *
 * Bewusst gegen `confirmedAt`, nicht gegen die blosse Existenz der Zeile: eine
 * unbestaetigte Zeile ist eine Reservierung, kein Versandbeleg — genau diese
 * Unterscheidung war der Grund, das Feld einzufuehren.
 */
export async function wurdeGesendet(userId: string, kind: string, dedupKey: string): Promise<boolean> {
  try {
    const [r] = await db
      .select({ id: sentNotifications.id })
      .from(sentNotifications)
      .where(
        and(
          eq(sentNotifications.userId, userId),
          eq(sentNotifications.kind, kind),
          eq(sentNotifications.dedupKey, dedupKey),
          isNotNull(sentNotifications.confirmedAt),
        ),
      )
      .limit(1);
    return Boolean(r);
  } catch (err) {
    console.error(`Versand-Abfrage (${kind}) fuer ${userId} fehlgeschlagen:`, err);
    return false;
  }
}

/** Gibt die Reservierung zurueck, wenn die Erzeugung fehlgeschlagen ist. */
export async function releaseNotification(userId: string, kind: string, dedupKey: string): Promise<void> {
  await db
    .delete(sentNotifications)
    .where(
      and(
        eq(sentNotifications.userId, userId),
        eq(sentNotifications.kind, kind),
        eq(sentNotifications.dedupKey, dedupKey),
      ),
    );
}

/** Schreibt fertige Versandbelege, ohne Reservierung davor. Was schon da ist, bleibt, wie es ist. */
export async function vermerkeVersand(userId: string, kind: string, dedupKeys: readonly string[]): Promise<void> {
  if (dedupKeys.length === 0) return;
  await db
    .insert(sentNotifications)
    .values([...new Set(dedupKeys)].map((dedupKey) => ({ userId, kind, dedupKey, confirmedAt: new Date() })))
    .onConflictDoNothing();
}

/** Welche dieser Schluessel schon einen bestaetigten Versand haben. */
export async function versandBelege(userId: string, kind: string, dedupKeys: readonly string[]): Promise<Set<string>> {
  if (dedupKeys.length === 0) return new Set();
  const zeilen = await db
    .select({ key: sentNotifications.dedupKey })
    .from(sentNotifications)
    .where(
      and(
        eq(sentNotifications.userId, userId),
        eq(sentNotifications.kind, kind),
        inArray(sentNotifications.dedupKey, [...dedupKeys]),
        isNotNull(sentNotifications.confirmedAt),
      ),
    );
  return new Set(zeilen.map((z) => z.key));
}

/** Fuer die Admin-Ansicht: was wurde zuletzt ungefragt verschickt? */
export async function getRecentNotifications(userId: string, limit = 20) {
  return db
    .select()
    .from(sentNotifications)
    // Die Planzahlen (lib/messgroessenPlan.ts) sind eine Messung, keine Nachricht.
    .where(and(eq(sentNotifications.userId, userId), ne(sentNotifications.kind, "plan-zahlen")))
    .orderBy(desc(sentNotifications.createdAt))
    .limit(limit);
}

/**
 * Reserviert das heutige Briefing in EINEM bedingten UPDATE — MIT FRIST.
 *
 * Warum nicht mehr ueber das Datumsfeld: dort war "reserviert" und "erledigt"
 * derselbe Zustand. Ein harter Abbruch dazwischen (Vercel-Zeitdeckel) umgeht
 * jedes catch und jedes finally, und der Tag blieb verbrannt — kein Retry, kein
 * Fehlereintrag, von aussen ununterscheidbar von einem Erfolg. Genau dieser
 * Zustand lag am 07.08. bei zwei von drei Konten vor.
 *
 * Jetzt zwei getrennte Felder: `claimedAt` haelt die LAUFENDE Reservierung
 * (verfaellt nach CLAIM_TIMEOUT_MS), `lastSentDate` bestaetigt erst die
 * tatsaechliche Zustellung. Ein Abbruch heilt sich damit nach 10 Minuten selbst,
 * und der naechste Tick im Morgenfenster holt es nach.
 */
/**
 * Reserviert die Plan-Neuerstellung fuer diesen Athleten.
 *
 * Gibt false zurueck, wenn bereits eine laeuft — der Aufrufer macht dann
 * nichts. Siehe athleteProfiles.planRegenClaimedAt fuer die Begruendung.
 */
export async function beanspruchePlanNeuplanung(userId: string): Promise<boolean> {
  const abgelaufenVor = new Date(Date.now() - CLAIM_TIMEOUT_MS);
  const rows = await db
    .update(athleteProfiles)
    .set({ planRegenClaimedAt: new Date() })
    .where(
      and(
        eq(athleteProfiles.userId, userId),
        or(
          isNull(athleteProfiles.planRegenClaimedAt),
          lt(athleteProfiles.planRegenClaimedAt, abgelaufenVor),
        ),
      ),
    )
    .returning({ userId: athleteProfiles.userId });
  return rows.length > 0;
}

/**
 * Gibt die Reservierung frei — IMMER im finally aufrufen.
 *
 * Ohne das bliebe der Athlet bis zum Ablauf der Frist gesperrt, auch nach
 * einem sauberen Lauf. Fehler werden geschluckt: eine misslungene Freigabe
 * darf das Ergebnis der Neuplanung nicht kippen, und die Frist raeumt sie
 * ohnehin ab.
 */
export async function gibPlanNeuplanungFrei(userId: string): Promise<void> {
  await db
    .update(athleteProfiles)
    .set({ planRegenClaimedAt: null })
    .where(eq(athleteProfiles.userId, userId))
    .catch((err) => console.error(`gibPlanNeuplanungFrei(${userId}):`, err));
}

export async function claimMorningBriefing(userId: string, todayIso: string): Promise<boolean> {
  const staleBefore = new Date(Date.now() - CLAIM_TIMEOUT_MS);
  const rows = await db
    .update(athleteProfiles)
    .set({ morningBriefingClaimedAt: new Date() })
    .where(
      and(
        eq(athleteProfiles.userId, userId),
        // Noch nicht erledigt. `ne(...)` ist in SQL bei NULL nicht wahr —
        // deshalb der isNull-Zweig, sonst bekaeme ein neues Konto nie eines.
        or(
          isNull(athleteProfiles.morningBriefingLastSentDate),
          ne(athleteProfiles.morningBriefingLastSentDate, todayIso),
        ),
        // Keine laufende (oder nur eine abgelaufene) Reservierung.
        or(
          isNull(athleteProfiles.morningBriefingClaimedAt),
          lt(athleteProfiles.morningBriefingClaimedAt, staleBefore),
        ),
      ),
    )
    .returning({ userId: athleteProfiles.userId });
  return rows.length > 0;
}

/**
 * Bestaetigt die tatsaechliche Zustellung — erst hier gilt der Tag als erledigt.
 * Die Reservierung wird dabei aufgehoben.
 */
export async function confirmMorningBriefingSent(userId: string, todayIso: string) {
  await db
    .update(athleteProfiles)
    .set({ morningBriefingLastSentDate: todayIso, morningBriefingClaimedAt: null })
    .where(eq(athleteProfiles.userId, userId));
}

/**
 * Gibt die Reservierung sofort frei (Erzeugung oder Zustellung fehlgeschlagen),
 * damit der naechste Tick es erneut versucht statt die Frist abzuwarten.
 * `lastSentDate` wird NICHT angefasst — es wurde beim Claim gar nicht gesetzt.
 */
export async function releaseMorningBriefing(userId: string) {
  await db
    .update(athleteProfiles)
    .set({ morningBriefingClaimedAt: null })
    .where(eq(athleteProfiles.userId, userId));
}

// Für den Nährstoff-Check-Cron (app/api/cron/nutrition-check) — alle Profile,
// die heute noch nicht geprüft wurden. Gleiches Dedup-Muster wie beim
// Morgen-Briefing; anders als dort keine "enabled"-Einstellung nötig, der
// Cron selbst entscheidet pro Nutzer, ob es heute überhaupt etwas zu prüfen
// gibt (geloggte Mahlzeiten + geplantes Training).
export async function getProfilesDueForNutritionCheck(todayIso: string) {
  const rows = await db
    .select({ userId: athleteProfiles.userId, nutritionCheckLastSentDate: athleteProfiles.nutritionCheckLastSentDate })
    .from(athleteProfiles);
  return rows.filter((r) => r.nutritionCheckLastSentDate !== todayIso);
}

export async function markNutritionCheckSent(userId: string, todayIso: string) {
  await db
    .update(athleteProfiles)
    .set({ nutritionCheckLastSentDate: todayIso })
    .where(eq(athleteProfiles.userId, userId));
}

// Quelle für alles, was der Athlet selbst nachträgt statt ein Gerät zu
// synchronisieren ("bin gelaufen, hatte die Uhr nicht dabei").
// Definiert in lib/sourcePriority.ts (dort steht auch, warum sie überall
// zuerst gilt), hier nur weitergereicht — die vielen bestehenden Importe aus
// repo.ts bleiben damit gültig.
export { MANUAL_SOURCE };

/**
 * Die Wunsch-Reihenfolge der Datenquellen dieses Athleten.
 *
 * Bewusst eine eigene, schmale Abfrage statt getAthleteProfile(): sie läuft in
 * praktisch jedem Lesepfad (Dashboard, /analytics, Coach-Kontext, jeder Sync)
 * und braucht genau eine Spalte. Wer das Profil ohnehin schon geladen hat,
 * reicht die Reihenfolge stattdessen als Parameter durch.
 */
export async function getSourceOrder(userId: string): Promise<string[]> {
  const [row] = await db
    .select({ order: athleteProfiles.sourcePriority })
    .from(athleteProfiles)
    .where(eq(athleteProfiles.userId, userId))
    .limit(1);
  return resolveSourceOrder(row?.order ?? null);
}

// Eine Quellenwahl filtert die GERÄTE — manuell Nachgetragenes zählt immer
// mit. Vorher fiel es durch: SOURCE_PRIORITY (s.u.) kennt "Manuell" nicht,
// also gewann bei jedem Athleten mit Garmin/Strava das Gerät, und die von
// Hand erfasste Einheit war auf Dashboard und /analytics unsichtbar —
// inklusive Wochen-km, Belastungsgrafik, CTL/ATL/TSB und Injury Risk.
// log_training verspricht dem Athleten aber wörtlich "zählt ab jetzt in der
// Trainingslast mit"; das hat der Code bis hier nicht eingelöst.
// Seit den Indoor-Plattformen gilt dasselbe fuer ZUSATZ_QUELLEN (Zwift,
// MyWhoosh): sie decken nur Rollentrainer-Fahrten ab und koennen deshalb nie
// Primaerquelle sein — wuerden hier also weggefiltert.
//
// EHRLICH DAZU: dieser Zweig ist heute unerreichbar. Kein Aufrufer uebergibt
// noch eine Quelle; Dashboard und /analytics wurden bewusst umgestellt, weil
// der Filter an echten Daten Einheiten verschluckte. Die Zeile bleibt
// trotzdem richtig — ein toter Zweig, der bei seiner Wiederbelebung falsch
// waere, ist eine Falle mit Zeitzuender. Die Liste steht in
// lib/sourcePriority.ts, damit der naechste Verbraucher nicht wieder nur
// "Manuell" nimmt und die Zusatzquellen vergisst.
/**
 * Wie viele der neuesten Zeilen die GROSSEN Spalten tragen (Runden,
 * Kraftsaetze, Segmente, Coach-Einordnung). Der Rest kommt schlank.
 *
 * 20 deckt alles ab, was diese Spalten liest: die heutigen Einheiten
 * (Coach-Einordnung), die neueste (Drift aus den Runden, Segment-Befund),
 * und den Rueckblick der letzten sieben Einheiten — bei zwei Quellen sind
 * das bis zu 14 Zeilen. Wer weiter hinten Details braucht, holt die EINE
 * Zeile per id (getActivityById), wie die Karte im Dashboard.
 */
export const DETAIL_ZEILEN = 20;

/**
 * Die skalaren Felder aus garmin_detail plus die Zonen — alles, was ueber
 * ALLE Zeilen gelesen wird (EF-Trend, Hitze, Zonen-Verteilung auf /analytics,
 * Startzeit fuer das Soll-Ist, Geraet und fremde Quelle fuer die Nennung,
 * lib/garminNennung.ts). Was fehlt, sind die Listen, die nur die
 * neueste Einheit und die Detailkarte brauchen: runden (51 % des Details),
 * kraftSaetze, leistungsZonenMinuten, versuche. Von den Runden kommen fuenf
 * Zahlen als kurze Liste mit (gemessen 24.12.2026: 23 bis 31 KB je Konto),
 * sonst liesse sich der Puls aelterer Einheiten nicht pruefen
 * (lib/pulsPruefung.ts). NULL bleibt NULL — der
 * Kontext prueft `garminDetail != null`, ein leeres Objekt waere dort ein
 * falsches "Detail vorhanden".
 */
const GARMIN_SKALAR = sql<GarminActivityDetail | null>`case when ${activitiesTable.garminDetail} is null then null else jsonb_build_object(
  'maxHr', ${activitiesTable.garminDetail}->'maxHr',
  'kalorien', ${activitiesTable.garminDetail}->'kalorien',
  'hoehenmeter', ${activitiesTable.garminDetail}->'hoehenmeter',
  'trittfrequenz', ${activitiesTable.garminDetail}->'trittfrequenz',
  'trainingseffektAerob', ${activitiesTable.garminDetail}->'trainingseffektAerob',
  'trainingseffektAnaerob', ${activitiesTable.garminDetail}->'trainingseffektAnaerob',
  'startZeit', ${activitiesTable.garminDetail}->'startZeit',
  'wetter', ${activitiesTable.garminDetail}->'wetter',
  'zonenMinuten', ${activitiesTable.garminDetail}->'zonenMinuten',
  'letzteRunde', ${activitiesTable.garminDetail}->'runden'->-1,
  'sensoren', ${activitiesTable.garminDetail}->'sensoren',
  'pulsRunden', (
    select jsonb_agg(jsonb_build_array(r.x->'puls', r.x->'sekunden', r.x->'paceMinProKm', r.x->'frequenz', r.x->'watt') order by r.nr)
    from jsonb_array_elements(
      case when jsonb_typeof(${activitiesTable.garminDetail}->'runden') = 'array' then ${activitiesTable.garminDetail}->'runden' else '[]'::jsonb end
    ) with ordinality r(x, nr)
  ),
  'geraet', ${activitiesTable.garminDetail}->'geraet',
  'quelle', ${activitiesTable.garminDetail}->'quelle',
  'nurZusammenfassung', ${activitiesTable.garminDetail}->'nurZusammenfassung'
) end`;

/**
 * STRAVA BLEIBT DRAUSSEN (23.12.2026, Entscheid Fynn).
 *
 * Strava-Daten sieht nur der Athlet selbst (getStravaEinheitenFuerAnzeige). Coach,
 * Plan, Auswertung, Bilder, Karten und KI-Apps bekommen nichts davon, auch nichts
 * Abgeleitetes (Stravas API-Policy 5.3, 5.4). Darum steht die Bedingung in JEDER
 * lesenden Abfrage dieser Datei und nicht beim Aufrufer: vergisst sie eine neue
 * Abfrage, faellt tests/stravaGrenze.test.mjs um.
 */
const OHNE_STRAVA = ne(activitiesTable.source, STRAVA_QUELLE);

/** Die schlanke Zeile: alles, was Trainingslast, Trend und Anzeige-Listen brauchen. */
const KONTEXT_SPALTEN = {
  id: activitiesTable.id,
  userId: activitiesTable.userId,
  date: activitiesTable.date,
  startedAt: activitiesTable.startedAt,
  title: activitiesTable.title,
  type: activitiesTable.type,
  distanceKm: activitiesTable.distanceKm,
  durationMin: activitiesTable.durationMin,
  // Fuer den Wochenumfang (lib/wochenumfang.ts umfangsMinuten): Gesamtzeit samt Stopps.
  gesamtMin: activitiesTable.gesamtMin,
  avgHr: activitiesTable.avgHr,
  avgPaceMinPerKm: activitiesTable.avgPaceMinPerKm,
  source: activitiesTable.source,
  externalId: activitiesTable.externalId,
  rpe: activitiesTable.rpe,
  rpeSource: activitiesTable.rpeSource,
  feeling: activitiesTable.feeling,
  avgWatts: activitiesTable.avgWatts,
  maxWatts: activitiesTable.maxWatts,
  normalizedWatts: activitiesTable.normalizedWatts,
  deviceWatts: activitiesTable.deviceWatts,
  calories: activitiesTable.calories,
  elevationGainM: activitiesTable.elevationGainM,
  elevationLossM: activitiesTable.elevationLossM,
  createdAt: activitiesTable.createdAt,
  garminDetail: GARMIN_SKALAR,
  // Abschnitt 19 (R-74d): zwei Zahlen aus der Spur statt der ganzen Spur
  // (rund 10 KB je Einheit) — ob es einen Rundlauf gibt und ob ueberhaupt
  // eine Spur da ist (Laufband). Siehe Route.startZielM.
  routeStartZielM: sql<number | null>`(${activitiesTable.route}->>'startZielM')::int`,
  hatSpur: sql<boolean>`coalesce((${activitiesTable.route}->>'punkte')::int, 0) > 0`,
  // MX-Messwerte (R-55/R-56). Anders als garmin_detail NICHT beschnitten:
  // die Spalte ist bei jedem Athleten ohne Hand-Dynamometer null und kostet
  // dann nichts. Waere sie hier nicht dabei, saehe die Muster-Erkennung
  // ausserhalb der neuesten DETAIL_ZEILEN gar keine Griffkraft — und ein
  // fehlendes Feld ist von 'nicht gemessen' nicht zu unterscheiden.
  mxMessung: activitiesTable.mxMessung,
};

/**
 * Die volle Zeile einer Liste. Zwei Dinge fehlen, weil sie nur jemand liest, der
 * nach DIESER Einheit fragt (getActivityById): die Messreihen und die weiteren
 * Rundenwerte. Seit die Uhr ihre Datei schickt, wiegen die Reihen rund 90 KB je
 * Stunde. Bei 20 Zeilen je Aufruf waeren das fast 2 MB, die niemand anschaut.
 */
const LISTEN_SPALTEN = {
  ...ohneSpalten(getTableColumns(activitiesTable), ["workoutSeries", "garminDetail"] as const),
  garminDetail: sql<GarminActivityDetail | null>`${activitiesTable.garminDetail} - 'rundenMehr'`,
};

type AktivitaetVoll = InferSelectModel<typeof activitiesTable>;
type AktivitaetSchlank = {
  [K in keyof typeof KONTEXT_SPALTEN]: K extends keyof AktivitaetVoll
    ? AktivitaetVoll[K]
    : (typeof KONTEXT_SPALTEN)[K] extends SQL<infer T>
      ? T
      : never;
};

/**
 * Eine Zeile aus getActivities.
 *
 * Die optionalen Felder sind NUR bei den DETAIL_ZEILEN neuesten gesetzt;
 * `undefined` heisst "nicht geladen", `null` heisst "geladen, leer". Wer
 * den Unterschied braucht (die Detailkarte), prueft auf undefined.
 */
/**
 * Die Sichtgrenze einer Seite (lib/sichtgrenze.ts): `bis` ist der letzte Tag,
 * dessen synchronisierte Daten die App zeigt. Fehlt sie, gilt alles. Nur
 * Seiten und ihre Routen geben sie mit — Sync, Coach, Planung und der MCP
 * lesen immer den ganzen Bestand.
 */
export type SichtOpts = { bis?: string | null };

export type AktivitaetKontext = AktivitaetSchlank &
  Partial<
    Pick<
      AktivitaetVoll,
      | "coachNote"
      | "coachNoteClaimedAt"
      | "stravaSegments"
      | "stravaSegmentsAt"
      | "garminDetailAt"
      | "manualFields"
      // Die Streckenspur ist mit rund 10 KB je Einheit die groesste einzelne
      // Spalte — sie gehoert deshalb NICHT in die schlanke Auswahl. Gebraucht
      // wird sie nur dort, wo sie auch gezeichnet wird.
      | "route"
    >
  >;

/**
 * Zwei Abfragen, eine Liste — und das ist der groesste Egress-Posten des
 * ganzen Projekts gewesen.
 *
 * Gemessen an der Produktion (05.09.2026): diese Funktion lief 2091x pro Tag
 * mit LAST_ZEILEN Zeilen zu je 936 Byte — davon 832 Byte in drei Spalten
 * (garmin_detail, strava_segments, coach_note), die von 500 Zeilen ein bis
 * drei lesen. 3.4 von 5 GB Monats-Egress fuer Daten, die nirgends ankamen.
 *
 * Jetzt kommt die Liste schlank (Zahlen + Skalare + Zonen), und die
 * DETAIL_ZEILEN neuesten werden per id voll nachgeladen — in DERSELBEN
 * Funktion, nicht beim Aufrufer: ein Dutzend Stellen laden diese Liste
 * direkt, und "jeder holt sein Detail selbst" war genau das Muster, das
 * lib/kontextBausteine.ts beseitigt hat. Dieselbe Tabelle, dieselben Zeilen,
 * dieselbe Sortierung; nur der Ballast fehlt.
 */
export async function getActivities(userId: string, limit = 20, source?: string, sicht: SichtOpts = {}): Promise<AktivitaetKontext[]> {
  const mit = source && !IMMER_MITLESEN.includes(source) ? [source, ...IMMER_MITLESEN] : [...IMMER_MITLESEN];
  const schlank = await db
    .select(KONTEXT_SPALTEN)
    .from(activitiesTable)
    .where(
      and(
        eq(activitiesTable.userId, userId),
        OHNE_STRAVA,
        source ? inArray(activitiesTable.source, mit) : undefined,
        // Die Sichtgrenze IN der Abfrage, vor dem limit: danach gefiltert,
        // blieben bei jemandem, der seit Monaten trainiert, null Zeilen uebrig
        // statt der letzten vor der Grenze (lib/sichtgrenze.ts).
        sicht.bis ? lte(activitiesTable.date, sicht.bis) : undefined,
      ),
    )
    // Zweitschluessel ist Pflicht, nicht Kosmetik: "date" hat nur Tages-
    // aufloesung, und ohne stabilen Tiebreaker darf Postgres bei Gleichstand
    // jede Reihenfolge liefern. Der Athletenkontext saehe dann zwischen zwei
    // Nachrichten anders aus, obwohl sich nichts geaendert hat — und der
    // Prompt-Cache (Byte-Prefix!) waere entwertet.
    .orderBy(desc(activitiesTable.date), desc(activitiesTable.createdAt), asc(activitiesTable.id))
    .limit(limit);

  const detailIds = schlank.slice(0, DETAIL_ZEILEN).map((r) => r.id);
  if (detailIds.length === 0) return schlank;
  const voll = await db.select(LISTEN_SPALTEN).from(activitiesTable).where(inArray(activitiesTable.id, detailIds));
  const vollNachId = new Map(voll.map((r) => [r.id, r]));
  // Reihenfolge und Zeilenmenge bleiben die der schlanken Abfrage — die
  // zweite liefert nur mehr Spalten fuer dieselben ids. Zusammengelegt statt
  // ersetzt: die berechneten Felder (routeStartZielM, hatSpur) gibt es nur in
  // der schlanken Zeile.
  return schlank.map((r) => {
    const v = vollNachId.get(r.id);
    return v ? { ...r, ...v } : r;
  });
}

/**
 * Die Einheiten eines Zeitraums mit ihren Messwerten, die neuesten zuerst: fuer Fragen
 * wie "wie entwickelt sich meine Schrittfrequenz" (lib/einheitWerte.ts). Ohne die Listen
 * im Detail, die je Zeile mehrere Kilobyte wiegen; getActivities traegt die Messwerte nur
 * bei den neuesten.
 */
export async function getEinheitenMitWerten(userId: string, von: string, bis: string, source: string) {
  const t = activitiesTable;
  return db
    .select({
      date: t.date,
      title: t.title,
      type: t.type,
      distanceKm: t.distanceKm,
      durationMin: t.durationMin,
      avgHr: t.avgHr,
      avgPaceMinPerKm: t.avgPaceMinPerKm,
      avgWatts: t.avgWatts,
      garminDetail: sql<GarminActivityDetail | null>`${t.garminDetail} - '{runden,rundenMehr,phasen,kraftSaetze,zonenMinuten,leistungsZonenMinuten}'::text[]`,
    })
    .from(t)
    .where(and(eq(t.userId, userId), OHNE_STRAVA, eq(t.source, source), gte(t.date, von), lte(t.date, bis)))
    .orderBy(desc(t.date), desc(t.createdAt), asc(t.id));
}

/**
 * Nachtrag: der Start-Ziel-Abstand fuer Spuren, die vor dem 24.09.2026
 * gespeichert wurden (Abschnitt 19, R-74d — Rundlauf heisst Abstieg =
 * Aufstieg). Neue Spuren bekommen ihn in baueRoute; diese hier lagen schon da.
 *
 * Nur die letzten `tage` Tage, mehr braucht der Abstiegskanal nicht, und
 * hoechstens `grenze` Zeilen je Aufruf. Danach findet die Abfrage nichts
 * mehr, der Aufruf je Takt kostet dann eine leere Abfrage. Wirft nie: ein
 * fehlender Abstand heisst "Abstieg unbekannt", kein Fehler.
 */
export async function ergaenzeStartZiel(userId: string, tage = 60, grenze = 200): Promise<number> {
  try {
    const zeilen = await db
      .select({ id: activitiesTable.id, route: activitiesTable.route })
      .from(activitiesTable)
      .where(
        and(
          eq(activitiesTable.userId, userId),
          OHNE_STRAVA,
          gte(activitiesTable.date, shiftIsoDate(todayIsoZurich(), -tage)),
          isNotNull(activitiesTable.route),
          sql`coalesce((${activitiesTable.route}->>'punkte')::int, 0) > 0`,
          sql`${activitiesTable.route}->'startZielM' is null`,
        ),
      )
      .limit(grenze);
    let n = 0;
    for (const z of zeilen) {
      const m = z.route ? startZielAusRoute(z.route) : null;
      if (m == null) continue;
      await db
        .update(activitiesTable)
        .set({ route: sql`jsonb_set(${activitiesTable.route}, '{startZielM}', to_jsonb(${m}::int))` })
        .where(eq(activitiesTable.id, z.id));
      n++;
    }
    return n;
  } catch (err) {
    console.error(`ergaenzeStartZiel fuer ${userId} fehlgeschlagen:`, err);
    return 0;
  }
}

// Für das proaktive Post-Workout-Feedback (lib/postWorkoutFeedback.ts):
// Aktivitäten der letzten `days` Tage, für die der Coach noch keine
// Rückmeldung gegeben hat (coachNote ist NULL). Auf wenige Tage begrenzt,
// damit ein Erst-Sync mit Monaten an Altdaten nicht Dutzende Nachrichten
// auf einmal auslöst.
// Manuell Nachgetragenes ist bewusst ausgenommen: diese Einheit hat der
// Coach Sekunden zuvor selbst eingetragen (oder der Athlet ihm davon
// erzählt) — eine proaktive "wie war's?"-Nachricht dazu wäre absurd.
/**
 * Unkommentierte Einheiten der letzten `days` Tage.
 *
 * `nichtVor`: nur Zeilen, die NACH diesem Zeitpunkt in die Datenbank kamen
 * (created_at, nicht das Trainingsdatum). Der Aufrufer gibt hier den
 * Abschluss der Einrichtung mit: was waehrend der Einrichtung synchronisiert
 * wurde, lag schon da, als der Athlet die Fragen beantwortete — dafuer soll
 * nach dem Abschluss keine Rueckmeldung mehr entstehen (AUFTRAG-ONBOARDING.md,
 * Schritt 1). created_at statt started_at, weil started_at je nach Anbieter
 * eine Ortszeit ohne Zone oder ein ISO-Zeitstempel ist — die beiden Formen
 * sind nicht vergleichbar, created_at ist ein echter Zeitstempel.
 */
export async function getUncoachedRecentActivities(userId: string, days: number, opts: { nichtVor?: Date | null } = {}) {
  const since = new Date();
  since.setDate(since.getDate() - days);
  const sinceIso = since.toISOString().slice(0, 10);
  return db
    .select()
    .from(activitiesTable)
    .where(
      and(
        eq(activitiesTable.userId, userId),
        OHNE_STRAVA,
        isNull(activitiesTable.coachNote),
        gte(activitiesTable.date, sinceIso),
        ne(activitiesTable.source, MANUAL_SOURCE),
        ...(opts.nichtVor ? [gte(activitiesTable.createdAt, opts.nichtVor)] : []),
      ),
    )
    .orderBy(activitiesTable.date);
}

/**
 * Die Einheiten seit einem Tag, schlank: ohne Detail, Verlauf und Strecke, die je Zeile
 * mehrere Kilobyte wiegen. Fuer die Frage, ob eine Einheit reif zum Auswerten ist
 * (lib/auswertungReifAblauf.ts).
 */
export async function getEinheitenFuerReife(userId: string, seitIso: string) {
  return db
    .select({
      id: activitiesTable.id,
      date: activitiesTable.date,
      title: activitiesTable.title,
      type: activitiesTable.type,
      distanceKm: activitiesTable.distanceKm,
      durationMin: activitiesTable.durationMin,
      avgHr: activitiesTable.avgHr,
      avgPaceMinPerKm: activitiesTable.avgPaceMinPerKm,
      source: activitiesTable.source,
      startedAt: activitiesTable.startedAt,
      createdAt: activitiesTable.createdAt,
      garminDetailAt: activitiesTable.garminDetailAt,
      coachNote: activitiesTable.coachNote,
    })
    .from(activitiesTable)
    .where(and(eq(activitiesTable.userId, userId), OHNE_STRAVA, gte(activitiesTable.date, seitIso)))
    .orderBy(desc(activitiesTable.date), desc(activitiesTable.createdAt));
}

/** Die Einheiten, die seit diesem Zeitpunkt hereinkamen und die noch niemand auszuwerten versucht hat. */
export async function offeneEinheitenSeit(userId: string, seit: Date): Promise<{ date: string; createdAt: Date }[]> {
  return db
    .select({ date: activitiesTable.date, createdAt: activitiesTable.createdAt })
    .from(activitiesTable)
    .where(
      and(
        eq(activitiesTable.userId, userId),
        OHNE_STRAVA,
        isNull(activitiesTable.coachNote),
        isNull(activitiesTable.coachNoteClaimedAt),
        ne(activitiesTable.source, MANUAL_SOURCE),
        gte(activitiesTable.createdAt, seit),
      ),
    );
}

// (getActivityHrByExternalId ist entfallen: der Garmin-Sync lud damit gezielt
// Einheiten ohne Ø-Puls nach — genau dieser zweite Abruf desselben Endpunkts
// ist weggefallen, der Ø-Puls kommt jetzt aus dem Detailabruf.)

// Schreibt das Kurzprotokoll des letzten Chat-Durchlaufs. Darf NIE werfen —
// eine Diagnose-Notiz darf den Chat nicht gefährden.
export async function recordCoachTurn(userId: string, log: CoachTurnLog): Promise<void> {
  try {
    await db.update(athleteProfiles).set({ coachLastTurn: log }).where(eq(athleteProfiles.userId, userId));
  } catch (err) {
    console.error(`recordCoachTurn fehlgeschlagen für User ${userId}:`, err);
  }
}

/**
 * Schreibt das Protokoll des letzten Hintergrund-Laufs. Darf NIE werfen — eine
 * Diagnose-Notiz darf den Lauf nicht gefährden.
 */
export async function recordProactiveRun(userId: string, log: ProactiveRunLog): Promise<void> {
  try {
    await db.update(athleteProfiles).set({ proactiveLastRun: log }).where(eq(athleteProfiles.userId, userId));
  } catch (err) {
    console.error(`recordProactiveRun fehlgeschlagen für User ${userId}:`, err);
  }
}

/** Protokoll des letzten Hintergrund-Laufs — für die Engine-Ansicht. */
export async function getProactiveRun(userId: string): Promise<ProactiveRunLog | null> {
  const [row] = await db
    .select({ log: athleteProfiles.proactiveLastRun })
    .from(athleteProfiles)
    .where(eq(athleteProfiles.userId, userId))
    .limit(1);
  return row?.log ?? null;
}

/** Kurzprotokoll des letzten Chat-Durchlaufs — für die Engine-Ansicht. */
export async function getCoachTurn(userId: string): Promise<CoachTurnLog | null> {
  const [row] = await db
    .select({ log: athleteProfiles.coachLastTurn })
    .from(athleteProfiles)
    .where(eq(athleteProfiles.userId, userId))
    .limit(1);
  return row?.log ?? null;
}

export async function markActivityCoached(activityId: string, note: string) {
  await db.update(activitiesTable).set({ coachNote: gespeicherterText(note) }).where(eq(activitiesTable.id, activityId));
}

// Aktivitäten der letzten `days` Tage inklusive der bereits kommentierten —
// nötig, um zu erkennen, dass für dieselbe reale Einheit schon eine Nachricht
// rausging (die Zweitquelle trifft oft erst in einem späteren Sync ein, dann
// ist die Erstquelle nicht mehr Teil der "unkommentiert"-Liste).
export async function getRecentActivitiesForDedup(userId: string, days: number) {
  const since = new Date();
  since.setDate(since.getDate() - days);
  const sinceIso = since.toISOString().slice(0, 10);
  return db
    .select()
    .from(activitiesTable)
    .where(and(eq(activitiesTable.userId, userId), OHNE_STRAVA, gte(activitiesTable.date, sinceIso)))
    .orderBy(activitiesTable.date);
}

// Eine abgebrochene Function (Vercel-Timeout, Deploy mittendrin) darf eine
// Aktivität nicht dauerhaft blockieren — nach dieser Frist ist eine
// Reservierung wieder frei.
const CLAIM_TIMEOUT_MS = 10 * 60 * 1000;

// Reserviert Aktivitäten für die Feedback-Erzeugung — atomar, in EINEM
// UPDATE mit Bedingung. Zurück kommen nur die Zeilen, die dieser Aufruf
// tatsächlich gewonnen hat; ein parallel laufender Aufruf bekommt sie nicht
// und erzeugt deshalb keine zweite Nachricht.
export async function claimActivitiesForFeedback(activityIds: string[]): Promise<string[]> {
  if (activityIds.length === 0) return [];
  const staleBefore = new Date(Date.now() - CLAIM_TIMEOUT_MS);
  const rows = await db
    .update(activitiesTable)
    .set({ coachNoteClaimedAt: new Date() })
    .where(
      and(
        inArray(activitiesTable.id, activityIds),
        isNull(activitiesTable.coachNote),
        or(isNull(activitiesTable.coachNoteClaimedAt), lt(activitiesTable.coachNoteClaimedAt, staleBefore)),
      ),
    )
    .returning({ id: activitiesTable.id });
  return rows.map((r) => r.id);
}

// Gibt eine Reservierung wieder frei (Modellaufruf fehlgeschlagen) — damit der
// nächste Durchlauf es sofort erneut versuchen kann, statt CLAIM_TIMEOUT_MS
// zu warten.
export async function releaseActivityClaims(activityIds: string[]) {
  if (activityIds.length === 0) return;
  await db
    .update(activitiesTable)
    .set({ coachNoteClaimedAt: null })
    .where(and(inArray(activitiesTable.id, activityIds), isNull(activitiesTable.coachNote)));
}

export async function getActivityById(userId: string, activityId: string) {
  const [row] = await db
    .select()
    .from(activitiesTable)
    .where(and(eq(activitiesTable.userId, userId), OHNE_STRAVA, eq(activitiesTable.id, activityId)))
    .limit(1);
  return row;
}

/** Eine Einheit fuer die Detailkarte im Browser: dieselben Spalten wie die neuesten Zeilen der Liste. */
export async function getEinheitFuerKarte(userId: string, activityId: string) {
  const [row] = await db
    .select(LISTEN_SPALTEN)
    .from(activitiesTable)
    .where(and(eq(activitiesTable.userId, userId), OHNE_STRAVA, eq(activitiesTable.id, activityId)))
    .limit(1);
  return row;
}

/**
 * Nur die Streckenspuren zu einer Handvoll Einheiten — ohne `garminDetail`, das
 * mehrere Kilobyte wiegt.
 *
 * Eigene Abfrage, weil die Spur SPAETER entsteht als die Zeile: sie kommt aus
 * dem Detail-Abruf, der nach dem Anlegen laeuft. Wer die Zeile einmal geladen
 * hat und Sekunden danach ein Bild daraus zeichnen will, haelt womoeglich ein
 * `route: null` im Speicher, waehrend die Datenbank laengst eine Spur hat.
 *
 * Live gemessen am 19.09.2026 ("Kuenten Laufen"): Zeile angelegt 09:30:42.254,
 * Post-Workout reserviert 09:30:43.208, Spur geschrieben 09:30:43.411 — die
 * Nachricht hielt die Zeile 203 ms zu frueh, das Streckenbild fiel aus. Die
 * Reihenfolge im Code ist richtig (Detail vor Bewertung, beide Garmin-Pfade);
 * gewinnt aber ein ZWEITER, gleichzeitiger Lauf die Reservierung, waehrend der
 * erste noch das Detail schreibt, hilft keine Reihenfolge. Deshalb frisch
 * lesen statt umsortieren.
 */
export async function getRoutenFuerAktivitaeten(
  userId: string,
  activityIds: string[],
): Promise<Map<string, Route>> {
  const treffer = new Map<string, Route>();
  if (activityIds.length === 0) return treffer;
  const rows = await db
    .select({ id: activitiesTable.id, route: activitiesTable.route })
    .from(activitiesTable)
    .where(and(eq(activitiesTable.userId, userId), OHNE_STRAVA, inArray(activitiesTable.id, activityIds)));
  for (const r of rows) if (hatSpur(r.route)) treffer.set(r.id, r.route);
  return treffer;
}

/**
 * Garmins Detail und der Apple-Verlauf zu einer Handvoll Einheiten — fuer das
 * Bild nach der Einheit (lib/einheitBildAblauf.ts).
 *
 * Frisch gelesen aus demselben Grund wie die Spuren darueber: Runden und
 * Pulszonen kommen aus dem Detail-Abruf, der nach dem Anlegen der Zeile
 * laeuft. Die geladene Zeile kann Sekunden alt sein und das Detail noch nicht
 * tragen.
 */
export async function getBildDetails(
  userId: string,
  activityIds: string[],
): Promise<Map<string, { garminDetail: GarminActivityDetail | null; workoutSeries: WorkoutVerlauf | null }>> {
  const treffer = new Map<string, { garminDetail: GarminActivityDetail | null; workoutSeries: WorkoutVerlauf | null }>();
  if (activityIds.length === 0) return treffer;
  const rows = await db
    .select({ id: activitiesTable.id, garminDetail: activitiesTable.garminDetail, workoutSeries: activitiesTable.workoutSeries })
    .from(activitiesTable)
    .where(and(eq(activitiesTable.userId, userId), OHNE_STRAVA, inArray(activitiesTable.id, activityIds)));
  for (const r of rows) treffer.set(r.id, { garminDetail: r.garminDetail ?? null, workoutSeries: r.workoutSeries ?? null });
  return treffer;
}

// Distinkte Aktivitäts-Quellen des Nutzers, fürs Dashboard-Umschalten
// (z.B. "Alle" / "Strava" / "Garmin" / "Whoop").
export async function getActivitySources(userId: string): Promise<string[]> {
  const rows = await db
    .selectDistinct({ source: activitiesTable.source })
    .from(activitiesTable)
    .where(and(eq(activitiesTable.userId, userId), OHNE_STRAVA));
  return rows.map((r) => r.source).sort();
}

// Ohne explizite Wahl: die Quelle mit der höchsten Priorität (die Wunsch-
// Reihenfolge des Athleten, sonst die Werkseinstellung), nicht mehr "alle
// Quellen kombiniert" — verhindert doppelte Aktivitäten, wenn z.B. Garmin UND
// Strava dieselbe Einheit liefern (Garmin lädt oft automatisch zu Strava hoch).
export async function getPrimaryActivitySource(userId: string, order?: string[]): Promise<string | undefined> {
  const [sources, reihenfolge] = await Promise.all([
    getActivitySources(userId),
    order ? Promise.resolve(order) : getSourceOrder(userId),
  ]);
  return waehlePrimaerquelle(sources, reihenfolge);
}

/**
 * Eine Zahl fuer eine Ganzzahl-Spalte: gerundet, NaN und Unendlich als null, undefined bleibt
 * undefined (Drizzle laesst das Feld dann weg).
 *
 * ── DER ANLASS (25.-28.11.2026) ──────────────────────────────────────────────
 * Zwift liefert die Durchschnittsleistung mit Nachkommastellen (133.263 W), avg_watts ist eine
 * Ganzzahl. Postgres lehnte darauf den GANZEN Block ab ("invalid input syntax for type integer"),
 * und keine einzige Zwift-Fahrt des Kontos 9bb8c1ed kam an — bei jedem Sync, vier Tage lang.
 * Hier und nicht beim Anbieter, weil es ein gutes Dutzend Sync-Wege gibt.
 */
export function ganzeZahl(v: number | null | undefined): number | null | undefined {
  if (v === undefined) return undefined;
  if (v === null || typeof v !== "number" || !Number.isFinite(v)) return null;
  return Math.round(v);
}

/** Die Ganzzahl-Spalten einer Aktivitaet (db/schema.ts activities) — siehe ganzeZahl. */
export function aktivitaetGanzzahlig<
  T extends {
    durationMin: number;
    avgHr?: number | null;
    calories?: number | null;
    elevationGainM?: number | null;
    elevationLossM?: number | null;
    gesamtMin?: number | null;
    avgWatts?: number | null;
    normalizedWatts?: number | null;
    maxWatts?: number | null;
  },
>(z: T): T {
  const r: T = { ...z, durationMin: ganzeZahl(z.durationMin) ?? 0 };
  for (const k of ["avgHr", "calories", "elevationGainM", "elevationLossM", "gesamtMin", "avgWatts", "normalizedWatts", "maxWatts"] as const) {
    if (k in z) (r as Record<string, unknown>)[k] = ganzeZahl(z[k]);
  }
  return r;
}

// Für Sync von Strava/Garmin: externalId dedupliziert, wiederholter Sync
// überschreibt nur bestehende Zeilen statt Duplikate anzulegen.
export async function upsertActivities(
  userId: string,
  items: {
    externalId: string;
    date: string;
    title: string;
    type: string;
    distanceKm: number;
    durationMin: number;
    avgHr: number | null;
    avgPaceMinPerKm: number | null;
    /**
     * Gemessene Kalorien — optional. Heute liefert sie kein Anbieter im
     * Listen-Sync (Garmin fuellt sie ueber den Detailabruf); das
     * Feld steht hier, damit ein Anbieter, der sie in der Liste traegt, sie
     * ohne Umbau mitgeben kann. Wie bei avgHr: coalesce, nie ueberschreiben.
     */
    calories?: number | null;
    /**
     * Hoehenmeter bergauf/bergab — optional. Wie calories: coalesce, ein
     * fehlender Wert loescht nichts.
     */
    elevationGainM?: number | null;
    elevationLossM?: number | null;
    /** Gesamtzeit samt Stopps, wo die Quelle sie neben der Bewegungszeit liefert. Wie calories: coalesce. */
    gesamtMin?: number | null;
    /** Ortszeit-Zeichenkette; nur Garmin und Strava liefern eine (siehe db/schema.ts). */
    startedAt?: string | null;
    // Optional, weil nicht jede Quelle Leistung liefert (Oura, Apple Health)
    // und die meisten Sportarten ohnehin keine hat.
    avgWatts?: number | null;
    normalizedWatts?: number | null;
    maxWatts?: number | null;
    deviceWatts?: boolean | null;
    source: string;
  }[],
): Promise<number> {
  if (items.length === 0) return 0;

  // Vom Athleten geloeschte Einheiten NICHT wieder anlegen.
  //
  // Ohne diese Pruefung war `log_training 'delete'` faktisch wirkungslos: die
  // Zeile verschwand, und der naechste Sync legte sie ueber das
  // onConflictDoUpdate unten sofort wieder an. Das Werkzeug meldete Erfolg, ein
  // paar Minuten spaeter stand die Einheit wieder in der Trainingslast.
  //
  // Hier und nicht in den Lesepfaden, weil es davon neun gibt und eine
  // vergessene ein stiller Rueckfall waere (siehe deletedActivities in
  // db/schema.ts).
  const externalIds = items.map((i) => i.externalId).filter(Boolean);
  const grabsteine =
    externalIds.length > 0
      ? new Set(
          (
            await db
              .select({ externalId: deletedActivities.externalId })
              .from(deletedActivities)
              .where(and(eq(deletedActivities.userId, userId), inArray(deletedActivities.externalId, externalIds)))
          ).map((r) => r.externalId),
        )
      : new Set<string>();

  // ── EIN INSERT JE SYNC, GESCHRIEBEN NUR WAS SICH AENDERT ────────────────
  //
  // Gemessen an der Produktion (05.09.2026): 42'416 INSERTs am Tag fuer 846
  // Aktivitaeten — jede Zeile wurde rund 50x taeglich neu geschrieben, obwohl
  // sich fast nie etwas aenderte. Die Schleife hier machte je Einheit einen
  // eigenen Round-Trip, und das DO UPDATE lief bedingungslos: eine Zeile mit
  // identischem Inhalt bekam trotzdem eine neue Tupel-Version (WAL, tote
  // Tupel, Autovacuum — die Tabelle war auf Platte doppelt so gross wie ihre
  // Daten).
  //
  // Jetzt: alle Zeilen in EINEM Statement (in Bloecken von 200, weit unter
  // dem Parameterlimit), die SET-Ausdruecke lesen `excluded` statt
  // gebundener Werte, und `setWhere` laesst das Update nur zu, wenn
  // mindestens ein geschriebenes Feld sich wirklich aendert. Die Bedingung
  // spiegelt die SET-Regeln: ein von Hand korrigiertes Feld zaehlt nicht als
  // Aenderung, ein NULL aus dem Anbieter ebenso wenig (das coalesce behielte
  // ohnehin den alten Wert).
  //
  // Rueckgabe: wie viele Zeilen TATSAECHLICH geschrieben wurden. Ein Update,
  // dessen WHERE nicht zutrifft, erscheint nicht im RETURNING — genau die
  // Zahl, die "hat sich etwas geaendert?" beantwortet.
  //
  // Dedup ueber externalId ist Pflicht: zwei Zeilen mit demselben Schluessel
  // in EINEM Insert lehnt Postgres ab ("cannot affect row a second time").
  const nachId = new Map<string, (typeof items)[number]>();
  for (const item of items) {
    if (grabsteine.has(item.externalId)) continue;
    nachId.set(item.externalId, item);
  }
  const zeilen = [...nachId.values()];
  if (zeilen.length === 0) return 0;

  const t = activitiesTable;
  const ex = (c: { name: string }) => sql`excluded.${sql.identifier(c.name)}`;
  // Der jsonb-Operator `?` prueft, ob der Spaltenname im Array steht.
  // coalesce, weil das Feld bei allen Bestandszeilen null ist.
  const mf = sql`coalesce(${t.manualFields}, '[]'::jsonb)`;
  const set = {
    date: ex(t.date),
    title: ex(t.title),
    type: ex(t.type),
    // ── VON HAND KORRIGIERTE WERTE UEBERLEBEN DEN SYNC ──────────────────
    // Sagt der Athlet "Strava hat 12 km, es waren 14", stand vorher Minuten
    // spaeter wieder 12 da (activities.manualFields, Session 47).
    distanceKm: sql`case when ${mf} ? 'distanceKm' then ${t.distanceKm} else ${ex(t.distanceKm)} end`,
    durationMin: sql`case when ${mf} ? 'durationMin' then ${t.durationMin} else ${ex(t.durationMin)} end`,
    // COALESCE statt blindem Ueberschreiben: ein Anbieter, der ein Feld gerade
    // nicht liefert, darf einen gespeicherten Wert NICHT loeschen (Garmins
    // Listen-Endpunkt liefert keinen Puls — vorher loeschte der Sync alle 75).
    // Der Korrektur-Schutz steht VOR dem coalesce.
    avgHr: sql`case when ${mf} ? 'avgHr' then ${t.avgHr} else coalesce(${ex(t.avgHr)}, ${t.avgHr}) end`,
    avgPaceMinPerKm: sql`coalesce(${ex(t.avgPaceMinPerKm)}, ${t.avgPaceMinPerKm})`,
    // Nur Garmin und Strava liefern eine Ortszeit; ohne coalesce loeschte der
    // naechste Sync eines anderen Anbieters sie, und die AM/PM-Zuordnung fiele
    // fuer den ganzen Tag auf "unsicher".
    startedAt: sql`coalesce(${ex(t.startedAt)}, ${t.startedAt})`,
    avgWatts: sql`coalesce(${ex(t.avgWatts)}, ${t.avgWatts})`,
    normalizedWatts: sql`coalesce(${ex(t.normalizedWatts)}, ${t.normalizedWatts})`,
    maxWatts: sql`coalesce(${ex(t.maxWatts)}, ${t.maxWatts})`,
    deviceWatts: sql`coalesce(${ex(t.deviceWatts)}, ${t.deviceWatts})`,
    calories: sql`coalesce(${ex(t.calories)}, ${t.calories})`,
    elevationGainM: sql`coalesce(${ex(t.elevationGainM)}, ${t.elevationGainM})`,
    elevationLossM: sql`coalesce(${ex(t.elevationLossM)}, ${t.elevationLossM})`,
    gesamtMin: sql`coalesce(${ex(t.gesamtMin)}, ${t.gesamtMin})`,
  };
  const setWhere = sql`${t.date} is distinct from ${ex(t.date)}
    or ${t.title} is distinct from ${ex(t.title)}
    or ${t.type} is distinct from ${ex(t.type)}
    or (not (${mf} ? 'distanceKm') and ${t.distanceKm} is distinct from ${ex(t.distanceKm)})
    or (not (${mf} ? 'durationMin') and ${t.durationMin} is distinct from ${ex(t.durationMin)})
    or (not (${mf} ? 'avgHr') and ${ex(t.avgHr)} is not null and ${t.avgHr} is distinct from ${ex(t.avgHr)})
    or (${ex(t.avgPaceMinPerKm)} is not null and ${t.avgPaceMinPerKm} is distinct from ${ex(t.avgPaceMinPerKm)})
    or (${ex(t.startedAt)} is not null and ${t.startedAt} is distinct from ${ex(t.startedAt)})
    or (${ex(t.avgWatts)} is not null and ${t.avgWatts} is distinct from ${ex(t.avgWatts)})
    or (${ex(t.normalizedWatts)} is not null and ${t.normalizedWatts} is distinct from ${ex(t.normalizedWatts)})
    or (${ex(t.maxWatts)} is not null and ${t.maxWatts} is distinct from ${ex(t.maxWatts)})
    or (${ex(t.deviceWatts)} is not null and ${t.deviceWatts} is distinct from ${ex(t.deviceWatts)})
    or (${ex(t.calories)} is not null and ${t.calories} is distinct from ${ex(t.calories)})
    or (${ex(t.elevationGainM)} is not null and ${t.elevationGainM} is distinct from ${ex(t.elevationGainM)})
    or (${ex(t.elevationLossM)} is not null and ${t.elevationLossM} is distinct from ${ex(t.elevationLossM)})
    or (${ex(t.gesamtMin)} is not null and ${t.gesamtMin} is distinct from ${ex(t.gesamtMin)})`;

  let geschrieben = 0;
  for (let i = 0; i < zeilen.length; i += 200) {
    const r = await db
      .insert(t)
      .values(zeilen.slice(i, i + 200).map((z) => ({ userId, ...aktivitaetGanzzahlig(z) })))
      .onConflictDoUpdate({ target: [t.userId, t.externalId], set, setWhere })
      .returning({ id: t.id });
    geschrieben += r.length;
  }
  return geschrieben;
}

// Für Provider-Webhooks, die Löschungen melden (z.B. WHOOP workout.deleted):
// ein Sync sieht nur, was existiert — Verschwundenes muss der Webhook selbst
// entfernen, sonst bleibt die Einheit für immer in der Trainingslast.
export async function deleteActivityByExternalId(userId: string, source: string, externalId: string) {
  await db
    .delete(activitiesTable)
    .where(
      and(
        eq(activitiesTable.userId, userId),
        eq(activitiesTable.source, source),
        eq(activitiesTable.externalId, externalId),
      ),
    );
}

// Erst-Sync-Erkennung: gibt es von dieser Quelle schon irgendeine Aktivität?
// Steuert, wie weit der Workout-Abruf zurückschaut (einmalig tief, danach
// schmal — schont die Rate-Limits des Anbieters).
export async function hasActivitiesFromSource(userId: string, source: string): Promise<boolean> {
  const [row] = await db
    .select({ id: activitiesTable.id })
    .from(activitiesTable)
    .where(and(eq(activitiesTable.userId, userId), eq(activitiesTable.source, source)))
    .limit(1);
  return !!row;
}

/**
 * Wie viele Gesundheitstage dieser Quelle liegen schon vor?
 *
 * Entscheidet, ob ein Sync noch "Erst-Sync" ist. Die Ueberlastungs-Erkennung
 * und die Z-Wert-Trainingsbereitschaft rechnen gegen eine 60-Tage-Baseline —
 * bei einem Rueckblick von nur 7 Tagen braucht ein neu verbundenes Konto zwei
 * Monate, bis diese Auswertungen belastbar sind, obwohl das Geraet die
 * Historie haette.
 */
/**
 * Welche Geraete hinter einem Sammler stecken — Herkunft je Tag, gezaehlt
 * ueber die letzten n Tage (health_metrics.origin). Fuer das Live-Werkzeug
 * get_google_health_devices: Fremdgeraete ueber Health Connect stehen in
 * keiner Geraeteliste, nur hier.
 */
export async function leseHealthHerkuenfte(
  userId: string,
  source: string,
  tage: number,
): Promise<{ origin: string; tage: number }[]> {
  const seit = new Date();
  seit.setUTCDate(seit.getUTCDate() - tage);
  const rows = await db
    .select({ origin: healthMetrics.origin, n: sql<number>`count(*)::int` })
    .from(healthMetrics)
    .where(
      and(
        eq(healthMetrics.userId, userId),
        eq(healthMetrics.source, source),
        isNotNull(healthMetrics.origin),
        gte(healthMetrics.date, seit.toISOString().slice(0, 10)),
      ),
    )
    .groupBy(healthMetrics.origin)
    .orderBy(desc(sql`count(*)`));
  return rows.filter((r): r is { origin: string; n: number } => Boolean(r.origin)).map((r) => ({ origin: r.origin, tage: r.n }));
}

/**
 * Was jede Geraetequelle geliefert hat: Schlaf und Ruhepuls seit `werteAb`, Trainings seit `trainingsAb`.
 * Fuer die Meldung zur stummen Sync-App (lib/quellenAusfall.ts). Ohne Handeingaben und ohne Strava.
 */
export async function lieferungJeQuelle(
  userId: string,
  ab: { werteAb: string; trainingsAb: string },
): Promise<{ quelle: string; schlaf: boolean; ruhepuls: boolean; trainings: boolean }[]> {
  const [werte, trainings] = await Promise.all([
    db
      .select({
        quelle: healthMetrics.source,
        schlaf: sql<boolean>`bool_or(${healthMetrics.sleepHours} is not null)`,
        ruhepuls: sql<boolean>`bool_or(${healthMetrics.restingHr} is not null)`,
      })
      .from(healthMetrics)
      .where(and(eq(healthMetrics.userId, userId), ne(healthMetrics.source, MANUAL_SOURCE), gte(healthMetrics.date, ab.werteAb)))
      .groupBy(healthMetrics.source),
    db
      .selectDistinct({ quelle: activitiesTable.source })
      .from(activitiesTable)
      .where(and(eq(activitiesTable.userId, userId), OHNE_STRAVA, ne(activitiesTable.source, MANUAL_SOURCE), gte(activitiesTable.date, ab.trainingsAb))),
  ]);
  return [...new Set([...werte, ...trainings].map((z) => z.quelle))].sort().map((quelle) => {
    const w = werte.find((z) => z.quelle === quelle);
    return { quelle, schlaf: w?.schlaf ?? false, ruhepuls: w?.ruhepuls ?? false, trainings: trainings.some((z) => z.quelle === quelle) };
  });
}

export async function countHealthDaysFromSource(userId: string, source: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(healthMetrics)
    .where(and(eq(healthMetrics.userId, userId), eq(healthMetrics.source, source)));
  return row?.n ?? 0;
}

/**
 * Meldet das Geraet die Nacht noch als VORLAEUFIG?
 *
 * Garmin schreibt "AUTO_TENTATIVE", WHOOP "PENDING_SCORE" — beide korrigieren
 * den Wert spaeter (belegt: 4.1 h tentativ wurden zu 10.3 h). Die Regel stand
 * an vier Stellen einzeln im Code, und eine davon (lib/briefing.ts) pruefte nur
 * auf TENTATIVE — fuer einen WHOOP-Athleten fehlte der Vorlaeufig-Hinweis in
 * der Morgennachricht also. Deshalb hier EINMAL, in der untersten Schicht.
 */
/**
 * @deprecated Nur noch fuer Aufrufer, die wirklich "das Geraet sagt VORLAEUFIG"
 * meinen. Fuer "darf ich die Zahl als Tatsache nennen?" ist `istBestaetigt`
 * (lib/engines/schlafGuete.ts) das richtige Werkzeug — dieses Muster greift bei
 * Garmin nachweislich nie.
 */
export function istVorlaeufigerSchlaf(status: string | null | undefined): boolean {
  return Boolean(status && /TENTATIVE|PENDING/i.test(status));
}

/**
 * Tage, an denen von dieser Quelle bereits ein ABGESCHLOSSENER Wert vorliegt.
 *
 * Zweck: Rate-Limit sparen. Der Garmin-Sync fragt jeden Tag des Rueckblick-
 * Fensters einzeln ab (Schlaf und HRV erlauben keinen Zeitraum) — bei 7 Tagen
 * sind das 14 Anfragen, obwohl sich die Tage 2 bis 6 nicht mehr aendern.
 *
 * BEWUSST NICHT stattdessen das Fenster verkleinert: dann bekaeme ein Geraet,
 * das drei Tage nicht getragen wurde, diese Tage nie wieder nachgetragen. Das
 * Fenster bleibt also 7 Tage breit, es werden nur die Tage uebersprungen, fuer
 * die schon etwas Endgueltiges dasteht.
 *
 * "Abgeschlossen" heisst: irgendein verwertbarer Wert vorhanden UND die Nacht
 * nicht mehr als vorlaeufig markiert. Ein Tag ganz ohne Zeile bleibt offen und
 * wird weiter abgefragt — genau das ist das Nachfuellen von Luecken.
 */
export async function getAbgeschlosseneGesundheitstage(
  userId: string,
  source: string,
  sinceIso: string,
): Promise<Set<string>> {
  const rows = await db
    .select({
      date: healthMetrics.date,
      sleepHours: healthMetrics.sleepHours,
      sleepStatus: healthMetrics.sleepStatus,
      restingHr: healthMetrics.restingHr,
      hrv: healthMetrics.hrv,
    })
    .from(healthMetrics)
    .where(
      and(
        eq(healthMetrics.userId, userId),
        eq(healthMetrics.source, source),
        gte(healthMetrics.date, sinceIso),
      ),
    );
  const fertig = new Set<string>();
  for (const r of rows) {
    const hatWert = r.sleepHours != null || r.restingHr != null || r.hrv != null;
    // ── DIE STELLE, AN DER EIN FALSCHER WERT UNSTERBLICH WURDE ────────────
    //
    // Bis zum 18.08. stand hier `!istVorlaeufigerSchlaf(...)`, also
    // "alles ausser TENTATIVE/PENDING gilt als fertig". An Produktionsdaten
    // gemessen hat dieses Muster fuer Garmin NIE gegriffen: ueber 90 Naechte
    // kommen nur `enhanced_confirmed_final` (84) und `enhanced_confirmed` (6)
    // vor, `AUTO_TENTATIVE` kein einziges Mal. Damit galt JEDER Tag mit
    // irgendeinem Schlafwert als abgeschlossen — auch ein nicht bestaetigter.
    //
    // Folge: ein Teil-Scan, der aelter als gestern ist, wurde nie wieder
    // abgefragt. Garmins spaetere Korrektur konnte uns gar nicht erreichen.
    // Genau deshalb war eine Korrekturnachricht ueberhaupt noetig — und
    // zugleich unmoeglich.
    //
    // Jetzt: fertig ist nur, was das Geraet BESTAETIGT hat. Eine Quelle ohne
    // Status (Polar, Suunto, Oura, Apple Health) zaehlt weiterhin als fertig —
    // dort gibt es nichts Besseres, und ohne diese Ausnahme wuerde jeder Tag
    // fuer immer neu abgefragt. Aufgerufen wird die Funktion heute ohnehin nur
    // fuer Garmin.
    const g = schlafGuete(r.sleepStatus);
    if (hatWert && (g === "final" || g === "unbekannt")) fertig.add(r.date);
  }
  return fertig;
}

// Quelle der Einheiten, für die es überhaupt eine Garmin-Detailansicht gibt.
export const GARMIN_SOURCE = "Garmin";

// ── Garmin-Detailansicht pro Einheit (activities.garminDetail) ─────────────
//
// Einheiten, für die der Detailabruf noch NIE versucht wurde, neueste zuerst.
// Bewusst mit kleinem limit aufzurufen (der Aufrufer holt pro Sync höchstens
// eine Handvoll, sequenziell): jede dieser Einheiten kostet mehrere Anfragen
// gegen Garmins inoffizielle Schnittstelle, und deren Anti-Bot-System hat in
// diesem Projekt schon nach zwei schnellen Versuchen zugeschlagen.
//
// Geprüft wird garminDetailAt, NICHT garminDetail: eine Einheit, deren Abruf
// fehlgeschlagen ist, hat einen Zeitstempel aber kein Detail und darf nicht in
// jeden folgenden Durchlauf zurückkommen (sie würde das knappe Kontingent
// dauerhaft für alle anderen aufbrauchen).
// Wie weit zurück Details überhaupt nachgetragen werden. Deckungsgleich mit
// ACTIVITY_SYNC_LOOKBACK_DAYS (lib/garminConnect.ts): weiter zurück reicht der
// Sync selbst nicht, und eine Einheit von vor zwei Jahren rechtfertigt keine
// vier bis sechs Anfragen an eine inoffizielle Schnittstelle.
//
// Ohne diesen Boden lief die Abfrage über JEDE Garmin-Zeile, die je in der
// Datenbank gelandet ist — bei einem Konto mit mehrjähriger Historie wären das
// tausende Anfragen, verteilt über Tage erhöhter Last.
const DETAIL_LOOKBACK_DAYS = 90;

/**
 * `source`: Vorgabe Garmin. COROS schreibt dieselbe Detailstruktur aus der
 * FIT-Datei (lib/corosFit.ts) und nutzt denselben Zeitstempel als "schon
 * versucht"-Marke — deshalb dieselbe Abfrage mit anderer Quelle.
 */
export async function getActivitiesOhneDetail(userId: string, limit = 3, source: string = GARMIN_SOURCE) {
  return db
    .select()
    .from(activitiesTable)
    .where(
      and(
        eq(activitiesTable.userId, userId),
        eq(activitiesTable.source, source),
        // Ohne externalId gibt es keine Garmin-Aktivitäts-ID, also nichts
        // abzurufen — kann bei manuell nachgetragenen Zeilen vorkommen.
        isNotNull(activitiesTable.externalId),
        isNull(activitiesTable.garminDetailAt),
        gte(activitiesTable.date, shiftIsoDate(todayIsoZurich(), -DETAIL_LOOKBACK_DAYS)),
      ),
    )
    .orderBy(desc(activitiesTable.date), desc(activitiesTable.createdAt), asc(activitiesTable.id))
    .limit(limit);
}

/**
 * Nur die Streckenspur setzen, ohne das Detail anzufassen.
 *
 * WARUM NICHT setActivityGarminDetail: die Funktion schreibt `garminDetail`
 * bedingungslos aus ihrem Parameter. Sie mit `null` zu rufen, um "nur die
 * Route" zu setzen, wuerde das bereits gespeicherte Detail (Zonen, Runden,
 * Wetter, Trainingseffekt) loeschen — und zwar lautlos.
 *
 * Wie ueberall hier per coalesce: eine bereits vorhandene Spur gewinnt.
 */
export async function setActivityRoute(userId: string, externalId: string, route: Route): Promise<boolean> {
  const res = await db
    .update(activitiesTable)
    .set({ route: sql`coalesce(${activitiesTable.route}, ${JSON.stringify(route)}::jsonb)` })
    .where(and(eq(activitiesTable.userId, userId), eq(activitiesTable.externalId, externalId)))
    .returning({ id: activitiesTable.id });
  return res.length > 0;
}

/** Garmins Kennung der aus dieser Spur angelegten Strecke merken (Route.garminCourseId). */
export async function setEinheitGarminCourseId(userId: string, activityId: string, courseId: string): Promise<void> {
  await db
    .update(activitiesTable)
    .set({ route: sql`jsonb_set(${activitiesTable.route}, '{garminCourseId}', to_jsonb(${courseId}::text))` })
    .where(and(eq(activitiesTable.userId, userId), eq(activitiesTable.id, activityId), sql`jsonb_typeof(${activitiesTable.route}) = 'object'`));
}

/**
 * Einheiten, die ihr Detail schon haben, aber noch keine Streckenspur.
 *
 * WARUM ES DIESE ZWEITE ABFRAGE BRAUCHT: getActivitiesOhneDetail filtert auf
 * `garminDetailAt IS NULL`. Als die Spur dazukam, war dieses Feld bei jeder
 * bestehenden Einheit gesetzt — ohne einen eigenen Nachlauf haette also KEINE
 * der bereits erfassten Einheiten je eine Karte bekommen, und das Feature
 * waere fuer den gesamten Bestand unsichtbar geblieben.
 *
 * NUR MIT DISTANZ: Kraft, Rudergeraet und Beckenschwimmen haben keine Spur,
 * der Abruf waere eine Anfrage ins Nichts gegen eine inoffizielle
 * Schnittstelle mit hartem Rate-Limit.
 *
 * DIE ZEITGRENZE ist der eigentliche Schutz: ein Nachlauf ueber alle 469
 * Garmin-Einheiten waeren 469 zusaetzliche Anfragen. Die juengsten zuerst, und
 * nur so weit zurueck, wie eine Karte noch interessiert.
 */
export async function getActivitiesOhneRoute(userId: string, limit: number, tageZurueck: number) {
  return db
    .select()
    .from(activitiesTable)
    .where(
      and(
        eq(activitiesTable.userId, userId),
        eq(activitiesTable.source, GARMIN_SOURCE),
        isNotNull(activitiesTable.externalId),
        // Schon bearbeitet — sonst holt der normale Durchlauf sie ohnehin.
        isNotNull(activitiesTable.garminDetailAt),
        isNull(activitiesTable.route),
        gt(activitiesTable.distanceKm, 0.3),
        gte(activitiesTable.date, shiftIsoDate(todayIsoZurich(), -tageZurueck)),
      ),
    )
    .orderBy(desc(activitiesTable.date), desc(activitiesTable.createdAt), asc(activitiesTable.id))
    .limit(limit);
}

/**
 * Apple-Einheiten dieser Tage — fuer die Verknuepfung mit Werten, die HealthKit
 * als EIGENE Samples liefert (Anstrengung, Laufdynamik; lib/healthkit/
 * einheitVerknuepfung.ts). Schmal: nur, was die Fensterrechnung und das
 * Zusammenfuehren brauchen.
 */
export async function getAppleActivitiesFuerTage(userId: string, dates: string[]) {
  if (dates.length === 0) return [];
  return db
    .select({
      externalId: activitiesTable.externalId,
      date: activitiesTable.date,
      startedAt: activitiesTable.startedAt,
      durationMin: activitiesTable.durationMin,
      garminDetail: activitiesTable.garminDetail,
      rpe: activitiesTable.rpe,
    })
    .from(activitiesTable)
    .where(and(eq(activitiesTable.userId, userId), eq(activitiesTable.source, "Apple Health"), inArray(activitiesTable.date, [...new Set(dates)])));
}

/**
 * Die Einheiten dieser Tage mit ihrem RPE — fuer die Frage, ob ein im Chat
 * behauptetes "RPE 3 erfasst" wirklich an einer Einheit steht
 * (lib/engines/speicherBehauptung.ts). Alle Quellen: das RPE kann an der
 * Garmin-, der Strava- oder der von Hand angelegten Zeile haengen.
 */
export async function getEinheitenDerTage(userId: string, dates: string[]) {
  if (dates.length === 0) return [];
  return db
    .select({ date: activitiesTable.date, title: activitiesTable.title, rpe: activitiesTable.rpe })
    .from(activitiesTable)
    .where(and(eq(activitiesTable.userId, userId), OHNE_STRAVA, inArray(activitiesTable.date, [...new Set(dates)])));
}

/** Die bewerteten Einheiten der letzten Tage, nur Zahl und Herkunft (lib/aussagenPruefung.ts). */
export async function getRpeWerte(userId: string, tage: number): Promise<{ rpe: number; rpeSource: string | null }[]> {
  const seit = new Date();
  seit.setDate(seit.getDate() - tage);
  const rows = await db
    .select({ rpe: activitiesTable.rpe, rpeSource: activitiesTable.rpeSource })
    .from(activitiesTable)
    .where(and(eq(activitiesTable.userId, userId), OHNE_STRAVA, gte(activitiesTable.date, seit.toISOString().slice(0, 10)), isNotNull(activitiesTable.rpe)));
  return rows.flatMap((r) => (r.rpe == null ? [] : [{ rpe: r.rpe, rpeSource: r.rpeSource }]));
}

// Speichert die Detailansicht einer Einheit.
//
// `erledigt` (Standard true) setzt den Zeitstempel und schliesst die Einheit
// damit ab — sie kommt in keinen weiteren Durchlauf. detail = null ist dabei
// ausdrücklich erlaubt: "versucht, Garmin hat nichts".
//
// `erledigt: false` ist der Gegenfall: es kam GAR KEINE Antwort durch (Netz,
// Token). Dann bleibt der Zeitstempel leer, die Einheit kommt wieder, und im
// jsonb steht nur der Versuchszähler (siehe MAX_DETAIL_VERSUCHE).
//
// `avgHr` landet in der SPALTE activities.avgHr, nicht im jsonb — dort lesen
// ihn Trainingslast, Post-Workout-Auswahl und /analytics. Ein bereits
// gespeicherter Wert wird nie mit null überschrieben (COALESCE-Prinzip wie in
// upsertActivities).
export async function setActivityGarminDetail(
  userId: string,
  externalId: string,
  detail: GarminActivityDetail | null,
  opts: {
    erledigt?: boolean;
    avgHr?: number | null;
    /** Leistung aus derselben Übersichts-Antwort — siehe DetailErgebnis. */
    watt?: { avg: number | null; norm: number | null; max: number | null };
    /** Selbsteinschaetzung von der Uhr (RPE 1-10, Gefuehl) — siehe DetailErgebnis. */
    selbst?: { rpe: number | null; gefuehl: string | null };
    /**
     * Die aufgezeichnete Strecke (lib/route.ts).
     *
     * Wie avgHr und RPE per coalesce: eine bereits gespeicherte Spur wird
     * NICHT ueberschrieben. Das ist hier besonders wichtig, weil der Abruf pro
     * Einheit nur einmal stattfindet — ein zweiter Lauf mit leerer Antwort
     * darf eine vorhandene Spur nicht loeschen.
     */
    route?: Route | null;
    /**
     * Quelle der Zeile. Vorgabe Garmin; die Sync-App schreibt dieselbe
     * Detailstruktur fuer "Apple Health" (lib/healthkit/abbildung.ts). Ohne
     * diesen Parameter traf das UPDATE fuer Apple-Einheiten NULL Zeilen —
     * lautlos, weil der Rueckgabewert nirgends geprueft wurde.
     */
    source?: string;
  } = {},
): Promise<boolean> {
  const patch: Record<string, unknown> = { garminDetail: detail };
  if (opts.erledigt !== false) patch.garminDetailAt = new Date();
  // Kalorien zusaetzlich in die Spalte spiegeln (activities.calories, die eine
  // Stelle fuer alle Quellen) — das jsonb bleibt, die Leser gehen ueber die
  // Spalte. Bestehendes gewinnt, wie bei avgHr.
  if (detail?.kalorien != null && detail.kalorien > 0) {
    patch.calories = sql`coalesce(${activitiesTable.calories}, ${Math.round(detail.kalorien)})`;
  }
  // Hoehenmeter ebenso (activities.elevation_gain_m/_loss_m) — derselbe Weg
  // fuer Garmin, Apple Health und COROS, die alle ueber diese Funktion
  // schreiben. 0 ist ein echter Wert (Bahn, Laufband).
  if (detail?.hoehenmeter != null && detail.hoehenmeter >= 0 && detail.hoehenmeter <= 9000) {
    patch.elevationGainM = sql`coalesce(${activitiesTable.elevationGainM}, ${Math.round(detail.hoehenmeter)})`;
  }
  if (detail?.hoehenmeterAb != null && detail.hoehenmeterAb >= 0 && detail.hoehenmeterAb <= 9000) {
    patch.elevationLossM = sql`coalesce(${activitiesTable.elevationLossM}, ${Math.round(detail.hoehenmeterAb)})`;
  }
  // Ganzzahl-Spalten (ganzeZahl): Garmins Detail liefert Puls und Watt teils mit Nachkommastellen.
  if (opts.avgHr != null && Number.isFinite(opts.avgHr)) patch.avgHr = sql`coalesce(${activitiesTable.avgHr}, ${ganzeZahl(opts.avgHr)})`;
  // BESTEHENDES gewinnt (coalesce mit der Spalte zuerst): hat der Athlet sein
  // RPE schon im Chat genannt (log_training 'rate'), ueberschreibt die Uhr es
  // nicht — eine bewusste Antwort schlaegt die beilaeufige Eingabe. Umgekehrt
  // kann 'rate' den Uhr-Wert weiterhin jederzeit korrigieren (echtes UPDATE).
  if (opts.selbst?.rpe != null) {
    patch.rpe = sql`coalesce(${activitiesTable.rpe}, ${opts.selbst.rpe})`;
    // Beide Zuweisungen lesen die Zeile VOR dem Update: die Herkunft wechselt nur, wenn auch der Wert neu ist.
    patch.rpeSource = sql`case when ${activitiesTable.rpe} is null then 'uhr' else ${activitiesTable.rpeSource} end`;
  }
  if (opts.selbst?.gefuehl) patch.feeling = sql`coalesce(${activitiesTable.feeling}, ${opts.selbst.gefuehl})`;
  if (opts.route) patch.route = sql`coalesce(${activitiesTable.route}, ${JSON.stringify(opts.route)}::jsonb)`;
  if (opts.watt) {
    const { avg, norm, max } = opts.watt;
    if (avg != null) patch.avgWatts = sql`coalesce(${activitiesTable.avgWatts}, ${ganzeZahl(avg)})`;
    if (norm != null) patch.normalizedWatts = sql`coalesce(${activitiesTable.normalizedWatts}, ${ganzeZahl(norm)})`;
    if (max != null) patch.maxWatts = sql`coalesce(${activitiesTable.maxWatts}, ${ganzeZahl(max)})`;
    // Garmin kennt keine geschätzten Watt — liegt hier ein Wert, kam er von
    // einem echten Leistungsmesser. Anders als bei Strava ist das keine
    // Vermutung, sondern folgt daraus, dass Garmin ohne Messer gar nichts
    // liefert.
    if (avg != null) patch.deviceWatts = true;
  }
  const result = await db
    .update(activitiesTable)
    .set(patch)
    .where(
      and(
        eq(activitiesTable.userId, userId),
        eq(activitiesTable.source, opts.source ?? GARMIN_SOURCE),
        eq(activitiesTable.externalId, externalId),
      ),
    )
    .returning({ id: activitiesTable.id });
  return result.length > 0;
}

// Ohne explizite Quelle: die Quelle mit der höchsten Priorität (s.o.
// SOURCE_PRIORITY) unter den tatsächlich vorhandenen — nicht mehr "wer
// zuletzt synchronisiert hat", das war zu zufällig (ein Whoop-Sync nach
// Garmin hätte sonst Garmin als Quelle verdrängt, obwohl Garmin direkter
// misst). Verhindert ausserdem, dass bei mehreren verbundenen Geräten
// Zeilen unterschiedlicher Quellen für denselben Tag vermischt werden
// (Readiness rechnet mit einer durchgehenden Serie).
export async function getPrimaryHealthSource(userId: string, order?: string[]): Promise<string | undefined> {
  const [sources, reihenfolge] = await Promise.all([
    getHealthMetricSources(userId),
    order ? Promise.resolve(order) : getSourceOrder(userId),
  ]);
  return waehlePrimaerquelle(sources, reihenfolge);
}

// Alle Quellen, für die der Nutzer Gesundheitsdaten hat (fürs Dashboard-
// Umschalten zwischen z.B. Garmin und Whoop), neueste zuerst.
export async function getHealthMetricSources(userId: string): Promise<string[]> {
  const rows = await db
    .selectDistinctOn([healthMetrics.source], { source: healthMetrics.source, date: healthMetrics.date })
    .from(healthMetrics)
    .where(eq(healthMetrics.userId, userId))
    .orderBy(healthMetrics.source, desc(healthMetrics.date));
  return rows.map((r) => r.source).sort();
}

// Das eigentliche Zusammenführen mehrerer Quellen liegt in lib/healthMerge.ts
// — ohne Datenbank-Abhängigkeit, damit sich genau der Teil direkt prüfen
// lässt, an dem in diesem Projekt schon zweimal ein Messreihen-Bruch
// entstanden ist. Die Typen werden hier weitergereicht, weil praktisch jeder
// Aufrufer sie über repo.ts bezieht.
export type { HealthFeld, FeldHerkunft } from "./healthMerge";
export type HealthTag = MergeHealthTag<typeof healthMetrics.$inferSelect>;

/**
 * Gesundheitsdaten pro Tag, feldweise aus der besten verfügbaren Quelle.
 *
 * WAS SICH GEÄNDERT HAT: bisher galt strikt EINE Gerätequelle — fehlte dort
 * ein Feld, war es leer, auch wenn ein zweites Gerät es geliefert hätte. Am
 * echten Konto ist das belegt folgenreich: der Garmin Forerunner 645 (2018)
 * kann weder HRV noch Body Battery noch Training Readiness, liefert aber
 * Schlaf und Ruhepuls — und weil Garmin die ganze Quelle gewann, fehlten
 * HRV und Body Battery an allen 46 Tagen komplett.
 *
 * Jetzt wird pro Tag und pro FELD die erste Quelle der Reihenfolge genommen,
 * die einen Wert hat. Ein von Hand eingetragener Wert schlägt dabei jede
 * Messung (bewusste Aussage des Athleten) — das war für "Manuell" schon so
 * und ist jetzt nur noch der Sonderfall einer allgemeinen Regel.
 *
 * Drei Eigenschaften, die dabei zwingend sind:
 *
 *  1. Zu jedem Wert steht in `herkunft`, aus welcher Quelle er stammt. Ohne
 *     das sähe ein Polar-Wert auf dem Dashboard exakt aus wie ein Garmin-Wert
 *     — genau die unehrliche Beschriftung, die hier nicht mehr vorkommen darf.
 *  2. Status und Schlafphasen folgen dem Schlafwert, der gewonnen hat, statt
 *     der Basiszeile. Sonst stünde Garmins Phasenaufteilung einer 7.5-h-Nacht
 *     unter den vom Athleten getippten 5 Stunden.
 *  3. Für Ruhepuls und HRV wird der Rückfall NICHT in die Vergleichsreihe
 *     gelassen (siehe VERGLEICHSFELDER in lib/healthMerge.ts) — sonst wäre
 *     genau der Messreihen-Bruch zurück, der schon einmal eine
 *     Trainingsbereitschaft von 8/100 erzeugt hat.
 *
 * @param source  Erzwingt EINE Gerätequelle (der Umschalter auf dem
 *                Dashboard) — dann findet kein Rückfall auf andere Geräte
 *                statt, manuelle Werte ergänzen aber weiterhin.
 * @param order   Die Reihenfolge des Athleten, falls der Aufrufer sie schon hat.
 */
/**
 * Das juengste bekannte Koerpergewicht — OHNE Zeitfenster.
 *
 * Der Tagesbedarf (lib/tdee.ts) braucht zwingend ein Gewicht und rechnet ohne
 * eines gar nicht. Gesucht wurde es bisher nur in den letzten 30 Tagen: wer
 * keine Waage hat und kein Geraet, das Gewicht liefert, stand danach wieder
 * bei "nicht berechenbar" — obwohl er den Wert bei der Registrierung
 * angegeben hatte. Genau das untergraebt den Grund, aus dem Schritt 2 der
 * Registrierung ueberhaupt existiert.
 *
 * Das Alter kommt mit zurueck, damit der Aufrufer ehrlich sagen kann, worauf
 * die Rechnung beruht, statt einen halbjahresalten Wert als aktuell
 * auszugeben.
 */
/**
 * Einwilligung in die Erhebung von Zyklusdaten erteilen oder widerrufen.
 *
 * ── DIE REIHENFOLGE IST DER GANZE PUNKT ────────────────────────────────────
 *
 * Beim WIDERRUF werden ZUERST die Daten geloescht und DANN die Einwilligung
 * entfernt. Andersherum entstuende ein Fenster, in dem Art.-9-Daten in der
 * Datenbank stehen, waehrend das Anbieter-Pinning bereits abgeschaltet ist —
 * genau die Kombination, die es nie geben darf.
 *
 * Und "widerrufen" heisst hier wirklich LOESCHEN, nicht ausblenden. Eine
 * zurueckgezogene Einwilligung, nach der die Daten liegen bleiben, ist keine.
 *
 * Der Cache in lib/llm/zyklusSchutz.ts wird vom Aufrufer geleert (dort, wo
 * auch revalidatePath laeuft) — diese Datei kennt die LLM-Schicht nicht.
 */
/**
 * Die Einwilligung vor der Nutzung festhalten (lib/einwilligung.ts): Zeitpunkt
 * und Fassung der Texte. Wird nur gesetzt, nie geloescht — ein Widerruf ist
 * das Loeschen des Kontos, und dann ist die Zeile ohnehin weg.
 */
export async function setzeEinwilligung(userId: string, fassung: string): Promise<void> {
  await db
    .update(athleteProfiles)
    .set({ einwilligungAm: new Date(), einwilligungFassung: fassung })
    .where(eq(athleteProfiles.userId, userId));
}

/** AGB und sofortigen Beginn beim Abschluss eines Abos festhalten (lib/aboActions.ts). */
export async function setzeKassenBestaetigung(userId: string, fassung: string): Promise<void> {
  await db
    .update(athleteProfiles)
    .set({ kasseBestaetigtAm: new Date(), kasseFassung: fassung })
    .where(eq(athleteProfiles.userId, userId));
}

export async function setzeZyklusEinwilligung(userId: string, erteilt: boolean): Promise<void> {
  if (erteilt) {
    await db
      .update(athleteProfiles)
      .set({ cycleConsentAt: new Date() })
      .where(eq(athleteProfiles.userId, userId));
    return;
  }
  // 1. Daten weg …
  //
  // Ueber ART9_HEALTH_FELDER (db/schema.ts) statt Feld fuer Feld: solange hier
  // ein Name stand, war die naechste Art.-9-Spalte eine vergessene Zeile vom
  // Widerruf entfernt. Ein Waechter-Test prueft nach dem Widerruf JEDES Feld
  // dieser Liste — wer eine Spalte ergaenzt, ohne sie einzutragen, faellt auf.
  const leeren = Object.fromEntries(ART9_HEALTH_FELDER.map((f) => [f, null]));
  const gesetzt = ART9_HEALTH_FELDER.map((f) => isNotNull(healthMetrics[f]));
  await db
    .update(healthMetrics)
    .set(leeren)
    .where(and(eq(healthMetrics.userId, userId), gesetzt.length === 1 ? gesetzt[0] : or(...gesetzt)));
  // 1b. Der Tresor der Sync-App haelt die Zyklus-Samples ROH (healthkit_samples,
  // Typen aus HK_ZYKLUS_TYPEN). Ein Widerruf, der nur die abgebildete Spalte
  // leert und die Rohzeilen liegen laesst, waere keiner — dieselbe Regel wie
  // fuer die Liste oben, eine Tabelle weiter (tests/healthkitTresor.test.mjs).
  // Dynamisch importiert, damit repo.ts keinen festen Import auf den Tresor
  // traegt (der importiert lib/repo nicht, aber die Richtung soll klar bleiben).
  const { loescheZyklusSamples } = await import("./healthkit/tresor");
  await loescheZyklusSamples(userId);
  // Was Garmin geschickt hat und noch auf die Verarbeitung wartet.
  const { leereEingang } = await import("./garminEingang");
  await leereEingang(userId, "mct");
  // 1c. Was der Coach nach dem Check-in ins Gedaechtnis geschrieben hat.
  // "Periode bleibt seit sechs Wochen aus" ist dieselbe Kategorie wie der
  // Messwert, nur als Satz — und stand bis zum 07.09.2026 nach dem Widerruf
  // weiter im Kontext jeder Nachricht (tests/zyklusMemoWiderruf.test.mjs).
  await loescheZyklusMemos(userId);
  // 2. … dann erst die Einwilligung.
  await db
    .update(athleteProfiles)
    .set({ cycleConsentAt: null })
    .where(eq(athleteProfiles.userId, userId));
}

/** Hat der Athlet eingewilligt? Ohne das wird nichts gespeichert und nichts gezeigt. */
export async function hatZyklusEinwilligung(userId: string): Promise<boolean> {
  const [row] = await db
    .select({ at: athleteProfiles.cycleConsentAt })
    .from(athleteProfiles)
    .where(eq(athleteProfiles.userId, userId))
    .limit(1);
  return Boolean(row?.at);
}

export async function getLatestWeight(
  userId: string,
  sicht: SichtOpts = {},
): Promise<{ weightKg: number; date: string; tageAlt: number; quelle: string } | null> {
  const [row] = await db
    .select({ weightKg: healthMetrics.weightKg, date: healthMetrics.date, quelle: healthMetrics.source })
    .from(healthMetrics)
    .where(and(eq(healthMetrics.userId, userId), isNotNull(healthMetrics.weightKg), sicht.bis ? lte(healthMetrics.date, sicht.bis) : undefined))
    .orderBy(desc(healthMetrics.date))
    .limit(1);
  if (!row?.weightKg) return null;
  const tageAlt = Math.max(
    0,
    Math.round((Date.parse(`${todayIsoZurich()}T00:00:00Z`) - Date.parse(`${row.date}T00:00:00Z`)) / 86_400_000),
  );
  return { weightKg: row.weightKg, date: row.date, tageAlt, quelle: row.quelle };
}

/**
 * Nur die Zyklus-Eintraege, ueber ein LAENGERES Fenster als der Athletenkontext.
 *
 * ── WARUM EINE EIGENE ABFRAGE ──────────────────────────────────────────────
 *
 * Der Kontext laedt Gesundheitsdaten ueber HEALTH_CONTEXT_DAYS = 60 Tage, und
 * die Zyklus-Liste wurde bisher daraus abgeleitet. Das RED-S-Signal urteilt
 * aber ueber laengere Abstaende: ZYKLUS_AUSBLEIBEND_TAGE = 45 und
 * ZYKLUS_WIEDERHOLT_TAGE = 90.
 *
 * Mit einem 60-Tage-Fenster konnte "wiederholt" NIE feuern, und "ausbleibend"
 * nur im schmalen Band 46-60 Tage — also genau bis knapp vor den Abstand, ab
 * dem eine ausbleibende Menstruation klinisch interessant wird. Das Signal war
 * damit fuer den Fall, fuer den es gebaut wurde, blind.
 *
 * Das Fenster einfach zu verbreitern waere der falsche Weg: HEALTH_CONTEXT_DAYS
 * bestimmt, wieviel im gecachten Prompt-Prefix landet. Diese Abfrage holt
 * stattdessen NUR Datum und Fluss, ueber alle Quellen — duenne Zeilen, und die
 * allermeisten Athleten haben gar keine (dann ist das Ergebnis leer und kostet
 * einen Indexzugriff).
 *
 * Ohne Einwilligung ist die Spalte ueberall null, die Liste also leer — und
 * "leer" heisst im Signal ausdruecklich "wir wissen nichts", nicht "keine
 * Periode".
 */
export async function getZyklusTage(
  userId: string,
  tage = 150,
): Promise<{ date: string; fluss: string | null }[]> {
  const ab = shiftIsoDate(todayIsoZurich(), -tage);
  const rows = await db
    .select({ date: healthMetrics.date, fluss: healthMetrics.menstrualFlow })
    .from(healthMetrics)
    .where(
      and(
        eq(healthMetrics.userId, userId),
        isNotNull(healthMetrics.menstrualFlow),
        gte(healthMetrics.date, ab),
      ),
    )
    .orderBy(desc(healthMetrics.date));
  // Mehrere Quellen koennen denselben Tag tragen (genauererFluss, lib/healthMerge.ts).
  const jeTag = new Map<string, string | null>();
  for (const r of rows) jeTag.set(r.date, genauererFluss(jeTag.get(r.date), r.fluss));
  return [...jeTag].map(([date, fluss]) => ({ date, fluss }));
}

/**
 * Zyklus-Kategorien aus dem Tresor der Sync-App (lib/zyklusMarker.ts).
 *
 * Zwei Riegel: die Zeilen liegen nur mit Einwilligung im Tresor
 * (lib/healthkit/verarbeite.ts), und der Join auf cycle_consent_at haelt den
 * Widerruf ein, falls Tresor-Zeilen ihn ueberleben. Ohne Einwilligung: null.
 */
export async function getZyklusMarker(userId: string): Promise<ZyklusMarker | null> {
  const ab = new Date(Date.now() - MARKER_FENSTER_TAGE * 86_400_000);
  const rows = await db
    .select({ type: healthkitSamples.type, startAt: healthkitSamples.startAt, endAt: healthkitSamples.endAt, categoryValue: healthkitSamples.categoryValue, hkUuid: healthkitSamples.hkUuid })
    .from(healthkitSamples)
    .innerJoin(athleteProfiles, and(eq(athleteProfiles.userId, healthkitSamples.userId), isNotNull(athleteProfiles.cycleConsentAt)))
    .where(
      and(
        eq(healthkitSamples.userId, userId),
        inArray(healthkitSamples.type, [...ZYKLUS_MARKER_TYPEN]),
        gte(healthkitSamples.endAt, ab),
        sql`${healthkitSamples.skipReason} is null`,
      ),
    )
    .limit(200);
  return zyklusMarkerAus(
    rows.map(({ hkUuid, ...r }) => ({ ...r, quelle: hkUuid.startsWith(GARMIN_TRESOR_PRAEFIX) ? ("Garmin" as const) : ("Apple Health" as const) })),
    todayIsoZurich(),
  );
}

/** Die Quellen seiner Gesundheitstage, die beste zuerst. Eine gewaehlte Quelle gilt allein (plus Handeintraege). */
async function gesundheitsKette(userId: string, source?: string, order?: string[]): Promise<string[]> {
  const [vorhandene, reihenfolge] = await Promise.all([
    getHealthMetricSources(userId),
    order ? Promise.resolve(order) : getSourceOrder(userId),
  ]);
  const geraete =
    source != null
      ? source === MANUAL_SOURCE
        ? []
        : [source]
      : sortiereNachQuelle(
          vorhandene.filter((q) => q !== MANUAL_SOURCE),
          (q) => q,
          reihenfolge,
        );
  return mitManuell(geraete);
}

/** Was `getErholungsTage` nicht laedt. */
const OHNE_REST = { sleepDetail: null, weightKg: null, steps: null, vo2max: null, menstrualFlow: null } as const;

/**
 * Die Tage, aus denen seine Erholung gerechnet wird (lib/erholungLaden.ts): dieselbe Kette und dieselbe
 * Zusammenfuehrung wie `getHealthMetrics`, aber nur die Spalten, die zaehlen. Eine Seite, die den Kontext
 * nicht laedt, braucht trotzdem gleich viele Tage wie der Chat: aus einer Woche laesst sich seine gewohnte
 * Nacht nicht ablesen, und dann steht dort eine andere Zahl (R-142).
 */
export async function getErholungsTage(userId: string, days: number, order?: string[], sicht: SichtOpts = {}) {
  const kette = await gesundheitsKette(userId, undefined, order);
  const h = healthMetrics;
  const rows = await db
    .select({
      date: h.date,
      source: h.source,
      sleepHours: h.sleepHours,
      sleepStatus: h.sleepStatus,
      sleepEndAt: h.sleepEndAt,
      restingHr: h.restingHr,
      restingHrMethod: h.restingHrMethod,
      hrv: h.hrv,
      bodyBattery: h.bodyBattery,
      // Seine Angaben am Morgen: das Urteil ueber die Last liest sie mit (lib/overload.ts).
      stressScore: h.stressScore,
      morgenCheck: h.morgenCheck,
      // Traegt seine Meldung, dass die Uhr daneben lag (lib/nachtLage.ts).
      tagesDetail: h.tagesDetail,
    })
    .from(h)
    .where(and(eq(h.userId, userId), inArray(h.source, kette), sicht.bis ? lte(h.date, sicht.bis) : undefined))
    .orderBy(desc(h.date), asc(h.source))
    .limit(days * kette.length);
  return fuehreGesundheitsTageZusammen(rows.map((r) => ({ ...OHNE_REST, ...r })), kette, days);
}

export async function getHealthMetrics(
  userId: string,
  days = 7,
  source?: string,
  order?: string[],
  sicht: SichtOpts = {},
): Promise<HealthTag[]> {
  const kette = await gesundheitsKette(userId, source, order);

  // EINE Abfrage statt einer pro Quelle. Die Obergrenze ist exakt: pro Datum
  // kann es höchstens eine Zeile je Quelle geben (Unique-Key), also decken
  // days × kette.length Zeilen in Datums-Reihenfolge mindestens die neuesten
  // `days` Tage ab. Die zweite Sortierspalte ist Pflicht, nicht Kosmetik —
  // ohne sie darf Postgres bei gleichem Datum jede Reihenfolge liefern, und
  // der Coach-Kontext (Byte-Prefix im Prompt-Cache) sähe von Aufruf zu Aufruf
  // anders aus.
  const rows = await db
    .select()
    .from(healthMetrics)
    .where(
      and(
        eq(healthMetrics.userId, userId),
        inArray(healthMetrics.source, kette),
        // Vor dem limit, wie bei getActivities: `days` zaehlt Zeilen, nicht Tage.
        sicht.bis ? lte(healthMetrics.date, sicht.bis) : undefined,
      ),
    )
    .orderBy(desc(healthMetrics.date), asc(healthMetrics.source))
    .limit(days * kette.length);

  return fuehreGesundheitsTageZusammen(rows, kette, days);
}

// Von Hand nachgetragener Gesundheitswert (lib/healthLogTool.ts). Nutzt
// denselben Upsert wie die Geräte-Syncs, nur unter der Quelle "Manuell" —
// die Spalte hatte diesen Default (db/schema.ts) schon, gesetzt hat ihn nur
// nie jemand.
/**
 * Die GEMESSENE Schlafdauer eines Tages — also die, die ein Geraet geliefert
 * hat, nicht die vom Athleten genannte.
 *
 * WOFUER: log_health_metric braucht sie, um eine gerundete Kopie der eigenen
 * Messung abzulehnen. Der Coach liest den Wert in seinem Kontext, rundet ihn
 * und trug ihn als Selbstauskunft nach — ab da galt die Nacht als "von Hand
 * angegeben" und die gemessenen Phasen verschwanden aus der Anzeige.
 *
 * Bewusst die ROHE Zeile und nicht getHealthMetrics: das fuehrt bereits
 * zusammen, und dort haette die manuelle Zeile die gemessene schon verdraengt.
 * Genau die Frage, die hier zu beantworten ist, waere damit unbeantwortbar.
 */
export async function leseGemesseneSchlafdauer(userId: string, date: string): Promise<number | null> {
  const rows = await db
    .select({ source: healthMetrics.source, sleepHours: healthMetrics.sleepHours })
    .from(healthMetrics)
    .where(and(eq(healthMetrics.userId, userId), eq(healthMetrics.date, date)));
  const geraete = rows.filter((r) => r.source !== MANUAL_SOURCE && r.sleepHours != null);
  if (geraete.length === 0) return null;
  // Bei mehreren Geraeten die hoechstpriorisierte — dieselbe Reihenfolge, die
  // auch das Zusammenfuehren nutzt, damit hier nicht eine andere Zahl
  // herauskommt als die, die der Athlet spaeter sieht.
  const reihenfolge = await getSourceOrder(userId);
  const sortiert = sortiereNachQuelle(geraete, (r) => r.source, reihenfolge);
  return sortiert[0]?.sleepHours ?? null;
}

export async function addManualHealthMetric(
  userId: string,
  item: {
    date: string;
    sleepHours?: number | null;
    restingHr?: number | null;
    hrv?: number | null;
    weightKg?: number | null;
    /** Koerperfett in Prozent, von seiner Waage abgelesen (lib/messreihen.ts). */
    bodyFatPct?: number | null;
    stressScore?: number | null;
    /**
     * Menstruationsfluss — besondere Kategorie (Art. 9 DSGVO).
     *
     * Der Aufrufer MUSS die Einwilligung geprueft haben (log_health_metric
     * tut das). Das Feld steht hier ausdruecklich im Typ, statt per Spread
     * mitzulaufen: ein Spread umgeht TypeScripts Pruefung auf ueberzaehlige
     * Eigenschaften, der Wert waere also stillschweigend nicht gespeichert
     * worden — genau einmal passiert, bevor diese Zeile entstand.
     */
    menstrualFlow?: string | null;
    /**
     * Die subjektiven Kurz-Items des Morgenberichts (R-59).
     *
     * Aus demselben Grund ausdruecklich im Typ wie menstrualFlow: ein Spread
     * umgeht TypeScripts Pruefung auf ueberzaehlige Eigenschaften, und der
     * Wert waere still nicht gespeichert worden.
     */
    morgenCheck?: MorgenCheck | null;
    /**
     * Krankheitszeichen aus dem Chat (tagesDetail.symptome, dieselben Namen wie
     * Apples Protokoll). Der Aufrufer fuehrt sie mit dem bestehenden manuellen
     * Tagesdetail zusammen (leseManuellesTagesDetail) — hier wird ersetzt.
     */
    tagesDetail?: TagesDetail | null;
  },
) {
  // Der Ruhepuls bekommt eine eigene Methode (siehe lib/restingHrMethod.ts):
  // wie der Athlet gemessen hat, ist unbekannt, mit Garmins gerechnetem Wert
  // also nicht vergleichbar. Ohne diese Kennzeichnung landete er im Topf
  // "keine Angabe" und war von Altbestand nicht unterscheidbar.
  await upsertHealthMetrics(userId, MANUAL_SOURCE, [
    { ...item, restingHrMethod: item.restingHr != null ? RHR_MANUAL : null },
  ]);
}

/**
 * Das selbst eingetragene Tagesdetail eines Tages (nur die manuelle Zeile).
 * Damit ein zweites Symptom am selben Tag das erste ergaenzt statt ersetzt —
 * der Upsert nimmt das neue Tagesdetail als Ganzes.
 */
export async function leseManuellesTagesDetail(userId: string, dateIso: string): Promise<TagesDetail | null> {
  const [row] = await db
    .select({ tagesDetail: healthMetrics.tagesDetail })
    .from(healthMetrics)
    .where(and(eq(healthMetrics.userId, userId), eq(healthMetrics.source, MANUAL_SOURCE), eq(healthMetrics.date, dateIso)));
  return (row?.tagesDetail as TagesDetail | null | undefined) ?? null;
}

/** Seine Messreihen, der aelteste Wert zuerst: was health_metrics nicht kennt (lib/messreihen.ts, R-131). */
export async function getMesswerte(userId: string): Promise<Messwert[]> {
  return db
    .select({ datum: messwerte.datum, groesse: messwerte.groesse, wert: messwerte.wert, einheit: messwerte.einheit })
    .from(messwerte)
    .where(eq(messwerte.userId, userId))
    .orderBy(asc(messwerte.datum));
}

/** Derselbe Tag derselben Groesse wird ueberschrieben: das ist eine Korrektur, kein zweiter Wert. */
export async function speichereMesswerte(userId: string, werte: readonly Messwert[], quelle = "gespraech"): Promise<void> {
  if (werte.length === 0) return;
  await db
    .insert(messwerte)
    .values(werte.map(({ datum, groesse, wert, einheit }) => ({ userId, datum, groesse, wert, einheit, quelle })))
    .onConflictDoUpdate({
      target: [messwerte.userId, messwerte.groesse, messwerte.datum],
      set: { wert: sql`excluded.wert`, einheit: sql`excluded.einheit`, quelle: sql`excluded.quelle`, createdAt: sql`now()` },
    });
}

/** Ein Wert (mit Datum) oder die ganze Reihe. Liefert, wie viele weg sind. */
export async function loescheMesswerte(userId: string, groesse: string, datum?: string): Promise<number> {
  const rows = await db
    .delete(messwerte)
    .where(and(eq(messwerte.userId, userId), eq(messwerte.groesse, groesse), ...(datum ? [eq(messwerte.datum, datum)] : [])))
    .returning({ id: messwerte.id });
  return rows.length;
}

/** Die selbst eingetragenen Werte bestimmter Tage — fuer die Morgen-Karte (lib/morgenKarteSpeichern.ts). */
export async function getManualHealthMetricsFor(userId: string, daten: string[]) {
  if (daten.length === 0) return [];
  return db
    .select({ date: healthMetrics.date, morgenCheck: healthMetrics.morgenCheck, stressScore: healthMetrics.stressScore })
    .from(healthMetrics)
    .where(and(eq(healthMetrics.userId, userId), eq(healthMetrics.source, MANUAL_SOURCE), inArray(healthMetrics.date, daten)));
}

export async function deleteManualHealthMetric(userId: string, dateIso: string): Promise<boolean> {
  const rows = await db
    .delete(healthMetrics)
    .where(
      and(eq(healthMetrics.userId, userId), eq(healthMetrics.source, MANUAL_SOURCE), eq(healthMetrics.date, dateIso)),
    )
    .returning({ id: healthMetrics.id });
  return rows.length > 0;
}

// Für das Morgen-Briefing (app/api/cron/morning-briefing): ist der Athlet
// "aufgewacht", d.h. hat sein Gerät die Schlafdaten für dieses Datum bereits
// an die primäre Quelle gemeldet? Prüft NUR die primäre Quelle (dieselbe,
// die auch überall sonst als "der" Wert gilt), damit nicht ein Zweitgerät
// ohne echten Schlafsensor fälschlich "wach" meldet.
// Ein von Hand eingetragener Schlafwert zählt genauso als Aufwach-Signal —
// wer "hab 5 Stunden geschlafen" tippt, ist offensichtlich wach.
/**
 * Der Gesundheitsdatensatz eines bestimmten Tages aus der fuehrenden Quelle.
 * Fuer die Aufwach-Pruefung: dort zaehlt der WERT, nicht nur ob es einen gibt
 * — ein waehrend der Nacht wachsender Schlafwert ist noch nicht endgueltig.
 */
export async function getHealthMetricForDate(
  userId: string,
  dateIso: string,
  /** `roh`: auch wenn er gesagt hat, die Nacht fehle (nur lib/nachtMeldung.ts, fuer den Stand bei der Meldung). */
  opts: { roh?: boolean } = {},
) {
  // Über die ganze Quellenkette, nicht nur die führende: liefert die Uhr an
  // diesem Tag keinen Schlaf, ein zweites Gerät aber schon, ist der Athlet
  // trotzdem wach — vorher wartete die Morgennachricht in genau diesem Fall
  // vergeblich auf ein Signal, das gar nicht mehr kommen konnte.
  const kette = await getHealthQuellenkette(userId);
  const rows = await db
    .select()
    .from(healthMetrics)
    .where(and(eq(healthMetrics.userId, userId), eq(healthMetrics.date, dateIso), inArray(healthMetrics.source, kette)));
  if (rows.length === 0) return null;
  // Feldweise die erste Quelle der Kette mit einem Wert, manuell zuerst —
  // dasselbe Prinzip wie getHealthMetrics. Kein Vergleichsschutz nötig: das
  // ist ein einzelner Tag, keine Reihe.
  const sortiert = sortiereNachQuelle(rows, (r) => r.source, kette);
  const zeilen = opts.roh ? sortiert : ohneGemeldeteNacht(sortiert);
  const sleepRow = ersteMit(zeilen, "sleepHours");
  // Nur ein Gerätewert trägt Status und Phasen — ein von Hand nachgetragener
  // Schlafwert ist per Definition endgültig.
  const schlafVomGeraet = sleepRow && sleepRow.source !== MANUAL_SOURCE ? sleepRow : undefined;
  const rhrRow = ersteMit(zeilen, "restingHr");
  const hrvRow = ersteMit(zeilen, "hrv");
  const bbRow = ersteMit(zeilen, "bodyBattery");
  return {
    date: dateIso,
    sleepHours: sleepRow?.sleepHours ?? null,
    sleepStatus: schlafVomGeraet?.sleepStatus ?? null,
    // Das "seit wann wach"-Signal kommt immer vom Gerät — von Hand trägt
    // niemand einen Aufwach-Zeitstempel nach.
    sleepEndAt: ersteMit(zeilen, "sleepEndAt")?.sleepEndAt ?? null,
    restingHr: rhrRow?.restingHr ?? null,
    hrv: hrvRow?.hrv ?? null,
    bodyBattery: bbRow?.bodyBattery ?? null,
    // Beim Ruhepuls gehört das Verfahren zwingend dazu (lib/restingHrMethod.ts):
    // Polars nächtlicher Durchschnitt ist kein Ruhepuls im selben Sinn, und
    // unsere Näherung liegt 4-6 bpm daneben. Ein Wert ohne diese Angabe ist
    // genau die Zutat des 8/100-Fehlers.
    restingHrMethod: rhrRow?.restingHrMethod ?? null,
    /** «Uhr nicht getragen», «noch nicht die ganze Nacht» — nur gesetzt, solange es gilt. */
    nachtMeldung: (zeilen.find((r) => r.source === MANUAL_SOURCE)?.tagesDetail?.nachtMeldung as NachtMeldung | undefined) ?? null,
    /**
     * Aus welcher Quelle jeder einzelne Wert stammt — dieselbe Form wie bei
     * getHealthMetrics, damit ein Aufrufer sie nicht zweimal lernen muss.
     *
     * Diese Funktion gibt vier Messwerte aus bis zu vier verschiedenen Geräten
     * zurück; ohne Herkunft sieht man ihnen das nicht mehr an, und der nächste
     * Aufrufer, der einen davon anzeigt, hätte die unehrliche Beschriftung
     * zurück, gegen die getHealthMetrics abgesichert ist.
     */
    quellen: {
      sleepHours: sleepRow?.source ?? null,
      restingHr: rhrRow?.source ?? null,
      hrv: hrvRow?.source ?? null,
      bodyBattery: bbRow?.source ?? null,
    },
  };
}

/**
 * Die Quellen dieses Athleten in seiner Wunsch-Reihenfolge, "Manuell" vorn.
 * Eine Stelle, damit die drei Lesepfade (Tagesreihe, Einzeltag, Aufwach-
 * Prüfung) nicht wieder je eigene Ketten bauen.
 */
async function getHealthQuellenkette(userId: string, order?: string[]): Promise<string[]> {
  const [reihenfolge, vorhandene] = await Promise.all([
    order ? Promise.resolve(order) : getSourceOrder(userId),
    getHealthMetricSources(userId),
  ]);
  return mitManuell(
    sortiereNachQuelle(
      vorhandene.filter((q) => q !== MANUAL_SOURCE),
      (q) => q,
      reihenfolge,
    ),
  );
}

/**
 * Welche Tage einer Quelle bereits einen Ruhepuls tragen und WIE er zustande
 * kam — als Karte Datum → Methode.
 *
 * Nur ein Zweck, aber ein teurer: die Naeherungs-Schleife in
 * syncGarminForUser fragt Garmins Herzfrequenzkurve fuer sieben Tage
 * einzeln ab (7 Anfragen an eine INOFFIZIELLE Schnittstelle, bei jedem
 * Sync-Tick). Sobald Garmins eigene Reihe vorliegt, wird jeder dieser Werte
 * durch die Pruefung im UPDATE-Statement ohnehin verworfen — die Anfragen
 * waren also reine Verschwendung. Eine DB-Abfrage ersetzt sie.
 */
export async function getRestingHrMethods(
  userId: string,
  source: string,
  sinceIso: string,
): Promise<Map<string, string | null>> {
  const rows = await db
    .select({ date: healthMetrics.date, method: healthMetrics.restingHrMethod, hr: healthMetrics.restingHr })
    .from(healthMetrics)
    .where(
      and(eq(healthMetrics.userId, userId), eq(healthMetrics.source, source), gte(healthMetrics.date, sinceIso)),
    );
  const out = new Map<string, string | null>();
  for (const r of rows) if (r.hr != null) out.set(r.date, r.method ?? null);
  return out;
}

export async function hasSleepDataForDate(userId: string, dateIso: string): Promise<boolean> {
  // Wie getHealthMetricForDate über ALLE Quellen: für die Frage "ist er wach?"
  // ist egal, welches Gerät die Nacht aufgezeichnet hat.
  const kette = await getHealthQuellenkette(userId);
  const rows = await db
    .select({ sleepHours: healthMetrics.sleepHours })
    .from(healthMetrics)
    .where(
      and(
        eq(healthMetrics.userId, userId),
        eq(healthMetrics.date, dateIso),
        inArray(healthMetrics.source, kette),
      ),
    );
  return rows.some((r) => r.sleepHours != null);
}

// Fallback-Erkennung: hat IRGENDEINE Quelle diesem Athleten seit `abIso`
// einen Schlafwert geliefert? Wenn nein (z.B. nur Strava verbunden, das nie
// Schlafdaten liefert, oder die Uhr bleibt nachts auf dem Tisch), gibt es
// kein Aufwach-Signal, auf das man warten könnte — dann muss die feste
// Uhrzeit greifen (lib/engines/wake.ts).
//
// Bis zum 30.10.2026 hiess das "jemals" (hasEverReportedSleep). Christof
// lieferte am 21.08. seine letzte Nacht; seither traegt er die Uhr nachts
// nicht. Weil es diese EINE Nacht gab, wartete seine Morgennachricht jeden
// Tag bis zur Notbremse um 11:00 statt um die eingestellten 07:00 — und der
// Coach entschuldigte sich jeden Morgen dafuer.
export async function hatKuerzlichSchlafGemeldet(userId: string, abIso: string): Promise<boolean> {
  const [row] = await db
    .select({ sleepHours: healthMetrics.sleepHours })
    .from(healthMetrics)
    .where(and(eq(healthMetrics.userId, userId), isNotNull(healthMetrics.sleepHours), gte(healthMetrics.date, abIso)))
    .limit(1);
  return Boolean(row);
}

// Für Sync von Garmin/Whoop/Oura: (userId, date, source) dedupliziert, ein
// erneuter Sync überschreibt nur die bestehende Zeile dieser Quelle/dieses
// Tages statt Duplikate anzulegen.
/** Die Ganzzahl-Spalten eines Gesundheitstags (db/schema.ts health_metrics) — siehe ganzeZahl. */
function gesundheitGanzzahlig<
  T extends { restingHr?: number | null; bodyBattery?: number | null; stressScore?: number | null; steps?: number | null; activeKcal?: number | null; exerciseMin?: number | null },
>(z: T): T {
  const r: T = { ...z };
  for (const k of ["restingHr", "bodyBattery", "stressScore", "steps", "activeKcal", "exerciseMin"] as const) {
    if (k in z) (r as Record<string, unknown>)[k] = ganzeZahl(z[k]);
  }
  return r;
}

export async function upsertHealthMetrics(
  userId: string,
  source: string,
  items: {
    date: string;
    sleepHours?: number | null;
    sleepStatus?: string | null;
    sleepDetail?: Record<string, unknown> | null;
    sleepEndAt?: Date | null;
    restingHr?: number | null;
    /** RHR_DEVICE oder RHR_ESTIMATED — nur setzen, wenn auch restingHr gesetzt ist. */
    restingHrMethod?: string | null;
    hrv?: number | null;
    bodyBattery?: number | null;
    weightKg?: number | null;
    /** Subjektiver Stress 1-10 (5.2) — kommt nur vom Athleten, nie vom Geraet. */
    stressScore?: number | null;
    /**
     * Die subjektiven Kurz-Items des Morgenberichts (R-59) — ohne Stress,
     * der hat mit stressScore seine eigene Spalte.
     */
    morgenCheck?: MorgenCheck | null;
    /** Schritte des Tages — Apple-Health-Ingest; Garmin haelt sie im Schnappschuss. */
    steps?: number | null;
    /** Geraeteschaetzung (Apple "Cardio Fitness"), ml/kg/min. */
    vo2max?: number | null;
    /** Aktive Kalorien des Tages (Apples Bewegen-Ring), wachsen ueber den Tag. */
    activeKcal?: number | null;
    /** Apples Trainingsminuten des Tages, wachsen ueber den Tag. */
    exerciseMin?: number | null;
    /** Koerperfett in Prozent (Waage oder aus Magermasse). */
    bodyFatPct?: number | null;
    /** Weitere Tageswerte ohne eigene Spalte (db/schema.ts TagesDetail). */
    tagesDetail?: TagesDetail | null;
    /**
     * Menstruationsfluss — BESONDERE KATEGORIE (Art. 9 DSGVO).
     *
     * Wird NUR gesetzt, wenn der Aufrufer die Einwilligung geprueft hat
     * (hatZyklusEinwilligung). Diese Funktion prueft sie NICHT selbst: sie ist
     * der gemeinsame Schreibpfad aller Quellen, und eine Pruefung hier waere
     * eine zusaetzliche Datenbankabfrage bei JEDEM Gesundheits-Sync — fuer
     * einen Fall, den genau ein Aufrufer erzeugt.
     */
    menstrualFlow?: string | null;
    /**
     * Die messende Stelle hinter einem Sammler (Apple Health: "Apple Watch",
     * Google Health: "Fitbit Charge 6", "Zepp"). Stand bis zum 21.09.2026
     * nicht in diesem Typ: lib/healthkit/abbildung.ts gab das Feld trotzdem
     * mit, es kam ueber den Spread in den INSERT — aber nie ins UPDATE. Beim
     * zweiten Sync desselben Tages blieb die Herkunft damit auf dem Stand
     * des ersten. Jetzt wie die anderen Felder: coalesce, nie loeschen.
     */
    origin?: string | null;
  }[],
): Promise<VerworfenerWert[]> {
  if (items.length === 0) return [];
  const verworfenGesamt: VerworfenerWert[] = [];
  for (const roh of items) {
    // ── PLAUSIBILITAET, FUER JEDE QUELLE ────────────────────────────────────
    //
    // Hier und nicht im Aufrufer, aus demselben Grund wie die Ruhepuls-Regel
    // darunter: es gibt sechs Sync-Wege (Garmin, WHOOP, Polar, Suunto, Oura,
    // Apple Health) plus zwei Ingest-Pfade, und geprueft wurde bisher nur der
    // Chat (lib/healthLogTool.ts) — also ausgerechnet der Weg, bei dem ein
    // Mensch mitliest. Ein kuenftiger siebter Sync erbt die Pruefung hier
    // automatisch.
    // Ganzzahl-Spalten bekommen Ganzzahlen (ganzeZahl): ein Ruhepuls von 52.4 aus dem
    // Kurzbefehl haette sonst den ganzen Tag abgelehnt, wie bei Zwift die Watt.
    const { item, verworfen } = filtereUnplausible(gesundheitGanzzahlig(roh));
    if (verworfen.length > 0) {
      verworfenGesamt.push(...verworfen);
      console.warn(
        `upsertHealthMetrics(${source}, ${roh.date}): unplausible Werte verworfen —`,
        verworfen.map((v) => `${v.feld}=${v.wert} (erwartet ${v.grenze})`).join(", "),
      );
    }
    // Eine SCHAETZUNG darf einen bereits gespeicherten GERAETEWERT nie
    // ueberschreiben. Das ist keine Feinheit, sondern der Kern des Fehlers,
    // wegen dem die Trainingsbereitschaft auf 8/100 fiel:
    //
    // Garmins eigener Ruhepuls kommt fuer EINEN Tag (Tagesuebersicht) bzw.
    // fuer einen ganzen Zeitraum (Wochenblock). Die Naeherungs-Schleife in
    // syncGarminForUser laeuft danach ueber die letzten 7 Tage und schrieb
    // ihren 4-6 bpm zu tiefen Wert einfach darueber — bei JEDEM Sync neu.
    // Der Bruch heilte sich damit nicht, er erzeugte sich taeglich neu.
    //
    // Die Pruefung steht bewusst IM UPDATE-Statement (atomar) und nicht im
    // Aufrufer: sie kann so von keinem kuenftigen Schreibpfad vergessen
    // werden, egal in welcher Reihenfolge die Syncs laufen.
    const istSchaetzung = item.restingHrMethod === RHR_ESTIMATED;
    const rhrWert = istSchaetzung
      ? sql`case when ${healthMetrics.restingHrMethod} = ${RHR_DEVICE} then ${healthMetrics.restingHr} else coalesce(${item.restingHr ?? null}, ${healthMetrics.restingHr}) end`
      : sql`coalesce(${item.restingHr ?? null}, ${healthMetrics.restingHr})`;
    const rhrMethode = istSchaetzung
      ? sql`case when ${healthMetrics.restingHrMethod} = ${RHR_DEVICE} then ${healthMetrics.restingHrMethod} else coalesce(${item.restingHrMethod ?? null}, ${healthMetrics.restingHrMethod}) end`
      : sql`coalesce(${item.restingHrMethod ?? null}, ${healthMetrics.restingHrMethod})`;
    await db
      .insert(healthMetrics)
      .values({ userId, source, ...item })
      .onConflictDoUpdate({
        target: [healthMetrics.userId, healthMetrics.date, healthMetrics.source],
        set: {
          // Wie bei den Aktivitäten: ein fehlender Wert darf einen gespeicherten
          // NICHT löschen. Garmin holt Schlaf, HRV, Ruhepuls und Body Battery
          // in GETRENNTEN Abrufen — schlägt einer davon fehl (bei Schlaf und
          // HRV ist das der dokumentierte Normalfall, siehe garminConnect.ts),
          // schrieb der Rest bisher null über die vorhandenen Werte.
          sleepHours: sql`coalesce(${item.sleepHours ?? null}, ${healthMetrics.sleepHours})`,
          sleepStatus: sql`coalesce(${item.sleepStatus ?? null}, ${healthMetrics.sleepStatus})`,
          sleepEndAt: sql`coalesce(${item.sleepEndAt ?? null}, ${healthMetrics.sleepEndAt})`,
          sleepDetail: sql`coalesce(${item.sleepDetail ?? null}::jsonb, ${healthMetrics.sleepDetail})`,
          restingHr: rhrWert,
          restingHrMethod: rhrMethode,
          hrv: sql`coalesce(${item.hrv ?? null}, ${healthMetrics.hrv})`,
          bodyBattery: sql`coalesce(${item.bodyBattery ?? null}, ${healthMetrics.bodyBattery})`,
          weightKg: sql`coalesce(${item.weightKg ?? null}, ${healthMetrics.weightKg})`,
          stressScore: sql`coalesce(${item.stressScore ?? null}, ${healthMetrics.stressScore})`,
          // MERGEN statt ersetzen (jsonb-Konkatenation, rechts gewinnt): die
          // vier Items kommen zwar zusammen, werden aber nachgereicht ("ach,
          // und die Motivation war 4"). Ein coalesce wie bei den Skalaren
          // wuerde dabei die uebrigen drei loeschen. Dieselbe Bauform wie
          // merkeSyncSpur bei connections.meta.
          morgenCheck: sql`coalesce(${healthMetrics.morgenCheck}, '{}'::jsonb) || coalesce(${item.morgenCheck ?? null}::jsonb, '{}'::jsonb)`,
          // Schritte wachsen ueber den Tag: ein neuer Wert ueberschreibt den
          // Morgenstand (coalesce nimmt zuerst den gelieferten), ein fehlender
          // loescht wie ueberall nichts.
          steps: sql`coalesce(${item.steps ?? null}, ${healthMetrics.steps})`,
          vo2max: sql`coalesce(${item.vo2max ?? null}, ${healthMetrics.vo2max})`,
          // Dieselbe Regel wie bei den Schritten: Tageszaehler wachsen, der
          // gelieferte Stand gewinnt; ein fehlender loescht nichts.
          activeKcal: sql`coalesce(${item.activeKcal ?? null}, ${healthMetrics.activeKcal})`,
          exerciseMin: sql`coalesce(${item.exerciseMin ?? null}, ${healthMetrics.exerciseMin})`,
          bodyFatPct: sql`coalesce(${item.bodyFatPct ?? null}, ${healthMetrics.bodyFatPct})`,
          // Ein neuer Detail-Block ERSETZT den alten: er wird je Tag aus dem
          // ganzen Tresor gerechnet (abbildeTage), ein Schluessel, der darin
          // fehlt, ist an dem Tag nicht mehr gemessen. Zusammenlegen wuerde
          // ein zurueckgezogenes Symptom fuer immer stehen lassen.
          tagesDetail: sql`coalesce(${item.tagesDetail ?? null}::jsonb, ${healthMetrics.tagesDetail})`,
          origin: sql`coalesce(${item.origin ?? null}, ${healthMetrics.origin})`,
          // ── DIE EINZIGE STELLE, DIE ZWISCHEN undefined UND null UNTERSCHEIDET
          //
          // Ueberall sonst schuetzt coalesce einen bestehenden Wert davor, von
          // einer Lieferung ohne Angabe geloescht zu werden. Bei Art.-9-Daten
          // waere das falsch herum: wer den Eintrag im Zyklus-Tracker
          // korrigiert oder entfernt, muss ihn auch hier los werden.
          //
          // Die erste Fassung zog daraus den Schluss "kein coalesce, der neue
          // Wert gewinnt immer". Das war zu grob und hat den Eintrag TAEGLICH
          // geloescht: der GET-Kurzbefehl und jeder Geraete-Sync bauen ihr
          // `item` OHNE dieses Feld, und `undefined ?? null` ist null. Ein
          // Athletin haette die Einwilligung erteilt, den Wert eingetragen —
          // und am naechsten Morgen waere er weg gewesen, ohne Meldung.
          //
          // Die Unterscheidung, die beides erfuellt:
          //   undefined -> "diese Lieferung fuehrt das Feld nicht" -> behalten
          //   null      -> "ausdruecklich entfernt"                -> loeschen
          //
          // Der Widerruf (setzeZyklusEinwilligung) laeuft nicht hier durch, er
          // loescht direkt per UPDATE ueber ART9_HEALTH_FELDER — er ist von
          // dieser Zeile unberuehrt.
          menstrualFlow:
            item.menstrualFlow === undefined
              ? sql`coalesce(${null}, ${healthMetrics.menstrualFlow})`
              : item.menstrualFlow,
        },
      });
  }
  return verworfenGesamt;
}

export async function deleteHealthMetricsBySource(userId: string, source: string) {
  await db.delete(healthMetrics).where(and(eq(healthMetrics.userId, userId), eq(healthMetrics.source, source)));
}

/**
 * Der Rohtresor der Sync-App (lib/healthkit/): jeder einzelne Puls-Sample,
 * Schlafphasen, Blutdruck, Symptome, Gewicht, Koerpertemperatur — der
 * empfindlichste Datensatz im ganzen Produkt. Die Datenschutzerklaerung sagt
 * beim Trennen zu, die Daten der Quelle wuerden "zusammen mit den
 * Zugangsschluesseln geloescht". Bis zum 08.09.2026 traf das nur die
 * abgebildeten Tageswerte in health_metrics; der Tresor blieb vollstaendig
 * stehen, und es gab im ganzen Modul keine Funktion, die ihn fuer EINEN
 * Athleten haette loeschen koennen (Audit). Die Kontoloeschung war nie
 * betroffen — dort greift die FK-Kaskade.
 */
export async function deleteHealthkitTresor(userId: string) {
  // Was Garmin dort abgelegt hat, bleibt: getrennt wird Apple Health.
  await db.delete(healthkitSamples).where(and(eq(healthkitSamples.userId, userId), notLike(healthkitSamples.hkUuid, `${GARMIN_TRESOR_PRAEFIX}%`)));
  await db.delete(healthkitSeries).where(eq(healthkitSeries.userId, userId));
  await db.delete(healthkitSyncState).where(eq(healthkitSyncState.userId, userId));
}

/** Garmins Eintraege im Tresor — beim Trennen von Garmin. */
export async function deleteGarminTresor(userId: string) {
  await db.delete(healthkitSamples).where(and(eq(healthkitSamples.userId, userId), like(healthkitSamples.hkUuid, `${GARMIN_TRESOR_PRAEFIX}%`)));
}

/**
 * Tagesbilanzen einer externen Quelle: Cronometer, das ueber Apple Health
 * hereinkommt, und Garmins eigenes Ernaehrungsprotokoll. Beim Trennen blieben
 * sie stehen, weil der Loeschpfad nur activities und health_metrics kannte.
 */
export async function deleteMealsBySource(userId: string, source: string) {
  await db.delete(mealsTable).where(and(eq(mealsTable.userId, userId), eq(mealsTable.source, source)));
}

// Manuell erfasste Einheit (lib/trainingLogTool.ts): externalId bleibt NULL,
// die Unique-Constraint auf (userId, externalId) greift dadurch nicht — jede
// manuelle Zeile steht fuer sich.
export async function addManualActivity(
  userId: string,
  a: {
    date: string;
    title: string;
    type: string;
    durationMin: number;
    distanceKm: number;
    avgHr: number | null;
    rpe: number | null;
    /** Woher das RPE stammt (lib/rpePruefung.ts). Ohne Angabe unbekannt. */
    rpeSource?: string | null;
    feeling: string | null;
    /**
     * Ortszeit des Starts als "YYYY-MM-DD HH:MM:SS" (dieselbe Form wie Garmins
     * startTimeLocal). Ohne sie hat die Einheit auf dem Zeitstrahl des
     * Dashboards keinen Platz — "Fussballtraining 19:30 bis 21:00" stand
     * sonst nur in der Liste, nicht an seiner Uhrzeit.
     */
    startedAt?: string | null;
  },
) {
  // Ganzzahl-Spalten (ganzeZahl): "45.5 Minuten" oder RPE 6.5 aus dem Gespraech lehnte Postgres
  // sonst ab, und die Einheit fehlte (Review 30.11.2026, wie korrigiereAktivitaet).
  const dauer = ganzeZahl(a.durationMin) ?? 0;
  await db.insert(activitiesTable).values({
    userId,
    date: a.date,
    title: a.title,
    type: a.type,
    distanceKm: a.distanceKm,
    durationMin: dauer,
    avgHr: ganzeZahl(a.avgHr) ?? null,
    avgPaceMinPerKm: a.distanceKm > 0 ? dauer / a.distanceKm : null,
    source: "Manuell",
    rpe: ganzeZahl(a.rpe) ?? null,
    rpeSource: a.rpe != null ? (a.rpeSource ?? null) : null,
    feeling: a.feeling,
    startedAt: a.startedAt ?? null,
  });
}

/** Startzeit einer Einheit nachtragen (Ortszeit, "YYYY-MM-DD HH:MM:SS"). */
export async function setActivityStartedAt(userId: string, id: string, startedAt: string): Promise<boolean> {
  const r = await db
    .update(activitiesTable)
    .set({ startedAt })
    .where(and(eq(activitiesTable.userId, userId), eq(activitiesTable.id, id)))
    .returning({ id: activitiesTable.id });
  return r.length > 0;
}

/** Alle Zeilen eines Tages — fuer die Vorschau des Bilds, die die Zwillinge einer Einheit braucht. */
export async function getAktivitaetenAmTag(userId: string, date: string) {
  return db
    .select()
    .from(activitiesTable)
    .where(and(eq(activitiesTable.userId, userId), OHNE_STRAVA, eq(activitiesTable.date, date)));
}

// Im Gespraech nennt der Athlet "der Longrun gestern", keine UUID — deshalb
// ueber Datum (und optional Titel) aufloesbar.
export async function getActivityByDateAndTitle(userId: string, date: string, title?: string) {
  const rows = await db
    .select()
    .from(activitiesTable)
    .where(and(eq(activitiesTable.userId, userId), OHNE_STRAVA, eq(activitiesTable.date, date)));
  if (rows.length === 0) return undefined;
  // Ohne Titel die datenreichste Zeile (meist die Gerätequelle mit Puls) statt
  // blind der ersten — sonst landete ein RPE bei einem Garmin/Strava-Duplikat
  // womöglich auf der Zweitquelle, die /analytics gar nicht anzeigt.
  if (!title) return rows.find((r) => r.avgHr != null) ?? rows[0];

  const needle = title.toLowerCase();
  // Passt der genannte Titel auf KEINE Zeile des Tages, ist die gesuchte
  // Einheit eben nicht da — dann undefined statt rows[0]. Der alte Fallback
  // war doppelt schädlich: 'rate' schrieb das Empfinden an eine willkürliche
  // fremde Einheit, und 'add' hielt eine völlig andere Aktivität desselben
  // Tages für "bereits erfasst" und legte die neue nie an.
  return (
    rows.find((r) => r.title.toLowerCase() === needle) ??
    rows.find((r) => r.title.toLowerCase().includes(needle) || needle.includes(r.title.toLowerCase()))
  );
}

/**
 * Einen Messwert von Hand korrigieren — und den Sync daran hindern, ihn wieder
 * zu ueberschreiben.
 *
 * Nur die drei Werte, die ein Athlet ueberhaupt beurteilen kann. Titel, Datum
 * und Sportart bleiben beim Geraet: sie sind selten falsch, und eine Korrektur
 * dort wuerde die Duplikat-Erkennung gegen die Zweitquelle stoeren.
 *
 * Gibt zurueck, welche Felder tatsaechlich gesetzt wurden — der Aufrufer soll
 * dem Athleten nur bestaetigen, was auch passiert ist.
 */
export async function korrigiereAktivitaet(
  userId: string,
  id: string,
  werte: { distanceKm?: number; durationMin?: number; avgHr?: number },
): Promise<{ ok: boolean; felder: string[] }> {
  const [vorher] = await db
    .select({ manualFields: activitiesTable.manualFields })
    .from(activitiesTable)
    .where(and(eq(activitiesTable.userId, userId), eq(activitiesTable.id, id)));
  if (!vorher) return { ok: false, felder: [] };

  const set: Record<string, number> = {};
  const felder: string[] = [];
  for (const feld of ["distanceKm", "durationMin", "avgHr"] as const) {
    const wert = werte[feld];
    if (wert == null || !Number.isFinite(wert)) continue;
    // Dauer und Puls sind Ganzzahl-Spalten (ganzeZahl): "45.5 Minuten" haette die Korrektur abgelehnt.
    set[feld] = feld === "distanceKm" ? wert : Math.round(wert);
    felder.push(feld);
  }
  if (felder.length === 0) return { ok: false, felder: [] };

  // Vorhandene Markierungen behalten: korrigiert er heute die Distanz und
  // morgen die Dauer, muessen BEIDE geschuetzt bleiben.
  const markiert = [...new Set([...(vorher.manualFields ?? []), ...felder])];
  await db
    .update(activitiesTable)
    .set({ ...set, manualFields: markiert })
    .where(and(eq(activitiesTable.userId, userId), eq(activitiesTable.id, id)));
  return { ok: true, felder };
}

export async function updateActivityFeedback(
  userId: string,
  id: string,
  patch: { rpe?: number | null; rpeSource?: string | null; feeling?: string | null },
): Promise<boolean> {
  // undefined = nicht anfassen, null = ausdrücklich löschen. Vorher galt
  // beides als "nicht anfassen" — ein versehentlich zu hoch gesetztes RPE
  // liess sich dadurch nie mehr entfernen, nur überschreiben, und blieb
  // dauerhaft in Trainingslast und Kontext stehen.
  const set: Partial<{ rpe: number | null; rpeSource: string | null; feeling: string | null }> = {};
  if (patch.rpe !== undefined) {
    set.rpe = patch.rpe;
    // Ein neuer Wert ohne Herkunft ist "unbekannt", nie die des alten Werts (R-146).
    set.rpeSource = patch.rpe === null ? null : (patch.rpeSource ?? null);
  }
  if (patch.feeling !== undefined) set.feeling = patch.feeling;
  if (Object.keys(set).length === 0) return false;
  const result = await db
    .update(activitiesTable)
    .set(set)
    .where(and(eq(activitiesTable.userId, userId), eq(activitiesTable.id, id)))
    .returning({ id: activitiesTable.id });
  return result.length > 0;
}

/**
 * MX-Messwerte einer Einheit setzen (R-55/R-56, 16.4.6/16.4.8).
 *
 * MERGT statt zu ersetzen, aus demselben Grund wie beim Morgen-Check: die
 * Werte fallen ueber den Tag verteilt an — Griffkraft vor der ersten Moto,
 * danach der Wert nach zehn Minuten, am Abend vielleicht der Mental-RPE. Ein
 * Ersetzen wuerde den frueheren Teil loeschen, und der Athlet haette keine
 * Chance, das zu bemerken.
 */
export async function setActivityMxMessung(
  userId: string,
  id: string,
  messung: MxMessung,
): Promise<boolean> {
  const result = await db
    .update(activitiesTable)
    .set({
      mxMessung: sql`coalesce(${activitiesTable.mxMessung}, '{}'::jsonb) || ${JSON.stringify(messung)}::jsonb`,
    })
    .where(and(eq(activitiesTable.userId, userId), eq(activitiesTable.id, id)))
    .returning({ id: activitiesTable.id });
  return result.length > 0;
}

/**
 * Aktivitaet loeschen — und bei einer synchronisierten Einheit dafuer sorgen,
 * dass der naechste Sync sie nicht sofort wieder anlegt (siehe
 * deletedActivities in db/schema.ts).
 */
export async function deleteActivity(userId: string, id: string): Promise<boolean> {
  const result = await db
    .delete(activitiesTable)
    .where(and(eq(activitiesTable.userId, userId), eq(activitiesTable.id, id)))
    .returning({ id: activitiesTable.id, externalId: activitiesTable.externalId, source: activitiesTable.source });
  const geloescht = result[0];
  if (!geloescht) return false;

  // Nur was von einer Quelle stammt, kann zurueckkommen. Eine von Hand
  // erfasste Einheit braucht keinen Grabstein.
  if (geloescht.externalId) {
    await db
      .insert(deletedActivities)
      .values({ userId, externalId: geloescht.externalId, source: geloescht.source })
      // Zweimal loeschen (Zeile kam zwischendurch zurueck) ist kein Fehler.
      .onConflictDoNothing();
  }
  return true;
}

/**
 * Ein Wettkampf, wie er aus der Datenbank kommt — MIT den Zeitstempeln.
 *
 * Bewusst ein eigener Typ statt zweier neuer Felder auf `Race`: `addRace` und
 * `updateRace` nehmen `Omit<Race, "id">` bzw. `Partial<Omit<Race, "id">>`
 * entgegen. Stuenden die Zeitstempel auf `Race`, koennte ein Aufrufer sie
 * mitschreiben — und ausgerechnet `updatedAt` von aussen setzbar zu machen
 * waere die Umkehrung dessen, was dieser Zeitstempel leisten soll.
 */
export type RaceMitZeit = Race & { createdAt: Date; updatedAt: Date };

/**
 * Die Wettkampfzeile OHNE die Linie der Strecke (`course.spur`, bis 40 KB):
 * die braucht nur der Weg auf die Uhr, und der liest sie ueber getRennstrecke.
 * Weggelassen in der Abfrage, nicht danach — so geht sie gar nicht erst ueber
 * die Leitung.
 */
const RENN_SPALTEN = {
  ...getTableColumns(racesTable),
  course: sql<Streckenprofil | null>`case when jsonb_typeof(${racesTable.course}) = 'object' then ${racesTable.course} - 'spur'::text end`,
};

/**
 * Die Wettkaempfe eines Athleten — ABGESAGTE STANDARDMAESSIG NICHT.
 *
 * 21 Stellen lesen Wettkaempfe: Taper, Makrozyklus, Planung, Tagesachse,
 * Ernaehrung, Morgengruss, Coach-Kontext. Muesste jede davon selbst auf eine
 * Absage pruefen, waere die vergessene Stelle die gefaehrliche — sie liesse
 * den Aufbau weiter auf ein Spiel hinlaufen, das nicht stattfindet.
 *
 * Hier gefiltert ist der vergessene Fall der harmlose: die Stelle sieht den
 * Termin gar nicht. Wer ihn SEHEN will, sagt es ausdruecklich — das ist genau
 * eine Stelle, die Anzeige auf /plan, wo der Athlet die Kennzeichnung lesen
 * soll ("steht weiterhin da, durchgestrichen").
 *
 * DER MARKER EINER MX-RENNSERIE (kind "rennserie", R-85) KOMMT HIER NIE HERAUS: rund 40
 * Stellen werten "kind !== trainingslager" als Wettkampf — sie saehen den Zeitraum sonst
 * als Rennen. Gelesen wird er nur ueber getRennserien. Jedes MX-Rennen in seinem Zeitraum
 * NACH dem Auftakt traegt dafuer `rennserie` (den Namen), und taperAnkerRennen nimmt es nie
 * als Taper-Anker. Der Auftakt bleibt ein gewoehnliches Rennen: auf ihn laeuft die
 * Preseason mit Taper zu. Nur bei Hauptsportart MX (wirksameRennserien): nach einem
 * Sportwechsel behalten die Rennen ihren Taper.
 */
export async function getRaces(userId: string, opts?: { mitAbgesagten?: boolean }): Promise<RaceMitZeit[]> {
  const [rows, profil] = await Promise.all([
    db.select(RENN_SPALTEN).from(racesTable).where(eq(racesTable.userId, userId)),
    db.select({ sport: athleteProfiles.sport }).from(athleteProfiles).where(eq(athleteProfiles.userId, userId)).limit(1),
  ]);
  const serien = profil[0]?.sport === "mx" ? rennserienAusZeilen(rows) : [];
  return rows
    .filter((r) => opts?.mitAbgesagten === true || r.cancelledAt == null)
    .filter((r) => r.kind !== "rennserie")
    .map((r) => ({
      cancelledAt: r.cancelledAt ?? null,
      cancelNote: r.cancelNote ?? null,
      id: r.id,
      name: r.name,
      date: r.date,
      priority: r.priority as RacePriority,
      sport: r.sport as Sport,
      note: r.note ?? undefined,
      kind: r.kind,
      endDate: r.endDate,
      sourceCalendarId: r.sourceCalendarId ?? null,
      sourceEventId: r.sourceEventId ?? null,
      // ── OHNE DIESE ZWEI ZEILEN IST DER WETTKAMPF-AUSLOESER TOTER CODE ────
      //
      // planRefreshNeed liest `r.updatedAt ?? r.createdAt`, um zu erkennen, ob
      // ein A-Termin oder Trainingslager seit der letzten Planung dazukam oder
      // verschoben wurde. Die Spalten gibt es seit Migration 0064 — dieses
      // Mapping reichte sie nur nie durch. Der Auslöser bekam damit IMMER
      // undefined und konnte per Konstruktion nie feuern: ein verschobener
      // A-Wettkampf loeste keine Neuplanung aus, und der Taper zeigte weiter
      // auf das alte Datum. An echten Daten sichtbar: alle 14 Wettkaempfe
      // eines Kontos kamen mit "upd=?" zurueck.
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      // 16.3: geprueft statt gecastet. Ein unerwarteter Wert (Altzeile,
      // Handeingriff) faellt auf null zurueck — dann gilt der normale Zyklus,
      // statt dass eine erfundene Phase die Vorbereitung umstellt.
      vorbereitung: istVorbereitungstyp(r.vorbereitung) ? r.vorbereitung : null,
      course: r.course ?? undefined,
      wettkampfDaten: r.wettkampfDaten ?? null,
      eckdaten: r.eckdaten ?? null,
      // R-85: ein MX-Rennen im Zeitraum einer Serie, NACH ihrem Auftakt (lib/rennserie.ts).
      rennserie: serieDesRennens(serien, r),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Die Marker der MX-Rennserien (R-85, lib/rennserie.ts) mit dem Zeitraum, der gilt: vom
 * ersten bis zum letzten MX-Rennen im eingetragenen Zeitraum (rennserienAusZeilen, dieselbe
 * Rechnung wie in getRaces). Abgesagt zaehlt nicht. Eine Stelle fuer Kontext, Planung,
 * Pruefung, Planpflege und /plan. Ob eine Serie gilt (Hauptsportart MX), entscheiden die
 * Leser ueber wirksameRennserien.
 */
export async function getRennserien(userId: string): Promise<RennserieMarker[]> {
  const rows = await db
    .select({
      id: racesTable.id,
      name: racesTable.name,
      date: racesTable.date,
      endDate: racesTable.endDate,
      kind: racesTable.kind,
      sport: racesTable.sport,
      cancelledAt: racesTable.cancelledAt,
      createdAt: racesTable.createdAt,
      updatedAt: racesTable.updatedAt,
    })
    .from(racesTable)
    .where(and(eq(racesTable.userId, userId), inArray(racesTable.kind, ["rennserie", "wettkampf"])));
  if (!rows.some((r) => r.kind === "rennserie")) return [];
  return rennserienAusZeilen(rows).map((s) => ({ id: s.id, name: s.name, von: s.von, bis: s.bis, geaendertAm: s.geaendertAm }));
}

/**
 * Eckdaten und Suchvermerk am Wettkampf setzen (lib/streckenSuche.ts).
 * Ersetzt das ganze Feld — der Aufrufer hat den Stand gelesen und fuehrt ihn
 * zusammen. null loescht.
 */
export async function setRaceEckdaten(userId: string, id: string, eckdaten: WettkampfEckdaten | null): Promise<boolean> {
  const r = await db
    .update(racesTable)
    .set({ eckdaten })
    .where(and(eq(racesTable.userId, userId), eq(racesTable.id, id)))
    .returning({ id: racesTable.id });
  return r.length > 0;
}

/**
 * Die Streckensuche fuer diesen Wettkampf reservieren — atomar.
 *
 * Ein bedingtes UPDATE setzt `eckdaten.suche = laeuft`; nur wer es setzen
 * konnte, sucht. Dieselbe Machart wie beanspruchePlanNeuplanung: zwei
 * Anstoesse (Anlegen und Athleten-Takt, oder zwei Kalender-Abgleiche) laufen
 * sonst beide und zahlen doppelt.
 *
 * Ohne `zuruf` nur, wenn noch nie gesucht wurde — oder ein Lauf haengt, oder
 * ein technischer Fehler lange genug her ist. Mit `zuruf` (der Athlet fragt
 * ausdruecklich) immer, ausser es laeuft gerade einer.
 */
export async function beansprucheStreckensuche(userId: string, id: string, zuruf = false): Promise<boolean> {
  const jetzt = new Date();
  const haengt = new Date(jetzt.getTime() - STRECKENSUCHE_HAENGT_NACH_MS).toISOString();
  const fehlerAlt = new Date(jetzt.getTime() - STRECKENSUCHE_WIEDER_NACH_FEHLER_MS).toISOString();
  const suche = sql`${racesTable.eckdaten} -> 'suche'`;
  const ergebnis = sql`(${racesTable.eckdaten} -> 'suche' ->> 'ergebnis')`;
  const am = sql`(${racesTable.eckdaten} -> 'suche' ->> 'am')`;
  const laeuftFrisch = sql`(${ergebnis} = 'laeuft' and ${am} > ${haengt})`;
  const bedingung = zuruf
    ? sql`not coalesce(${laeuftFrisch}, false)`
    : sql`(${suche} is null
        or (${ergebnis} = 'laeuft' and ${am} <= ${haengt})
        or (${ergebnis} = 'fehler' and ${am} <= ${fehlerAlt}))`;
  const vermerk = JSON.stringify({ am: jetzt.toISOString(), ergebnis: "laeuft", hinweis: null });
  const r = await db
    .update(racesTable)
    .set({ eckdaten: sql`jsonb_set(coalesce(${racesTable.eckdaten}, '{}'::jsonb), '{suche}', ${vermerk}::jsonb, true)` })
    .where(and(eq(racesTable.userId, userId), eq(racesTable.id, id), bedingung))
    .returning({ id: racesTable.id });
  return r.length > 0;
}

/**
 * R-60/R-65: Resultat, Zeitbudget oder Renntaktik am Wettkampf setzen, dazu der
 * Renntag (R-155) — je Teil, die anderen bleiben stehen. Ein Teil wird mit null geloescht.
 */
export async function setRaceDaten(
  userId: string,
  id: string,
  patch: { [K in keyof WettkampfDaten]?: WettkampfDaten[K] | null },
): Promise<boolean> {
  const [alt] = await db
    .select({ daten: racesTable.wettkampfDaten })
    .from(racesTable)
    .where(and(eq(racesTable.userId, userId), eq(racesTable.id, id)))
    .limit(1);
  if (!alt) return false;
  const neu: WettkampfDaten = { ...(alt.daten ?? {}) };
  for (const k of Object.keys(patch) as (keyof WettkampfDaten)[]) {
    const v = patch[k];
    if (v === undefined) continue;
    if (v === null) delete neu[k];
    else (neu as Record<string, unknown>)[k] = v;
  }
  const leer = !neu.resultat && !neu.zeitbudget && !neu.taktik && !neu.renntag;
  const result = await db
    .update(racesTable)
    .set({ wettkampfDaten: leer ? null : neu })
    .where(and(eq(racesTable.userId, userId), eq(racesTable.id, id)))
    .returning({ id: racesTable.id });
  return result.length > 0;
}

/**
 * Die ABGESAGTEN Termine eines Zeitfensters — bewusst eine eigene, schmale
 * Abfrage statt getRages-mit-Option samt Nachfiltern.
 *
 * Der Coach braucht sie, damit er nicht ins Leere greift: sagt der Athlet
 * "das Spiel am Freitag faellt aus", traegt der Coach es ein — und wuesste
 * zwei Tage spaeter nichts mehr davon, weil abgesagte Termine aus dem
 * normalen Wettkampf-Block herausfallen. Auf "was ist eigentlich mit dem
 * Spiel?" kaeme dann "du hast an dem Tag keinen Wettkampf".
 *
 * Sie steuern nichts — kein Taper, kein Makrozyklus, keine Planung. Sie
 * stehen im Kontext ausschliesslich als Gedaechtnis.
 */
export async function getAbgesagteRaces(
  userId: string,
  von: string,
  bis: string,
): Promise<{ id: string; name: string; date: string; kind: string; cancelNote: string | null }[]> {
  const rows = await db
    .select({
      id: racesTable.id,
      name: racesTable.name,
      date: racesTable.date,
      kind: racesTable.kind,
      cancelNote: racesTable.cancelNote,
    })
    .from(racesTable)
    .where(
      and(
        eq(racesTable.userId, userId),
        isNotNull(racesTable.cancelledAt),
        gte(racesTable.date, von),
        lte(racesTable.date, bis),
      ),
    );
  return rows.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Streckenprofil an einen Wettkampf haengen (13.5/7.3) oder mit null wieder
 * entfernen. Bewusst eine eigene Funktion statt updateRace: das Profil kommt
 * aus einem anderen Weg (Datei-Upload) als Name/Datum/Prioritaet, und es soll
 * nicht versehentlich von einer gewoehnlichen Wettkampf-Aenderung ueberschrieben
 * werden koennen.
 *
 * Zwei Dinge bleiben stehen, auch wenn der Aufrufer sie nicht mitbringt: Garmins
 * Kennung (die naechste Datei soll die Strecke auf der Uhr ersetzen) und die
 * Linie, solange es DIESELBE Datei ist — getRaces liefert das Profil ohne sie,
 * und wer es zurueckschreibt, wuerde sie sonst loeschen.
 */
export async function setRaceCourse(userId: string, id: string, course: Streckenprofil | null): Promise<boolean> {
  const alt = racesTable.course;
  const result = await db
    .update(racesTable)
    .set({
      course: course
        ? sql`jsonb_strip_nulls(jsonb_build_object(
            'garminCourseId', ${alt}->'garminCourseId',
            'spur', case when ${alt}->>'erstelltAm' = ${course.erstelltAm ?? null} then ${alt}->'spur' end
          )) || ${JSON.stringify(course)}::jsonb`
        : null,
    })
    .where(and(eq(racesTable.userId, userId), eq(racesTable.id, id)))
    .returning({ id: racesTable.id });
  return result.length > 0;
}

/** Ein Wettkampf samt der Linie seiner Strecke — nur fuer die Uhr (lib/garminStrecke.ts). */
export async function getRennstrecke(userId: string, id: string) {
  const [row] = await db
    .select({
      id: racesTable.id,
      name: racesTable.name,
      date: racesTable.date,
      sport: racesTable.sport,
      eckdaten: racesTable.eckdaten,
      course: racesTable.course,
    })
    .from(racesTable)
    .where(and(eq(racesTable.userId, userId), eq(racesTable.id, id)))
    .limit(1);
  return row ?? null;
}

/**
 * Die Linie an einem Profil von vor dem 23.12.2026 nachtragen. Nur, solange noch
 * dieselbe Datei hinterlegt ist — sonst haengte die alte Linie an der neuen
 * Strecke.
 */
export async function setRennSpur(userId: string, id: string, erstelltAm: string, spur: Streckenspur): Promise<void> {
  await db
    .update(racesTable)
    .set({ course: sql`jsonb_set(${racesTable.course}, '{spur}', ${JSON.stringify(spur)}::jsonb)` })
    .where(and(eq(racesTable.userId, userId), eq(racesTable.id, id), sql`${racesTable.course}->>'erstelltAm' = ${erstelltAm}`));
}

/** Garmins Kennung der angelegten Strecke am Wettkampf merken (lib/garminStrecke.ts). */
export async function setRennGarminCourseId(userId: string, id: string, courseId: string): Promise<void> {
  await db
    .update(racesTable)
    .set({ course: sql`jsonb_set(${racesTable.course}, '{garminCourseId}', to_jsonb(${courseId}::text))` })
    .where(and(eq(racesTable.userId, userId), eq(racesTable.id, id), sql`jsonb_typeof(${racesTable.course}) = 'object'`));
}

export async function addRace(userId: string, race: Omit<Race, "id">): Promise<string> {
  const [row] = await db.insert(racesTable).values({ userId, ...race }).returning({ id: racesTable.id });
  return row.id;
}

/**
 * Wettkaempfe aus einem als Wettkampfquelle eingestuften Kalender uebernehmen.
 *
 * Der Nutzer hat ein .ics-Abo fuer seine Fussballmatches und wollte, dass
 * dessen Termine "direkt in die Planung mit einfliessen". Genau das passiert
 * hier — ohne Rueckfrage, weil die A/B/C-Vorgabe am Kalender haengt und damit
 * nichts mehr offen ist.
 *
 * DREI REGELN, die den Unterschied zwischen nuetzlich und aergerlich machen:
 *
 * 1. NUR ZUKUNFT. Ein vergangener Wettkampf ist Historie und wird nicht mehr
 *    angefasst — auch dann nicht, wenn der Verein den Termin nachtraeglich
 *    aus dem Kalender nimmt.
 * 2. EIGENE AENDERUNGEN UEBERLEBEN. Stuft der Athlet einen Match auf A hoch
 *    oder ergaenzt eine Notiz, bleibt das beim naechsten Abgleich stehen.
 *    Aktualisiert werden nur Name und Datum — das ist, was der Verein
 *    tatsaechlich aendert (Spielverlegung).
 * 3. VERSCHWINDET DER TERMIN, VERSCHWINDET DER WETTKAMPF. Ein abgesagtes
 *    Spiel darf keinen Taper ausloesen. Geloescht wird ausschliesslich, was
 *    aus DIESEM Kalender stammt und im abgeglichenen Fenster liegt.
 * 4. VORHANDENES WIRD UEBERNOMMEN, NICHT VERDOPPELT. Beschreibt eine Zeile
 *    ohne Kalender-Herkunft dieselbe Veranstaltung (gleiches Datum, gleicher
 *    normalisierter Name), bekommt SIE die Herkunft — statt daneben eine
 *    zweite anzulegen.
 *
 * ── WARUM REGEL 4 NOETIG WURDE (gemessen, 14.08.2026) ───────────────────────
 * In Produktion standen 14 Fussballmatches DOPPELT: je einmal aus diesem
 * Import und einmal vom Coach ueber manage_races eingetragen. Der Abgleich
 * oben sieht ausschliesslich Zeilen mit sourceCalendarId = diesem Kalender —
 * eine vorhandene Zeile mit gleichem Datum und Namen ist fuer ihn strukturell
 * unsichtbar, und races_source_event_unique greift nicht, weil NULLs in
 * Postgres als verschieden gelten (db/schema.ts).
 *
 * Der Weg ist WIEDERHOLBAR, nicht einmalig: setCalendarAccess koppelt beim
 * Ausschalten der Einstufung nur ab (sourceCalendarId = NULL, bewusst, damit
 * ein Schalter keine Daten loescht). Ohne Regel 4 verdoppelt also jedes
 * Aus-und-wieder-Ein den Bestand erneut.
 */
export async function uebernehmeKalenderWettkaempfe(
  userId: string,
  calendarId: string,
  vorgabe: { priority: string; sport: string },
  termine: { externalId: string; name: string; date: string; endDate: string | null }[],
  fenster: { von: string; bis: string },
): Promise<{
  neu: number;
  aktualisiert: number;
  entfernt: number;
  uebernommen: number;
  abgekoppelt: number;
  /**
   * Wieviele der Aenderungen den PLAN betreffen — Teilmenge der Zaehler oben.
   *
   * Die uebrigen sind Buchfuehrung fuer die Anzeige und taugen nicht als
   * Ausloeser: `uebernommen` stempelt nur die Herkunft auf eine Bestandszeile
   * ("STRIKT ADDITIV ... kann per Konstruktion nichts zerstoeren"),
   * `abgekoppelt` nimmt sie wieder weg, und `aktualisiert` zaehlt auch eine
   * reine Namenskorrektur mit — obwohl der Code direkt daneben genau die
   * ausschliessen will ("der Abruf laeuft mehrmals taeglich, und ein
   * Neuaufbau kostet 0.12 $").
   *
   * Genau dieser Widerspruch stand in lib/calendar/sync.ts: dort loeste die
   * SUMME aller fuenf Zaehler eine Neuplanung aus.
   */
  planWirksam: number;
  /** Regel 3 ausgesetzt, weil der Abruf gar keine Termine geliefert hat. */
  loeschenAusgesetzt: boolean;
}> {
  const kuenftig = termine.filter((t) => t.date >= fenster.von && t.date <= fenster.bis);
  const vorhanden = await db
    .select(RENN_SPALTEN)
    .from(racesTable)
    .where(and(eq(racesTable.userId, userId), eq(racesTable.sourceCalendarId, calendarId)));
  const nachId = new Map(vorhanden.filter((r) => r.sourceEventId).map((r) => [r.sourceEventId!, r]));

  // Kandidaten fuer Regel 4. Drei harte Bedingungen:
  //  - OHNE Herkunft: die Zeile eines ANDEREN Wettkampfkalenders duerfen wir
  //    nie wegnehmen, sonst reissen sich zwei Kalender dieselbe Zeile bei
  //    jedem Abruf gegenseitig weg und loeschen sie abwechselnd.
  //  - kind = "wettkampf": ein Trainingslager (18) ist ein Zeitraum, kein
  //    Termin, und darf nicht in einen Match umgedeutet werden.
  //  - im Fenster: Regel 1, Vergangenes wird nie angefasst.
  const adoptierbar = await db
    .select(RENN_SPALTEN)
    .from(racesTable)
    .where(
      and(
        eq(racesTable.userId, userId),
        isNull(racesTable.sourceCalendarId),
        eq(racesTable.kind, "wettkampf"),
        gte(racesTable.date, fenster.von),
        lte(racesTable.date, fenster.bis),
      ),
    );
  // Nach Schluessel gruppiert. Innerhalb einer Gruppe gewinnt die Zeile, in
  // der am meisten Arbeit steckt — sie ueberlebt und wird ab jetzt gepflegt.
  // Ohne feste Reihenfolge entscheidet die undefinierte Zeilenreihenfolge von
  // Postgres, und zwei Abrufe uebernehmen verschiedene Zeilen.
  const investiert = (r: (typeof adoptierbar)[number]) =>
    // Renn-Daten (Resultat, Zeitbudget, Taktik) sind die teuerste Handarbeit
    // an einem Wettkampf — sie wiegen mehr als das Streckenprofil.
    (r.wettkampfDaten ? 16 : 0) + (r.course ? 8 : 0) + (r.note ? 4 : 0) + (r.vorbereitung ? 2 : 0);
  const topf = new Map<string, typeof adoptierbar>();
  for (const r of adoptierbar) {
    const k = wettkampfSchluessel(r.date, r.name);
    const b = topf.get(k) ?? [];
    b.push(r);
    topf.set(k, b);
  }
  for (const b of topf.values()) b.sort((a, z) => investiert(z) - investiert(a) || a.id.localeCompare(z.id));

  let neu = 0;
  let aktualisiert = 0;
  let uebernommen = 0;
  // Wieviele Aenderungen den PLAN betreffen — eine Teilmenge der Zaehler
  // daneben. Siehe die Begruendung am Rueckgabetyp.
  let planWirksam = 0;
  for (const t of kuenftig) {
    const alt = nachId.get(t.externalId);
    if (!alt) {
      // Aus dem Topf ENTNEHMEN (shift), nicht nur lesen: sonst uebernehmen
      // zwei Termine mit gleichem Schluessel dieselbe Zeile, und der zweite
      // Schreibvorgang verletzt races_source_event_unique.
      const ziel = topf.get(wettkampfSchluessel(t.date, t.name))?.shift();
      if (ziel) {
        // Bedingtes UPDATE statt blindem Schreiben: lib/calendar/sync.ts faehrt
        // die Kalender eines Anbieters in Promise.all. Zwei Wettkampfkalender
        // lesen ihre Kandidatenliste, BEVOR einer schreibt — beide saehen
        // dieselbe Zeile als frei. Die Bedingung im WHERE macht daraus ein
        // Vergleichen-und-Setzen: wer verliert, bekommt 0 Zeilen zurueck und
        // legt unten regulaer eine eigene an.
        const gewonnen = await db
          .update(racesTable)
          .set({
            name: t.name,
            date: t.date,
            // NIE ein gepflegtes Enddatum mit null ueberschreiben: ein
            // mehrtaegiges Turnier, das im Feed eintaegig steht, verlaere
            // sonst seinen Zeitraum. Der Feed darf ergaenzen, nicht loeschen.
            endDate: t.endDate ?? ziel.endDate,
            sourceCalendarId: calendarId,
            sourceEventId: t.externalId,
          })
          .where(and(eq(racesTable.id, ziel.id), isNull(racesTable.sourceCalendarId)))
          .returning({ id: racesTable.id });
        if (gewonnen.length > 0) {
          // STRIKT ADDITIV: nur Herkunft, Name, Datum, Enddatum. NIE priority
          // (bewusst hochgestuft), NIE sport (der Wert auf der Bestandszeile
          // ist mindestens so gut wie unserer), NIE note/course/vorbereitung.
          // Die Uebernahme kann damit per Konstruktion nichts zerstoeren.
          uebernommen++;
          continue;
        }
      }
      await db.insert(racesTable).values({
        userId,
        name: t.name,
        date: t.date,
        endDate: t.endDate,
        priority: vorgabe.priority,
        sport: vorgabe.sport,
        kind: "wettkampf",
        sourceCalendarId: calendarId,
        sourceEventId: t.externalId,
      });
      neu++;
      continue;
    }
    // Regel 2: nur Name und Datum, nie Prioritaet/Notiz/Vorbereitung/Strecke.
    if (alt.name !== t.name || alt.date !== t.date || (alt.endDate ?? null) !== t.endDate) {
      // Ein VERSCHOBENER Termin ist der Fall, fuer den der Ausloeser gebaut
      // wurde — der Verein verlegt das Spiel, und Aufbau wie Taper muessen
      // auf das neue Datum zeigen. Eine reine Namenskorrektur im Feed darf
      // dagegen keine Neuplanung ausloesen: der Abruf laeuft mehrmals
      // taeglich, und ein Neuaufbau kostet 0.12 $.
      const verschoben = alt.date !== t.date || (alt.endDate ?? null) !== t.endDate;
      // EINE VERSCHIEBUNG HEBT DIE ABSAGE AUF. Ein abgesagtes Spiel, das der
      // Verein neu ansetzt, findet statt — bliebe die Absage stehen, waere der
      // Termin dauerhaft als abgesagt markiert und fiele aus Taper und Planung,
      // obwohl er im Kalender wieder steht. Eine reine Namenskorrektur laesst
      // sie unberuehrt.
      await db
        .update(racesTable)
        .set({
          name: t.name,
          date: t.date,
          endDate: t.endDate,
          ...(verschoben ? { updatedAt: new Date(), cancelledAt: null, cancelNote: null } : {}),
        })
        .where(eq(racesTable.id, alt.id));
      aktualisiert++;
      // Nur eine VERSCHIEBUNG betrifft den Plan; eine Namenskorrektur
      // nicht — genau das sagt der Kommentar zwei Zeilen darueber schon.
      if (verschoben) planWirksam++;
    }
  }

  // REGEL 3 MIT ZWEI RIEGELN.
  //
  // (a) LEERER ABRUF LOESCHT NICHTS. Ein gueltiges VCALENDAR ohne einen
  //     einzigen Termin ist kein Fehler und wirft nirgends — Saisonwechsel,
  //     Vereins-Reset, Feed-Umstellung. Ohne diesen Riegel wuerde ein einziger
  //     solcher Abruf den gesamten Wettkampfkalender des Athleten loeschen,
  //     samt Taper-Wirkung. Solange die Sicherheitskopie (die manuelle
  //     Zweitzeile) existierte, fiel das nicht auf; nach Regel 4 gibt es sie
  //     nicht mehr.
  // (b) EINE STRECKE WIRD NIE GELOESCHT. races.course haelt das abgeleitete
  //     Profil, die GPX-Datei selbst wird nirgends gespeichert (13.5) — ein
  //     Loeschen waere endgueltig. Solche Zeilen werden nur abgekoppelt und
  //     bleiben als von Hand gepflegter Wettkampf stehen.
  //     Bewusst NUR course: note und Vorbereitungstyp sind in Sekunden neu
  //     getippt, und eine dauerhaft stehende Zeile treibt einen Taper fuer
  //     einen Termin, den es nicht mehr gibt.
  const loeschenAusgesetzt = kuenftig.length === 0;
  const nochDa = new Set(kuenftig.map((t) => t.externalId));
  const weg = loeschenAusgesetzt
    ? []
    : vorhanden.filter(
        (r) => r.date >= fenster.von && r.date <= fenster.bis && (!r.sourceEventId || !nochDa.has(r.sourceEventId)),
      );
  let abgekoppelt = 0;
  let entfernt = 0;
  for (const r of weg) {
    // (b) gilt genauso fuer Renn-Daten: ein erfasstes Resultat samt
    //     Zeitbudget ist nirgends sonst gespeichert.
    if (r.course || r.wettkampfDaten) {
      await db
        .update(racesTable)
        .set({ sourceCalendarId: null, sourceEventId: null })
        .where(eq(racesTable.id, r.id));
      abgekoppelt++;
      continue;
    }
    await db.delete(racesTable).where(eq(racesTable.id, r.id));
    entfernt++;
    planWirksam++;
  }

  return { neu, aktualisiert, entfernt, uebernommen, abgekoppelt, planWirksam, loeschenAusgesetzt };
}

/** Ohne `course`: die Strecke schreibt nur setRaceCourse, sonst ginge ihre Linie verloren. */
export async function updateRace(userId: string, id: string, patch: Partial<Omit<Race, "id" | "course">>): Promise<boolean> {
  // ── UND HAT SICH DER WERT AUCH GEAENDERT? ────────────────────────────────
  //
  // `rennAenderungBetrifftPlan` prueft nur, ob ein Feld ANGEGEBEN wurde. Ein
  // "setz Prio B" auf eine Zeile, die schon B ist, setzte damit `updatedAt` —
  // und das treibt planRefreshNeed ("Ein neuer oder verschobener Wettkampf"),
  // also einen vollen Neuaufbau fuer 0.12 bis 0.19 USD.
  //
  // Dieselbe Klasse wie in updateAthleteProfile weiter oben, und dort ist sie
  // aus demselben Grund schon behoben. Die Leseabfrage kostet weniger als ein
  // ueberfluessiger Neuaufbau.
  let planRelevant = false;
  if (rennAenderungBetrifftPlan(patch)) {
    const [alt] = await db
      .select({
        date: racesTable.date,
        endDate: racesTable.endDate,
        priority: racesTable.priority,
        kind: racesTable.kind,
        sport: racesTable.sport,
        vorbereitung: racesTable.vorbereitung,
      })
      .from(racesTable)
      .where(and(eq(racesTable.userId, userId), eq(racesTable.id, id)))
      .limit(1);
    // Ohne Zeile gilt jede Angabe als Aenderung — der Schreibvorgang darunter
    // findet dann ohnehin nichts und meldet false.
    const a = alt as Record<string, unknown> | undefined;
    planRelevant =
      !a ||
      PLANRELEVANTE_RENNFELDER.some(
        (f) => f in patch && vergleichswert((patch as Record<string, unknown>)[f]) !== vergleichswert(a[f]),
      );
  }
  const result = await db
    .update(racesTable)
    // updatedAt nur bei plan-relevanten Feldern: sonst wuerde eine korrigierte
    // Schreibweise im Namen denselben teuren Neuaufbau ausloesen wie ein um
    // drei Wochen verschobener A-Wettkampf.
    .set(planRelevant ? { ...patch, updatedAt: new Date() } : patch)
    .where(and(eq(racesTable.userId, userId), eq(racesTable.id, id)))
    .returning({ id: racesTable.id });
  return result.length > 0;
}

/**
 * Einen Wettkampf absagen oder die Absage zuruecknehmen.
 *
 * EIGENE FUNKTION statt eines Felds in updateRace: die Absage ist die einzige
 * Aenderung, die einen Termin aus Taper, Makrozyklus und Planung nimmt, ohne
 * ihn zu loeschen. Sie soll deshalb absichtlich aufgerufen werden und nicht
 * als Beifang einer gewoehnlichen Namenskorrektur mitlaufen — dasselbe
 * Argument wie bei setRaceCourse eine Ebene hoeher.
 *
 * updatedAt wird IMMER mitgesetzt: der Termin verschwindet aus der Planung
 * bzw. kommt zurueck, und genau das ist der Fall, fuer den planRefreshNeed
 * gebaut wurde (ein Taper, der auf ein abgesagtes Spiel hinlaeuft, ist nicht
 * nur alt, sondern falsch).
 */
export async function setRaceCancelled(
  userId: string,
  id: string,
  abgesagt: boolean,
  grund?: string | null,
): Promise<boolean> {
  const result = await db
    .update(racesTable)
    .set(
      abgesagt
        ? { cancelledAt: new Date(), cancelNote: grund?.trim() || null, updatedAt: new Date() }
        : { cancelledAt: null, cancelNote: null, updatedAt: new Date() },
    )
    .where(and(eq(racesTable.userId, userId), eq(racesTable.id, id)))
    .returning({ id: racesTable.id });
  return result.length > 0;
}

export async function deleteRace(userId: string, id: string): Promise<boolean> {
  const result = await db
    .delete(racesTable)
    .where(and(eq(racesTable.userId, userId), eq(racesTable.id, id)))
    .returning({ id: racesTable.id });
  return result.length > 0;
}

/**
 * Sortiert innerhalb eines Tages nach Tagesabschnitt (8.4: morgens vor
 * ganztags vor abends).
 *
 * Als CASE statt als Text-Sortierung: alphabetisch wäre die Reihenfolge
 * ("am", "ganztags", "pm") zwar zufällig richtig, aber nur so lange niemand
 * einen Wert umbenennt. Die Rangfolge kommt aus WORKOUT_SLOTS (db/schema.ts)
 * — eine Quelle für Werte UND Reihenfolge, wie bei der Quellen-Priorität.
 */
const slotSortSql = sql`case
  when ${plannedWorkouts.slot} = 'am' then 0
  when ${plannedWorkouts.slot} = 'pm' then 2
  else 1 end`;

export async function getPlannedWorkouts(userId: string) {
  // Innerhalb eines Tages nach Slot sortiert (8.4: morgens vor abends). Die
  // Datenbank kennt die Reihenfolge nicht als Text, deshalb ueber CASE —
  // sonst waere die Reihenfolge zweier Einheiten desselben Tages die
  // Einfuegereihenfolge, also zufaellig.
  return db
    .select()
    .from(plannedWorkouts)
    .where(eq(plannedWorkouts.userId, userId))
    .orderBy(plannedWorkouts.date, slotSortSql);
}

/** Der Stand ab einem Tag, nur was das Aenderungsprotokoll vergleicht (lib/planProtokoll.ts). Kein Anzeige-Pfad. */
export async function getPlanStandAb(userId: string, ab: string) {
  return db
    .select({
      id: plannedWorkouts.id,
      date: plannedWorkouts.date,
      slot: plannedWorkouts.slot,
      title: plannedWorkouts.title,
      detail: plannedWorkouts.detail,
      sessionTyp: plannedWorkouts.sessionTyp,
      durationMin: plannedWorkouts.durationMin,
      arbeitMin: plannedWorkouts.arbeitMin,
      startTime: plannedWorkouts.startTime,
      herkunft: plannedWorkouts.herkunft,
    })
    .from(plannedWorkouts)
    .where(and(eq(plannedWorkouts.userId, userId), gte(plannedWorkouts.date, ab)))
    .orderBy(plannedWorkouts.date, slotSortSql);
}

/** Mehrere geplante Einheiten auf einmal — fuer den Push auf ein Ziel. */
export async function getPlannedWorkoutsByIds(userId: string, ids: string[]) {
  if (ids.length === 0) return [];
  return db
    .select()
    .from(plannedWorkouts)
    .where(and(eq(plannedWorkouts.userId, userId), inArray(plannedWorkouts.id, ids)));
}

/**
 * Eine Planzeile NUR ueber ihre id — ohne userId.
 *
 * Fuer den Uhr-Pfad (lib/uhr/pushAufgegeben.ts): der Push kennt die Zeile nur
 * ueber ihre id (PushZeile in lib/garminWorkouts.ts traegt keinen Athleten),
 * und die Meldung braucht den Athleten AUS der Zeile. Kein Anzeige-Pfad —
 * wer daraus etwas anzeigt, nimmt ladePlanSicht.
 */
export async function getPlannedWorkoutNurNachId(id: string) {
  const [row] = await db.select().from(plannedWorkouts).where(eq(plannedWorkouts.id, id)).limit(1);
  return row;
}

export async function getPlannedWorkoutById(userId: string, id: string) {
  const [row] = await db
    .select()
    .from(plannedWorkouts)
    .where(and(eq(plannedWorkouts.userId, userId), eq(plannedWorkouts.id, id)))
    .limit(1);
  return row;
}

/**
 * Findet die Planzeile zu einer GARMIN-Workout-ID — oder nichts.
 *
 * Gebraucht beim gezielten Loeschen in Garmin (lib/watchPushTool.ts,
 * remove_by_id): stammt das Workout aus unserem Plan, muss die Zeile mit
 * aufgeraeumt werden, sonst zeigt /plan weiter "auf der Uhr" fuer etwas, das
 * dort nicht mehr liegt. Bei einer Altlast gibt es keine Zeile — dann null,
 * und geloescht wird trotzdem.
 */
export async function findePlannedWorkoutByGarminId(userId: string, garminWorkoutId: string) {
  const [row] = await db
    .select()
    .from(plannedWorkouts)
    .where(and(eq(plannedWorkouts.userId, userId), eq(plannedWorkouts.garminWorkoutId, garminWorkoutId)))
    .limit(1);
  return row ?? null;
}

// Für den Coach-Tool-Aufruf (lib/watchPushTool.ts): der Chat kennt nur das
// Datum, keine interne Zeilen-ID.
export async function getPlannedWorkoutByDate(userId: string, date: string, slot?: string) {
  const [row] = await db
    .select()
    .from(plannedWorkouts)
    .where(
      and(
        eq(plannedWorkouts.userId, userId),
        eq(plannedWorkouts.date, date),
        ...(slot ? [eq(plannedWorkouts.slot, slot)] : []),
      ),
    )
    .orderBy(slotSortSql)
    .limit(1);
  return row;
}

/** ALLE Einheiten eines Tages, sortiert (8.4). */
export async function getPlannedWorkoutsByDate(userId: string, date: string) {
  return db
    .select()
    .from(plannedWorkouts)
    .where(and(eq(plannedWorkouts.userId, userId), eq(plannedWorkouts.date, date)))
    .orderBy(slotSortSql);
}

// Ohne Slot wird der GANZE Tag geleert (beide Einheiten) — das ist die
// Bedeutung von "clear" im Edit-Werkzeug. Mit Slot nur die eine.
export async function deletePlannedWorkoutByDate(userId: string, date: string, slot?: string) {
  await imPlanProtokoll(userId, OHNE_VORGANG("Einheit gestrichen"), () =>
    db
      .delete(plannedWorkouts)
      .where(
        and(
          eq(plannedWorkouts.userId, userId),
          eq(plannedWorkouts.date, date),
          ...(slot ? [eq(plannedWorkouts.slot, slot)] : []),
        ),
      ),
  );
}

/** Genau diese Zeilen streichen — nach Tag und Tageshaelfte ginge eine doppelte Nachbarzeile mit. */
export async function deletePlannedWorkoutsById(userId: string, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  await imPlanProtokoll(userId, OHNE_VORGANG("Einheit gestrichen"), () =>
    db.delete(plannedWorkouts).where(and(eq(plannedWorkouts.userId, userId), inArray(plannedWorkouts.id, [...ids]))),
  );
}

/**
 * Wer den Plan schreibt, ohne einen Vorgang zu oeffnen (lib/planProtokoll.ts mitPlanProtokoll),
 * steht trotzdem im Protokoll — und der Athlet erfaehrt davon.
 */
const OHNE_VORGANG = (grund: string) => ({ quelle: "planer" as const, grund, melden: true });

// Ausdrückliche Rückmeldung zu einem geplanten Tag ("den Longrun hab ich
// nicht gemacht, war krank"). Überstimmt die Ableitung aus den Aktivitäten
// (lib/plan.ts comparePlanToActual), die nur über das Datum matcht und
// deshalb jede Bewegung an dem Tag als "geplante Einheit gemacht" zählt.
// outcome = null setzt die Rückmeldung wieder zurück auf Ableitung.
// Ohne Slot gilt die Rueckmeldung fuer ALLE Einheiten des Tages — richtig bei
// "war krank", falsch bei "die Morgeneinheit hab ich gemacht, die abends
// nicht". Deshalb ist der Slot optional und nicht erzwungen.
export async function markPlannedWorkoutOutcome(
  userId: string,
  date: string,
  outcome: "erledigt" | "ausgefallen" | "teilweise" | null,
  note: string | null,
  slot?: string,
): Promise<boolean> {
  const rows = await db
    .update(plannedWorkouts)
    .set({ outcome, outcomeNote: note })
    .where(
      and(
        eq(plannedWorkouts.userId, userId),
        eq(plannedWorkouts.date, date),
        ...(slot ? [eq(plannedWorkouts.slot, slot)] : []),
      ),
    )
    .returning({ id: plannedWorkouts.id });
  return rows.length > 0;
}

/**
 * «Heute ausgefallen, hol sie morgen nach»: am neuen Tag steht sie wieder offen da. Mit der alten
 * Rueckmeldung galt sie dort als ausgefallen, und die naechste Aenderung haette sie ueberschrieben.
 */
const OHNE_RUECKMELDUNG = { outcome: null, outcomeNote: null };

/** «Kraft abends», das auf den Vormittag rueckt, heisst danach «Kraft» (lib/planTitel.ts). */
const titelInHaelfte = (slot: string) => {
  const falsch = FALSCHE_TAGESZEIT[slot];
  return falsch ? { title: sql<string>`regexp_replace(${plannedWorkouts.title}, ${falsch}, '', 'gi')` } : {};
};

/**
 * Verschiebt eine BESTEHENDE Einheit — anderes Datum, anderer Tagesabschnitt,
 * andere Uhrzeit — und nimmt alles andere mit.
 *
 * DER GEMELDETE FEHLER (09.09.2026): "ich werde das training auf den abend
 * legen muessen" liess sich nicht eintragen. Es gab dafuer nur 'set', und
 * 'set' ist ein vollstaendiges Ueberschreiben: es verlangt title und detail
 * und wirft alles Nicht-Genannte weg. Der Coach haette die Einheit also
 * komplett neu tippen muessen (Titel, Beschreibung, Dauer, Session-Typ,
 * Uhr-Tauglichkeit, Sportart) — und haette er dabei watchSport vergessen,
 * waere die Einheit von der Uhr geflogen. Er hat es zu Recht gelassen und
 * dem Athleten gesagt, das Werkzeug nehme die Startzeit nicht an.
 *
 * Ein UPDATE statt loeschen-und-neu-anlegen, damit id, Garmin-IDs,
 * watch_status, pinned und note die Verschiebung ueberleben.
 *
 * Die Uhr kennt nur den TAG, keine Uhrzeit: eine Verschiebung innerhalb
 * desselben Tages laesst den Garmin-Termin also unberuehrt. Aendert sich das
 * Datum, ist der Termin am falschen Tag — dann faellt der Status zurueck auf
 * "bereit", die IDs bleiben aber stehen, damit der naechste Push den alten
 * Eintrag abraeumt (lib/garminWorkouts.ts entferneVorherigen). Genau diese
 * Regel verhindert die doppelten Uhr-Eintraege vom 12.08.
 */
export async function verschiebePlannedWorkout(
  userId: string,
  vonDate: string,
  vonSlot: string,
  ziel: { date?: string; slot?: string; startTime?: string | null; vereinbart?: boolean },
): Promise<boolean> {
  const neuesDatum = ziel.date ?? vonDate;
  const neuerSlot = istWorkoutSlot(ziel.slot) ? ziel.slot : vonSlot;
  const datumWechsel = neuesDatum !== vonDate;
  const rows = await imPlanProtokoll(userId, OHNE_VORGANG("Einheit verschoben"), () => db
    .update(plannedWorkouts)
    .set({
      date: neuesDatum,
      slot: neuerSlot,
      ...titelInHaelfte(neuerSlot),
      // Der Wochentag ist eine Anzeige-Spalte und muss dem neuen Datum folgen —
      // sonst steht auf /plan "Mi" ueber einem Sonntag.
      day: weekdayShortZurich(neuesDatum),
      // undefined = Uhrzeit nicht erwaehnt, bleibt stehen. null = ausdruecklich
      // geloescht ("nimm die feste Zeit wieder raus").
      ...(ziel.startTime !== undefined ? { startTime: ziel.startTime } : {}),
      ...(datumWechsel ? { watchStatus: "pending_approval" as const, watchPushError: null, ...OHNE_RUECKMELDUNG } : {}),
      // Eine verschobene Einheit, die der Athlet so wollte, ueberlebt jede Neuplanung.
      ...(ziel.vereinbart ? { pinned: true } : {}),
    })
    .where(
      and(
        eq(plannedWorkouts.userId, userId),
        eq(plannedWorkouts.date, vonDate),
        eq(plannedWorkouts.slot, vonSlot),
      ),
    )
    .returning({ id: plannedWorkouts.id }));
  // Anders als Garmin kennen die Fern-Ziele die Uhrzeit (Intervals traegt sie
  // in `start_date_local`) — dort ist also auch eine neue Startzeit am selben
  // Tag eine Aenderung.
  if (datumWechsel || ziel.startTime !== undefined) {
    for (const r of rows) await markiereZieleVeraltet(r.id, neuesDatum);
  }
  return rows.length > 0;
}

/**
 * Mehrere bestehende Einheiten wechseln ihren Platz, alle oder keine (R-148): der Tausch zweier
 * Tage (lib/planTausch.ts tauschZiele). Der Inhalt bleibt unberuehrt, geaendert werden Datum,
 * Tageshaelfte (ein «abends» im Titel faellt mit) und, nur wenn die Haelfte wechselt, die Uhrzeit.
 * In EINER Transaktion: ein halber Tausch waere ein Tag mit beiden Einheiten und einer ohne. Fehlt
 * eine Zeile inzwischen, wirft es und nichts ist geschrieben. Die Uhr wie beim Verschieben: IDs
 * bleiben, der Status faellt zurueck.
 */
export async function tauschePlannedWorkouts(
  userId: string,
  ziele: readonly { id: string; vonDate: string; date: string; slot: string; startTime?: string | null; vereinbart: boolean }[],
): Promise<void> {
  await imPlanProtokoll(userId, OHNE_VORGANG("Einheiten getauscht"), () => db.transaction(async (tx) => {
    for (const z of ziele) {
      const rows = await tx
        .update(plannedWorkouts)
        .set({
          date: z.date,
          slot: istWorkoutSlot(z.slot) ? z.slot : "ganztags",
          ...titelInHaelfte(z.slot),
          day: weekdayShortZurich(z.date),
          ...(z.startTime !== undefined ? { startTime: z.startTime } : {}),
          ...(z.vereinbart ? { pinned: true } : {}),
          ...(z.date !== z.vonDate
            ? { watchStatus: sql`case when ${plannedWorkouts.watchEligible} then 'pending_approval' else ${plannedWorkouts.watchStatus} end`, watchPushError: null, ...OHNE_RUECKMELDUNG }
            : {}),
        })
        .where(and(eq(plannedWorkouts.userId, userId), eq(plannedWorkouts.id, z.id), eq(plannedWorkouts.date, z.vonDate)))
        .returning({ id: plannedWorkouts.id });
      if (rows.length === 0) throw new Error(`tauschePlannedWorkouts: Einheit ${z.id} steht nicht mehr am ${z.vonDate}`);
    }
  }));
  for (const z of ziele) if (z.date !== z.vonDate || z.startTime !== undefined) await markiereZieleVeraltet(z.id, z.date);
}

// Setzt (erstellt oder überschreibt) die Einheit für EIN Datum — für
// lib/planEditTool.ts: eine direkte, sofortige Einzel-Tag-Schreiboperation,
// im Unterschied zu replacePlannedWorkouts (kompletter Delete-all-then-
// insert für die volle Neuplanung). watchPlan kommt vom Aufrufer mit
// (das Tool-Schema lässt den Coach die Uhr-Struktur direkt mitliefern,
// siehe lib/watchStepSchema.ts) — ohne watchPlan ist die Einheit nicht
// uhr-tauglich (z.B. Ruhetag, Vereinstraining). Die Garmin-IDs eines evtl.
// vorher gepushten Eintrags bleiben stehen: der alte Uhr-Eintrag passt
// inhaltlich nicht mehr, und über sie findet und ersetzt ihn der nächste
// Push, falls der Aufrufer ihn nicht schon entfernt hat (lib/planEditTool.ts).
// Status "pending_approval" heisst: bereit für die Uhr, Push erfolgt über
// push_workout_to_watch oder den Button auf /plan.
export async function setPlannedWorkout(userId: string, date: string, values: PlanWerte): Promise<void> {
  await imPlanProtokoll(userId, OHNE_VORGANG(values.note ?? "Einheit angepasst"), () => schreibeEinheit(userId, date, values));
}

type PlanWerte = {
    day: string;
    title: string;
    detail: string;
    watchPlan?: WatchPlan | null;
    sessionTyp?: string | null;
    /** Tagesabschnitt (8.4). Ohne Angabe "ganztags" — der bisherige Fall. */
    slot?: string | null;
    /** Geplante Dauer in Minuten. */
    durationMin?: number | null;
    /** Echte Arbeitszeit im Zielband (nur hit/schwelle, lib/reiz.ts). */
    arbeitMin?: number | null;
    /**
     * Startzeit in Ortszeit, "HH:MM". null loescht sie, undefined laesst sie
     * stehen — der Unterschied zaehlt: ein Aufruf, der die Uhrzeit gar nicht
     * erwaehnt, darf sie nicht wegwerfen.
     */
    startTime?: string | null;
    /**
     * NUR wenn der Athlet diesen einen Tag ausdruecklich so vereinbart hat.
     *
     * Vorher pinnte JEDER Aufruf. Da edit_planned_workouts seit Session 25 der
     * Standardweg fuer jede Plan-Aenderung ist, war nach ein paar Chat-Runden
     * der ganze Plan eingefroren: an einem echten Konto 17 von 20 Zeilen. Die
     * Neuplanung rechnete korrekt und ihr Ergebnis wurde verworfen.
     *
     * Ein Pin heisst "das hat der Athlet so gewollt", nicht "der Coach hat
     * diesen Tag angefasst". Seit dem 22.12.2026 gilt im CHAT ein gesetzter Tag der
     * naechsten 14 Tage als abgemacht (lib/planEditTool.ts ABGEMACHT_TAGE); alles, was der
     * Code oder eine ungefragte Nachricht schreibt, bleibt ungeschuetzt.
     */
    vereinbart?: boolean;
    /**
     * Eine andere Einheit tritt an die Stelle der Zeile: was zur alten festgehalten war («ausgefallen,
     * keine Zeit»), gilt fuer sie nicht. Bis zum 24.12.2026 stand die neue sofort als ausgefallen da.
     */
    andereEinheit?: boolean;
    /** Er hat selbst eine Kadenz genannt («halt mich bei 90»): seine Zahl bleibt stehen (R-150). */
    kadenzGenannt?: boolean;
    /**
     * Herkunft der Zeile — im Vergleichslauf am 18.08. gemerkt, dass sie
     * fehlte: rollend erzeugte Tage waren von den urspruenglichen nicht zu
     * unterscheiden, weder im Vergleich noch im Betrieb.
     */
    note?: string | null;
};

async function schreibeEinheit(userId: string, date: string, values: PlanWerte): Promise<void> {
  const { detail: mitgeschickt, durationMin: genannteDauer } = values;
  values = planTexteIntern((await nachSeinenVorgaben(userId, [values]))[0]);
  const pinned = values.vereinbart === true;
  const slot = istWorkoutSlot(values.slot) ? values.slot : "ganztags";
  const watchPlan = values.watchPlan ?? null;
  // PRO SLOT suchen, nicht pro Tag: sonst ueberschriebe das Setzen der
  // Abendeinheit die Morgeneinheit desselben Tages (8.4).
  let existing = await getPlannedWorkoutByDate(userId, date, slot);
  // ── EINE GANZTAGS-ZEILE LEGT SICH NIE NEBEN EINE AM/PM-ZEILE ────────────
  //
  // "ganztags" ist der Aufrufer, der den Tagesabschnitt nicht kennt (frueher der
  // rollende Planer, dessen Antwortschema keinen Slot hatte) — es heisst "die
  // Einheit des Tages", nicht "eine dritte Einheit". Gibt es die schon als
  // am oder pm, wird SIE fortgeschrieben und behaelt ihren Slot.
  //
  // Belegt am 21.09.2026 an einem echten Konto: 26.09. "am" (vereinbart,
  // auf der Uhr) UND "ganztags" (rollend ergaenzt) — zwei Zeilen, die die
  // 8.4-Invariante brechen (ein Tag hat EINE Einheit oder ein am/pm-Paar).
  // Der Slot-Vergleich fand die am-Zeile nicht und legte daneben ein.
  //
  // Bei einem Paar trifft es die fruehere (am): planEditTool 'set' raeumt ein
  // Paar vorher selbst ab, wenn ein Ganztag gemeint ist — hier landet nur, wer
  // das nicht getan hat, und fuer den ist "die erste Einheit fortschreiben"
  // besser als eine dritte Zeile.
  if (!existing && slot === "ganztags") {
    existing = (await getPlannedWorkoutsByDate(userId, date))[0];
  }
  if (existing) {
    // ── DIE IDs NUR LOESCHEN, WENN GARMIN DIE LOESCHUNG BESTAETIGT HAT ─────
    //
    // Vorher standen hier hart `garminWorkoutId: null, garminScheduleId:
    // null`. Der Aufrufer (lib/planEditTool.ts) versucht davor zwar, den
    // Uhr-Eintrag zu entfernen — aber best effort: bei abgelaufener Sitzung,
    // Rate-Limit oder Netzfehler scheitert das still. Danach war der Griff auf
    // das Garmin-Workout weg, waehrend es auf der Uhr WEITER stand. Der
    // naechste Push legte ein zweites daneben — genau der gemeldete Fall
    // "Trainings sind doppelt zu sehen".
    //
    // Jetzt bleiben die IDs stehen. Loeschen tut sie ausschliesslich
    // removeWorkoutFromWatch nach bestaetigtem Erfolg; und der naechste Push
    // raeumt einen uebriggebliebenen Eintrag von sich aus weg
    // (lib/garminWorkouts.ts entferneVorherigen).
    const restIds = existing.garminWorkoutId || existing.garminScheduleId;
    await db
      .update(plannedWorkouts)
      .set({
        day: values.day,
        title: values.title,
        // Wer nur die Dauer aendert, aendert die Beschreibung nicht mit (R-148): dieselbe bleibt Wort fuer Wort.
        // Ausser die Dauer war falsch: dann geht die falsche Zahl im Text mit.
        detail: existing.detail === mitgeschickt && values.durationMin === genannteDauer ? mitgeschickt : values.detail,
        // Der Slot der ZEILE, nicht der Anfrage: beim Ganztags-Rueckfall oben
        // bleibt die Morgeneinheit eine Morgeneinheit.
        slot: existing.slot,
        sessionTyp: values.sessionTyp ?? null,
        durationMin: ganzeZahl(values.durationMin) ?? null,
        arbeitMin: values.arbeitMin ?? null,
        // undefined = nicht erwaehnt, also stehen lassen.
        ...(values.startTime === undefined ? {} : { startTime: values.startTime }),
        // Herkunft mitziehen: /plan zeigt sie als "Eigener Phasenplan aus …".
        // Ohne diese Zeile behielt eine im Chat geaenderte Einheit die
        // Herkunft der urspruenglichen Neuplanung — die Anzeige behauptete
        // also weiterhin ein Dokument als Quelle, obwohl der Inhalt inzwischen
        // aus dem Gespraech stammt.
        note: "vom Coach direkt angepasst",
        // ── AUS SAAT WIRD ENTSCHEIDUNG ────────────────────────────────────
        //
        // Wer diese Funktion aufruft, hat den Tag bewusst gesetzt. Bliebe die
        // Zeile als "standard" stehen, haette das zwei Folgen, die beide der
        // Athlet zu spueren bekommt: der Plan gaelte weiter als blosser
        // Rhythmus (isCustom bleibt false), und der naechste Sportart- oder
        // Skelettwechsel wuerde die Aenderung als veraltete Saat wegwerfen.
        herkunft: "coach",
        // Uhr-tauglich schon dann, wenn die Sportart feststeht — die
        // Schrittfolge darf leer sein und entsteht beim Push.
        watchEligible: watchPlan != null,
        watchPlan,
        watchStatus: watchPlan != null
          ? "pending_approval"
          : // Nicht mehr uhr-tauglich, aber der alte Eintrag haengt noch auf
            // der Uhr: ehrlich "pushed" lassen, damit /plan den Knopf "Von der
            // Uhr entfernen" zeigt, statt so zu tun, als waere dort nichts.
            restIds ? "pushed" : "none",
        // Die Garmin-IDs stehen hier absichtlich NICHT: aus `existing`
        // zurueckgeschrieben, ueberschriebe ein alter Stand die Kennungen, die
        // ein gleichzeitig laufender Uhr-Push gerade gespeichert hat.
        watchPushError: null,
        // Eine im Chat vereinbarte Aenderung ist ein neuer Sachverhalt und
        // verdient die vollen Versuche. Ohne diesen Reset blieb der Zaehler
        // einer frueher gescheiterten Einheit stehen, und nach fuenf alten
        // Fehlversuchen erreichte auch die NEUE Einheit die Uhr nie wieder.
        watchPushAttempts: 0,
        // Ein bestehender Pin bleibt: eine frueher getroffene Vereinbarung
        // wird durch eine Routine-Aenderung nicht aufgehoben.
        ...(values.note !== undefined ? { note: values.note } : {}),
        ...(pinned ? { pinned: true } : {}),
        ...(values.andereEinheit ? OHNE_RUECKMELDUNG : {}),
      })
      .where(eq(plannedWorkouts.id, existing.id));
    // Dieselbe Regel fuer die Fern-Ziele wie oben fuer Garmin: die neue
    // Fassung muss hin, und eine Einheit, die auf kein Geraet mehr gehoert
    // (Ruhetag, fester Termin), muss dort weg.
    if (watchPlan != null) await markiereZieleVeraltet(existing.id);
    else await verwaiseZiele(existing.id);
  } else {
    const watchFields = {
      watchEligible: watchPlan != null,
      watchPlan,
      watchStatus: watchPlan != null ? "pending_approval" : "none",
      garminWorkoutId: null,
      garminScheduleId: null,
      watchPushError: null,
    };
    await db.insert(plannedWorkouts).values({
      userId,
      date,
      day: values.day,
      title: values.title,
      detail: values.detail,
      slot,
      sessionTyp: values.sessionTyp ?? null,
      durationMin: ganzeZahl(values.durationMin) ?? null,
      arbeitMin: values.arbeitMin ?? null,
      startTime: values.startTime ?? null,
      // Vorgabe bleibt der bisherige Text — nur wer eine eigene Herkunft
      // mitgibt (etwa das Kraft-Netz), ueberschreibt sie.
      note: values.note ?? "vom Coach direkt angepasst",
      pinned,
      ...watchFields,
    });
  }
}

// Ersetzt den Plan AB einem Stichtag (normalerweise heute). Vergangene Tage
// bleiben bewusst stehen: sie sind die einzige Aufzeichnung dessen, was der
// Coach eigentlich vorgesehen hatte. Vorher loeschte jede Neuplanung den
// gesamten Verlauf, wodurch ein Soll-Ist-Vergleich unmoeglich war - der Coach
// konnte gar nicht bemerken, dass eine Einheit ausgefallen ist, weil sie nach
// der naechsten Regenerierung nicht mehr existierte.
/**
 * Ein Typ-Kuerzel aus dem Kontext im Titel: Aktivitaeten stehen dort als
 * "Titel [strength_training] (…)", und der Nachtlauf schrieb am 30.10. genau so
 * "Kraft In-Season-Erhalt (Deload) [strength_training]" in Fynns Plan. Nur
 * eckige Klammern mit einem kleingeschriebenen Wort aus Buchstaben und
 * Unterstrichen — "[id …]" faellt mit weg, ein "[4×4]" bleibt.
 */
export function ohneTypKuerzel(titel: string): string {
  return titel
    .replace(/\s*\[(?:id\s[^\]]*|[a-z]+(?:_[a-z]+)*)\]/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Kommt seine Tritt- oder Schrittfrequenz an (lib/messbar.ts kadenzLage)? Gelesen wird je Sportart nur der juengste Tag. */
async function ladeKadenzLage(userId: string): Promise<KadenzLage> {
  const heute = todayIsoZurich();
  const [einheiten, [profil]] = await Promise.all([
    db
      .select({ type: activitiesTable.type, date: sql<string>`max(${activitiesTable.date})` })
      .from(activitiesTable)
      .where(
        and(
          eq(activitiesTable.userId, userId),
          OHNE_STRAVA,
          gte(activitiesTable.date, shiftIsoDate(heute, -STARTWERTE.messen.fensterTage)),
          lte(activitiesTable.date, heute),
          sql`${activitiesTable.garminDetail}->'trittfrequenz' > '0'::jsonb`,
        ),
      )
      .groupBy(activitiesTable.type),
    db.select({ einstellungen: athleteProfiles.performanceSettings }).from(athleteProfiles).where(eq(athleteProfiles.userId, userId)).limit(1),
  ]);
  return kadenzLage(profil?.einstellungen, einheiten.map((e) => ({ ...e, garminDetail: { trittfrequenz: 1 } })), heute);
}

/**
 * Eine Kadenz-Zahl steht nur da, wenn sie bei ihm ankommt, sonst das Gefuehl dazu (lib/kadenz.ts, R-150).
 * Gelesen wird nur, wenn ein Text eine Zahl nennt.
 */
async function mitSichtbarerKadenz<T extends { title: string; detail: string; watchPlan?: WatchPlan | null; kadenzGenannt?: boolean }>(userId: string, zeilen: readonly T[]): Promise<T[]> {
  const betroffen = (z: T) => !z.kadenzGenannt && (nenntKadenz(z.detail) || uhrNenntKadenz(z.watchPlan));
  if (!zeilen.some(betroffen)) return [...zeilen];
  const lage = await ladeKadenzLage(userId).catch((err) => {
    console.error(`mitSichtbarerKadenz: Messlage fuer ${userId} nicht ladbar:`, err);
    return { rad: false, lauf: false };
  });
  return zeilen.map((z) => {
    if (!betroffen(z)) return z;
    const familie = sportFamilie(z.title, z.watchPlan?.sport);
    const sport = familie === "rad" || familie === "lauf" ? familie : null;
    const detail = kadenzAlsGefuehl(z.detail, lage, sport);
    // Auch die Schritte, die der Coach gleich mitschickt: sonst staende die Zahl auf /plan und der Uhr weiter.
    const uhrBleibt = !z.watchPlan || nenntKadenz(detail) || (sport != null && lage[sport]);
    return { ...z, detail, ...(uhrBleibt ? {} : { watchPlan: schritteOhneKadenz(z.watchPlan!) }) };
  });
}

/** Ohne das, was er in keinem Text lesen will (lib/textVorlieben.ts, R-136). Gelesen wird nur, wenn etwas davon dasteht. */
async function ohneSeineVorlieben<T extends { title: string; detail: string }>(userId: string, zeilen: readonly T[]): Promise<T[]> {
  const betroffen = (z: T) => betrifftVorlieben(`${z.title}\n${z.detail}`);
  if (!zeilen.some(betroffen)) return [...zeilen];
  const vorlieben = await ladeTextVorlieben(userId).catch((err) => {
    console.error(`Textvorlieben fuer ${userId} nicht ladbar, der Plantext bleibt:`, err);
    return [];
  });
  return zeilen.map((z) => (betroffen(z) ? { ...z, title: ohneVorlieben(z.title, vorlieben), detail: ohneVorlieben(z.detail, vorlieben) } : z));
}

/** Was vom Athleten abhaengt, vor `planTexteIntern` und an allen drei Schreibwegen des Plans. */
const nachSeinenVorgaben = async <T extends { title: string; detail: string; watchPlan?: WatchPlan | null; kadenzGenannt?: boolean }>(userId: string, zeilen: readonly T[]): Promise<T[]> =>
  ohneSeineVorlieben(userId, await mitSichtbarerKadenz(userId, zeilen));

/** Eine neue Vorliebe gilt auch fuer das, was schon geplant ist. Ein Fehler haelt die Einstellung nicht auf. */
async function planNachTextVorlieben(userId: string, vorlieben: readonly TextVorliebe[]): Promise<void> {
  try {
    const zeilen = await db
      .select({ id: plannedWorkouts.id, title: plannedWorkouts.title, detail: plannedWorkouts.detail })
      .from(plannedWorkouts)
      .where(and(eq(plannedWorkouts.userId, userId), gte(plannedWorkouts.date, todayIsoZurich())));
    const neu = zeilen.flatMap((z) => {
      const title = ohneVorlieben(z.title, vorlieben);
      const detail = ohneVorlieben(z.detail, vorlieben);
      return title === z.title && detail === z.detail ? [] : [{ id: z.id, title, detail }];
    });
    if (neu.length === 0) return;
    await imPlanProtokoll(userId, { quelle: "athlet", grund: "Texte so, wie du sie lesen willst" }, async () => {
      for (const { id, ...texte } of neu) await db.update(plannedWorkouts).set(texte).where(and(eq(plannedWorkouts.id, id), eq(plannedWorkouts.userId, userId)));
    });
  } catch (err) {
    console.error(`Plantexte fuer ${userId} nicht an die neue Vorliebe angepasst:`, err);
  }
}

/**
 * Titel, Beschreibung und Herkunftsnotiz einer Planzeile ohne Verweis auf die
 * internen Grundlagen und ohne Namen aus dem Code («Lauf z1z2», «arbeitMin null»
 * standen so da, lib/ausgabeFilter.ts, R-136). Sie gehen nicht nur auf /plan,
 * sondern auch auf die Uhr, in den Kalender und in die Strava-Beschreibung —
 * deshalb hier beim Schreiben, an allen drei Schreibwegen.
 *
 * Die Beschreibung dazu nur mit der Ausfuehrung (lib/nurAusfuehrung.ts): ohne
 * Begruendung und ohne Bezug auf andere Tage, die nach der naechsten
 * Verschiebung nicht mehr stimmen (23.11.2026). Und genau eine Zielgroesse fuehrt,
 * die zweite steht als Kontrolle da (lib/fuehrendeVorgabe.ts mitKontrolle, R-149).
 *
 * Titel und Beschreibung mit echten Umlauten (lib/umlaute.ts), wenn das Modell die
 * Umschreibung der Prompts nachahmt («Huefte», 25.12.2026).
 *
 * Zuletzt die Dauer: sie stimmt mit dem Ablauf in der Beschreibung ueberein (lib/planDauer.ts, R-135).
 */
function planTexteIntern<T extends { title: string; detail: string; note?: string | null; watchPlan?: WatchPlan | null; durationMin?: number | null; arbeitMin?: number | null; sessionTyp?: string | null }>(w: T): T {
  const title = ohneTypKuerzel(mitUmlauten(gespeicherterText(w.title)));
  const detail = nurAusfuehrung(mitUmlauten(gespeicherterText(w.detail)));
  const sauber = {
    ...w,
    title,
    detail: mitKontrolle({ title, detail, watchPlan: w.watchPlan }),
    ...(typeof w.note === "string" ? { note: gespeicherterText(w.note) } : {}),
  };
  const zeile = mitStimmigerDauer(sauber);
  if (zeile !== sauber) console.log(`[planDauer] ${w.durationMin ?? "ohne Dauer"} -> ${zeile.durationMin} Min: so lange dauert der Ablauf in der Beschreibung.`);
  return zeile;
}

export async function replacePlannedWorkouts(
  userId: string,
  workouts: NeueZeile[],
  fromDate: string,
  /** Nur diese Tage ersetzen (die kleine Umplanung, lib/umplanung.ts). Ohne Angabe alles ab `fromDate`. */
  nurTage?: readonly string[],
): Promise<void> {
  await imPlanProtokoll(userId, OHNE_VORGANG("Plan neu berechnet"), () => ersetzeZeilen(userId, workouts, fromDate, nurTage));
}

type NeueZeile = {
    date: string;
    day: string;
    title: string;
    detail: string;
    note?: string;
    watchEligible?: boolean;
    watchPlan?: WatchPlan | null;
    watchStatus?: string;
    /** Tagesabschnitt (8.4). Ohne Angabe "ganztags". */
    slot?: string;
    /** Session-Typ nach 16.1 — steuert die Gate-Staerke (lib/gating.ts). */
    sessionTyp?: string | null;
    /** Geplante Dauer in Minuten. Stand bisher nicht im Typ, wurde aber
        laengst uebergeben — das Insert reicht das ganze Objekt durch. */
    durationMin?: number | null;
    /** Echte Arbeitszeit im Zielband (nur hit/schwelle, lib/reiz.ts). */
    arbeitMin?: number | null;
    /** Startzeit "HH:MM", null wenn nur der Tagesabschnitt feststeht. */
    startTime?: string | null;
};

async function ersetzeZeilen(userId: string, neueZeilen: NeueZeile[], fromDate: string, nurTage?: readonly string[]) {
  const workouts = await nachSeinenVorgaben(userId, neueZeilen);
  // ── VEREINBARTE TAGE UEBERLEBEN ──────────────────────────────────────────
  //
  // Vorher loeschte diese Funktion ALLES ab fromDate (= heute) und schrieb den
  // frisch erzeugten Plan darueber. Damit war jede im Chat vereinbarte
  // Aenderung fuer morgen nur so lange gueltig, bis irgendetwas eine
  // Neuplanung ausloeste — und das tun schon vier Wettkampf-Eintraege
  // (lib/raceTool.ts ruft deferPlanRegeneration bei JEDER Operation).
  // Genau so ging die Absprache "morgen Radtour statt Lauf" verloren.
  //
  // ── EINE TRANSAKTION (Audit 10.11.2026, R-1) ─────────────────────────────
  //
  // Loeschen und Einfuegen standen ohne Transaktion hintereinander: wirft das
  // Einfuegen, war der Plan ab heute weg (gepinnte Zeilen blieben), und /plan zeigte
  // "noch nichts geplant", bis der Cron es nachholte. Jetzt gilt beides oder nichts.
  return db.transaction(async (tx) => {
    const gepinnt = await tx
      .select({ date: plannedWorkouts.date, slot: plannedWorkouts.slot })
      .from(plannedWorkouts)
      .where(and(eq(plannedWorkouts.userId, userId), gte(plannedWorkouts.date, fromDate), eq(plannedWorkouts.pinned, true)));
    const geschuetzt = new Set(gepinnt.map((g) => `${g.date}|${g.slot}`));

    await tx
      .delete(plannedWorkouts)
      .where(
        and(
          eq(plannedWorkouts.userId, userId),
          gte(plannedWorkouts.date, fromDate),
          eq(plannedWorkouts.pinned, false),
          nurTage ? inArray(plannedWorkouts.date, [...nurTage]) : undefined,
        ),
      );
    // ── GESCHUETZT IST DER SLOT, NICHT DER GANZE TAG ─────────────────────────
    //
    // Vorher war ein vereinbarter Tag als GANZES gesperrt. Das schuetzte die
    // 8.4-Invariante (entweder eine Einheit oder ein Paar, nie beides), hatte
    // aber eine teure Nebenwirkung: an einem vereinbarten Tag konnte auch kein
    // FIXER Vereinstermin mehr danebengesetzt werden. An einem echten Konto war
    // dadurch an vier von sechs Fussball-Tagen kein Training eingetragen.
    //
    // Die Invariante haelt jetzt frueher: lib/plan.ts verrechnet die Modell-Tage
    // ueber verschmelzeMitPins gegen die Pins (tagweise) und laesst danach
    // normalisierePlan die Slots aufloesen. Was hier ankommt, ist bereits
    // widerspruchsfrei — der Slot-Vergleich genuegt.
    const einzufuegen = workouts.filter((w) => !geschuetzt.has(`${w.date}|${w.slot ?? "ganztags"}`));
    if (einzufuegen.length > 0) {
      // duration_min ist eine Ganzzahl: 37.5 geplante Minuten liessen sonst den ganzen Block scheitern.
      await tx.insert(plannedWorkouts).values(
        einzufuegen.map(planTexteIntern).map((w) => ({ userId, ...w, durationMin: ganzeZahl(w.durationMin) })),
      );
    }
  });
}

/**
 * Saet Standardplan-Zeilen — und zwar NUR auf Tage, die noch leer sind.
 *
 * Phase 1: bis hierhin existierte der Standardplan ausschliesslich im
 * Arbeitsspeicher. generateWeekPlan lief bei jedem Seitenaufruf neu, wurde nie
 * gespeichert, und der Coach nannte damit Einheiten ohne Zeile — nicht
 * aenderbar, nicht auf die Uhr schiebbar, fuer `edit_planned_workouts`
 * unsichtbar.
 *
 * WARUM NUR LEERE TAGE. Ein belegter Tag traegt eine Entscheidung: eine
 * Abmachung aus dem Gespraech, einen fixen Vereinstermin, einen bewusst
 * gesetzten Ruhetag. Die Saat verlaengert den Plan nach hinten und fuellt
 * Randluecken, sie schreibt nie ueber etwas hinweg. Der Aufrufer darf sich
 * also nicht darauf verlassen, dass alle uebergebenen Tage ankommen — was
 * belegt ist, bleibt belegt.
 *
 * Gibt zurueck, wie viele Zeilen tatsaechlich entstanden sind.
 */
export async function saeeStandardZeilen(
  userId: string,
  workouts: {
    date: string;
    day: string;
    title: string;
    detail: string;
    slot?: string;
    sessionTyp?: string | null;
    durationMin?: number | null;
    /**
     * Uhr-Plan, falls die Einheit dorthin gehoert (R-35: der Regelfall).
     *
     * `steps` darf leer sein — die Schrittfolge entsteht erst beim Push aus
     * dem detail-Text (lib/watchStepGen.ts). Genau dieselbe Form, die
     * edit_planned_workouts schreibt, wenn der Coach einen Tag uhr-tauglich
     * macht, ohne die Schritte selbst zu diktieren.
     */
    watchPlan?: WatchPlan | null;
  }[],
): Promise<number> {
  if (workouts.length === 0) return 0;

  // Belegt ist belegt — pro (Datum, Slot), nicht pro Tag: an einem Tag mit
  // Morgeneinheit darf abends noch etwas dazukommen (8.4).
  const von = workouts.reduce((m, w) => (w.date < m ? w.date : m), workouts[0].date);
  const bis = workouts.reduce((m, w) => (w.date > m ? w.date : m), workouts[0].date);
  const vorhanden = await db
    .select({ date: plannedWorkouts.date, slot: plannedWorkouts.slot })
    .from(plannedWorkouts)
    .where(and(eq(plannedWorkouts.userId, userId), gte(plannedWorkouts.date, von), lte(plannedWorkouts.date, bis)));
  // Ein belegter Tag sperrt den GANZEN Tag, nicht nur seinen Slot: sonst
  // saet eine "ganztags"-Zeile neben eine bestehende "am"-Zeile und der Tag
  // haette zwei widersprechende Plaene.
  const belegteTage = new Set(vorhanden.map((v) => v.date));

  const einzufuegen = workouts.filter((w) => !belegteTage.has(w.date));
  if (einzufuegen.length === 0) return 0;

  // Der Standardrhythmus auf leeren Tagen: im Protokoll, aber keine Nachricht wert.
  const saat = (await nachSeinenVorgaben(userId, einzufuegen)).map(planTexteIntern);
  await imPlanProtokoll(userId, { quelle: "planer", grund: "Standardrhythmus auf freien Tagen" }, () => db.insert(plannedWorkouts).values(
    saat.map((w) => ({
      userId,
      date: w.date,
      day: w.day,
      title: w.title,
      detail: w.detail,
      slot: w.slot ?? "ganztags",
      sessionTyp: w.sessionTyp ?? null,
      durationMin: ganzeZahl(w.durationMin) ?? null,
      // Der Punkt der ganzen Uebung: diese Zeile ist Saat, keine Abmachung.
      herkunft: "standard",
      // R-35: pushbar ist der Regelfall. "pending_approval" heisst "bereit fuer
      // die Uhr" und wartet auf Freigabe — automatisch gepusht wird nur, wenn
      // der Athlet das auf /verbindungen eingeschaltet hat.
      watchEligible: w.watchPlan != null,
      watchPlan: w.watchPlan ?? null,
      watchStatus: w.watchPlan != null ? "pending_approval" : "none",
    })),
  ));
  return einzufuegen.length;
}

/**
 * Wirft die Saat weg — alles ab `fromDate`, was aus dem Standardrhythmus kam.
 *
 * Gebraucht, wenn sich die Grundlage aendert, aus der die Saat entstanden ist:
 * Sportart, Level oder Wochenskelett. Bis Phase 1 loeste sich das von selbst,
 * weil der Standardplan bei jedem Aufruf neu gerechnet wurde; jetzt steht er
 * fest und muss aktiv verworfen werden, sonst trainiert der Athlet nach seiner
 * alten Sportart weiter.
 *
 * Eine "coach"-Zeile bleibt unberuehrt — sie ist eine Entscheidung und nicht
 * aus der Sportart abgeleitet.
 */
export async function verwerfeStandardZeilen(userId: string, fromDate: string): Promise<number> {
  const weg = await imPlanProtokoll(userId, { quelle: "einstellung", grund: "Sportart, Level oder Wochenrhythmus geändert" }, () => db
    .delete(plannedWorkouts)
    .where(
      and(
        eq(plannedWorkouts.userId, userId),
        gte(plannedWorkouts.date, fromDate),
        eq(plannedWorkouts.herkunft, "standard"),
      ),
    )
    .returning({ id: plannedWorkouts.id }));
  return weg.length;
}

/**
 * NUR Struktur an bestehenden Zeilen richtigstellen: Wochentags-Label und Slot.
 *
 * Bewusst so eng: eine im Gespraech vereinbarte Einheit darf inhaltlich nie
 * ueberschrieben werden — der Athlet hat sich darauf verlassen. Ihr Wochentag
 * ist dagegen aus dem Datum ableitbar (er stand in Produktion viermal falsch),
 * und ihr Slot muss wandern koennen, wenn ein fester Vereinstermin daneben
 * gehoert (8.4: die Prioritaets-Einheit zuerst).
 */
export async function korrigierePlanStruktur(
  userId: string,
  zeilen: { id: string; day: string; slot: string }[],
): Promise<number> {
  return imPlanProtokoll(userId, OHNE_VORGANG("Tagesabschnitt richtiggestellt"), async () => {
    let geaendert = 0;
    for (const z of zeilen) {
      const r = await db
        .update(plannedWorkouts)
        .set({ day: z.day, slot: z.slot })
        .where(and(eq(plannedWorkouts.userId, userId), eq(plannedWorkouts.id, z.id)))
        .returning({ id: plannedWorkouts.id });
      geaendert += r.length;
    }
    return geaendert;
  });
}

/** Im Gespraech vereinbarte Tage ab heute — Grundlage fuer den Plan-Prompt. */
export async function getPinnedWorkouts(userId: string, fromDate: string) {
  return db
    .select()
    .from(plannedWorkouts)
    .where(and(eq(plannedWorkouts.userId, userId), gte(plannedWorkouts.date, fromDate), eq(plannedWorkouts.pinned, true)))
    .orderBy(plannedWorkouts.date, plannedWorkouts.slot);
}

/** Hebt alle Vereinbarungen auf — nur beim Zuruecksetzen auf den Standardplan. */
export async function clearPins(userId: string) {
  await db.update(plannedWorkouts).set({ pinned: false }).where(eq(plannedWorkouts.userId, userId));
}

/**
 * Alles an diesem Tag als vereinbart markieren.
 *
 * Gebraucht, wenn der Athlet EINE Einheit eines Doppeltags streicht: der Rest
 * des Tages ist dann ebenfalls seine Entscheidung und darf von der naechsten
 * Neuplanung nicht stillschweigend umgebaut werden.
 */
export async function pinPlannedWorkoutsForDate(userId: string, date: string) {
  await db
    .update(plannedWorkouts)
    .set({ pinned: true })
    .where(and(eq(plannedWorkouts.userId, userId), eq(plannedWorkouts.date, date)));
}

/**
 * Schuetzt GENAU DIE Einheit, die der Coach eben im Gespraech gesetzt hat — nachdem die
 * Pruefungen des Edit-Werkzeugs sie gesehen haben (lib/planEditTool.ts). Steht dort inzwischen
 * etwas anderes, passiert nichts.
 */
export async function schuetzePlannedWorkout(userId: string, zeile: { id: string; title: string }): Promise<void> {
  await db
    .update(plannedWorkouts)
    .set({ pinned: true })
    .where(and(eq(plannedWorkouts.userId, userId), eq(plannedWorkouts.id, zeile.id), eq(plannedWorkouts.title, zeile.title)));
}

/**
 * Gibt einen vereinbarten Tag wieder frei — die Neuplanung darf ihn erneut
 * belegen. Der einzige Rueckweg war bisher "Zurueck zum Standard-Plan", also
 * alles oder nichts.
 */
export async function unpinPlannedWorkoutsForDate(userId: string, date: string): Promise<number> {
  const r = await db
    .update(plannedWorkouts)
    .set({ pinned: false })
    .where(and(eq(plannedWorkouts.userId, userId), eq(plannedWorkouts.date, date), eq(plannedWorkouts.pinned, true)))
    .returning({ id: plannedWorkouts.id });
  return r.length;
}

/**
 * Loest den Pin EINER Zeile. Fuer die Sperre wegen einer Beschwerde
 * (lib/beschwerdenAblauf.ts): die vereinbarte Einheit ist so nicht machbar, und ihr
 * Ersatz ist keine Abmachung — sonst bliebe er nach dem Ende der Beschwerde stehen.
 * unpinPlannedWorkoutsForDate loeste den Pin beider Einheiten eines Doppeltags.
 */
export async function loesePinDerZeile(userId: string, id: string): Promise<void> {
  await db
    .update(plannedWorkouts)
    .set({ pinned: false })
    .where(and(eq(plannedWorkouts.userId, userId), eq(plannedWorkouts.id, id), eq(plannedWorkouts.pinned, true)));
}

/**
 * Die Aufzeichnungen seit einem Datum, schmal: Dauer und Garmins Trainingseffekt (anaerob,
 * aerob) — fuer die harten Tage der gelernten Erholungsfaehigkeit (lib/erholungsfaehigkeit.ts).
 * Nur lesend; Dubletten aus zwei Quellen schaden nicht, es zaehlt das Datum.
 */
export async function getErholungsAufzeichnungen(userId: string, seitIso: string): Promise<{ date: string; type: string; title: string; durationMin: number | null; teAnaerob: number | null; teAerob: number | null }[]> {
  const zeilen = await db
    .select({
      date: activitiesTable.date,
      type: activitiesTable.type,
      title: activitiesTable.title,
      durationMin: activitiesTable.durationMin,
      teAnaerob: sql<string | null>`(${activitiesTable.garminDetail} ->> 'trainingseffektAnaerob')`,
      teAerob: sql<string | null>`(${activitiesTable.garminDetail} ->> 'trainingseffektAerob')`,
    })
    .from(activitiesTable)
    .where(and(eq(activitiesTable.userId, userId), OHNE_STRAVA, gte(activitiesTable.date, seitIso)));
  const zahl = (x: string | null) => (x == null || x === "" || !Number.isFinite(Number(x)) ? null : Number(x));
  return zeilen.map((z) => ({ date: z.date, type: z.type, title: z.title, durationMin: z.durationMin ?? null, teAnaerob: zahl(z.teAnaerob), teAerob: zahl(z.teAerob) }));
}

/** Die gespeicherten Leistungskurven seit einem Datum (lib/leistungskurve.ts radBestwerte). Nur lesend. */
export async function getLeistungskurven(userId: string, seitIso: string): Promise<{ date: string; leistungskurve: Leistungskurve | null }[]> {
  return db
    .select({ date: activitiesTable.date, leistungskurve: activitiesTable.leistungskurve })
    .from(activitiesTable)
    .where(and(eq(activitiesTable.userId, userId), OHNE_STRAVA, gte(activitiesTable.date, seitIso), sql`${activitiesTable.leistungskurve} is not null`));
}

/**
 * Einheiten mit Leistung seit einem Datum, mit und ohne Kurve — fuer die Pflege
 * (lib/leistungskurvePflege.ts). Schmal; ob es eine Fahrt ist und welche sie holt, entscheidet
 * die Pflege (auch die mit Kurve braucht sie: daran erkennt sie die Strava-Kopie einer Fahrt).
 */
export async function getEinheitenMitLeistung(userId: string, seitIso: string) {
  return db
    .select({
      id: activitiesTable.id,
      date: activitiesTable.date,
      type: activitiesTable.type,
      title: activitiesTable.title,
      source: activitiesTable.source,
      externalId: activitiesTable.externalId,
      durationMin: activitiesTable.durationMin,
      deviceWatts: activitiesTable.deviceWatts,
      hatKurve: sql<boolean>`(${activitiesTable.leistungskurve} is not null)`,
    })
    .from(activitiesTable)
    .where(and(eq(activitiesTable.userId, userId), OHNE_STRAVA, gte(activitiesTable.date, seitIso), gt(activitiesTable.avgWatts, 0)))
    .orderBy(desc(activitiesTable.date));
}

/** Schreibt die Kurve einer Einheit (lib/leistungskurvePflege.ts). */
export async function setzeLeistungskurve(userId: string, id: string, kurve: Leistungskurve): Promise<void> {
  await db
    .update(activitiesTable)
    .set({ leistungskurve: kurve })
    .where(and(eq(activitiesTable.userId, userId), eq(activitiesTable.id, id)));
}

// Vergangene geplante Einheiten fuer den Soll-Ist-Vergleich (siehe
// lib/plan.ts getPlanAdherence).
export async function getPastPlannedWorkouts(userId: string, fromIso: string, toIso: string) {
  return db
    .select()
    .from(plannedWorkouts)
    .where(
      and(
        eq(plannedWorkouts.userId, userId),
        gte(plannedWorkouts.date, fromIso),
        lte(plannedWorkouts.date, toIso),
      ),
    )
    .orderBy(plannedWorkouts.date, slotSortSql);
}

/**
 * Die Zahlen fuer "war das ein Reiz?" (lib/reiz.ts), je Einheit — in der DATENBANK
 * summiert.
 *
 * getActivities laedt die Runden nur fuer die DETAIL_ZEILEN neuesten Zeilen, weil
 * sie die Haelfte des Details ausmachen (Egress, siehe dort). Reiz-Bilanz, Waechter
 * und Fundamentphase brauchen aber JEDE Einheit der letzten zwoelf Wochen: aus der
 * schlanken Liste gerechnet, zaehlte ein aelterer Intervall-Lauf als locker. Hier
 * kommen statt der Runden ein paar Zahlen je Einheit zurueck — die Runden selbst
 * nur fuer lange Einheiten (ab RUNDEN_AB_MIN) im Fenster der Kriterien (`rundenAb`,
 * fuer die Entkopplung). Gebraucht werden sie nur dort, und die Abfrage laeuft in
 * jedem Chat-Zug: ueber zwoelf Wochen waeren es die Runden von jeder langen Einheit.
 *
 * Gerechnet wird wie in lib/paceZonen.ts (Pace / Schwellenpace gegen PACE_FAKTOR)
 * und gegen den Schwellenpuls (PCT_LTHR z3/z4: an der Schwelle 94-99 %, darueber
 * ab 99 %), je fuer Lauf und Rad, weil die Sportart einer Zeile erst in TS
 * (classifySport) feststeht. Ersetzt getRundenZonenSeit (11.11.2026): eine Abfrage
 * statt zwei. Tabelle und Spalten sind ausgeschrieben — eine eingesetzte Spalte in
 * rohem SQL rendert Drizzle ohne Tabellennamen.
 */
/** Der Tag der ersten aufgezeichneten Einheit ueberhaupt — reicht die Aufzeichnung ueber ein Fenster zurueck? (lib/reiz.ts reizVerlauf) */
export async function getErsteEinheitDatum(userId: string): Promise<string | null> {
  const [z] = await db
    .select({ erste: sql<string | null>`min(${activitiesTable.date})` })
    .from(activitiesTable)
    .where(and(eq(activitiesTable.userId, userId), OHNE_STRAVA, gt(activitiesTable.durationMin, 0)));
  return z?.erste ?? null;
}

const RUNDEN_AB_MIN = 60;
export async function getReizDatenSeit(
  userId: string,
  abIso: string,
  p: {
    schwellenpace: number | null;
    faktor: { z1: number; z2: number; z3: number; z4: number };
    lthrLauf: number | null;
    lthrRad: number | null;
    /** PCT_LTHR.z3 und .z4 — an der Schwelle ab, darueber ab. */
    puls: { an: number; ueber: number };
    /** Ab welchem Tag die Runden selbst mitkommen (Fenster der Kriterien). Fehlt = abIso. */
    rundenAb?: string;
  },
): Promise<ReizDatenZeile[]> {
  const sp = p.schwellenpace ?? 0;
  const rundenAb = p.rundenAb ?? abIso;
  const ll = p.lthrLauf ?? 0;
  const lr = p.lthrRad ?? 0;
  const r = await db.execute(sql`
    select a.id as id, a.date as date, a.type as type, a.title as title, a.duration_min as dauer,
      a.source as quelle, a.started_at as start,
      a.distance_km as km, a.avg_hr as hr, a.avg_pace_min_per_km as pace, a.avg_watts as watt,
      a.normalized_watts as np, a.elevation_gain_m as hm,
      case when jsonb_typeof(a.garmin_detail->'trainingseffektAnaerob') = 'number' then (a.garmin_detail->>'trainingseffektAnaerob')::float8 end as te,
      case when jsonb_typeof(a.garmin_detail->'leistungsZonenMinuten') = 'array' then a.garmin_detail->'leistungsZonenMinuten' end as lz,
      case when jsonb_typeof(a.garmin_detail->'zonenMinuten') = 'array' then a.garmin_detail->'zonenMinuten' end as pz,
      case when a.duration_min >= ${RUNDEN_AB_MIN} and a.date >= ${rundenAb} and jsonb_typeof(a.garmin_detail->'runden') = 'array' then a.garmin_detail->'runden' end as runden,
      a.garmin_detail->'sensoren' as sensoren, a.garmin_detail->'trittfrequenz' as frequenz,
      x.pace_gedeckt, x.z1, x.z2, x.z3, x.z4, x.z5, x.puls_gedeckt, x.ll_an, x.ll_ueber, x.lr_an, x.lr_ueber
    from activities a
    left join lateral (
      select
        coalesce(sum(r.sek) filter (where r.pace > 0), 0)::float8 as pace_gedeckt,
        coalesce(sum(r.sek) filter (where ${sp}::float8 > 0 and r.pace > 0 and r.pace / ${sp}::float8 >= ${p.faktor.z1}::float8), 0)::float8 as z1,
        coalesce(sum(r.sek) filter (where ${sp}::float8 > 0 and r.pace > 0 and r.pace / ${sp}::float8 < ${p.faktor.z1}::float8 and r.pace / ${sp}::float8 >= ${p.faktor.z2}::float8), 0)::float8 as z2,
        coalesce(sum(r.sek) filter (where ${sp}::float8 > 0 and r.pace > 0 and r.pace / ${sp}::float8 < ${p.faktor.z2}::float8 and r.pace / ${sp}::float8 >= ${p.faktor.z3}::float8), 0)::float8 as z3,
        coalesce(sum(r.sek) filter (where ${sp}::float8 > 0 and r.pace > 0 and r.pace / ${sp}::float8 < ${p.faktor.z3}::float8 and r.pace / ${sp}::float8 >= ${p.faktor.z4}::float8), 0)::float8 as z4,
        coalesce(sum(r.sek) filter (where ${sp}::float8 > 0 and r.pace > 0 and r.pace / ${sp}::float8 < ${p.faktor.z4}::float8), 0)::float8 as z5,
        coalesce(sum(r.sek) filter (where r.puls > 0), 0)::float8 as puls_gedeckt,
        coalesce(sum(r.sek) filter (where ${ll}::float8 > 0 and r.puls > 0 and r.puls / ${ll}::float8 >= ${p.puls.an}::float8 and r.puls / ${ll}::float8 < ${p.puls.ueber}::float8), 0)::float8 as ll_an,
        coalesce(sum(r.sek) filter (where ${ll}::float8 > 0 and r.puls > 0 and r.puls / ${ll}::float8 >= ${p.puls.ueber}::float8), 0)::float8 as ll_ueber,
        coalesce(sum(r.sek) filter (where ${lr}::float8 > 0 and r.puls > 0 and r.puls / ${lr}::float8 >= ${p.puls.an}::float8 and r.puls / ${lr}::float8 < ${p.puls.ueber}::float8), 0)::float8 as lr_an,
        coalesce(sum(r.sek) filter (where ${lr}::float8 > 0 and r.puls > 0 and r.puls / ${lr}::float8 >= ${p.puls.ueber}::float8), 0)::float8 as lr_ueber
      from (
        select (e->>'sekunden')::float8 as sek,
          case when jsonb_typeof(e->'paceMinProKm') = 'number' then (e->>'paceMinProKm')::float8 end as pace,
          case when jsonb_typeof(e->'puls') = 'number' then (e->>'puls')::float8 end as puls
        from jsonb_array_elements(
          case when jsonb_typeof(a.garmin_detail->'runden') = 'array' then a.garmin_detail->'runden' else '[]'::jsonb end
        ) e
        where jsonb_typeof(e->'sekunden') = 'number' and (e->>'sekunden')::float8 > 0
      ) r
    ) x on true
    where a.user_id = ${userId} and a.source <> ${STRAVA_QUELLE} and a.date >= ${abIso}
    order by a.date
  `);
  const zahl = (v: unknown): number | null => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));
  return ((r.rows ?? []) as Record<string, unknown>[]).map((z) => {
    const paceGedeckt = zahl(z.pace_gedeckt) ?? 0;
    const pulsGedeckt = zahl(z.puls_gedeckt) ?? 0;
    return {
      id: String(z.id),
      date: String(z.date),
      type: String(z.type ?? ""),
      title: String(z.title ?? ""),
      durationMin: zahl(z.dauer) ?? 0,
      distanceKm: zahl(z.km),
      avgHr: zahl(z.hr),
      avgPaceMinPerKm: zahl(z.pace),
      avgWatts: zahl(z.watt),
      normalizedWatts: zahl(z.np),
      elevationGainM: zahl(z.hm),
      trainingseffektAnaerob: zahl(z.te),
      paceZonen:
        sp > 0 && paceGedeckt > 0 ? { gedecktSek: paceGedeckt, zonenSek: [z.z1, z.z2, z.z3, z.z4, z.z5].map((v) => zahl(v) ?? 0) } : null,
      pulsRunden:
        pulsGedeckt > 0
          ? {
              gedecktSek: pulsGedeckt,
              lauf: ll > 0 ? { an: zahl(z.ll_an) ?? 0, ueber: zahl(z.ll_ueber) ?? 0 } : null,
              rad: lr > 0 ? { an: zahl(z.lr_an) ?? 0, ueber: zahl(z.lr_ueber) ?? 0 } : null,
            }
          : null,
      leistungsZonen: Array.isArray(z.lz) ? (z.lz as GarminZonenMinuten[]) : null,
      pulsZonen: Array.isArray(z.pz) ? (z.pz as GarminZonenMinuten[]) : null,
      runden: Array.isArray(z.runden) ? (z.runden as GarminRunde[]) : null,
      sensoren: Array.isArray(z.sensoren) ? (z.sensoren as string[]) : null,
      trittfrequenz: zahl(z.frequenz),
      // Fuer die Entdopplung (entdoppleReizZeilen in lib/reiz.ts, aufgerufen von ladeReizDaten).
      source: z.quelle == null ? undefined : String(z.quelle),
      startedAt: z.start == null ? null : String(z.start),
    };
  });
}

/**
 * Die Planzeilen ALLER Konten ab einem Datum, nur mit den Spalten, die die Kennzahl
 * "Kraft je Woche" zaehlt (lib/wochenvertragKpi.ts, /admin/technik). Eine Abfrage statt
 * einer je Konto; die Tabelle wird nur hier angefasst (tests/planAufloesung.test.mjs).
 */
export async function getPlanzeilenFuerKpi(abIso: string) {
  return db
    .select({
      userId: plannedWorkouts.userId,
      date: plannedWorkouts.date,
      sessionTyp: plannedWorkouts.sessionTyp,
      title: plannedWorkouts.title,
      outcome: plannedWorkouts.outcome,
    })
    .from(plannedWorkouts)
    .where(gte(plannedWorkouts.date, abIso));
}

/** Die Einheiten ALLER Konten mit Schritten fuer die Uhr ab einem Datum (lib/uhr/schritteKpi.ts, /admin/technik). */
export async function getUhrSchritteFuerKpi(abIso: string) {
  return db
    .select({
      date: plannedWorkouts.date,
      title: plannedWorkouts.title,
      detail: plannedWorkouts.detail,
      durationMin: plannedWorkouts.durationMin,
      arbeitMin: plannedWorkouts.arbeitMin,
      watchPlan: plannedWorkouts.watchPlan,
    })
    .from(plannedWorkouts)
    .where(and(gte(plannedWorkouts.date, abIso), sql`jsonb_array_length(coalesce(${plannedWorkouts.watchPlan} -> 'steps', '[]'::jsonb)) > 0`));
}

/** Alles, woraus /admin/technik die Messgroessen zaehlt (lib/messgroessen.ts), fuer alle Konten zusammen. */
export async function getZeilenFuerMessgroessen(ab: Date) {
  const abTag = ab.toISOString().slice(0, 10);
  const [nachrichten, berichte, naechte, einheiten] = await Promise.all([
    db
      .select({ userId: coachMessages.userId, role: coachMessages.role, content: coachMessages.content, createdAt: coachMessages.createdAt })
      .from(coachMessages)
      .where(gte(coachMessages.createdAt, ab)),
    db
      .select({ userId: sentNotifications.userId, schluessel: sentNotifications.dedupKey, am: sentNotifications.confirmedAt })
      .from(sentNotifications)
      .where(and(eq(sentNotifications.kind, "morning"), isNotNull(sentNotifications.confirmedAt), gte(sentNotifications.createdAt, ab))),
    db
      .select({ userId: healthMetrics.userId, date: healthMetrics.date, sleepHours: healthMetrics.sleepHours, hrv: healthMetrics.hrv, restingHr: healthMetrics.restingHr })
      .from(healthMetrics)
      .where(gte(healthMetrics.date, abTag)),
    db
      .select({
        id: activitiesTable.id,
        userId: activitiesTable.userId,
        type: activitiesTable.type,
        title: activitiesTable.title,
        date: activitiesTable.date,
        startedAt: activitiesTable.startedAt,
        durationMin: activitiesTable.durationMin,
        createdAt: activitiesTable.createdAt,
        rpe: activitiesTable.rpe,
        source: activitiesTable.source,
        distanceKm: activitiesTable.distanceKm,
        avgHr: activitiesTable.avgHr,
        avgPaceMinPerKm: activitiesTable.avgPaceMinPerKm,
        coachNote: activitiesTable.coachNote,
      })
      .from(activitiesTable)
      .where(and(OHNE_STRAVA, gte(activitiesTable.date, abTag))),
  ]);
  return { nachrichten, berichte, naechte, einheiten };
}

// Raeumt Planzeilen auf, die aelter sind als das Rueckblickfenster - sonst
// waechst die Tabelle unbegrenzt, seit die Neuplanung die Vergangenheit nicht
// mehr mitloescht.
export async function prunePlannedWorkoutsBefore(userId: string, beforeIso: string) {
  await db
    .delete(plannedWorkouts)
    .where(and(eq(plannedWorkouts.userId, userId), lt(plannedWorkouts.date, beforeIso)));
}

// Schreibt eine erst beim Push erzeugte Uhr-Struktur zurueck in die Zeile
// (lib/watchStepGen.ts) — ein zweiter Push derselben Einheit kostet dann
// nichts mehr.
/**
 * `nurWenn`: die Einheit, aus der die Schrittfolge entstand. Eine Erzeugung
 * dauert bis zu einer Minute — hat der Athlet die Einheit inzwischen geaendert,
 * gehoert die alte Schrittfolge nicht mehr dazu (false).
 */
export async function saveWatchPlan(id: string, watchPlan: WatchPlan, nurWenn?: { title: string; detail: string }): Promise<boolean> {
  const rows = await db
    .update(plannedWorkouts)
    .set({ watchPlan })
    .where(
      and(
        eq(plannedWorkouts.id, id),
        ...(nurWenn ? [eq(plannedWorkouts.title, nurWenn.title), eq(plannedWorkouts.detail, nurWenn.detail)] : []),
      ),
    )
    .returning({ id: plannedWorkouts.id });
  return rows.length > 0;
}

/**
 * Die Schrittfolge einer schon gepushten Einheit wurde neu gebaut — die Uhr
 * zeigt jetzt die alte. Zurueck auf "bereit", die Garmin-IDs BLEIBEN: der
 * naechste Push raeumt damit den alten Eintrag ab, bevor er den neuen anlegt
 * (lib/garminWorkouts.ts entferneVorherigen). Mit Auto-Push holt ihn der
 * naechste proaktive Lauf, sonst der Knopf auf /plan.
 */
export async function markiereUhrVeraltet(id: string): Promise<void> {
  await db
    .update(plannedWorkouts)
    .set({ watchStatus: "pending_approval", watchPushError: null, watchPushAttempts: 0 })
    .where(and(eq(plannedWorkouts.id, id), eq(plannedWorkouts.watchStatus, "pushed")));
  // Unabhaengig vom Garmin-Status: die Fern-Ziele zeigen sonst weiter die
  // alte Schrittfolge.
  await markiereZieleVeraltet(id);
}

/**
 * Was am Renntag auf die Uhr kommt, nach einer neuen Wahl des Athleten (lib/renntagAblauf.ts). null: nichts.
 * Dieselben Felder wie in schreibeEinheit: die Garmin-Kennungen bleiben, bis der alte Eintrag dort weg ist,
 * und so lange zeigt /plan den Knopf zum Entfernen.
 */
export async function setzeUhrPlan(id: string, watchPlan: WatchPlan | null): Promise<void> {
  await db
    .update(plannedWorkouts)
    .set({
      watchEligible: watchPlan != null,
      watchPlan,
      watchStatus: watchPlan
        ? "pending_approval"
        : sql`case when ${plannedWorkouts.garminWorkoutId} is null and ${plannedWorkouts.garminScheduleId} is null then 'none' else 'pushed' end`,
      watchPushError: null,
      watchPushAttempts: 0,
    })
    .where(eq(plannedWorkouts.id, id));
  if (watchPlan) await markiereZieleVeraltet(id);
  else await verwaiseZiele(id);
}

/**
 * Hat der Athlet Garmin verbunden? DIE eine Antwort darauf fuer alles, was
 * auf die Uhr schreibt (syncPlanToWatch, lib/garminWorkouts.ts).
 *
 * Es zaehlt die Zeile, nicht das Token: laeuft eine Sitzung ab, loescht das
 * SDK beim Abmelden das Token (DbTokenStorage.clear), die Zeile bleibt. Fuer
 * diesen Athleten ist "Garmin-Sitzung abgelaufen — bitte neu verbinden" die
 * richtige Meldung. Ohne Zeile hatte er nie Garmin, und dieselbe Meldung ist
 * falsch (Sabrina, 29.10.2026).
 */
export async function hatGarminVerbindung(userId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: connectionsTable.id })
    .from(connectionsTable)
    .where(and(eq(connectionsTable.userId, userId), eq(connectionsTable.provider, "garmin")))
    .limit(1);
  return Boolean(row);
}

/**
 * Alle Uhr-Fehlschlaege eines Athleten zurueck auf "bereit" — NUR fuer
 * Athleten ohne Garmin-Verbindung (der Aufrufer prueft das). `watch_status`
 * beschreibt allein Garmin; ohne Garmin ist ein Fehlschlag dort immer falsch.
 * "Bereit" ist der Zustand jeder neuen Einheit, die .fit-Datei geht immer,
 * und verbindet der Athlet spaeter Garmin, zaehlen die Versuche von vorn.
 */
export async function setzeUhrFehlschlaegeZurueck(userId: string): Promise<number> {
  const rows = await db
    .update(plannedWorkouts)
    .set({ watchStatus: "pending_approval", watchPushError: null, watchPushAttempts: 0 })
    .where(and(eq(plannedWorkouts.userId, userId), eq(plannedWorkouts.watchStatus, "push_failed")))
    .returning({ id: plannedWorkouts.id });
  return rows.length;
}

// Setzt das Ergebnis eines Watch-Push-Versuchs (manuell auf /plan, automatisch
// nach einer Regenerierung, oder über das Coach-Tool) — siehe lib/garminWorkouts.ts.
/** Nach so vielen Fehlversuchen wird eine Zeile nicht mehr automatisch gepusht. */
export const WATCH_PUSH_MAX_VERSUCHE = 5;

export async function updateWatchPushResult(
  id: string,
  patch: {
    watchStatus: string;
    garminWorkoutId?: string | null;
    garminScheduleId?: string | null;
    watchPushError?: string | null;
  },
) {
  // Der Versuchszaehler wird HIER gefuehrt, nicht beim Aufrufer: jeder Pfad
  // (Auto-Push, Knopf auf /plan, Coach-Werkzeug) landet ohnehin hier, und ein
  // vergessener Zaehler an einer der Stellen waere genau die Art Lücke, die
  // das Aufhol-Netz frueher wirkungslos gemacht hat.
  const zaehler =
    patch.watchStatus === "push_failed"
      ? { watchPushAttempts: sql`${plannedWorkouts.watchPushAttempts} + 1` }
      : // Erfolg ODER manuelles Zuruecksetzen: der Zaehler faellt auf 0, damit
        // eine spaetere Aenderung wieder die vollen Versuche hat.
        { watchPushAttempts: 0 };
  // Gibt den Zaehlerstand zurueck: lib/uhr/pushAufgegeben.ts meldet dem
  // Athleten, wenn der letzte erlaubte Versuch gerade verbraucht wurde.
  const [row] = await db
    .update(plannedWorkouts)
    .set({ ...patch, ...zaehler })
    .where(eq(plannedWorkouts.id, id))
    .returning({ watchPushAttempts: plannedWorkouts.watchPushAttempts });
  return { watchPushAttempts: row?.watchPushAttempts ?? 0 };
}

/**
 * Wie lange eine Push-Reservierung gilt, bevor sie von selbst verfaellt.
 *
 * Grosszuegig bemessen: ein Push kann eine Struktur-Erzeugung (Modellaufruf,
 * 3-5 s) und zwei Garmin-Requests umfassen. Zu kurz hiesse, dass ein langsamer
 * Lauf von einem parallelen ueberholt wird — genau das, was die Reservierung
 * verhindern soll. Zu lang hiesse, dass ein abgebrochener Lauf die Einheit
 * unnoetig lange blockiert; 10 Minuten liegen unter dem Cron-Takt-Vielfachen
 * und decken jeden realistischen Push ab.
 */
const WATCH_PUSH_CLAIM_TTL_MS = 10 * 60 * 1000;

/**
 * Reserviert eine Einheit fuer den Uhr-Push. Gibt true zurueck, wenn DIESER
 * Aufrufer sie bekommen hat.
 *
 * Ein bedingtes UPDATE, kein Lesen-dann-Schreiben: nur so ist es atomar. Zwei
 * gleichzeitige Laeufe treffen dieselbe Zeile, genau einer aendert sie, der
 * andere bekommt 0 betroffene Zeilen und laesst die Einheit in Ruhe.
 */
export type UhrReservierung = {
  ok: true;
  userId: string;
  date: string;
  title: string;
  detail: string;
  watchEligible: boolean;
  watchPlan: WatchPlan | null;
  garminWorkoutId: string | null;
  garminScheduleId: string | null;
  watchStatus: string;
  /** Fingerabdruck der Einheit, wie sie jetzt gilt (haltUhrStandFest). */
  stand: string;
};

/** Alles, was auf der Uhr zu sehen ist. In der Datenbank gerechnet, damit derselbe Inhalt immer denselben Wert gibt. */
const uhrStandSql = sql<string>`md5(concat_ws('|', ${plannedWorkouts.date}, ${plannedWorkouts.title}, ${plannedWorkouts.detail}, ${plannedWorkouts.watchEligible}::text, ${plannedWorkouts.watchPlan}::text))`;

export async function beanspruchePush(id: string): Promise<{ ok: false } | UhrReservierung> {
  const verfallen = new Date(Date.now() - WATCH_PUSH_CLAIM_TTL_MS);
  const rows = await db
    .update(plannedWorkouts)
    .set({ watchPushClaimedAt: new Date() })
    .where(
      and(
        eq(plannedWorkouts.id, id),
        or(isNull(plannedWorkouts.watchPushClaimedAt), lt(plannedWorkouts.watchPushClaimedAt, verfallen)),
      ),
    )
    // Die IDs kommen AUS DER RESERVIERUNG zurueck, nicht aus dem Aufrufer.
    //
    // Der Bulk-Push liest die Zeilen einmal und arbeitet sie dann bis zu 40
    // Sekunden lang ab — die mitgereichten IDs sind also ein alter Stand. Hat
    // in dieser Zeit ein anderer Lauf gepusht, wuerde der Aufraeum-Schritt die
    // laengst geloeschte ID treffen (404, gilt als Erfolg) und danach ein
    // zweites Workout danebenlegen. Was hier zurueckkommt, ist per Definition
    // der Stand im Moment der Reservierung.
    .returning({
      userId: plannedWorkouts.userId,
      date: plannedWorkouts.date,
      title: plannedWorkouts.title,
      detail: plannedWorkouts.detail,
      watchEligible: plannedWorkouts.watchEligible,
      watchPlan: plannedWorkouts.watchPlan,
      garminWorkoutId: plannedWorkouts.garminWorkoutId,
      garminScheduleId: plannedWorkouts.garminScheduleId,
      watchStatus: plannedWorkouts.watchStatus,
      stand: uhrStandSql,
    });
  const row = rows[0];
  return row ? { ok: true, ...row } : { ok: false };
}

/**
 * Gleich wird das bisherige Training auf der Uhr ersetzt: ab jetzt gilt die
 * Einheit nicht mehr als "auf der Uhr".
 *
 * Bricht der Lauf nach dem Loeschen hart ab, bliebe sie sonst fuer immer auf
 * "pushed" stehen, waehrend dort nichts mehr liegt — und der Sammel-Push
 * ueberspringt "pushed".
 */
export async function uhrWirdErsetzt(id: string): Promise<void> {
  await db
    .update(plannedWorkouts)
    .set({ watchStatus: "pending_approval" })
    .where(and(eq(plannedWorkouts.id, id), eq(plannedWorkouts.watchStatus, "pushed")));
}

/**
 * Haelt fest, was jetzt bei Garmin liegt — und sagt, ob die Einheit noch die
 * ist, aus der es entstand.
 *
 *   gleich     alles in Ordnung; mit `fertig` steht die Zeile auf "pushed".
 *   geaendert  der Athlet hat sie waehrenddessen verschoben oder umgeschrieben.
 *   weg        die Zeile gibt es nicht mehr.
 *
 * Pruefen und Schreiben in EINER Anweisung, sonst laege dazwischen wieder eine
 * Luecke. Die Kennungen werden in jedem Fall gespeichert: was bei Garmin liegt
 * und wessen Kennung niemand kennt, laesst sich nie mehr loeschen.
 */
export async function haltUhrStandFest(
  id: string,
  stand: string,
  bei: { garminWorkoutId: string; garminScheduleId: string | null; fertig: boolean },
): Promise<"gleich" | "geaendert" | "weg"> {
  const [row] = await db
    .update(plannedWorkouts)
    .set({
      garminWorkoutId: bei.garminWorkoutId,
      garminScheduleId: bei.garminScheduleId,
      watchStatus: sql`case
        when ${uhrStandSql} = ${stand} then ${bei.fertig ? "pushed" : "pending_approval"}::text
        when ${plannedWorkouts.watchEligible} then 'pending_approval'
        else 'pushed' end`,
      ...(bei.fertig ? { watchPushError: null, watchPushAttempts: 0 } : {}),
    })
    .where(eq(plannedWorkouts.id, id))
    .returning({ stand: uhrStandSql });
  return !row ? "weg" : row.stand === stand ? "gleich" : "geaendert";
}

/**
 * Garmin hat das Training anders gespeichert, als wir es geschickt haben
 * (lib/uhr/zuruecklesen.ts). Nur solange die Zeile noch genau dieses Training traegt.
 */
export async function merkeUhrAbweichung(id: string, garminWorkoutId: string, text: string): Promise<void> {
  await db
    .update(plannedWorkouts)
    .set({ watchPushError: text })
    .where(and(eq(plannedWorkouts.id, id), eq(plannedWorkouts.garminWorkoutId, garminWorkoutId), eq(plannedWorkouts.watchStatus, "pushed")));
}

/**
 * Das Training mit dieser Kennung ist von der Uhr. Nur dann — hat inzwischen
 * ein anderer Lauf ein neues angelegt, gehoeren die Kennungen dem.
 */
export async function vergissUhrTraining(id: string, garminWorkoutId: string | null): Promise<void> {
  await db
    .update(plannedWorkouts)
    .set({
      watchStatus: sql`case when ${plannedWorkouts.watchEligible} then 'pending_approval' else 'none' end`,
      garminWorkoutId: null,
      garminScheduleId: null,
      watchPushError: null,
      watchPushAttempts: 0,
    })
    .where(and(eq(plannedWorkouts.id, id), sql`${plannedWorkouts.garminWorkoutId} is not distinct from ${garminWorkoutId}`));
}

/**
 * Welche geplanten Einheiten fuer ein Ziel (Intervals.icu, Wahoo, …) noch
 * anstehen: uhr-tauglich, im Fenster, und dort entweder noch nie versucht,
 * gescheitert oder veraltet („offen“) — jeweils mit Versuchen uebrig und ohne
 * laufende Reservierung.
 *
 * „offen“ zaehlt seit dem 29.10.2026 mit. Vorher fiel eine Zeile in diesem
 * Zustand fuer immer aus der Auswahl: eine geaenderte Einheit kam nie neu
 * beim Anbieter an (`markiereZieleVeraltet`), und ein Lauf, den Vercel mitten
 * im Schreiben abbrach, liess seine Einheit dauerhaft auf „steht noch aus“.
 * Eine frische Reservierung bleibt draussen — die gehoert einem laufenden Lauf.
 *
 * Steht hier und nicht in lib/uhr/zielSpeicher.ts, weil die Plan-Tabelle den
 * Ausschlag gibt — und die gehoert der Datenschicht (Waechter in
 * tests/planAufloesung.test.mjs). Ein LEFT JOIN, weil der Normalfall die
 * FEHLENDE Zeile ist: eine Einheit, die fuer dieses Ziel noch nie dran war.
 */
export async function offeneZieleZeilen(
  userId: string,
  ziel: string,
  vonTag: string,
  bisTag: string,
  maxVersuche: number,
): Promise<{ plannedWorkoutId: string; datum: string }[]> {
  const reservierungVerfallen = new Date(Date.now() - ZIEL_CLAIM_TTL_MS);
  return db
    .select({ plannedWorkoutId: plannedWorkouts.id, datum: plannedWorkouts.date })
    .from(plannedWorkouts)
    .leftJoin(watchZiele, and(eq(watchZiele.plannedWorkoutId, plannedWorkouts.id), eq(watchZiele.ziel, ziel)))
    .where(
      and(
        eq(plannedWorkouts.userId, userId),
        eq(plannedWorkouts.watchEligible, true),
        gte(plannedWorkouts.date, vonTag),
        lte(plannedWorkouts.date, bisTag),
        or(
          isNull(watchZiele.id),
          and(
            inArray(watchZiele.status, ["fehler", "offen"]),
            lt(watchZiele.versuche, maxVersuche),
            or(isNull(watchZiele.claimedAt), lt(watchZiele.claimedAt, reservierungVerfallen)),
          ),
        ),
      ),
    );
}

/**
 * Gibt die Reservierung wieder frei — nach Erfolg wie nach Fehlschlag.
 *
 * Bewusst in beiden Faellen: der watchStatus traegt danach die Wahrheit
 * ("pushed" wird vom Filter ohnehin uebersprungen, "push_failed" hat seinen
 * Versuchszaehler). Die Reservierung schuetzt nur das Zeitfenster waehrend
 * des Pushs, sie ist kein zweiter Zustand.
 */
export async function gibPushFrei(id: string): Promise<void> {
  await db.update(plannedWorkouts).set({ watchPushClaimedAt: null }).where(eq(plannedWorkouts.id, id));
}

export type MemoryEntry = {
  id: string;
  content: string;
  source: string;
  createdAt: Date;
} & Partial<GedaechtnisFelder>;

/** Alle Eintraege, auch die ersetzten, neueste zuerst: fuer /profil und zum Loeschen. */
export async function getMemoryEntriesAlle(userId: string): Promise<MemoryEntry[]> {
  return db
    .select({
      id: memoryEntries.id,
      content: memoryEntries.content,
      source: memoryEntries.source,
      createdAt: memoryEntries.createdAt,
      art: memoryEntries.art,
      urheber: memoryEntries.urheber,
      thema: memoryEntries.thema,
      gueltigBis: memoryEntries.gueltigBis,
      ersetztAm: memoryEntries.ersetztAm,
      ersetztDurch: memoryEntries.ersetztDurch,
    })
    .from(memoryEntries)
    .where(eq(memoryEntries.userId, userId))
    .orderBy(desc(memoryEntries.createdAt));
}

/**
 * Das Gedaechtnis ohne das, was ein neuerer Eintrag ersetzt hat. Aendert er eine Abmachung, soll
 * die alte NIRGENDS mehr auftauchen (S-24): nicht im Gespraech, nicht auf eine Frage hin, nicht in
 * der Planung. Deshalb faellt sie hier weg, an der einen Stelle, durch die alle lesen, und nicht
 * bei jedem Leser einzeln.
 */
export async function getMemoryEntries(userId: string): Promise<MemoryEntry[]> {
  return (await getMemoryEntriesAlle(userId)).filter((e) => !istErsetzt(e));
}

// Chat-Einträge (aus Coach-Tool-Aufrufen) werden hart begrenzt: der Coach
// formulierte dort regelmässig mehrere tausend Zeichen Fliesstext PRO
// Tool-Aufruf, teils mehrfach am selben Tag mit fast identischem Inhalt
// (live beobachtet: zwei Einträge im Abstand von 14 Minuten, je ~1'500
// Zeichen, inhaltlich dasselbe). Hochgeladene Dokumente dürfen dagegen lang
// bleiben — dort ist Vollständigkeit der Zweck.
const MAX_CHAT_ENTRY_CHARS = 700;
// Mehr als so viele Chat-Einträge sind nie nützlich: das verdichtete
// Bot-Gehirn (lib/brain.ts) trägt das Dauerwissen, die Rohliste dient nur
// noch der Nachvollziehbarkeit auf /profil.
const MAX_CHAT_ENTRIES = 25;
/** Quote fuer Chat-Notizen der harten Kategorien (Abmachung, Gesundheit, Ernaehrung, Ziel). */
const MAX_CHAT_HARTE_ENTRIES = 150;

function normalizeForCompare(s: string): string {
  return s.toLowerCase().replace(/\s+/g, " ").trim().slice(0, 250);
}

// Ein ausdrücklich gemerkter Fakt ("merk dir, ich vertrage keine Gels")
// gehört NICHT in dieselbe 25er-Quote wie jede Routine-Planinstruktion:
// dort konnte er still verdrängt werden, und weil das Bot-Gehirn beim
// nächsten Hash-Wechsel ohne ihn neu verdichtet wird, war er danach
// nirgends mehr — das Gegenteil von "gezieltem Merken". Deshalb eine eigene
// Quelle, die wie ein /profil-Eintrag dauerhaft ist. Löschbar bleibt sie
// über manage_memory und auf /profil.
export const MEMO_SOURCE = "coach-memo";

/**
 * Liefert die id des Eintrags (bei einer ersetzten Beinahe-Dublette die des
 * bestehenden) — die Einrichtung braucht sie, um den rohen Sammeleintrag nach
 * der Zerlegung wieder zu entfernen (lib/einrichtenGesundheit.ts). Alle
 * anderen Aufrufer ignorieren den Rueckgabewert wie bisher.
 */
export async function addMemoryEntry(
  userId: string,
  content: string,
  source = "manual",
  /** Wann es gesagt wurde, falls nicht jetzt: der Merk-Lauf schreibt am Morgen, was am Vorabend abgemacht wurde. */
  gesagtAm?: Date,
  /** Was fuer ein Eintrag es ist, von wem, wovon und bis wann (lib/engines/gedaechtnisStruktur.ts). */
  felder: Partial<Pick<GedaechtnisFelder, "art" | "urheber" | "thema" | "gueltigBis">> = {},
): Promise<string | null> {
  const isChat = source === "chat";
  // Was der Coach schreibt, traegt manchmal das Etikett aus seinem Kontext mit («[Abmachung, …] …»).
  let trimmed = isChat || istGemerkt(source) ? ohneEtikett(content) : content.trim();
  if (!trimmed) return null;

  if (isChat && trimmed.length > MAX_CHAT_ENTRY_CHARS) {
    trimmed = trimmed.slice(0, MAX_CHAT_ENTRY_CHARS).replace(/\s+\S*$/, "") + " […]";
  }

  const { art, urheber, thema } = felder;
  const angaben = { ...(art ? { art } : {}), ...(urheber ? { urheber } : {}), ...(thema ? { thema } : {}) };
  const gueltigBis = felder.gueltigBis ?? endeAusText(trimmed);

  if (isChat || istGemerkt(source)) {
    // Beinahe-Dubletten ersetzen statt anhängen: sagt der Athlet dieselbe
    // Sache im Gespräch zweimal (oder ruft der Coach dasselbe Tool erneut
    // auf), soll daraus EIN aktueller Eintrag werden, keine wachsende Kette.
    const recent = await db
      .select({ id: memoryEntries.id, content: memoryEntries.content })
      .from(memoryEntries)
      // Ein ersetzter ist nie eine Dublette, er traegt seinen Vermerk im Text: was wieder gilt, wird ein neuer Eintrag.
      .where(and(eq(memoryEntries.userId, userId), eq(memoryEntries.source, source)))
      .orderBy(desc(memoryEntries.createdAt))
      .limit(10);
    const key = normalizeForCompare(trimmed);
    const duplicate = recent.find((r) => normalizeForCompare(r.content) === key);
    if (duplicate) {
      await db
        .update(memoryEntries)
        // Das Ende immer vom neuen Satz: ohne Ende gesagt, gilt er wieder unbefristet.
        .set({ content: trimmed, createdAt: gesagtAm ?? new Date(), gueltigBis, ...angaben })
        .where(eq(memoryEntries.id, duplicate.id));
      return duplicate.id;
    }
  }

  const [neu] = await db
    .insert(memoryEntries)
    .values({ userId, content: trimmed, source, gueltigBis, ...angaben, ...(gesagtAm ? { createdAt: gesagtAm } : {}) })
    .returning({ id: memoryEntries.id });

  if (isChat) {
    // Älteste Chat-Einträge über der Obergrenze entfernen. Dokumente und
    // manuelle Angaben sind davon bewusst NICHT betroffen.
    //
    // ABMACHUNGEN ZAEHLEN NICHT IN DIE 25ER-QUOTE (26.10.2026). "Keine
    // Doppeleinheiten Di bis Do" oder "Mo und Fr Ruhetag" landen als Chat-
    // Notiz (update_training_plan, Einstellungen) — und waeren nach 25 neueren
    // Routine-Notizen still geloescht worden, bei einem aktiven Konto in
    // wenigen Wochen. Eintraege der harten Kategorien (Abmachung, Gesundheit,
    // Ernaehrung, Ziel) haben deshalb eine eigene, grosse Quote; die
    // Beinahe-Dubletten ersetzt der Abgleich oben ohnehin.
    const chatRows = await db
      .select({ id: memoryEntries.id, content: memoryEntries.content })
      .from(memoryEntries)
      .where(and(eq(memoryEntries.userId, userId), eq(memoryEntries.source, "chat")))
      .orderBy(desc(memoryEntries.createdAt));
    const harte = chatRows.filter((r) => istHarterEintrag(r.content));
    const weiche = chatRows.filter((r) => !istHarterEintrag(r.content));
    const excess = [...weiche.slice(MAX_CHAT_ENTRIES), ...harte.slice(MAX_CHAT_HARTE_ENTRIES)].map((r) => r.id);
    if (excess.length > 0) {
      await db.delete(memoryEntries).where(inArray(memoryEntries.id, excess));
    }
  }
  return neu?.id ?? null;
}

/**
 * Neues ersetzt Altes, ohne es zu loeschen: der alte Eintrag bekommt den Tag und, wenn es einen
 * gibt, seinen Nachfolger. Danach liest ihn nur noch /profil (getMemoryEntries laesst ihn weg).
 * Der Vermerk "[ersetzt am …]" im Text bleibt daneben stehen, damit auch ein Stand ohne die
 * Spalten ihn als ueberholt erkennt.
 *
 * Die Quellen-Bedingung steht in der Abfrage selbst, nicht nur beim Aufrufer: die ids
 * stammen aus Modellausgabe, und was der Athlet von Hand, in der Einrichtung oder als
 * aerztliche Vorgabe hinterlegt hat, ersetzt kein Modell. Liefert die ids, die wirklich
 * einen Vermerk bekommen haben.
 */
export async function markiereErsetzt(userId: string, ids: string[], tagIso: string, durch?: string | null): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .update(memoryEntries)
    .set({ content: sql`${ersetztVermerk(tagIso)}::text || ${memoryEntries.content}`, ersetztAm: tagIso, ersetztDurch: durch ?? null })
    .where(
      and(
        eq(memoryEntries.userId, userId),
        inArray(memoryEntries.id, ids),
        inArray(memoryEntries.source, ERSETZBARE_QUELLEN),
        isNull(memoryEntries.ersetztAm),
        sql`${memoryEntries.content} not like '[ersetzt am %'`,
      ),
    )
    .returning({ id: memoryEntries.id });
  return rows.map((r) => r.id);
}

export async function deleteMemoryEntry(userId: string, id: string) {
  await db.delete(memoryEntries).where(and(eq(memoryEntries.userId, userId), eq(memoryEntries.id, id)));
}

/**
 * Loescht alle Gedaechtnis-Eintraege, die Zyklusdaten tragen — Teil des
 * Widerrufs (setzeZyklusEinwilligung). Die Erkennung liegt in
 * lib/zyklusMemo.ts und ist dort ohne Datenbank pruefbar.
 *
 * Ueber ALLE Quellen (chat, coach-memo, manual, onboarding, pdf): Art. 9
 * haengt am Inhalt, nicht daran, wer ihn getippt hat. Ein roher
 * Onboarding-Freitext, der neben dem Zyklus auch anderes nennt, faellt
 * damit ganz — bewusst: der Text ist in einem Satz neu gegeben, eine
 * besondere Kategorie nach dem Widerruf nicht zurueckgeholt.
 *
 * Liefert die Anzahl, damit ein Aufrufer sie protokollieren kann.
 */
export async function loescheZyklusMemos(userId: string): Promise<number> {
  const rows = await db
    .select({ id: memoryEntries.id, content: memoryEntries.content })
    .from(memoryEntries)
    .where(eq(memoryEntries.userId, userId));
  const ids = rows.filter((r) => istZyklusMemo(r.content)).map((r) => r.id);
  if (ids.length === 0) return 0;
  await db.delete(memoryEntries).where(and(eq(memoryEntries.userId, userId), inArray(memoryEntries.id, ids)));
  return ids.length;
}

export type ConnectionProvider =
  | "strava"
  | "garmin"
  | "whoop"
  | "oura"
  | "polar"
  | "suunto"
  // Wahoo (ELEMNT, KICKR) — Trainingsanbieter, kein Gesundheitsanbieter:
  // die Cloud API liefert Einheiten samt Normalized Power, aber weder Schlaf
  // noch HRV. Siehe lib/wahoo.ts.
  | "wahoo"
  // COROS (Open API V2.1.1) — Trainings mit FIT-Detail, Tagesdaten (Schlaf,
  // Ruhepuls, HRV, Schritte) UND Push geplanter Einheiten auf die Uhr.
  // Partnerprogramm; siehe lib/coros.ts und lib/corosSchreiben.ts.
  | "coros"
  // Google Health API (Nachfolgerin der Fitbit Web API): Fitbit, Pixel Watch
  // und — ueber die Google-Health-App mit Health Connect — alles, was ein
  // Android-Telefon sonst noch sammelt (Zepp, Samsung, Xiaomi). Ein
  // Aggregator wie Apple Health, kein Geraet; siehe lib/googleHealth.ts.
  | "google_health"
  // Intervals.icu — bei uns ein SCHREIB-Ziel, keine Datenquelle: wir legen
  // dort geplante Einheiten an, und Intervals reicht sie an Garmin, Wahoo,
  // COROS, Suunto und Zwift weiter. Der Zugang ist ein API-Schluessel, den der
  // Athlet selbst erzeugt — kein OAuth, kein Antrag. Siehe lib/intervals.ts.
  | "intervals"
  // Indoor-Plattformen. Sie liefern AUSSCHLIESSLICH Rollentrainer-Fahrten und
  // sind deshalb Zusatzquellen, nie Primaerquelle — siehe ZUSATZ_QUELLEN in
  // lib/sourcePriority.ts. Beide sind inoffiziell angebunden (Passwort-Login),
  // die Abwaegung dazu steht im Kopf von lib/zwift.ts und lib/mywhoosh.ts.
  | "zwift"
  | "mywhoosh"
  | "apple_health"
  // Die Sync-App auf Android (Health Connect) — wie apple_health ein
  // eingehender Weg: das Telefon schickt, wir holen nichts ab. Liefert, was
  // Samsung Health, Zepp, Mi Fitness, Fitbit & Co. nach Health Connect
  // schreiben. Siehe lib/healthConnect/.
  | "health_connect"
  | "telegram"
  | "whatsapp"
  // Kalender. Eine Verbindung haelt die Zugangsdaten, die einzelnen Kalender
  // stehen in der Tabelle "calendars" — ein Konto hat mehrere davon, und jeder
  // ist einzeln freigebbar (siehe db/schema.ts).
  | "google_calendar"
  | "microsoft_calendar"
  // Getrennt von caldav, obwohl dasselbe Protokoll: connections ist
  // UNIQUE(userId, provider). Nur so gehen iPhone-Kalender UND ein
  // generischer Server (Nextcloud, Fastmail) nebeneinander — genau der Fall
  // "Geschaeftskalender auf Outlook, privater auf dem iPhone".
  | "apple_calendar"
  | "caldav"
  // Nur-Lesen ueber eine oeffentliche .ics-Adresse. Braucht KEINE
  // Registrierung, KEIN Passwort, KEIN OAuth — der einzige Weg, der ohne
  // Vorarbeit des Betreibers funktioniert. Die Verbindung ist ein leerer
  // Behaelter, jeder Feed eine eigene calendars-Zeile.
  | "ics_feed";

/** Die drei Kalender-Anbieter — fuer Schleifen und Zugehoerigkeitspruefungen. */
export const CALENDAR_PROVIDERS = ["google_calendar", "microsoft_calendar", "apple_calendar", "caldav", "ics_feed"] as const;
export type CalendarProvider = (typeof CALENDAR_PROVIDERS)[number];
export const istKalenderProvider = (p: string): p is CalendarProvider =>
  (CALENDAR_PROVIDERS as readonly string[]).includes(p);

/**
 * Die Anbieter, die dieser Athlet verbunden hat — als Menge.
 *
 * Zwei Verbraucher, beide brauchen dasselbe:
 *   - coachTools() laesst Werkzeuge fuer nicht verbundene Apps weg,
 *   - der Athletenkontext nennt die Liste, damit der Coach den GRUND kennt
 *     ("du hast WHOOP nicht verbunden") statt nur ein fehlendes Werkzeug.
 *
 * Nur die Spalte, nicht die ganzen Zeilen: hier haengen verschluesselte
 * Tokens dran, und die haben in einer Werkzeug-Auswahl nichts zu suchen.
 */
export async function getVerbundeneApps(userId: string): Promise<Set<string>> {
  const rows = await db
    .select({
      provider: connectionsTable.provider,
      weg: sql<string | null>`${connectionsTable.meta}->>'weg'`,
      garminBeendetAm: sql<string | null>`${connectionsTable.meta}->>'garminBeendetAm'`,
    })
    .from(connectionsTable)
    .where(eq(connectionsTable.userId, userId));
  const apps = new Set<string>(rows.map((r) => r.provider));
  const garmin = rows.find((r) => r.provider === "garmin");
  const zusatz = garmin && garminZusatz(garmin);
  if (zusatz) apps.add(zusatz);
  return apps;
}

/**
 * Adresse und Name — fuer Mails, die NICHT der Athlet selbst ausgeloest hat
 * (lib/probezeitMail.ts). Der Anmeldeweg hat die Adresse aus dem Formular;
 * ein Hintergrund-Lauf hat nur die userId.
 */
export async function getUserMailKontakt(userId: string): Promise<{ email: string; name: string | null; timezone: string | null } | null> {
  // Die Zeitzone kommt mit, weil Fristen in Mails (Verzug, Probezeit) als
  // Kalendertag des Athleten stehen muessen — nicht als UTC-Tag des Servers.
  const [row] = await db
    .select({ email: users.email, name: users.name, timezone: athleteProfiles.timezone })
    .from(users)
    .leftJoin(athleteProfiles, eq(athleteProfiles.userId, users.id))
    .where(eq(users.id, userId))
    .limit(1);
  if (!row?.email) return null;
  return { email: row.email, name: row.name?.trim() || null, timezone: row.timezone ?? null };
}

/** Der Name aus users — fuer die Anrede in der Willkommensnachricht (lib/einrichtenAbschluss.ts). */
export async function getUserName(userId: string): Promise<string | null> {
  const [row] = await db.select({ name: users.name }).from(users).where(eq(users.id, userId)).limit(1);
  return row?.name?.trim() || null;
}

export async function getConnections(userId: string) {
  return db.select().from(connectionsTable).where(eq(connectionsTable.userId, userId));
}

// Für den Hintergrund-Cron (app/api/cron/activity-check) — alle Nutzer mit
// mindestens einer Quelle, die überhaupt periodisch pull-gesynct wird
// (siehe SYNCERS in lib/sync.ts; telegram/whatsapp/apple_health fallen raus,
// die haben keinen Pull-Sync bzw. liefern selbst aktiv).
// Exportiert, damit die Anzeige auf /verbindungen dieselbe Liste benutzt statt
// einer eigenen: dort stand sie als Literal und OHNE Suunto, weshalb ein
// Suunto-Athlet die Hintergrund-Takt-Diagnose nie zu sehen bekam — also
// ausgerechnet die Anzeige, die einen stillen Cron-Ausfall sichtbar macht.
export const SYNCABLE_PROVIDERS = ["strava", "whoop", "oura", "garmin", "polar", "suunto", "zwift", "mywhoosh", "wahoo", "coros", "google_health"] as const;
export async function getUserIdsWithSyncableConnections(): Promise<string[]> {
  const rows = await db
    .selectDistinct({ userId: connectionsTable.userId })
    .from(connectionsTable)
    .where(inArray(connectionsTable.provider, SYNCABLE_PROVIDERS));
  return rows.map((r) => r.userId);
}

/**
 * Wen der Hintergrund-Lauf besuchen muss — inklusive Apple Health.
 *
 * ZWEI FEHLER, die diese Funktion behebt:
 *
 * 1. `getUserIdsWithSyncableConnections` listet nur Quellen mit PULL-Sync.
 *    Apple Health schiebt seine Daten selbst herein und fehlt dort zu Recht —
 *    aber die Cron-Routen benutzten dieselbe Liste, um zu entscheiden, WEN sie
 *    ueberhaupt anschauen. Ein Konto mit nur Apple Health kam damit weder zur
 *    Rueckmeldung nach dem Training noch zum Naehrstoff-Hinweis, obwohl beide
 *    Daten vorlagen.
 *
 * 2. Die alte Abfrage hatte KEIN orderBy. Die Reihenfolge aus der Datenbank ist
 *    ueber Laeufe hinweg faktisch stabil — und weil die Cron-Schleife ein
 *    Zeitbudget hat und sequenziell arbeitet, erreichten die hinteren Eintraege
 *    bei genuegend Nutzern NIE ihren Zug, immer dieselben. Jetzt kommt zuerst,
 *    wer am laengsten nicht dran war (NULL zuerst = noch nie).
 *
 * 3. NULLS FIRST muss ausdruecklich dastehen. Postgres sortiert NULL bei ASC
 *    ans ENDE — direkt gegen die Produktions-Datenbank geprueft:
 *    `order by v asc` ueber (1, null, 2) liefert 1, 2, null.
 *
 *    Der Kommentar oben behauptete "NULL zuerst", der Code tat das Gegenteil.
 *    Ein frisch registrierter Athlet hat den Wert NULL und stand damit hinter
 *    allen bestehenden — und weil er bei knappem Zeitbudget nie drankam, blieb
 *    der Wert NULL und er blieb dauerhaft hinten. Genau der Zustand, den die
 *    Sortierung verhindern sollte.
 */
const BACKGROUND_PROVIDERS = [...SYNCABLE_PROVIDERS, "apple_health", "health_connect"] as const;
export async function getUserIdsForBackgroundWork(): Promise<string[]> {
  const rows = await db
    .selectDistinct({
      userId: connectionsTable.userId,
      zuletzt: athleteProfiles.lastBackgroundCheckAt,
    })
    .from(connectionsTable)
    .leftJoin(athleteProfiles, eq(athleteProfiles.userId, connectionsTable.userId))
    .where(inArray(connectionsTable.provider, BACKGROUND_PROVIDERS))
    .orderBy(sql`${athleteProfiles.lastBackgroundCheckAt} asc nulls first`);

  // Zusaetzlich JEDER Athlet mit einer faelligen geplanten Nachricht.
  //
  // WARUM: sendeGeplanteNachrichten laeuft nur in runDueProactiveWork, und die
  // Kandidatenliste oben verlangt eine Geraeteverbindung. Ein Athlet ohne Uhr,
  // der den Coach um eine Erinnerung gebeten hat ("meld dich Freitag um 17
  // Uhr"), bekam sie damit nur, wenn zufaellig ein anderer Ausloeser feuerte —
  // die Morgennachricht (und die auch nur, solange sie heute noch nicht raus
  // war) oder eine App-Beruehrung. Genau das Versprechen des Werkzeugs war
  // damit nicht gedeckt.
  //
  // Getrennte Abfrage statt UNION im selben Statement: die Sortierung oben
  // haengt an lastBackgroundCheckAt, das faellige Nachrichten nicht haben.
  // Sie kommen deshalb VORNE dazu — eine Erinnerung auf eine bestimmte Uhrzeit
  // ist das zeitkritischste, was dieser Lauf zu tun hat.
  const faellig = await db
    .selectDistinct({ userId: scheduledMessages.userId })
    .from(scheduledMessages)
    .where(
      and(
        isNull(scheduledMessages.sentAt),
        isNull(scheduledMessages.canceledAt),
        lte(scheduledMessages.sendAt, new Date()),
      ),
    );

  const gesehen = new Set<string>();
  const alle: string[] = [];
  for (const id of [...faellig.map((r) => r.userId), ...rows.map((r) => r.userId)]) {
    if (gesehen.has(id)) continue;
    gesehen.add(id);
    alle.push(id);
  }
  return alle;
}

// Kandidaten für die automatische Planpflege (app/api/cron/plan-review):
// jeder Athlet, der die Kennenlernphase hinter sich hat — ob sein Plan
// tatsächlich fällig ist, entscheidet danach planRefreshNeed (lib/plan.ts).
// Älteste Aktualisierung zuerst, damit bei knappem Zeitbudget die dringendsten
// zuerst drankommen und niemand dauerhaft hinten ansteht.
export async function getUserIdsForPlanReview(): Promise<string[]> {
  const rows = await db
    .select({ userId: athleteProfiles.userId })
    .from(athleteProfiles)
    .where(eq(athleteProfiles.coachIntroCompleted, true))
    // NULLS FIRST: ein Athlet ganz OHNE Plan ist der dringendste Fall
    // ueberhaupt und stand vorher hinten (siehe Begruendung weiter oben).
    //
    // Sortiert nach dem letzten VERSUCH, nicht nach dem letzten Erfolg. Sonst
    // waere ein dauerhaft scheiterndes Konto fuer immer das aelteste, stuende
    // bei JEDEM Lauf vorn und belegte den einen Neuaufbau-Platz — die uebrigen
    // Athleten kaemen nie dran. Mit dem Versuchs-Zeitstempel rueckt es nach
    // jedem Anlauf ans Ende und alle kommen reihum dran.
    .orderBy(sql`coalesce(${athleteProfiles.planLastAttemptAt}, ${athleteProfiles.planLastRegeneratedAt}) asc nulls first`);
  return rows.map((r) => r.userId);
}

// Nur die Rolle — für das Layout, das bei jedem Seitenaufruf entscheiden muss,
// ob der Admin-Eintrag im Menü auftaucht. Bewusst eine eigene, minimale
// Abfrage statt getAthleteProfile (das lädt alle ~40 Spalten und legt bei
// Bedarf ein Profil an; beides gehört nicht in den Menü-Pfad).
//
// Ueber React.cache je Anfrage memoisiert: Layout, Seite und die
// Admin-Weichen fragten die Rolle bisher bis zu dreimal je Seitenaufruf ab.
// Ausserhalb einer Server-Anfrage (Tests, Cron) ist cache() ein Durchreicher.
//
// Zugang zum Admin-Bereich, nicht "Betreiber": ein Mitgruender sieht den
// Menuepunkt auch (lib/rollen.ts).
export const isAdmin = cache(async (userId: string): Promise<boolean> => {
  const [row] = await db
    .select({ role: athleteProfiles.role })
    .from(athleteProfiles)
    .where(eq(athleteProfiles.userId, userId))
    .limit(1);
  return hatAdminZugang(row?.role);
});

// Für die Engine-Ansicht (/admin): alle registrierten Athleten mit Rolle.
// Bewusst nur Name/E-Mail/Rolle — die Seite zeigt Engine-Entscheidungen, keine
// Kontodaten.
export async function listAthletes(): Promise<{ userId: string; name: string; email: string; role: string }[]> {
  const rows = await db
    .select({
      userId: users.id,
      name: users.name,
      email: users.email,
      role: athleteProfiles.role,
    })
    .from(users)
    .leftJoin(athleteProfiles, eq(athleteProfiles.userId, users.id))
    .orderBy(users.createdAt);
  return rows.map((r) => ({
    userId: r.userId,
    name: r.name?.trim() || r.email,
    email: r.email,
    role: r.role ?? "user",
  }));
}

/**
 * Eine Zeile pro Athlet: läuft der Hintergrund, kam die Morgennachricht, sind
 * die Quellen frisch.
 *
 * Warum das existiert: Die Engine-Ansicht zeigt EINEN Athleten sehr genau —
 * um zu merken, dass bei jemandem seit Tagen nichts läuft, musste man jeden
 * einzeln anklicken. Genau so ist der Ausfall dieser Woche wochenlang
 * unbemerkt geblieben. Diese Übersicht beantwortet die eine Frage, die
 * täglich zählt: bei WEM klemmt es gerade.
 *
 * Zwei Abfragen statt N+1 — sonst wächst die Ladezeit mit jedem Tester.
 */
export type BackendUeberblick = {
  userId: string;
  name: string;
  briefingAktiv: boolean;
  /** Datum der zuletzt verschickten Morgennachricht (ISO) oder null. */
  briefingDatum: string | null;
  /** Läuft gerade ein Versuch? (Zeitstempel der Reservierung.) */
  briefingReserviertSeit: string | null;
  letzterLauf: ProactiveRunLog | null;
  letzterTurn: CoachTurnLog | null;
  planFehler: string | null;
  /** Wann der gescheiterte Neuaufbau-VERSUCH war — ohne Datum ist ein alter
   *  Fehler nicht von einem akuten zu unterscheiden (ein spaeterer Neuaufbau haelt
   *  den Plan derweil aktuell, die rote Zeile sah trotzdem nach Totalausfall
   *  aus). */
  planVersuchAm: string | null;
  /** Nur pull-synchronisierte Quellen — Telegram/Apple Health haben keinen Sync. */
  quellen: number;
  /** Älteste Sync-Zeit über alle Pull-Quellen (die schwächste Stelle). */
  aeltesterSync: string | null;
  /**
   * Die Zeitzone des Athleten.
   *
   * GEBRAUCHT, WEIL briefingDatum IN SEINER Zone geschrieben wird
   * (lib/proactive.ts). Wer es gegen Zuercher Zeit vergleicht, sieht bei
   * einem Athleten in einer anderen Zone "offen", obwohl die Nachricht
   * fuer SEINEN Tag laengst raus ist.
   */
  zeitzone: string | null;
  /** Quelle, die zu diesem ältesten Sync gehört — sagt, wo man nachschauen muss. */
  aelteste: string | null;
  /** Der Trichter: zuletzt erledigter Schritt der Einrichtung (null = nie begonnen). */
  setupSchritt: string | null;
  /** false = die Einrichtung ist noch offen — der Athlet sieht nur /einrichten. */
  eingerichtet: boolean;
  /** Anker der Probezeit (lib/probezeit.ts), ISO; null = Einrichtung offen. */
  setupCompletedAt: string | null;
  /** Registrierung (ISO) — entscheidet zwischen 14 und 30 Probetagen (probezeitRegel). */
  registriertAm: string;
  /** Freischaltung vom Abo-Modell — dauerhaft bzw. bis (ISO). */
  probezeitFreiDauerhaft: boolean;
  probezeitFreiBis: string | null;
  /** Empfehlungsbonus — damit /admin "Tag 12 von 44" zeigt statt "von 14". */
  probezeitBonusTage: number;
  /** Abo-Zustand aus Stripe (lib/abo.ts) — Kopie der Webhook-Ereignisse. */
  aboStatus: string | null;
  aboBis: string | null;
  aboPlan: string | null;
  aboKuendigt: boolean;
  /** Die Abo-Pause (lib/aboPause.ts), ISO — null ohne Pause. */
  aboPauseAb: string | null;
  aboPauseBis: string | null;
};

export async function getBackendUeberblick(): Promise<BackendUeberblick[]> {
  const profile = await db
    .select({
      userId: users.id,
      name: users.name,
      email: users.email,
      briefingAktiv: athleteProfiles.morningBriefingEnabled,
      briefingDatum: athleteProfiles.morningBriefingLastSentDate,
      reserviert: athleteProfiles.morningBriefingClaimedAt,
      lauf: athleteProfiles.proactiveLastRun,
      turn: athleteProfiles.coachLastTurn,
      planFehler: athleteProfiles.planLastRegenerationError,
      planVersuchAm: athleteProfiles.planLastAttemptAt,
      zeitzone: athleteProfiles.timezone,
      setupSchritt: athleteProfiles.setupSchritt,
      eingerichtet: athleteProfiles.coachIntroCompleted,
      setupCompletedAt: athleteProfiles.setupCompletedAt,
      registriertAm: users.createdAt,
      probezeitFreiDauerhaft: athleteProfiles.probezeitFreiDauerhaft,
      probezeitBonusTage: athleteProfiles.probezeitBonusTage,
      probezeitFreiBis: athleteProfiles.probezeitFreiBis,
      aboStatus: athleteProfiles.aboStatus,
      aboBis: athleteProfiles.aboBis,
      aboPlan: athleteProfiles.aboPlan,
      aboKuendigt: athleteProfiles.aboKuendigt,
      aboPauseAb: athleteProfiles.aboPauseAb,
      aboPauseBis: athleteProfiles.aboPauseBis,
    })
    .from(users)
    .leftJoin(athleteProfiles, eq(athleteProfiles.userId, users.id))
    .orderBy(users.createdAt);

  const verbindungen = await db
    .select({
      userId: connectionsTable.userId,
      provider: connectionsTable.provider,
      lastSyncedAt: connectionsTable.lastSyncedAt,
    })
    .from(connectionsTable)
    .where(inArray(connectionsTable.provider, SYNCABLE_PROVIDERS));

  const proNutzer = new Map<string, { provider: string; lastSyncedAt: Date | null }[]>();
  for (const v of verbindungen) {
    const liste = proNutzer.get(v.userId) ?? [];
    liste.push({ provider: v.provider, lastSyncedAt: v.lastSyncedAt });
    proNutzer.set(v.userId, liste);
  }

  return profile.map((p) => {
    const liste = proNutzer.get(p.userId) ?? [];
    // Nie synchronisiert (null) ist schlimmer als lange nicht — deshalb zuerst.
    let schwaechste: { provider: string; lastSyncedAt: Date | null } | null = null;
    for (const v of liste) {
      if (!schwaechste) {
        schwaechste = v;
        continue;
      }
      if (schwaechste.lastSyncedAt == null) break; // schlimmster Fall schon gefunden
      if (v.lastSyncedAt == null || v.lastSyncedAt < schwaechste.lastSyncedAt) schwaechste = v;
    }
    return {
      userId: p.userId,
      name: p.name?.trim() || p.email,
      briefingAktiv: p.briefingAktiv ?? false,
      briefingDatum: p.briefingDatum ?? null,
      briefingReserviertSeit: p.reserviert ? p.reserviert.toISOString() : null,
      letzterLauf: p.lauf ?? null,
      letzterTurn: p.turn ?? null,
      planFehler: p.planFehler ?? null,
      planVersuchAm: p.planVersuchAm ? p.planVersuchAm.toISOString() : null,
      quellen: liste.length,
      aeltesterSync: schwaechste?.lastSyncedAt ? schwaechste.lastSyncedAt.toISOString() : null,
      aelteste: schwaechste?.provider ?? null,
      zeitzone: p.zeitzone ?? null,
      setupSchritt: p.setupSchritt ?? null,
      eingerichtet: p.eingerichtet ?? false,
      setupCompletedAt: p.setupCompletedAt ? p.setupCompletedAt.toISOString() : null,
      registriertAm: p.registriertAm.toISOString(),
      probezeitFreiDauerhaft: p.probezeitFreiDauerhaft ?? false,
      probezeitBonusTage: p.probezeitBonusTage ?? 0,
      probezeitFreiBis: p.probezeitFreiBis ? p.probezeitFreiBis.toISOString() : null,
      aboStatus: p.aboStatus ?? null,
      aboBis: p.aboBis ? p.aboBis.toISOString() : null,
      aboPlan: p.aboPlan ?? null,
      aboKuendigt: p.aboKuendigt ?? false,
      aboPauseAb: p.aboPauseAb ? p.aboPauseAb.toISOString() : null,
      aboPauseBis: p.aboPauseBis ? p.aboPauseBis.toISOString() : null,
    };
  });
}

/** Ein Konto, wie es das Dashboard auf /admin braucht — Name, Adresse, Rolle und die Probezeit-Anker. */
export type KontoFuerAdmin = Pick<
  BackendUeberblick,
  | "userId"
  | "name"
  | "zeitzone"
  | "eingerichtet"
  | "setupSchritt"
  | "setupCompletedAt"
  | "registriertAm"
  | "probezeitFreiDauerhaft"
  | "probezeitFreiBis"
  | "probezeitBonusTage"
  | "aboStatus"
  | "aboBis"
  | "aboPlan"
  | "aboKuendigt"
  | "aboPauseAb"
  | "aboPauseBis"
> & { email: string; role: string };

/**
 * Die Konten fuer das Dashboard auf /admin: EINE Abfrage, nur die Spalten,
 * die dort stehen.
 *
 * Nicht getBackendUeberblick: das laedt zusaetzlich den letzten Wortwechsel
 * und den letzten Hintergrund-Lauf jedes Kontos (jsonb) plus alle
 * Verbindungen — fuer die Diagnose auf /admin/technik richtig, fuer eine
 * Kostenliste mit Freischaltung Ballast, der mit jedem Konto waechst.
 */
export async function ladeKontenFuerAdmin(): Promise<KontoFuerAdmin[]> {
  const rows = await db
    .select({
      userId: users.id,
      name: users.name,
      email: users.email,
      role: athleteProfiles.role,
      zeitzone: athleteProfiles.timezone,
      setupSchritt: athleteProfiles.setupSchritt,
      eingerichtet: athleteProfiles.coachIntroCompleted,
      setupCompletedAt: athleteProfiles.setupCompletedAt,
      registriertAm: users.createdAt,
      probezeitFreiDauerhaft: athleteProfiles.probezeitFreiDauerhaft,
      probezeitBonusTage: athleteProfiles.probezeitBonusTage,
      probezeitFreiBis: athleteProfiles.probezeitFreiBis,
      aboStatus: athleteProfiles.aboStatus,
      aboBis: athleteProfiles.aboBis,
      aboPlan: athleteProfiles.aboPlan,
      aboKuendigt: athleteProfiles.aboKuendigt,
      aboPauseAb: athleteProfiles.aboPauseAb,
      aboPauseBis: athleteProfiles.aboPauseBis,
    })
    .from(users)
    .leftJoin(athleteProfiles, eq(athleteProfiles.userId, users.id))
    .orderBy(users.createdAt);
  return rows.map((p) => ({
    userId: p.userId,
    name: p.name?.trim() || p.email,
    email: p.email,
    role: p.role ?? "user",
    zeitzone: p.zeitzone ?? null,
    setupSchritt: p.setupSchritt ?? null,
    eingerichtet: p.eingerichtet ?? false,
    setupCompletedAt: p.setupCompletedAt ? p.setupCompletedAt.toISOString() : null,
    registriertAm: p.registriertAm.toISOString(),
    probezeitFreiDauerhaft: p.probezeitFreiDauerhaft ?? false,
    probezeitBonusTage: p.probezeitBonusTage ?? 0,
    probezeitFreiBis: p.probezeitFreiBis ? p.probezeitFreiBis.toISOString() : null,
    aboStatus: p.aboStatus ?? null,
    aboBis: p.aboBis ? p.aboBis.toISOString() : null,
    aboPlan: p.aboPlan ?? null,
    aboKuendigt: p.aboKuendigt ?? false,
    aboPauseAb: p.aboPauseAb ? p.aboPauseAb.toISOString() : null,
    aboPauseBis: p.aboPauseBis ? p.aboPauseBis.toISOString() : null,
  }));
}

export async function getConnection(userId: string, provider: ConnectionProvider) {
  const [row] = await db
    .select()
    .from(connectionsTable)
    .where(and(eq(connectionsTable.userId, userId), eq(connectionsTable.provider, provider)))
    .limit(1);
  return row;
}

/**
 * Dieselbe Zeile OHNE die zwei Token-Spalten.
 *
 * Gemessen an der Produktion (05.09.2026): connections wurde 195'516x in 24.5
 * Tagen voll geladen, Ø 1'605 Byte — davon 1'046 Byte der verschluesselte
 * Zugangs-Token. Die meisten Leser wollen aber nur `meta` (Auto-Push,
 * Sync-Spur, Sperre, Chat-Kennung) oder `externalId`. Wer den Token braucht,
 * ruft weiter getConnection; der Typ hier hat die Felder nicht, tsc faengt
 * eine Verwechslung.
 */
const VERBINDUNG_OHNE_TOKEN = ohneSpalten(getTableColumns(connectionsTable), ["accessTokenEnc", "refreshTokenEnc"] as const);
export async function getConnectionOhneToken(userId: string, provider: ConnectionProvider) {
  const [row] = await db
    .select(VERBINDUNG_OHNE_TOKEN)
    .from(connectionsTable)
    .where(and(eq(connectionsTable.userId, userId), eq(connectionsTable.provider, provider)))
    .limit(1);
  return row;
}

export async function upsertConnection(
  userId: string,
  provider: ConnectionProvider,
  data: {
    accessTokenEnc?: string | null;
    refreshTokenEnc?: string | null;
    expiresAt?: Date | null;
    externalId?: string | null;
    meta?: Record<string, unknown> | null;
  },
) {
  // Vorher: erst die volle Zeile lesen (1'605 Byte, Token inklusive), dann
  // schreiben. Zwei Round-Trips und ein Rennen zwischen zwei gleichzeitigen
  // Aufrufern. Jetzt ein INSERT ... ON CONFLICT ueber den Unique-Key
  // (user_id, provider): gesetzt wird genau, was uebergeben wurde — wie
  // vorher bei `set(data)` —, und zwar aus `excluded`, nicht aus einem
  // vorher gelesenen Stand.
  const eintraege = Object.entries(data).filter(([, v]) => v !== undefined) as [keyof typeof data, unknown][];
  const q = db.insert(connectionsTable).values({ userId, provider, ...Object.fromEntries(eintraege) });
  if (eintraege.length === 0) {
    await q.onConflictDoNothing({ target: [connectionsTable.userId, connectionsTable.provider] });
    return;
  }
  const set = Object.fromEntries(eintraege.map(([k]) => [k, sql`excluded.${sql.identifier(connectionsTable[k].name)}`]));
  await q.onConflictDoUpdate({ target: [connectionsTable.userId, connectionsTable.provider], set });
}

/**
 * Erneuerte Token speichern — nur, wenn noch das Token dasteht, mit dem
 * erneuert wurde.
 *
 * Trennt der Athlet, waehrend die Erneuerung laeuft, legte upsertConnection die
 * geloeschte Zeile wieder an: eine Verbindung, die er gerade beendet hat. Und
 * hat er in der Zwischenzeit neu verbunden, ueberschriebe das spaete Ergebnis
 * das frische Token. false = es galt nicht mehr.
 */
export async function ersetzeToken(
  userId: string,
  provider: ConnectionProvider,
  altesTokenEnc: string,
  neu: { accessTokenEnc: string; refreshTokenEnc?: string; expiresAt: Date | null },
): Promise<boolean> {
  const rows = await db
    .update(connectionsTable)
    .set(neu)
    .where(
      and(
        eq(connectionsTable.userId, userId),
        eq(connectionsTable.provider, provider),
        eq(connectionsTable.accessTokenEnc, altesTokenEnc),
      ),
    )
    .returning({ provider: connectionsTable.provider });
  return rows.length > 0;
}

// ── Kalender ────────────────────────────────────────────────────────────────
//
// DIE EINE STELLE, an der die Freigabe durchgesetzt wird.
//
// Der Athlet soll bestimmen koennen, dass der Coach den privaten Kalender NICHT
// sieht. Bei Google und Microsoft erteilt der Zustimmungsbildschirm das Recht
// technisch fuer ALLE Kalender — die Auswahl ist also eine Filterung in
// unserem Code. Damit ist sie nur so gut wie ihre schwaechste Aufrufstelle.
//
// Deshalb steht der Filter in der ABFRAGE, nicht im Aufrufer: `readEnabled`
// haengt als Bedingung am Join. Wer Termine liest, kann per Konstruktion keine
// aus einem gesperrten Kalender bekommen — auch wenn er den Filter vergisst.
// Das ist bewusst anders geloest als bei den Gesundheitsquellen, wo jeder
// Aufrufer selbst nach Quelle filtert.

export type KalenderZeile = typeof calendarsTable.$inferSelect;
export type KalenderTermin = typeof calendarEventsTable.$inferSelect;

/** ALLE Kalender eines Athleten — nur fuer die Einstellungsseite. */
export async function getAllCalendars(userId: string): Promise<KalenderZeile[]> {
  return db
    .select()
    .from(calendarsTable)
    .where(eq(calendarsTable.userId, userId))
    .orderBy(asc(calendarsTable.provider), asc(calendarsTable.name));
}

/** Nur die freigegebenen. Jeder Lese- und Sync-Pfad geht hierueber. */
export async function getReadableCalendars(userId: string): Promise<KalenderZeile[]> {
  return db
    .select()
    .from(calendarsTable)
    .where(and(eq(calendarsTable.userId, userId), eq(calendarsTable.readEnabled, true)))
    .orderBy(asc(calendarsTable.name));
}

/** Der eine Kalender, in den Trainings geschrieben werden — oder keiner. */
export async function getWriteTargetCalendar(userId: string): Promise<KalenderZeile | null> {
  const [row] = await db
    .select()
    .from(calendarsTable)
    .where(and(eq(calendarsTable.userId, userId), eq(calendarsTable.writeTarget, true)))
    .limit(1);
  return row ?? null;
}

/**
 * Kalenderliste eines Anbieters uebernehmen.
 *
 * Bestehende Zeilen behalten ihre Freigabe (COALESCE-Prinzip wie ueberall
 * sonst): ein Namenswechsel beim Anbieter darf die Entscheidung des Athleten
 * nicht zuruecksetzen. Neue Kalender kommen mit readEnabled=false herein —
 * wer einen Kalender hinzufuegt, hat ihn nicht automatisch freigegeben.
 */
export async function upsertCalendars(
  userId: string,
  provider: CalendarProvider,
  connectionId: string,
  liste: { externalId: string; name: string; timezone?: string | null; writable?: boolean }[],
): Promise<void> {
  for (const k of liste) {
    await db
      .insert(calendarsTable)
      .values({
        userId,
        provider,
        connectionId,
        externalId: k.externalId,
        name: k.name,
        timezone: k.timezone ?? null,
        writable: k.writable ?? false,
      })
      .onConflictDoUpdate({
        target: [calendarsTable.userId, calendarsTable.provider, calendarsTable.externalId],
        // NUR die Angaben des Anbieters aktualisieren — readEnabled und
        // writeTarget gehoeren dem Athleten und werden hier nie angefasst.
        set: { name: k.name, timezone: k.timezone ?? null, writable: k.writable ?? false },
      });
  }
  // Kalender, die es beim Anbieter nicht mehr gibt, verschwinden auch bei uns
  // — sonst bleibt eine Freigabe fuer etwas bestehen, das niemand mehr sieht.
  const ids = liste.map((k) => k.externalId);
  await db
    .delete(calendarsTable)
    .where(
      and(
        eq(calendarsTable.userId, userId),
        eq(calendarsTable.provider, provider),
        // notInArray statt eines selbst gebauten <> ALL: Drizzle expandiert ein
        // JS-Array in einem sql-Template zu einer Tupel-Liste (, ), und ALL
        // erwartet ein Array — das ergibt einen Syntaxfehler in Postgres.
        ids.length > 0 ? notInArray(calendarsTable.externalId, ids) : sql`true`,
      ),
    );
}

/**
 * Freigabe umschalten.
 *
 * `writeTarget` ist exklusiv: es kann hoechstens EIN Schreibziel geben, sonst
 * stuende dieselbe Einheit mehrfach im Kalender. Deshalb wird beim Setzen erst
 * ueberall geloescht und dann eines gesetzt — in DERSELBEN Transaktion, damit
 * ein Abbruch dazwischen nicht alle Ziele leert.
 *
 * Ein Kalender kann nur Schreibziel werden, wenn der Anbieter dort ueberhaupt
 * Schreibrechte gibt (writable) — sonst scheitert erst der spaetere Push, und
 * zwar unsichtbar im Hintergrund.
 */
export async function setCalendarAccess(
  userId: string,
  calendarId: string,
  // includeTitles gehoert hier ausdruecklich dazu. Es fehlte im Typ, obwohl
  // der Schalter in der Oberflaeche existiert und die Spalte da ist — zur
  // Laufzeit ging es gut, aber TypeScript konnte einen Tippfehler in diesem
  // Feld nicht mehr melden. Genau bei einer Zugriffs-Einstellung ist ein
  // stillschweigend ignoriertes Feld der teuerste denkbare Fehler.
  patch: {
    readEnabled?: boolean;
    includeTitles?: boolean;
    writeTarget?: boolean;
    raceSource?: boolean;
    racePriority?: string;
    raceSport?: string | null;
  },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const [kal] = await db
    .select()
    .from(calendarsTable)
    .where(and(eq(calendarsTable.id, calendarId), eq(calendarsTable.userId, userId)))
    .limit(1);
  if (!kal) return { ok: false, error: "Kalender nicht gefunden." };
  if (patch.writeTarget === true && !kal.writable) {
    return { ok: false, error: `In „${kal.name}" darfst du laut Anbieter nicht schreiben.` };
  }
  if (patch.racePriority != null && !["A", "B", "C"].includes(patch.racePriority)) {
    return { ok: false, error: "Priorität muss A, B oder C sein." };
  }
  // Sportart: dieselbe Schranke wie im Wettkampf-Formular auf /plan — nur
  // Haupt- und Zweitsportarten. Sonst liesse sich ueber den Kalender eine
  // Sportart setzen, die der Athlet ueber sein eigenes Formular nicht setzen
  // kann, und die Hybrid-/MX-Logik liefe auf einer Sportart, die er gar nicht
  // betreibt.
  let erlaubteSportarten: string[] = [];
  if (patch.raceSport !== undefined && patch.raceSport !== null) {
    const [p] = await db
      .select({ sport: athleteProfiles.sport, zweit: athleteProfiles.secondarySports })
      .from(athleteProfiles)
      .where(eq(athleteProfiles.userId, userId))
      .limit(1);
    erlaubteSportarten = [p?.sport, ...(Array.isArray(p?.zweit) ? p.zweit : [])].filter(
      (s): s is string => typeof s === "string" && s.length > 0,
    );
    if (!erlaubteSportarten.includes(patch.raceSport)) {
      return {
        ok: false,
        error: "Diese Sportart betreibst du laut Profil nicht — trag sie zuerst als Zweitsportart ein.",
      };
    }
  }
  // Ein Wettkampfkalender ohne Titel waere sinnlos: die Termine haetten keinen
  // Namen, und die uebernommenen Wettkaempfe hiessen alle gleich. Statt still
  // ein zweites Recht mitzuerteilen wird es hier verlangt — die Titel-Freigabe
  // ist die datenschutzrelevantere der beiden und gehoert bewusst gesetzt.
  if (patch.raceSource === true && !(patch.includeTitles ?? kal.includeTitles)) {
    return {
      ok: false,
      error: `Für einen Wettkampfkalender müssen auch die Titel freigegeben sein — sonst hätten die übernommenen Wettkämpfe keinen Namen.`,
    };
  }

  await db.transaction(async (tx) => {
    if (patch.writeTarget === true) {
      await tx
        .update(calendarsTable)
        .set({ writeTarget: false })
        .where(and(eq(calendarsTable.userId, userId), eq(calendarsTable.writeTarget, true)));
    }
    // Gesperrter oder titelloser Kalender kann per Konstruktion keine
    // Wettkaempfe mehr liefern — die Einstufung faellt dann mit.
    const aus = patch.readEnabled === false || patch.includeTitles === false;
    await tx
      .update(calendarsTable)
      .set(aus ? { ...patch, raceSource: false } : patch)
      .where(eq(calendarsTable.id, calendarId));

    // Wird die Einstufung aufgehoben, werden die bereits uebernommenen
    // Wettkaempfe NICHT geloescht, sondern nur abgekoppelt. Der Athlet hat sie
    // moeglicherweise hochgestuft oder mit einer Zielzeit versehen; ein
    // stilles Loeschen als Nebenwirkung eines Schalters waere Datenverlust.
    // Ab jetzt sind es normale, von Hand gepflegte Eintraege.
    if (aus || patch.raceSource === false) {
      await tx
        .update(racesTable)
        .set({ sourceCalendarId: null, sourceEventId: null })
        .where(and(eq(racesTable.userId, userId), eq(racesTable.sourceCalendarId, calendarId)));
    }

    // Aendert der Athlet die Sportart des Kalenders, sollen die bereits
    // uebernommenen Wettkaempfe mitziehen — aber NUR die, an denen niemand
    // etwas geaendert hat. Zwei Schranken, beide aus den Regeln oben:
    //   Regel 1: Vergangenes wird nicht mehr angefasst.
    //   Regel 2: eine bewusst gesetzte Sportart ueberlebt. "Bewusst gesetzt"
    //            heisst hier: sie weicht von der Hauptsportart ab, mit der der
    //            Import sie urspruenglich angelegt hat.
    if (patch.raceSport !== undefined && patch.raceSport !== null && !aus && patch.raceSource !== false) {
      const [p] = await tx
        .select({ sport: athleteProfiles.sport })
        .from(athleteProfiles)
        .where(eq(athleteProfiles.userId, userId))
        .limit(1);
      if (p?.sport) {
        await tx
          .update(racesTable)
          .set({ sport: patch.raceSport })
          .where(
            and(
              eq(racesTable.userId, userId),
              eq(racesTable.sourceCalendarId, calendarId),
              eq(racesTable.sport, p.sport),
              gte(racesTable.date, todayIsoZurich()),
            ),
          );
      }
    }
    // Sperrt der Athlet einen Kalender, verschwinden dessen Termine SOFORT —
    // nicht erst beim naechsten Abruf. Sonst bliebe der private Kalender bis
    // dahin im Coach-Kontext, obwohl er abgewaehlt wurde.
    if (patch.readEnabled === false) {
      await tx.delete(calendarEventsTable).where(eq(calendarEventsTable.calendarId, calendarId));
    }
  });
  return { ok: true };
}

// ── EIGENE ZEITANGABEN (tagesbloecke) ───────────────────────────────────────
//
// Was der Athlet dem Coach ueber seinen Tag sagt ("bis 17 Uhr Arbeit", "jeden
// Werktag"). Die Aufloesung auf einen Kalendertag liegt in lib/tagesbloecke.ts
// — hier nur Lesen und Schreiben, damit Achse, Kontext und Planung dieselbe
// Liste sehen.

export type TagesblockWerte = {
  title: string;
  date?: string | null;
  weekdays?: number[] | null;
  startTime?: string | null;
  endTime?: string | null;
  allDay?: boolean;
  note?: string | null;
  quelle?: string;
};

export async function getTagesbloecke(userId: string): Promise<Tagesblock[]> {
  return db
    .select()
    .from(tagesbloeckeTable)
    .where(eq(tagesbloeckeTable.userId, userId))
    .orderBy(asc(tagesbloeckeTable.createdAt));
}

/** Was in einem Zeitraum gilt — ueber die EINE Aufloesung aus lib/tagesbloecke.ts. */
export async function getTagesbloeckeAufgeloest(
  userId: string,
  vonIso: string,
  bisIso: string,
): Promise<TagesblockAufgeloest[]> {
  const zeilen = await getTagesbloecke(userId);
  return loeseZeitraum(zeilen, vonIso, bisIso);
}

export async function addTagesblock(userId: string, werte: TagesblockWerte): Promise<Tagesblock> {
  const [row] = await db
    .insert(tagesbloeckeTable)
    .values({
      userId,
      title: werte.title,
      date: werte.date ?? null,
      weekdays: werte.weekdays ?? null,
      startTime: werte.allDay ? null : (werte.startTime ?? null),
      endTime: werte.allDay ? null : (werte.endTime ?? null),
      allDay: werte.allDay ?? false,
      note: werte.note ?? null,
      quelle: werte.quelle ?? "chat",
    })
    .returning();
  return row;
}

/** Felder, die NICHT uebergeben werden, bleiben stehen (undefined = nicht anfassen). */
export async function updateTagesblock(
  userId: string,
  id: string,
  werte: Partial<TagesblockWerte>,
): Promise<Tagesblock | null> {
  const [row] = await db
    .update(tagesbloeckeTable)
    .set({
      ...(werte.title === undefined ? {} : { title: werte.title }),
      ...(werte.startTime === undefined ? {} : { startTime: werte.startTime }),
      ...(werte.endTime === undefined ? {} : { endTime: werte.endTime }),
      ...(werte.allDay === undefined ? {} : { allDay: werte.allDay }),
      ...(werte.weekdays === undefined ? {} : { weekdays: werte.weekdays }),
      ...(werte.date === undefined ? {} : { date: werte.date }),
      ...(werte.note === undefined ? {} : { note: werte.note }),
      updatedAt: new Date(),
    })
    .where(and(eq(tagesbloeckeTable.userId, userId), eq(tagesbloeckeTable.id, id)))
    .returning();
  return row ?? null;
}

/** true, wenn wirklich eine Zeile weg ist. Eine Regel nimmt ihre Ausnahmen mit (Cascade). */
export async function deleteTagesblock(userId: string, id: string): Promise<boolean> {
  const rows = await db
    .delete(tagesbloeckeTable)
    .where(and(eq(tagesbloeckeTable.userId, userId), eq(tagesbloeckeTable.id, id)))
    .returning({ id: tagesbloeckeTable.id });
  return rows.length > 0;
}

/**
 * Ausnahme zu einer Regel an EINEM Tag: entfaellt, oder andere Zeiten/Titel.
 *
 * Ersetzt eine bestehende Ausnahme desselben Tages — zwei Ausnahmen fuer
 * denselben Tag waeren zwei Wahrheiten. Nicht angegebene Felder erbt die
 * Ausnahme von der Regel, damit "heute nur bis 15 Uhr" den Titel behaelt.
 */
export async function setzeTagesblockAusnahme(
  userId: string,
  regelId: string,
  date: string,
  werte: { entfaellt: true } | { entfaellt?: false; title?: string; startTime?: string | null; endTime?: string | null; allDay?: boolean },
): Promise<Tagesblock | null> {
  const [regel] = await db
    .select()
    .from(tagesbloeckeTable)
    .where(and(eq(tagesbloeckeTable.userId, userId), eq(tagesbloeckeTable.id, regelId), isNull(tagesbloeckeTable.date)));
  if (!regel || !regel.weekdays || regel.weekdays.length === 0) return null;
  await db
    .delete(tagesbloeckeTable)
    .where(and(eq(tagesbloeckeTable.userId, userId), eq(tagesbloeckeTable.regelId, regelId), eq(tagesbloeckeTable.date, date)));
  const entfaellt = werte.entfaellt === true;
  const allDay = entfaellt ? regel.allDay : (werte.allDay ?? regel.allDay);
  const [row] = await db
    .insert(tagesbloeckeTable)
    .values({
      userId,
      regelId,
      date,
      entfaellt,
      title: entfaellt ? regel.title : werte.title || regel.title,
      startTime: allDay ? null : entfaellt ? regel.startTime : (werte.startTime ?? regel.startTime),
      endTime: allDay ? null : entfaellt ? regel.endTime : (werte.endTime ?? regel.endTime),
      allDay,
      quelle: regel.quelle,
    })
    .returning();
  return row ?? null;
}

/**
 * Termine im Zeitraum — AUSSCHLIESSLICH aus freigegebenen Kalendern.
 *
 * Der Join auf `readEnabled` ist die eigentliche Schutzmassnahme. Selbst gesetzt
 * wird hier nichts gefiltert, was der Aufrufer vergessen koennte.
 *
 * `ownedByUs` bleibt standardmaessig draussen: unsere eigenen gespiegelten
 * Trainings sind keine fremde Verpflichtung, und der Coach wuerde sonst um
 * seinen eigenen Eintrag herumplanen.
 */
export async function getCalendarEvents(
  userId: string,
  vonIso: string,
  bisIso: string,
  opts: { inklusiveEigene?: boolean } = {},
): Promise<(KalenderTermin & { kalenderName: string })[]> {
  const rows = await db
    .select({ e: calendarEventsTable, name: calendarsTable.name })
    .from(calendarEventsTable)
    .innerJoin(calendarsTable, eq(calendarEventsTable.calendarId, calendarsTable.id))
    .where(
      and(
        eq(calendarEventsTable.userId, userId),
        eq(calendarsTable.readEnabled, true),
        opts.inklusiveEigene ? sql`true` : eq(calendarEventsTable.ownedByUs, false),
        lte(calendarEventsTable.startDate, bisIso),
        gte(calendarEventsTable.endDate, vonIso),
      ),
    )
    .orderBy(asc(calendarEventsTable.startDate), asc(calendarEventsTable.startTime))
    .limit(300);
  return rows.map((r) => ({ ...r.e, kalenderName: r.name }));
}

/** Termine eines Kalenders ersetzen — der Abruf ist die Wahrheit. */
export async function replaceCalendarEvents(
  userId: string,
  calendarId: string,
  vonIso: string,
  bisIso: string,
  termine: Omit<typeof calendarEventsTable.$inferInsert, "userId" | "calendarId">[],
): Promise<void> {
  await db.transaction(async (tx) => {
    // Nur das abgerufene Fenster leeren, nicht die ganze Historie — ausserhalb
    // liegende Termine hat dieser Lauf gar nicht gesehen.
    await tx
      .delete(calendarEventsTable)
      .where(
        and(
          eq(calendarEventsTable.calendarId, calendarId),
          lte(calendarEventsTable.startDate, bisIso),
          gte(calendarEventsTable.endDate, vonIso),
        ),
      );
    // Doppelte Kennungen abfangen, statt am Unique-Key zu scheitern.
    // Die Kennung kommt vom ANBIETER — wir kontrollieren sie nicht. Kaeme
    // eine zweimal (Wiederholungsserien sind der bekannte Fall, siehe
    // lib/calendar/caldav.ts), wuerde der Insert werfen und damit der GANZE
    // Kalender leer bleiben statt nur ein Termin zu fehlen. Der letzte
    // gewinnt — bei einer Serie ist das eine echte Instanz, keine Erfindung.
    const eindeutig = new Map(termine.map((t) => [t.externalId, t]));
    if (eindeutig.size > 0) {
      // ── UND DER ZWEITE WEG ZUM SELBEN UNIQUE-KEY ─────────────────────────
      //
      // Die Entdopplung oben faengt nur Doppel INNERHALB eines Abrufs. Es gibt
      // einen zweiten Weg, und der hat in Produktion zwoelf Tage lang einen
      // Kalender lahmgelegt: das DELETE raeumt nach DATUM ab
      // (startDate <= bis && endDate >= von), der Unique-Key gilt aber ueber
      // (calendarId, externalId). Zwei verschiedene Schluessel.
      //
      // Eine Zeile, die ausserhalb des Fensters liegt, ueberlebt das DELETE —
      // und kollidiert trotzdem, wenn der Anbieter dieselbe Kennung erneut
      // liefert. Belegt am 25.08.: der Apple-Kalender hatte vier jaehrliche
      // Wiederholungen mit Datum 2019 und 2022 gespeichert (CalDAV meldet den
      // Serien-Kopf mit dem URSPRUNGSdatum), Fenster war 25.08.-15.09. Der
      // Insert warf, und weil das eine Transaktion ist, blieb der GANZE
      // Kalender auf dem Stand vom 13.08. stehen.
      //
      // Ein Upsert loest beide Faelle: die ueberlebende Zeile wird
      // aktualisiert statt zu kollidieren. Der Umweg "zusaetzlich nach
      // externalId loeschen" waere eine zweite Stelle, an der die Schluessel
      // wieder auseinanderlaufen koennen.
      await tx
        .insert(calendarEventsTable)
        .values([...eindeutig.values()].map((t) => ({ ...t, userId, calendarId })))
        .onConflictDoUpdate({
          target: [calendarEventsTable.calendarId, calendarEventsTable.externalId],
          set: {
            startDate: sql`excluded.start_date`,
            startTime: sql`excluded.start_time`,
            endDate: sql`excluded.end_date`,
            endTime: sql`excluded.end_time`,
            allDay: sql`excluded.all_day`,
            busy: sql`excluded.busy`,
            title: sql`excluded.title`,
            location: sql`excluded.location`,
            ownedByUs: sql`excluded.owned_by_us`,
            updatedAt: new Date(),
          },
        });
    }
    await tx.update(calendarsTable).set({ lastSyncedAt: new Date(), lastError: null }).where(eq(calendarsTable.id, calendarId));
  });
}

/** Wie viele Termine im Zwischenspeicher liegen — nur fuer die Anzeige. */
export async function countCalendarEvents(calendarId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(calendarEventsTable)
    .where(eq(calendarEventsTable.calendarId, calendarId));
  return row?.n ?? 0;
}

/**
 * Die Termine EINES Kalenders — fuer die Anzeige auf /verbindungen.
 *
 * Bis hierher stand dort nur eine Zahl. Was der Coach tatsaechlich sieht, war
 * damit nirgends nachpruefbar: weder ob die Titel-Freigabe wirkt (ohne sie
 * steht "belegt" statt des Termins), noch ob ein Kalender die richtigen
 * Termine liefert. Bei einer Einstellung, die entscheidet, welche privaten
 * Termine ein Sprachmodell zu sehen bekommt, ist das die wichtigere Haelfte.
 *
 * Bewusst DIESELBE Abfrage-Form wie getCalendarEvents: gezeigt wird, was auch
 * gelesen wird — kein zweiter Weg, der auseinanderlaufen koennte.
 */
export async function listCalendarEvents(
  calendarId: string,
  limit = 25,
): Promise<{ title: string | null; startDate: string; startTime: string | null; allDay: boolean; location: string | null }[]> {
  return db
    .select({
      title: calendarEventsTable.title,
      startDate: calendarEventsTable.startDate,
      startTime: calendarEventsTable.startTime,
      allDay: calendarEventsTable.allDay,
      location: calendarEventsTable.location,
    })
    .from(calendarEventsTable)
    .where(eq(calendarEventsTable.calendarId, calendarId))
    .orderBy(calendarEventsTable.startDate, calendarEventsTable.startTime)
    .limit(limit);
}

export async function markCalendarError(calendarId: string, fehler: string): Promise<void> {
  await db
    .update(calendarsTable)
    .set({ lastSyncedAt: new Date(), lastError: fehler.slice(0, 300) })
    .where(eq(calendarsTable.id, calendarId));
}

/** Beim Trennen einer Kalender-Verbindung: Kalender und Termine mit entfernen. */
export async function deleteCalendarsForProvider(userId: string, provider: CalendarProvider): Promise<void> {
  // calendar_events haengt per ON DELETE CASCADE an calendars.
  await db
    .delete(calendarsTable)
    .where(and(eq(calendarsTable.userId, userId), eq(calendarsTable.provider, provider)));
}

// Für Auto-Sync beim Dashboard-Laden (lib/sync.ts): verhindert, dass jeder
// Seitenaufruf einen neuen API-Call auslöst.
export async function markConnectionSynced(userId: string, provider: ConnectionProvider) {
  await db
    .update(connectionsTable)
    .set({ lastSyncedAt: new Date() })
    .where(and(eq(connectionsTable.userId, userId), eq(connectionsTable.provider, provider)));
}

// Steuert, ob watch-eligible Einheiten nach einer Plan-Regenerierung
// automatisch auf die Garmin-Uhr gepusht werden, oder erst nach manueller
// Freigabe auf /plan warten (siehe lib/garminWorkouts.ts, /verbindungen).
// Liegt in connections.meta statt einer eigenen Spalte — analog zu anderen
// provider-spezifischen Zusatzfeldern (z.B. Telegram/WhatsApp-Linkdaten).
// Gibt es uhr-taugliche Einheiten im genauen 7-Tage-Fenster, die auf ihren
// Push warten? Speist das Aufhol-Netz in lib/proactive.ts — bewusst NUR
// "pending_approval" (nicht "push_failed"): ein dauerhaft scheiternder Push
// darf nicht alle 10 Minuten einen neuen Garmin-Login-Versuch ausloesen
// (inoffizielle Schnittstelle, Anti-Bot-Systeme).
/**
 * `heuteIso` kommt vom Aufrufer in der ZEITZONE DES ATHLETEN (lib/proactive.ts
 * rechnet sie ohnehin). Ohne Angabe wie bisher Zuerich — fuer die heutigen
 * Konten identisch, fuer einen Athleten in New York laege "heute" sonst bis
 * zu sechs Stunden daneben, waehrend der Kalenderpfad laengst richtig rechnet.
 */
export async function hasPendingWatchWorkouts(userId: string, heuteIso?: string): Promise<boolean> {
  const today =
    heuteIso ??
    new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const end = new Date(Date.parse(today + "T12:00:00Z") + 6 * 86_400_000).toISOString().slice(0, 10);
  const [row] = await db
    .select({ id: plannedWorkouts.id })
    .from(plannedWorkouts)
    .where(
      and(
        eq(plannedWorkouts.userId, userId),
        eq(plannedWorkouts.watchEligible, true),
        // AUCH fehlgeschlagene, solange Versuche uebrig sind. Vorher blieb eine
        // Zeile, die einmal auf "push_failed" landete, fuer immer liegen —
        // eine abgelaufene Sitzung im falschen Moment hiess: die Aenderung
        // erreicht die Uhr nie.
        or(
          eq(plannedWorkouts.watchStatus, "pending_approval"),
          and(
            eq(plannedWorkouts.watchStatus, "push_failed"),
            lt(plannedWorkouts.watchPushAttempts, WATCH_PUSH_MAX_VERSUCHE),
          ),
        ),
        gte(plannedWorkouts.date, today),
        lte(plannedWorkouts.date, end),
      ),
    )
    .limit(1);
  return !!row;
}

/**
 * Die Einheiten, die zwischen zwei Tagen (beide eingeschlossen) auf der Uhr
 * liegen — mit dem, was die Pruefung ihrer Struktur braucht
 * (lib/uhr/strukturPruefung.ts uhrNachbesserungNoetig). Fuer das Aufhol-Netz
 * im proaktiven Lauf: eine falsche Struktur auf der Uhr soll nicht bis zur
 * naechsten Planaenderung liegen bleiben.
 */
export async function getGepushteUhrZeilen(userId: string, vonIso: string, bisIso: string) {
  return db
    .select({
      id: plannedWorkouts.id,
      date: plannedWorkouts.date,
      // Der Titel sagt, ob es ein Leistungstest ist (lib/uhr/testZiel.ts).
      title: plannedWorkouts.title,
      detail: plannedWorkouts.detail,
      durationMin: plannedWorkouts.durationMin,
      arbeitMin: plannedWorkouts.arbeitMin,
      sessionTyp: plannedWorkouts.sessionTyp,
      watchEligible: plannedWorkouts.watchEligible,
      watchPlan: plannedWorkouts.watchPlan,
    })
    .from(plannedWorkouts)
    .where(
      and(
        eq(plannedWorkouts.userId, userId),
        eq(plannedWorkouts.watchEligible, true),
        eq(plannedWorkouts.watchStatus, "pushed"),
        gte(plannedWorkouts.date, vonIso),
        lte(plannedWorkouts.date, bisIso),
      ),
    );
}

export async function getGarminAutoPush(userId: string): Promise<boolean> {
  const conn = await getConnectionOhneToken(userId, "garmin");
  const meta = (conn?.meta as Record<string, unknown> | null) ?? null;
  return meta?.autoPushWorkouts === true;
}

export async function setGarminAutoPush(userId: string, enabled: boolean): Promise<void> {
  // Atomar statt lesen-aendern-schreiben (22.12.2026): in meta steht auch,
  // ueber welchen Weg das Konto verbunden ist (lib/garminWeg.ts). Ein
  // gleichzeitiger Schreiber durfte diese Marke nie verlieren.
  const neu = { autoPushWorkouts: enabled };
  await db
    .insert(connectionsTable)
    .values({ userId, provider: "garmin", meta: neu })
    .onConflictDoUpdate({
      target: [connectionsTable.userId, connectionsTable.provider],
      set: { meta: sql`coalesce(${connectionsTable.meta}, '{}'::jsonb) || ${JSON.stringify(neu)}::jsonb` },
    });
}

// Wartezustand zwischen "erstes Essensfoto geschickt" und "Zeigefinger-Länge
// als Antwort erhalten" (siehe lib/telegram.ts) — analog zu getGarminAutoPush
// in connections.meta abgelegt (Telegram-Verbindung), NICHT das Bild selbst
// (nur Telegrams file_id, klein, jederzeit über die Bot-API erneut abrufbar).
export type PendingMealCalibration = { fileId: string };

export async function getPendingMealCalibration(userId: string): Promise<PendingMealCalibration | null> {
  const conn = await getConnectionOhneToken(userId, "telegram");
  const meta = (conn?.meta as Record<string, unknown> | null) ?? null;
  const pending = meta?.pendingMealCalibration;
  return pending && typeof pending === "object" && typeof (pending as PendingMealCalibration).fileId === "string"
    ? (pending as PendingMealCalibration)
    : null;
}

export async function setPendingMealCalibration(userId: string, fileId: string): Promise<void> {
  const conn = await getConnectionOhneToken(userId, "telegram");
  const meta = { ...((conn?.meta as Record<string, unknown> | null) ?? {}), pendingMealCalibration: { fileId } };
  await upsertConnection(userId, "telegram", { meta });
}

export async function clearPendingMealCalibration(userId: string): Promise<void> {
  const conn = await getConnectionOhneToken(userId, "telegram");
  const meta = { ...((conn?.meta as Record<string, unknown> | null) ?? {}) };
  delete meta.pendingMealCalibration;
  await upsertConnection(userId, "telegram", { meta });
}

export async function deleteConnection(userId: string, provider: ConnectionProvider) {
  await db
    .delete(connectionsTable)
    .where(and(eq(connectionsTable.userId, userId), eq(connectionsTable.provider, provider)));
}

// Löscht importierte Aktivitäten einer bestimmten Quelle (z.B. "Strava") beim
// Trennen der Verbindung — Datenhoheit/Lösch-Prinzip aus KONZEPT.md §3.2.
export async function deleteActivitiesBySource(userId: string, source: string) {
  await db
    .delete(activitiesTable)
    .where(and(eq(activitiesTable.userId, userId), eq(activitiesTable.source, source)));
}

// Einzelne Aktivitaeten einer Quelle ueber ihre Kennung beim Anbieter loeschen
// — fuer Strava, wenn der Athlet sie dort geloescht hat (Policy 6.3,
// lib/stravaLoeschung.ts). Gibt zurueck, wie viele Zeilen weg sind.
export async function deleteActivitiesByExternalIds(userId: string, source: string, externalIds: string[]): Promise<number> {
  if (externalIds.length === 0) return 0;
  const weg = await db
    .delete(activitiesTable)
    .where(
      and(
        eq(activitiesTable.userId, userId),
        eq(activitiesTable.source, source),
        inArray(activitiesTable.externalId, externalIds),
      ),
    )
    .returning({ id: activitiesTable.id });
  return weg.length;
}

// Steht diese Aktivitaet einer Quelle bei uns?
export async function hatAktivitaetMitKennung(userId: string, source: string, externalId: string): Promise<boolean> {
  const [zeile] = await db
    .select({ id: activitiesTable.id })
    .from(activitiesTable)
    .where(
      and(
        eq(activitiesTable.userId, userId),
        eq(activitiesTable.source, source),
        eq(activitiesTable.externalId, externalId),
      ),
    )
    .limit(1);
  return Boolean(zeile);
}

/** Mit welchen Garmin-Geraeten der Athlet seit einem Tag aufgezeichnet hat (lib/uhr/garminGeraete.ts). */
export async function getGarminGeraeteSeit(userId: string, abDatum: string): Promise<string[]> {
  const zeilen = await db
    .selectDistinct({ geraet: sql<string | null>`${activitiesTable.garminDetail} ->> 'geraet'` })
    .from(activitiesTable)
    .where(and(eq(activitiesTable.userId, userId), eq(activitiesTable.source, GARMIN_SOURCE), gte(activitiesTable.date, abDatum)));
  return zeilen.map((z) => z.geraet).filter((g): g is string => Boolean(g));
}

// Die Kennungen beim Anbieter aller Aktivitaeten einer Quelle ab einem Tag
// (Datum der Einheit, ISO). Der Abgleich nach dem Strava-Abruf vergleicht sie
// mit dem, was Strava fuer dasselbe Fenster geliefert hat.
export async function getExternalIdsSeit(userId: string, source: string, abDatum: string): Promise<string[]> {
  const zeilen = await db
    .select({ externalId: activitiesTable.externalId })
    .from(activitiesTable)
    .where(
      and(
        eq(activitiesTable.userId, userId),
        eq(activitiesTable.source, source),
        gte(activitiesTable.date, abDatum),
        isNotNull(activitiesTable.externalId),
      ),
    );
  return zeilen.map((z) => z.externalId).filter((k): k is string => typeof k === "string");
}

// Löscht ein Konto KOMPLETT — users-Zeile plus per ON DELETE CASCADE alles,
// was daran hängt (Profil, Verbindungen inkl. Tokens, Aktivitäten,
// Gesundheitsdaten, Pläne, Chat-Verlauf, Mahlzeiten, Gedächtnis, Wettkämpfe,
// Link-Codes, Versand-Protokoll).
//
// JEDE user_id-Spalte im Schema haengt per ON DELETE CASCADE; die vier
// updatedBy/createdBy/usedBy-Verweise sind bewusst "set null" (globale
// Einstellungen und verbrauchte Einladungscodes gehoeren nicht dem Athleten
// und ueberleben seine Loeschung).
//
// OHNE FESTE ZAHL, und das ist der Punkt: hier stand "Alle 11
// users-Referenzen ... geprüft, nicht angenommen", waehrend es tatsaechlich
// 23 sind. Eine Zahl im Kommentar veraltet lautlos und wird dann als Beleg
// gelesen. Die Pruefung steht jetzt in tests/kaskade.test.mjs und laeuft mit.
// Nur für die Admin-Ansicht gedacht.
export async function deleteUserCompletely(userId: string): Promise<void> {
  await db.delete(users).where(eq(users.id, userId));
}

export async function getUserIdByExternalId(provider: ConnectionProvider, externalId: string) {
  const [row] = await db
    .select({ userId: connectionsTable.userId })
    .from(connectionsTable)
    .where(and(eq(connectionsTable.provider, provider), eq(connectionsTable.externalId, externalId)))
    .limit(1);
  return row?.userId;
}

/**
 * Alle Konten, die OFFIZIELL mit diesem Garmin-Nutzer verbunden sind.
 *
 * Eine Liste statt einer Zeile: dieselbe Garmin-Uhr kann an zwei
 * sniixx-Konten haengen (Testkonto, neues Konto nach einem Neuanfang). Ein
 * Push traegt nur Garmins Nutzer-ID — mit `limit 1` bekaeme eines der beiden
 * zufaellig nichts. Verbindungen ueber den alten Weg tragen in external_id
 * eine E-Mail-Adresse und zaehlen hier nicht (lib/garminWeg.ts).
 */
export async function getGarminOffizielleNutzer(garminNutzerId: string): Promise<string[]> {
  const rows = await db
    .select({ userId: connectionsTable.userId })
    .from(connectionsTable)
    .where(
      and(
        eq(connectionsTable.provider, "garmin"),
        eq(connectionsTable.externalId, garminNutzerId),
        sql`${connectionsTable.meta} ->> 'weg' = 'offiziell'`,
      ),
    );
  return rows.map((r) => r.userId);
}

/**
 * Einzelne Schluessel in connections.meta der Garmin-Zeile setzen oder
 * entfernen, atomar und nur bei einer offiziellen Verbindung. Der Rest von
 * meta (Auto-Push, Sync-Spur, Sperren) bleibt, wie er im Moment des Schreibens
 * ist. Gibt false zurueck, wenn es keine solche Verbindung (mehr) gibt.
 */
export async function setzeGarminMeta(userId: string, werte: Record<string, unknown>): Promise<boolean> {
  // Als Postgres-Liste geschrieben ("{a,b}"): die Schluessel sind Konstanten aus dem Code.
  const weg = `{${Object.entries(werte).filter(([, v]) => v === null).map(([k]) => k).join(",")}}`;
  const neu = Object.fromEntries(Object.entries(werte).filter(([, v]) => v !== null && v !== undefined));
  const rows = await db
    .update(connectionsTable)
    .set({
      meta: sql`(coalesce(${connectionsTable.meta}, '{}'::jsonb) || ${JSON.stringify(neu)}::jsonb) - ${weg}::text[]`,
    })
    .where(
      and(
        eq(connectionsTable.userId, userId),
        eq(connectionsTable.provider, "garmin"),
        sql`${connectionsTable.meta} ->> 'weg' = 'offiziell'`,
      ),
    )
    .returning({ id: connectionsTable.id });
  return rows.length > 0;
}

// Zeit- statt zählbasiert: der Coach soll nicht den gesamten Chatverlauf
// zurücklesen, nur die letzten paar Tage — alles Wichtige darüber hinaus
// liegt ohnehin dauerhaft im strukturierten Gedächtnis (memory_entries),
// nicht im rohen Chatverlauf. sinceDays=4 ist der Nutzer-Wunsch; die 500er-
// Grenze ist nur ein technischer Schutz gegen einen pathologischen Ausreisser
// (z.B. hunderte Nachrichten an einem einzigen Tag), kein beabsichtigtes Limit.
// maxMessages begrenzt zusätzlich zur Zeitspanne, weil der Verlauf sonst der
// zweitgrösste Kostenfaktor im Chat ist: bei einem echten Konto lagen 78
// Nachrichten aus 4 Tagen bei ~8'300 Input-Tokens, die bei JEDER neuen
// Nachricht erneut mitgehen. Die Anzeige auf /coach nutzt bewusst ein
// höheres Limit als der Modell-Kontext (siehe app/coach/page.tsx) — der
// Athlet soll seinen Verlauf vollständig sehen, das Modell braucht nur den
// aktuellen Gesprächsfaden.
export async function getCoachMessages(userId: string, sinceDays = 4, maxMessages = 500) {
  const since = new Date();
  since.setDate(since.getDate() - sinceDays);
  const rows = await db
    .select()
    .from(coachMessages)
    .where(and(eq(coachMessages.userId, userId), gte(coachMessages.createdAt, since)))
    .orderBy(desc(coachMessages.createdAt))
    .limit(maxMessages);
  return rows.reverse();
}

/**
 * Was das Frage-Tor braucht (lib/gespraechsStand.ts), in drei schmalen Abfragen.
 *
 * Vom Coach kommen nur die Absaetze mit einer Frage oder einem Marker, sonst leerer Text: die Zeile
 * selbst muss dabei sein, weil zaehlt, ob zwischen Frage und Antwort noch etwas stand. Der Verlauf
 * eines Monats waere sonst bis zu 130 kB je Nachricht (Egress, siehe getActivities).
 */
export async function ladeFrageVerlauf(userId: string, tage: number) {
  const seit = new Date(Date.now() - tage * 86_400_000);
  const [zeilen, einheiten, [profil]] = await Promise.all([
    db
      .select({
        role: coachMessages.role,
        content: sql<string>`case when ${coachMessages.role} = 'user' then ${coachMessages.content} else (
          select coalesce(string_agg(a.t, chr(10) order by a.n), '') from unnest(string_to_array(${coachMessages.content}, chr(10))) with ordinality as a(t, n)
          where strpos(a.t, '?') > 0 or strpos(a.t, '[[') > 0) end`,
        createdAt: coachMessages.createdAt,
      })
      .from(coachMessages)
      .where(and(eq(coachMessages.userId, userId), gte(coachMessages.createdAt, seit)))
      .orderBy(desc(coachMessages.createdAt))
      .limit(FRAGE_VERLAUF_ZEILEN),
    db
      .select({
        id: activitiesTable.id,
        date: activitiesTable.date,
        title: activitiesTable.title,
        type: activitiesTable.type,
        distanceKm: activitiesTable.distanceKm,
        durationMin: activitiesTable.durationMin,
        avgHr: activitiesTable.avgHr,
        avgPaceMinPerKm: activitiesTable.avgPaceMinPerKm,
        source: activitiesTable.source,
        startedAt: activitiesTable.startedAt,
        createdAt: activitiesTable.createdAt,
        rpe: activitiesTable.rpe,
      })
      .from(activitiesTable)
      .where(and(eq(activitiesTable.userId, userId), OHNE_STRAVA, gte(activitiesTable.date, seit.toISOString().slice(0, 10))))
      .orderBy(desc(activitiesTable.date)),
    db
      .select({ beschwerden: athleteProfiles.beschwerden, timezone: athleteProfiles.timezone, sourcePriority: athleteProfiles.sourcePriority })
      .from(athleteProfiles)
      .where(eq(athleteProfiles.userId, userId))
      .limit(1),
  ]);
  return { zeilen: zeilen.reverse(), einheiten, profil: profil ?? null };
}
const FRAGE_VERLAUF_ZEILEN = 500;

/** Was der Coach seit `seit` geschrieben hat, nur die Absaetze mit einem dieser Woerter (Hinweis-Tor, lib/gespraechsStand.ts). */
export async function ladeCoachAbsaetze(userId: string, seit: Date, woerter: string): Promise<string[]> {
  const zeilen = await db
    .select({
      content: sql<string>`(select string_agg(a.t, chr(10) order by a.n) from unnest(string_to_array(${coachMessages.content}, chr(10))) with ordinality as a(t, n) where a.t ~* ${woerter})`,
    })
    .from(coachMessages)
    .where(and(eq(coachMessages.userId, userId), eq(coachMessages.role, "assistant"), gte(coachMessages.createdAt, seit), sql`${coachMessages.content} ~* ${woerter}`))
    .orderBy(desc(coachMessages.createdAt))
    .limit(COACH_ABSAETZE_NACHRICHTEN);
  return zeilen.map((z) => z.content);
}
const COACH_ABSAETZE_NACHRICHTEN = 100;

/** Nur dieses Feld: gebraucht am Schluss jeder Nachricht (lib/gespraechsStand.ts) und beim Schreiben des Plans. */
export async function ladeTextVorlieben(userId: string): Promise<TextVorliebe[]> {
  const [zeile] = await db.select({ v: athleteProfiles.textVorlieben }).from(athleteProfiles).where(eq(athleteProfiles.userId, userId)).limit(1);
  return normalisiereVorlieben(zeile?.v);
}

/**
 * Kam nach diesem Zeitpunkt noch eine Nachricht — vom Coach ODER vom Athleten?
 *
 * Fuer die Knoepfe in Telegram (lib/telegram.ts, handleKnopf): eine Antwort
 * gilt nur fuer die juengste Frage, wie die Chips im Web-Chat.
 */
export async function hatNachrichtNach(userId: string, seit: Date): Promise<boolean> {
  const [row] = await db
    .select({ id: coachMessages.id })
    .from(coachMessages)
    .where(and(eq(coachMessages.userId, userId), gt(coachMessages.createdAt, seit)))
    .limit(1);
  return Boolean(row);
}

/**
 * Das Empfinden der Einheiten, nach denen der Chatverlauf fragt ([[rpe: …]]).
 *
 * Die Skala im Web-Chat zeigt damit, was schon gewaehlt ist — auch wenn es
 * per Telegram oder von der Uhr kam. Nur EIGENE Einheiten; eine geloeschte
 * fehlt im Ergebnis, und die Skala faellt dann weg.
 */
export async function getRpeStand(
  userId: string,
  ids: string[],
  settings: PerformanceSettings | null = null,
): Promise<Record<string, { rpe: number | null; titel: string; offen?: boolean }>> {
  if (ids.length === 0) return {};
  const rows = await db
    .select({
      id: activitiesTable.id,
      rpe: activitiesTable.rpe,
      titel: activitiesTable.title,
      type: activitiesTable.type,
      durationMin: activitiesTable.durationMin,
      avgHr: activitiesTable.avgHr,
      rpeSource: activitiesTable.rpeSource,
      maxHr: sql<number | null>`(${activitiesTable.garminDetail}->>'maxHr')::float`,
    })
    .from(activitiesTable)
    .where(and(eq(activitiesTable.userId, userId), OHNE_STRAVA, inArray(activitiesTable.id, ids)));
  // offen: die Zahl passt nicht zum Puls und wartet auf seine Bestaetigung (R-130) — dann bleibt die Skala stehen.
  return Object.fromEntries(
    rows.map((r) => [
      r.id,
      { rpe: r.rpe, titel: r.titel, ...(rpeOffen({ ...r, title: r.titel, garminDetail: { maxHr: r.maxHr } }, settings) ? { offen: true } : {}) },
    ]),
  );
}

/**
 * Anzeigename aendern.
 *
 * NUR der Name. E-Mail und Passwort-Hash liegen in derselben Tabelle, sind
 * aber Zugangsmittel — sie haben in einem Werkzeug nichts verloren, das aus
 * Modellausgabe gespeist wird.
 */
export async function updateUserName(userId: string, name: string): Promise<void> {
  await db.update(users).set({ name }).where(eq(users.id, userId));
}

export async function addCoachMessage(userId: string, role: "user" | "assistant", content: string) {
  // Was der Coach schreibt, ohne Verweis auf die internen Grundlagen und ohne
  // Namen aus dem Code (lib/ausgabeFilter.ts). Was der Athlet schreibt, bleibt
  // Wort fuer Wort.
  if (role === "user") {
    await db.insert(coachMessages).values({ userId, role, content });
    return;
  }
  const { text, bereinigt } = pruefeAusgabe(content);
  if (bereinigt.length > 0) console.warn(`[ausgabefilter] ${userId}: ${bereinigt.join(", ")}`);
  await db.insert(coachMessages).values({ userId, role, content: text });
}

/**
 * Steht genau dieser Text des Coachs seit `seit` schon im Verlauf? Verglichen
 * wird die Fassung, die addCoachMessage speichert (nach pruefeAusgabe).
 */
export async function stehtImVerlauf(userId: string, content: string, seit: Date): Promise<boolean> {
  const [zeile] = await db
    .select({ id: coachMessages.id })
    .from(coachMessages)
    .where(
      and(
        eq(coachMessages.userId, userId),
        gte(coachMessages.createdAt, seit),
        eq(coachMessages.role, "assistant"),
        eq(coachMessages.content, pruefeAusgabe(content).text),
      ),
    )
    .limit(1);
  return Boolean(zeile);
}

/**
 * Nachrichten eines Zeitraums — mit id, damit sie einzeln loeschbar sind.
 *
 * Bewusst getrennt von getCoachMessages: das liefert den Verlauf FUER DAS
 * MODELL (gekuerzt, in Leserichtung, ohne ids). Hier geht es ums Aufraeumen,
 * und dafuer braucht es genau die ids und die Zeitstempel.
 */
export async function getCoachMessageRows(userId: string, seit: Date) {
  return db
    .select({
      id: coachMessages.id,
      role: coachMessages.role,
      content: coachMessages.content,
      createdAt: coachMessages.createdAt,
    })
    .from(coachMessages)
    .where(and(eq(coachMessages.userId, userId), gte(coachMessages.createdAt, seit)))
    .orderBy(asc(coachMessages.createdAt));
}

/** Woerter, die in jeder zweiten Nachricht stehen und bei der Suche nur Rauschen bringen. */
const SUCHE_OHNE = new Set("ich du er sie es wir ihr mein meine dein deine der die das den dem ein eine einen und oder mit von vom zu zum zur im in am an auf bei fuer für ist war hat habe hast wie was wann wo nicht noch auch".split(" "));

/** Die Suchwoerter eines Textstuecks — ab zwei Zeichen ("MX"), hoechstens acht. */
export function suchWoerter(text: string): string[] {
  const alle = text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 2);
  const ohne = alle.filter((w) => !SUCHE_OHNE.has(w));
  return [...new Set(ohne.length > 0 ? ohne : alle)].slice(0, 8);
}

/**
 * Aeltere Nachrichten zu einem Textstueck — fuer manage_memory 'search_chat'.
 *
 * Sortiert nach den getroffenen Woertern, die seltenen wiegen mehr, dann das Neueste zuerst:
 * "MX Januar Wiederholungen" soll die Nachricht ueber den Januar finden, auch wenn seither
 * hundertmal "MX" fiel. Ohne `text` alles im Zeitraum, in der Reihenfolge des Gespraechs.
 */
export async function sucheCoachMessages(
  userId: string,
  p: { text?: string; von: Date; bis?: Date; limit: number },
): Promise<{ role: string; content: string; createdAt: Date }[]> {
  const worte = suchWoerter(p.text ?? "");
  const felder = { role: coachMessages.role, content: coachMessages.content, createdAt: coachMessages.createdAt };
  const rahmen = and(
    eq(coachMessages.userId, userId),
    gte(coachMessages.createdAt, p.von),
    p.bis ? lte(coachMessages.createdAt, p.bis) : undefined,
  );
  if (worte.length === 0) {
    return db.select(felder).from(coachMessages).where(rahmen).orderBy(asc(coachMessages.createdAt)).limit(p.limit);
  }
  // Nur Buchstaben und Ziffern (suchWoerter): kein % und kein _ im Muster.
  const trifft = worte.map((w) => sql`${coachMessages.content} ilike ${"%" + w + "%"}`);
  const [zahl] = await db
    .select(Object.fromEntries(trifft.map((t, i) => [`w${i}`, sql<number>`(count(*) filter (where ${t}))::int`])))
    .from(coachMessages)
    .where(rahmen);
  const gewichtet = trifft.map((t, i) => sql`(case when ${t} then ${1 / Math.sqrt(Math.max(1, Number(zahl?.[`w${i}`] ?? 1)))}::float8 else 0 end)`);
  const punkte = sql<number>`(${sql.join(gewichtet, sql` + `)})`;
  return db
    .select(felder)
    .from(coachMessages)
    .where(and(rahmen, or(...trifft)))
    .orderBy(sql`${punkte} desc`, desc(coachMessages.createdAt))
    .limit(p.limit);
}

/**
 * Wann der Merk-Lauf (lib/merkLauf.ts) diesen Athleten zuletzt fertig gelesen hat.
 *
 * Aus derselben Zeile, die ihn auf einmal am Tag begrenzt (sent_notifications, wie
 * "plan-netz"): eine eigene Spalte braeuchte eine Migration.
 */
export async function letzterMerkLauf(userId: string): Promise<Date | null> {
  const [row] = await db
    .select({ am: sentNotifications.createdAt })
    .from(sentNotifications)
    .where(and(eq(sentNotifications.userId, userId), eq(sentNotifications.kind, "merk-lauf"), isNotNull(sentNotifications.confirmedAt)))
    .orderBy(desc(sentNotifications.createdAt))
    .limit(1);
  return row?.am ?? null;
}

/**
 * Loescht Nachrichten anhand ihrer ids — nur die des eigenen Athleten.
 *
 * Die userId-Bedingung ist hier keine Formsache: die ids kommen aus einem
 * Werkzeug-Aufruf, also aus Modellausgabe. Ohne sie koennte eine
 * halluzinierte oder eingeschleuste id fremde Nachrichten treffen.
 *
 * Gibt zurueck, wie viele Zeilen wirklich verschwunden sind — der Coach soll
 * die tatsaechliche Zahl nennen, nicht die erhoffte.
 */
export async function deleteCoachMessagesByIds(userId: string, ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  const weg = await db
    .delete(coachMessages)
    .where(and(eq(coachMessages.userId, userId), inArray(coachMessages.id, ids)))
    .returning({ id: coachMessages.id });
  return weg.length;
}

/**
 * Hat der Athlet in den letzten `tage` Tagen SELBST geschrieben?
 *
 * Bewusst nur `role = "user"`: proaktive Nachrichten sind selbst
 * assistant-Zeilen. Zählte man alle mit, wäre "das Konto ist in Benutzung"
 * ab der ersten verschickten Nachricht für immer wahr — die Nachricht würde
 * ihre eigene Voraussetzung erzeugen und der Kosten-Riegel wäre wirkungslos.
 */
/**
 * Wann der Athlet in den letzten Stunden selbst geschrieben hat — nur die
 * Zeitpunkte, kein Inhalt. Fuer den Wach-Beleg des Sync-Anstosses
 * (lib/syncAnstoss.ts): wer heute geschrieben hat, ist wach.
 */
export async function getEigeneNachrichtenZeiten(userId: string, stunden: number): Promise<Date[]> {
  const seit = new Date(Date.now() - stunden * 3_600_000);
  const rows = await db
    .select({ at: coachMessages.createdAt })
    .from(coachMessages)
    .where(and(eq(coachMessages.userId, userId), eq(coachMessages.role, "user"), gte(coachMessages.createdAt, seit)))
    .orderBy(asc(coachMessages.createdAt))
    .limit(50);
  return rows.map((r) => r.at);
}

/**
 * Welche GERAETE in den letzten Tagen Schlaf geliefert haben (ohne "Manuell").
 * Liefert nur Apple Health, kommt die Nacht ausschliesslich ueber die
 * Sync-App aufs Konto — dann hilft es, sie zu oeffnen.
 */
export async function getSchlafQuellenSeit(userId: string, seitIso: string): Promise<string[]> {
  const rows = await db
    .selectDistinct({ source: healthMetrics.source })
    .from(healthMetrics)
    .where(
      and(
        eq(healthMetrics.userId, userId),
        gte(healthMetrics.date, seitIso),
        isNotNull(healthMetrics.sleepHours),
        ne(healthMetrics.source, MANUAL_SOURCE),
      ),
    );
  return rows.map((r) => r.source).sort();
}

export async function hatAthletKuerzlichGeschrieben(userId: string, tage: number): Promise<boolean> {
  const seit = new Date();
  seit.setDate(seit.getDate() - tage);
  const rows = await db
    .select({ id: coachMessages.id })
    .from(coachMessages)
    .where(
      and(
        eq(coachMessages.userId, userId),
        eq(coachMessages.role, "user"),
        gte(coachMessages.createdAt, seit),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/**
 * Ist das Konto in Benutzung — fuer die Frage, ob ein Konto OHNE Messenger
 * proaktive Nachrichten im Web-Chat bekommt (lib/deliver.ts)?
 *
 * Geschrieben haben ALLEIN reichte nicht (Befund 31.10.2026): wer die
 * Einrichtung abschliesst, schreibt dabei keine Chat-Nachricht. Die
 * Willkommensnachricht versprach ihm "morgen frueh melde ich mich mit deinem
 * ersten Morgengruss" — und dann kam nichts, weil das Konto als unbenutzt
 * galt. Der Abschluss der Einrichtung zaehlt deshalb mit, fuer dieselbe
 * Frist.
 */
export async function istKontoKuerzlichAktiv(userId: string, tage: number): Promise<boolean> {
  if (await hatAthletKuerzlichGeschrieben(userId, tage)) return true;
  const seit = new Date(Date.now() - tage * 86_400_000);
  const [row] = await db
    .select({ am: athleteProfiles.setupCompletedAt })
    .from(athleteProfiles)
    .where(and(eq(athleteProfiles.userId, userId), gte(athleteProfiles.setupCompletedAt, seit)))
    .limit(1);
  return Boolean(row);
}

// "Von vorne beginnen": löscht alles, was der Coach über den Athleten gelernt
// hat (Chat-Verlauf + Freitext-Angaben), NICHT aber Sportart/Level (Basis-
// Einstellung, kein "Wissen") oder synchronisierte Geräte-/Wettkampfdaten
// (objektive Fakten, keine Annahmen). Setzt coachIntroCompleted zurück, damit
// die Kennenlernphase (siehe app/kennenlernen/page.tsx) erneut greift.
export async function resetCoachKnowledge(userId: string) {
  await db.delete(coachMessages).where(eq(coachMessages.userId, userId));
  await db.delete(memoryEntries).where(eq(memoryEntries.userId, userId));
  await db.delete(plannedWorkouts).where(eq(plannedWorkouts.userId, userId));
  await db
    .update(athleteProfiles)
    .set({
      goal: "",
      experience: "",
      constraints: "",
      preferences: "",
      methodologyPreference: "",
      coachIntroCompleted: false,
      // Der Neustart fuehrt in die Einrichtung (/einrichten) — ab Schritt 3:
      // Geraete und Koerperdaten bleiben, deshalb gilt "koerper" als erledigt.
      // setup_completed_at bleibt bewusst stehen — es ist der Anker der
      // Probezeit, und ein Neustart des Kennenlernens startet die nicht neu.
      setupSchritt: "koerper",
      planPhaseLabel: null,
      planPhaseFocus: null,
      planPhaseWoche: null,
      planMacroOutlook: null,
      // DAS WOCHENSKELETT IST GELERNTES, keine Basis-Einstellung — es ist die
      // Summe dessen, was im Gespraech vereinbart wurde. Es blieb bis zum
      // 26.10.2026 stehen: Noe fing am 26.09. nach dem Ende von Motocross von
      // vorne an (neue Sportart Rad), und im ersten neuen Plan stand wieder
      // "MX Technik" — der feste MX-Termin aus dem alten Skelett, den die
      // Normalisierung bei jedem Neuaufbau als Fixtermin erzwingt. Die
      // Einrichtung fuehrt Teil-Aenderungen zusammen (mergeSkelett) und haette
      // den alten Dienstag nie entfernt.
      trainingSkeleton: null,
      // Ebenso der gemerkte Stand eines kurz zuvor geleerten Skeletts (letzter_sportwechsel.
      // skelettFolge, 30.11.2026) — sonst braechte ihn der naechste Sportwechsel zurueck.
      letzterSportwechsel: sql`${athleteProfiles.letzterSportwechsel} - 'skelettFolge'`,
      // Die Antworten der Aufnahme werden neu gefragt; seit wann das Konto darunter faellt, bleibt
      // (lib/aufnahme.ts). Ein Bestandskonto hat kein `ab` und bekommt hier auch keins.
      aufnahme: sql`case when ${athleteProfiles.aufnahme} ? 'ab' then jsonb_build_object('ab', ${athleteProfiles.aufnahme} -> 'ab', 'kalibrierung', coalesce(${athleteProfiles.aufnahme} -> 'kalibrierung', '{}'::jsonb)) else null end`,
    })
    .where(eq(athleteProfiles.userId, userId));
}

export async function addMeal(
  userId: string,
  meal: { dish: string; calories: number; protein: number; carbs: number; fat: number; verdict: string; tip: string; source?: string },
  // Optionaler Zeitpunkt: erzählt der Athlet im Chat von einer Mahlzeit, die
  // er heute Mittag hatte, gehört sie auf diesen Zeitpunkt und nicht auf
  // "jetzt" — sonst stimmt die Tagesreihenfolge nicht.
  createdAt?: Date,
) {
  const [row] = await db
    .insert(mealsTable)
    .values({ userId, ...meal, ...(createdAt ? { createdAt } : {}) })
    .returning({ id: mealsTable.id });
  return row.id;
}

// Korrigiert eine bereits erfasste Mahlzeit (falsche Schätzung, Nachtrag).
export async function updateMeal(
  userId: string,
  mealId: string,
  patch: Partial<{ dish: string; calories: number; protein: number; carbs: number; fat: number; verdict: string; tip: string }>,
) {
  const result = await db
    .update(mealsTable)
    .set(patch)
    .where(and(eq(mealsTable.userId, userId), eq(mealsTable.id, mealId)))
    .returning({ id: mealsTable.id });
  return result.length > 0;
}

export async function deleteMeal(userId: string, mealId: string) {
  const result = await db
    .delete(mealsTable)
    .where(and(eq(mealsTable.userId, userId), eq(mealsTable.id, mealId)))
    .returning({ id: mealsTable.id });
  return result.length > 0;
}

/**
 * EINE Mahlzeit, unabhaengig vom Tag.
 *
 * Fuer den Loesch-Riegel in lib/mealTool.ts: der muss wissen, WANN der Eintrag
 * angelegt wurde und WIE er heisst, bevor er ihn wegwerfen laesst. Ueber
 * getMealsForDay ginge das nicht — eine rueckdatierte Mahlzeit von gestern
 * steht dort nicht drin, und genau die ist die schutzbeduerftigste.
 */
export async function getMealById(userId: string, mealId: string) {
  const [row] = await db
    .select({ id: mealsTable.id, dish: mealsTable.dish, calories: mealsTable.calories, createdAt: mealsTable.createdAt })
    .from(mealsTable)
    .where(and(eq(mealsTable.userId, userId), eq(mealsTable.id, mealId)))
    .limit(1);
  return row ?? null;
}

// Für den Nährstoff-Check (app/api/cron/nutrition-check) — alle über Fotos
// geloggten Mahlzeiten eines Kalendertags. dayStart/dayEnd als Date statt
// ISO-String, damit der Aufrufer die Tagesgrenze in der richtigen Zeitzone
// (Europe/Zurich) bestimmen kann — meals.createdAt ist ein Timestamp, kein
// Datums-Text wie bei activities.
// Für den Ernährungsspeicher (lib/nutritionStore.ts): alle Mahlzeiten eines
// Zeitraums, aufsteigend — daraus werden Tages- und Wochensummen gebildet.
// Tagessumme aus einer externen Ernaehrungs-App (Cronometer -> Apple Health).
//
// UPSERT statt insert: der iOS-Kurzbefehl laeuft ggf. mehrmals taeglich und
// schickt dann jedes Mal die aktualisierte Tagessumme. Ohne diese Ersetzung
// haette der Tag am Abend fuenf Eintraege — jeder davon eine VOLLE Tagessumme.
export async function upsertDailyNutrition(
  userId: string,
  source: string,
  dayStart: Date,
  dayEnd: Date,
  werte: { calories: number; protein: number; carbs: number; fat: number },
  /** Alle weiteren Naehrwerte der App (Wasser, Natrium, Koffein …) — null, wenn die App nur die vier Grosswerte liefert. */
  naehrstoffe: Naehrstoffe | null = null,
): Promise<"neu" | "aktualisiert"> {
  const [vorhanden] = await db
    .select({ id: mealsTable.id })
    .from(mealsTable)
    .where(
      and(
        eq(mealsTable.userId, userId),
        eq(mealsTable.source, source),
        gte(mealsTable.createdAt, dayStart),
        lt(mealsTable.createdAt, dayEnd),
      ),
    )
    .limit(1);

  const inhalt = {
    dish: `Tagesbilanz aus ${source}`,
    calories: Math.round(werte.calories),
    protein: Math.round(werte.protein),
    carbs: Math.round(werte.carbs),
    fat: Math.round(werte.fat),
    naehrstoffe,
    verdict: `Vollstaendige Tagessumme aus ${source} — ersetzt die geschaetzten Einzeleintraege dieses Tages.`,
    tip: "Aus deiner Ernaehrungs-App uebernommen, nicht geschaetzt.",
  };

  if (vorhanden) {
    await db.update(mealsTable).set(inhalt).where(eq(mealsTable.id, vorhanden.id));
    return "aktualisiert";
  }
  // Eine Millisekunde VOR dem Tagesende: die Tagesbilanz soll innerhalb des
  // Tages als letzter Eintrag stehen. Genau auf dayEnd waere sie ausserhalb —
  // alle Abfragen (auch die hier drueber) grenzen mit "< dayEnd" ab, die Zeile
  // waere also weder wiederfindbar (Duplikat bei jedem Versand) noch auf
  // /ernaehrung sichtbar.
  await db.insert(mealsTable).values({ userId, source, ...inhalt, createdAt: new Date(dayEnd.getTime() - 1) });
  return "neu";
}

/** Die Tagessumme EINER Quelle entfernen: in der App dort steht an diesem Tag nichts mehr. */
export async function loescheTagesbilanz(userId: string, source: string, dayStart: Date, dayEnd: Date): Promise<void> {
  await db
    .delete(mealsTable)
    .where(and(eq(mealsTable.userId, userId), eq(mealsTable.source, source), gte(mealsTable.createdAt, dayStart), lt(mealsTable.createdAt, dayEnd)));
}

export async function getMealsForRange(userId: string, from: Date, to: Date) {
  return db
    .select()
    .from(mealsTable)
    .where(and(eq(mealsTable.userId, userId), gte(mealsTable.createdAt, from), lt(mealsTable.createdAt, to)))
    .orderBy(mealsTable.createdAt);
}

export async function getMealsForDay(userId: string, dayStart: Date, dayEnd: Date) {
  return db
    .select()
    .from(mealsTable)
    .where(and(eq(mealsTable.userId, userId), gte(mealsTable.createdAt, dayStart), lt(mealsTable.createdAt, dayEnd)))
    .orderBy(mealsTable.createdAt);
}


// --- Garmins eigene Trainingsanalyse (lib/garminMetrics.ts) ---
// Ein Eintrag pro Tag und Nutzer; ein erneuter Sync desselben Tages
// aktualisiert die Zeile, statt eine zweite anzulegen.
export async function upsertGarminSnapshot(
  userId: string,
  date: string,
  payload: Record<string, unknown>,
): Promise<void> {
  await db
    .insert(garminMetrics)
    .values({ userId, date, payload })
    .onConflictDoUpdate({
      target: [garminMetrics.userId, garminMetrics.date],
      set: { payload, fetchedAt: new Date() },
    });
}

/**
 * Neuester Schnappschuss — das ist der Stand, den der Coach zu sehen bekommt.
 *
 * Der letzte Lauf wird hier dazugeschrieben, nicht beim Ablegen: Garmin schickt die
 * VO2max und die Einheiten getrennt, gespeichert waere er am naechsten Lauf veraltet.
 * Gebraucht wird er nur, wenn Lauf- und Rad-Zahl gleich sind (vo2maxLaufHinweis,
 * lib/garminMetrics.ts).
 */
export async function getLatestGarminSnapshot(userId: string, sicht: SichtOpts = {}) {
  const [row] = await db
    .select()
    .from(garminMetrics)
    .where(and(eq(garminMetrics.userId, userId), sicht.bis ? lte(garminMetrics.date, sicht.bis) : undefined))
    .orderBy(desc(garminMetrics.date))
    .limit(1);
  if (!row) return null;
  const { vo2maxRunning, vo2maxCycling } = row.payload;
  if (typeof vo2maxRunning !== "number" || vo2maxRunning !== vo2maxCycling) return row;
  return { ...row, payload: { ...row.payload, letzterLauf: await getLetzterLauf(userId, sicht) } };
}

/** Verlauf fuer Trendanzeigen (VO2max, Readiness) auf /analytics. */
/**
 * Die Schnappschuesse der letzten `tage` Kalendertage, neueste zuerst.
 *
 * NACH DATUM, nicht nach Zeilenzahl — und das ist seit dem Prognose-Nachladen
 * keine Feinheit mehr: der Jahres-Endpunkt legt fuer Tage OHNE Schnappschuss
 * eine Zeile an (nur die vier Zeiten). Mit einer Zeilengrenze haetten diese
 * Zeilen echte Schnappschuesse aus dem Fenster gedraengt, und auf /analytics
 * waeren VO2max- und Readiness-Verlauf am hinteren Ende stillschweigend
 * kuerzer geworden. Der Aufrufer denkt ohnehin in Tagen (Math.max(60,
 * fensterTage)); die Zeilenzahl war nur zufaellig dieselbe Zahl.
 *
 * `heute` gibt der Aufrufer in der Zeitzone des Athleten mit; ohne Angabe
 * gilt Zurich wie bei den uebrigen Tagesgrenzen dieser Datei.
 *
 * Ohne den Tag in Viertelstunden (lib/garminTag.ts): kein Trend liest ihn, und
 * ueber 60 Tage waere er der groesste Teil der Antwort.
 */
export async function getGarminSnapshots(userId: string, tage = 60, heute?: string, sicht: SichtOpts = {}) {
  const von = shiftIsoDate(heute ?? todayIsoZurich(), -(Math.max(1, tage) - 1));
  return db
    .select({ ...getTableColumns(garminMetrics), payload: sql<Record<string, unknown>>`${garminMetrics.payload} - 'verlauf'` })
    .from(garminMetrics)
    .where(and(eq(garminMetrics.userId, userId), gte(garminMetrics.date, von), sicht.bis ? lte(garminMetrics.date, sicht.bis) : undefined))
    .orderBy(desc(garminMetrics.date));
}

/**
 * Die Geraete-VO2max je Tag (Laufen, Rad) aus denselben Schnappschuessen — nur die
 * zwei Zahlen, nicht der ganze Schnappschuss (der ist einige Kilobyte je Tag). Fuer den
 * Trend (lib/execution.ts vo2Trend), den der Masters-Block im Chat als Anzeichen eines
 * Entwicklungsblocks nennt (R-83). Neueste zuerst, wie vo2Trend sie erwartet.
 */
export async function getVo2maxVerlauf(userId: string, tage = 60, heute?: string): Promise<{ date: string; lauf: number | null; rad: number | null }[]> {
  const von = shiftIsoDate(heute ?? todayIsoZurich(), -(Math.max(1, tage) - 1));
  const zeilen = await db
    .select({
      date: garminMetrics.date,
      lauf: sql<string | null>`${garminMetrics.payload}->>'vo2maxRunning'`,
      rad: sql<string | null>`${garminMetrics.payload}->>'vo2maxCycling'`,
    })
    .from(garminMetrics)
    .where(and(eq(garminMetrics.userId, userId), gte(garminMetrics.date, von)))
    .orderBy(desc(garminMetrics.date));
  const zahl = (v: string | null) => {
    const n = v == null ? Number.NaN : Number(v);
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  return zeilen.map((z) => ({ date: z.date, lauf: zahl(z.lauf), rad: zahl(z.rad) }));
}

// --- Wettkampfprognose im Verlauf (lib/prognoseVerlauf.ts) -----------------
//
// DIESELBE TABELLE wie der Schnappschuss: eine Zeile je Tag, die Prognose
// liegt in payload.race5kSec usw. Der Jahres-Endpunkt fuellt vergangene Tage
// nach, der Schnappschuss schreibt heute — beide muenden hier. Es gibt keinen
// zweiten Speicher fuer dieselbe Zahl, also auch keine zwei Staende, die
// auseinanderlaufen koennten.

export type GarminPrognoseZeile = {
  date: string;
  race5kSec: number | null;
  race10kSec: number | null;
  raceHalfSec: number | null;
  raceMarathonSec: number | null;
};

const PROGNOSE_FELDER = ["race5kSec", "race10kSec", "raceHalfSec", "raceMarathonSec"] as const;

/**
 * Nur Datum und die vier Zeiten, ab `vonIso`, aufsteigend — KEIN voller
 * Schnappschuss. Die Analyse-Seite braucht bis zu 182 Tage; ein voller
 * payload sind mehrere KB je Zeile (Wochenblock, Bestenliste), die vier
 * Zahlen ein paar Dutzend Byte. Tage ohne eine einzige Prognose fallen weg.
 */
export async function getGarminPrognosen(userId: string, vonIso: string, sicht: SichtOpts = {}): Promise<GarminPrognoseZeile[]> {
  const zeit = (feld: (typeof PROGNOSE_FELDER)[number]) => sql<number | string | null>`(${garminMetrics.payload}->>${sql.raw(`'${feld}'`)})::float8`;
  const rows = await db
    .select({
      date: garminMetrics.date,
      race5kSec: zeit("race5kSec"),
      race10kSec: zeit("race10kSec"),
      raceHalfSec: zeit("raceHalfSec"),
      raceMarathonSec: zeit("raceMarathonSec"),
    })
    .from(garminMetrics)
    .where(
      and(
        eq(garminMetrics.userId, userId),
        gte(garminMetrics.date, vonIso),
        sicht.bis ? lte(garminMetrics.date, sicht.bis) : undefined,
        sql`((${garminMetrics.payload}->>'race5kSec') is not null or (${garminMetrics.payload}->>'race10kSec') is not null or (${garminMetrics.payload}->>'raceHalfSec') is not null or (${garminMetrics.payload}->>'raceMarathonSec') is not null)`,
      ),
    )
    .orderBy(asc(garminMetrics.date));
  // node-pg liefert float8 als Zahl; die Absicherung gegen Text kostet nichts.
  //
  // Das Plausibilitaets-Band gilt HIER, beim LESEN — nicht nur beim einmaligen
  // Nachladen. Sonst haette derselbe Wert je nach Herkunft zwei Regeln: der
  // Jahres-Endpunkt gefiltert, der taegliche Schnappschuss ungefiltert. Kaeme
  // `time5K` dort einmal in Millisekunden, stuende "370:33:20" in der Kennzahl
  // und die Achse skalierte auf 370 Stunden. Ein verworfener Wert ist eine
  // Luecke im Bild, ein falscher eine Falschaussage.
  const ganz = (v: unknown, key: PrognoseKey): number | null => {
    const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
    if (!Number.isFinite(n)) return null;
    const [min, max] = PROGNOSE_BAND[key];
    return n < min || n > max ? null : Math.round(n);
  };
  return rows.map((r) => ({
    date: r.date,
    race5kSec: ganz(r.race5kSec, "race5kSec"),
    race10kSec: ganz(r.race10kSec, "race10kSec"),
    raceHalfSec: ganz(r.raceHalfSec, "raceHalfSec"),
    raceMarathonSec: ganz(r.raceMarathonSec, "raceMarathonSec"),
  }));
}

// --- Eigene Wettkampfprognose (lib/eigenePrognose.ts) ----------------------
//
// Nur was die Rechnung liest. Aus garmin_detail kommen Runden und Maximalpuls
// — nicht das ganze Objekt mit Zonen, Wetter und Kraftsaetzen. Hoehenmeter aus
// activities.elevation_gain_m (auch Strava), sonst aus dem Detail.
// Vorausgewaehlt wird per Regex aus RUN_WORDS (trainingLoad.ts), also aus
// derselben Wortliste wie classifySport: jede Einheit, die classifySport
// "run" nennt, enthaelt eines dieser Woerter. Die genaue Entscheidung (ein
// "Laufrad" ist Rad) faellt danach in bereiteLaeufeVor.
//
// Die Zahlen aus dem JSON nur, wenn sie dort WIRKLICH Zahlen sind: ein
// Cast auf float8 wuerde an einem einzigen Textwert die ganze Abfrage
// scheitern lassen — und damit die Prognose fuer diesen Athleten.
/**
 * Datum des juengsten aufgezeichneten Laufs (ISO), oder null, wenn es keinen gibt.
 *
 * Fuer den Hinweis neben Garmins Lauf-VO2max (vo2maxLaufHinweis in
 * lib/garminMetrics.ts): Garmin fuehrt sie bei einem Athleten, der nicht
 * laeuft, mit der Rad-Zahl nach — "letzter Lauf 23.08." sagt, warum.
 * Vorausgewaehlt per RUN_WORDS, entschieden per classifySport, wie in
 * getLaeufeFuerPrognose darunter.
 */
export async function getLetzterLauf(userId: string, sicht: SichtOpts = {}): Promise<string | null> {
  const rows = await db
    .select({ date: activitiesTable.date, type: activitiesTable.type })
    .from(activitiesTable)
    .where(
      and(
        eq(activitiesTable.userId, userId),
        OHNE_STRAVA,
        sicht.bis ? lte(activitiesTable.date, sicht.bis) : undefined,
        sql`${activitiesTable.type} ~* ${RUN_WORDS.join("|")}`,
      ),
    )
    .orderBy(desc(activitiesTable.date))
    .limit(50);
  return rows.find((r) => classifySport(r.type) === "run")?.date ?? null;
}

/**
 * Gibt es einen aufgezeichneten Lauf MIT Leistungsmessung (Stryd o. ae.)?
 *
 * Fuer den Riegel im Werkzeug update_performance_settings: eine Stryd-CP ohne
 * Lauf-Protokoll wird nur uebernommen, wenn der Athlet laeuft (Profil) oder
 * ein Laufleistungsmesser in den Daten belegt ist. Dieselbe Vorauswahl wie
 * getLetzterLauf.
 */
export async function hatLaufMitLeistung(userId: string): Promise<boolean> {
  const rows = await db
    .select({ type: activitiesTable.type })
    .from(activitiesTable)
    .where(and(eq(activitiesTable.userId, userId), OHNE_STRAVA, isNotNull(activitiesTable.avgWatts), sql`${activitiesTable.type} ~* ${RUN_WORDS.join("|")}`))
    .limit(50);
  return rows.some((r) => classifySport(r.type) === "run");
}

/** Der Verlauf der Leistungstests (performance_settings.testVerlauf), nur bis zur Sichtgrenze. */
export async function getTestVerlauf(userId: string, sicht: SichtOpts = {}): Promise<TestEintrag[]> {
  const [row] = await db
    .select({ verlauf: sql<unknown>`${athleteProfiles.performanceSettings} -> 'testVerlauf'` })
    .from(athleteProfiles)
    .where(eq(athleteProfiles.userId, userId))
    .limit(1);
  const liste = Array.isArray(row?.verlauf) ? (row.verlauf as TestEintrag[]) : [];
  return liste.filter((e) => typeof e?.datum === "string" && typeof e.wert === "number" && (!sicht.bis || e.datum <= sicht.bis));
}

export async function getLaeufeFuerPrognose(userId: string, vonIso: string, sicht: SichtOpts = {}): Promise<PrognoseLauf[]> {
  const detailZahl = (feld: string) =>
    sql<number | null>`case when jsonb_typeof(${activitiesTable.garminDetail}->${sql.raw(`'${feld}'`)}) = 'number' then (${activitiesTable.garminDetail}->>${sql.raw(`'${feld}'`)})::float8 end`;
  const rows = await db
    .select({
      id: activitiesTable.id,
      date: activitiesTable.date,
      title: activitiesTable.title,
      type: activitiesTable.type,
      source: activitiesTable.source,
      distanceKm: activitiesTable.distanceKm,
      durationMin: activitiesTable.durationMin,
      avgHr: activitiesTable.avgHr,
      avgPaceMinPerKm: activitiesTable.avgPaceMinPerKm,
      maxHr: detailZahl("maxHr"),
      // Die Spalte zuerst (seit 23.09.2026 die eine Stelle fuer alle Quellen, auch
      // Strava), das Detail nur als Rueckfall fuer Zeilen, die sie noch nicht tragen.
      hoehenmeter: sql<number | null>`coalesce(${activitiesTable.elevationGainM}::float8, ${detailZahl("hoehenmeter")})`,
      runden: sql<unknown>`case when jsonb_typeof(${activitiesTable.garminDetail}->'runden') = 'array' then ${activitiesTable.garminDetail}->'runden' end`,
    })
    .from(activitiesTable)
    .where(
      and(
        eq(activitiesTable.userId, userId),
        OHNE_STRAVA,
        gte(activitiesTable.date, vonIso),
        sicht.bis ? lte(activitiesTable.date, sicht.bis) : undefined,
        sql`${activitiesTable.type} ~* ${RUN_WORDS.join("|")}`,
      ),
    )
    // Stabile Reihenfolge wie in getActivities: gleiche Eingabe, gleiche Rechnung.
    .orderBy(asc(activitiesTable.date), asc(activitiesTable.id));
  const zahl = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null);
  return rows.map((row) => ({
    ...row,
    maxHr: zahl(row.maxHr),
    hoehenmeter: zahl(row.hoehenmeter),
    runden: Array.isArray(row.runden) ? (row.runden as GarminRunde[]) : null,
  }));
}

/**
 * Prognose-Tage in garmin_metrics ERGAENZEN, nie ueberschreiben.
 *
 * Fuer einen Tag ohne Zeile entsteht eine — nur die vier Zeiten plus
 * `nachgeladen: true`, sonst nichts. Die Diagnose-Listen bleiben leer, und
 * ein Leser wie renderGarminSnapshot bekommt so eine Zeile nie zu sehen: sie
 * ist immer aelter als der heutige Schnappschuss. Fuer einen Tag MIT Zeile
 * gewinnt der bestehende Wert je Feld; nur ein Feld, das dort null ist, wird
 * aus dem Nachladen gefuellt (`->>` liefert fuer JSON-null SQL-NULL, deshalb
 * greift coalesce).
 *
 * WAS DAS HEISST UND WAS NICHT: ein VORHANDENER Wert wird nie ueberschrieben —
 * das gilt immer. Ein FEHLENDER Wert wird sehr wohl gefuellt, auch am heutigen
 * Tag. Hat Garmin heute keine Prognose geliefert, traegt die Zeile danach eine
 * aus dem Nachladen, waehrend die Diagnose weiter "leer" sagt. Die Grenze
 * (nachladeZeitraum endet GESTERN) liegt deshalb beim Aufrufer und ist dort
 * keine Bequemlichkeit, sondern noetig.
 *
 * Liefert die Zahl der beruehrten Zeilen (neu oder ergaenzt).
 */
export async function ergaenzeGarminPrognosen(userId: string, tage: GarminPrognoseZeile[]): Promise<number> {
  if (tage.length === 0) return 0;
  const merge = sql`${garminMetrics.payload} || jsonb_build_object(${sql.join(
    PROGNOSE_FELDER.map(
      (f) =>
        sql`${sql.raw(`'${f}'`)}, coalesce((${garminMetrics.payload}->>${sql.raw(`'${f}'`)})::float8, (excluded.payload->>${sql.raw(`'${f}'`)})::float8)`,
    ),
    sql`, `,
  )})`;
  let n = 0;
  for (let i = 0; i < tage.length; i += 200) {
    const block = tage.slice(i, i + 200).map((t) => ({
      userId,
      date: t.date,
      payload: {
        date: t.date,
        nachgeladen: true,
        race5kSec: t.race5kSec,
        race10kSec: t.race10kSec,
        raceHalfSec: t.raceHalfSec,
        raceMarathonSec: t.raceMarathonSec,
      } as Record<string, unknown>,
    }));
    const rows = await db
      .insert(garminMetrics)
      .values(block)
      .onConflictDoUpdate({ target: [garminMetrics.userId, garminMetrics.date], set: { payload: merge } })
      .returning({ date: garminMetrics.date });
    n += rows.length;
  }
  return n;
}

// ── Strava-Beschreibung nach dem Training (lib/stravaBeschreibungAblauf.ts) ──

/** Der Schalter und was der automatische Lauf ausserdem wissen muss — eine schmale Abfrage statt des ganzen Profils. */
export async function getStravaBeschreibungLage(userId: string): Promise<{
  an: boolean;
  coachIntroCompleted: boolean;
  setupCompletedAt: Date | null;
  timezone: string;
} | null> {
  const [row] = await db
    .select({
      an: athleteProfiles.stravaBeschreibungAn,
      coachIntroCompleted: athleteProfiles.coachIntroCompleted,
      setupCompletedAt: athleteProfiles.setupCompletedAt,
      timezone: athleteProfiles.timezone,
    })
    .from(athleteProfiles)
    .where(eq(athleteProfiles.userId, userId))
    .limit(1);
  return row ?? null;
}

export async function setStravaBeschreibungAn(userId: string, an: boolean): Promise<void> {
  await db.update(athleteProfiles).set({ stravaBeschreibungAn: an }).where(eq(athleteProfiles.userId, userId));
}

/** Strava hat trotz erteiltem Scope abgelehnt: bis zum naechsten Verbinden nicht wieder versuchen. */
export async function merkeStravaSchreibrechtFehlt(userId: string): Promise<void> {
  await db
    .update(connectionsTable)
    .set({
      meta: sql`coalesce(${connectionsTable.meta}, '{}'::jsonb) || ${JSON.stringify({ schreibrechtFehlt: new Date().toISOString() })}::jsonb`,
    })
    .where(and(eq(connectionsTable.userId, userId), eq(connectionsTable.provider, "strava")));
}

/** Die Felder, die der Ablauf von einer Aktivitaet braucht. */
const STRAVA_ZEILE = {
  id: activitiesTable.id,
  date: activitiesTable.date,
  title: activitiesTable.title,
  type: activitiesTable.type,
  distanceKm: activitiesTable.distanceKm,
  durationMin: activitiesTable.durationMin,
  avgHr: activitiesTable.avgHr,
  avgPaceMinPerKm: activitiesTable.avgPaceMinPerKm,
  startedAt: activitiesTable.startedAt,
  source: activitiesTable.source,
  externalId: activitiesTable.externalId,
  stravaBeschreibung: activitiesTable.stravaBeschreibung,
};

export type StravaZeile = {
  id: string;
  date: string;
  title: string;
  type: string;
  distanceKm: number;
  durationMin: number;
  avgHr: number | null;
  avgPaceMinPerKm: number | null;
  startedAt: string | null;
  source: string;
  externalId: string | null;
  stravaBeschreibung: StravaBeschreibungStand | null;
};

/**
 * Strava-Aktivitaeten, die der automatische Lauf beschreiben darf.
 *
 * Nur die juengsten (ab `seitIso`, Ortszeit) und nur, was nach Abschluss der
 * Einrichtung angelegt wurde — dieselbe Grenze wie bei der Rueckmeldung nach
 * dem Training (getUncoachedRecentActivities): der Erst-Sync holt 90 Tage, und
 * die bekommen weder eine Nachricht noch eine Zeile auf Strava.
 *
 * Die Vorauswahl hier ist grob (nie bearbeitet, haengengeblieben oder ein
 * Fehler mit weniger als drei Versuchen); ob eine Zeile wirklich dran ist,
 * entscheidet darfReservieren in lib/stravaBeschreibungAblauf.ts, und die
 * Reservierung selbst ist atomar (tauscheStravaBeschreibung).
 */
export async function getStravaOhneBeschreibung(
  userId: string,
  seitIso: string,
  nichtVor: Date | null,
  limit: number,
): Promise<StravaZeile[]> {
  const t = activitiesTable;
  const rows = await db
    .select(STRAVA_ZEILE)
    .from(t)
    .where(
      and(
        eq(t.userId, userId),
        eq(t.source, STRAVA_QUELLE),
        isNotNull(t.externalId),
        gte(t.date, seitIso),
        ...(nichtVor ? [gte(t.createdAt, nichtVor)] : []),
        or(
          isNull(t.stravaBeschreibung),
          sql`${t.stravaBeschreibung}->>'stand' in ('laeuft', 'fehler')`,
        ),
      ),
    )
    .orderBy(desc(t.date), desc(t.startedAt))
    .limit(limit);
  return rows as StravaZeile[];
}

/** Eine Strava-Aktivitaet des Athleten mit den Feldern fuer die Beschreibung. */
export async function getStravaZeile(userId: string, activityId: string): Promise<StravaZeile | null> {
  const [row] = await db
    .select(STRAVA_ZEILE)
    .from(activitiesTable)
    .where(and(eq(activitiesTable.userId, userId), eq(activitiesTable.source, STRAVA_QUELLE), eq(activitiesTable.id, activityId)))
    .limit(1);
  return (row as StravaZeile | undefined) ?? null;
}

/**
 * Die Strava-Einheiten der letzten Tage — NUR fuer den Athleten selbst auf /analytics.
 *
 * Der einzige Leseweg fuer Strava neben der Zeile in der Beschreibung (lib/stravaGrenze.ts).
 * Das Ergebnis geht an keinen Coach, keinen Plan und keine Auswertung.
 */
export async function getStravaEinheitenFuerAnzeige(userId: string, heuteIso: string): Promise<StravaZeile[]> {
  const rows = await db
    .select(STRAVA_ZEILE)
    .from(activitiesTable)
    .where(and(eq(activitiesTable.userId, userId), eq(activitiesTable.source, STRAVA_QUELLE), gte(activitiesTable.date, stravaAb(heuteIso))))
    .orderBy(desc(activitiesTable.date), desc(activitiesTable.startedAt));
  return rows as StravaZeile[];
}

/**
 * Strava-Einheiten loeschen, die aelter als sieben Tage sind — fuer ALLE Konten (Policy 6.2).
 *
 * Laeuft bei jedem Hintergrund-Takt (app/api/cron/activity-check) und nicht im Sync: ein Konto,
 * dessen Sync ruht, behielte seine Einheiten sonst fuer immer. Zwei Bedingungen: der Tag der
 * Einheit, und wann wir sie geholt haben (eine Einheit mit einem Datum in der Zukunft).
 */
export async function loescheAlteStravaEinheiten(heuteIso: string, nurKonten?: string[]): Promise<number> {
  const weg = await db
    .delete(activitiesTable)
    .where(
      and(
        eq(activitiesTable.source, STRAVA_QUELLE),
        or(lt(activitiesTable.date, stravaAb(heuteIso)), lt(activitiesTable.createdAt, sql`now() - interval '7 days'`)),
        // Nur fuer Tests: die lokale Datenbank teilen sich mehrere Arbeitsordner.
        nurKonten ? inArray(activitiesTable.userId, nurKonten) : undefined,
      ),
    )
    .returning({ id: activitiesTable.id });
  return weg.length;
}

/**
 * Den Stand atomar tauschen — nur wenn noch `vorher` dasteht.
 *
 * Das ist die ganze Reservierung: zwei Laeufe (Webhook und Cron, beide von
 * derselben neuen Aktivitaet ausgeloest) lesen denselben Stand, aber nur einer
 * kann ihn tauschen. jsonb-Gleichheit ist inhaltlich (Reihenfolge der
 * Schluessel egal), `is not distinct from` deckt NULL ab.
 */
export async function tauscheStravaBeschreibung(
  userId: string,
  activityId: string,
  vorher: StravaBeschreibungStand | null,
  nachher: StravaBeschreibungStand | null,
): Promise<boolean> {
  const t = activitiesTable;
  const vorherSql = vorher == null ? sql`null::jsonb` : sql`${JSON.stringify(vorher)}::jsonb`;
  const rows = await db
    .update(t)
    .set({ stravaBeschreibung: nachher })
    .where(and(eq(t.userId, userId), eq(t.id, activityId), sql`${t.stravaBeschreibung} is not distinct from ${vorherSql}`))
    .returning({ id: t.id });
  return rows.length === 1;
}

/**
 * Stand des einmaligen Nachladens in connections.meta.prognoseVerlauf —
 * atomar per `||` wie merkeSyncSpur, damit der Rest von `meta`
 * (autoPushWorkouts, letzterSync, gesperrtBis) unberuehrt bleibt.
 */
export async function merkePrognoseVerlaufStand(userId: string, stand: PrognoseVerlaufStand): Promise<void> {
  await db
    .update(connectionsTable)
    .set({ meta: sql`coalesce(${connectionsTable.meta}, '{}'::jsonb) || ${JSON.stringify({ prognoseVerlauf: stand })}::jsonb` })
    .where(and(eq(connectionsTable.userId, userId), eq(connectionsTable.provider, "garmin")));
}

/**
 * Was zuletzt am Apple-Health-Endpunkt ankam — Erfolg wie Fehlschlag.
 *
 * WARUM DAS NOETIG IST: Der Ingest schreibt nur Datenzeilen. Kommt eine
 * Anfrage an, die keinen verwertbaren Wert enthaelt (Automatisierung falsch
 * konfiguriert, Kurzbefehl mit unersetzten Platzhaltern, Health Auto Export
 * ohne ausgewaehlte Metriken), hinterlaesst sie NICHTS — von aussen sieht das
 * genauso aus wie "nie etwas geschickt". Genau daran liess sich die Frage
 * "hat es funktioniert?" nicht beantworten, ohne in der Datenbank zu graben.
 *
 * `last_synced_at` taugt dafuer nicht: die Spalte gehoert dem Sync, den es
 * hier gar nicht gibt (Apple Health schickt, wir holen nicht ab). Deshalb im
 * meta-Feld, per Read-Merge-Write, damit vorhandene Schluessel erhalten
 * bleiben.
 *
 * Ein Aufruf mit UNBEKANNTEM Token laesst sich naturgemaess keinem Konto
 * zuordnen und hinterlaesst weiterhin keine Spur — bleibt der Eintrag also
 * leer, obwohl die Automatisierung laut App laeuft, ist das Token falsch oder
 * veraltet. Das steht so auch auf /verbindungen.
 */
export type AppleHealthEingang = {
  at: string;
  ergebnis: "gespeichert" | "ohne werte" | "unlesbar";
  gespeichert?: number;
  erkannt?: string[];
  ignoriert?: string[];
};

/**
 * Alles, was wir ueber die Apple-Health-Lieferungen wissen.
 *
 * WARUM DAS NICHT MEHR EIN EINZELNES FELD IST: `letzterEingang` wurde bei
 * JEDEM Eingang ueberschrieben. Wer mehrere Automatisierungen hat — eine
 * haeufige mit Schritten, eine seltene mit Ernaehrung —, sieht dort immer nur
 * die haeufige. In Produktion stand deshalb "ohne werte", waehrend gleichzeitig
 * fuenf Cronometer-Tagesbilanzen sauber ankamen. Die Diagnose behauptete das
 * Gegenteil dessen, was passierte, und genau diese Frage stand am Anfang.
 *
 * Deshalb drei getrennte Angaben statt einer:
 *   letzterEingang — der neueste, egal wie er ausging (zeigt "es lebt")
 *   letzterErfolg  — der neueste MIT gespeicherten Werten (zeigt "es nuetzt")
 *   jeErkannt      — Vereinigungsmenge aller je erkannten Metriken
 * Dazu die letzten Eingaenge als kurze Liste, damit ein Muster sichtbar wird.
 */
const EINGANG_HISTORIE = 5;

export type AppleHealthSpur = {
  letzterEingang: AppleHealthEingang;
  letzterErfolg?: AppleHealthEingang;
  letzteEingaenge?: AppleHealthEingang[];
  jeErkannt?: string[];
};

export async function merkeAppleHealthEingang(userId: string, eingang: AppleHealthEingang): Promise<void> {
  try {
    const conn = await getConnectionOhneToken(userId, "apple_health");
    const meta = (conn?.meta as Record<string, unknown> | null) ?? {};
    const alt = meta.letzterEingang as AppleHealthEingang | undefined;
    const altErfolg = meta.letzterErfolg as AppleHealthEingang | undefined;
    const altListe = Array.isArray(meta.letzteEingaenge) ? (meta.letzteEingaenge as AppleHealthEingang[]) : alt ? [alt] : [];
    const altErkannt = Array.isArray(meta.jeErkannt) ? (meta.jeErkannt as string[]) : [];

    const spur: AppleHealthSpur = {
      letzterEingang: eingang,
      // Nur ersetzen, wenn wirklich etwas gespeichert wurde — sonst
      // ueberschreibt die naechste Schritt-Lieferung den Beleg dafuer, dass
      // der Kanal funktioniert.
      letzterErfolg: eingang.ergebnis === "gespeichert" ? eingang : altErfolg,
      letzteEingaenge: [eingang, ...altListe].slice(0, EINGANG_HISTORIE),
      jeErkannt: [...new Set([...altErkannt, ...(eingang.erkannt ?? [])])].sort(),
    };
    // Dieselbe Kennzahl wie bei den Pull-Anbietern, damit /verbindungen EINE
    // Regel fuer alle hat statt einer Sonderbehandlung fuer Apple Health.
    // Apple Health laeuft nicht ueber SYNCERS (es schickt zu uns, wir holen
    // nicht ab) — ohne das hier waere es die einzige Quelle ohne den Wert.
    const weiter: Record<string, unknown> = { ...meta, ...spur };
    const anzahl = eingang.gespeichert ?? 0;
    if (eingang.ergebnis === "gespeichert" && anzahl > 0) {
      weiter.letzteLieferung = { at: eingang.at, anzahl } satisfies SyncLieferung;
    }
    await upsertConnection(userId, "apple_health", { meta: weiter });
  } catch (err) {
    // Eine Diagnose-Notiz darf den Eingang nie kippen — die Nutzdaten sind zu
    // diesem Zeitpunkt bereits gespeichert.
    console.error(`merkeAppleHealthEingang fehlgeschlagen für ${userId}:`, err);
  }
}

export async function getAppleHealthSpur(userId: string): Promise<AppleHealthSpur | null> {
  const conn = await getConnectionOhneToken(userId, "apple_health");
  const m = conn?.meta as Record<string, unknown> | null;
  const e = m?.letzterEingang as AppleHealthEingang | undefined;
  if (!e?.at) return null;
  return {
    letzterEingang: e,
    letzterErfolg: (m?.letzterErfolg as AppleHealthEingang | undefined) ?? undefined,
    letzteEingaenge: Array.isArray(m?.letzteEingaenge) ? (m.letzteEingaenge as AppleHealthEingang[]) : [e],
    jeErkannt: Array.isArray(m?.jeErkannt) ? (m.jeErkannt as string[]) : (e.erkannt ?? []),
  };
}

/**
 * Was beim letzten Sync eines Anbieters tatsaechlich herauskam.
 *
 * `last_synced_at` beantwortet nur "der Sync ist gelaufen", nicht "und was kam
 * dabei an". Der Unterschied ist gross: syncPolarForUser() setzt die Spalte
 * BEVOR es einen gesammelten Fehler wirft — ein Sync, bei dem alle drei
 * Abrufe scheitern, sieht in der Datenbank identisch aus wie einer, bei dem
 * Polar schlicht nichts hat. Und laeuft der Sync im Hintergrund (Cron,
 * Webhook), landet der geworfene Fehler nur in Server-Logs, die der Athlet
 * nicht sehen kann.
 *
 * Deshalb pro Teilabruf eine Zeile: entweder wieviel ankam oder woran es lag.
 * Bewusst anbieter-unabhaengig — dieselbe Luecke besteht bei Strava, Oura und
 * WHOOP, sie laesst sich damit ohne neuen Code nachziehen.
 */
export type SyncSpur = {
  at: string;
  teile: { name: string; ergebnis: string; fehler?: boolean }[];
};

/**
 * Wann diese Quelle ZULETZT etwas geliefert hat — und wieviel.
 *
 * ── WARUM DAS NEBEN DER SPUR NOETIG IST ────────────────────────────────────
 *
 * `letzterSync` wird bei JEDEM Lauf ueberschrieben. Damit beantwortet es
 * "wie lief der letzte Abruf", aber nicht "seit wann kommt nichts mehr" — und
 * genau die zweite Frage ist die, an der ein stiller Ausfall haengt.
 *
 * Belegt am eigenen Betrieb: der Apple-Kalender "Privat" schrieb vom 13.08.
 * bis 25.08. keinen Termin mehr (Unique-Key-Verstoss), zwoelf Tage lang.
 * Gefunden wurde das zufaellig bei einer ganz anderen Pruefung. Die Spur
 * existierte da bereits — sie zeigte nur immer den JUENGSTEN Lauf, und der sah
 * jedes Mal frisch aus.
 *
 * Verschaerfend kam dazu, dass Strava, WHOOP, Oura und Garmin pauschal
 * `{ name: "Abruf", ergebnis: "erfolgreich" }` bekamen, unabhaengig davon, ob
 * ueberhaupt eine Zeile ankam. "Erfolgreich" hiess also nur "hat nicht
 * geworfen".
 *
 * ── WARUM NUR BEI ANZAHL > 0 GESCHRIEBEN WIRD ──────────────────────────────
 *
 * Ein Lauf ohne neue Daten ist der Normalfall (der Athlet hat nicht
 * trainiert). Wuerde er den Zeitstempel auffrischen, waere der Wert wertlos —
 * er zeigte dann dasselbe wie `lastSyncedAt`, naemlich den Versuch. Der
 * Zeitstempel bleibt deshalb stehen, bis wirklich etwas gespeichert wurde.
 */
export type SyncLieferung = { at: string; anzahl: number };

export async function merkeSyncSpur(
  userId: string,
  provider: ConnectionProvider,
  teile: SyncSpur["teile"],
  gespeichert?: number,
): Promise<void> {
  try {
    const jetzt = new Date().toISOString();
    const patch: Record<string, unknown> = { letzterSync: { at: jetzt, teile } satisfies SyncSpur };
    if (typeof gespeichert === "number" && gespeichert > 0) {
      patch.letzteLieferung = { at: jetzt, anzahl: gespeichert } satisfies SyncLieferung;
    }
    // Atomar per `||` (flacher Merge der obersten Schluessel) statt Lesen-
    // Mergen-Schreiben: dieselbe Semantik wie `{ ...meta, letzterSync }`,
    // aber ohne die volle Zeile samt Token vorher zu laden — das waren rund
    // 1'000 Lesungen am Tag nur fuer diesen Merge. Ein UPDATE, kein Upsert:
    // fuer einen nicht verbundenen Anbieter entstand vorher eine Geisterzeile
    // ohne Token, die auf /verbindungen wie eine Verbindung aussah.
    //
    // `fehlerSeit` (seit 21.09.2026): der Beginn des AKTUELLEN Ausfalls. Die
    // Spur zeigt nur den juengsten Lauf — ob ein Fehler seit einer Minute
    // oder seit drei Tagen besteht, stand nirgends. Gesetzt, wenn KEIN Teil
    // des Laufs etwas geliefert hat (alle fehlgeschlagen), und nur beim ersten
    // solchen Lauf (coalesce behaelt den alten Wert); ein Lauf mit mindestens
    // einem gelungenen Teil loescht ihn. lib/quellenAusfall.ts meldet dem
    // Athleten, sobald der Stempel alt genug ist — einmal je Ausfall.
    const alleFehler = teile.length > 0 && teile.every((t) => t.fehler);
    const meta = alleFehler
      ? sql`coalesce(${connectionsTable.meta}, '{}'::jsonb) || ${JSON.stringify(patch)}::jsonb || jsonb_build_object('fehlerSeit', coalesce(${connectionsTable.meta} -> 'fehlerSeit', to_jsonb(${jetzt}::text)))`
      : sql`(coalesce(${connectionsTable.meta}, '{}'::jsonb) || ${JSON.stringify(patch)}::jsonb) - 'fehlerSeit'`;
    await db
      .update(connectionsTable)
      .set({ meta })
      .where(and(eq(connectionsTable.userId, userId), eq(connectionsTable.provider, provider)));
  } catch (err) {
    // Eine Diagnose-Notiz darf niemals den Sync selbst zum Scheitern bringen.
    console.warn(`Sync-Spur fuer ${provider} konnte nicht gespeichert werden:`, err);
  }
}

/** Seit wann der aktuelle Ausfall besteht (ISO) — null, wenn der letzte Lauf etwas lieferte. */
export function leseFehlerSeit(meta: Record<string, unknown> | null | undefined): string | null {
  const f = meta?.fehlerSeit;
  return typeof f === "string" && Number.isFinite(Date.parse(f)) ? f : null;
}

/** Alle Verbindungen eines Athleten ohne Token — fuer Anzeige und Diagnose. */
export async function getConnectionsOhneToken(userId: string) {
  return db.select(VERBINDUNG_OHNE_TOKEN).from(connectionsTable).where(eq(connectionsTable.userId, userId));
}

export function leseSyncSpur(meta: Record<string, unknown> | null | undefined): SyncSpur | null {
  const s = meta?.letzterSync as SyncSpur | undefined;
  return s?.at && Array.isArray(s.teile) ? s : null;
}

export function leseLieferung(meta: Record<string, unknown> | null | undefined): SyncLieferung | null {
  const l = meta?.letzteLieferung as SyncLieferung | undefined;
  return l?.at && typeof l.anzahl === "number" ? l : null;
}

// ── Geplante Nachrichten (Coach-Werkzeug schedule_message) ─────────────────
//
// Reservierung und Versandbeleg sind GETRENNT, dieselbe Lehre wie bei
// sent_notifications: ein harter Function-Abbruch nach der Reservierung darf
// die Nachricht nicht dauerhaft verschlucken.

/** Wie lange eine unbestaetigte Reservierung gilt, bevor sie verfaellt. */
const GEPLANT_CLAIM_TIMEOUT_MS = 10 * 60 * 1000;
/** Wie viele offene Nachrichten ein Athlet hoechstens haben darf. */
export const GEPLANT_MAX_OFFEN = 20;

export type GeplanteNachricht = {
  id: string;
  sendAt: Date;
  text: string;
  anlass: string | null;
  sentAt: Date | null;
  /** Wann sie eingeplant wurde — lib/einheitNachfrage.ts braucht es fuer "kam die Einheit danach?". */
  createdAt: Date;
  /** Wiederkehrend (lib/wiederholung.ts) — null bei einer einmaligen. */
  wiederholung: Wiederholung | null;
};

const GEPLANT_SPALTEN = {
  id: scheduledMessages.id,
  sendAt: scheduledMessages.sendAt,
  text: scheduledMessages.text,
  anlass: scheduledMessages.anlass,
  sentAt: scheduledMessages.sentAt,
  createdAt: scheduledMessages.createdAt,
  wiederholung: scheduledMessages.wiederholung,
};

const offenFuer = (userId: string) =>
  and(eq(scheduledMessages.userId, userId), isNull(scheduledMessages.sentAt), isNull(scheduledMessages.canceledAt));

/** Eine offene Transaktion — die Hilfen unten laufen IN einer, unter der Sperre. */
type GeplantTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Eine Sperre je Athlet fuer alles, was geplante Nachrichten pruefend anlegt
 * oder eine Serie weiterfuehrt. Ohne sie kamen am 12.10.2026 zwei Aufrufe aus
 * demselben Zug gleichzeitig an der Tagesgrenze vorbei: beide lasen "noch
 * nichts eingeplant", beide schrieben (Sabrinas 11:55 und 18:55). Transaktionsweit,
 * weil DATABASE_URL auf den Transaction-Pooler zeigt — eine Sitzungssperre
 * bliebe am Backend haengen (dieselbe Falle wie ein SET, siehe CLAUDE.md).
 *
 * Immer ZUERST die Sperre, dann die Zeilen: wer eine Zeile aendert und danach
 * sperrt, kann mit 'storno' (sperrt, dann aendert) verklemmen.
 */
async function sperreGeplant(tx: GeplantTx, userId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`geplant:${userId}`}))`);
}

export async function planeNachricht(
  userId: string,
  sendAt: Date,
  text: string,
  anlass: string | null,
  wiederholung: Wiederholung | null = null,
): Promise<string> {
  const [row] = await db
    .insert(scheduledMessages)
    .values({ userId, sendAt, text, anlass, wiederholung })
    .returning({ id: scheduledMessages.id });
  return row.id;
}

/**
 * Prueft und plant unter der Sperre je Athlet: `pruefe` bekommt die offenen
 * Nachrichten und gibt den Grund einer Absage zurueck — oder null, dann wird
 * eingefuegt. Pruefung und Einfuegen sind so EIN Schritt.
 */
export async function planeNachrichtGeprueft(
  userId: string,
  neu: { sendAt: Date; text: string; anlass: string | null; wiederholung: Wiederholung | null },
  pruefe: (offen: GeplanteNachricht[]) => string | null,
): Promise<{ id: string } | { grund: string }> {
  return db.transaction(async (tx) => {
    await sperreGeplant(tx, userId);
    const offen = await tx.select(GEPLANT_SPALTEN).from(scheduledMessages).where(offenFuer(userId)).orderBy(scheduledMessages.sendAt);
    const grund = pruefe(offen);
    if (grund) return { grund };
    const [row] = await tx
      .insert(scheduledMessages)
      .values({ userId, ...neu })
      .returning({ id: scheduledMessages.id });
    return { id: row.id };
  });
}

/** Offene (noch nicht gesendete, nicht zurueckgenommene) Nachrichten. */
export async function getOffeneNachrichten(userId: string): Promise<GeplanteNachricht[]> {
  return db.select(GEPLANT_SPALTEN).from(scheduledMessages).where(offenFuer(userId)).orderBy(scheduledMessages.sendAt);
}

/** Alle Zeilen derselben Kette (lib/wiederholung.ts). */
const inKette = (userId: string, kette: string) =>
  and(eq(scheduledMessages.userId, userId), sql`${scheduledMessages.wiederholung}->>'kette' = ${kette}`);

/**
 * Der naechste Termin einer Serie — IN der Transaktion, die den jetzigen
 * abschliesst (zugestellt oder entfallen), unter der Sperre. So gibt es keinen
 * Moment, in dem die Serie keinen offenen Termin hat: bricht der Lauf ab,
 * rollt beides zurueck.
 *
 * Nichts, wenn die Serie beendet ist: `n` kommt immer aus dem UPDATE …
 * RETURNING derselben Transaktion, und 'storno' setzt `beendet` an JEDE Zeile
 * der Kette — wer die Serie waehrend der Zustellung beendet, steht also schon
 * in `n`. Und nichts, wenn die Kette schon einen offenen Termin hat: wer einen
 * Termin waehrend seiner Zustellung auslaesst (nurDiesen), hat den naechsten
 * schon angelegt.
 */
async function folgeterminIn(
  tx: GeplantTx,
  userId: string,
  n: { sendAt: Date; text: string; anlass: string | null; wiederholung: Wiederholung | null },
): Promise<Date | null> {
  const w = n.wiederholung;
  if (!w || w.beendet || w.tage.length === 0) return null;
  const [weiter] = await tx
    .select({ id: scheduledMessages.id })
    .from(scheduledMessages)
    .where(and(inKette(userId, w.kette), isNull(scheduledMessages.sentAt), isNull(scheduledMessages.canceledAt)))
    .limit(1);
  if (weiter) return null;
  const [profil] = await tx.select({ tz: athleteProfiles.timezone }).from(athleteProfiles).where(eq(athleteProfiles.userId, userId)).limit(1);
  const termin = naechsterTermin(n.sendAt, w.tage, zeitzoneOderZurich(profil?.tz));
  if (!termin) return null;
  await tx
    .insert(scheduledMessages)
    .values({ userId, sendAt: termin, text: n.text, anlass: n.anlass, wiederholung: { tage: w.tage, kette: w.kette } });
  return termin;
}

/**
 * Diese EINE Nachricht entfaellt, die Serie nicht: bei einer wiederkehrenden
 * kommt danach der naechste Termin. Fuer das System (eine Nachfrage, die sich
 * erledigt hat; eine verpasste Erinnerung) und fuer "nur heute nicht"
 * ('storno' mit nurDiesen). Gibt zurueck, ob sie offen war, und den Folgetermin.
 */
export async function entfalleNachricht(userId: string, id: string): Promise<{ folgt: Date | null } | null> {
  return db.transaction(async (tx) => {
    await sperreGeplant(tx, userId);
    const [n] = await tx
      .update(scheduledMessages)
      .set({ canceledAt: new Date() })
      .where(and(eq(scheduledMessages.id, id), offenFuer(userId)))
      .returning({
        sendAt: scheduledMessages.sendAt,
        text: scheduledMessages.text,
        anlass: scheduledMessages.anlass,
        wiederholung: scheduledMessages.wiederholung,
      });
    if (!n) return null;
    return { folgt: await folgeterminIn(tx, userId, n) };
  });
}

/** Ein Teil dieser Nachricht hat sich erledigt (lib/gespraechsStand.ts): ab jetzt gilt der gekuerzte Text. */
export async function kuerzeNachricht(userId: string, id: string, text: string): Promise<void> {
  await db.update(scheduledMessages).set({ text }).where(and(eq(scheduledMessages.id, id), offenFuer(userId)));
}

/**
 * Reserviert alle faelligen Nachrichten eines Athleten und gibt sie zurueck.
 *
 * Das bedingte UPDATE ist der Kern: laufen Cron und App-Kontakt gleichzeitig,
 * bekommt die Zeile genau EINER. Eine Reservierung, die es nicht bis zum
 * Versand geschafft hat, verfaellt nach der Frist und wird uebernommen — eine
 * bestaetigte (sentAt gesetzt) dagegen nie.
 */
export async function reserviereFaelligeNachrichten(userId: string): Promise<GeplanteNachricht[]> {
  const jetzt = new Date();
  return db
    .update(scheduledMessages)
    .set({ claimedAt: jetzt })
    .where(
      and(
        eq(scheduledMessages.userId, userId),
        lte(scheduledMessages.sendAt, jetzt),
        isNull(scheduledMessages.sentAt),
        isNull(scheduledMessages.canceledAt),
        or(
          isNull(scheduledMessages.claimedAt),
          lt(scheduledMessages.claimedAt, new Date(jetzt.getTime() - GEPLANT_CLAIM_TIMEOUT_MS)),
        ),
      ),
    )
    .returning(GEPLANT_SPALTEN);
}

/**
 * Bestaetigt: die Nachricht ist wirklich raus. Bei einer wiederkehrenden legt
 * dieselbe Transaktion den naechsten Termin an (folgeterminIn) und gibt ihn zurueck.
 */
export async function bestaetigeNachricht(userId: string, id: string): Promise<Date | null> {
  return db.transaction(async (tx) => {
    await sperreGeplant(tx, userId);
    const [n] = await tx
      .update(scheduledMessages)
      .set({ sentAt: new Date() })
      .where(and(eq(scheduledMessages.id, id), eq(scheduledMessages.userId, userId)))
      .returning({
        sendAt: scheduledMessages.sendAt,
        text: scheduledMessages.text,
        anlass: scheduledMessages.anlass,
        wiederholung: scheduledMessages.wiederholung,
      });
    return n ? folgeterminIn(tx, userId, n) : null;
  });
}

/**
 * Gibt eine Reservierung sofort zurueck, wenn die Zustellung scheiterte.
 *
 * Ohne das wartet der naechste Lauf unnoetig die volle Frist ab — bei einem
 * kurzen Netzaussetzer waere die Erinnerung damit zehn Minuten zu spaet.
 */
export async function gibNachrichtFrei(id: string): Promise<void> {
  await db.update(scheduledMessages).set({ claimedAt: null }).where(eq(scheduledMessages.id, id));
}

/**
 * Die Einheiten dieser Tage, so wie lib/einheitNachfrage.ts sie fuer den
 * Abgleich mit einer geplanten Nachfrage braucht — ohne Messwerte, nur Zeit,
 * Sportart und Empfinden.
 */
export async function getEinheitenFuerNachfrage(userId: string, dates: string[]) {
  if (dates.length === 0) return [];
  return db
    .select({
      date: activitiesTable.date,
      startedAt: activitiesTable.startedAt,
      durationMin: activitiesTable.durationMin,
      type: activitiesTable.type,
      title: activitiesTable.title,
      createdAt: activitiesTable.createdAt,
      rpe: activitiesTable.rpe,
    })
    .from(activitiesTable)
    .where(and(eq(activitiesTable.userId, userId), OHNE_STRAVA, inArray(activitiesTable.date, dates)));
}

/** Wann der Coach seit `seit` geschrieben hat — nur die Zeitpunkte, fuer lib/einheitNachfrage.ts. */
export async function getCoachAntwortZeitenSeit(userId: string, seit: Date): Promise<Date[]> {
  const rows = await db
    .select({ at: coachMessages.createdAt })
    .from(coachMessages)
    .where(and(eq(coachMessages.userId, userId), eq(coachMessages.role, "assistant"), gte(coachMessages.createdAt, seit)));
  return rows.map((r) => r.at);
}

/**
 * Nimmt eine offene geplante Nachricht zurueck — bei einer wiederkehrenden die
 * ganze Serie: jede Zeile der Kette traegt danach `beendet`, damit der
 * Versandbeleg einer gerade laufenden Zustellung (folgeterminIn) keinen
 * Folgetermin mehr anlegt. Nur EINEN Termin auslassen heisst
 * entfalleNachricht. Gibt zurueck, ob es eine gab.
 */
export async function storniereNachricht(userId: string, id: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    await sperreGeplant(tx, userId);
    const [n] = await tx
      .update(scheduledMessages)
      .set({ canceledAt: new Date() })
      .where(and(eq(scheduledMessages.id, id), offenFuer(userId)))
      .returning({ wiederholung: scheduledMessages.wiederholung });
    if (!n) return false;
    const kette = n.wiederholung?.kette;
    if (kette) {
      await tx
        .update(scheduledMessages)
        .set({ canceledAt: new Date() })
        .where(and(inKette(userId, kette), isNull(scheduledMessages.sentAt), isNull(scheduledMessages.canceledAt)));
      await tx
        .update(scheduledMessages)
        .set({ wiederholung: sql`${scheduledMessages.wiederholung} || '{"beendet": true}'::jsonb` })
        .where(inKette(userId, kette));
    }
    return true;
  });
}

/**
 * Reserviert den Token-Refresh EINER Verbindung fuer genau einen Lauf.
 *
 * ── WARUM DAS NOETIG IST ────────────────────────────────────────────────────
 * WHOOPs Refresh-Token ist EINWEG: die Antwort auf einen Refresh enthaelt ein
 * neues, das alte ist danach ungueltig. Bis hierher gab es keinerlei Sperre
 * davor, und es gibt DREI unabhaengige Einsprungspunkte, die gleichzeitig
 * laufen koennen — der 10-Minuten-Cron, der WHOOP-Webhook (der bei jedem
 * fertig gewerteten Schlaf feuert) und der Knopf auf /verbindungen.
 *
 * Treffen zwei aufeinander, lesen beide dasselbe Token und loesen es beide
 * ein. Einer gewinnt, der andere bekommt einen Fehler — und schreibt im
 * schlechtesten Fall danach seinen eigenen, veralteten Stand darueber. Die
 * Verbindung ist dann DAUERHAFT tot: ein abgelaufenes Access-Token, ein
 * verbrauchtes Refresh-Token, und der Athlet muss neu verbinden. Access-Tokens
 * leben rund eine Stunde, der Fall tritt also taeglich ein.
 *
 * Dieselbe Konstruktion wie bei den ungefragten Nachrichten und beim Uhr-Push:
 * ein bedingtes UPDATE ist atomar, wer 0 Zeilen zurueckbekommt, hat verloren.
 * Die Reservierung verfaellt von selbst — ein harter Vercel-Abbruch (der jedes
 * finally umgeht) darf eine Verbindung nicht dauerhaft blockieren.
 *
 * KEINE MIGRATION: der Zeitstempel liegt in `meta`, und `jsonb_set` legt den
 * Schluessel bei Bedarf selbst an. Das Lesen laeuft ueber `->>`, ein fehlender
 * Schluessel ist damit schlicht NULL.
 */
export const TOKEN_REFRESH_CLAIM_TTL_MS = 60_000;

export async function beanspruecheTokenRefresh(
  userId: string,
  provider: ConnectionProvider,
): Promise<boolean> {
  const verfallen = new Date(Date.now() - TOKEN_REFRESH_CLAIM_TTL_MS).toISOString();
  const rows = await db
    .update(connectionsTable)
    .set({
      meta: sql`jsonb_set(coalesce(${connectionsTable.meta}, '{}'::jsonb), '{tokenRefreshSeit}', to_jsonb(now()), true)`,
    })
    .where(
      and(
        eq(connectionsTable.userId, userId),
        eq(connectionsTable.provider, provider),
        sql`(${connectionsTable.meta}->>'tokenRefreshSeit' is null or (${connectionsTable.meta}->>'tokenRefreshSeit')::timestamptz < ${verfallen}::timestamptz)`,
      ),
    )
    .returning({ id: connectionsTable.id });
  return rows.length > 0;
}

/** Gibt die Reservierung sofort zurueck — nach Erfolg wie nach Fehlschlag. */
export async function gibTokenRefreshFrei(userId: string, provider: ConnectionProvider): Promise<void> {
  try {
    await db
      .update(connectionsTable)
      .set({ meta: sql`coalesce(${connectionsTable.meta}, '{}'::jsonb) - 'tokenRefreshSeit'` })
      .where(and(eq(connectionsTable.userId, userId), eq(connectionsTable.provider, provider)));
  } catch (err) {
    // Reine Aufraeumarbeit: die Reservierung verfaellt ohnehin von selbst.
    console.warn(`gibTokenRefreshFrei (${provider}) fehlgeschlagen:`, err);
  }
}

/**
 * Telegram-Chats der Betreiber-Konten — fuer Betriebsmeldungen und Freigaben
 * (Bewertungen, Instagram). Das aelteste Konto zuerst: die Freigaben gehen an
 * `ziele[0]`.
 *
 * Nur die Rolle BETREIBER_ROLLE, kein Mitgruender (lib/rollen.ts): er sieht
 * den Admin-Bereich, bekommt aber nichts davon in seinen Coach-Chat. Vor dem
 * 03.11.2026 hiess die Funktion getAdminTelegramZiele und hatte keine
 * Reihenfolge — bei zwei Konten waere `ziele[0]` Zufall gewesen.
 *
 * Bewusst NICHT ueber lib/deliver.ts: dessen Web-Chat-Rueckfallebene wuerde eine
 * Betriebsmeldung als Coach-Nachricht in `coach_messages` schreiben. Der Coach,
 * der "der Hintergrund-Takt ist tot" sagt, ist die falsche Stimme.
 */
export async function getBetreiberTelegramZiele(): Promise<{ userId: string; chatId: number }[]> {
  const rows = await db
    .select({ userId: athleteProfiles.userId, externalId: connectionsTable.externalId })
    .from(athleteProfiles)
    .innerJoin(users, eq(users.id, athleteProfiles.userId))
    .innerJoin(connectionsTable, eq(connectionsTable.userId, athleteProfiles.userId))
    .where(and(eq(athleteProfiles.role, BETREIBER_ROLLE), eq(connectionsTable.provider, "telegram")))
    .orderBy(asc(users.createdAt), asc(users.id));
  return rows
    .map((r) => ({ userId: r.userId, chatId: Number(r.externalId) }))
    .filter((r) => Number.isFinite(r.chatId) && r.chatId !== 0);
}

/** Jede Sportart, die in einem Profil steht, mit der Zahl der Konten (lib/sportOhneProfil.ts). */
export async function leseSportartenAllerKonten(): Promise<{ sport: string; konten: number }[]> {
  const rows = await db.execute<{ sport: string; konten: number }>(sql`
    select sport, count(distinct user_id)::int as konten from (
      select user_id, sport from athlete_profiles
      union all
      select p.user_id, z.sport from athlete_profiles p
        cross join lateral jsonb_array_elements_text(case when jsonb_typeof(p.secondary_sports) = 'array' then p.secondary_sports else '[]'::jsonb end) as z(sport)
    ) alle
    where sport is not null
    group by sport order by sport`);
  return rows.rows.map((r) => ({ sport: r.sport, konten: Number(r.konten) }));
}

/**
 * Aeltester `last_background_check_at` ueber alle Athleten.
 *
 * Zweiter, unabhaengiger Beleg fuer den Watchdog. Diese Spalte schreibt NUR der
 * Cron (kein Seitenaufruf) — ist sie ebenfalls alt, ist der Ausfall echt und
 * nicht bloss eine fehlende Puls-Zeile nach dem ersten Deploy.
 */
export async function getAeltesterHintergrundCheck(): Promise<Date | null> {
  const [row] = await db
    .select({ at: sql<Date | null>`min(${athleteProfiles.lastBackgroundCheckAt})` })
    .from(athleteProfiles);
  return row?.at ? new Date(row.at) : null;
}

/**
 * Garmins Kennzahlen-Schnappschuesse eines Athleten loeschen.
 *
 * Gebraucht beim Trennen der Garmin-Verbindung: `getLatestGarminSnapshot` hat
 * KEINEN Datumsfilter, der letzte Stand bliebe also fuer immer stehen — und er
 * fliesst nicht nur in die Anzeige, sondern mit VO2max, Prognosen und Schwellen
 * auch in den Coach-Kontext und in die Plan-Erstellung ein.
 */
export async function loescheGarminSnapshots(userId: string): Promise<void> {
  await db.delete(garminMetrics).where(eq(garminMetrics.userId, userId));
}

/**
 * Uhr-Status aller Planzeilen zuruecksetzen.
 *
 * Bewusst NUR die Status- und Garmin-Id-Felder. `watchEligible` und `watchPlan`
 * bleiben: das ist eine Aussage des Coachs ueber die EINHEIT ("strukturiertes
 * Training mit dieser Schrittfolge"), nicht ueber Garmin. Daran haengt der
 * .fit-Export, der ausdruecklich geraeteunabhaengig ist und fuer
 * Polar/Suunto der einzige Weg aufs Geraet bleibt — wer sie mit
 * zuruecksetzt, nimmt beim Trennen von Garmin einem Polar-Nutzer sein
 * Exportformat weg.
 */
export async function setzeUhrFelderZurueck(userId: string): Promise<void> {
  await db
    .update(plannedWorkouts)
    .set({
      // Uhr-taugliche Zeilen zurueck auf "bereit", nicht auf "none": nach
      // dem Neu-Verbinden findet hasPendingWatchWorkouts sie so wieder, und
      // der Auto-Push holt die Woche auf die Uhr. "none" sah der proaktive
      // Lauf nie an — eine Zeile blieb dann bis zur naechsten Planaenderung
      // liegen, obwohl sie uhr-tauglich war.
      watchStatus: sql`case when ${plannedWorkouts.watchEligible} then 'pending_approval' else 'none' end`,
      garminWorkoutId: null,
      garminScheduleId: null,
      watchPushError: null,
      watchPushAttempts: 0,
      watchPushClaimedAt: null,
    })
    .where(and(eq(plannedWorkouts.userId, userId), ne(plannedWorkouts.watchStatus, "none")));
}

/**
 * Uhr-Waisen ATOMAR anhaengen statt lesen-aendern-schreiben.
 *
 * Eine Waise ist ein Trainingseintrag, der auf der Uhr liegt und dessen
 * Loeschung Garmin nicht bestaetigt hat. Die Liste ist eine Warteschlange, die
 * der proaktive Lauf abarbeitet.
 *
 * Vorher wurde sie gelesen, in JavaScript zusammengefuehrt und komplett
 * zurueckgeschrieben. Zwei Schreiber gleichzeitig — und die laufen hier
 * wirklich gleichzeitig, weil merkeWatchWaisen an einer Planaenderung haengt
 * und raeumeWatchWaisen in JEDEM proaktiven Lauf — bedeuteten: der letzte
 * gewinnt, der Eintrag des anderen ist weg. Das ist echter Datenverlust, denn
 * der Eintrag bleibt auf der Uhr des Athleten liegen und niemand weiss mehr
 * davon.
 *
 * `||` auf jsonb haengt an, ohne vorher zu lesen. Entdoppelt und gedeckelt
 * wird beim Abarbeiten (raeumeWatchWaisen) — dort wird die Liste ohnehin
 * durchgegangen.
 */
export async function ergaenzeWatchWaisen(
  userId: string,
  neu: { workoutId: string | null; scheduleId: string | null }[],
): Promise<void> {
  if (neu.length === 0) return;
  await db
    .update(athleteProfiles)
    .set({
      watchOrphans: sql`coalesce(${athleteProfiles.watchOrphans}, '[]'::jsonb) || ${JSON.stringify(neu)}::jsonb`,
    })
    .where(eq(athleteProfiles.userId, userId));
}

/**
 * Nur das entfernen, was tatsaechlich abgearbeitet wurde.
 *
 * Der Gegenstueck-Fehler zum obigen: raeumeWatchWaisen schrieb die Restliste
 * komplett zurueck. Kam waehrend des Aufraeumens ein neuer Eintrag dazu, war er
 * danach weg — der haeufigste Fall ueberhaupt, weil das Aufraeumen einen
 * Garmin-Sitzungsaufbau und mehrere Netzwerkaufrufe braucht und damit lange
 * genug dauert.
 *
 * Jetzt wird gefiltert statt ersetzt: was nicht in der Erledigt-Liste steht,
 * bleibt stehen — auch wenn es erst waehrenddessen dazugekommen ist.
 */
export async function entferneWatchWaisen(
  userId: string,
  erledigt: { workoutId: string | null; scheduleId: string | null }[],
): Promise<void> {
  if (erledigt.length === 0) return;
  await db
    .update(athleteProfiles)
    .set({
      watchOrphans: sql`(
        select coalesce(jsonb_agg(e), '[]'::jsonb)
        from jsonb_array_elements(coalesce(${athleteProfiles.watchOrphans}, '[]'::jsonb)) e
        where not (e = any (select jsonb_array_elements(${JSON.stringify(erledigt)}::jsonb)))
      )`,
    })
    .where(eq(athleteProfiles.userId, userId));
}

/**
 * Wie lange eine Sync-Reservierung gilt, bevor sie von selbst verfaellt.
 *
 * Grosszuegiger als die Token-Reservierung (60 s), weil ein voller
 * Garmin-Durchgang mit Schnappschuss und Tagesabrufen deutlich laenger dauert.
 * Ein hart abgeschnittener Lauf blockiert damit hoechstens fuenf Minuten — und
 * genau so lange, wie der Mindestabstand ohnehin waere.
 */
export const SYNC_CLAIM_TTL_MS = 5 * 60_000;

/**
 * Den Sync eines Anbieters reservieren — atomar statt lesen-dann-handeln.
 *
 * ── DAS RENNEN, DAS DAS SCHLIESST ──────────────────────────────────────────
 * syncAllProviders las die Verbindungen, entschied anhand von last_synced_at,
 * ob ein Sync faellig ist, und startete ihn — geschrieben wurde der Zeitstempel
 * aber erst vom Syncer ganz am Ende. Zwei gleichzeitige Laeufe sahen also beide
 * "veraltet" und synchronisierten beide. Und es gibt VIER Einstiegspunkte:
 * syncAllProviders (Cron und App-Beruehrung), die sechs Knoepfe auf
 * /verbindungen, den Strava-Webhook und den WHOOP-Webhook.
 *
 * Die Folgen sind anbieterabhaengig und teils dauerhaft: WHOOP hat ein
 * EINWEG-Refresh-Token, Garmin laeuft ueber eine inoffizielle Schnittstelle mit
 * Anti-Bot-Systemen, und Strava zaehlt sein Limit pro ANWENDUNG.
 *
 * ── ZWEI BEDINGUNGEN IN EINER ANWEISUNG ────────────────────────────────────
 * `minAbstandMs > 0` ersetzt zusaetzlich die bisherige isStale-Pruefung: der
 * Mindestabstand wird damit Teil derselben atomaren Bedingung statt einer
 * Entscheidung, die vor dem Handeln getroffen und danach ueberholt wird.
 * `minAbstandMs = 0` heisst "nur gegenseitig ausschliessen" — fuer Knoepfe und
 * Webhooks, die ausdruecklich JETZT synchronisieren sollen.
 *
 * KEINE MIGRATION: der Zeitstempel liegt in `meta`, wie bei der
 * Token-Reservierung.
 */
export async function beanspruecheSync(
  userId: string,
  provider: ConnectionProvider,
  minAbstandMs = 0,
): Promise<boolean> {
  const verfallen = new Date(Date.now() - SYNC_CLAIM_TTL_MS).toISOString();
  const bedingungen = [
    eq(connectionsTable.userId, userId),
    eq(connectionsTable.provider, provider),
    sql`(${connectionsTable.meta}->>'syncSeit' is null or (${connectionsTable.meta}->>'syncSeit')::timestamptz < ${verfallen}::timestamptz)`,
  ];
  if (minAbstandMs > 0) {
    const fruehestens = new Date(Date.now() - minAbstandMs).toISOString();
    bedingungen.push(
      sql`(${connectionsTable.lastSyncedAt} is null or ${connectionsTable.lastSyncedAt} < ${fruehestens}::timestamptz)`,
    );
  }
  const rows = await db
    .update(connectionsTable)
    .set({
      meta: sql`jsonb_set(coalesce(${connectionsTable.meta}, '{}'::jsonb), '{syncSeit}', to_jsonb(now()), true)`,
    })
    .where(and(...bedingungen))
    .returning({ id: connectionsTable.id });
  return rows.length > 0;
}

export async function gibSyncFrei(userId: string, provider: ConnectionProvider): Promise<void> {
  try {
    await db
      .update(connectionsTable)
      .set({ meta: sql`coalesce(${connectionsTable.meta}, '{}'::jsonb) - 'syncSeit'` })
      .where(and(eq(connectionsTable.userId, userId), eq(connectionsTable.provider, provider)));
  } catch (err) {
    // Reine Aufraeumarbeit: die Reservierung verfaellt ohnehin von selbst.
    console.warn(`gibSyncFrei (${provider}) fehlgeschlagen:`, err);
  }
}

/** Laeuft gerade ein fremder Sync fuer diesen Anbieter? */
export async function laeuftSync(userId: string, provider: ConnectionProvider): Promise<boolean> {
  const verfallen = new Date(Date.now() - SYNC_CLAIM_TTL_MS).toISOString();
  const [row] = await db
    .select({ id: connectionsTable.id })
    .from(connectionsTable)
    .where(
      and(
        eq(connectionsTable.userId, userId),
        eq(connectionsTable.provider, provider),
        sql`(${connectionsTable.meta}->>'syncSeit')::timestamptz >= ${verfallen}::timestamptz`,
      ),
    )
    .limit(1);
  return row != null;
}

/**
 * Ein eingehendes Update reservieren.
 *
 * Liefert true, wenn DIESER Lauf es verarbeiten darf, und false, wenn ein
 * anderer es schon hat. Das Einfuegen IST die Reservierung — kein Lesen und
 * danach Schreiben, sonst sehen zwei gleichzeitige Laeufe beide "frei".
 *
 * Wirft nie: faellt die Datenbank aus, wird lieber einmal zu viel
 * verarbeitet als eine Nachricht des Athleten verschluckt.
 */
export async function beanspruecheUpdate(quelle: string, updateId: string | number): Promise<boolean> {
  try {
    const rows = await db
      .insert(verarbeiteteUpdates)
      .values({ quelle, updateId: String(updateId) })
      .onConflictDoNothing()
      .returning({ id: verarbeiteteUpdates.id });
    return rows.length > 0;
  } catch (err) {
    console.error("beanspruecheUpdate:", err);
    return true;
  }
}

/** Alte Reservierungen wegraeumen. Ein Tag reicht weit ueber jeden Retry hinaus. */
export async function raeumeVerarbeiteteUpdates(): Promise<void> {
  try {
    // Vier Tage, nicht 24 Stunden: Stripe wiederholt ein nicht bestaetigtes
    // Ereignis bis zu DREI Tage lang. Eine Kennung, die nach einem Tag
    // geloescht ist, laesst die Wiederholung als "neu" durch — und die
    // Empfehlungspraemie waere zweimal gutgeschrieben.
    await db
      .delete(verarbeiteteUpdates)
      .where(lt(verarbeiteteUpdates.createdAt, new Date(Date.now() - 4 * 24 * 60 * 60 * 1000)));
  } catch (err) {
    console.error("raeumeVerarbeiteteUpdates:", err);
  }
}

/**
 * Zugestellte und zurueckgenommene Erinnerungen nach 30 Tagen loeschen.
 *
 * Die Zeile ist Reservierung und Versandbeleg; danach hat sie keinen Leser
 * mehr — Coach-Kontext und Werkzeug zeigen nur OFFENE (getOffeneNachrichten).
 * Bis zum 15.09.2026 wuchs die Tabelle mit jeder Erinnerung, ohne dass je
 * etwas fiel. Wirft nie: Aufraeumen darf den Waechter nicht kippen.
 */
export async function raeumeScheduledMessages(): Promise<number> {
  try {
    const alt = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const r = await db
      .delete(scheduledMessages)
      .where(
        and(
          or(isNotNull(scheduledMessages.sentAt), isNotNull(scheduledMessages.canceledAt)),
          lt(scheduledMessages.sendAt, alt),
        ),
      )
      .returning({ id: scheduledMessages.id });
    return r.length;
  } catch (err) {
    console.error("raeumeScheduledMessages:", err);
    return 0;
  }
}

// ── PAUSE NACH EINEM ANBIETER-RATE-LIMIT ──────────────────────────────────
//
// Garmins Schnittstelle ist INOFFIZIELL. Sagt sie 429, hilft es nichts,
// gleich wieder anzuklopfen — im schlimmsten Fall sperrt Garmin das KONTO,
// und das kann kein Code zurueckstellen. Genau diese Asymmetrie ist der
// Grund fuer diese Sperre: die tatsaechliche Ueberlast ist klein (der SDK
// haelt selbst Backoff, Schnappschuss und Wochenblock sind eigenstaendig
// gedrosselt), aber der Schaden im seltenen Fall ist nicht reparierbar.
//
// WARUM NICHT UEBER lastSyncedAt: die 4-Minuten-Drossel haengt ausschliesslich
// daran, und markConnectionSynced laeuft am ENDE von syncGarminForUser. Wirft
// ein Abruf davor, wird sie nie erreicht — die Drossel ist danach also
// trivial erfuellt, und jeder Dashboard-Aufruf, jede Telegram-Nachricht und
// jeder Cron-Tick feuert sofort wieder los. Die Sperre braucht deshalb einen
// EIGENEN Zeitstempel.
//
// KEINE MIGRATION: sie liegt in `meta`, wie tokenRefreshSeit und syncSeit.
// jsonb_set legt den Schluessel bei Bedarf an, das Lesen ueber `->>` macht
// aus einem fehlenden Schluessel schlicht NULL.

/** Vorgabe, wenn der Anbieter kein `retry-after` mitschickt. */
export const RATE_LIMIT_PAUSE_MS = 15 * 60 * 1000;
/** Obergrenze, auch wenn `retry-after` mehr verlangt. */
const RATE_LIMIT_PAUSE_MAX_MS = 60 * 60 * 1000;

/**
 * Merkt sich, dass dieser Anbieter gebremst hat.
 *
 * Wirft nie: das passiert mitten in einer Fehlerbehandlung, und eine
 * misslungene Notiz darf den eigentlichen Fehler nicht verdecken.
 */
export async function merkeAnbieterSperre(
  userId: string,
  provider: ConnectionProvider,
  dauerMs = RATE_LIMIT_PAUSE_MS,
): Promise<void> {
  const bis = new Date(Date.now() + Math.min(Math.max(dauerMs, 60_000), RATE_LIMIT_PAUSE_MAX_MS));
  try {
    await db
      .update(connectionsTable)
      .set({
        meta: sql`jsonb_set(coalesce(${connectionsTable.meta}, '{}'::jsonb), '{gesperrtBis}', to_jsonb(${bis.toISOString()}::text), true)`,
      })
      .where(and(eq(connectionsTable.userId, userId), eq(connectionsTable.provider, provider)));
  } catch (err) {
    console.error(`Anbieter-Sperre fuer ${provider} konnte nicht gemerkt werden:`, err);
  }
}

/**
 * Einmal je Tag: true nur beim ersten Aufruf mit diesem Schluessel und diesem
 * Tag (atomar, in `connections.meta`, keine Migration). Fuer Meldungen ins
 * Fehlerprotokoll, die sonst bei jedem Takt kaemen. Wirft nie; bei einem
 * Datenbankfehler wird gemeldet (lieber eine Zeile zu viel als keine).
 */
export async function einmalJeTag(
  userId: string,
  provider: ConnectionProvider,
  schluessel: string,
  heuteIso: string,
): Promise<boolean> {
  try {
    const pfad = `{${schluessel}}`;
    const r = await db
      .update(connectionsTable)
      .set({
        meta: sql`jsonb_set(coalesce(${connectionsTable.meta}, '{}'::jsonb), ${pfad}::text[], to_jsonb(${heuteIso}::text), true)`,
      })
      .where(
        and(
          eq(connectionsTable.userId, userId),
          eq(connectionsTable.provider, provider),
          sql`(${connectionsTable.meta} ->> ${schluessel}) is distinct from ${heuteIso}`,
        ),
      )
      .returning({ id: connectionsTable.id });
    return r.length > 0;
  } catch (err) {
    console.error(`einmalJeTag(${provider}, ${schluessel}) fehlgeschlagen:`, err);
    return true;
  }
}

/** Bis wann pausiert dieser Anbieter — oder null, wenn er frei ist. */
export async function leseAnbieterSperre(
  userId: string,
  provider: ConnectionProvider,
): Promise<Date | null> {
  try {
    const conn = await getConnectionOhneToken(userId, provider);
    const roh = (conn?.meta as { gesperrtBis?: string } | null)?.gesperrtBis;
    if (!roh) return null;
    const bis = new Date(roh);
    // Abgelaufen ist wie nicht gesetzt — aufgeraeumt wird nicht eigens: der
    // naechste erfolgreiche Lauf ueberschreibt den Schluessel ohnehin nicht,
    // und ein alter Zeitstempel schadet nicht.
    return Number.isFinite(bis.getTime()) && bis.getTime() > Date.now() ? bis : null;
  } catch (err) {
    // Bei einem Datenbankproblem NICHT sperren: eine Sperre, die aus einem
    // Lesefehler entsteht, waere schlimmer als der Fall, den sie verhindert.
    console.error(`Anbieter-Sperre fuer ${provider} nicht lesbar:`, err);
    return null;
  }
}

/**
 * RF-12: eine Beobachtung des Energieverfuegbarkeits-Screenings festhalten.
 *
 * Das Urteil entsteht in lib/redsLage.ts; diese Funktion fuehrt nur den
 * Marker reds_verdacht_seit nach der Episoden-Regel in
 * lib/koerperkomposition.ts (naechsterRedsMarker). Gerufen vom proaktiven
 * Lauf, der als einziger jeden Athleten regelmaessig sieht.
 *
 * Lesen-dann-Schreiben statt einer bedingten SQL-Anweisung: die Regel hat
 * vier Zweige, und sie soll an EINER Stelle stehen — der reinen Funktion, die
 * ohne Datenbank pruefbar ist. Ein Rennen zweier Laeufe ist harmlos (beide
 * schreiben dasselbe "jetzt", Sekunden auseinander).
 */
/**
 * Der Anker der Probezeit (lib/probezeit.ts): setup_completed_at, die
 * Zeitzone, in der Tag 1 beginnt, und die Freischaltung vom Abo-Modell. Vier
 * Spalten statt des ganzen Profils — die Frage kommt bei jeder Chat-Nachricht
 * und jedem proaktiven Lauf. Dazu die Registrierung (users.created_at): an
 * ihr haengt, ob 14 oder 30 Tage gelten (probezeitRegel, seit 04.11.2026).
 */
export async function leseProbezeitAnker(userId: string): Promise<{
  setupCompletedAt: Date | null;
  registriertAm: Date | null;
  timezone: string | null;
  freiBis: Date | null;
  freiDauerhaft: boolean;
  abo: AboZustand;
  /** Zusaetzliche Probetage aus einer Empfehlung (lib/empfehlungen.ts). */
  bonusTage: number;
} | null> {
  const [row] = await db
    .select({
      setupCompletedAt: athleteProfiles.setupCompletedAt,
      registriertAm: users.createdAt,
      timezone: athleteProfiles.timezone,
      freiBis: athleteProfiles.probezeitFreiBis,
      freiDauerhaft: athleteProfiles.probezeitFreiDauerhaft,
      bonusTage: athleteProfiles.probezeitBonusTage,
      ...ABO_SPALTEN,
    })
    .from(athleteProfiles)
    .innerJoin(users, eq(users.id, athleteProfiles.userId))
    .where(eq(athleteProfiles.userId, userId))
    .limit(1);
  if (!row) return null;
  return {
    setupCompletedAt: row.setupCompletedAt ?? null,
    registriertAm: row.registriertAm ?? null,
    timezone: row.timezone ?? null,
    freiBis: row.freiBis ?? null,
    freiDauerhaft: row.freiDauerhaft ?? false,
    bonusTage: row.bonusTage ?? 0,
    abo: aboAusZeile(row),
  };
}

/**
 * Alle Athleten, bei denen eine Probezeit-Mail ueberhaupt in Frage kommt —
 * mit allem, was die Entscheidung braucht, in EINER Abfrage.
 *
 * WARUM EINE ABFRAGE UND NICHT EINE JE ATHLET: der Durchgang laeuft in jedem
 * Cron-Tick (alle paar Minuten). Ein `leseProbezeitAnker` pro Athlet waeren bei
 * 80 Konten 80 kleine Abfragen alle drei Minuten — genau die Sorte Last, die
 * in der Egress-Runde vom 05./06.09. abgebaut wurde.
 *
 * Der SQL-Filter ist bewusst nur ein grober Vorfilter (Einrichtung fertig,
 * nicht dauerhaft freigeschaltet). Die eigentliche Regel steht in
 * lib/probezeitMail.ts und bleibt dort die einzige — eine zweite Fassung in
 * SQL waere genau die Doppelung, die dieses Projekt an anderer Stelle schon
 * Widersprueche gekostet hat.
 */
export async function leseProbezeitKandidaten(): Promise<
  {
    userId: string;
    email: string;
    name: string | null;
    setupCompletedAt: Date | null;
    /** Registrierung — entscheidet zwischen 14 und 30 Tagen (probezeitRegel). */
    registriertAm: Date | null;
    timezone: string | null;
    freiBis: Date | null;
    freiDauerhaft: boolean;
    abo: AboZustand;
    /** Empfehlungsbonus — ohne ihn kaeme die Vorwarnung bei 44 Tagen viel zu frueh. */
    bonusTage: number;
  }[]
> {
  const rows = await db
    .select({
      userId: athleteProfiles.userId,
      email: users.email,
      name: users.name,
      setupCompletedAt: athleteProfiles.setupCompletedAt,
      registriertAm: users.createdAt,
      timezone: athleteProfiles.timezone,
      freiBis: athleteProfiles.probezeitFreiBis,
      freiDauerhaft: athleteProfiles.probezeitFreiDauerhaft,
      bonusTage: athleteProfiles.probezeitBonusTage,
      ...ABO_SPALTEN,
    })
    .from(athleteProfiles)
    .innerJoin(users, eq(users.id, athleteProfiles.userId))
    .where(
      and(
        eq(athleteProfiles.coachIntroCompleted, true),
        isNotNull(athleteProfiles.setupCompletedAt),
        eq(athleteProfiles.probezeitFreiDauerhaft, false),
      ),
    );
  return rows.map((row) => ({
    userId: row.userId,
    email: row.email,
    name: row.name?.trim() || null,
    setupCompletedAt: row.setupCompletedAt ?? null,
    registriertAm: row.registriertAm ?? null,
    timezone: row.timezone ?? null,
    freiBis: row.freiBis ?? null,
    freiDauerhaft: row.freiDauerhaft ?? false,
    bonusTage: row.bonusTage ?? 0,
    abo: aboAusZeile(row),
  }));
}

// ── ABO (lib/abo.ts, lib/stripeWebhook.ts) ────────────────────────────────
//
// Genau EIN Schreibpfad fuer den Abo-Zustand: setzeAboZustand, gerufen vom
// Stripe-Webhook und vom Abgleich auf /abo. Kein Formular, kein Werkzeug.

const ABO_SPALTEN = {
  aboStatus: athleteProfiles.aboStatus,
  aboBis: athleteProfiles.aboBis,
  aboPlan: athleteProfiles.aboPlan,
  aboKuendigt: athleteProfiles.aboKuendigt,
  aboSubscriptionId: athleteProfiles.aboSubscriptionId,
  stripeCustomerId: athleteProfiles.stripeCustomerId,
  aboPauseAb: athleteProfiles.aboPauseAb,
  aboPauseBis: athleteProfiles.aboPauseBis,
} as const;

function aboAusZeile(r: {
  aboStatus: string | null;
  aboBis: Date | null;
  aboPlan: string | null;
  aboKuendigt: boolean | null;
  aboSubscriptionId: string | null;
  stripeCustomerId: string | null;
  aboPauseAb: Date | null;
  aboPauseBis: Date | null;
}): AboZustand {
  return {
    status: r.aboStatus ?? null,
    bis: r.aboBis ?? null,
    plan: r.aboPlan === "monat" || r.aboPlan === "jahr" ? r.aboPlan : null,
    kuendigt: r.aboKuendigt ?? false,
    subscriptionId: r.aboSubscriptionId ?? null,
    customerId: r.stripeCustomerId ?? null,
    pauseAb: r.aboPauseAb ?? null,
    pauseBis: r.aboPauseBis ?? null,
  };
}

/** Der Abo-Zustand eines Athleten — null, wenn es das Profil nicht gibt. */
export async function leseAbo(userId: string): Promise<AboZustand | null> {
  const [row] = await db.select(ABO_SPALTEN).from(athleteProfiles).where(eq(athleteProfiles.userId, userId)).limit(1);
  return row ? aboAusZeile(row) : null;
}

/** Die Stripe-Kundennummer merken (beim ersten Checkout bzw. aus dem Ereignis). */
export async function setzeStripeCustomerId(userId: string, customerId: string): Promise<void> {
  await db.update(athleteProfiles).set({ stripeCustomerId: customerId }).where(eq(athleteProfiles.userId, userId));
}

/** Rueckweg vom Stripe-Ereignis zum Konto, wenn die Subscription kein userId-Metadatum traegt. */
export async function findeUserIdZuStripeCustomer(customerId: string): Promise<string | null> {
  const [row] = await db
    .select({ userId: athleteProfiles.userId })
    .from(athleteProfiles)
    .where(eq(athleteProfiles.stripeCustomerId, customerId))
    .limit(1);
  return row?.userId ?? null;
}

/**
 * Den Abo-Zustand schreiben — aber nur, wenn `stand` (Zeitpunkt des
 * Stripe-Ereignisses) nicht aelter ist als der gespeicherte. Stripe
 * garantiert keine Reihenfolge: ein "active" von 10:00, das nach dem
 * "canceled" von 10:05 eintrifft, darf den neueren Stand nicht ueberschreiben.
 * Bedingtes UPDATE statt Lesen-dann-Schreiben, damit zwei gleichzeitige
 * Ereignisse sich nicht ueberholen.
 */
export async function setzeAboZustand(
  userId: string,
  z: AboZustand,
  stand: Date,
): Promise<"geschrieben" | "veraltet" | "unbekannt"> {
  const rows = await db
    .update(athleteProfiles)
    .set({
      aboStatus: z.status,
      aboBis: z.bis == null ? null : z.bis instanceof Date ? z.bis : new Date(z.bis),
      aboPlan: z.plan,
      aboKuendigt: z.kuendigt,
      aboSubscriptionId: z.subscriptionId,
      // Die Kundennummer nur setzen, nie loeschen: ein Ereignis ohne Kunde
      // (sollte es das geben) darf den Rueckweg nicht kappen.
      ...(z.customerId ? { stripeCustomerId: z.customerId } : {}),
      // Die Pause dagegen IMMER wie gemeldet: fehlt sie an der Subscription,
      // gibt es keine — auch eine gestrichene muss hier verschwinden.
      aboPauseAb: z.pauseAb == null ? null : z.pauseAb instanceof Date ? z.pauseAb : new Date(z.pauseAb),
      aboPauseBis: z.pauseBis == null ? null : z.pauseBis instanceof Date ? z.pauseBis : new Date(z.pauseBis),
      aboAktualisiertAm: stand,
    })
    .where(and(eq(athleteProfiles.userId, userId), or(isNull(athleteProfiles.aboAktualisiertAm), lte(athleteProfiles.aboAktualisiertAm, stand))))
    .returning({ userId: athleteProfiles.userId });
  if (rows.length > 0) return "geschrieben";
  const [gibtEs] = await db.select({ userId: athleteProfiles.userId }).from(athleteProfiles).where(eq(athleteProfiles.userId, userId)).limit(1);
  return gibtEs ? "veraltet" : "unbekannt";
}

/** Eine Reservierung aus beanspruecheUpdate zurueckgeben — nach einem Fehlschlag, damit der Retry des Anbieters greift. */
export async function gibUpdateFrei(quelle: string, updateId: string | number): Promise<void> {
  try {
    await db.delete(verarbeiteteUpdates).where(and(eq(verarbeiteteUpdates.quelle, quelle), eq(verarbeiteteUpdates.updateId, String(updateId))));
  } catch (err) {
    console.error("gibUpdateFrei:", err);
  }
}

/**
 * Freischaltung vom Abo-Modell setzen oder aufheben (lib/probezeit.ts).
 * NUR der Betreiber ueber /admin — die App selbst setzt das nie. `dauerhaft`
 * loescht ein befristetes Datum: die beiden Formen schliessen sich aus.
 */
export async function setzeProbezeitFreischaltung(userId: string, frei: { dauerhaft: boolean; bis: Date | null }): Promise<void> {
  await db
    .update(athleteProfiles)
    .set({ probezeitFreiDauerhaft: frei.dauerhaft, probezeitFreiBis: frei.dauerhaft ? null : frei.bis })
    .where(eq(athleteProfiles.userId, userId));
}

export async function merkeRedsBeobachtung(userId: string, level: string, jetzt = new Date()): Promise<Date | null> {
  const [row] = await db
    .select({ seit: athleteProfiles.redsVerdachtSeit, geklaert: athleteProfiles.koerperkompositionGeklaertAm })
    .from(athleteProfiles)
    .where(eq(athleteProfiles.userId, userId))
    .limit(1);
  if (!row) return null;
  const alt = row.seit ?? null;
  const neu = naechsterRedsMarker({ level, seit: alt, geklaert: row.geklaert ?? null, jetzt });
  if ((neu?.getTime() ?? null) !== (alt?.getTime() ?? null)) {
    await db.update(athleteProfiles).set({ redsVerdachtSeit: neu }).where(eq(athleteProfiles.userId, userId));
  }
  return neu;
}

/**
 * Reserviert einen Plan-Anstoss fuer diesen Athleten — atomar, ueber
 * Vercel-Invocations hinweg (lib/plan.ts deferPlanRegeneration).
 *
 * Ein bedingtes UPDATE, wie claimMorningBriefing: nur wenn der letzte Versuch
 * aelter als `mindestabstandMs` ist (oder es keinen gab), wird
 * plan_last_attempt_at auf jetzt gesetzt und der letzte Fehler geloescht.
 * true = dieser Lauf darf anstossen; false = ein anderer war schneller.
 * Der Zeitstempel ist derselbe, den /plan als "laeuft gerade" liest und nach
 * dem der plan-review-Cron rotiert — kein neues Feld, das auseinanderlaufen
 * koennte.
 */
export async function beanspruchePlanAnstoss(userId: string, mindestabstandMs: number): Promise<boolean> {
  const sekunden = Math.max(1, Math.round(mindestabstandMs / 1000));
  const r = await db.execute(sql`
    update athlete_profiles
    set plan_last_attempt_at = now(), plan_last_regeneration_error = null
    where user_id = ${userId}
      and (plan_last_attempt_at is null or plan_last_attempt_at < now() - make_interval(secs => ${sekunden}))
    returning user_id
  `);
  return (r.rows?.length ?? 0) > 0;
}

/**
 * Vermerkt einen Anstoss zum Neuaufbau, OHNE ihn zu verwerfen (30.11.2026, lib/planAnstoss.ts):
 * plan_last_attempt_at auf jetzt — /plan zeigt damit "laeuft gerade" —, der letzte Fehler weg.
 * Ob geplant wird, entscheidet der Nachlauf in der eigenen Invocation (lib/plan.ts planeNachAnstoss).
 */
export async function vermerkePlanAnstoss(userId: string): Promise<void> {
  await db.execute(sql`
    update athlete_profiles
    set plan_last_attempt_at = now(), plan_last_regeneration_error = null
    where user_id = ${userId}
  `);
}

/** Wie lange die Sperre eines laufenden Neuaufbaus gilt (beanspruchePlanNeuplanung) — fuer den Nachlauf. */
export const PLAN_SPERRE_GILT_MS = CLAIM_TIMEOUT_MS;

/**
 * Was ein wartender Anstoss je Blick braucht (lib/planAnstoss.ts naechsterAnstossSchritt): die
 * Sperre des laufenden Neuaufbaus, den Anker des letzten erfolgreichen, den der letzten
 * Umplanung einer Woche, die letzte planungsrelevante Aenderung der Einstellungen und wann der
 * letzte Neuaufbau scheiterte. null, wenn es kein Profil gibt.
 */
export async function ladeAnstossLage(
  userId: string,
): Promise<{ sperreSeit: Date | null; anker: Date | null; umgeplantAm: Date | null; einstellungenAm: Date | null; fehlerAm: Date | null; versuchAm: Date | null } | null> {
  const [z] = await db
    .select({
      sperreSeit: athleteProfiles.planRegenClaimedAt,
      anker: athleteProfiles.planLastRegeneratedAt,
      umgeplantAm: athleteProfiles.planUmgeplantAm,
      einstellungenAm: athleteProfiles.settingsChangedAt,
      versuchAm: athleteProfiles.planLastAttemptAt,
      fehler: athleteProfiles.planLastRegenerationError,
    })
    .from(athleteProfiles)
    .where(eq(athleteProfiles.userId, userId))
    .limit(1);
  if (!z) return null;
  return {
    sperreSeit: z.sperreSeit ?? null,
    anker: z.anker ?? null,
    umgeplantAm: z.umgeplantAm ?? null,
    einstellungenAm: z.einstellungenAm ?? null,
    // recordRegenerationOutcome schreibt bei einem Fehler den Versuch mit; vermerkePlanAnstoss loescht den Fehler.
    fehlerAm: z.fehler ? (z.versuchAm ?? null) : null,
    versuchAm: z.versuchAm ?? null,
  };
}
