// Mock-Daten für den Prototyp. In Phase 1 kommen diese Daten aus der DB,
// gefüllt durch die Strava-/Garmin-Integrationen.

import type { Level, MesocycleWeek, Race, Sport } from "./framework";

export type Activity = {
  id: string;
  date: string; // ISO
  title: string;
  type: "Lauf" | "Rad" | "Kraft";
  distanceKm: number;
  durationMin: number;
  avgHr: number;
  avgPaceMinPerKm: number;
  source: "Garmin" | "Strava";
  coachNote: string;
};

export type HealthDay = {
  date: string;
  sleepHours: number;
  restingHr: number;
  hrv: number;
  bodyBattery: number;
};

export type PlannedWorkout = {
  day: string;
  date: string;
  title: string;
  detail: string;
  status: "erledigt" | "heute" | "geplant" | "angepasst";
  note?: string;
};

// sport & level sind die Defaults, bevor der Nutzer auf /profil etwas wählt
// (dort überschreiben Cookies diese Werte — siehe lib/profile.ts).
export const athleteProfile: {
  name: string;
  goal: string;
  experience: string;
  constraints: string;
  preferences: string;
  city: string;
  weeklyGoalKm: number;
  sport: Sport;
  level: Level;
  mesocycleWeek: MesocycleWeek;
} = {
  name: "Fynn",
  goal: "10 km unter 55 Minuten bis Ende September",
  experience: "Läuft seit 6 Wochen regelmässig",
  constraints: "Bürojob, Mo–Fr wenig Zeit über Mittag, Knie war früher mal empfindlich",
  preferences: "Lieber am Abend laufen, mag keine Intervalle auf der Bahn",
  city: "Zürich",
  weeklyGoalKm: 20,
  sport: "laufsport",
  level: "einsteiger",
  mesocycleWeek: 4,
};

// A-B-C-Wettkämpfe (Trainings-Wissenschafts-Framework Abschnitt 15). Das
// Saisonziel aus athleteProfile.goal ist bewusst identisch mit dem A-Rennen.
export const races: Race[] = [
  {
    id: "r1",
    name: "Zürisee-Dorflauf 10 km",
    date: "2026-08-02",
    priority: "C",
    sport: "laufsport",
    note: "Testlauf für Renntaktik, ersetzt eine geplante Schwelleneinheit.",
  },
  {
    id: "r2",
    name: "Herbstlauf Halbmarathon (Staffel)",
    date: "2026-09-06",
    priority: "B",
    sport: "laufsport",
    note: "Hartes Trainingsrennen, kein Saisonziel.",
  },
  {
    id: "r3",
    name: "Stadtlauf Zürich 10 km",
    date: "2026-09-27",
    priority: "A",
    sport: "laufsport",
    note: "Saisonziel — 10 km unter 55 Minuten.",
  },
];

export const activities: Activity[] = [
  {
    id: "a1",
    date: "2026-07-19",
    title: "Longrun am See",
    type: "Lauf",
    distanceKm: 9.2,
    durationMin: 62,
    avgHr: 152,
    avgPaceMinPerKm: 6.7,
    source: "Garmin",
    coachNote:
      "Dein längster Lauf bisher — und der Puls blieb im grünen Bereich. Genau so soll ein Longrun aussehen.",
  },
  {
    id: "a2",
    date: "2026-07-17",
    title: "Lockerer Dauerlauf",
    type: "Lauf",
    distanceKm: 5.1,
    durationMin: 33,
    avgHr: 147,
    avgPaceMinPerKm: 6.5,
    source: "Strava",
    coachNote: "Sauber im Grundlagenbereich gelaufen. Die Pace wird von allein schneller — Geduld zahlt sich aus.",
  },
  {
    id: "a3",
    date: "2026-07-15",
    title: "Tempowechsel-Lauf",
    type: "Lauf",
    distanceKm: 6.0,
    durationMin: 38,
    avgHr: 161,
    avgPaceMinPerKm: 6.3,
    source: "Garmin",
    coachNote:
      "Die schnellen Abschnitte waren etwas zu schnell (Puls über 170). Nächstes Mal die zügigen Teile 10–15 s/km langsamer angehen.",
  },
  {
    id: "a4",
    date: "2026-07-13",
    title: "Regenerationslauf",
    type: "Lauf",
    distanceKm: 4.0,
    durationMin: 28,
    avgHr: 138,
    avgPaceMinPerKm: 7.0,
    source: "Strava",
    coachNote: "Perfekt locker. Solche Läufe sind der Grund, warum du dich diese Woche so frisch fühlst.",
  },
];

export const healthDays: HealthDay[] = [
  { date: "2026-07-20", sleepHours: 7.4, restingHr: 54, hrv: 62, bodyBattery: 78 },
  { date: "2026-07-19", sleepHours: 6.1, restingHr: 57, hrv: 55, bodyBattery: 61 },
  { date: "2026-07-18", sleepHours: 7.9, restingHr: 53, hrv: 66, bodyBattery: 85 },
  { date: "2026-07-17", sleepHours: 7.2, restingHr: 54, hrv: 63, bodyBattery: 74 },
  { date: "2026-07-16", sleepHours: 6.8, restingHr: 55, hrv: 60, bodyBattery: 70 },
  { date: "2026-07-15", sleepHours: 7.5, restingHr: 54, hrv: 64, bodyBattery: 80 },
  { date: "2026-07-14", sleepHours: 8.1, restingHr: 52, hrv: 68, bodyBattery: 88 },
];

export const weekPlan: PlannedWorkout[] = [
  {
    day: "Mo",
    date: "2026-07-13",
    title: "Regenerationslauf 4 km",
    detail: "Ganz locker, Puls unter 145",
    status: "erledigt",
  },
  { day: "Di", date: "2026-07-14", title: "Ruhetag", detail: "Optional: 10 Min Dehnen am Abend", status: "erledigt" },
  {
    day: "Mi",
    date: "2026-07-15",
    title: "Tempowechsel 6 km",
    detail: "5× (3 Min zügig / 2 Min locker)",
    status: "erledigt",
  },
  {
    day: "Do",
    date: "2026-07-16",
    title: "Ruhetag",
    detail: "Schlaf war kurz — bewusst früh ins Bett",
    status: "erledigt",
  },
  {
    day: "Fr",
    date: "2026-07-17",
    title: "Lockerer Dauerlauf 5 km",
    detail: "Wohlfühltempo, auf die Atmung achten",
    status: "erledigt",
  },
  {
    day: "Sa",
    date: "2026-07-18",
    title: "Ruhetag",
    detail: "Beine hochlegen, viel trinken",
    status: "erledigt",
  },
  {
    day: "So",
    date: "2026-07-19",
    title: "Longrun 9 km",
    detail: "Langsam anfangen, letzter Kilometer darf zügig sein",
    status: "erledigt",
  },
];

export const nextWeekPlan: PlannedWorkout[] = [
  {
    day: "Mo",
    date: "2026-07-20",
    title: "Regenerationslauf 4 km",
    detail: "Heute Abend, ganz locker — gestern war der Longrun",
    status: "heute",
  },
  { day: "Di", date: "2026-07-21", title: "Ruhetag", detail: "", status: "geplant" },
  {
    day: "Mi",
    date: "2026-07-22",
    title: "Tempowechsel 6 km",
    detail: "5× (3 Min zügig / 2 Min locker) — diesmal die zügigen Teile kontrollierter",
    status: "geplant",
  },
  { day: "Do", date: "2026-07-23", title: "Ruhetag", detail: "", status: "geplant" },
  {
    day: "Fr",
    date: "2026-07-24",
    title: "Lockerer Dauerlauf 5 km",
    detail: "",
    status: "angepasst",
    note: "Vorverlegt: Am Samstag steht deine Geschäftsreise im Kalender — Laufschuhe einpacken nicht vergessen!",
  },
  {
    day: "Sa",
    date: "2026-07-25",
    title: "Ruhetag (Reisetag)",
    detail: "Geschäftsreise laut Kalender",
    status: "angepasst",
  },
  {
    day: "So",
    date: "2026-07-26",
    title: "Longrun 10 km",
    detail: "Geht auch am Reiseziel — ich schlage dir eine Strecke vom Hotel aus vor",
    status: "geplant",
  },
];

export const connections = [
  {
    id: "garmin",
    name: "Garmin Connect",
    description: "Trainings, Puls, Schlaf, HRV, Body Battery",
    connected: true,
    lastSync: "Heute, 06:12 Uhr",
  },
  {
    id: "strava",
    name: "Strava",
    description: "Aktivitäten & Segmente",
    connected: true,
    lastSync: "Gestern, 19:44 Uhr",
  },
  {
    id: "calendar",
    name: "Kalender (Google / Outlook)",
    description: "Termine & Reisen für die Trainingsplanung",
    connected: true,
    lastSync: "Heute, 07:00 Uhr",
  },
  {
    id: "telegram",
    name: "Telegram",
    description: "Coach-Chat auf dem Handy — Bot einrichten & starten: siehe README (npm run bot)",
    connected: false,
    lastSync: null,
  },
  {
    id: "apple-health",
    name: "Apple Health",
    description: "Schritte, Gewicht, weitere Gesundheitsdaten",
    connected: false,
    lastSync: null,
  },
  {
    id: "polar",
    name: "Polar Flow",
    description: "Trainings & Erholungsdaten",
    connected: false,
    lastSync: null,
  },
  {
    id: "oura",
    name: "Oura Ring",
    description: "Schlaf & Erholung",
    connected: false,
    lastSync: null,
  },
];
