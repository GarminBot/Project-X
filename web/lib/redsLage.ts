// Die EINE Zusammenstellung des Energieverfuegbarkeits-Screenings (6.1/6.2).
//
// ── WARUM EIN EIGENES MODUL ────────────────────────────────────────────────
//
// Bis zum 07.09.2026 lag dieser Zusammenbau inline in buildAthleteContext
// (lib/coach.ts) — und damit konnte NUR der Kontext-Bau urteilen. Der
// Tresor-Zustand (lib/engines/state.ts) braucht dasselbe Urteil, um den
// RF-12-Marker zu fuehren (athlete_profiles.reds_verdacht_seit, siehe
// lib/koerperkomposition.ts), und /admin soll es anzeigen koennen. Ein zweiter
// Zusammenbau dort waere genau die zweite Aufloesung derselben Beurteilung,
// die dieses Projekt seit dem Datenbank-Auftrag nicht mehr baut ("der
// Verdacht entsteht in screenEnergieverfuegbarkeit aus zwoelf Eingaben" — die
// zwoelf Eingaben gehoeren an eine Stelle). Also: hier einmal, beide rufen.
//
// Die Funktion ist REIN (keine Datenbank, kein Modell): wer sie aufruft,
// bringt die geladenen Zutaten mit. Was ein Aufrufer ohnehin gerechnet hat
// (oekonomie, taperPhase), gibt er mit, damit es nicht doppelt gerechnet
// wird — und damit Kontext und Zustand nicht mit zwei verschiedenen
// Oekonomie-Reihen urteilen. Was fehlt, wird hier mit denselben Funktionen
// gerechnet.

import type { GarminActivityDetail, PerformanceSettings } from "@/db/schema";
import type { ZyklusMarker } from "./zyklusMarker";
import { hatAufzeichnung } from "./einheitDetail";
import { efReihe, efTrend } from "./execution";
import { hauptSportBucket } from "./sportreihe";
import { computeTaper, taperAnkerRennen, type Level, type TaperPhase } from "./framework";
import { screenEnergieverfuegbarkeit, ZUFUHR_FENSTER_TAGE, type RedsTag, type RedsVerdict } from "./reds";
import { baueZufuhrTage, type ZufuhrMahlzeit } from "./redsZufuhr";
import { sichtbareSchwellen } from "./thresholds";
import { fettfreieMasse } from "./tdee";
import { shiftIsoDate } from "./time";
import { lagerLage, zyklusLage } from "./zyklus";
import { rennserieLage, wirksameRennserien, type RennserieMarker } from "./rennserie";

/** Eine zusammengefuehrte Einheit (mergeDuplicateActivities) — das Minimum, das das Screening liest. */
export type RedsEinheit = {
  date: string;
  title: string;
  type: string;
  durationMin: number;
  distanceKm: number;
  avgHr: number | null;
  avgPaceMinPerKm: number | null;
  avgWatts?: number | null;
  normalizedWatts?: number | null;
  /** activities.calories — gemessen schlaegt geschaetzt (lib/tdee.ts). */
  calories?: number | null;
  garminDetail?: GarminActivityDetail | null;
  /** activities.elevation_gain_m — fuer die Gelaende-Grenze im Oekonomie-Trend (R-80). */
  elevationGainM?: number | null;
  /** Quelle — Apple meldet aktive, Garmin/Strava Gesamtkalorien (lib/tdee.ts kcalOhneGrundumsatz). */
  source?: string | null;
};

/** Ein Gesundheitstag, neuester zuerst (wie getHealthMetrics). */
export type RedsGesundheitstag = {
  date: string;
  sleepHours: number | null;
  weightKg: number | null;
  steps?: number | null;
  /** Gemessene aktive Kalorien des Tages (Apple) — fuer abgeschlossene Tage die Bedarfsgrundlage (lib/tdee.ts). */
  activeKcal?: number | null;
  menstrualFlow?: string | null;
  /** Koerperfett in % — fuer den Grundumsatz aus der fettfreien Masse (lib/tdee.ts). */
  bodyFatPct?: number | null;
  /** Aus welcher Quelle der Wert stammt (lib/healthMerge.ts) — siehe aktivKcalProTag unten. */
  herkunft?: { activeKcal?: { abweichend: boolean } };
};

export type RedsLageEingabe = {
  einheiten: RedsEinheit[];
  healthDays: RedsGesundheitstag[];
  /**
   * Zyklus-Eintraege ueber das lange Fenster (getZyklusTage), NUR bei
   * Einwilligung befuellt. KEIN Rueckfall auf healthDays: der lieferte 60
   * Tage und machte die 90-Tage-Schwelle unerreichbar (RF-08(a), Coach-
   * Session 07.09.2026). Fehlt der Parameter, heisst das ehrlich "nichts
   * bekannt" — nie ein Urteil aus einem zu kurzen Fenster.
   */
  zyklusTage?: { date: string; fluss: string | null }[];
  /** Zyklus-Kategorien der Athletin (lib/zyklusMarker.ts), nur mit Einwilligung. */
  zyklusMarker?: ZyklusMarker | null;
  /** Mahlzeiten der letzten 15 Tage. Fehlen sie, bleibt die Zufuhr unbeurteilbar. */
  mahlzeitenFenster?: ZufuhrMahlzeit[];
  adherence?: { outcome: string }[];
  races: { name: string; date: string; priority: string; kind?: string | null; endDate?: string | null }[];
  profile: {
    birthYear: number | null;
    heightCm: number | null;
    sex: string | null;
    memberSince: Date;
    level: Level;
    /** Hauptsportart — bestimmt, ueber welche Sportart der Oekonomie-Trend laeuft (lib/sportreihe.ts). */
    sport: string;
    /** Zweitsportarten — dieselbe Vorgabe wie im Coach-Kontext (hauptSportBucket). */
    secondarySports?: readonly string[] | null;
    performanceSettings?: PerformanceSettings | null;
  };
  today: string;
  /** Chronologisch, letzter Eintrag = heute (computeLoadSeries). */
  tsbSeries: number[];
  /** Vom Aufrufer gerechnet (efTrend) — sonst wird er hier gerechnet. */
  oekonomie?: ReturnType<typeof efTrend> | null;
  /** Vom Aufrufer gerechnet — sonst aus den Wettkaempfen abgeleitet. */
  taperPhase?: TaperPhase;
  /**
   * R-85: die MX-Rennserien (getRennserien). In der Serie gibt es keine Entlastungswoche —
   * eine reduzierte Last ist dort nicht "geplant", und die Warnung soll nicht damit
   * entschuldigt werden. Fehlt der Wert, gilt der Zyklus wie bisher.
   */
  rennserien?: readonly RennserieMarker[];
};

export type RedsLage = {
  reds: RedsVerdict;
  oekonomie: ReturnType<typeof efTrend> | null;
  efDetailAnteil: number;
  /** Welche Stammdaten fuer den gerechneten Bedarf (6.5) fehlen. */
  bedarfFehlt: string[];
  zufuhrTage: RedsTag[];
  zyklusFenster: { date: string; fluss: string | null }[];
};

/**
 * Oekonomie-Trend (5.7) aus den Einheiten — wortgleich mit dem, was
 * buildAthleteContext fuer Flaschenhals und Eisen rechnet.
 */
export function oekonomieAus(
  einheiten: RedsEinheit[],
  settings: PerformanceSettings | null | undefined,
  hauptSport?: string | null,
  zweitsportarten?: readonly string[] | null,
): ReturnType<typeof efTrend> {
  const schwellen = sichtbareSchwellen(settings);
  // efReihe: dieselbe Reihe wie buildAthleteContext, samt Gelaende-Grenze (R-80),
  // und dieselbe Vorgabe — mit den Zweitsportarten wie dort (lib/sportreihe.ts).
  return efTrend(efReihe(einheiten, schwellen), hauptSportBucket(hauptSport, zweitsportarten));
}

function taperPhaseAus(races: RedsLageEingabe["races"], level: Level, today: string): TaperPhase {
  const anker = taperAnkerRennen(
    races.map((r) => ({ ...r, priority: r.priority as "A" | "B" | "C" })) as Parameters<typeof taperAnkerRennen>[0],
    level,
    today,
  );
  if (!anker) return "keiner";
  const tage = Math.round(
    (new Date(`${anker.date}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) / 86_400_000,
  );
  return computeTaper(tage, anker.priority as "A" | "B" | "C", level).phase;
}

/**
 * Das Screening mit allen Zutaten — reine Funktion.
 *
 * Alle Zutaten liegen beim Aufrufer bereits vor: keine zweite Datenbankrunde
 * in einem Pfad, der schon dreimal an der 60-Sekunden-Grenze gescheitert ist.
 */
export function bewerteEnergieverfuegbarkeit(p: RedsLageEingabe): RedsLage {
  const { einheiten, healthDays, races, profile, today } = p;

  const minutenProTag = new Map<string, number>();
  for (const e of einheiten) minutenProTag.set(e.date, (minutenProTag.get(e.date) ?? 0) + e.durationMin);

  // Anteil der EF-Reihe mit Garmin-Detail. Ohne Detail gilt ueber `?? 0` JEDE
  // Einheit als locker (siehe lockereEinheit oben) — dann bildet der Trend den
  // Trainingsmix ab statt der Oekonomie, und das Signal darf nicht urteilen.
  const efKandidaten = einheiten.filter((a) => a.avgHr != null && a.durationMin > 0 && a.distanceKm > 0);
  const efDetailAnteil =
    efKandidaten.length > 0 ? efKandidaten.filter((a) => hatAufzeichnung(a.garminDetail)).length / efKandidaten.length : 0;

  // Welche Stammdaten fuer den gerechneten Bedarf (6.5) fehlen. Das ist der
  // heute wertvollste Rueckgabewert des ganzen Moduls: ohne Geburtsjahr und
  // Koerpergroesse ist das aussagekraeftigste Signal aus Abschnitt 6 blind, und
  // niemand hat den Athleten je danach gefragt.
  const bedarfFehlt: string[] = [];
  if (profile.birthYear == null) bedarfFehlt.push("Geburtsjahr");
  if (profile.heightCm == null) bedarfFehlt.push("Koerpergroesse");
  if (healthDays.find((h) => h.weightKg != null) == null) bedarfFehlt.push("Koerpergewicht");

  const zyklusJetzt = zyklusLage(profile.memberSince, today, profile.level);
  // R-85: in der MX-Rennserie ist der 3:1-Zyklus ausgesetzt — keine Entlastungswoche.
  const inRennserie = rennserieLage(wirksameRennserien(profile.sport, p.rennserien), today)?.art === "aktiv";
  const lagerJetzt = lagerLage(
    races.map((r) => ({ name: r.name, date: r.date, endDate: r.endDate ?? null, kind: r.kind ?? "wettkampf" })),
    today,
  );

  // NUR bei Einwilligung befuellt (siehe den Typ oben). Leer heisst "nichts
  // bekannt", und das Signal meldet dann ehrlich "nicht beurteilbar".
  const zyklusFenster = p.zyklusTage ?? [];

  // Neueste zuerst — signalZufuhr liest tage[0] als den laufenden Tag und
  // laesst ihn bewusst aus der Wertung (er ist zum Auswertungszeitpunkt fast
  // nie fertig gegessen).
  const zufuhrTage: RedsTag[] = p.mahlzeitenFenster
    ? baueZufuhrTage({
        tage: Array.from({ length: 1 + 2 * ZUFUHR_FENSTER_TAGE }, (_, i) => shiftIsoDate(today, -i)),
        mahlzeiten: p.mahlzeitenFenster,
        einheiten: einheiten.map((a) => ({
          date: a.date,
          title: a.title,
          type: a.type,
          durationMin: a.durationMin,
          distanceKm: a.distanceKm,
          avgPaceMinPerKm: a.avgPaceMinPerKm,
          // Die gemessene Kalorienzahl — sie schlaegt die MET-Schaetzung,
          // siehe den Kommentar an berechneTdee. Die Spalte zuerst (seit
          // Migration 0091 auch fuer Strava), das jsonb als Rueckfall.
          kalorien: a.calories ?? null,
          garminDetail: a.garminDetail ?? null,
          source: a.source ?? null,
        })),
        koerper: {
          gewichtKg: healthDays.find((h) => h.weightKg != null)?.weightKg ?? null,
          groesseCm: profile.heightCm ?? null,
          geburtsjahr: profile.birthYear ?? null,
          geschlecht: profile.sex ?? null,
          // Derselbe Grundumsatz wie auf /ernaehrung: frisch gemessenes
          // Koerperfett -> Cunningham (lib/tdee.ts). Fuer die Tage des
          // Fensters gilt die Messung von heute; die fettfreie Masse aendert
          // sich in zwei Wochen um Gramm.
          fettfreieMasse: fettfreieMasse(healthDays, today, healthDays.find((h) => h.weightKg != null)?.weightKg ?? null),
        },
        schritteProTag: new Map(healthDays.map((h) => [h.date, h.steps ?? null])),
        // Der Bewegen-Ring zaehlt nur als ganzer Tag, wenn er vom Geraet des
        // Athleten kommt. Traegt er eine Garmin und Apple Health liefert nur
        // das iPhone, zaehlt der "Ring" die Schritte mit dem Telefon in der
        // Tasche: bei Fynn 9-256 kcal am Tag, im Mittel 56 (21 Tage bis
        // 29.09.2026). An Tagen ohne Training ersetzte dieser Wert den ganzen
        // Alltag — der Bedarf lag rund 380 kcal zu tief, und das Screening
        // sah ein Defizit erst viel spaeter. Kommt der Wert aus einer anderen
        // Quelle als die fuehrende (herkunft.abweichend), bleibt es bei der
        // Schaetzung.
        aktivKcalProTag: new Map(healthDays.map((h) => [h.date, h.herkunft?.activeKcal?.abweichend ? null : (h.activeKcal ?? null)])),
      })
    : [];

  const bewertet = (p.adherence ?? []).filter((a) => a.outcome !== "ruhetag");
  const erledigt = bewertet.filter((a) => a.outcome === "gemacht" || a.outcome === "erledigt").length;

  const oekonomie = p.oekonomie !== undefined ? p.oekonomie : oekonomieAus(einheiten, profile.performanceSettings, profile.sport, profile.secondarySports);
  const taperPhase = p.taperPhase ?? taperPhaseAus(races, profile.level, today);

  const reds = screenEnergieverfuegbarkeit({
    tsbSeries: p.tsbSeries,
    belastungProTag: minutenProTag,
    today,
    schlafTage: healthDays.map((h) => ({ date: h.date, sleepHours: h.sleepHours })),
    // Die Zufuhr-Reihe: Mahlzeiten pro Tag gegen den fuer DIESEN Tag
    // gerechneten Bedarf (6.5). Fehlt das Fenster oder eine Koerperangabe,
    // bleibt der Bedarf null und das Signal meldet ehrlich, was fehlt, statt
    // "unauffaellig" zu behaupten.
    tage: zufuhrTage,
    oekonomie,
    efDetailAnteil,
    adhaerenz: bewertet.length > 0 ? erledigt / bewertet.length : null,
    bewerteteTage: bewertet.length,
    geplanteReduktion: zyklusJetzt.testwoche && !inRennserie
      ? { aktiv: true, grund: "Deloadwoche — eine negative Form bei reduzierter Last ist hier der Sollzustand." }
      : !lagerJetzt.aktiv && lagerJetzt.abklingwoche
        ? { aktiv: true, grund: "Abklingwoche nach dem Trainingslager — reduzierte Last ist hier vorgesehen." }
        : { aktiv: false, grund: "" },
    taperPhase,
    bedarfFehlt,
    zyklusTage: zyklusFenster,
    zyklusMarker: p.zyklusMarker ?? null,
  });

  return { reds, oekonomie, efDetailAnteil, bedarfFehlt, zufuhrTage, zyklusFenster };
}
