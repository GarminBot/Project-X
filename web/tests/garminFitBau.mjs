// Aufzeichnungen fuer die Garmin-Tests, gebaut mit Garmins eigenem Encoder.
import { Encoder, Profile } from "@garmin/fitsdk";

export const T0 = new Date("2026-12-20T07:00:00Z");
const halbkreise = (grad) => Math.round((grad * 2 ** 31) / 180);
const kopf = () => {
  const enc = new Encoder();
  enc.onMesg(Profile.MesgNum.FILE_ID, { type: "activity", manufacturer: "garmin", product: 1, timeCreated: T0, serialNumber: 1 });
  return enc;
};

/** Zehn Minuten Lauf in Zuerich, ohne Angabe zwei Runden, mit allem, was eine Garmin-Uhr dazuschreibt. */
export function baueLauf({ start = T0, sek = 600, runden = 2 } = {}) {
  const enc = kopf();
  const s = (i) => new Date(start.getTime() + i * 1000);
  for (let i = 0; i < sek; i++) {
    enc.onMesg(Profile.MesgNum.RECORD, {
      timestamp: s(i),
      heartRate: 130 + Math.round((40 * i) / sek),
      cadence: 85,
      distance: i * 3,
      power: 250,
      positionLat: halbkreise(47.37 + i * 0.00003),
      positionLong: halbkreise(8.54),
    });
  }
  const je = sek / runden;
  for (let l = 0; l < runden; l++) {
    enc.onMesg(Profile.MesgNum.LAP, {
      timestamp: s((l + 1) * je), startTime: s(l * je), messageIndex: l,
      totalElapsedTime: je, totalTimerTime: je, totalDistance: je * 3, avgHeartRate: 140 + (l % 2) * 20,
    });
  }
  enc.onMesg(Profile.MesgNum.SESSION, {
    timestamp: s(sek), startTime: start, messageIndex: 0, sport: "running", subSport: "generic",
    totalElapsedTime: sek, totalTimerTime: sek, totalDistance: sek * 3, totalCalories: 160,
    avgHeartRate: 148, maxHeartRate: 171, avgCadence: 85, avgPower: 250,
    totalTrainingEffect: 3.2, totalAnaerobicTrainingEffect: 1.1, workoutRpe: 70, workoutFeel: 75,
    avgStanceTime: 245, avgVerticalOscillation: 86, avgStepLength: 1120,
  });
  enc.onMesg(Profile.MesgNum.TIME_IN_ZONE, {
    timestamp: s(sek), referenceMesg: "session", referenceIndex: 0,
    timeInHrZone: [20, 10, 120, 300, 100, 20, 30], hrZoneHighBoundary: [95, 114, 133, 152, 171, 190],
    thresholdHeartRate: 168, functionalThresholdPower: 320,
  });
  enc.onMesg(Profile.MesgNum.WEATHER_CONDITIONS, {
    timestamp: start, weatherReport: "current", temperature: 4, temperatureFeelsLike: 1, relativeHumidity: 80, windSpeed: 5, windDirection: 270,
  });
  return enc.close();
}

/** Schwimmen, Wechsel, Rad, Wechsel, Laufen in EINER Datei — wie die Uhr es ablegt. */
export function baueTriathlon() {
  const enc = kopf();
  const teile = [
    ["swimming", 1200, 140],
    ["transition", 100, 130],
    ["cycling", 1920, 150],
    ["transition", 100, 135],
    ["running", 900, 165],
  ];
  let ab = 0;
  const sessions = [];
  teile.forEach(([sport, dauer, puls], i) => {
    const start = new Date(T0.getTime() + ab * 1000);
    for (let k = 0; k < dauer; k += 10) {
      enc.onMesg(Profile.MesgNum.RECORD, { timestamp: new Date(start.getTime() + k * 1000), heartRate: puls, distance: k * 2 });
    }
    sessions.push({
      timestamp: new Date(start.getTime() + dauer * 1000), startTime: start, messageIndex: i, sport, subSport: "generic",
      totalElapsedTime: dauer, totalTimerTime: dauer, totalDistance: dauer * 2, avgHeartRate: puls, maxHeartRate: puls + 10,
    });
    ab += dauer;
  });
  for (const x of sessions) enc.onMesg(Profile.MesgNum.SESSION, x);
  enc.onMesg(Profile.MesgNum.TIME_IN_ZONE, {
    timestamp: T0, referenceMesg: "session", referenceIndex: 2,
    timeInHrZone: [0, 0, 600, 1320, 0, 0, 0], hrZoneHighBoundary: [90, 110, 130, 150, 170, 185],
    thresholdHeartRate: 160, functionalThresholdPower: 265,
  });
  return enc.close();
}
