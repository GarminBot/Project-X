// Das Sportprofil: je Sportart acht Felder als Konfiguration (Phase 3, Paket «sport», 26.12.2026).
//
// Was eine Sportart ausmacht, stand in rund zwanzig Modulen, je mit eigener Liste. Jetzt steht es hier,
// und die Module lesen daraus. Eine neue Sportart ist ein neuer Eintrag in SPORT_PROFILE: Auswahl,
// Testauftrag, Steigerung, Folgetage, Wocheninhalt und Kontextzeilen kommen aus ihm, ohne dass jemand
// einen Prompt anfasst (tests/sportProfilNeu.test.mjs legt zum Beweis eine an).
//
// Fehlt das Profil (Rudern, Tennis als Zweitsportart), gilt ein allgemeines: Vorgaben nur nach
// Anstrengung, vorsichtige Steigerung. Das Team erfaehrt es einmal je Sportart (lib/sportOhneProfil.ts).
//
// Jede Zahl traegt ihre Quelle (Abschnitt der Trainingsgrundlagen oder «Startwert») und den Tag der
// letzten Pruefung. Beides ist fuer das Team: kein Text an den Athleten nennt es.
//
// Rein und fast ohne Import: jedes Modul darf es laden, ohne einen Kreis zu schliessen.

import { falte } from "./falte";
import type { Level, Sport } from "./framework";
import { MX_BIBLIOTHEK } from "./mxBibliothek";
import type { SchwellenFormat } from "./schwellenFormat";
import type { SportFamilie } from "./sportFamilie";
import { ANTRITT_FORMEN, COCKTAILS, SCHWELLE_ZUSATZ, SPEZIFISCH_FORMEN, type Cocktail, type FamilienDisziplin } from "./sportBausteine";
import { STARTWERTE } from "./startwerte";

// ── DIE FORM ────────────────────────────────────────────────────────────────

/** Eine Zahl mit ihrer Herkunft. `geprueft`: der Tag, an dem jemand sie zuletzt gegen die Quelle hielt. */
export type Zahl = { wert: number; quelle: string; geprueft: string };

export type Messgroesse = "watt" | "tempo" | "puls" | "anstrengung";

export type Testprotokoll = {
  kennung: string;
  label: string;
  /** Die Schwelle ist das Testergebnis mal diesen Faktor; beim Tempo in min/km geteilt (lib/thresholds.ts schwelleAusTest). */
  faktor: Zahl;
  /** Nur, wo der Puls einen anderen Faktor hat als Tempo und Leistung. */
  faktorPuls?: Zahl;
  /** Was das Protokoll misst; null, wo es auf dem Rad und auf dem Laufband geht. */
  sport: string | null;
};

/** Eine benannte Einheit der Sportart. `hart`: zaehlt als Qualitaetsreiz; null, wo es vom Tag abhaengt. */
export type SportEinheit = { id: string; name: string; format: string; zweck: string; hart: boolean | null };

/**
 * Zugehoerigkeiten, die keines der acht Felder sind, aber je Sportart gelten. Hier, damit eine neue
 * Sportart auch sie mitbringt; die Regel dahinter steht im genannten Modul.
 */
export type SportMerkmal =
  /** Kontinuierliches Modell und Reize nach Wochenstunden (lib/grundmodell.ts). */
  | "ausdauerkern"
  /** Blockphase als Option (lib/grundmodell.ts). */
  | "blockphase"
  /** Maximalkraft als fester Teil der Woche (lib/framework.ts). */
  | "maximalkraft"
  /** Athletik-Platz in der Woche, ohne den Maximalkraft-Satz (lib/framework.ts). */
  | "athletik"
  /** Schutz der hinteren Oberschenkel (lib/kraftphase.ts). */
  | "sprintPivot"
  /** Die Ausdauersteuerung ab 45 (lib/masters.ts). */
  | "masters"
  /** Wettkaempfe mit Hoehenprofil (lib/hoehenmeter.ts). */
  | "strecke"
  /** Von den Kriterien am Ende der Fundamentphase gilt nur das erste (lib/fundament.ts). */
  | "nurErfuellung";

export type SportProfil = {
  id: string;
  name: string;
  /** Unter diesen Woertern nennt sie der Athlet auch (gefaltet verglichen). */
  auch?: readonly string[];
  /** Vorbehalt zur Studienlage, steht im Kontext. */
  evidenz?: string;
  /** 1. Messgroessen je Disziplin: womit vorgegeben wird, die erste, die er sieht. */
  messgroessen: readonly { disziplin: string; reihenfolge: readonly Messgroesse[]; tempoEinheit?: string }[];
  /** 2. Belastungsklasse. `mskAnteil`: Gewicht einer Minute fuer Sehnen und Knochen, Laufen = 1. */
  belastung: { stoss: boolean; stossFamilien: readonly SportFamilie[]; mskAnteil: Zahl; signatur: string | null };
  /** 3. Steigerung je Woche: Anteil ueber dem Schnitt der letzten normalen Wochen, oder eine Hoechstzahl. */
  steigerung: { einheit: "minuten" | "km" | "fahrtage"; anteil: Zahl | null; hoechstens: Zahl | null };
  /** 4. Der Test der Testwoche und die Protokolle mit ihren Umrechnungsfaktoren. */
  tests: { auftrag: string; laktat: boolean; protokolle: readonly Testprotokoll[] };
  /** 5. Harte Tage bzw. Fahrtage hintereinander, und Ruhetage, die fest sind (null: keine feste Zahl). */
  folgetage: { harteTage: Zahl; fahrtage?: Zahl; ruhetageJeWoche: Zahl | null };
  /** 6. Was zusammengehoert und was sich ersetzen laesst. */
  uebertragbarkeit: {
    /** Diese Familien betreibt, wer die Sportart waehlt. */
    familien: readonly SportFamilie[];
    /** Diese Sportarten sind darin enthalten (Triathlon: Laufen und Rad). */
    enthaelt: readonly string[];
    /** Ihre Disziplinen im Uhr-Plan, mit dem Wort im Kontext. */
    disziplinen: readonly { kennung: string; name: string }[];
    /** Wer im Mehrsport die harten Einheiten bekommt: die Hauptsportart, eine Disziplin nach dem Limiter, oder alle zusammen. */
    fuehrung: "hauptsport" | "limiter" | "kontingent";
    /** Was eine andere Sportart fuer diese leistet. */
    ergaenzt: readonly { familie: SportFamilie; wofuer: string; quelle: string }[];
  };
  /** 7. Was in die Woche kommt: je Level die Inhalte, dazu die benannten Einheiten. */
  bausteine: {
    woche: Record<Level, Cocktail>;
    familien: readonly FamilienDisziplin[];
    schwelle: readonly SchwellenFormat[];
    einheiten: readonly SportEinheit[];
    /** Wo Kraft die Sportart selbst ist: so viele Einheiten je Woche mindestens. Fehlt: die allgemeine Regel (lib/planPruefKontext.ts kraftSollFuer). */
    kraftJeWoche?: Zahl;
  };
  /** 8. Womit die Last gerechnet wird, die erste vorhandene Groesse mal Dauer. */
  lastmass: { reihenfolge: readonly ("puls" | "anstrengung")[]; ohneAngabe?: Zahl; rennaufschlag?: Zahl };
  merkmale: readonly SportMerkmal[];
  /** Fuer diese Sportart stehen ausfuehrliche Texte im Code: dann keine Zeilen aus dem Profil im Kontext. */
  texteImCode?: true;
};

// ── DIE ZAHLEN ──────────────────────────────────────────────────────────────

const STAND = "2026-12-26";
export const STARTWERT = "Startwert";
const zahl = (wert: number, quelle: string): Zahl => ({ wert, quelle, geprueft: STAND });

const P = STARTWERTE.sportProfil;
const T = STARTWERTE.testfaktoren;
const F = STARTWERTE.folgetage;

const ZEHN_PROZENT = zahl(STARTWERTE.lastJeSportart.steigerungAnteil, "5.4");
const HARTE_TAGE = zahl(F.harteTage, STARTWERT);
const MSK_VOLL = zahl(1, "15.4");
const MSK_RAD = zahl(P.mskAnteilRad, "15.4");
/** Schwimmen gegen Rad: noch weniger Belastung fuer Sehnen und Knochen. */
export const MSK_SCHWIMMEN_ZU_RAD = zahl(P.mskSchwimmenZuRad, STARTWERT);

/** Alle Testprotokolle mit ihren Faktoren (lib/thresholds.ts TEST_PROTOKOLLE liest hier). */
export const TEST_KATALOG = {
  rampentest: { faktor: zahl(1, "3.2"), label: "Rampentest", sport: null },
  // Fynns Delta vom 14.11.2026: 1-Min-Stufen, die FTP ist rund 75 % der letzten ganz gefahrenen
  // Minute. Fuer diesen Rohwert; nennt der Athlet die FTP, die die Plattform schon ausgerechnet
  // hat, gilt "rampentest" ohne Faktor.
  rampentest_letzte_minute: { faktor: zahl(T.radRampeLetzteMinute, STARTWERT), label: "Rampentest mit 1-Min-Stufen (75 % der letzten ganz gefahrenen Minute)", sport: "rad" },
  laktat_stufentest: { faktor: zahl(1, "3.2"), label: "Laktat-Stufentest", sport: null },
  "30min_lauf_letzte20": { faktor: zahl(1, "3.2"), label: "30-min-Zeitfahren, letzte 20 Minuten gewertet", sport: "lauf" },
  "20min_rad": { faktor: zahl(T.rad20MinLeistung, "3.2"), label: "20-min-Test Rad", sport: "rad" },
  "20min_lauf": { faktor: zahl(T.lauf20MinTempo, "3.2"), faktorPuls: zahl(T.lauf20MinPuls, "3.2"), label: "20-min-Test Lauf", sport: "lauf" },
  unbekannt: { faktor: zahl(1, STARTWERT), label: "ohne Protokollangabe", sport: null },
} satisfies Record<string, { faktor: Zahl; faktorPuls?: Zahl; label: string; sport: "rad" | "lauf" | null }>;

export type TestKennung = keyof typeof TEST_KATALOG;
const protokolle = (...k: TestKennung[]): Testprotokoll[] => k.map((kennung) => ({ kennung, ...TEST_KATALOG[kennung] }));

const LAKTAT_ZUSATZ =
  " Mit Laktatmessgeraet stattdessen ein submaximaler 4-5-Stufen-Stufentest (je 4-5 Min pro Stufe) — der liefert LT1 UND LT2 statt nur einen Wert und ermuedet weniger.";

const LAUF_VORGABE = { disziplin: "lauf", reihenfolge: ["tempo", "puls", "anstrengung"], tempoEinheit: "min/km" } as const;
const RAD_VORGABE = { disziplin: "rad", reihenfolge: ["watt", "puls", "anstrengung"] } as const;
/** Laufwatt fuehrt nur, wenn der Athlet es so eingestellt hat (preferPowerTargets) — darum nicht in LAUF_VORGABE. */

const LAUFEN = { kennung: "running", name: "Laufen" } as const;
const RAD = { kennung: "cycling", name: "Rad" } as const;
const SCHWIMMEN = { kennung: "swimming", name: "Schwimmen" } as const;

const STOSS_SIGNATUR = "Stoss bei jedem Schritt mit hohem bremsendem Anteil, das Zwei- bis Dreifache des Koerpergewichts";
const RAD_SIGNATUR = "ueberwiegend konzentrisch, das Gewicht traegt das Rad, kein Stoss";

const minuten = (anteil: Zahl = ZEHN_PROZENT) => ({ einheit: "minuten" as const, anteil, hoechstens: null });
const PULS_DANN_RPE = { reihenfolge: ["puls", "anstrengung"] } as const;

// ── DIE NEUN SPORTARTEN ─────────────────────────────────────────────────────
//
// Die Reihenfolge ist die der Auswahl auf /profil und in der Einrichtung (lib/framework.ts SPORTS).

const EIGENE: Record<Sport, SportProfil> = {
  laufsport: {
    id: "laufsport",
    name: "Laufsport",
    auch: ["laufen", "lauf", "joggen", "running", "trailrunning", "trail"],
    messgroessen: [LAUF_VORGABE],
    belastung: { stoss: true, stossFamilien: ["lauf"], mskAnteil: MSK_VOLL, signatur: STOSS_SIGNATUR },
    steigerung: minuten(),
    tests: { auftrag: "20-30-Minuten-Zeitfahren als Feldtest (Daniels/VDOT-kompatibel).", laktat: true, protokolle: protokolle("30min_lauf_letzte20", "20min_lauf", "laktat_stufentest") },
    folgetage: { harteTage: HARTE_TAGE, ruhetageJeWoche: null },
    uebertragbarkeit: {
      familien: ["lauf"],
      enthaelt: [],
      disziplinen: [LAUFEN],
      fuehrung: "hauptsport",
      ergaenzt: [{ familie: "rad", wofuer: "Reiz fuer Herz und Kreislauf ohne zusaetzliche Belastung fuer Beinmuskeln und Sehnen", quelle: "15.4" }],
    },
    bausteine: { woche: COCKTAILS.laufsport, familien: ["lauf"], schwelle: SCHWELLE_ZUSATZ.lauf, einheiten: [...ANTRITT_FORMEN.lauf, ...SPEZIFISCH_FORMEN.lauf] },
    lastmass: PULS_DANN_RPE,
    merkmale: ["ausdauerkern", "maximalkraft", "masters", "strecke"],
    texteImCode: true,
  },
  radsport: {
    id: "radsport",
    name: "Radsport",
    auch: ["rad", "radfahren", "velo", "velofahren", "rennrad", "rennvelo", "gravel", "cycling"],
    messgroessen: [RAD_VORGABE],
    belastung: { stoss: false, stossFamilien: [], mskAnteil: MSK_RAD, signatur: RAD_SIGNATUR },
    steigerung: minuten(),
    tests: {
      auftrag: "Rampentest (stufenweise Steigerung bis Abbruch) statt des klassischen 20-Minuten-FTP-Tests — zeiteffizienter und leichter durchzuhalten.",
      laktat: true,
      protokolle: protokolle("rampentest", "rampentest_letzte_minute", "20min_rad", "laktat_stufentest"),
    },
    folgetage: { harteTage: HARTE_TAGE, ruhetageJeWoche: null },
    uebertragbarkeit: { familien: ["rad"], enthaelt: ["mtb"], disziplinen: [RAD], fuehrung: "hauptsport", ergaenzt: [] },
    bausteine: { woche: COCKTAILS.radsport, familien: ["rad"], schwelle: SCHWELLE_ZUSATZ.rad, einheiten: [...ANTRITT_FORMEN.rad, ...SPEZIFISCH_FORMEN.rad] },
    lastmass: PULS_DANN_RPE,
    merkmale: ["ausdauerkern", "blockphase", "maximalkraft", "masters", "strecke"],
    texteImCode: true,
  },
  mtb: {
    id: "mtb",
    name: "Mountainbike",
    auch: ["mountainbiken", "biken"],
    messgroessen: [RAD_VORGABE],
    belastung: { stoss: false, stossFamilien: [], mskAnteil: MSK_RAD, signatur: RAD_SIGNATUR },
    steigerung: minuten(),
    tests: {
      auftrag: "Rampentest wie im Strassenradsport, ZUSAETZLICH der Segment-Trend auf einer bekannten Strecke — ein reiner Rampentest bildet Renn-Gelaende nicht ab.",
      laktat: true,
      protokolle: protokolle("rampentest", "rampentest_letzte_minute", "20min_rad", "laktat_stufentest"),
    },
    folgetage: { harteTage: HARTE_TAGE, ruhetageJeWoche: null },
    uebertragbarkeit: { familien: ["rad"], enthaelt: ["radsport"], disziplinen: [RAD], fuehrung: "hauptsport", ergaenzt: [] },
    bausteine: { woche: COCKTAILS.mtb, familien: ["rad"], schwelle: SCHWELLE_ZUSATZ.rad, einheiten: [...ANTRITT_FORMEN.rad, ...SPEZIFISCH_FORMEN.rad] },
    lastmass: PULS_DANN_RPE,
    merkmale: ["ausdauerkern", "blockphase", "maximalkraft", "masters", "strecke"],
    texteImCode: true,
  },
  triathlon: {
    id: "triathlon",
    name: "Triathlon",
    messgroessen: [LAUF_VORGABE, RAD_VORGABE, { disziplin: "schwimmen", reihenfolge: ["tempo", "puls", "anstrengung"], tempoEinheit: "min/100 m" }],
    // Der Stoss kommt vom Laufen; Rad und Schwimmen zaehlen mit ihrem eigenen Anteil (lib/trainingLoad.ts mskFaktor).
    belastung: { stoss: true, stossFamilien: ["lauf"], mskAnteil: MSK_VOLL, signatur: `Laufen: ${STOSS_SIGNATUR}; Rad: ${RAD_SIGNATUR}` },
    steigerung: minuten(),
    tests: {
      auftrag:
        "Alle drei Disziplinen GETRENNT testen, nie kombiniert: Schwimmen per CSS-Test (2x400 m oder 2x200 m Zeitfahren), Rad per Rampentest, Laufen per 20-30-Minuten-Zeitfahren. Die Disziplinen haben unabhaengige limitierende Faktoren.",
      laktat: true,
      protokolle: protokolle("30min_lauf_letzte20", "20min_lauf", "rampentest", "rampentest_letzte_minute", "20min_rad", "laktat_stufentest"),
    },
    folgetage: { harteTage: HARTE_TAGE, ruhetageJeWoche: null },
    uebertragbarkeit: {
      familien: ["lauf", "rad", "schwimmen"],
      enthaelt: ["laufsport", "radsport"],
      disziplinen: [LAUFEN, RAD, SCHWIMMEN],
      fuehrung: "kontingent",
      ergaenzt: [],
    },
    // Die Schwellenformen kommen nicht dazu: ihre Rotation ist hier fuer alle Disziplinen dieselbe.
    bausteine: {
      woche: COCKTAILS.triathlon,
      familien: ["lauf", "rad"],
      schwelle: [],
      einheiten: [...ANTRITT_FORMEN.lauf, ...ANTRITT_FORMEN.rad, ...SPEZIFISCH_FORMEN.lauf, ...SPEZIFISCH_FORMEN.rad],
    },
    lastmass: PULS_DANN_RPE,
    merkmale: ["ausdauerkern", "maximalkraft", "masters", "strecke"],
    texteImCode: true,
  },
  hyrox: {
    id: "hyrox",
    name: "Hyrox",
    messgroessen: [LAUF_VORGABE, { disziplin: "stationen", reihenfolge: ["anstrengung"] }],
    belastung: { stoss: true, stossFamilien: ["lauf"], mskAnteil: MSK_VOLL, signatur: `Laufen: ${STOSS_SIGNATUR}` },
    steigerung: minuten(),
    tests: {
      // 16.5.4 (R-63): die Testbatterie gehoert in die Deload-Woche, unter identischen Bedingungen —
      // sonst sind die Zahlen nicht vergleichbar.
      auftrag:
        "Testbatterie: 5RM-Grunduebungen plus Stations-Zeittests (100 Wall Balls, Sled Push auf Zeit) unter IDENTISCHEN Bedingungen wie beim Ausgangstest (gleiche Tageszeit, Reihenfolge, Aufwaermroutine), dazu eine 1-km-Laufreferenz.",
      laktat: false,
      protokolle: protokolle("30min_lauf_letzte20", "20min_lauf"),
    },
    folgetage: { harteTage: HARTE_TAGE, ruhetageJeWoche: null },
    uebertragbarkeit: { familien: ["lauf"], enthaelt: [], disziplinen: [], fuehrung: "limiter", ergaenzt: [] },
    bausteine: { woche: COCKTAILS.hyrox, familien: [], schwelle: [], einheiten: [] },
    lastmass: PULS_DANN_RPE,
    merkmale: ["sprintPivot", "masters"],
    texteImCode: true,
  },
  fitness: {
    id: "fitness",
    name: "Fitness / Allgemein",
    auch: ["krafttraining", "kraft", "gym"],
    messgroessen: [
      { disziplin: "kraft", reihenfolge: ["anstrengung"] },
      { disziplin: "ausdauer", reihenfolge: ["puls", "anstrengung"] },
    ],
    belastung: { stoss: false, stossFamilien: [], mskAnteil: MSK_VOLL, signatur: null },
    steigerung: minuten(),
    tests: {
      auftrag: "Standardisierter Kraft-Retest (dieselben Uebungen, dieselbe Ausfuehrung wie beim letzten Mal) plus eine Ausdauer-Referenz ueber eine feste Distanz.",
      laktat: false,
      protokolle: [],
    },
    folgetage: { harteTage: HARTE_TAGE, ruhetageJeWoche: null },
    uebertragbarkeit: { familien: [], enthaelt: [], disziplinen: [], fuehrung: "hauptsport", ergaenzt: [] },
    bausteine: { woche: COCKTAILS.fitness, familien: [], schwelle: [], einheiten: [], kraftJeWoche: zahl(P.fitnessKraftJeWoche, STARTWERT) },
    lastmass: PULS_DANN_RPE,
    merkmale: ["masters", "nurErfuellung"],
    texteImCode: true,
  },
  fussball: {
    id: "fussball",
    name: "Fussball",
    evidenz: "Sportartspezifische Studienlage dünn — Inhalte sind Best Practice, nicht streng belegt.",
    messgroessen: [{ disziplin: "fussball", reihenfolge: ["anstrengung", "puls"] }],
    belastung: { stoss: true, stossFamilien: ["fussball"], mskAnteil: MSK_VOLL, signatur: null },
    steigerung: minuten(),
    tests: {
      auftrag: "Yo-Yo Intermittent Recovery Test oder ein 20-30-Minuten-Zeitfahren als aerobe Referenz, plus Sprint- und Beweglichkeitscheck.",
      laktat: false,
      protokolle: protokolle("30min_lauf_letzte20", "20min_lauf"),
    },
    folgetage: { harteTage: HARTE_TAGE, ruhetageJeWoche: null },
    uebertragbarkeit: { familien: ["fussball"], enthaelt: [], disziplinen: [], fuehrung: "hauptsport", ergaenzt: [] },
    bausteine: { woche: COCKTAILS.fussball, familien: [], schwelle: [], einheiten: [] },
    lastmass: PULS_DANN_RPE,
    merkmale: ["sprintPivot", "nurErfuellung"],
    texteImCode: true,
  },
  mx: {
    id: "mx",
    name: "Motocross",
    auch: ["supercross", "enduro", "motorradfahren", "toeff"],
    evidenz:
      "Das Belastungsprofil ist MX-spezifisch peer-reviewed belegt (16.4.5: durchgehend hohe Herzfrequenz, Griffkraftverlust nach der Moto). Die Trainingssteuerung darauf — Drills, Belastungsrechnung, Wochenstruktur — bleibt dokumentierte Praxis, nicht streng belegt.",
    messgroessen: [{ disziplin: "mx", reihenfolge: ["anstrengung", "puls"] }],
    belastung: { stoss: false, stossFamilien: [], mskAnteil: MSK_VOLL, signatur: "Haltearbeit am Lenker, Unterarme und Griffkraft; der Puls ist durch Haltearbeit, Adrenalin und Hitze verzerrt" },
    steigerung: { einheit: "fahrtage", anteil: null, hoechstens: zahl(P.mxFahrtageJeWoche, "16.4.4") },
    tests: { auftrag: "Aerobe Referenz ueber eine feste Strecke (20-30 Minuten) plus ein standardisierter Kraft-/Stabilitaets-Retest.", laktat: false, protokolle: [] },
    folgetage: { harteTage: HARTE_TAGE, fahrtage: zahl(F.fahrtage, STARTWERT), ruhetageJeWoche: zahl(P.mxRuhetageJeWoche, "16.4.4") },
    uebertragbarkeit: {
      familien: ["mx"],
      enthaelt: [],
      disziplinen: [{ kennung: "mx", name: "Motocross" }],
      fuehrung: "hauptsport",
      ergaenzt: [
        { familie: "rad", wofuer: "die Grundlage zwischen den Fahrtagen", quelle: "16.4" },
        { familie: "lauf", wofuer: "die Grundlage zwischen den Fahrtagen", quelle: "16.4.4" },
      ],
    },
    bausteine: {
      woche: COCKTAILS.mx,
      familien: [],
      schwelle: [],
      einheiten: MX_BIBLIOTHEK.map((b) => ({ id: b.id, name: b.name, format: b.protokoll, zweck: b.ziel, hart: null })),
    },
    lastmass: { reihenfolge: ["anstrengung"], ohneAngabe: zahl(P.mxRpeOhneAngabe, "16.4.3"), rennaufschlag: zahl(P.mxRennaufschlag, "16.4.3") },
    merkmale: ["athletik", "sprintPivot", "nurErfuellung"],
    texteImCode: true,
  },
  ski: {
    id: "ski",
    name: "Langlauf",
    auch: ["skilanglauf", "skating", "rollski"],
    messgroessen: [{ disziplin: "ski", reihenfolge: ["puls", "anstrengung"] }],
    belastung: { stoss: false, stossFamilien: [], mskAnteil: MSK_VOLL, signatur: null },
    steigerung: minuten(),
    tests: { auftrag: "Aerobe Referenz ueber eine feste Strecke (20-30 Minuten) plus ein standardisierter Kraft-/Stabilitaets-Retest.", laktat: false, protokolle: protokolle("laktat_stufentest") },
    folgetage: { harteTage: HARTE_TAGE, ruhetageJeWoche: null },
    uebertragbarkeit: { familien: ["ski"], enthaelt: [], disziplinen: [], fuehrung: "hauptsport", ergaenzt: [] },
    bausteine: { woche: COCKTAILS.ski, familien: [], schwelle: [], einheiten: [] },
    lastmass: PULS_DANN_RPE,
    merkmale: ["ausdauerkern", "maximalkraft", "sprintPivot", "masters", "strecke"],
    texteImCode: true,
  },
};

/** Alle Sportarten mit eigenem Profil. Eine neue ist ein neuer Eintrag. */
export const SPORT_PROFILE: Record<string, SportProfil> = EIGENE;

// ── DIE ZWEI ALLGEMEINEN PROFILE ────────────────────────────────────────────
//
// Fuer jede Sportart ohne eigenes Profil. Nichts davon ist fuer sie belegt: darum nur Anstrengung, kein
// Umrechnungsfaktor, und harte Tage nie hintereinander.

const VORSICHTIG = zahl(P.allgemeinSteigerungAnteil, STARTWERT);
const NIE_HINTEREINANDER = zahl(P.allgemeinHarteTage, STARTWERT);
const EIN_RUHETAG = zahl(P.allgemeinRuhetageJeWoche, STARTWERT);
const OHNE_KENNTNIS = { enthaelt: [], familien: [], disziplinen: [], fuehrung: "hauptsport", ergaenzt: [] } as const;

export const ALLGEMEINE_PROFILE = {
  ausdauer: {
    id: "allgemein-ausdauer",
    name: "Ausdauersport",
    messgroessen: [{ disziplin: "allgemein", reihenfolge: ["anstrengung"] }],
    belastung: { stoss: false, stossFamilien: [], mskAnteil: zahl(1, STARTWERT), signatur: null },
    steigerung: minuten(VORSICHTIG),
    tests: { auftrag: "20-30-Minuten-Zeitfahren als aerobe Referenz auf einer festen Strecke.", laktat: false, protokolle: [] },
    folgetage: { harteTage: NIE_HINTEREINANDER, ruhetageJeWoche: EIN_RUHETAG },
    uebertragbarkeit: OHNE_KENNTNIS,
    bausteine: {
      woche: {
        einsteiger: { lit: "Lockere Einheiten nach Gefuehl, ruhig genug zum Reden", hit: "Keine harten Einheiten, stattdessen langsam laenger werden", kpi: "Zeit über eine feste Strecke bei gleicher Anstrengung" },
        // Als Zweitsportart traegt sie den harten Reiz nicht (R-41); ohne eigenes Profil gibt es sie nur so.
        amateur: { lit: "Lockere Grundlage nach Gefuehl", hit: "nur, wenn er es so vereinbart hat, dann höchstens 1 härtere Einheit pro Woche nach Anstrengung", kpi: "Zeit über eine feste Strecke bei gleicher Anstrengung" },
        elite: { lit: "Lockere Grundlage nach Gefuehl", hit: "nur, wenn er es so vereinbart hat, dann höchstens 1 härtere Einheit pro Woche nach Anstrengung", kpi: "Zeit über eine feste Strecke bei gleicher Anstrengung" },
      },
      familien: [],
      schwelle: [],
      einheiten: [],
    },
    lastmass: PULS_DANN_RPE,
    merkmale: [],
  },
  spielsport: {
    id: "allgemein-spielsport",
    name: "Spielsport",
    messgroessen: [{ disziplin: "allgemein", reihenfolge: ["anstrengung"] }],
    belastung: { stoss: true, stossFamilien: [], mskAnteil: zahl(1, STARTWERT), signatur: null },
    steigerung: minuten(VORSICHTIG),
    tests: { auftrag: "Kein eigener Test: der Massstab ist die Anstrengung bei gleicher Dauer.", laktat: false, protokolle: [] },
    folgetage: { harteTage: NIE_HINTEREINANDER, ruhetageJeWoche: EIN_RUHETAG },
    uebertragbarkeit: OHNE_KENNTNIS,
    bausteine: {
      woche: {
        einsteiger: { lit: "Technik und lockeres Spielen", hit: "Keine zusätzlichen harten Einheiten", kpi: "Anstrengung bei gleicher Dauer" },
        amateur: { lit: "Technik und lockeres Spielen", hit: "Training und Spiel zählen selbst als harte Einheit", kpi: "Anstrengung bei gleicher Dauer" },
        elite: { lit: "Technik und lockeres Spielen", hit: "Training und Spiel zählen selbst als harte Einheit", kpi: "Anstrengung bei gleicher Dauer" },
      },
      familien: [],
      schwelle: [],
      einheiten: [],
    },
    lastmass: PULS_DANN_RPE,
    merkmale: [],
  },
} as const satisfies Record<string, SportProfil>;

/**
 * Woran ein Ausdauersport zu erkennen ist. Alles andere (Tennis, Klettern, Yoga) bekommt das
 * Spielsport-Profil: es nimmt an, dass eine Einheit hart sein und stossen kann, und irrt sich damit
 * auf die vorsichtige Seite.
 */
const AUSDAUER_WORT = /ruder|paddel(?!tennis|ball)|kanu|kajak|schwimm|wander|walking|marsch|bergsteig|skitour|schneeschuh|inline|eisschnell|aqua|duathlon|swimrun|triathlon|orientierungslauf|gehen|ergometer|crosstrainer|langlauf|biathlon/;

// ── DIE ZUGRIFFE ────────────────────────────────────────────────────────────

export type ProfilTreffer = {
  profil: SportProfil;
  /** false: es gibt kein eigenes, `profil` ist ein allgemeines. */
  eigenes: boolean;
  /** So heisst die Sportart in einem Satz — ohne eigenes Profil das Wort des Athleten. */
  name: string;
};

const wort = (s: string) => falte(s.trim());

/** Die Kennung mit eigenem Profil, die dieses Wort meint («Velo» → radsport), sonst null. */
export function sportKennung(eingabe: string | null | undefined): string | null {
  const w = wort(eingabe ?? "");
  if (!w) return null;
  if (Object.hasOwn(SPORT_PROFILE, w)) return w;
  return Object.values(SPORT_PROFILE).find((p) => wort(p.name) === w || p.auch?.some((x) => wort(x) === w))?.id ?? null;
}

const KEINE_SPORTART = /^(kein(e|er|es)?|nichts?|ander(e|es|er)|sonst(ige|iges)?|sport|hybrid|none|null|other)$/;

/**
 * Eine Zweitsportart, wie sie gespeichert wird: die Kennung, wenn es ein Profil gibt, sonst das Wort des
 * Athleten. Nur ein kurzes Wort aus Buchstaben: es steht spaeter im Kontext und in der Meldung an das Team.
 */
export function zweitsportAus(eingabe: unknown): string | null {
  const roh = typeof eingabe === "string" ? eingabe.trim().replace(/\s+/g, " ") : "";
  const kennung = sportKennung(roh);
  if (kennung) return kennung;
  return /^\p{L}[\p{L} -]{2,29}$/u.test(roh) && !KEINE_SPORTART.test(wort(roh)) ? roh : null;
}

/** Das Profil einer Sportart — immer eines, und ob es das eigene ist. */
export function sportProfil(sport: string | null | undefined): ProfilTreffer {
  const id = sportKennung(sport);
  if (id) return { profil: SPORT_PROFILE[id], eigenes: true, name: SPORT_PROFILE[id].name };
  const w = wort(sport ?? "");
  const profil: SportProfil = !w || AUSDAUER_WORT.test(w) ? ALLGEMEINE_PROFILE.ausdauer : ALLGEMEINE_PROFILE.spielsport;
  return { profil, eigenes: false, name: (sport ?? "").trim() || profil.name };
}

/**
 * Das Profil nur, wenn `sport` genau eine Kennung mit eigenem Profil ist. Fuer die Module, die bei
 * jeder anderen Eingabe schweigen, statt mit einem allgemeinen Profil zu rechnen.
 */
export const eigenesProfil = (sport: string | null | undefined): SportProfil | null => (sport && Object.hasOwn(SPORT_PROFILE, sport) ? SPORT_PROFILE[sport] : null);

export const hatMerkmal = (sport: string | null | undefined, merkmal: SportMerkmal): boolean => eigenesProfil(sport)?.merkmale.includes(merkmal) ?? false;

/** Alle Sportarten mit diesem Merkmal, wie die Listen der Module sie brauchen. */
export const sportartenMit = (merkmal: SportMerkmal): ReadonlySet<string> => new Set(Object.values(SPORT_PROFILE).filter((p) => p.merkmale.includes(merkmal)).map((p) => p.id));

/** Die Familien, bei denen jeder Schritt ein Aufprall ist, aus allen Profilen. */
export const stossFamilien = (): ReadonlySet<SportFamilie> => new Set(Object.values(SPORT_PROFILE).flatMap((p) => p.belastung.stossFamilien));

/** Das Profil, das diese Familie als Stossbelastung fuehrt. Fuehren es mehrere, zaehlt das erste: Laufen vor Triathlon und Hyrox. */
export const profilDerStossFamilie = (familie: SportFamilie): SportProfil | null => Object.values(SPORT_PROFILE).find((p) => p.belastung.stossFamilien.includes(familie)) ?? null;

/** Welcher Anteil je Woche in einer Familie mit Stossbelastung dazukommen darf. */
export const steigerungAnteilDerFamilie = (familie: SportFamilie): number => profilDerStossFamilie(familie)?.steigerung.anteil?.wert ?? ZEHN_PROZENT.wert;

/** Wie viele harte Tage bzw. Fahrtage hoechstens in Folge stehen. Ohne Angabe der Sportart der allgemeine Startwert. */
export function hoechstensInFolge(sport: string | null | undefined, was: "mx" | "hart"): number {
  if (was === "mx") return SPORT_PROFILE.mx.folgetage.fahrtage?.wert ?? F.fahrtage;
  return sport ? sportProfil(sport).profil.folgetage.harteTage.wert : F.harteTage;
}

const MASS: Record<Messgroesse, string> = { watt: "Watt", tempo: "Tempo", puls: "Puls", anstrengung: "Anstrengung (RPE)" };

/** Die Messgroessen einer Disziplin in ihrer Reihenfolge, ohne die, die er nicht sieht. */
export function messgroessenFuer(sport: string | null | undefined, disziplin?: string, ohne: readonly Messgroesse[] = []): Messgroesse[] {
  const alle = sportProfil(sport).profil.messgroessen;
  const m = (disziplin ? alle.find((x) => x.disziplin === disziplin) : undefined) ?? alle[0];
  return m.reihenfolge.filter((x) => !ohne.includes(x));
}

/** «Puls, sonst als Anstrengung (RPE)» — die Reihenfolge als Halbsatz hinter «als». */
export const reihenfolgeText = (groessen: readonly Messgroesse[], tempoEinheit?: string): string =>
  groessen.map((g) => (g === "tempo" && tempoEinheit ? `${MASS.tempo} (${tempoEinheit})` : MASS[g])).join(", sonst als ");

/** Der Testauftrag der Testwoche als Satz fuer den Coach. */
export function testAuftrag(sport: string | null | undefined, level: Level): string {
  const { auftrag, laktat } = sportProfil(sport).profil.tests;
  return laktat && level !== "einsteiger" ? auftrag + LAKTAT_ZUSATZ : auftrag;
}

/** Die erlaubten Testprotokolle mit ihren Umrechnungsfaktoren. Leer: aus dem Test folgt keine Schwelle. */
export const testProtokolle = (sport: string | null | undefined): readonly Testprotokoll[] => sportProfil(sport).profil.tests.protokolle;

/** Alle Zahlen eines Profils mit ihrem Ort — fuer die Pruefung, dass keine ohne Quelle dasteht. */
export function zahlenDesProfils(p: SportProfil): { ort: string; zahl: Zahl }[] {
  const out: { ort: string; zahl: Zahl }[] = [];
  const geh = (x: unknown, ort: string) => {
    if (x == null || typeof x !== "object") return;
    if ("wert" in x && typeof x.wert === "number") return void out.push({ ort, zahl: x as Zahl });
    for (const [k, v] of Object.entries(x)) geh(v, `${ort}.${k}`);
  };
  geh(p, p.id);
  return out;
}

// ── DIE ZEILEN IM KONTEXT ───────────────────────────────────────────────────

const prozent = (z: Zahl) => `${Math.round(z.wert * 100)} %`;

function steigerungText(p: SportProfil): string {
  const s = p.steigerung;
  const einheit = s.einheit === "fahrtage" ? "Fahrtage" : s.einheit === "km" ? "Kilometer" : "Minuten";
  const teile = [s.anteil ? `hoechstens ${prozent(s.anteil)} mehr ${einheit} als im Schnitt seiner letzten normalen Wochen` : "", s.hoechstens ? `hoechstens ${s.hoechstens.wert} ${einheit} je Woche` : ""];
  return teile.filter(Boolean).join(", ");
}

/**
 * Was der Coach ueber eine Sportart wissen muss, aus dem Profil gerechnet. Leer fuer die Sportarten,
 * deren Texte ausfuehrlich im Code stehen: sie stuenden sonst doppelt im Kontext. Die erste ist die
 * Hauptsportart: nur ihre Ruhetage gelten fuer die ganze Woche.
 */
export function profilBlock(sportarten: readonly (string | null | undefined)[], level: Level): string {
  const bloecke: string[] = [];
  const gesehen = new Set<string>();
  for (const [i, s] of sportarten.entries()) {
    if (!s?.trim()) continue;
    const { profil: p, eigenes, name } = sportProfil(s);
    if (p.texteImCode || gesehen.has(wort(name))) continue;
    gesehen.add(wort(name));
    const zeilen = [
      `## ${name}`,
      ...(eigenes ? [] : [`Fuer ${name} gibt es keine eigenen Regeln. Es gilt das Folgende, vorsichtig gewaehlt; sag das, wenn er nach mehr fragt, und erfinde keine Zahlen fuer ${name}.`]),
      ...p.messgroessen.map((m) => `Vorgaben ${p.messgroessen.length > 1 ? `(${m.disziplin}) ` : ""}als ${reihenfolgeText(m.reihenfolge, m.tempoEinheit)}.${m.reihenfolge.includes("watt") || m.reihenfolge.includes("tempo") ? "" : " Nie Watt oder Tempo."}`),
      `Steigerung: ${steigerungText(p)}.${p.belastung.stoss ? " Jede Einheit kann Sehnen und Gelenke belasten wie ein Lauf." : ""}`,
      `Harte Tage mit ${name}: ${p.folgetage.harteTage.wert === 1 ? "nie zwei hintereinander" : `hoechstens ${p.folgetage.harteTage.wert} hintereinander`}${p.folgetage.ruhetageJeWoche && i === 0 ? `, je Woche mindestens ${p.folgetage.ruhetageJeWoche.wert} Ruhetag${p.folgetage.ruhetageJeWoche.wert === 1 ? "" : "e"}` : ""}.`,
      `Grundlage: ${p.bausteine.woche[level].lit}. Hart: ${p.bausteine.woche[level].hit}. Fortschritt: ${p.bausteine.woche[level].kpi}.`,
      // Ein Zeitfahren in einer Sportart, die er nebenbei macht, waere ein harter Tag ohne Zweck.
      ...(eigenes || i === 0 ? [`Test: ${testAuftrag(s, level)}`] : []),
      ...(p.bausteine.einheiten.length > 0 ? [`Einheiten: ${p.bausteine.einheiten.map((e) => `${e.name} (${e.format})`).join("; ")}.`] : []),
      ...p.uebertragbarkeit.ergaenzt.map((e) => `Ergaenzung ${e.familie}: ${e.wofuer}.`),
      ...(p.evidenz ? [p.evidenz] : []),
    ];
    bloecke.push(zeilen.join("\n"));
  }
  return bloecke.join("\n\n");
}
