// Die EINE Tabelle aller HealthKit-Typen, die die Sync-App anfordert.
//
// Jeder Eintrag hat Familie, Klasse, Einheit und Frist. Ein Typ ohne Frist
// ist ein Fehler, kein Standardwert (tests/healthkitTypen.test.mjs) — genau
// so verlangt es AUFTRAG-IOS-SYNC-APP.md, Abschnitt 2.1: "Roh bleibt, solange
// es jemand liest; danach bleibt die Verdichtung."
//
// Warum das SERVERSEITIG liegt und nicht in der App: der Server bestimmt die
// Typenliste (Antwortfeld typesWanted). So wird die Zyklus-Freigabe
// serverseitig durchgesetzt, und ein neuer Typ braucht kein App-Update — ein
// EAS-Build kostet 20-90 Minuten, eine Zeile hier kostet einen Deploy.
//
// Abhaengigkeitsfrei (kein Drizzle, kein Next), damit die App das Modul in
// Phase 2 direkt importieren kann (Metro watchFolders auf web/lib/healthkit).

export type HkFamilie = "quantity" | "category" | "workout" | "correlation" | "characteristic";

/**
 * Was mit den Rohwerten passiert:
 *   hochfrequenz   viele Samples am Tag (Puls, Schritte, Energie, Distanz …):
 *                  roh ROH_FRIST_HOCHFREQUENZ_TAGE, danach nur Stundenwerte
 *   tageswert      ein bis wenige Werte am Tag: roh unbegrenzt
 *   category       Zustaende und Ereignisse (Schlafphasen, Zyklus, Symptome):
 *                  roh unbegrenzt
 *   workout        die Einheit als Ganzes: roh unbegrenzt, Verlauf an der
 *                  Aktivitaet
 *   charakteristik einmalige Angaben (Geburtsdatum, Geschlecht)
 */
export type HkKlasse = "hochfrequenz" | "tageswert" | "category" | "workout" | "charakteristik";

/** In welche bestehende Tabelle ein Typ abgebildet wird (lib/healthkit/abbildung.ts). */
export type HkAbbildung =
  | "sleep"
  | "restingHr"
  | "hrv"
  | "vo2max"
  | "steps"
  | "weight"
  | "atmung"
  | "spo2"
  | "wristTemp"
  | "calories"
  | "carbs"
  | "protein"
  | "fat"
  | "menstrualFlow"
  | "workout";

export type HkTyp = {
  /** Voller Apple-Identifier, z.B. HKQuantityTypeIdentifierStepCount. */
  id: string;
  familie: HkFamilie;
  klasse: HkKlasse;
  /**
   * Einheit, in der die App den Wert schickt (HealthKit-Unit-Schreibweise).
   * null bei Category/Workout/Charakteristik.
   */
  einheit: string | null;
  /** Rohwerte verfallen nach so vielen Tagen; null = unbegrenzt. */
  rohFristTage: number | null;
  /**
   * Braucht die Zyklus-Einwilligung (athlete_profiles.cycle_consent_at).
   * Ohne sie steht der Typ NICHT in typesWanted, und ein trotzdem geliefertes
   * Sample wird verworfen, nicht gespeichert.
   */
  zyklus: boolean;
  abbildung?: HkAbbildung;
};

/** Diagnosefenster fuer Hochfrequenz-Rohwerte — eine Zahl, bewusst hier. */
export const ROH_FRIST_HOCHFREQUENZ_TAGE = 30;

const Q = "HKQuantityTypeIdentifier";
const C = "HKCategoryTypeIdentifier";
const X = "HKCharacteristicTypeIdentifier";

function hf(name: string, einheit: string, abbildung?: HkAbbildung): HkTyp {
  return { id: Q + name, familie: "quantity", klasse: "hochfrequenz", einheit, rohFristTage: ROH_FRIST_HOCHFREQUENZ_TAGE, zyklus: false, abbildung };
}
function tw(name: string, einheit: string, abbildung?: HkAbbildung, zyklus = false): HkTyp {
  return { id: Q + name, familie: "quantity", klasse: "tageswert", einheit, rohFristTage: null, zyklus, abbildung };
}
function cat(name: string, abbildung?: HkAbbildung, zyklus = false): HkTyp {
  return { id: C + name, familie: "category", klasse: "category", einheit: null, rohFristTage: null, zyklus, abbildung };
}
function ch(name: string): HkTyp {
  return { id: X + name, familie: "characteristic", klasse: "charakteristik", einheit: null, rohFristTage: null, zyklus: false };
}

export const HK_TYPEN: readonly HkTyp[] = [
  // ── Hochfrequenz: Aktivitaet und Kreislauf im Tagesverlauf ────────────────
  hf("StepCount", "count", "steps"),
  hf("DistanceWalkingRunning", "m"),
  hf("DistanceCycling", "m"),
  hf("DistanceSwimming", "m"),
  hf("DistanceWheelchair", "m"),
  hf("DistanceDownhillSnowSports", "m"),
  hf("DistanceRowing", "m"),
  hf("DistancePaddleSports", "m"),
  hf("DistanceSkatingSports", "m"),
  hf("DistanceCrossCountrySkiing", "m"),
  hf("ActiveEnergyBurned", "kcal"),
  hf("BasalEnergyBurned", "kcal"),
  hf("FlightsClimbed", "count"),
  hf("PushCount", "count"),
  hf("SwimmingStrokeCount", "count"),
  hf("AppleExerciseTime", "min"),
  hf("AppleStandTime", "min"),
  hf("AppleMoveTime", "min"),
  hf("HeartRate", "count/min"),
  hf("WalkingSpeed", "m/s"),
  hf("WalkingStepLength", "m"),
  hf("WalkingDoubleSupportPercentage", "%"),
  hf("WalkingAsymmetryPercentage", "%"),
  hf("StairAscentSpeed", "m/s"),
  hf("StairDescentSpeed", "m/s"),
  hf("RunningSpeed", "m/s"),
  hf("RunningPower", "W"),
  hf("RunningStrideLength", "m"),
  hf("RunningVerticalOscillation", "cm"),
  hf("RunningGroundContactTime", "ms"),
  hf("CyclingSpeed", "m/s"),
  hf("CyclingPower", "W"),
  hf("CyclingCadence", "count/min"),
  hf("RowingSpeed", "m/s"),
  hf("PaddleSportsSpeed", "m/s"),
  hf("CrossCountrySkiingSpeed", "m/s"),
  hf("PhysicalEffort", "kcal/hr·kg"),
  hf("EnvironmentalAudioExposure", "dBASPL"),
  hf("HeadphoneAudioExposure", "dBASPL"),
  hf("EnvironmentalSoundReduction", "dBASPL"),
  hf("UVExposure", "count"),
  hf("TimeInDaylight", "min"),
  hf("UnderwaterDepth", "m"),
  hf("WaterTemperature", "degC"),

  // ── Tageswerte: Kreislauf, Atmung, Koerper ─────────────────────────────────
  tw("RestingHeartRate", "count/min", "restingHr"),
  tw("WalkingHeartRateAverage", "count/min"),
  tw("HeartRateVariabilitySDNN", "ms", "hrv"),
  tw("HeartRateRecoveryOneMinute", "count/min"),
  tw("AtrialFibrillationBurden", "%"),
  tw("VO2Max", "mL/min·kg", "vo2max"),
  tw("RespiratoryRate", "count/min", "atmung"),
  tw("OxygenSaturation", "%", "spo2"),
  tw("PeripheralPerfusionIndex", "%"),
  tw("BloodPressureSystolic", "mmHg"),
  tw("BloodPressureDiastolic", "mmHg"),
  tw("BloodGlucose", "mg/dL"),
  tw("BodyTemperature", "degC"),
  tw("AppleSleepingWristTemperature", "degC", "wristTemp"),
  tw("AppleSleepingBreathingDisturbances", "count"),
  tw("BodyMass", "kg", "weight"),
  tw("BodyMassIndex", "count"),
  tw("BodyFatPercentage", "%"),
  tw("LeanBodyMass", "kg"),
  tw("Height", "cm"),
  tw("WaistCircumference", "cm"),
  tw("SixMinuteWalkTestDistance", "m"),
  tw("AppleWalkingSteadiness", "%"),
  tw("CyclingFunctionalThresholdPower", "W"),
  tw("EstimatedWorkoutEffortScore", "count"),
  tw("WorkoutEffortScore", "count"),
  tw("NumberOfTimesFallen", "count"),
  tw("ElectrodermalActivity", "mcS"),
  tw("InhalerUsage", "count"),
  tw("InsulinDelivery", "IU"),
  tw("BloodAlcoholContent", "%"),
  tw("ForcedVitalCapacity", "L"),
  tw("ForcedExpiratoryVolume1", "L"),
  tw("PeakExpiratoryFlowRate", "L/min"),
  tw("NikeFuel", "count"),
  // Basaltemperatur ist ein Zyklus-Messwert (Ovulationsbestimmung).
  tw("BasalBodyTemperature", "degC", undefined, true),

  // ── Tageswerte: Ernaehrung (Cronometer, MyFitnessPal, Yazio) ───────────────
  tw("DietaryEnergyConsumed", "kcal", "calories"),
  tw("DietaryCarbohydrates", "g", "carbs"),
  tw("DietaryProtein", "g", "protein"),
  tw("DietaryFatTotal", "g", "fat"),
  tw("DietaryFatSaturated", "g"),
  tw("DietaryFatMonounsaturated", "g"),
  tw("DietaryFatPolyunsaturated", "g"),
  tw("DietaryCholesterol", "mg"),
  tw("DietaryFiber", "g"),
  tw("DietarySugar", "g"),
  tw("DietarySodium", "mg"),
  tw("DietaryPotassium", "mg"),
  tw("DietaryCalcium", "mg"),
  tw("DietaryIron", "mg"),
  tw("DietaryMagnesium", "mg"),
  tw("DietaryZinc", "mg"),
  tw("DietaryPhosphorus", "mg"),
  tw("DietaryIodine", "mcg"),
  tw("DietarySelenium", "mcg"),
  tw("DietaryCopper", "mg"),
  tw("DietaryManganese", "mg"),
  tw("DietaryChromium", "mcg"),
  tw("DietaryMolybdenum", "mcg"),
  tw("DietaryChloride", "mg"),
  tw("DietaryVitaminA", "mcg"),
  tw("DietaryVitaminB6", "mg"),
  tw("DietaryVitaminB12", "mcg"),
  tw("DietaryVitaminC", "mg"),
  tw("DietaryVitaminD", "mcg"),
  tw("DietaryVitaminE", "mg"),
  tw("DietaryVitaminK", "mcg"),
  tw("DietaryThiamin", "mg"),
  tw("DietaryRiboflavin", "mg"),
  tw("DietaryNiacin", "mg"),
  tw("DietaryFolate", "mcg"),
  tw("DietaryBiotin", "mcg"),
  tw("DietaryPantothenicAcid", "mg"),
  tw("DietaryCaffeine", "mg"),
  tw("DietaryWater", "mL"),

  // ── Category: Schlaf, Ereignisse, Achtsamkeit ──────────────────────────────
  cat("SleepAnalysis", "sleep"),
  cat("AppleStandHour"),
  cat("MindfulSession"),
  cat("HighHeartRateEvent"),
  cat("LowHeartRateEvent"),
  cat("IrregularHeartRhythmEvent"),
  cat("LowCardioFitnessEvent"),
  cat("AppleWalkingSteadinessEvent"),
  cat("EnvironmentalAudioExposureEvent"),
  cat("HeadphoneAudioExposureEvent"),
  cat("HandwashingEvent"),
  cat("ToothbrushingEvent"),
  cat("SleepApneaEvent"),

  // ── Category: Zyklus-Familie — nur mit Einwilligung ────────────────────────
  cat("MenstrualFlow", "menstrualFlow", true),
  cat("IntermenstrualBleeding", undefined, true),
  cat("PersistentIntermenstrualBleeding", undefined, true),
  cat("ProlongedMenstrualPeriods", undefined, true),
  cat("IrregularMenstrualCycles", undefined, true),
  cat("InfrequentMenstrualPeriods", undefined, true),
  cat("CervicalMucusQuality", undefined, true),
  cat("OvulationTestResult", undefined, true),
  cat("ProgesteroneTestResult", undefined, true),
  cat("PregnancyTestResult", undefined, true),
  cat("Pregnancy", undefined, true),
  cat("Lactation", undefined, true),
  cat("Contraceptive", undefined, true),
  cat("BleedingDuringPregnancy", undefined, true),
  cat("BleedingAfterPregnancy", undefined, true),
  cat("SexualActivity", undefined, true),
  cat("VaginalDryness", undefined, true),

  // ── Category: Symptome (Apples Symptom-Protokoll) ──────────────────────────
  cat("AbdominalCramps"),
  cat("Acne"),
  cat("AppetiteChanges"),
  cat("BladderIncontinence"),
  cat("Bloating"),
  cat("BreastPain"),
  cat("ChestTightnessOrPain"),
  cat("Chills"),
  cat("Constipation"),
  cat("Coughing"),
  cat("Diarrhea"),
  cat("Dizziness"),
  cat("DrySkin"),
  cat("Fainting"),
  cat("Fatigue"),
  cat("Fever"),
  cat("GeneralizedBodyAche"),
  cat("HairLoss"),
  cat("Headache"),
  cat("Heartburn"),
  cat("HotFlashes"),
  cat("LossOfSmell"),
  cat("LossOfTaste"),
  cat("LowerBackPain"),
  cat("MemoryLapse"),
  cat("MoodChanges"),
  cat("Nausea"),
  cat("NightSweats"),
  cat("PelvicPain"),
  cat("RapidPoundingOrFlutteringHeartbeat"),
  cat("RunnyNose"),
  cat("ShortnessOfBreath"),
  cat("SinusCongestion"),
  cat("SkippedHeartbeat"),
  cat("SleepChanges"),
  cat("SoreThroat"),
  cat("Vomiting"),
  cat("Wheezing"),

  // ── Korrelationen: zwei Werte, die zusammengehoeren ─────────────────────────
  // Blutdruck = systolisch + diastolisch in EINEM Sample. Die Bestandteile
  // stehen in metadata.objekte (App: hk.ts correlation), value bleibt null.
  // Keine Abbildung — es gibt keine Spalte dafuer; lesbar ueber get_health_samples.
  { id: "HKCorrelationTypeIdentifierBloodPressure", familie: "correlation", klasse: "tageswert", einheit: null, rohFristTage: null, zyklus: false },

  // ── Workouts und Charakteristika ───────────────────────────────────────────
  { id: "HKWorkoutTypeIdentifier", familie: "workout", klasse: "workout", einheit: null, rohFristTage: null, zyklus: false, abbildung: "workout" },
  ch("DateOfBirth"),
  ch("BiologicalSex"),
  ch("BloodType"),
  ch("FitzpatrickSkinType"),
  ch("WheelchairUse"),
  ch("ActivityMoveMode"),
];

const NACH_ID: ReadonlyMap<string, HkTyp> = new Map(HK_TYPEN.map((t) => [t.id, t]));

export function hkTyp(id: string): HkTyp | undefined {
  return NACH_ID.get(id);
}

/** Alle Zyklus-Typen — die Loeschliste beim Widerruf (lib/repo.ts setzeZyklusEinwilligung). */
export const HK_ZYKLUS_TYPEN: readonly string[] = HK_TYPEN.filter((t) => t.zyklus).map((t) => t.id);

/** Typen, deren Rohwerte verfallen, mit ihrer Frist. */
export const HK_VERFALL: ReadonlyArray<{ id: string; fristTage: number }> = HK_TYPEN.filter(
  (t): t is HkTyp & { rohFristTage: number } => t.rohFristTage != null,
).map((t) => ({ id: t.id, fristTage: t.rohFristTage }));

/**
 * Was die App fuer diesen Athleten anfordern soll.
 *
 * Die Zyklus-Familie steht NUR mit Einwilligung in der Liste. Die App zeigt
 * den Berechtigungs-Dialog genau fuer diese Typen — wer nicht eingewilligt
 * hat, sieht die reproduktiven Typen dort gar nicht erst.
 */
export function typenFuer(zyklusEinwilligung: boolean): string[] {
  return HK_TYPEN.filter((t) => !t.zyklus || zyklusEinwilligung).map((t) => t.id);
}

/**
 * Einheit je Quantity-Typ, in der die App abfragen soll (Antwortfeld
 * typeUnits). Ohne Vorgabe nimmt HealthKit die bevorzugte Einheit des
 * Geraets — und die haengt an der Landeseinstellung (lb statt kg, mi statt m,
 * degF statt degC). Der Server rechnet nur das Gewicht um; alles andere
 * kaeme in einer Einheit an, die niemand erwartet. Die App faellt auf die
 * Geraete-Einheit zurueck, wenn HealthKit eine Vorgabe ablehnt, und schickt
 * die tatsaechliche Einheit ohnehin mit jedem Sample.
 */
export function einheitenFuer(zyklusEinwilligung: boolean): Record<string, string> {
  const out: Record<string, string> = {};
  for (const t of HK_TYPEN) {
    if (t.familie !== "quantity" || !t.einheit) continue;
    if (t.zyklus && !zyklusEinwilligung) continue;
    out[t.id] = t.einheit;
  }
  return out;
}

/**
 * Bundle-IDs der Apps, deren Daten wir DIREKT synchronisieren (lib/sync.ts).
 * Kommt ein Sample von einer davon UND ist der Anbieter beim Athleten
 * verbunden, wird es gespeichert, aber nicht abgebildet (D3) — sonst zaehlt
 * dieselbe Einheit zweimal, einmal direkt und einmal ueber Health.
 */
/**
 * Wie weit ein Typ beim Erst-Sync zurueckgelesen wird (Tage) — nur fuer
 * Hochfrequenz-Typen. Entscheid vom 07.09.2026 nach dem ersten echten Sync:
 * Schritte, Puls, Energie und Distanz schreibt die Watch minuetlich, ueber
 * Jahre sind das Millionen Werte — dutzende App-Oeffnungen a ~20 MB, bevor
 * die Gegenwart erreicht ist. Die Stundenwerte tragen ohnehin erst ab hier,
 * die Rohzeilen verfallen nach ROH_FRIST_HOCHFREQUENZ_TAGE. Alles andere
 * (Schlaf, Ruhepuls, HRV, Gewicht, Trainings) kommt vollstaendig.
 */
export const HOCHFREQUENZ_RUECKBLICK_TAGE = 90;

/** Rueckblick in Tagen je angefordertem Typ — nur Hochfrequenz-Typen haben einen. */
export function rueckblickFuer(zyklusEinwilligung: boolean): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of HK_TYPEN) {
    if (t.klasse !== "hochfrequenz") continue;
    if (t.zyklus && !zyklusEinwilligung) continue;
    out[t.id] = HOCHFREQUENZ_RUECKBLICK_TAGE;
  }
  return out;
}

export const ANBIETER_BUNDLES: Readonly<Record<string, string[]>> = {
  garmin: ["com.garmin.connect.mobile"],
  strava: ["com.strava.stravaride"],
  whoop: ["com.whoop.iphone"],
  oura: ["com.ouraring.oura"],
  polar: ["fi.polar.polarflow"],
  suunto: ["com.sports-tracker.suunto.iphone"],
  wahoo: ["com.wahoofitness.fitness"],
  zwift: ["com.zwift.zwiftgame"],
};

/** Lesbarer Name der schreibenden App fuer health_metrics.origin. */
export function herkunftsName(bundle: string | null | undefined, sourceName?: string | null): string | null {
  if (!bundle) return sourceName?.trim() || null;
  const b = bundle.toLowerCase();
  if (b.startsWith("com.apple.health")) return sourceName?.trim() || "Apple Health";
  if (b.startsWith("com.apple.")) return "Apple Watch";
  if (b.includes("garmin")) return "Garmin";
  if (b.includes("ouraring")) return "Oura";
  if (b.includes("whoop")) return "WHOOP";
  if (b.includes("polar")) return "Polar";
  if (b.includes("suunto")) return "Suunto";
  if (b.includes("strava")) return "Strava";
  if (b.includes("cronometer")) return "Cronometer";
  if (b.includes("myfitnesspal")) return "MyFitnessPal";
  if (b.includes("yazio")) return "Yazio";
  if (b.includes("helloclue")) return "Clue";
  if (b.includes("naturalcycles")) return "Natural Cycles";
  if (b.includes("withings")) return "Withings";
  return sourceName?.trim() || bundle;
}
