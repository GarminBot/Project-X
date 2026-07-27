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
};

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
    evidenceNote: "Sportartspezifische Evidenz am dünnsten — eher Erfahrungswerte als Studienlage.",
  },
  { id: "ski", label: "Skifahren (Langlauf)" },
];

export const LEVELS: { id: Level; label: string; description: string }[] = [
  {
    id: "einsteiger",
    label: "Einsteiger",
    description: "Kein Block-Zyklus — lineare Progression, RPE-/Talk-Test-gesteuert.",
  },
  {
    id: "amateur",
    label: "Amateur",
    description: "Berufstätig, trainingserfahren — 3:1-Blockmodell mit Pace/Power-Steuerung.",
  },
  {
    id: "elite",
    label: "Elite / Leistungssportler",
    description: "Volles 3:1-Blockmodell, Double-Threshold-Format, Laktatsteuerung.",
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
      lit: "Lange Zone-2-Rides + 1× Schwelleneinheit/Woche",
      hit: "4–5× Schwelle/VO2max (z. B. 4×8 Min FTP)",
      kpi: "FTP-Test",
    },
    amateur: {
      lit: "1 langer Ride + Pendel-Zone2 + 1× Tempo/Woche",
      hit: "2× Intervall-Session (verlängertes Wochenende)",
      kpi: "Pace/Power @ RPE",
    },
    einsteiger: {
      lit: "Reine Zone-1/2-Gewöhnung, 1 moderate Tempo-Einheit alle 2–3 Wochen",
      hit: "Kein Block — stattdessen langsame lineare Steigerung",
      kpi: "Feldtest 20 Min @ RPE 6",
    },
  },
  mtb: {
    elite: { lit: "Gelände-Grundlage + Technik", hit: "Anstiegsintervalle, Kraftausdauer", kpi: "Segment-Zeiten" },
    amateur: { lit: "1 lange Fahrt, Technikfokus", hit: "1 Intervall-/Anstiegseinheit", kpi: "Standardstrecke-Zeit" },
    einsteiger: {
      lit: "Balance/Technik in Zone 1–2",
      hit: "Keine echten HIT-Blöcke — stattdessen Techniksteigerung",
      kpi: "Technik-Checkliste",
    },
  },
  laufsport: {
    elite: {
      lit: "Hohes Volumen, Double-Threshold-Vorbereitung",
      hit: "Double-Threshold-Tage (Bakken)",
      kpi: "VDOT, LT2-Pace",
    },
    amateur: { lit: "80/20-Grundlage", hit: "1× Schwelleneinheit statt Double", kpi: "VDOT-Feldtest" },
    einsteiger: {
      lit: "Maffetone/MAF (HF-gesteuert)",
      hit: "1 sanfte Tempo-Steigerung, kein LT2-Training",
      kpi: "5-km-Zeit @ fixer HF",
    },
  },
  triathlon: {
    elite: {
      lit: "Hohe Stundenzahl über 3 Disziplinen",
      hit: "Double-Threshold verteilt (Bu-Modell)",
      kpi: "Laktat/HRV pro Disziplin",
    },
    amateur: {
      lit: "Grundlage je Disziplin, 1 Brick",
      hit: "3 Schwellensessions verteilt (nicht doppelt/Tag)",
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
    elite: { lit: "80/20-Basis", hit: "Double-Threshold-Blöcke saisonal", kpi: "Laktatkurve" },
    amateur: { lit: "1 lange Zone-1/2-Einheit", hit: "1 Schwelleneinheit", kpi: "Pace @ RPE" },
    einsteiger: {
      lit: "MAF/RPE-Basis, Technikfokus",
      hit: "Leichte Tempo-Steigerung",
      kpi: "Technik + Zeit über Strecke",
    },
  },
};

// Sportarten mit Standard-Kraft-Slot laut Abschnitt 8.2 (Ausdauersportarten).
const STRENGTH_SLOT_SPORTS = new Set<Sport>(["radsport", "laufsport", "triathlon", "mtb", "ski"]);

// sport/level kommen aus der DB als freie Textspalten. Alle Schreibpfade
// (Profil-Formular, update_athlete_settings-Tool) validieren zwar gegen
// SPORTS/LEVELS, aber ein einziger unerwarteter Wert (Altbestand, manuelle
// DB-Korrektur) liess bisher JEDE Seite mit einem 500 abstürzen, weil hier
// undefined[level] zugegriffen wurde. Lieber ein generischer Cocktail plus
// Log-Eintrag als eine tote App.
export function getCocktail(sport: Sport, level: Level): Cocktail {
  const bySport = COCKTAILS[sport] ?? COCKTAILS.laufsport;
  const cocktail = bySport[level];
  if (!cocktail) {
    console.warn(`getCocktail: unbekannte Kombination sport="${sport}" level="${level}" — Fallback auf einsteiger.`);
    return bySport.einsteiger;
  }
  return cocktail;
}

export function hasStrengthSlot(sport: Sport): boolean {
  return STRENGTH_SLOT_SPORTS.has(sport);
}

const ZONE_GUIDANCE: Record<Level, string> = {
  elite: "Laktat/Pace/Watt in LIT (Zone 1–2, < LT1); Laktat 2,5–4 mmol in HIT (Zone 4–5)",
  amateur: "HF/Pace in LIT (Zone 1–2); Pace/Power aus Test in HIT (Zone 4–5)",
  einsteiger: "RPE/Talk-Test in LIT (Zone 1–2); RPE 7–8/10 in HIT (Zone 4–5)",
};

const KPI_FREQUENCY: Record<Level, string> = {
  elite: "alle 6–8 Wochen (Laktatkurve, VDOT/FTP, VO2max-Proxy)",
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

export function mesocyclePhase(week: MesocycleWeek, level: Level) {
  if (level === "einsteiger") {
    return { label: "Lineare Progression", focus: "Kein Block-Zyklus — stetige Steigerung nach Abschnitt 3" };
  }
  return MESOCYCLE_PHASES[week];
}

// --- Abschnitt 7 / 15: Taper nach Renn-Priorität ----------------------------

export type TaperPhase = "keiner" | "pre-taper-overload" | "beginn" | "mitte" | "ende";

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
  const taperDays = level === "einsteiger" ? 7 : 14;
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
): string {
  const cocktail = getCocktail(sport, level);
  const phase = currentPhase ?? mesocyclePhase(1, level);
  const strengthNote = STRENGTH_SLOT_SPORTS.has(sport)
    ? level === "einsteiger"
      ? "Kraft-Slot: 1–2×/Woche Eigengewicht/GPP, Bewegungsqualität vor Last, ganzjährig unabhängig vom Zyklus."
      : "Kraft-Slot: 2×/Woche Maximalkraft (3–6 Wdh., Grundübungen), nicht unmittelbar vor der HIT-Einheit."
    : "Kein spezieller Ausdauer-Kraft-Slot nötig — Kraft ist hier ohnehin Kernbestandteil oder nicht primär relevant.";

  const race = nextRace(races, today);
  let raceBlock = "Kein Wettkampf im Kalender hinterlegt.";
  if (race) {
    const days = daysBetween(today, race.date);
    const taper = computeTaper(days, race.priority, level);
    raceBlock = `Nächster Wettkampf: ${race.name} (${race.date}, Priorität ${race.priority}, in ${days} Tagen). ${taper.note}`;
  }

  const evidenceNote = SPORTS.find((s) => s.id === sport)?.evidenceNote;

  return `## Trainings-Wissenschafts-Framework (Basis für alle Trainingsempfehlungen)
Sportart: ${sportLabel(sport)}${evidenceNote ? ` — Hinweis: ${evidenceNote}` : ""}
Level: ${levelLabel(level)}
Zonensteuerung: ${ZONE_GUIDANCE[level]}
KPI-Test-Rhythmus: ${KPI_FREQUENCY[level]}

Aktuelle Trainingsphase: ${phase.label} — ${phase.focus}
Sport-Cocktail für ${sportLabel(sport)}/${levelLabel(level)}: LIT = ${cocktail.lit}; HIT = ${cocktail.hit}; primärer KPI = ${cocktail.kpi}
${strengthNote}

Intensitaetsverteilung: rund 80 % der Trainingszeit klar LOCKER (Zone 1-2, unterhalb der ersten Schwelle), rund 20 % klar HART (Zone 4-5). Die Grauzone dazwischen (Zone 3, "zu schnell fuer locker, zu langsam fuer hart") ist der haeufigste Fehler im Ausdauertraining: sie ermuedet wie eine harte Einheit, ohne deren Reiz zu setzen. Gilt fuer alle Ausdauer-Sportarten, nicht nur Laufen.

Progression und Deload: Umfang hoechstens um rund 10 % pro Woche steigern, und nie Umfang und Intensitaet in derselben Woche gleichzeitig. Nach 3 aufbauenden Wochen folgt eine Entlastungswoche mit rund 60-70 % des Umfangs bei erhaltener Intensitaet (kurze, scharfe Reize bleiben, das Volumen faellt). Diese Entlastung ist Teil des Trainings, kein Rueckschritt - sie ist der Zeitpunkt, an dem die Anpassung tatsaechlich stattfindet.

${raceBlock}

Adaptive Steuerung (HRV-/Ruhepuls-Schwellen, Overreaching, automatische Volumenreduktion): steht als eigener, verbindlicher Block im System-Teil — siehe lib/coach.ts coachSystemBlocks(). Bewusst dorthin verschoben, weil er für jeden Nutzer wortgleich ist und im Athletenkontext bei jeder Nachricht neu bezahlt wurde.

Sicherheits-Screening: RED-S/Energieverfügbarkeit, Hydration/Elektrolyte und Overreaching/Übertrainingssyndrom sind eigenständige Themen — schlag sie bei Bedarf mit consult_framework nach (Abschnitte 6 und 14). Bei entsprechenden Signalen nicht diagnostizieren, sondern das Muster ansprechen und bei wiederholtem/kombiniertem Auftreten Rücksprache mit Sportmedizin/Ernährungsberatung empfehlen.`;
}
