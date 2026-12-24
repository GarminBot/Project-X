// ── EBENE 1: DATA ENGINE ────────────────────────────────────────────────────
//
// Lädt den vollständigen Zustand eines Athleten EINMAL aus dem Tresor und
// reicht ihn an die Ebenen darüber weiter (Decision → Science → Memory → LLM).
//
// WARUM: Bisher lud jeder Kanal seine eigene Mischung — der Chat, das
// Morgen-Briefing, die Rückmeldung nach dem Training, der Nährstoff-Check und
// die Alarmprüfung hatten jeweils eigene, leicht abweichende Ladeblöcke
// (unterschiedliche Limits, mal mit Mahlzeiten, mal ohne). Das war nicht nur
// doppelter Code, sondern eine Fehlerquelle: derselbe Athlet sah je nach Kanal
// einen anderen Ausschnitt seiner eigenen Daten.
//
// Wichtig für die Kostenrechnung: Dieser Zustand ist BILLIG. Er besteht aus
// Datenbankabfragen und reiner Rechnung, kein einziger Modellaufruf. Genau
// darauf beruht die neue Architektur — 95 % der Entscheidungen entstehen hier
// und in lib/engines/decision.ts, das Modell erklärt sie nur noch.

import { mergeDuplicateActivities } from "../analyticsShaping";
import { HEALTH_CONTEXT_DAYS } from "../coach";
import { ladePlanSicht, getPlanAdherence, type PlanAdherenceDay } from "../plan";
import type { PlanDay } from "../planner";
import {
  getActivities,
  getAthleteProfile,
  getHealthMetrics,
  getLatestGarminSnapshot,
  getMealsForDay,
  getMemoryEntries,
  getRaces,
  getRennserien,
  getSourceOrder,
  getZyklusMarker,
  getCoachMessages,
  getOffeneNachrichten,
  getZyklusTage,
  type AthleteProfile,
  type MemoryEntry,
} from "../repo";
import { todayIsoIn, todayIsoZurich, todayRangeZurich, zeitzoneOderZurich } from "../time";
import { ladeKrankheitsVorgeschichte } from "../krankheitLaden";
import {
  activityLoad,
  computeAcwr,
  computeInjuryRisk,
  computeLoadSeries,
  LAST_ZEILEN,
  lastZeilenWarnung,
  computeRampRate,
  type SportBucket,
  wochenSprung,
} from "../trainingLoad";
import { acwrTragfaehigAus } from "../injuryKriterien";
import { detectOverload, flagWochenRueckblick, type OverloadVerdict } from "../overload";
import { computeReadiness, type Readiness } from "../readiness";
import { detectHealthAlerts, type HealthAlert } from "../alerts";
import { ladeEngineSettings } from "./settings";
import { garminOhneNacht, mitFertigerNacht, type NachtStand } from "../nachtLage";
import type { EngineSettings } from "@/db/schema";
import type { GarminSnapshot } from "../garminMetrics";
import { istAthletin } from "../geschlecht";
import { wirksamesRpe } from "../rpePruefung";
import { bewerteEnergieverfuegbarkeit } from "../redsLage";
import type { RedsVerdict } from "../reds";
import { ladeMahlzeitenFenster } from "../mahlzeitenFenster";
import { PROAKTIV_VERLAUF_LADEN } from "../proaktivVerlauf";
import { ladeEigenePrognoseKontext } from "../eigenePrognoseLaden";
import type { EigenePrognoseKontextDaten } from "../eigenePrognose";
import type { MahlzeitenFenster } from "../mahlzeitenFenster";

// Wie weit die Lastberechnung zurückschaut. 120 Tage, damit CTL (42-Tage-EWMA)
// am ersten betrachteten Tag bereits eingeschwungen ist.
const LOAD_LOOKBACK_DAYS = 120;

export type AthleteState = {
  userId: string;
  today: string;
  profile: AthleteProfile;

  /** Doppel-Einträge zusammengeführt, fehlende Pace gerechnet. */
  activities: ReturnType<typeof mergeDuplicateActivities<Awaited<ReturnType<typeof getActivities>>[number]>>;
  /**
   * Die UNGEMERGTE Liste, wie getActivities sie liefert.
   *
   * Die Kontext-Bauer (Post-Workout, Morgengruss, Naehrstoff-Check) geben
   * bewusst die rohe Liste an buildAthleteContext — dort wird selbst
   * gruppiert, und eine gemergte Zeile traegt nicht jedes Feld der
   * Zweitquelle. Wer den Zustand als einzige Ladung je Phase benutzt,
   * nimmt hier exakt die Liste, die er vorher selbst geladen hat.
   */
  rawActivities: Awaited<ReturnType<typeof getActivities>>;
  /** Die Quellen-Reihenfolge des Athleten, mit der gemergt wurde. */
  quellenReihenfolge: string[];
  /** Garmins letzter Tages-Schnappschuss (garmin_metrics.payload), oder null. */
  garmin: GarminSnapshot | null;
  /** Unsere eigene Wettkampfprognose — dieselbe Rechnung wie /analytics und der Chat. */
  eigenePrognose: EigenePrognoseKontextDaten | null;
  /** Das ganze Ergebnis von ladePlanSicht — die Plan-Felder unten sind daraus abgeleitet. */
  sicht: Awaited<ReturnType<typeof ladePlanSicht>>;
  /** Heute ohne Nachtwerte, solange `nacht` nicht traegt (lib/nachtLage.ts). */
  healthDays: Awaited<ReturnType<typeof getHealthMetrics>>;
  /** Der Stand der Nacht auf heute (R-143). */
  nacht: NachtStand;
  /**
   * Zyklus-Eintraege ueber das LAENGERE Fenster (getZyklusTage, 150 Tage).
   *
   * Gehoert in den Zustand, weil er die eine Ladung je Phase ist: bis
   * hierher luden nur Web-Chat, Messenger und Morgengruss das Fenster
   * selbst, und die uebrigen neun Kontext-Aufrufer sahen ueber healthDays
   * nur 60 Tage — dort war die 90-Tage-Schwelle des RED-S-Zyklussignals
   * (RF-08a) strukturell unerreichbar. Ohne Einwilligung leer.
   */
  zyklusTage: Awaited<ReturnType<typeof getZyklusTage>>;
  /** Krankheitstage vor dem Fenster von `healthDays` — eine offene Krankheit endet nicht mit dem Fenster. */
  krankheitsVorher: Awaited<ReturnType<typeof ladeKrankheitsVorgeschichte>>;
  /** Zyklus-Kategorien der Athletin (lib/zyklusMarker.ts), nur mit Einwilligung. */
  zyklusMarker: Awaited<ReturnType<typeof getZyklusMarker>>;
  races: Awaited<ReturnType<typeof getRaces>>;
  /** Die Marker der MX-Rennserien (R-85) — getRaces liefert sie bewusst nicht. */
  rennserien: Awaited<ReturnType<typeof getRennserien>>;
  memory: MemoryEntry[];
  mealsToday: MahlzeitenFenster["heute"];
  /** Schon eingeplante Nachrichten — siehe geplanteNachrichtenBlock in lib/coach.ts. */
  geplant: Awaited<ReturnType<typeof getOffeneNachrichten>>;
  /** Der juengste Gespraechsverlauf — siehe lib/proaktivVerlauf.ts. */
  verlauf: Awaited<ReturnType<typeof getCoachMessages>>;
  /** Das Screening-Fenster (Abschnitt 6.1) — siehe lib/mahlzeitenFenster.ts. */
  mahlzeitenFenster: MahlzeitenFenster["fenster"];

  plan: PlanDay[];
  roughPlan: PlanDay[];
  macroOutlook: { weekOffset: number; label: string; focus: string }[];
  planIsCustom: boolean;
  planSource: string | null;
  planRoughIsCustom: boolean;
  planCoverageUntil: string | null;
  currentPhase: { label: string; focus: string };
  adherence: PlanAdherenceDay[];

  // ── Abgeleitetes (Science Engine, rein gerechnet) ────────────────────────
  load: { ctl: number; atl: number; tsb: number } | null;
  /**
   * Die Form der letzten Tage, chronologisch (heute zuletzt).
   *
   * 16.1 verbietet, TSB als absolute Schwelle zu benutzen — im Aufbau ist eine
   * negative Form der ERWARTETE Zustand. Entscheidend ist die Richtung ueber
   * 3-5 Tage (5.1), und dafuer braucht die Decision Engine die Reihe, nicht
   * nur den letzten Wert.
   */
  tsbSeries: number[];
  acwr: number | null;
  /**
   * Traegt die Load Ratio (lib/injuryKriterien.ts)? Morgengruss, Rueckmeldung und
   * Zweitmeinung nennen sie sonst ohne den Zusatz, den der Chat-Kontext traegt
   * (Pruefer-Befund 16.11.2026).
   */
  acwrTragfaehig: boolean;
  rampRate: number | null;
  injuryRisk: ReturnType<typeof computeInjuryRisk>;
  readiness: Readiness;
  overload: OverloadVerdict;
  /** Energieverfuegbarkeits-Screening (6.1/6.2) — dieselbe Rechnung wie im Athletenkontext. */
  reds: RedsVerdict;
  alerts: HealthAlert[];
  /** Trainingsminuten der letzten 7 Tage je Sportart. */
  weekMinutesBySport: Record<SportBucket, number>;

  /**
   * Die Schwellen, mit denen dieser Zustand gerechnet wurde. Reichen die
   * Aufrufer an die Decision Engine weiter, statt sie erneut zu laden — sonst
   * könnten Zustand und Entscheidung mit unterschiedlichen Werten arbeiten
   * (der Cache läuft pro Prozess und kann zwischendurch ablaufen).
   */
  settings: Required<EngineSettings>;
};

/**
 * Laedt den Tresor-Zustand — und ist seit dem Egress-Umbau (05.09.2026) die
 * EINE Ladung je Phase.
 *
 * Gemessen an der Produktion: dieselbe Liste von 500 Aktivitaeten, dieselben
 * 60 Gesundheitstage und dasselbe Profil gingen je Athleten-Tick drei- bis
 * fuenfmal ueber die Leitung — Post-Workout lud sie selbst und rief danach
 * diese Funktion; der Morgengruss lud sie trotz uebergebenem Zustand nochmals;
 * der Naehrstoff-Check bekam gar keinen Zustand. Jetzt tragen rawActivities,
 * garmin und sicht alles, was die Kontext-Bauer brauchen, und die Kanaele
 * nehmen es von hier statt selbst zu laden.
 *
 * opts.profile: ein bereits geladenes Profil weiterreichen (der proaktive
 * Lauf hat es Sekunden vorher fuer die Faelligkeitspruefung geholt).
 */
export async function loadAthleteState(
  userId: string,
  opts: {
    profile?: AthleteProfile;
    /** Der Stand der Nacht, wenn der Aufrufer es besser weiss als die Tageszeilen (lib/proactive.ts nach der Aufwach-Pruefung). */
    nacht?: NachtStand;
  } = {},
): Promise<AthleteState> {
  const today = todayIsoZurich();
  const profile = opts.profile ?? (await getAthleteProfile(userId));

  // Die Quellen-Reihenfolge des Athleten zuerst: sie bestimmt sowohl, welche
  // Gesundheitsquelle pro Feld führt, als auch welche Zeile bei einer doppelt
  // gelieferten Einheit die Basis bildet. Beides muss aus DERSELBEN Liste
  // kommen, sonst urteilt der Zustand nach einer anderen Reihenfolge als die
  // Anzeige.
  const quellenReihenfolge = await getSourceOrder(userId);
  const [rawActivities, gesundheitsTage, races, memory, mahlzeiten, cfg, garminRow, zyklusTage, zyklusMarker, geplant, verlauf, eigenePrognose, rennserien, krankheitsVorher] = await Promise.all([
    getActivities(userId, LAST_ZEILEN),
    getHealthMetrics(userId, HEALTH_CONTEXT_DAYS, undefined, quellenReihenfolge),
    getRaces(userId),
    getMemoryEntries(userId),
    ladeMahlzeitenFenster(userId),
    ladeEngineSettings(),
    getLatestGarminSnapshot(userId),
    // Das lange Zyklusfenster — dasselbe, das die Chat-Pfade laden. Ohne es
    // urteilte der Zustand ueber 60 Tage, der Kontext ueber 150: zwei
    // Screenings aus denselben Daten.
    getZyklusTage(userId),
    getZyklusMarker(userId),
    // Was schon auf eine Uhrzeit gelegt ist. Hier geladen und nicht im
    // Kanal, weil alle drei Prosa-Pfade schedule_message rufen koennen und
    // sonst jeder einzeln nachsehen muesste — genau der Nachsehen-Aufruf,
    // der am 10.09.2026 die Morgennachricht gekostet hat.
    getOffeneNachrichten(userId),
    // Der juengste Gespraechsverlauf, BEIDE Rollen. Bis zum 16.09.2026 las
    // ihn nur der Morgengruss, und dort gefiltert auf die eigenen
    // Nachrichten — was der Athlet geschrieben hatte, sah keine der
    // automatischen Nachrichten. Wie viel davon mitgeht, sagt
    // lib/proaktivVerlauf.ts (R-141: die letzten zehn Beitraege).
    getCoachMessages(userId, PROAKTIV_VERLAUF_LADEN.tage, PROAKTIV_VERLAUF_LADEN.zeilen),
    ladeEigenePrognoseKontext(userId, { heute: today, geburtsjahr: profile.birthYear ?? null }),
    getRennserien(userId),
    ladeKrankheitsVorgeschichte(userId),
  ]);
  const activities = mergeDuplicateActivities(rawActivities, quellenReihenfolge);
  // Der Tag SEINER Nacht, in seiner Zone — wie in lib/proactive.ts und lib/coach.ts.
  const nachtTag = todayIsoIn(zeitzoneOderZurich(profile.timezone));
  // Solange die Nacht auf heute nicht fertig ist, rechnet und schreibt niemand mit ihren Werten
  // (R-143, lib/nachtLage.ts): Bereitschaft, Ueberlastung und Alarme haben heute dann keine.
  const { tage: healthDays, stand: nacht } = mitFertigerNacht(gesundheitsTage, nachtTag, opts.nacht);

  const ext = await ladePlanSicht(userId, profile);
  const adherence = await getPlanAdherence(userId, activities, today);

  // ── Lastberechnung (Banister) ────────────────────────────────────────────
  const loadStart = shiftIso(today, -LOAD_LOOKBACK_DAYS);
  const dailyLoad = new Map<string, number>();
  // Ohne Vorfilter — siehe app/analytics/page.tsx: die Ausgabe wird ohnehin
  // auf das Fenster beschnitten, der Vorfilter begrenzte nur den Anlauf.
  for (const a of activities) {
    dailyLoad.set(a.date, (dailyLoad.get(a.date) ?? 0) + activityLoad(a, profile.performanceSettings));
  }
  lastZeilenWarnung(activities.length, "Data Engine");
  const series = computeLoadSeries(dailyLoad, loadStart, today, "voll");
  const latest = series[series.length - 1] ?? null;
  const acwr = computeAcwr(dailyLoad, today);
  // Bei tiefer Grundlast ein Rechenartefakt (lib/injuryKriterien.ts) — wie im Kontext.
  const acwrOk = acwrTragfaehigAus(dailyLoad, latest?.ctl, today);
  const rampRate = computeRampRate(series);

  // ── Energieverfuegbarkeit (6.1/6.2): DIESELBE Zusammenstellung wie im ──
  // Athletenkontext (lib/redsLage.ts). Der proaktive Lauf liest daraus das
  // Level und fuehrt den RF-12-Marker (merkeRedsBeobachtung).
  const redsLage = bewerteEnergieverfuegbarkeit({
    einheiten: activities,
    healthDays,
    zyklusTage,
    zyklusMarker,
    mahlzeitenFenster: mahlzeiten.fenster,
    adherence,
    races,
    profile,
    today,
    tsbSeries: series.map((d) => d.tsb),
    // R-85: in der Serie ist eine Testwoche keine geplante Entlastung — derselbe Stand wie der Kontext.
    rennserien,
  });

  const readiness = computeReadiness(
    healthDays.map((h) => ({ date: h.date, sleepHours: h.sleepHours, restingHr: h.restingHr, restingHrMethod: h.restingHrMethod, hrv: h.hrv, bodyBattery: h.bodyBattery })),
    activities.map((a) => ({ date: a.date, durationMin: a.durationMin })),
  );

  const overload = detectOverload({
    days: healthDays.map((h) => ({ date: h.date, hrv: h.hrv, restingHr: h.restingHr, restingHrMethod: h.restingHrMethod, sleepHours: h.sleepHours, sleepStatus: h.sleepStatus })),
    acwr,
    acwrTragfaehig: acwrOk,
    // RF-01.3: bei Athletinnen loesen HRV und Ruhepuls allein kein Downgrade
    // aus — in der Lutealphase sinkt die HRV systematisch um 3-9 % und der
    // Ruhepuls steigt um rund 3 %, auf die eigene Baseline normalisiert fast
    // eine ganze Standardabweichung. Die Schwelle hier liegt bei 1.5 SD.
    //
    // Solange keine phasenspezifische Baseline existiert (RF-01.1+2, eigene
    // Phase mit Torbedingung), gilt das fuer JEDE Athletin — unabhaengig
    // davon, ob sie Zyklusdaten teilt. Das schliesst die Luecke in die
    // vorsichtige Richtung. Sobald die Baseline steht, kommt hier eine
    // zweite Bedingung dazu.
    zweitsignalPflicht: istAthletin(profile.sex),
    // Eine Zahl, die nicht zum Puls passt, zaehlt erst nach seiner Bestaetigung (R-130).
    recentRpe: activities
      .map((a) => wirksamesRpe(a, profile.performanceSettings))
      .filter((r): r is number => r != null)
      .slice(0, 3)
      .reverse(),
    tsbSeries: series.map((d) => d.tsb),
    // Montag bis heute gegen die Vorwoche (lib/trainingLoad.ts, 07.11.2026).
    wochenSprung: wochenSprung(activities, today),
    stressWerte: healthDays.map((h) => h.stressScore),
    // 5.8 / R-59: die subjektiven Morgen-Items, neuester Tag zuerst.
    morgenTage: healthDays.map((h) => ({ date: h.date, check: h.morgenCheck })),
    flagWochenInFolge: flagWochenRueckblick({
      days: healthDays.map((h) => ({ date: h.date, hrv: h.hrv, restingHr: h.restingHr, restingHrMethod: h.restingHrMethod, sleepHours: h.sleepHours })),
      dailyLoadByDate: dailyLoad,
      activities,
      today,
      // RF-01.3 gilt auch fuer die Rueckrechnung.
      zweitsignalPflicht: istAthletin(profile.sex),
    }),
  });

  // Die auf /admin gesetzten Schwellen MÜSSEN hier durchschlagen: sonst
  // urteilt der Zustand (und damit die Decision Engine und die Admin-Ansicht)
  // nach den Code-Vorgaben, während die tatsächlich verschickte Alarm-Nachricht
  // nach den eingestellten Werten entscheidet. Zwei Urteile aus denselben
  // Daten — beim Testen der Admin-Seite genau so aufgefallen.
  const garmin = garminOhneNacht((garminRow?.payload ?? null) as GarminSnapshot | null, nachtTag, nacht);
  const alerts = detectHealthAlerts(
    healthDays.map((h) => ({
          date: h.date,
          restingHr: h.restingHr,
          restingHrMethod: h.restingHrMethod,
          hrv: h.hrv,
          sleepHours: h.sleepHours,
          sleepStatus: h.sleepStatus,
          tagesDetail: h.tagesDetail ?? null,
          handgelenkTempC: (h.sleepDetail as { handgelenkTempC?: number | null } | null)?.handgelenkTempC ?? null,
          hautAbweichungC: garminRow?.date === h.date ? (garmin?.tag?.hautAbweichungC ?? null) : null,
        })),
    cfg,
  );

  const sevenAgo = shiftIso(today, -7);
  const weekMinutesBySport: Record<SportBucket, number> = { run: 0, ride: 0, swim: 0, other: 0 };
  for (const a of activities.filter((x) => x.date >= sevenAgo)) {
    const { classifySport } = await import("../trainingLoad");
    weekMinutesBySport[classifySport(a.type)] += a.durationMin;
  }

  return {
    userId,
    today,
    profile,
    activities,
    healthDays,
    nacht,
    krankheitsVorher,
    zyklusTage,
    zyklusMarker,
    races,
    rennserien,
    memory,
    rawActivities,
    quellenReihenfolge,
    garmin,
    eigenePrognose,
    sicht: ext,
    mealsToday: mahlzeiten.heute,
    geplant,
    verlauf,
    mahlzeitenFenster: mahlzeiten.fenster,
    plan: ext.plan,
    roughPlan: ext.roughPlan ?? [],
    macroOutlook: ext.macroOutlook ?? [],
    planIsCustom: Boolean(ext.isCustom),
    planSource: ext.source ?? null,
    planRoughIsCustom: Boolean(ext.roughIsCustom),
    planCoverageUntil: ext.customCoverageUntil ?? null,
    currentPhase: ext.currentPhase,
    adherence,
    load: latest ? { ctl: latest.ctl, atl: latest.atl, tsb: latest.tsb } : null,
    tsbSeries: series.map((d) => d.tsb),
    acwr,
    acwrTragfaehig: acwrOk,
    rampRate,
    injuryRisk: computeInjuryRisk(acwr, rampRate, acwrOk),
    readiness,
    overload,
    reds: redsLage.reds,
    alerts,
    weekMinutesBySport,
    settings: cfg,
  };
}

function shiftIso(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

