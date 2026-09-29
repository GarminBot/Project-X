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
  | "atemstoerungen"
  | "calories"
  | "carbs"
  | "protein"
  | "fat"
  /** Alle uebrigen Dietary*-Typen -> meals.naehrstoffe (Schluessel: NAEHRSTOFF_SCHLUESSEL). */
  | "naehrstoff"
  | "menstrualFlow"
  /** Aktive Kalorien des Tages -> health_metrics.active_kcal. */
  | "activeKcal"
  /** Apple-Trainingsminuten -> health_metrics.exercise_min. */
  | "exerciseMin"
  /** Koerperfett -> health_metrics.body_fat_pct (LeanBodyMass als Rueckfall ueber das Gewicht). */
  | "bodyFat"
  | "leanMass"
  /** Skalarer Tageswert -> health_metrics.tages_detail (Schluessel: DETAIL_SCHLUESSEL in abbildung.ts). */
  | "detail"
  /** Apples Symptom-Protokoll -> tages_detail.symptome. */
  | "symptom"
  /** Herz-/Gesundheits-Ereignis der Watch -> tages_detail.ereignisse (+ Alarm). */
  | "ereignis"
  /** Wird NICHT taeglich projiziert, sondern an die Einheit gehaengt (lib/healthkit/einheitVerknuepfung.ts). */
  | "einheit"
  /** Profil-Stammdaten (lib/healthkit/stammdaten.ts). */
  | "stammdaten"
  /** Zyklus-Kategorien -> RED-S-Zyklussignal und Kontext (lib/zyklusMarker.ts, direkt aus dem Tresor). */
  | "zyklusMarker"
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
  /**
   * NUR fuer Typen ohne Abbildung: warum der Wert bewusst nirgends in
   * health_metrics/activities/meals landet und allein ueber get_health_samples
   * erreichbar bleibt. Jeder Typ hat entweder eine Abbildung oder diesen Grund
   * — ein Waechter-Test (tests/healthkitTypen.test.mjs) haelt das fest, damit
   * ein neuer Typ nicht still ungenutzt im Tresor liegt.
   */
  verwendung?: string;
};

/**
 * Diagnosefenster fuer Hochfrequenz-Rohwerte — eine Zahl, bewusst hier.
 *
 * WARUM 7 UND NICHT 30 (gemessen am 17.09.2026 gegen Produktion): die Rohzeilen
 * waren mit 136 MB von 175 MB der mit Abstand groesste Posten der Datenbank,
 * davon 79 MB allein Indizes. Von 68'743 Zeilen lagen 58'019 in Hochfrequenz-
 * Typen; 31'744 davon waren aelter als sieben Tage.
 *
 * VERLOREN GEHT DABEI NICHTS, WAS GELESEN WIRD: `verfalleRohwerte` verdichtet
 * jede betroffene Stunde ZUERST nach healthkit_series und loescht erst danach,
 * und `get_health_samples` liest Hochfrequenz-Typen ohnehin ausschliesslich aus
 * den Stundenwerten (lib/healthkit/lesen.ts). Die Rohzeilen sind damit ein
 * Puffer fuer zwei Faelle: eine nachtraegliche Neuverdichtung und ein Workout,
 * dessen Verlauf verspaetet ankommt. Sieben Tage decken beides ab — auch einen
 * mehrtaegigen Sync-Ausfall, der in diesem Projekt schon vorgekommen ist.
 *
 * NICHT KUERZER, obwohl 3 Tage nochmals 19'000 Zeilen sparen wuerden: ein
 * Athlet, der ueber ein langes Wochenende kein Netz hat, verliert dann die
 * Rohaufloesung seiner Einheiten, bevor die App sie hochladen konnte.
 */
export const ROH_FRIST_HOCHFREQUENZ_TAGE = 7;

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
/** Bewusst nur im Werkzeug — mit dem Grund, der die Entscheidung traegt. */
function werkzeug(typ: HkTyp, grund: string): HkTyp {
  return { ...typ, verwendung: grund };
}

export const HK_TYPEN: readonly HkTyp[] = [
  // ── Hochfrequenz: Aktivitaet und Kreislauf im Tagesverlauf ────────────────
  hf("StepCount", "count", "steps"),
  hf("DistanceWalkingRunning", "m", "einheit"),
  hf("DistanceCycling", "m", "einheit"),
  werkzeug(hf("DistanceSwimming", "m"), "Distanz steckt in der Einheit (Workout, distanceM) und in den Stundenwerten; als eigener Tageswert waere sie eine zweite Zaehlung."),
  werkzeug(hf("DistanceWheelchair", "m"), "Distanz steckt in der Einheit (Workout, distanceM) und in den Stundenwerten; als eigener Tageswert waere sie eine zweite Zaehlung."),
  werkzeug(hf("DistanceDownhillSnowSports", "m"), "Distanz steckt in der Einheit (Workout, distanceM) und in den Stundenwerten; als eigener Tageswert waere sie eine zweite Zaehlung."),
  werkzeug(hf("DistanceRowing", "m"), "Distanz steckt in der Einheit (Workout, distanceM) und in den Stundenwerten; als eigener Tageswert waere sie eine zweite Zaehlung."),
  werkzeug(hf("DistancePaddleSports", "m"), "Distanz steckt in der Einheit (Workout, distanceM) und in den Stundenwerten; als eigener Tageswert waere sie eine zweite Zaehlung."),
  werkzeug(hf("DistanceSkatingSports", "m"), "Distanz steckt in der Einheit (Workout, distanceM) und in den Stundenwerten; als eigener Tageswert waere sie eine zweite Zaehlung."),
  werkzeug(hf("DistanceCrossCountrySkiing", "m"), "Distanz steckt in der Einheit (Workout, distanceM) und in den Stundenwerten; als eigener Tageswert waere sie eine zweite Zaehlung."),
  hf("ActiveEnergyBurned", "kcal", "activeKcal"),
  werkzeug(hf("BasalEnergyBurned", "kcal"), "Grundumsatz wird gerechnet (lib/tdee.ts, 6.5: Cunningham aus dem gemessenen Koerperfett, sonst Mifflin-St Jeor); Apples Schaetzung daneben waere eine zweite Wahrheit fuer dieselbe Zahl."),
  werkzeug(hf("FlightsClimbed", "count"), "Alltagszaehler ohne Trainingsbezug (Bewegen/Stehen-Ringe, Stockwerke); Trainingslast rechnet aus Einheiten und Puls."),
  werkzeug(hf("PushCount", "count"), "Alltagszaehler ohne Trainingsbezug (Bewegen/Stehen-Ringe, Stockwerke); Trainingslast rechnet aus Einheiten und Puls."),
  werkzeug(hf("SwimmingStrokeCount", "count"), "Zuege je Laenge sind Technik-Feedback im Becken; ohne Bahnlaenge je Sample nicht als Kennzahl verwertbar."),
  hf("AppleExerciseTime", "min", "exerciseMin"),
  werkzeug(hf("AppleStandTime", "min"), "Alltagszaehler ohne Trainingsbezug (Bewegen/Stehen-Ringe, Stockwerke); Trainingslast rechnet aus Einheiten und Puls."),
  werkzeug(hf("AppleMoveTime", "min"), "Alltagszaehler ohne Trainingsbezug (Bewegen/Stehen-Ringe, Stockwerke); Trainingslast rechnet aus Einheiten und Puls."),
  hf("HeartRate", "count/min", "einheit"),
  hf("WalkingSpeed", "m/s", "detail"),
  werkzeug(hf("WalkingStepLength", "m"), "Ganganalyse fuer Sturz- und Reha-Fragen — kein Trainingsinput; das Coaching nutzt Pace und Puls aus der Einheit."),
  werkzeug(hf("WalkingDoubleSupportPercentage", "%"), "Ganganalyse fuer Sturz- und Reha-Fragen — kein Trainingsinput; das Coaching nutzt Pace und Puls aus der Einheit."),
  werkzeug(hf("WalkingAsymmetryPercentage", "%"), "Ganganalyse fuer Sturz- und Reha-Fragen — kein Trainingsinput; das Coaching nutzt Pace und Puls aus der Einheit."),
  werkzeug(hf("StairAscentSpeed", "m/s"), "Ganganalyse fuer Sturz- und Reha-Fragen — kein Trainingsinput; das Coaching nutzt Pace und Puls aus der Einheit."),
  werkzeug(hf("StairDescentSpeed", "m/s"), "Ganganalyse fuer Sturz- und Reha-Fragen — kein Trainingsinput; das Coaching nutzt Pace und Puls aus der Einheit."),
  hf("RunningSpeed", "m/s", "einheit"),
  hf("RunningPower", "W", "einheit"),
  hf("RunningStrideLength", "m", "einheit"),
  hf("RunningVerticalOscillation", "cm", "einheit"),
  hf("RunningGroundContactTime", "ms", "einheit"),
  hf("CyclingSpeed", "m/s", "einheit"),
  hf("CyclingPower", "W", "einheit"),
  hf("CyclingCadence", "count/min", "einheit"),
  werkzeug(hf("RowingSpeed", "m/s"), "Tempo steckt in der Einheit (Workout-Verlauf); als Tagesserie ohne Bezug zur Belastung."),
  werkzeug(hf("PaddleSportsSpeed", "m/s"), "Tempo steckt in der Einheit (Workout-Verlauf); als Tagesserie ohne Bezug zur Belastung."),
  werkzeug(hf("CrossCountrySkiingSpeed", "m/s"), "Tempo steckt in der Einheit (Workout-Verlauf); als Tagesserie ohne Bezug zur Belastung."),
  werkzeug(hf("PhysicalEffort", "kcal/hr·kg"), "Apples MET-Schaetzung je Minute; die Trainingslast rechnet aus Puls (hrTSS) und RPE (lib/trainingLoad.ts) — zwei Lastmasse nebeneinander widerspraechen sich."),
  werkzeug(hf("EnvironmentalAudioExposure", "dBASPL"), "Gehoerschutz — kein Trainingsbezug."),
  werkzeug(hf("HeadphoneAudioExposure", "dBASPL"), "Gehoerschutz — kein Trainingsbezug."),
  werkzeug(hf("EnvironmentalSoundReduction", "dBASPL"), "Gehoerschutz — kein Trainingsbezug."),
  werkzeug(hf("UVExposure", "count"), "UV-Index des Tages — kein Trainingsinput (Hitze kommt aus dem Wetter der Einheit)."),
  hf("TimeInDaylight", "min", "detail"),
  werkzeug(hf("UnderwaterDepth", "m"), "Tauchsport-Rohwert ohne Bezug zum Ausdauer-Coaching."),
  werkzeug(hf("WaterTemperature", "degC"), "Wassertemperatur beim Tauchen — nicht die des Schwimmtrainings."),

  // ── Tageswerte: Kreislauf, Atmung, Koerper ─────────────────────────────────
  tw("RestingHeartRate", "count/min", "restingHr"),
  tw("WalkingHeartRateAverage", "count/min", "detail"),
  tw("HeartRateVariabilitySDNN", "ms", "hrv"),
  tw("HeartRateRecoveryOneMinute", "count/min", "detail"),
  tw("AtrialFibrillationBurden", "%", "detail"),
  tw("VO2Max", "mL/min·kg", "vo2max"),
  tw("RespiratoryRate", "count/min", "atmung"),
  tw("OxygenSaturation", "%", "spo2"),
  tw("PeripheralPerfusionIndex", "%", "detail"),
  tw("BloodPressureSystolic", "mmHg", "detail"),
  tw("BloodPressureDiastolic", "mmHg", "detail"),
  tw("BloodGlucose", "mg/dL", "detail"),
  tw("BodyTemperature", "degC", "detail"),
  tw("AppleSleepingWristTemperature", "degC", "wristTemp"),
  tw("AppleSleepingBreathingDisturbances", "count", "atemstoerungen"),
  tw("BodyMass", "kg", "weight"),
  werkzeug(tw("BodyMassIndex", "count"), "Aus Gewicht und Groesse rechenbar; eine gespeicherte Kopie koennte dem Gewicht widersprechen."),
  tw("BodyFatPercentage", "%", "bodyFat"),
  tw("LeanBodyMass", "kg", "leanMass"),
  tw("Height", "cm", "stammdaten"),
  tw("WaistCircumference", "cm", "detail"),
  tw("SixMinuteWalkTestDistance", "m", "detail"),
  tw("AppleWalkingSteadiness", "%", "detail"),
  tw("CyclingFunctionalThresholdPower", "W", "stammdaten"),
  tw("EstimatedWorkoutEffortScore", "count", "einheit"),
  tw("WorkoutEffortScore", "count", "einheit"),
  tw("NumberOfTimesFallen", "count", "detail"),
  werkzeug(tw("ElectrodermalActivity", "mcS"), "Hautleitwert ohne etablierten Trainingsbezug."),
  tw("InhalerUsage", "count", "detail"),
  werkzeug(tw("InsulinDelivery", "IU"), "Medizinischer Messwert ausserhalb des Coachings (6.2/6.3: keine Diagnose, keine Dosierung) — nur auf Nachfrage."),
  tw("BloodAlcoholContent", "%", "detail"),
  werkzeug(tw("ForcedVitalCapacity", "L"), "Medizinischer Messwert ausserhalb des Coachings (6.2/6.3: keine Diagnose, keine Dosierung) — nur auf Nachfrage."),
  werkzeug(tw("ForcedExpiratoryVolume1", "L"), "Medizinischer Messwert ausserhalb des Coachings (6.2/6.3: keine Diagnose, keine Dosierung) — nur auf Nachfrage."),
  werkzeug(tw("PeakExpiratoryFlowRate", "L/min"), "Medizinischer Messwert ausserhalb des Coachings (6.2/6.3: keine Diagnose, keine Dosierung) — nur auf Nachfrage."),
  werkzeug(tw("NikeFuel", "count"), "Proprietaerer Punktwert ohne definierte Einheit."),
  // Basaltemperatur ist ein Zyklus-Messwert (Ovulationsbestimmung).
  werkzeug(tw("BasalBodyTemperature", "degC", undefined, true), "Basaltemperatur dient der Zyklusbestimmung — und zyklusbasierte Trainingsplanung ist ausgeschlossen (RF-16); die Nacht-Handgelenktemperatur deckt den Infekt-Hinweis ab."),

  // ── Tageswerte: Ernaehrung (Cronometer, MyFitnessPal, Yazio) ───────────────
  tw("DietaryEnergyConsumed", "kcal", "calories"),
  tw("DietaryCarbohydrates", "g", "carbs"),
  tw("DietaryProtein", "g", "protein"),
  tw("DietaryFatTotal", "g", "fat"),
  tw("DietaryFatSaturated", "g", "naehrstoff"),
  tw("DietaryFatMonounsaturated", "g", "naehrstoff"),
  tw("DietaryFatPolyunsaturated", "g", "naehrstoff"),
  tw("DietaryCholesterol", "mg", "naehrstoff"),
  tw("DietaryFiber", "g", "naehrstoff"),
  tw("DietarySugar", "g", "naehrstoff"),
  tw("DietarySodium", "mg", "naehrstoff"),
  tw("DietaryPotassium", "mg", "naehrstoff"),
  tw("DietaryCalcium", "mg", "naehrstoff"),
  tw("DietaryIron", "mg", "naehrstoff"),
  tw("DietaryMagnesium", "mg", "naehrstoff"),
  tw("DietaryZinc", "mg", "naehrstoff"),
  tw("DietaryPhosphorus", "mg", "naehrstoff"),
  tw("DietaryIodine", "mcg", "naehrstoff"),
  tw("DietarySelenium", "mcg", "naehrstoff"),
  tw("DietaryCopper", "mg", "naehrstoff"),
  tw("DietaryManganese", "mg", "naehrstoff"),
  tw("DietaryChromium", "mcg", "naehrstoff"),
  tw("DietaryMolybdenum", "mcg", "naehrstoff"),
  tw("DietaryChloride", "mg", "naehrstoff"),
  tw("DietaryVitaminA", "mcg", "naehrstoff"),
  tw("DietaryVitaminB6", "mg", "naehrstoff"),
  tw("DietaryVitaminB12", "mcg", "naehrstoff"),
  tw("DietaryVitaminC", "mg", "naehrstoff"),
  tw("DietaryVitaminD", "mcg", "naehrstoff"),
  tw("DietaryVitaminE", "mg", "naehrstoff"),
  tw("DietaryVitaminK", "mcg", "naehrstoff"),
  tw("DietaryThiamin", "mg", "naehrstoff"),
  tw("DietaryRiboflavin", "mg", "naehrstoff"),
  tw("DietaryNiacin", "mg", "naehrstoff"),
  tw("DietaryFolate", "mcg", "naehrstoff"),
  tw("DietaryBiotin", "mcg", "naehrstoff"),
  tw("DietaryPantothenicAcid", "mg", "naehrstoff"),
  tw("DietaryCaffeine", "mg", "naehrstoff"),
  tw("DietaryWater", "mL", "naehrstoff"),

  // ── Category: Schlaf, Ereignisse, Achtsamkeit ──────────────────────────────
  cat("SleepAnalysis", "sleep"),
  cat("AppleStandHour", "detail"),
  cat("MindfulSession", "detail"),
  cat("HighHeartRateEvent", "ereignis"),
  cat("LowHeartRateEvent", "ereignis"),
  cat("IrregularHeartRhythmEvent", "ereignis"),
  cat("LowCardioFitnessEvent", "ereignis"),
  cat("AppleWalkingSteadinessEvent", "ereignis"),
  werkzeug(cat("EnvironmentalAudioExposureEvent"), "Gehoerschutz — kein Trainingsbezug."),
  werkzeug(cat("HeadphoneAudioExposureEvent"), "Gehoerschutz — kein Trainingsbezug."),
  werkzeug(cat("HandwashingEvent"), "Alltagsereignis ohne Trainingsbezug."),
  werkzeug(cat("ToothbrushingEvent"), "Alltagsereignis ohne Trainingsbezug."),
  cat("SleepApneaEvent", "ereignis"),

  // ── Category: Zyklus-Familie — nur mit Einwilligung ────────────────────────
  cat("MenstrualFlow", "menstrualFlow", true),
  cat("IntermenstrualBleeding", "zyklusMarker", true),
  cat("PersistentIntermenstrualBleeding", "zyklusMarker", true),
  cat("ProlongedMenstrualPeriods", "zyklusMarker", true),
  cat("IrregularMenstrualCycles", "zyklusMarker", true),
  cat("InfrequentMenstrualPeriods", "zyklusMarker", true),
  werkzeug(cat("CervicalMucusQuality", undefined, true), "Fruchtbarkeits- und Intimdaten: kein Coaching-Input und RF-16 — nur mit Einwilligung, nur auf ausdrueckliche Frage."),
  werkzeug(cat("OvulationTestResult", undefined, true), "Fruchtbarkeits- und Intimdaten: kein Coaching-Input und RF-16 — nur mit Einwilligung, nur auf ausdrueckliche Frage."),
  werkzeug(cat("ProgesteroneTestResult", undefined, true), "Fruchtbarkeits- und Intimdaten: kein Coaching-Input und RF-16 — nur mit Einwilligung, nur auf ausdrueckliche Frage."),
  werkzeug(cat("PregnancyTestResult", undefined, true), "Fruchtbarkeits- und Intimdaten: kein Coaching-Input und RF-16 — nur mit Einwilligung, nur auf ausdrueckliche Frage."),
  cat("Pregnancy", "zyklusMarker", true),
  cat("Lactation", "zyklusMarker", true),
  cat("Contraceptive", "zyklusMarker", true),
  werkzeug(cat("BleedingDuringPregnancy", undefined, true), "Fruchtbarkeits- und Intimdaten: kein Coaching-Input und RF-16 — nur mit Einwilligung, nur auf ausdrueckliche Frage."),
  werkzeug(cat("BleedingAfterPregnancy", undefined, true), "Fruchtbarkeits- und Intimdaten: kein Coaching-Input und RF-16 — nur mit Einwilligung, nur auf ausdrueckliche Frage."),
  werkzeug(cat("SexualActivity", undefined, true), "Fruchtbarkeits- und Intimdaten: kein Coaching-Input und RF-16 — nur mit Einwilligung, nur auf ausdrueckliche Frage."),
  werkzeug(cat("VaginalDryness", undefined, true), "Fruchtbarkeits- und Intimdaten: kein Coaching-Input und RF-16 — nur mit Einwilligung, nur auf ausdrueckliche Frage."),

  // ── Category: Symptome (Apples Symptom-Protokoll) ──────────────────────────
  cat("AbdominalCramps", "symptom"),
  cat("Acne", "symptom"),
  cat("AppetiteChanges", "symptom"),
  cat("BladderIncontinence", "symptom"),
  cat("Bloating", "symptom"),
  cat("BreastPain", "symptom"),
  cat("ChestTightnessOrPain", "symptom"),
  cat("Chills", "symptom"),
  cat("Constipation", "symptom"),
  cat("Coughing", "symptom"),
  cat("Diarrhea", "symptom"),
  cat("Dizziness", "symptom"),
  cat("DrySkin", "symptom"),
  cat("Fainting", "symptom"),
  cat("Fatigue", "symptom"),
  cat("Fever", "symptom"),
  cat("GeneralizedBodyAche", "symptom"),
  cat("HairLoss", "symptom"),
  cat("Headache", "symptom"),
  cat("Heartburn", "symptom"),
  cat("HotFlashes", "symptom"),
  cat("LossOfSmell", "symptom"),
  cat("LossOfTaste", "symptom"),
  cat("LowerBackPain", "symptom"),
  cat("MemoryLapse", "symptom"),
  cat("MoodChanges", "symptom"),
  cat("Nausea", "symptom"),
  cat("NightSweats", "symptom"),
  cat("PelvicPain", "symptom"),
  cat("RapidPoundingOrFlutteringHeartbeat", "symptom"),
  cat("RunnyNose", "symptom"),
  cat("ShortnessOfBreath", "symptom"),
  cat("SinusCongestion", "symptom"),
  cat("SkippedHeartbeat", "symptom"),
  cat("SleepChanges", "symptom"),
  cat("SoreThroat", "symptom"),
  cat("Vomiting", "symptom"),
  cat("Wheezing", "symptom"),

  // ── Korrelationen: zwei Werte, die zusammengehoeren ─────────────────────────
  // Blutdruck = systolisch + diastolisch in EINEM Sample. Die Bestandteile
  // stehen in metadata.objekte (App: hk.ts correlation), value bleibt null.
  // Keine Abbildung — es gibt keine Spalte dafuer; lesbar ueber get_health_samples.
  { id: "HKCorrelationTypeIdentifierBloodPressure", familie: "correlation", klasse: "tageswert", einheit: null, rohFristTage: null, zyklus: false, abbildung: "detail" },

  // ── Workouts und Charakteristika ───────────────────────────────────────────
  { id: "HKWorkoutTypeIdentifier", familie: "workout", klasse: "workout", einheit: null, rohFristTage: null, zyklus: false, abbildung: "workout" },
  { ...ch("DateOfBirth"), abbildung: "stammdaten" },
  { ...ch("BiologicalSex"), abbildung: "stammdaten" },
  werkzeug(ch("BloodType"), "Charakteristik ohne Trainingsbezug."),
  werkzeug(ch("FitzpatrickSkinType"), "Hauttyp — kein Sonnenschutz-Coaching."),
  werkzeug(ch("WheelchairUse"), "Steuert nur, welche Distanz-/Push-Typen Apple fuehrt; der Coach liest die Einheit selbst."),
  werkzeug(ch("ActivityMoveMode"), "Steuert nur, ob Apple den Bewegen-Ring in Kalorien oder Minuten fuehrt."),
];

/**
 * Dietary*-Typ -> Schluessel in meals.naehrstoffe (Einheit im Namen, wie die
 * App sie schickt — siehe einheitenFuer). Die vier Grosswerte stehen in eigenen
 * Spalten und fehlen hier bewusst.
 */
export const NAEHRSTOFF_SCHLUESSEL: Readonly<Record<string, string>> = {
  [Q + "DietaryFatSaturated"]: "gesaettigtG",
  [Q + "DietaryFatMonounsaturated"]: "einfachUngesaettigtG",
  [Q + "DietaryFatPolyunsaturated"]: "mehrfachUngesaettigtG",
  [Q + "DietaryCholesterol"]: "cholesterinMg",
  [Q + "DietaryFiber"]: "ballaststoffeG",
  [Q + "DietarySugar"]: "zuckerG",
  [Q + "DietarySodium"]: "natriumMg",
  [Q + "DietaryPotassium"]: "kaliumMg",
  [Q + "DietaryCalcium"]: "calciumMg",
  [Q + "DietaryIron"]: "eisenMg",
  [Q + "DietaryMagnesium"]: "magnesiumMg",
  [Q + "DietaryZinc"]: "zinkMg",
  [Q + "DietaryPhosphorus"]: "phosphorMg",
  [Q + "DietaryIodine"]: "jodMcg",
  [Q + "DietarySelenium"]: "selenMcg",
  [Q + "DietaryCopper"]: "kupferMg",
  [Q + "DietaryManganese"]: "manganMg",
  [Q + "DietaryChromium"]: "chromMcg",
  [Q + "DietaryMolybdenum"]: "molybdaenMcg",
  [Q + "DietaryChloride"]: "chloridMg",
  [Q + "DietaryVitaminA"]: "vitaminAMcg",
  [Q + "DietaryVitaminB6"]: "vitaminB6Mg",
  [Q + "DietaryVitaminB12"]: "vitaminB12Mcg",
  [Q + "DietaryVitaminC"]: "vitaminCMg",
  [Q + "DietaryVitaminD"]: "vitaminDMcg",
  [Q + "DietaryVitaminE"]: "vitaminEMg",
  [Q + "DietaryVitaminK"]: "vitaminKMcg",
  [Q + "DietaryThiamin"]: "thiaminMg",
  [Q + "DietaryRiboflavin"]: "riboflavinMg",
  [Q + "DietaryNiacin"]: "niacinMg",
  [Q + "DietaryFolate"]: "folatMcg",
  [Q + "DietaryBiotin"]: "biotinMcg",
  [Q + "DietaryPantothenicAcid"]: "pantothensaeureMg",
  [Q + "DietaryCaffeine"]: "koffeinMg",
  [Q + "DietaryWater"]: "wasserMl",
};

/** Symptom-Typ -> deutscher Kurzname in tages_detail.symptome. */
export const SYMPTOM_NAMEN: Readonly<Record<string, string>> = {
  [C + "AbdominalCramps"]: "Bauchkraempfe",
  [C + "Acne"]: "Akne",
  [C + "AppetiteChanges"]: "Appetit",
  [C + "BladderIncontinence"]: "Blaseninkontinenz",
  [C + "Bloating"]: "Blaehungen",
  [C + "BreastPain"]: "Brustschmerzen",
  [C + "ChestTightnessOrPain"]: "Engegefuehl/Schmerz in der Brust",
  [C + "Chills"]: "Schuettelfrost",
  [C + "Constipation"]: "Verstopfung",
  [C + "Coughing"]: "Husten",
  [C + "Diarrhea"]: "Durchfall",
  [C + "Dizziness"]: "Schwindel",
  [C + "DrySkin"]: "Trockene Haut",
  [C + "Fainting"]: "Ohnmacht",
  [C + "Fatigue"]: "Erschoepfung",
  [C + "Fever"]: "Fieber",
  [C + "GeneralizedBodyAche"]: "Gliederschmerzen",
  [C + "HairLoss"]: "Haarausfall",
  [C + "Headache"]: "Kopfschmerzen",
  [C + "Heartburn"]: "Sodbrennen",
  [C + "HotFlashes"]: "Hitzewallungen",
  [C + "LossOfSmell"]: "Geruchsverlust",
  [C + "LossOfTaste"]: "Geschmacksverlust",
  [C + "LowerBackPain"]: "Rueckenschmerzen unten",
  [C + "MemoryLapse"]: "Gedaechtnisluecken",
  [C + "MoodChanges"]: "Stimmungsschwankungen",
  [C + "Nausea"]: "Uebelkeit",
  [C + "NightSweats"]: "Nachtschweiss",
  [C + "PelvicPain"]: "Beckenschmerzen",
  [C + "RapidPoundingOrFlutteringHeartbeat"]: "Herzrasen/-stolpern",
  [C + "RunnyNose"]: "Schnupfen",
  [C + "ShortnessOfBreath"]: "Atemnot",
  [C + "SinusCongestion"]: "Verstopfte Nase",
  [C + "SkippedHeartbeat"]: "Ausgelassener Herzschlag",
  [C + "SleepChanges"]: "Schlafveraenderung",
  [C + "SoreThroat"]: "Halsschmerzen",
  [C + "Vomiting"]: "Erbrechen",
  [C + "Wheezing"]: "Pfeifende Atmung",
};

/**
 * Symptome "unterhalb des Halses" (11.2): Fieber, Husten, Gliederschmerzen —
 * dann gilt Trainingsstopp bis 48 h symptomfrei. Herz- und Atemsymptome
 * zaehlen dazu, weil sie die haertere der beiden Regeln verdienen; das ist
 * unsere Einordnung, das Dokument nennt nur die drei Beispiele. Alles
 * uebrige aus dem Protokoll ist entweder "oberhalb" (leichtes Training
 * moeglich, Intensitaet meiden) oder gar kein Infektzeichen.
 */
export const SYMPTOME_UNTERHALB_HALS: ReadonlySet<string> = new Set([
  C + "Fever",
  C + "Coughing",
  C + "GeneralizedBodyAche",
  C + "Chills",
  C + "ChestTightnessOrPain",
  C + "ShortnessOfBreath",
  C + "RapidPoundingOrFlutteringHeartbeat",
  C + "SkippedHeartbeat",
  C + "Vomiting",
  C + "Diarrhea",
]);
export const SYMPTOME_OBERHALB_HALS: ReadonlySet<string> = new Set([
  C + "RunnyNose",
  C + "SinusCongestion",
  C + "SoreThroat",
  C + "Headache",
  C + "LossOfSmell",
  C + "LossOfTaste",
]);

/** Symptom-Stufe (tages_detail.symptome) -> Klartext. 1 = vorhanden ohne Staerke. */
export const STUFE_TEXT: Readonly<Record<number, string>> = { 1: "vorhanden", 2: "leicht", 3: "mittel", 4: "stark" };

/** Ereignis-Typ -> Klartext (tages_detail.ereignisse). */
export const EREIGNIS_NAMEN: Readonly<Record<string, string>> = {
  [C + "HighHeartRateEvent"]: "Hoher Puls in Ruhe",
  [C + "LowHeartRateEvent"]: "Niedriger Puls",
  [C + "IrregularHeartRhythmEvent"]: "Unregelmaessiger Herzrhythmus",
  [C + "LowCardioFitnessEvent"]: "Niedrige Cardio-Fitness (Apple-Warnung)",
  [C + "AppleWalkingSteadinessEvent"]: "Gehstabilitaet niedrig (Apple-Warnung)",
  [C + "SleepApneaEvent"]: "Schlafapnoe-Hinweis",
};
/** Ereignisse, die eine Nachricht an den Athleten rechtfertigen (lib/alerts.ts). */
export const EREIGNISSE_ALARM: ReadonlySet<string> = new Set([C + "IrregularHeartRhythmEvent", C + "HighHeartRateEvent", C + "SleepApneaEvent"]);
/** Dieselben als Klartext-Namen — so stehen sie in tages_detail.ereignisse. */
export const EREIGNIS_ALARM_NAMEN: readonly string[] = [...EREIGNISSE_ALARM].map((t) => EREIGNIS_NAMEN[t]).filter(Boolean);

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
