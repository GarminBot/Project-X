// Strukturierte, prompt-taugliche Fassung des Trainings-Wissenschafts-Frameworks
// (siehe web/docs/TRAININGSWISSENSCHAFT.md — dort steht die volle Herleitung
// inkl. Quellenangaben). Diese Datei ist bewusst die einzige Stelle, an der
// Sport- und Level-abhängige Trainingslogik lebt — Coach-Chat, Telegram-Bot und
// Dashboard greifen alle hier ab, damit sich niemand widerspricht.
//
// Abschnitt 5 des Dokuments (Adaptive Steuerung) geht weiterhin im VOLLTEXT
// mit — die konkreten Schwellenwerte dort machen den Unterschied zwischen
// "erwähnt Erholung" und "erkennt Überlastung und handelt". Er steht aber
// nicht mehr HIER im nutzerspezifischen Block, sondern im stabilen System-
// Teil (lib/coach.ts coachSystemBlocks): er ist für jeden Nutzer wortgleich,
// und im Athletenkontext wurde er bei jeder Nachricht neu abgerechnet, weil
// Prompt-Caching ein Präfix-Vergleich ist und davor bei jeder Nachricht das
// Datum wechselt. Gemessen: ~1'490 Tokens pro Nachricht.


import { testBefehl, type LagerLage as MakroLagerLage, type TestLage as MakroTestLage, type ZyklusLage as MakroZyklusLage } from "./zyklus";
import type { Streckenprofil } from "./gpx";
import { mxSharpening, mxWochenprofil, vorbereitungsLage, type Vorbereitungstyp } from "./mx";
import { intensitaetsverteilung } from "./intensitaet";
import { BLOCK_OPTION_SPORTARTEN, grundmodell, type BlockOption } from "./grundmodell";
import { mxBibliothekBlock } from "./mxBibliothek";
import { MX_GUARDRAILS } from "./mxMessung";
import { kraftSatz, type KraftLage } from "./kraftphase";
import { hyroxLage, renderHyroxLage } from "./hyrox";
import { HARTE_TAGE_MAX, mastersSatz, vo2maxSatz, type MastersRahmen, type Vo2maxBlock, type Vo2maxStand } from "./masters";
import type { WettkampfDaten, WettkampfEckdaten } from "@/db/schema";
import { KADENZ_GEFUEHL } from "./kadenz";
import type { KadenzLage } from "./messbar";

export type Sport =
  | "laufsport"
  | "radsport"
  | "mtb"
  | "triathlon"
  | "hyrox"
  | "fitness"
  | "fussball"
  | "mx"
  | "ski";

export type Level = "einsteiger" | "amateur" | "elite";

export type RacePriority = "A" | "B" | "C";

export type Race = {
  id: string;
  name: string;
  date: string; // ISO
  priority: RacePriority;
  sport: Sport;
  note?: string;
  /** "wettkampf" (Vorgabe) oder "trainingslager" (Abschnitt 18). */
  kind?: string;
  /** Nur beim Trainingslager: letzter Tag. */
  endDate?: string | null;
  /**
   * Herkunft aus einem Wettkampfkalender (races.source_calendar_id /
   * source_event_id) — damit die Tagesachse einen Kalendertermin als DIESEN
   * Wettkampf erkennt, statt ihn als fremde Belegung neben die Einheit zu legen.
   */
  sourceCalendarId?: string | null;
  /**
   * Abgesagt — Zeitpunkt der Absage, null/fehlend = findet statt.
   *
   * Steht hier, damit die ANZEIGE ihn kennzeichnen kann. Gefiltert wird in
   * getRaces (lib/repo.ts): wer Wettkaempfe normal liest, bekommt abgesagte
   * gar nicht erst — Taper, Makrozyklus und Planung koennen die Absage
   * deshalb nicht uebersehen.
   */
  cancelledAt?: Date | null;
  /** Grund der Absage, wie der Athlet ihn genannt hat. */
  cancelNote?: string | null;
  sourceEventId?: string | null;
  /** 16.3: Hoehen-/Hitzeblock in der Vorbereitung auf DIESEN Wettkampf. */
  vorbereitung?: Vorbereitungstyp | null;
  /**
   * Abgeleitetes Streckenprofil aus einer hochgeladenen GPX-Datei (13.5/7.3).
   * undefined = keine Strecke hinterlegt, dann gilt das reine Zeitschema aus 13.4.
   */
  course?: Streckenprofil | null;
  /** R-60/R-65: Rennresultat, Zeitbudget, Renntaktik (lib/rennDiagnostik.ts). */
  wettkampfDaten?: WettkampfDaten | null;
  /** Eckdaten der Strecke und Stand der Streckensuche (lib/streckenSuche.ts). */
  eckdaten?: WettkampfEckdaten | null;
  /**
   * R-85: dieses MX-Rennen liegt im Zeitraum einer Rennserie NACH ihrem Auftakt (der Name
   * des Markers, gesetzt von getRaces). Dann bereitet die Wochenschablone es vor, kein Taper
   * und kein Sharpening — taperAnkerRennen nimmt es nie als Anker (lib/rennserie.ts). Der
   * Auftakt traegt das Feld nicht: auf ihn laeuft die Preseason mit Taper zu (16.4.11 Pkt. 3).
   */
  rennserie?: string | null;
};

/**
 * Aendert sich dadurch der AUFBAU auf diesen Termin?
 *
 * Nur diese vier Felder entwerten den Block: das Datum und das Enddatum
 * verschieben Taper und Aufbau, die Prioritaet entscheidet ueberhaupt erst, ob
 * getapert wird (nur A und B), und `kind` unterscheidet Wettkampf von
 * Trainingslager. Name, Notiz, Sportart, Streckenprofil und die Kalender-
 * Herkunft aendern am Aufbau nichts.
 *
 * WARUM NICHT `$onUpdate` AUF DER SPALTE: das wuerde bei JEDEM Update feuern,
 * auch beim Anhaengen einer GPX-Datei und — schlimmer — bei jedem
 * Kalender-Abruf, der Name oder Herkunft nachzieht. Ein Athlet mit
 * Wettkampfkalender bekaeme dann bei jedem Sync eine vollstaendige
 * Neuplanung zu 0.12 $. Die Bequemlichkeit waere hier also genau der Fehler.
 */
/**
 * Rennfelder, deren Aenderung den Plan betrifft — und damit `updatedAt` setzt.
 *
 * BEWUSST OHNE `sport` UND `vorbereitung`, obwohl beide in die Planung
 * eingehen (buildFrameworkContext ruft `vorbereitungsLage` und
 * `mxWochenprofil` ueber die Sportart des RENNENS). Ich hatte sie ergaenzt und
 * wieder zurueckgenommen: sie schliessen keine Luecke. Jeder Weg, der sie
 * aendern kann, stoesst die Neuplanung bereits selbst an —
 * `manage_races` 'update' (lib/raceTool.ts, mit Wertvergleich) und
 * `addRaceAction` (lib/actions.ts, bedingungslos). Ein Feld mehr in dieser
 * Liste haette nur die Zahl der Ausloeser erhoeht, ohne einen Fall zu gewinnen.
 */
export const PLANRELEVANTE_RENNFELDER = ["date", "endDate", "priority", "kind"] as const;

export function rennAenderungBetrifftPlan(patch: Partial<Omit<Race, "id">>): boolean {
  return PLANRELEVANTE_RENNFELDER.some((f) => f in patch && patch[f] !== undefined);
}

/** Ist der Wert eine der neun bekannten Sportarten? */
export function istSport(v: unknown): v is Sport {
  return typeof v === "string" && SPORTS.some((s) => s.id === v);
}

export const SPORTS: { id: Sport; label: string; evidenceNote?: string }[] = [
  { id: "laufsport", label: "Laufsport" },
  { id: "radsport", label: "Radsport" },
  { id: "mtb", label: "Mountainbike" },
  { id: "triathlon", label: "Triathlon" },
  { id: "hyrox", label: "Hyrox" },
  { id: "fitness", label: "Fitness / Allgemein" },
  {
    id: "fussball",
    label: "Fussball",
    evidenceNote: "Sportartspezifische Studienlage dünn — Inhalte sind Best Practice, nicht streng belegt.",
  },
  {
    id: "mx",
    label: "Motocross",
    evidenceNote:
      "Das Belastungsprofil ist MX-spezifisch peer-reviewed belegt (16.4.5: durchgehend hohe Herzfrequenz, Griffkraftverlust nach der Moto). Die Trainingssteuerung darauf — Drills, Belastungsrechnung, Wochenstruktur — bleibt dokumentierte Praxis, nicht streng belegt.",
  },
  { id: "ski", label: "Langlauf" },
];

export const LEVELS: { id: Level; label: string; description: string }[] = [
  {
    id: "einsteiger",
    label: "Einsteiger",
    description: "Gleichmässige Steigerung ohne Zyklus, gesteuert nach Gefühl und Sprechtest.",
  },
  {
    id: "amateur",
    label: "Amateur",
    description: "Berufstätig, trainingserfahren — jede Woche Qualitätsreize nach deinen Wochenstunden, gesteuert über Pace oder Watt.",
  },
  {
    id: "elite",
    label: "Elite / Leistungssportler",
    description: "Hohes Volumen, jede Woche Qualitätsreize, Double-Threshold nur mit sicherer Steuerung (Laktat oder bewährte Zonen).",
  },
];

export function sportLabel(sport: Sport): string {
  return SPORTS.find((s) => s.id === sport)?.label ?? sport;
}

export function levelLabel(level: Level): string {
  return LEVELS.find((l) => l.id === level)?.label ?? level;
}

// --- Abschnitt 4: Sport-Cocktails (LIT/HIT/KPI je Level) -------------------

type Cocktail = { lit: string; hit: string; kpi: string };

const COCKTAILS: Record<Sport, Record<Level, Cocktail>> = {
  radsport: {
    elite: {
      lit: "Lange Zone-2-Rides",
      hit: "Qualitätsreize nach Wochenstunden: Schwelle jede Woche (z. B. 4×8 Min FTP), dazu VO2max oder Rennsimulation im Wechsel",
      kpi: "FTP-Test",
    },
    amateur: {
      lit: "1 langer Ride + Pendel-Zone2",
      hit: "Qualitätsreize nach Wochenstunden: Schwelle jede Woche, dazu VO2max oder Rennsimulation im Wechsel",
      kpi: "Pace/Power @ RPE",
    },
    einsteiger: {
      lit: "Reine Zone-1/2-Gewöhnung, 1 moderate Tempo-Einheit alle 2–3 Wochen",
      hit: "Kein Block — stattdessen langsame lineare Steigerung",
      kpi: "Feldtest 20 Min @ RPE 6",
    },
  },
  mtb: {
    elite: { lit: "Gelände-Grundlage + Technik", hit: "Anstiegsintervalle und Kraftausdauer, Anzahl nach Wochenstunden", kpi: "Segment-Zeiten" },
    amateur: { lit: "1 lange Fahrt, Technikfokus", hit: "Intervall- und Anstiegseinheiten nach Wochenstunden (Schwelle und VO2max im Wechsel)", kpi: "Standardstrecke-Zeit" },
    einsteiger: {
      lit: "Balance/Technik in Zone 1–2",
      hit: "Keine echten HIT-Blöcke — stattdessen Techniksteigerung",
      kpi: "Technik-Checkliste",
    },
  },
  laufsport: {
    elite: {
      lit: "Hohes Volumen, Double-Threshold-Vorbereitung",
      hit: "Schwelle jede Woche, dazu VO2max oder Wettkampftempo; Double-Threshold-Tage (Bakken) nur ueber 10 h/Woche, mit mindestens drei Jahren Trainingsalter und sicherer Steuerung",
      kpi: "VDOT, LT2-Pace",
    },
    amateur: { lit: "80/20-Grundlage mit langem Lauf", hit: "Schwelle jede Woche, dazu VO2max oder Wettkampftempo im Wechsel — Anzahl nach Wochenstunden", kpi: "VDOT-Feldtest" },
    einsteiger: {
      lit: "Maffetone/MAF (HF-gesteuert)",
      hit: "1 sanfte Tempo-Steigerung, kein LT2-Training",
      kpi: "5-km-Zeit @ fixer HF",
    },
  },
  triathlon: {
    elite: {
      lit: "Hohe Stundenzahl über 3 Disziplinen",
      hit: "Qualitätsreize nach Wochenstunden, über die Disziplinen verteilt (Bu-Modell; Double-Threshold nur mit sicherer Steuerung)",
      kpi: "Laktat/HRV pro Disziplin",
    },
    amateur: {
      lit: "Grundlage je Disziplin, 1 Brick",
      hit: "Qualitätsreize nach Wochenstunden, über die Disziplinen verteilt (nie zwei am selben Tag)",
      kpi: "CSS, Pace, Power",
    },
    einsteiger: { lit: "Getrennte Basis je Disziplin", hit: "1 leichte Kopplungseinheit", kpi: "Disziplin-Einzelzeiten" },
  },
  hyrox: {
    elite: {
      lit: "Aerobe Basis + Grundkraft",
      hit: "Hybrid-Sessions (Kraft+Schwelle kombiniert)",
      kpi: "Simulations-Zeit",
    },
    amateur: { lit: "Kraft/Ausdauer getrennt", hit: "1–2 kombinierte Sessions", kpi: "Station-Splits" },
    einsteiger: {
      lit: "GPP: Kraft & Ausdauer getrennt",
      hit: "Hyrox-Stationen nur technisch, nicht maximal",
      kpi: "Bewegungsqualität + Zeit",
    },
  },
  fitness: {
    elite: {
      lit: "Volumenblock (Hypertrophie/Grundlage)",
      hit: "Intensitätsblock (Kraft/Leistung)",
      kpi: "1RM-Proxy, Wdh.-Reserve",
    },
    amateur: { lit: "Ganzkörper, moderate Last", hit: "1 intensivere Session/Woche", kpi: "Wiederholungen @ fixer Last" },
    einsteiger: {
      lit: "Technikaufbau, geringe Last",
      hit: "Leichte Progression, kein echtes HIT",
      kpi: "Bewegungsqualität-Score",
    },
  },
  fussball: {
    elite: {
      lit: "Technik + aerobe Spielformen",
      hit: "Small-sided Games hoher Intensität",
      kpi: "Distanz/Sprints (GPS)",
    },
    amateur: {
      lit: "1 lockere Ausdauer-/Technikeinheit",
      hit: "1 intensive Spielform",
      kpi: "Wiederholbare Sprintzeit",
    },
    einsteiger: {
      lit: "Grundlagenausdauer + Koordination",
      hit: "Keine isolierten HIT-Blöcke",
      kpi: "Ausdauer-Feldtest",
    },
  },
  mx: {
    elite: {
      lit: "Rad/Lauf-Grundlage",
      hit: "Kraftausdauer/Griff-/Nackentraining intensiv",
      kpi: "Haltezeiten, Feldtest",
    },
    amateur: { lit: "1 Grundlageneinheit", hit: "1 Kraftausdauereinheit", kpi: "Wiederholungen" },
    einsteiger: { lit: "Allgemeine Fitness", hit: "Keine spezifischen HIT-Blöcke", kpi: "Grundfitness-Test" },
  },
  ski: {
    elite: { lit: "80/20-Basis", hit: "Schwelle jede Woche, saisonal Double-Threshold-Blöcke", kpi: "Laktatkurve" },
    amateur: { lit: "1 lange Zone-1/2-Einheit", hit: "Schwelle jede Woche, dazu VO2max oder Wettkampftempo im Wechsel — Anzahl nach Wochenstunden", kpi: "Pace @ RPE" },
    einsteiger: {
      lit: "MAF/RPE-Basis, Technikfokus",
      hit: "Leichte Tempo-Steigerung",
      kpi: "Technik + Zeit über Strecke",
    },
  },
};

// Sportarten mit Standard-Kraft-Slot laut Abschnitt 8.2 (Ausdauersportarten).
//
// MX STEHT HIER BEWUSST NICHT. Diese Menge speist ausschliesslich den
// Kraft-Satz im Athletenkontext ("2x/Woche Maximalkraft, 3-6 Wdh.,
// Grunduebungen") — und die 8.2-Tabelle macht diese Vorgabe woertlich nur fuer
// "Elite/Amateur (Rad, Lauf, Triathlon, Ski, MTB)". Der MX-Cocktail direkt
// darueber nennt stattdessen "Kraftausdauer/Griff-/Nackentraining". Beides
// zugleich in den Kontext zu schreiben waeren zwei widersprechende
// Kraft-Vorgaben fuer denselben Athleten.
//
// Ob die WOCHENVORLAGE einen Athletik-Slot traegt, ist eine andere Frage —
// die beantwortet hasStrengthSlot direkt darunter.
const STRENGTH_SLOT_SPORTS = new Set<Sport>(["radsport", "laufsport", "triathlon", "mtb", "ski"]);

// sport/level kommen aus der DB als freie Textspalten. Alle Schreibpfade
// (Profil-Formular, update_athlete_settings-Tool) validieren zwar gegen
// SPORTS/LEVELS, aber ein einziger unerwarteter Wert (Altbestand, manuelle
// DB-Korrektur) liess bisher JEDE Seite mit einem 500 abstürzen, weil hier
// undefined[level] zugegriffen wurde. Lieber ein generischer Cocktail plus
// Log-Eintrag als eine tote App.
/**
 * Der HIT-Teil des Cocktails fuer Rad und MTB in einer vereinbarten Blockphase (lib/grundmodell.ts):
 * der Text der Sportart sagt "nach Wochenstunden", und der Katalog ruht in der Phase.
 */
export const BLOCKPHASE_HIT =
  "im Blockmodell der vereinbarten Blockphase: in der Blockwoche dichte Schwellen- und VO2max-Einheiten (Double-Threshold-Logik), in den Grundlagenwochen eine harte Einheit";

export function getCocktail(sport: Sport, level: Level): Cocktail {
  const bySport = COCKTAILS[sport] ?? COCKTAILS.laufsport;
  const cocktail = bySport[level];
  if (!cocktail) {
    console.warn(`getCocktail: unbekannte Kombination sport="${sport}" level="${level}" — Fallback auf einsteiger.`);
    return bySport.einsteiger;
  }
  return cocktail;
}

/**
 * Traegt die Wochenvorlage einen Athletik-Slot?
 *
 * Einziger Aufrufer ist der Formel-Rueckfall (planner.ts): ohne Slot ersetzt
 * er jedes "K" im Wochenmuster durch einen Ruhetag.
 *
 * MX GEHOERT DAZU, und das Fehlen war ein Fehler mit gemessener Wirkung.
 * Gegen den echten Code ausgefuehrt (generateWeekPlan("mx", "elite", ...)):
 * MX bekam ruhe=3 kraft=0 pro Woche, Laufsport und Radsport ruhe=1 kraft=2.
 * Das widerspricht R-53 ("Zwischentage standardmaessig Z1/Z2-Grundlage +
 * Athletik, KEINE automatischen Ruhetage") und dem MX-Cocktail, der die
 * Kraftausdauer als Kerninhalt fuehrt, nicht als Ergaenzung. Diese Zeilen
 * landen ueber saeeStandardplan echt in der Datenbank: in Produktion stehen
 * fuer den MX-Athleten vier aufeinanderfolgende Zeilen mit herkunft=standard
 * und session_typ=ruhe.
 *
 * WAS an diesem Slot steht, sagt der Cocktail (Kraftausdauer, Griff, Nacken)
 * — nicht der Maximalkraft-Satz aus 8.2, siehe STRENGTH_SLOT_SPORTS oben.
 */
/** Sieht die 8.2-Tabelle fuer diese Sportart den Maximalkraft-Slot vor? (Rad, Lauf, Triathlon, Ski, MTB) */
export function hatMaximalkraftSlot(sport: Sport): boolean {
  return STRENGTH_SLOT_SPORTS.has(sport);
}

export function hasStrengthSlot(sport: Sport): boolean {
  return STRENGTH_SLOT_SPORTS.has(sport) || sport === "mx";
}

const ZONE_GUIDANCE: Record<Level, string> = {
  elite: "Laktat/Pace/Watt in LIT (Zone 1–2, < LT1); Laktat 2,5–4 mmol in HIT (Zone 4–5)",
  amateur: "HF/Pace in LIT (Zone 1–2); Pace/Power aus Test in HIT (Zone 4–5)",
  einsteiger: "RPE/Talk-Test in LIT (Zone 1–2); RPE 7–8/10 in HIT (Zone 4–5)",
};

// MUSS mit TEST_INTERVALL_WOCHEN (lib/zyklus.ts) uebereinstimmen — dieser Text
// steht in JEDER Nachricht im gecachten Prefix. Liefen beide auseinander,
// stuenden zwei verschiedene Testfrequenzen im selben Kontext, und die im
// Prefix wuerde nie hinterfragt. Elite war "6-8 Wochen", v4 sagt "alle 2
// Zyklen (~8 Wochen)" (Abschnitt 3.2).
const KPI_FREQUENCY: Record<Level, string> = {
  elite: "alle 8 Wochen, gekoppelt an die Deloadwoche (Laktatkurve, VDOT/FTP, VO2max-Proxy)",
  amateur: "alle 4–6 Wochen (Pace/Power @ festem RPE, CTL/TSS-Trend)",
  einsteiger: "alle 4 Wochen (Zeit über feste Distanz @ fixer HF, RPE-Konsistenz)",
};

// --- Abschnitt 1 / 10: Mesozyklus & Makrozyklus -----------------------------

export type MesocycleWeek = 1 | 2 | 3 | 4;

const MESOCYCLE_PHASES: Record<MesocycleWeek, { label: string; focus: string }> = {
  1: { label: "HIT-Block", focus: "70–80 % Volumen, bis 5 HIT-Einheiten — Reizsetzung" },
  2: { label: "LIT", focus: "100 % Volumen, 1 HIT-/Schwelleneinheit — aerobe Basis, Ermüdungsabbau" },
  3: { label: "LIT", focus: "100–110 % Volumen, 1 HIT-/Schwelleneinheit — Volumensteigerung, Ökonomie" },
  4: { label: "LIT+", focus: "100–110 % Volumen, 1 HIT-/Schwelleneinheit — Konsolidierung vor nächstem Block" },
};

/**
 * R-83 (1.3, Punkt 3): fuer Masters ab ~50 oder unter 8 h ist die Blockwoche
 * reduziert. Dieselbe Doppel-Ansage wie bei der Deloadwoche (siehe unten in
 * buildFrameworkContext) waere sonst die Folge: "bis 5 HIT-Einheiten" in der
 * Phasen-Zeile, "hoechstens 3" in der Masters-Zeile darunter — und auf dem
 * Dashboard nur die erste.
 */
const BLOCKWOCHE_MASTERS = {
  label: "HIT-Block",
  focus: "70–80 % Volumen, höchstens 3 Qualitätseinheiten mit 72 h Abstand oder verteiltes Modell — Reizsetzung",
};

/**
 * Laufen, Triathlon, Langlauf, Rad und MTB planen kontinuierlich (lib/grundmodell.ts): keine
 * Blockwoche, der 3:1-Rhythmus regelt nur Umfang, Entlastung und Test. Die Qualitaetsreize jeder
 * Woche kommen aus dem Mindestkatalog nach Wochenstunden (lib/intensitaet.ts, im Kontext unter
 * "Intensitaet").
 */
const MESOCYCLE_KONTINUIERLICH: Record<MesocycleWeek, { label: string; focus: string }> = {
  1: { label: "Aufbau", focus: "100 % Volumen, Qualitätsreize nach Wochenstunden — Schwelle jede Woche, VO2max oder Wettkampftempo im Wechsel" },
  2: { label: "Aufbau", focus: "100–110 % Volumen, Qualitätsreize nach Wochenstunden — Volumensteigerung, Ökonomie" },
  3: { label: "Aufbau", focus: "100–110 % Volumen, Qualitätsreize nach Wochenstunden — Volumensteigerung, Ökonomie" },
  4: { label: "Aufbau+", focus: "100–110 % Volumen, Qualitätsreize nach Wochenstunden — Konsolidierung" },
};

export function mesocyclePhase(
  week: MesocycleWeek,
  level: Level,
  masters: { blockReduziert: boolean } | null | undefined,
  sport: Sport | string | null | undefined,
  /**
   * Rad oder MTB in einer vereinbarten Blockphase (lib/grundmodell.ts blockmodellAm): dann die
   * Phasen des Blockmodells. Fehlt = das Grundmodell der Sportart.
   */
  blockmodell: boolean = false,
) {
  if (level === "einsteiger") {
    return { label: "Lineare Progression", focus: "Kein Block-Zyklus — stetige Steigerung" };
  }
  if (grundmodell(sport) === "kontinuierlich" && !blockmodell) return MESOCYCLE_KONTINUIERLICH[week];
  if (week === 1 && masters?.blockReduziert) return BLOCKWOCHE_MASTERS;
  return MESOCYCLE_PHASES[week];
}

// --- Abschnitt 7 / 15: Taper nach Renn-Priorität ----------------------------

export type TaperPhase = "keiner" | "pre-taper-overload" | "beginn" | "mitte" | "ende";

/**
 * Wird JETZT getapert? "pre-taper-overload" heisst NEIN.
 *
 * Die Phase beschreibt laut Abschnitt 7.2 die letzte AUFBAUWOCHE vor dem
 * Taper — Volumen ggf. leicht erhoeht, Intensitaet normal ("Belastung bewusst
 * hochhalten", siehe die Notiz in computeTaper). Sie ist eine Vorstufe, kein
 * Taper.
 *
 * Es gab dafuer kein Praedikat, und beide Aufrufer haben stattdessen
 * `phase !== "keiner"` geschrieben — mit zwei gegenlaeufigen Fehlern in der
 * wichtigsten Woche der Saison:
 *
 *   1. Das Tages-Gate lief eine Woche zu frueh im Taper-Modus und haette
 *      taeglich "eine Intensitaetsstufe runter" empfohlen — genau umgekehrt
 *      zur Vorgabe des Abschnitts.
 *   2. Der Zustandstext "dein Taper beginnt heute" feuerte am ersten Tag
 *      dieser Woche und danach NIE wieder: wenn der echte Taper sieben Tage
 *      spaeter startete, war "gestern" bereits nicht mehr "keiner".
 *
 * Deshalb ein benanntes Praedikat an EINER Stelle: eine kuenftige neue Phase
 * muss hier eingetragen werden und kann nicht mehr still als Taper gelten.
 */
export function istTaper(phase: TaperPhase): boolean {
  return phase === "beginn" || phase === "mitte" || phase === "ende";
}

/**
 * Wie viele Tage vor einem A-Wettkampf getapert wird.
 *
 * Als Funktion und nicht als Literal, weil lib/saison.ts dieselbe Grenze
 * braucht: ein Saisonblock, der den Taper einen Tag anders ansetzt als
 * computeTaper, waere der naechste Zwei-Wahrheiten-Fall.
 *
 * 7.2 Z.625 ("Tag 10-14"), R-08. Einsteiger tapern kuerzer.
 */
export function taperFensterTage(level: Level): number {
  return level === "einsteiger" ? 7 : 14;
}

export function computeTaper(
  daysUntilRace: number,
  priority: RacePriority,
  level: Level,
): { phase: TaperPhase; note: string } {
  if (priority === "C") {
    return { phase: "keiner", note: "C-Wettkampf — kein gezielter Taper, wird ins Training integriert." };
  }
  if (priority === "B") {
    if (daysUntilRace <= 5 && daysUntilRace >= 0) {
      return {
        phase: "mitte",
        note: "B-Wettkampf — Mini-Taper: Volumen −20–30 %, Frequenz fast normal, Intensität halten.",
      };
    }
    return { phase: "keiner", note: "B-Wettkampf, Taper-Fenster (3–5 Tage) noch nicht erreicht." };
  }
  // A-Wettkampf
  const taperDays = taperFensterTage(level);
  if (daysUntilRace > taperDays && daysUntilRace <= taperDays + 7) {
    return {
      phase: "pre-taper-overload",
      note: "A-Wettkampf naht — letzte Aufbauwoche vor dem Taper, Belastung bewusst hochhalten.",
    };
  }
  if (daysUntilRace <= taperDays && daysUntilRace > taperDays * 0.65) {
    return {
      phase: "beginn",
      note: `A-Wettkampf-Taper hat begonnen (−20–30 % Volumen, Intensität unverändert). Noch ${daysUntilRace} Tage.`,
    };
  }
  if (daysUntilRace <= taperDays * 0.65 && daysUntilRace > 3) {
    return {
      phase: "mitte",
      note: `Taper-Mitte (−40–50 % Volumen, kurze scharfe statt lange Intervalle). Noch ${daysUntilRace} Tage.`,
    };
  }
  if (daysUntilRace <= 3 && daysUntilRace >= 0) {
    return {
      phase: "ende",
      note: `Taper-Ende (−50–60 % Volumen, nur kurze "Opener"-Reize). Noch ${daysUntilRace} Tage bis zum Start!`,
    };
  }
  return { phase: "keiner", note: "Kein A-Wettkampf im Taper-Fenster." };
}

export function nextRace(races: Race[], today: string): Race | undefined {
  return races
    .filter((r) => r.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
}

/** Wie dringend ist eine Taper-Phase? Ausgeschrieben statt einer namenlosen Sortierung. */
const TAPER_DRINGLICHKEIT: Record<TaperPhase, number> = {
  ende: 4,
  mitte: 3,
  beginn: 2,
  "pre-taper-overload": 1,
  keiner: 0,
};

/**
 * Das Rennen, das die Taper-Aussage traegt.
 *
 * ── DER FEHLER, DEN DAS BEHEBT ─────────────────────────────────────────────
 * Bisher hing jede Taper-Rechnung an nextRace(), also am CHRONOLOGISCH
 * naechsten Termin. Liegt ein Testrennen in 3 Tagen und der A-Wettkampf in 12,
 * lieferte computeTaper(3, "C") "kein gezielter Taper" — und der A-Taper wurde
 * NIE gerechnet. Fuer einen Laeufer mit Formtest zehn Tage vor dem Marathon ist
 * das kein Randfall, sondern die uebliche Saisonplanung.
 *
 * Die Folge reichte weiter als der Text: in lib/coach.ts speist dieselbe Phase
 * ueber `zyklusphase` die Trainability-Gewichtung und das Tages-Gate. Ein
 * uebersehener A-Taper verschiebt damit die Steuerung in der wichtigsten Woche
 * der Saison — dort ist die Form laut 16.1 der PRIMAERE Steuerwert, im Aufbau
 * dagegen nur ein Faktor unter mehreren.
 *
 * ── WARUM EINE FUNKTION FUER ALLE PFADE ────────────────────────────────────
 * Es gab vier Stellen mit dieser Auswahl: buildFrameworkContext, raceStatus
 * (Dashboard, /plan, /profil) und eine INLINE DUPLIZIERTE Kopie in
 * lib/coach.ts. Sie einzeln zu reparieren haette den naechsten
 * Zwei-Wahrheiten-Fall erzeugt — der Coach saegt "A-Taper laeuft", das
 * Dashboard zeigt "kein Taper".
 *
 * Gewaehlt wird der Termin mit der DRINGENDSTEN Taper-Phase; bei Gleichstand
 * der chronologisch naechste. Damit bleibt das bisherige Verhalten ueberall
 * dort unveraendert, wo es nur einen taper-relevanten Termin gibt.
 */
export function taperAnkerRennen(races: Race[], level: Level, today: string): Race | undefined {
  // R-85: ein Wochenrennen einer MX-Serie traegt keinen Taper — die Wochenschablone
  // bereitet es vor (lib/rennserie.ts); nur der Auftakt hat einen (Preseason, 16.4.11
  // Punkt 3). Hier, an der EINEN Stelle, durch die jede Taper-Rechnung laeuft (Kontext,
  // Pruefung, Kraft, RED-S, Dashboard); der Marker selbst kommt aus getRaces nur auf Wunsch.
  const kuenftig = races
    .filter((r) => r.date >= today && r.kind !== "trainingslager" && r.kind !== "rennserie" && !r.rennserie)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (kuenftig.length === 0) return undefined;

  let bester = kuenftig[0];
  let besteStufe = TAPER_DRINGLICHKEIT[computeTaper(daysBetween(today, bester.date), bester.priority, level).phase];
  for (const r of kuenftig.slice(1)) {
    const stufe = TAPER_DRINGLICHKEIT[computeTaper(daysBetween(today, r.date), r.priority, level).phase];
    if (stufe > besteStufe) {
      bester = r;
      besteStufe = stufe;
    }
  }
  return bester;
}

export function daysBetween(fromIso: string, toIso: string): number {
  const from = new Date(fromIso + "T00:00:00");
  const to = new Date(toIso + "T00:00:00");
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
}

export function raceStatus(race: Race, level: Level, today: string) {
  const days = daysBetween(today, race.date);
  return { days, taper: computeTaper(days, race.priority, level) };
}

// --- Zusammensetzung für den Coach-Kontext ----------------------------------

// currentPhase kommt vom AUFRUFER (lib/plan.ts resolveCurrentPhase) statt aus
// einer eigenen Rechnung: dieser Block behauptete sonst dauerhaft "Aktuelle
// Mesozyklus-Woche 1/4: HIT-Block" (die Spalte mesocycle_week wird nirgends
// fortgeschrieben) und widersprach damit im selben Kontext der Phase, die der
// Coach selbst geplant und die die App anzeigt. Zwei Wahrheiten im selben
// Prompt - genau die Sorte Widerspruch, an der Trainingsempfehlungen kippen.
export function buildFrameworkContext(
  sport: Sport,
  level: Level,
  currentPhase: { label: string; focus: string } | null,
  races: Race[],
  today: string,
  /**
   * Wo im Makrozyklus der Athlet steht und ob gerade ein Trainingslager laeuft
   * (lib/zyklus.ts). Optional, damit die vielen bestehenden Aufrufer nicht
   * alle gleichzeitig umgestellt werden mussten — fehlt der Wert, verhaelt
   * sich der Block wie bisher.
   */
  makro?: {
    zyklus: MakroZyklusLage | null;
    lager: MakroLagerLage | null;
    test?: MakroTestLage | null;
    /**
     * Eine laufende Fundamentphase (lib/fundament.ts): ihre Steuerung geht dem Katalog nach
     * Wochenstunden und dem Cocktail des Levels vor. `schwelleJeWoche` 1 im Wiedereinstieg,
     * null bei Einsteigern. Fehlt = keine Phase.
     */
    fundament?: { schwelleJeWoche: number | null } | null;
    /**
     * Rad oder MTB in einer vereinbarten Blockphase (lib/grundmodell.ts): `blockmodell` heisst,
     * diese Woche plant im Blockmodell; `blockOption` ist die Phase selbst (Beginn, Ende, Grund)
     * fuer die Zeile im Block, auch wenn sie erst kommt. Fehlt = das Grundmodell der Sportart.
     */
    blockmodell?: boolean;
    blockOption?: BlockOption | null;
    /**
     * Die gelernte Erholungsfaehigkeit ist langsam (lib/erholungsfaehigkeit.ts): dann dieselbe
     * Obergrenze wie ab 45 — hoechstens 2 harte Tage. Fehlt = nicht bekannt.
     */
    erholungLangsam?: boolean;
    /** Kommt seine Tritt- bzw. Schrittfrequenz an (lib/messbar.ts kadenzLage, R-150)? Fehlt = das Zielband wie im Dokument. */
    kadenz?: KadenzLage;
  },
  /**
   * Wochenvolumen in Stunden (athlete_profiles.weekly_goal_hours).
   *
   * Fuer R-51: die 80/20-Verteilung ist volumenabhaengig. Optional, damit
   * die bestehenden Aufrufer nicht alle gleichzeitig umgestellt werden
   * mussten — fehlt der Wert, bleibt es beim klassischen Richtwert und der
   * Coach wird aufgefordert, nach den Wochenstunden zu fragen.
   */
  wochenstunden?: number | null,
  /**
   * R-66 / 8.5: die Kraftphase aus der Makrozyklus-Position, vom Aufrufer
   * gerechnet (lib/kraftphase.ts) — er kennt Mitgliedsdauer, Wiedereinstieg
   * und die Wettkampfdichte. Optional: ohne den Wert bleibt der bisherige
   * Ein-Satz-Kraftblock stehen.
   */
  kraft?: { lage: KraftLage; alter: number | null } | null,
  /**
   * R-83 / 1.3: der Masters-Rahmen (lib/masters.ts), vom Aufrufer gerechnet —
   * er kennt Alter, Sportart, Wochenvolumen und, bei der Planung, die
   * vergangenen Planzeilen fuer den Stand des VO2max-Reizes. null heisst
   * "R-83 gilt nicht" (unter 45, MX, Fussball) und kostet keine Zeile.
   */
  masters?: { rahmen: MastersRahmen; stand?: Vo2maxStand | null; block?: Vo2maxBlock | null; anzeichen?: readonly string[] } | null,
  /**
   * Sperrt eine gemeldete Beschwerde den Test der Hauptsportart? Der Grund als halber Satz
   * (lib/beschwerden.ts testSperreDerHauptsportart), sonst null. Dann steht statt «TEST
   * FAELLIG … PFLICHT» der Satz, dass er ausgesetzt ist. Bis zum Pruefer vom 16.11.2026
   * stand der Pflicht-Test die ganze Testwoche neben «PAUSE für Laufen» im Kontext.
   */
  beschwerdeTestSperre?: string | null,
  /**
   * VO2max-Erhalt fuer alle mit Ausdauerkern OHNE Masters-Rahmen (lib/masters.ts vo2maxSatz, seit
   * dem 16.11.2026). Bei Masters steht derselbe Teil in der Masters-Zeile; dann wird das hier
   * nicht gelesen. null heisst "gilt nicht" (Einsteiger, Fundamentphase, ohne Ausdauerkern).
   */
  vo2max?: { stand?: Vo2maxStand | null; block?: Vo2maxBlock | null; anzeichen?: readonly string[] } | null,
): string {
  const cocktail = getCocktail(sport, level);
  const phase = currentPhase ?? mesocyclePhase(1, level, masters?.rahmen, sport, makro?.blockmodell === true);
  // Nicht-Informationen bewusst weglassen: dieser Block geht bei JEDER
  // Nachricht mit, und "kein Kraft-Slot noetig" / "kein Wettkampf hinterlegt"
  // sagen dem Coach nichts, was er nicht auch am Fehlen erkennt.
  // R-66 / R-68 (8.5, 8.7): Phase, Erhaltungsdosis, Verletzungsschutz und
  // Nordic Hamstring — an EINER Stelle gerechnet (lib/kraftphase.ts). Der
  // fruehere Ein-Satz-Block bleibt der Rueckfall, wenn der Aufrufer keine
  // Kraftlage mitgibt.
  const strengthNote = kraft
    ? (() => {
        const s = kraftSatz({ sport, level, lage: kraft.lage, maximalkraftSlot: STRENGTH_SLOT_SPORTS.has(sport), alter: kraft.alter });
        return s ? s + "\n" : "";
      })()
    : STRENGTH_SLOT_SPORTS.has(sport)
      ? level === "einsteiger"
        ? "Kraft: 1-2×/Woche Eigengewicht/GPP, Qualitaet vor Last, ganzjaehrig.\n"
        : "Kraft: 2×/Woche Maximalkraft (3-6 Wdh., Grunduebungen), nicht direkt vor HIT.\n"
      : "";

  // NICHT nextRace(): das ist der chronologisch naechste Termin, und ein
  // Testrennen drei Tage vor dem Marathon haette den A-Taper verdeckt. Siehe
  // taperAnkerRennen. Der naehere Termin bleibt ueber die Wettkampfliste im
  // Athletenkontext sichtbar (lib/coach.ts, raceListKompakt).
  const race = taperAnkerRennen(races, level, today);
  let raceBlock = "";
  // 16.3: liegt der Athlet gerade im Re-Akklimatisationsfenster, sind Tests
  // (3.2) und B-Wettkaempfe (10.2) gesperrt. Hier deklariert statt im
  // if-Block, weil der Testwochen-Text weiter unten entsteht — sonst haette
  // die Sperre zwar im Kontext gestanden, der Testbefehl aber trotzdem
  // daneben, und das Modell haette zwei widersprechende Ansagen gelesen.
  let testsGesperrt = false;
  let sperrGrund = "";
  if (race) {
    const days = daysBetween(today, race.date);
    const taper = computeTaper(days, race.priority, level);
    // 16.4: bei MX ERSETZT das Sharpening den Taper-Satz. computeTaper selbst
    // bleibt unangetastet — seine Phase wird weiter fuer die Zyklusphase und
    // die Trainability-Gewichtung gebraucht, und "am Renntag frisch sein" gilt
    // auch hier. Getauscht wird nur der Satz, den das Modell liest.
    const sharpening = mxSharpening({
      sport,
      raceSport: race.sport,
      priority: race.priority,
      kind: race.kind,
      daysUntilRace: days,
      level,
    });
    // 16.3: Hoehe/Hitze ERGAENZT den Taper-Satz um die Phase der
    // Vorbereitung — inklusive der Sperre fuer Tests und B-Wettkaempfe im
    // Re-Akklimatisationsfenster.
    const vorbereitung = vorbereitungsLage({ typ: race.vorbereitung, daysUntilRace: days, level });
    if (vorbereitung?.testsGesperrt) {
      testsGesperrt = true;
      sperrGrund = vorbereitung.phase === "reakklimatisation" ? "Re-Akklimatisation" : "Vorbereitungsblock";
    }
    // 16.4: die Wochenstruktur der MX-Vorbereitung (Rad-Grundlage -> 1:2
    // alternierend -> Technik haeufiger). Ausserhalb des Sharpening-Fensters,
    // dort sagt der Sharpening-Satz bereits alles.
    const mxWoche = mxWochenprofil({
      sport,
      raceSport: race.sport,
      priority: race.priority,
      kind: race.kind,
      daysUntilRace: days,
      level,
    });
    // 16.5 (R-62/R-63/R-64): die Hyrox-Vorbereitung aus dem Rennabstand —
    // Compromised-Progression, Roxzone-Ziel, Kraft-Block, Renntaktik-Fenster.
    // Wie mxWochenprofil ueber die Sportart des RENNENS.
    const hyrox = hyroxLage({ sport, raceSport: race.sport, kind: race.kind, daysUntilRace: days, level });
    raceBlock =
      `\nWettkampf: ${race.name} (${race.date}, Prio ${race.priority}, in ${days} Tagen). ` +
      `${sharpening ?? taper.note}` +
      (mxWoche && mxWoche.typ !== "sharpening" ? `\n${mxWoche.text}` : "") +
      (hyrox ? `\n${renderHyroxLage(hyrox)}` : "") +
      (vorbereitung ? `\n${vorbereitung.text}` : "");
  }

  // Abschnitt 1 + 3.2: die Test- und Deload-Woche. Sie stand bisher NUR als
  // Prosa im Dokument und fand deshalb nie statt — niemand zaehlte die Zyklen
  // mit. Jetzt gerechnet, und der Test ist laut 3.2 ausdruecklich Pflicht,
  // keine Empfehlung.
  const teile: string[] = [];
  if (makro?.zyklus) {
    const z = makro.zyklus;
    // ── DELOAD UND TEST SIND ZWEI DINGE (v4, Abschnitt 3.2) ──────────────
    //
    // Bis v3 standen Volumenkuerzung und Testbefehl in EINEM Satz, und beides
    // haing an derselben 12-Wochen-Position. v4 korrigiert das ausdruecklich:
    // nur der Laktat-Stufentest (Elite) braucht die Entlastung davor; der
    // 20-30-Minuten-Feldtest des Amateurs wird mitten im Zyklus eingeschoben
    // und "erfordert keine vorgezogene Deload-Woche".
    if (z.testwoche) {
      teile.push(
        `DELOADWOCHE (Zyklus ${z.zyklus} ist zu Ende). Volumen um 30-35 % senken (also auf 65-70 %), ` +
          `Intensitaet nur kurz antippen. Laufanteil staerker kuerzen als Rad/Rudern/Schwimmen (15.4).`,
      );
    } else if (z.wochenBisTestwoche <= 1) {
      teile.push(`Naechste Woche ist Deloadwoche — diese Woche nicht mehr zusaetzlich aufbauen.`);
    }

    if (makro.test?.faellig && beschwerdeTestSperre) {
      teile.push(
        `Der faellige Test wird AUSGESETZT: ${beschwerdeTestSperre}. Plane und nenne ihn nicht, ` +
          `bis die Beschwerde abgeschlossen ist und eine Woche mit Intensitaet dahinter liegt.`,
      );
    } else if (makro.test?.faellig && testsGesperrt) {
      // Ein Test in diesem Fenster wuerde ein Ergebnis liefern, das niemand
      // verwenden darf — schlechter als kein Test, weil die Zonen danach
      // falsch stuenden.
      teile.push(
        `Der faellige Test wird AUSGESETZT (16.3, ${sperrGrund}): die Anpassung ist noch nicht abgeschlossen, ` +
          `das Ergebnis waere nicht aussagekraeftig. Test nachholen, sobald das Fenster vorbei ist.`,
      );
    } else if (makro.test?.faellig) {
      teile.push(
        `TEST FAELLIG (${makro.test.art}). Plane ihn als PFLICHT-Einheit ein, nicht als Vorschlag: ${testBefehl(sport, level)} ` +
          (makro.test.mitDeload
            ? `Er liegt in der Deloadwoche — die Entlastung davor gehoert dazu. `
            : `Er ERSETZT an diesem Tag die regulaere Einheit. Das Wochenvolumen bleibt unveraendert — KEINE vorgezogene Deloadwoche, keine Kuerzung. `) +
          `Danach die Zonen aus dem Ergebnis neu setzen (update_performance_settings) und ab der Folgewoche damit arbeiten.`,
      );
    }
  }
  if (makro?.lager) {
    const l = makro.lager;
    if (l.aktiv) {
      teile.push(
        `TRAININGSLAGER "${l.name}", Tag ${l.tagImLager} von ${l.tageGesamt}. Volumen darf 30-50 % ueber dem Vor-Lager-Niveau liegen, ` +
          `AM/PM-Doppeleinheiten sind hier vertretbar. ABER: die Ueberwachung wird ENGER, nicht lockerer — hier ist das Overreaching-Risiko am hoechsten, ` +
          `und der Energiebedarf steigt spuerbar (Ernaehrung aktiv ansprechen, nicht die Standardwerte weiterfuehren).`,
      );
    } else if (l.abklingwoche) {
      teile.push(
        `ABKLINGWOCHE nach dem Trainingslager: KEINE sofortige Rueckkehr zum alten Volumen. Diese Woche reduziert (wie ein leichter Taper), ` +
          `damit die kumulierte Ermuedung verarbeitet wird, erst danach zurueck in den 3:1-Rhythmus.`,
      );
    } else if (l.kommend) {
      teile.push(`Trainingslager "${l.kommend.name}" ab ${l.kommend.von} bis ${l.kommend.bis} — den Aufbau darauf ausrichten.`);
    }
  }
  // Die Blockphase von Rad und MTB (lib/grundmodell.ts): eine Option, die der Athlet vereinbart
  // hat, mit Ende. Ihre Zeile steht auch, solange sie erst kommt, damit der Coach den Aufbau
  // darauf ausrichtet und nicht vergisst, dass sie endet.
  if (makro?.blockOption && BLOCK_OPTION_SPORTARTEN.has(sport)) {
    const b = makro.blockOption;
    const zeitraum = `${b.ab ? `ab ${b.ab} ` : ""}bis ${b.bis}${b.grund ? ` (${b.grund})` : ""}`;
    const blockwoche = masters?.rahmen.blockReduziert
      ? "die Blockwoche in der reduzierten Fassung: hoechstens 3 Qualitaetseinheiten mit 72 h Abstand oder verteilt"
      : "die Blockwoche mit bis zu 5 harten Einheiten bei 70-80 % Volumen, auch an Folgetagen";
    teile.push(
      `BLOCKPHASE vereinbart ${zeitraum}${makro.blockmodell ? " — diese Woche gehoert dazu" : " — sie hat noch nicht begonnen"}. ` +
        `In ihren Wochen plant das Rad im Blockmodell des 3:1-Zyklus: ${blockwoche}, in den drei Wochen danach Grundlage mit einer harten Einheit. ` +
        `Der Katalog nach Wochenstunden ruht in dieser Zeit. Nach dem Ende wieder jede Woche Qualitaetsreize nach Wochenstunden. ` +
        `Verlaengern, verkuerzen oder aufheben nur, wenn der Athlet es sagt (update_athlete_settings, Wochenregel block).`,
    );
  }
  const makroBlock = teile.length > 0 ? `\n${teile.join("\n")}` : "";

  // 2.1: Trittfrequenz gehoert zur Zonen-Vorgabe, nicht nur Puls/Pace/Watt.
  // Eine niedrige Kadenz bei gleicher Leistung verlagert die Belastung auf die
  // Muskulatur statt auf das Herz-Kreislauf-System — in Z1/Z2 also genau das
  // Gegenteil des Trainingsziels. Nur fuer die Sportarten, fuer die das
  // Dokument einen Zielbereich nennt. Und als Zahl nur, wenn sie bei ihm ankommt (R-150).
  const kadenzNote =
    sport === "radsport" || sport === "mtb"
      ? `Kadenz Z1/Z2: ${makro?.kadenz?.rad === false ? `seine Trittfrequenz kommt nicht an, also keine Zahl, sondern das Gefuehl «${KADENZ_GEFUEHL.rad}»` : "85-95 U/min"} — niedriger belastet die Muskulatur statt das Herz-Kreislauf-System.\n`
      : sport === "laufsport" || sport === "triathlon"
        ? `Kadenz Z1/Z2: ${makro?.kadenz?.lauf === false ? `seine Schrittfrequenz kommt nicht an, also keine Zahl, sondern das Gefuehl «${KADENZ_GEFUEHL.lauf}»` : "170-180 Schritte/min gesamt"} — kuerzerer Bodenkontakt, weniger Stossbelastung.\n`
        : "";

  const evidenceNote = SPORTS.find((s) => s.id === sport)?.evidenceNote;

  // Abschnitt 2, Sportart-Ausnahme MX (Fassung v5): "Dieses Zonenmodell gilt
  // NICHT fuer MX-Streckenzeit — dort existiert praktisch kein Z1/Z2."
  //
  // Ohne diesen Satz liest der MX-Athlet dieselbe Zonen-Vorgabe wie ein
  // Laeufer, und das Modell erzeugt daraus die "submaximale MX-Einheit", die
  // 16.4.1 ausdruecklich als Fehlerfall benennt. Fuer die Rad-Grundlage
  // desselben Athleten gilt das Modell dagegen normal — deshalb steht das im
  // selben Satz.
  const mxZonenNote =
    sport === "mx"
      ? "\nZonen-AUSNAHME MX: fuer die Streckenzeit gilt das Zonenmodell NICHT — MX erzwingt Z3-Z4+ oder kurze Vollgas-Abschnitte, ein 'lockeres' MX gibt es nicht (16.4.1). Muss reduziert werden: erst die INTENSITAETSANTEILE der Rad-/Lauf-Ergaenzung streichen (eine geplante Rad-Schwelleneinheit, R-42), dann Motos kuerzen, dann den Tag aussetzen (R-47). Die lockere Grundlage und die Athletiktage bleiben dabei stehen — sie sind R-10/R-11-geschuetzt, auch beim MX-Athleten. Fuer die Rad-Grundlage gilt das Zonenmodell normal.\nZWISCHENTAGE (R-53): die Tage zwischen den MX-Tagen sind KEINE automatischen Ruhetage. Sie tragen standardmaessig Rad-/Lauf-Grundlage in Z1/Z2 und Athletik nach dem Wochenskelett, dazu EIN echter Ruhetag pro Woche. Gekuerzt werden sie nur bei mehrheitlich auffaelligen Erholungssignalen (5.2 — nicht bei einem Einzelsignal), formalem Deload (R-02/R-05), NFOR (R-16) oder Krankheit/Verletzung (R-07).\nKONTINGENT (16.4.4): stabile 2-3 MX-Einheiten pro Woche SIND seine Qualitaetsreize und belegen die harten Slots planmaessig — das ist sein Normalzustand, kein Ueberlastungssignal. \"Kontingent belegt\" heisst deshalb: keine ZUSAETZLICHE Schwelleneinheit auf dem Rad. Es heisst NICHT, die uebrigen Tage zu streichen.\nMX hat VORRANG (R-42): steht eine intensive Fahrtechnikeinheit an, geht das Rad in derselben Woche auf LIT/Erhaltung — nie umgekehrt, auch wenn er radlich unterfordert waere. Das Rad ist Ergaenzung, MX die Zielsportart.\nMX-Tag: als Moto-Serie planen, 3-4x 15-30 Min mit Pausen — nicht als einen Zeitblock (R-48). Belastung ueber RPE x Dauer, nicht ueber Zonen; Rennen +25 % (R-49). RPE ist bei MX gleichrangig mit dem Puls, keine Rueckfalloption (R-44).\n" + mxBibliothekBlock() + "\n" + MX_GUARDRAILS
      : "";

  // R-51 (1.1): die Verteilung haengt am Wochenvolumen, und gesteuert wird
  // ueber die ANZAHL der Qualitaetsreize — nicht ueber den Prozentsatz.
  // Hier stand eine feste 80/20-Zeile, die das Dokument ausdruecklich als
  // Sonderfall fuer >8-10 h einordnet; ein Athlet mit 4 h bekam sie trotzdem.
  const iv = intensitaetsverteilung(wochenstunden, level, sport, {
    hartTageMax: masters || makro?.erholungLangsam ? HARTE_TAGE_MAX : undefined,
    deckelGrund: !masters && makro?.erholungLangsam ? "Bei langsamer Erholung" : undefined,
    blockmodell: makro?.blockmodell === true,
  });
  // 1.3, "Klarstellung zur Qualitaets-Zusammensetzung (gilt fuer alle)": der
  // Qualitaetsanteil ist nicht Vollgas, er verteilt sich ueber die
  // R-52-Formate, also auch Sub-Schwellen-/Sweet-Spot-Arbeit. "Grauzone
  // minimieren" meint unstrukturiertes Dahinfahren, nicht geplante
  // Sub-Schwellen-Intervalle. Der fruehere Satz ("Zone 3 ermuedet wie hart,
  // ohne den Reiz") liess sich als Verbot genau dieser Intervalle lesen.
  const grauzone =
    "Unstrukturiertes Dahinfahren in Zone 3 ermuedet wie hart, ohne den Reiz — geplante Sub-Schwellen-/Sweet-Spot-Intervalle (90-95 % LT2) zaehlen dagegen zum Qualitaetsanteil, und der ist nicht Vollgas (1.3).";
  // In der Fundamentphase gilt ihr eigener Auftrag (Block "Fundamentphase"), nicht der Katalog
  // nach Wochenstunden: sonst stand hier "2-3 Reize mit VO2max", im Wochenvertrag "genau eine
  // Schwelleneinheit" (Pruefer-Befund 16.11.2026).
  const fundamentLaeuft = makro?.fundament != null;
  const fundamentIntensitaet =
    makro?.fundament?.schwelleJeWoche != null
      ? `Intensitaet: Fundamentphase — genau ${makro.fundament.schwelleJeWoche} Schwelleneinheit je Woche, nichts ueber der Schwelle (Block "Fundamentphase"). Die Zahl nach Wochenstunden gilt erst nach ihrem Ende.`
      : `Intensitaet: Fundamentphase der Einsteiger — lockere Einheiten mit Steigerungen, alle zwei bis drei Wochen ein Tempo (Block "Fundamentphase"). Die Zahl nach Wochenstunden gilt erst nach ihrem Ende.`;
  const intensitaetsZeile = fundamentLaeuft
    ? fundamentIntensitaet
    : iv.gilt
    ? `Intensitaet: ${iv.begruendung} ${grauzone}`
    : `Intensitaet: ~80 % Zone 1-2, 20 % Zone 4-5. ${grauzone} ${iv.begruendung}`;
  const mastersZeile = masters ? `\n${mastersSatz(masters.rahmen, masters.stand, { block: masters.block, anzeichen: masters.anzeichen })}` : "";
  const vo2maxZeile = !masters && vo2max ? `\n${vo2maxSatz(vo2max.stand, { block: vo2max.block, anzeichen: vo2max.anzeichen })}` : "";

  // ── IN DER DELOADWOCHE NUR EINE VOLUMENVORGABE ──────────────────────────
  //
  // Der Block enthielt beides gleichzeitig: "Phase: HIT-Block, 70–80 %
  // Volumen, bis 5 HIT-Einheiten — Reizsetzung" und wenige Zeilen darunter
  // "DELOADWOCHE. Volumen um 30-35 % senken (also auf 65-70 %)". Zwei
  // widersprechende Ansagen im selben Prompt, und das Modell musste raten.
  //
  // Grund ist die dokumentierte Divergenz zweier Zaehler: die Phasen-Rotation
  // (mesocyclePhase, 4er-Rhythmus ab Anmeldedatum) und die Zyklus-Lage
  // (zyklusLage, zaehlt Zyklen bis zur Testwoche) treffen sich nicht. Die
  // Zaehler anzugleichen wuerde Deload- und Testtermine lebender Konten
  // verschieben — der Kommentar in lib/zyklus.ts begruendet, warum das
  // ausdruecklich nicht getan wird.
  //
  // Also nicht die Zaehler, sondern die Ausgabe: in der Deloadwoche gewinnt
  // die Deload-Ansage, und die Phasen-Zeile nennt nur noch ihr Label ohne
  // Volumen- und HIT-Staffelung.
  const inDeload = makro?.zyklus?.testwoche === true;
  const phasenZeile = inDeload ? phase.label : `${phase.label}, ${phase.focus}`;

  return `## Framework
${sportLabel(sport)}/${levelLabel(level)}${evidenceNote ? ` (${evidenceNote})` : ""} — Phase: ${phasenZeile}
Zonen: ${ZONE_GUIDANCE[level]}${mxZonenNote}
Cocktail: LIT ${cocktail.lit} | HIT ${fundamentLaeuft ? "in der Fundamentphase nach ihrem Block" : makro?.blockmodell === true && BLOCK_OPTION_SPORTARTEN.has(sport) ? BLOCKPHASE_HIT : cocktail.hit} | KPI ${cocktail.kpi} (Test: ${KPI_FREQUENCY[level]})
${strengthNote}${intensitaetsZeile}${mastersZeile}${vo2maxZeile}
${kadenzNote}
Progression: max. +10 % Umfang/Woche, nie Umfang und Intensitaet zugleich; Intensitaet UEBER die Zahl im Wochenvertrag hinaus erst erhoehen, wenn der Zielumfang 2 Zyklen stabil vertragen wurde. Die Qualitaetsreize des Wochenvertrags selbst gehoeren zu jeder Woche — sie warten nicht auf den Zielumfang.${raceBlock}${makroBlock}`;
}
