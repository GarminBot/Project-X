// Die Fundamentphase — die Vorsichtsphase eines Einsteigers oder eines
// Wiedereinsteigers nach langer Pause, mit Anfang, Kriterien und Ende.
//
// ── WARUM ES DAS GIBT ───────────────────────────────────────────────────────
// Fynns Trainingsdokument vom 11.11.2026, 11.4 (R-86): "Ein Wiedereinsteiger
// blieb ~6 Monate in der Fundament-/Vorsichtslogik, weil der Status die
// Qualitaetsreize zwar korrekt herunterregelte, aber kein Exit-Kriterium definiert
// war." Dieselbe Fehlerklasse stand an zwei Stellen im Code: "Wiedereinstieg" war
// ein Wort im Gedaechtnis, und "Einsteiger" ein Level aus der Einrichtung, das nie
// wieder jemand pruefte (ein Konto mit zwoelf Trainingsjahren stand dort, weil es
// gerade wenig trainierte).
//
// Hier steht der Zustand, gerechnet: Level (einsteiger, amateur, elite) ist die
// Leistungsklasse, die Fundamentphase ein Zustand auf Zeit mit zwei Arten —
// "einsteiger" (echter Neuling) und "wiedereinstieg" (Pause ab 12 Wochen). Der
// kurze Wiedereinstieg (Tage bis wenige Wochen, lib/wiedereinstieg.ts) bleibt wie
// er ist; laufen beide, gilt das Strengere.
//
// ── DIE ENTSCHEIDE (Fynn, 11.11.2026, alle wie empfohlen) ───────────────────
//   1. Einsteiger: sind die Kriterien erfuellt, stellt der Code auf Amateur um, der
//      Coach kuendigt es an; "noch nicht" ist eine begruendete Verlaengerung.
//   2. Die lange Fassung gilt ab 12 Wochen Pause; aus den Daten nur fuer eine Pause
//      nach dem Kontostart, eine aeltere nur, wenn der Athlet sie nennt.
//   3. Nach sechs Monaten fragt der Coach, /plan zeigt es, und nach 14 Tagen ohne
//      begruendete Verlaengerung endet die Phase. Bei echten Neulingen zaehlt dann
//      "laeuft planmaessig" als Grund, nach zwoelf Monaten ist der Entscheid
//      faellig wie beim Wiedereinsteiger.
//   5. Ist ein Kriterium nicht messbar oder passt es nicht zur Sportart (Fitness,
//      MX, Fussball: Kriterium 2 und 3 sind Ausdauer-Kriterien), wird derselbe
//      Entscheid faellig, sobald die uebrigen erfuellt sind — nicht erst nach sechs
//      Monaten. Kriterium 2 gilt auch mit dem Oekonomie-Trend allein.
//   6. "Die Schwelleneinheit wird problemlos vertragen": in jeder Woche des Fensters
//      erledigt, nicht ausgelassen oder abgebrochen. Bei Neulingen die Tempo-Einheit
//      der Einsteiger-Formen (alle 2-3 Wochen).
// Wo das Dokument eine Spanne nennt, gilt das untere Ende: 85 %, vier Wochen.
//
// ── WAS DIESE DATEI NICHT TUT ───────────────────────────────────────────────
// Keine Datenbank. Den Eintrag schreibt nur updateAthleteProfile — ueber das
// Werkzeug (lib/settingsTool.ts), die Einrichtung und die Planpflege
// (lib/fundamentPflege.ts). Die Einhaltung (comparePlanToActual) rechnet der
// Aufrufer, sie haengt an lib/plan.ts.

import type { FundamentEintrag, PerformanceSettings } from "@/db/schema";
import type { Level, Sport } from "./framework";
import { berechneDecoupling, DECOUPLING_SCHWELLE_PCT, efReihe, efTrend, istLockereEinheit, type EfAktivitaet } from "./execution";
import { pulsStand } from "./pulsPruefung";
import { acwrTragfaehigAus, injuryKriterien, mskFlagAus } from "./injuryKriterien";
import type { ReizDatenZeile, ReizVerlauf } from "./reiz";
import { activityLoad, classifySport, computeAcwr, computeLoadSeries, wochenSprung, type LoadActivity } from "./trainingLoad";
import { shiftIsoDate, weekdayShortZurich, wochenMontag, zurichDayKey } from "./time";
import { OHNE_INTENSITAET_TAGE, WIEDEREINSTIEG_WOCHEN, zuletztTrainiert } from "./wiedereinstieg";
import { ANATOMISCH_WOCHEN } from "./kraftphase";

import { FUNDAMENT_PAUSE_WOCHEN } from "./fundamentGrenzen";
import { sportartenMit } from "./sportProfil";
export { FUNDAMENT_PAUSE_WOCHEN };
/** Ueber so viele ganze Kalenderwochen werden die Kriterien geprueft (11.4: 4-6, das untere Ende). */
export const KRITERIEN_WOCHEN = 4;
/** Kriterium 1: Erfuellung mindestens (11.4: 85-90 %, das untere Ende). */
export const ERFUELLUNG_MIN = 0.85;
/** Unter so vielen bewerteten Planeinheiten im Fenster ist die Erfuellung Zufall. */
export const ERFUELLUNG_MIN_EINHEITEN = 6;
/** Eine "lange Einheit" fuer die Entkopplung — dieselbe Grenze, ab der die Datenbank die Runden mitliefert. */
export const LANGE_EINHEIT_MIN = 60;
/** Zeit-Leitplanke: nach rund sechs Monaten ist ein begruendeter Entscheid faellig. */
export const ENTSCHEID_NACH_WOCHEN = 26;
/** Echte Neulinge: spaetestens nach zwoelf Monaten (Entscheid 3). */
export const NEULING_ENTSCHEID_NACH_WOCHEN = 52;
/** So lange wartet ein faelliger Entscheid auf eine Antwort, dann endet die Phase (Entscheid 3). */
export const ENTSCHEID_FRIST_TAGE = 14;
/**
 * Die Planpflege laeuft jede Nacht. Liegt das Fristende mehr als so viele Tage zurueck,
 * hat sie geruht (Abo-Pause, Probezeit, Ausfall) — dann beginnt der Entscheid neu.
 */
export const ENTSCHEID_NACHLAUF_TAGE = 3;
/** Hoechstens so lange gilt eine Verlaengerung — danach wird neu entschieden, nie still. */
export const VERLAENGERUNG_MAX_TAGE = 84;
/** Neulinge: die Tempo-Einheit der Einsteiger-Formen kommt alle 2-3 Wochen (4, Einsteiger). */
export const NEULING_TEMPO_ALLE_WOCHEN = 3;

/** Wo Kriterium 2 und 3 nicht zur Sportart passen (Entscheid 5). */
export const NUR_KRITERIUM_1: ReadonlySet<string> = sportartenMit("nurErfuellung");

export type KriteriumStand = "erfuellt" | "nicht-erfuellt" | "nicht-messbar" | "passt-nicht";
export type Kriterium = {
  stand: KriteriumStand;
  text: string;
  /**
   * Nicht messbar, weil fuer eine Woche des Fensters keine Planzeilen (mehr) stehen —
   * ein Zustand UNSERER Daten, nicht des Athleten. Dann wartet die Pruefung, statt
   * einen Entscheid auszuloesen (sonst haette die Aufbewahrung von 21 Tagen am
   * ersten Tag bei jedem laufenden Konto einen Entscheid erzeugt).
   */
  wartet?: boolean;
};

export type EinhaltungsTag = {
  date: string;
  /** comparePlanToActual (lib/plan.ts): "gemacht" | "ausgefallen" | "ruhetag" | "trotzdem trainiert" | "teilweise". */
  outcome: string;
  sessionTyp?: string | null;
  /** Fuer den Plan-Teil des Waechters (lib/reiz.ts reizVerlauf): Dosis und MX-Erkennung. */
  arbeitMin?: number | null;
  title?: string | null;
  detail?: string | null;
};

export type FundamentEingabe = {
  eintrag: FundamentEintrag | null | undefined;
  level: Level;
  sport: Sport | null | undefined;
  /** Abschluss der Einrichtung (YYYY-MM-DD) — Beginn eines Einsteigers ohne Eintrag, Grenze der Pausen aus den Daten. */
  setupAm: string | null;
  heute: string;
  /** Tage aller aufgezeichneten Einheiten (fuer die Pause aus den Daten). */
  trainingsTage: readonly string[];
  /**
   * Die bewerteten Planeinheiten der Vergangenheit (comparePlanToActual), mindestens
   * ueber das Kriterien-Fenster. null = nicht geladen (Chat ohne Vergangenheit).
   */
  einhaltung: readonly EinhaltungsTag[] | null;
  /**
   * Die aufgezeichneten Einheiten, ZUSAMMENGEFUEHRT (mergeDuplicateActivities, wie
   * buildAthleteContext sie rechnet) — fuer das Warnzeichen je Woche und den
   * Oekonomie-Trend. Eine Garmin-Einheit, die auch bei Strava liegt, zaehlte sonst
   * doppelt und machte aus jeder Woche einen Sprung. null = nicht geladen.
   */
  einheiten: readonly (EfAktivitaet & LoadActivity)[] | null;
  /** Die Zeilen mit Runden (lib/reizDatenLaden.ts) — nur fuer die Entkopplung der langen Einheiten. */
  reizDaten: readonly ReizDatenZeile[] | null;
  settings: PerformanceSettings | null | undefined;
  /**
   * Tage mit einem Krankheitszeichen (lib/krankheit.ts krankheitsTage) ueber das
   * Fenster der Kriterien — fuer "ohne Krankheitswarnung danach" (Entscheid 6a).
   * null oder weggelassen = nicht geladen: dann prueft Kriterium 3 nur Erledigt und
   * Belastung (Tests ohne Gesundheitsdaten).
   */
  krankTage?: readonly string[] | null;
};

export type FundamentLage = {
  /** Laeuft gerade eine Fundamentphase? */
  laeuft: boolean;
  /** Der wirksame Eintrag — gespeichert oder aus Einrichtung bzw. Daten abgeleitet. null = es gab nie eine. */
  eintrag: FundamentEintrag | null;
  /** Ist der wirksame Eintrag nur abgeleitet (noch nicht gespeichert)? */
  abgeleitet: boolean;
  /** Woche der Phase (1-basiert, ab dem Beginn). */
  woche: number | null;
  /** Wiedereinstieg: letzter Tag ohne Intensitaet (11.3) — null, wenn vorbei oder Einsteiger. */
  ohneIntensitaetBis: string | null;
  /** Das Fenster der Kriterien (vier ganze Wochen vor der laufenden) — null, solange die Phase dafuer zu jung ist. */
  fenster: { von: string; bis: string } | null;
  kriterien: { erfuellung: Kriterium; grundlage: Kriterium; schwelle: Kriterium } | null;
  /** Gilt gerade eine begruendete Verlaengerung? Bis wann. */
  verlaengertBis: string | null;
  /** Ein Entscheid ist faellig (oder laeuft schon): seit, warum, und ab wann die Phase ohne Antwort endet. */
  entscheid: { seit: string; grund: string; endetAm: string } | null;
  /** Was die Planpflege JETZT tun muss — eine neue Phase beginnen, beenden oder den Entscheid vermerken. */
  aktion:
    | { art: "beginnen"; beginn: string; pauseWochen: number }
    | { art: "beenden"; grund: "kriterien" | "ohne-antwort" }
    | { art: "entscheid-vermerken"; grund: string }
    | null;
  /** Was die laufende Phase fuer die Planung bedeutet (dieselbe Funktion, die Planung und Pruefung lesen). */
  steuerung: FundamentSteuerung;
  text: string;
};

const tageZwischen = (von: string, bis: string) => Math.round((Date.parse(`${bis}T00:00:00Z`) - Date.parse(`${von}T00:00:00Z`)) / 86_400_000);
const kurz = (iso: string) => `${weekdayShortZurich(iso)} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
const mitJahr = (iso: string) => `${kurz(iso)}${iso.slice(0, 4)}`;

/** Der erste Montag am oder nach einem Tag. */
function montagAbOderNach(iso: string): string {
  const m = wochenMontag(iso);
  return m === iso ? m : shiftIsoDate(m, 7);
}

// ── WOMIT SIE ENDET, IN SEINEN WORTEN ────────────────────────────────────────
//
// «Bremst der Plan bewusst, sagt der Coach das einmal klar, mit Bedingung für das Ende und Datum der
// nächsten Prüfung» (Fynns Auftrag vom 22.12.2026, Abschnitt 9). Bis dahin hiess es «sobald du
// wieder sicher im Training stehst», ohne Zahl und ohne Tag. Die Bedingung ist ohne den gebremsten
// Reiz erreichbar: die Schwelleneinheit der Woche und die Tempo-Einheiten stehen in der Phase im Plan.

/** Der erste Montag, ab dem die ganzen Wochen zaehlen: beim Wiedereinstieg nach den zwei Wochen ohne Intensitaet. */
const ersterZaehlMontag = (e: Pick<FundamentEintrag, "art" | "beginn">) => montagAbOderNach(e.art === "wiedereinstieg" ? shiftIsoDate(e.beginn, OHNE_INTENSITAET_TAGE) : e.beginn);

/** Wann die Kriterien das naechste Mal geprueft werden. Sie gelten ueber ganze Wochen, also an einem Montag. */
export function naechstePruefung(e: Pick<FundamentEintrag, "art" | "beginn">, heute: string): string {
  const erste = shiftIsoDate(ersterZaehlMontag(e), 7 * KRITERIEN_WOCHEN);
  return erste > heute ? erste : shiftIsoDate(wochenMontag(heute), 7);
}

/** Die Bedingung hinter «Sie endet, sobald …»: die drei Kriterien, wie der Athlet sie versteht. */
export function endeBedingung(art: FundamentEintrag["art"], sport?: string | null): string {
  const gemacht = `du vier Wochen am Stück mindestens ${Math.round(ERFUELLUNG_MIN * 100)} % der geplanten Einheiten gemacht hast`;
  // Dort messen wir nur das Erste; ueber das Ende entscheidet er dann selbst (Entscheid «nicht-messbar»).
  if (sport && NUR_KRITERIUM_1.has(sport as Sport)) return `${gemacht} und dich für mehr bereit fühlst`;
  return `${gemacht}, dein Puls in den lockeren Einheiten stabil bleibt und du ${art === "einsteiger" ? "die Tempo-Einheiten" : "die Schwelleneinheit jeder Woche"} gut verträgst`;
}

/**
 * Die juengste Pause von mindestens FUNDAMENT_PAUSE_WOCHEN, deren erste Einheit
 * danach am oder nach `abTag` liegt — null, wenn es keine gibt. Ohne `abTag`
 * zaehlt jede. Bis `ohnePauseBis` zaehlt keine: dort hat er trainiert, nur nicht aufgezeichnet.
 */
export function langePauseAus(trainingsTage: readonly string[], heute: string, abTag: string | null, ohnePauseBis: string | null): { beginn: string; pauseWochen: number } | null {
  const tage = [...new Set(trainingsTage.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= heute))].sort();
  for (let i = tage.length - 1; i > 0; i--) {
    const luecke = tageZwischen(zuletztTrainiert(tage[i - 1], ohnePauseBis), tage[i]);
    if (luecke >= FUNDAMENT_PAUSE_WOCHEN * 7) {
      if (abTag && tage[i] < abTag) return null;
      return { beginn: tage[i], pauseWochen: Math.floor(luecke / 7) };
    }
  }
  return null;
}

/**
 * Der wirksame Eintrag — was JEDER Leser sieht: der gespeicherte, sonst beim
 * Einsteiger ohne jeden Eintrag die Phase ab der Einrichtung (abgeleitet aus
 * gespeicherten Daten: Level und Einrichtungstag). Ein Einsteiger, dessen Phase
 * geendet hat, bekommt KEINE neue: das Ende hat sein Level umgestellt; stellt ihn
 * jemand zurueck, beginnt das Werkzeug eine.
 *
 * Eine lange Pause, die nur in den Aufzeichnungen steht, ist hier NICHT dabei: sie
 * beginnt die Planpflege (lib/fundamentPflege.ts) als gespeicherten Eintrag. Sonst
 * saehen Planung, Pruefung und /plan (die die Einheiten nicht laden) eine andere
 * Lage als der Chat. Bis dahin deckt der kurze Wiedereinstieg die ersten 14 Tage.
 */
export function fundamentEintragAus(e: Pick<FundamentEingabe, "eintrag" | "level" | "setupAm">): {
  eintrag: FundamentEintrag | null;
  abgeleitet: boolean;
} {
  const gespeichert = e.eintrag ?? null;
  if (gespeichert) return { eintrag: gespeichert, abgeleitet: false };
  if (e.level === "einsteiger" && e.setupAm) {
    return { eintrag: { art: "einsteiger", beginn: e.setupAm, quelle: "einrichtung" }, abgeleitet: true };
  }
  return { eintrag: null, abgeleitet: false };
}

/**
 * Die lange Pause, mit der die Planpflege eine neue Phase "wiedereinstieg" beginnt
 * (Entscheid 2): nach dem Kontostart, juenger als der gespeicherte Eintrag — und die
 * Rueckkehr liegt noch im kurzen Wiedereinstieg (dieselben sechs Wochen wie
 * lib/wiedereinstieg.ts). Dann loest die lange Fassung den kurzen nahtlos ab.
 *
 * Liegt die Rueckkehr weiter zurueck (der Tag des Deploys, Daten, die spaet kamen),
 * trainiert der Athlet laengst wieder normal. Eine Phase, die ihn jetzt zurueckstuft,
 * und ein "Willkommen zurueck" Wochen nach der Rueckkehr waeren beide falsch; dann
 * beginnt sie nur, wenn er die Pause nennt (Werkzeug), und den Bestand entscheidet
 * der Betreiber. null = keine.
 */
export function neuePauseAus(e: Pick<FundamentEingabe, "eintrag" | "level" | "setupAm" | "heute" | "trainingsTage">): { beginn: string; pauseWochen: number } | null {
  // Ein Neuling hat keinen Wiedereinstieg — wie im Werkzeug und in der Einrichtung.
  // Seine Einsteiger-Phase laeuft weiter; die ersten zwei Wochen nach der Pause deckt
  // der kurze Wiedereinstieg. Sonst ersetzte ein "wiedereinstieg"-Eintrag die Phase,
  // und deren Ende stellte das Level nie auf Amateur (Pruefer-Befund 11.11.2026).
  if (e.level === "einsteiger") return null;
  const pause = langePauseAus(e.trainingsTage, e.heute, e.setupAm, e.eintrag?.ohnePauseBis ?? null);
  if (!pause) return null;
  if (e.eintrag && pause.beginn <= e.eintrag.beginn) return null;
  if (e.heute > shiftIsoDate(pause.beginn, WIEDEREINSTIEG_WOCHEN * 7 - 1)) return null;
  return pause;
}

/** Was eine laufende Phase fuer die Planung bedeutet — EINE Antwort fuer Planung, Pruefung und Kontext. */
export type FundamentSteuerung = {
  laeuft: boolean;
  art: FundamentEintrag["art"] | null;
  beginn: string | null;
  /**
   * Das Level fuer Zyklus, Test und Masters-Pflicht: waehrend der Phase "einsteiger"
   * (kein Blockzyklus, lineare Steigerung, Feldtest alle 4 Wochen, kein
   * VO2max-Pflichtreiz) — fuer beide Arten. Die Leistungsklasse bleibt das Level des
   * Profils (ein Wiedereinsteiger ist Amateur).
   */
  zyklusLevel: Level;
  /** Wiedereinstieg: letzter Tag ohne Intensitaet (die ersten 14 Tage, 11.3). */
  ohneIntensitaetBis: string | null;
  /** Wiedereinstieg nach den ersten 14 Tagen: genau so viele Schwelleneinheiten je Woche. */
  schwelleJeWoche: number | null;
  /** Wiedereinstieg: keine Formate ueber der Schwelle (kein "hit"). */
  ohneUeberSchwelle: boolean;
};

/**
 * Die Kraft der ersten Wochen eines langen Wiedereinstiegs: die anatomische Anpassung
 * (leichte Lasten), so lange wie nach dem Kontostart und nach dem kurzen
 * Wiedereinstieg (lib/kraftphase.ts ANATOMISCH_WOCHEN).
 */
export function fundamentKraftAnatomisch(s: Pick<FundamentSteuerung, "laeuft" | "art" | "beginn">, heute: string): boolean {
  return s.laeuft && s.art === "wiedereinstieg" && s.beginn != null && tageZwischen(s.beginn, heute) < ANATOMISCH_WOCHEN * 7;
}

export function fundamentSteuerungAus(e: Pick<FundamentEingabe, "eintrag" | "level" | "setupAm" | "heute">): FundamentSteuerung {
  const { eintrag } = fundamentEintragAus(e);
  const aus: FundamentSteuerung = { laeuft: false, art: null, beginn: null, zyklusLevel: e.level, ohneIntensitaetBis: null, schwelleJeWoche: null, ohneUeberSchwelle: false };
  if (!eintrag || eintrag.ende || eintrag.beginn > e.heute) return aus;
  if (eintrag.art === "einsteiger" && e.level !== "einsteiger") return aus;
  const wieder = eintrag.art === "wiedereinstieg";
  const ohneBis = wieder ? shiftIsoDate(eintrag.beginn, OHNE_INTENSITAET_TAGE - 1) : null;
  return {
    laeuft: true,
    art: eintrag.art,
    beginn: eintrag.beginn,
    zyklusLevel: "einsteiger",
    ohneIntensitaetBis: ohneBis && e.heute <= ohneBis ? ohneBis : null,
    schwelleJeWoche: wieder ? 1 : null,
    ohneUeberSchwelle: wieder,
  };
}

/**
 * Was die Nachfass-Pruefung der Chat-Schleifen (lib/engines/phasenBehauptung.ts) als
 * laufend gelten laesst: die laufende Phase — oder die lange Pause, die der Kontext
 * schon ankuendigt ("LANGE PAUSE ERKANNT", die Planpflege beginnt die Phase in der
 * naechsten Nacht). Bis dahin ist "du bist jetzt in der Fundamentphase" keine falsche
 * Behauptung. Grosszuegig mit Absicht: ein Fehlalarm kostet eine Runde und kann einen
 * richtigen Satz streichen.
 *
 * Nimmt das Profil, damit beide Chat-Schleifen dieselbe Abbildung haben (Level,
 * Einrichtungstag in Zuerich) wie der Kontext in lib/coach.ts.
 */
export function fundamentStandFuerPruefung(a: {
  profile: { fundament?: FundamentEintrag | null; level: string; setupCompletedAt?: Date | null };
  heute: string;
  trainingsTage: readonly string[];
}): { laeuft: boolean; art: FundamentEintrag["art"] | null } {
  const e = {
    eintrag: a.profile.fundament ?? null,
    level: a.profile.level as Level,
    setupAm: a.profile.setupCompletedAt ? zurichDayKey(a.profile.setupCompletedAt) : null,
    heute: a.heute,
    trainingsTage: a.trainingsTage,
  };
  if (neuePauseAus(e)) return { laeuft: true, art: "wiedereinstieg" };
  const s = fundamentSteuerungAus(e);
  return { laeuft: s.laeuft, art: s.laeuft ? s.art : null };
}

/** Die juengste Verlaengerung, die heute noch gilt. */
function geltendeVerlaengerung(eintrag: FundamentEintrag, heute: string) {
  return (eintrag.verlaengerungen ?? []).filter((v) => v.am <= heute && v.bis >= heute).sort((a, b) => a.am.localeCompare(b.am)).at(-1) ?? null;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/**
 * Die Wochen des Fensters, an deren Ende das Injury-Risk-Flag mit
 * muskuloskelettalem Muster stand (5.4/15.4): mindestens zwei der drei Kriterien,
 * der gewichtete Volumensprung darunter — dieselbe Rechnung wie `mskFlag` im Coach
 * (lib/injuryKriterien.ts), nur je Sonntag statt fuer heute. Der Sprung allein waere
 * zu streng: wer jeden zweiten Tag trainiert, hat abwechselnd drei und vier
 * Einheiten je Woche und damit jede zweite Woche "+11 %".
 */
function mskWochen(einheiten: readonly (EfAktivitaet & LoadActivity)[], settings: PerformanceSettings | null | undefined, von: string, bis: string): string[] {
  const tageslast = new Map<string, number>();
  for (const x of einheiten) tageslast.set(x.date, (tageslast.get(x.date) ?? 0) + activityLoad(x, settings));
  const reihe = computeLoadSeries(tageslast, shiftIsoDate(von, -28), bis, "voll");
  const out: string[] = [];
  for (let m = von; m <= bis; m = shiftIsoDate(m, 7)) {
    const sonntag = shiftIsoDate(m, 6);
    const k = injuryKriterien({
      acwr: computeAcwr(tageslast, sonntag),
      // In der Fundamentphase ist die Grundlast oft tief: dort ist die Load Ratio kein Kriterium.
      acwrTragfaehig: acwrTragfaehigAus(tageslast, reihe.find((d) => d.date === sonntag)?.ctl, sonntag),
      tsbSeries: reihe.filter((d) => d.date <= sonntag).map((d) => d.tsb),
      wochenSprungPct: wochenSprung([...einheiten], sonntag).prozent,
    });
    if (mskFlagAus(k)) out.push(m);
  }
  return out;
}

/** Die Wochen des Fensters, fuer die keine einzige Planzeile mehr steht. */
function wochenOhneZeilen(einhaltung: readonly EinhaltungsTag[], von: string, bis: string): string[] {
  const out: string[] = [];
  for (let m = von; m <= bis; m = shiftIsoDate(m, 7)) {
    const so = shiftIsoDate(m, 6);
    if (!einhaltung.some((t) => t.date >= m && t.date <= so)) out.push(m);
  }
  return out;
}

const wartend = (name: string, wochen: string[]): Kriterium => ({
  stand: "nicht-messbar",
  text: `${name}: fuer die Woche ab ${wochen.map(kurz).join(", ")} stehen keine Planzeilen — die Pruefung wartet`,
  wartet: true,
});

/** Kriterium 1: Erfuellung ab 85 %, und in keiner Woche ein muskuloskelettales Warnzeichen. */
function kriteriumErfuellung(e: FundamentEingabe, von: string, bis: string, msk: readonly string[]): Kriterium {
  if (!e.einhaltung) return { stand: "nicht-messbar", text: "Erfuellung: in diesem Zug nicht geladen", wartet: true };
  const luecke = wochenOhneZeilen(e.einhaltung, von, bis);
  if (luecke.length > 0) return wartend("Erfuellung", luecke);
  const tage = e.einhaltung.filter((t) => t.date >= von && t.date <= bis && t.outcome !== "ruhetag" && t.outcome !== "trotzdem trainiert");
  if (tage.length < ERFUELLUNG_MIN_EINHEITEN) {
    return { stand: "nicht-messbar", text: `Erfuellung: nur ${tage.length} geplante Einheiten im Fenster gespeichert — zu wenig fuer eine Quote` };
  }
  const punkte = tage.reduce((s, t) => s + (t.outcome === "gemacht" ? 1 : t.outcome === "teilweise" ? 0.5 : 0), 0);
  const quote = punkte / tage.length;
  const pct = Math.round(quote * 100);
  if (quote < ERFUELLUNG_MIN) return { stand: "nicht-erfuellt", text: `Erfuellung: ${pct} % von ${tage.length} geplanten Einheiten — verlangt sind ${Math.round(ERFUELLUNG_MIN * 100)} %` };
  if (msk.length > 0) {
    return { stand: "nicht-erfuellt", text: `Erfuellung: ${pct} %, aber muskuloskelettales Warnzeichen in der Woche ab ${msk.map(kurz).join(", ")} (Volumensprung mit einem zweiten Belastungszeichen)` };
  }
  return { stand: "erfuellt", text: `Erfuellung: ${pct} % von ${tage.length} geplanten Einheiten, ohne muskuloskelettales Warnzeichen` };
}

/** Kriterium 2: Grundlage stabil — Entkopplung unter 5 % auf langen Einheiten, Oekonomie stabil oder steigend. */
function kriteriumGrundlage(e: FundamentEingabe, von: string, bis: string): Kriterium {
  if (e.sport && NUR_KRITERIUM_1.has(e.sport)) return { stand: "passt-nicht", text: "Grundlage: kein Ausdauer-Kriterium fuer diese Sportart" };
  if (!e.einheiten && !e.reizDaten) return { stand: "nicht-messbar", text: "Grundlage: in diesem Zug nicht geladen", wartet: true };
  const imFenster = (d: string) => d >= von && d <= bis;
  const locker = (x: ReizDatenZeile) => istLockereEinheit({ title: x.title, garminDetail: { trainingseffektAnaerob: x.trainingseffektAnaerob ?? undefined } });
  const dec = (e.reizDaten ?? [])
    .filter((x) => imFenster(x.date) && x.durationMin >= LANGE_EINHEIT_MIN && ["run", "ride"].includes(classifySport(x.type)) && locker(x))
    .flatMap((x) => {
      const garminDetail = { runden: x.runden ?? undefined, sensoren: x.sensoren, trittfrequenz: x.trittfrequenz ?? undefined };
      // Nur mit geprueftem Puls (R-130), wie die Oekonomie daneben.
      return pulsStand({ ...x, garminDetail }, e.settings).grund == null ? (berechneDecoupling(garminDetail) ?? []) : [];
    });
  const ef = e.einheiten ? efTrend(efReihe(e.einheiten.filter((x) => imFenster(x.date)), e.settings ?? null)) : null;
  const decTeil = dec.length > 0 ? { ok: median(dec) < DECOUPLING_SCHWELLE_PCT, text: `Entkopplung ${Math.round(median(dec) * 10) / 10} % (Median aus ${dec.length} langen Einheiten)` } : null;
  const efTeil = ef ? { ok: ef.richtung !== "fallend", text: `Oekonomie ${ef.richtung} (${ef.aenderungPct > 0 ? "+" : ""}${ef.aenderungPct} %, ${ef.anzahl} lockere Einheiten)` } : null;
  if (!decTeil && !efTeil) {
    return { stand: "nicht-messbar", text: "Grundlage: weder Entkopplung (lange Einheit mit Runden) noch Oekonomie-Trend (6 lockere Einheiten mit Puls) messbar. Es zaehlt nur ein Puls vom Brustgurt oder einer, den die Runden absichern" };
  }
  const teile = [decTeil, efTeil].filter((t): t is { ok: boolean; text: string } => t != null);
  const ok = teile.every((t) => t.ok);
  return { stand: ok ? "erfuellt" : "nicht-erfuellt", text: `Grundlage: ${teile.map((t) => t.text).join(", ")}${ok ? "" : ` — verlangt sind unter ${DECOUPLING_SCHWELLE_PCT} % und eine stabile Oekonomie`}` };
}

/**
 * Ein Feldtest steht oft ohne harten Typ im Plan ("Feldtest 20 Min"). Er ersetzt alle
 * vier Wochen die Schwelleneinheit (fundamentAuftrag) und ist selbst eine — sonst
 * fehlte in jedem Fenster mit Testwoche die Einheit, und die Phase endete nie ueber
 * die Kriterien (Pruefer-Befund 11.11.2026).
 */
const FELDTEST = /feldtest|leistungstest|schwellentest|ftp-?test|zeitfahren|time\s?trial|\b(?:20|30)[- ]?min(?:uten)?[- ]?test/i;

/** Tage nach einer Einheit, in denen ein Krankheitszeichen sie "nicht vertragen" macht (Entscheid 6a). */
const KRANK_DANACH_TAGE = 3;

/**
 * Kriterium 3: die woechentliche Schwelleneinheit wird problemlos vertragen — in
 * jeder Woche des Fensters steht eine, und jede ist erledigt (nicht ausgelassen,
 * nicht abgebrochen), ohne Krankheits- oder Belastungswarnung danach (Entscheid 6a:
 * ein Krankheitszeichen in den drei Tagen danach, ein muskuloskelettales Warnzeichen
 * in ihrer Woche). Bei Neulingen die Tempo-Einheit, alle 2-3 Wochen eine.
 */
function kriteriumSchwelle(e: FundamentEingabe, art: FundamentEintrag["art"], von: string, bis: string, msk: readonly string[]): Kriterium {
  if (e.sport && NUR_KRITERIUM_1.has(e.sport)) return { stand: "passt-nicht", text: "Schwelleneinheit: kein Ausdauer-Kriterium fuer diese Sportart" };
  if (!e.einhaltung) return { stand: "nicht-messbar", text: "Schwelleneinheit: in diesem Zug nicht geladen", wartet: true };
  const luecke = wochenOhneZeilen(e.einhaltung, von, bis);
  if (luecke.length > 0) return wartend(art === "einsteiger" ? "Tempo-Einheit" : "Schwelleneinheit", luecke);
  const tage = e.einhaltung.filter((t) => t.date >= von && t.date <= bis);
  const harte = tage.filter((t) => t.sessionTyp === "schwelle" || t.sessionTyp === "hit" || FELDTEST.test(`${t.title ?? ""} ${t.detail ?? ""}`));
  const name = art === "einsteiger" ? "Tempo-Einheit" : "Schwelleneinheit";
  const schlecht = harte.filter((t) => t.outcome === "ausgefallen" || t.outcome === "teilweise");
  if (schlecht.length > 0) {
    return { stand: "nicht-erfuellt", text: `${name}: ${schlecht.map((t) => `${kurz(t.date)} ${t.outcome}`).join(", ")}` };
  }
  // Vertragen? Kein Krankheitszeichen in den Tagen danach, kein Belastungs-Warnzeichen in ihrer Woche.
  const krank = new Set(e.krankTage ?? []);
  for (const t of harte) {
    const danach = Array.from({ length: KRANK_DANACH_TAGE }, (_, i) => shiftIsoDate(t.date, i + 1)).find((d) => krank.has(d));
    if (danach) return { stand: "nicht-erfuellt", text: `${name}: nach der Einheit am ${kurz(t.date)} Krankheitszeichen am ${kurz(danach)} — nicht problemlos vertragen` };
    const woche = msk.find((m) => t.date >= m && t.date <= shiftIsoDate(m, 6));
    if (woche) return { stand: "nicht-erfuellt", text: `${name}: in der Woche ab ${kurz(woche)} nach der Einheit ein Belastungs-Warnzeichen — nicht problemlos vertragen` };
  }
  if (art === "einsteiger") {
    const anzahl = harte.length;
    const verlangt = Math.max(1, Math.floor(KRITERIEN_WOCHEN / NEULING_TEMPO_ALLE_WOCHEN));
    return anzahl >= verlangt
      ? { stand: "erfuellt", text: `${name}: ${anzahl} im Fenster, alle erledigt` }
      : { stand: "nicht-erfuellt", text: `${name}: ${anzahl} im Fenster — vorgesehen ist eine alle ${NEULING_TEMPO_ALLE_WOCHEN} Wochen` };
  }
  const ohne: string[] = [];
  for (let m = von; m <= bis; m = shiftIsoDate(m, 7)) {
    if (!harte.some((t) => t.date >= m && t.date <= shiftIsoDate(m, 6))) ohne.push(kurz(m));
  }
  return ohne.length === 0
    ? { stand: "erfuellt", text: `${name}: in jeder der ${KRITERIEN_WOCHEN} Wochen eine, alle erledigt` }
    : { stand: "nicht-erfuellt", text: `${name}: keine in der Woche ab ${ohne.join(", ")}` };
}

/**
 * Wo steht die Fundamentphase? Reine Rechnung; was daraus zu tun ist, steht in
 * `aktion` — ausgefuehrt nur von lib/fundamentPflege.ts.
 */
export function fundamentLage(e: FundamentEingabe): FundamentLage {
  const { eintrag, abgeleitet } = fundamentEintragAus(e);
  const steuerung = fundamentSteuerungAus(e);
  // Eine lange Pause NACH dem Kontostart, juenger als der Eintrag: die Planpflege
  // beginnt damit eine neue Phase. Bis dahin steht sie hier als Hinweis.
  const pause = neuePauseAus(e);
  const beginnen = pause ? ({ art: "beginnen", beginn: pause.beginn, pauseWochen: pause.pauseWochen } as const) : null;
  const pauseSatz = pause
    ? `\nLANGE PAUSE ERKANNT: ${pause.pauseWochen} Wochen ohne Einheit, erste Einheit danach am ${mitJahr(pause.beginn)}. Die Planpflege beginnt damit die Fundamentphase (Wiedereinstieg); bis dahin gilt der kurze Wiedereinstieg.`
    : "";
  const leer = { woche: null, ohneIntensitaetBis: null, fenster: null, kriterien: null, verlaengertBis: null, entscheid: null, aktion: beginnen, steuerung };
  if (!eintrag) {
    return { laeuft: false, eintrag: null, abgeleitet: false, ...leer, text: `Keine Fundamentphase. Level: ${e.level}.${pauseSatz}` };
  }
  // Ein Einsteiger, dessen Level ein anderer gesetzt hat, ist mit diesem Wechsel fertig.
  const endeDurchLevel = eintrag.art === "einsteiger" && e.level !== "einsteiger" && !eintrag.ende;
  if (eintrag.ende || endeDurchLevel || eintrag.beginn > e.heute) {
    const ende = eintrag.ende ? ` beendet am ${mitJahr(eintrag.ende.am)} (${eintrag.ende.grund})` : endeDurchLevel ? " beendet durch den Wechsel des Levels" : " beginnt erst";
    return {
      laeuft: false,
      eintrag,
      abgeleitet,
      ...leer,
      text:
        // Der Eintrag traegt nur seinen Widerspruch (fundamentAenderung keinePause): eine Phase gab es nie.
        eintrag.ohnePauseBis && eintrag.ende?.am === eintrag.beginn
          ? `Keine Fundamentphase. Level: ${e.level}.${pauseSatz}`
          : `Keine laufende Fundamentphase. Die letzte (${eintrag.art}, seit ${mitJahr(eintrag.beginn)})${ende}; seither gilt die regulaere Steuerung.${pauseSatz}`,
    };
  }

  const tage = tageZwischen(eintrag.beginn, e.heute);
  const woche = Math.floor(tage / 7) + 1;
  const ohneIntensitaetBis = eintrag.art === "wiedereinstieg" ? shiftIsoDate(eintrag.beginn, OHNE_INTENSITAET_TAGE - 1) : null;
  const ohneJetzt = ohneIntensitaetBis && e.heute <= ohneIntensitaetBis ? ohneIntensitaetBis : null;

  // Das Fenster: die vier ganzen Wochen vor der laufenden — erst, wenn die Phase sie
  // ganz abdeckt (beim Wiedereinstieg erst nach den zwei Wochen ohne Intensitaet).
  const bis = shiftIsoDate(wochenMontag(e.heute), -1);
  const von = shiftIsoDate(wochenMontag(e.heute), -7 * KRITERIEN_WOCHEN);
  const fruehestens = ersterZaehlMontag(eintrag);
  const fenster = von >= fruehestens ? { von, bis } : null;
  // Die Wochen mit muskuloskelettalem Warnzeichen — einmal gerechnet, fuer Kriterium 1
  // (keine Woche damit) und Kriterium 3 (nach der Schwelleneinheit keines).
  const msk = fenster && e.einheiten ? mskWochen(e.einheiten, e.settings, fenster.von, fenster.bis) : [];
  const kriterien = fenster
    ? {
        erfuellung: kriteriumErfuellung(e, fenster.von, fenster.bis, msk),
        grundlage: kriteriumGrundlage(e, fenster.von, fenster.bis),
        schwelle: kriteriumSchwelle(e, eintrag.art, fenster.von, fenster.bis, msk),
      }
    : null;

  const verlaengerung = geltendeVerlaengerung(eintrag, e.heute);
  const verlaengertBis = verlaengerung?.bis ?? null;

  // ── Entscheid und Ende ────────────────────────────────────────────────────
  let entscheid: FundamentLage["entscheid"] = null;
  let aktion: FundamentLage["aktion"] = null;
  const stand = kriterien ? [kriterien.erfuellung.stand, kriterien.grundlage.stand, kriterien.schwelle.stand] : [];
  // Automatisch endet die Phase nur, wenn ALLE drei erfuellt sind. Passt eins nicht zur
  // Sportart oder ist nicht messbar, wird stattdessen der Entscheid faellig (Entscheid 5).
  const alleErfuellt = kriterien != null && stand.every((s) => s === "erfuellt");
  // Wartet ein Kriterium auf Daten, die WIR nicht haben (Planzeilen, ein Zug ohne
  // Ladung), entscheidet nichts aus den Kriterien — weder Ende noch Entscheid.
  const wartet = kriterien != null && [kriterien.erfuellung, kriterien.grundlage, kriterien.schwelle].some((k) => k.wartet);
  const offenOhneMessung = kriterien != null && !wartet && !stand.includes("nicht-erfuellt") && stand.some((s) => s === "nicht-messbar" || s === "passt-nicht");

  if (alleErfuellt) {
    // Kriterien vor Kalender (Entscheid 1a, 11.4 "endet, sobald …"): auch waehrend einer
    // begruendeten Verlaengerung — sie war fuer "noch nicht", nicht gegen das Ende.
    aktion = { art: "beenden", grund: "kriterien" };
  } else if (!verlaengerung) {
    // Ein gespeicherter Entscheid laeuft mit seiner Frist — ausser eine Verlaengerung kam danach.
    const gespeichert = eintrag.entscheid ?? null;
    const nachVerlaengert = gespeichert && (eintrag.verlaengerungen ?? []).some((v) => v.am >= gespeichert.seit);
    if (gespeichert && !nachVerlaengert) {
      const endetAm = shiftIsoDate(gespeichert.seit, ENTSCHEID_FRIST_TAGE);
      if (e.heute > shiftIsoDate(endetAm, ENTSCHEID_NACHLAUF_TAGE)) {
        // Die Frist lief ab, waehrend die Planpflege ruhte (Abo-Pause, abgelaufene
        // Probezeit, Notbremse, Ausfall): der Athlet konnte nicht antworten. Der Entscheid
        // beginnt neu, mit neuer Frage und neuer Frist — sonst endete die Phase in der
        // ersten Nacht danach "ohne Antwort" (Pruefer-Befund 11.11.2026).
        entscheid = { seit: e.heute, grund: gespeichert.grund, endetAm: shiftIsoDate(e.heute, ENTSCHEID_FRIST_TAGE) };
        aktion = { art: "entscheid-vermerken", grund: gespeichert.grund };
      } else {
        entscheid = { seit: gespeichert.seit, grund: gespeichert.grund, endetAm };
        if (e.heute >= endetAm) aktion = { art: "beenden", grund: "ohne-antwort" };
      }
    } else {
      // Neu faellig? Kriterien ohne Messung (Entscheid 5) oder die Zeit (Entscheid 3).
      const grenze = eintrag.art === "einsteiger" && tage < NEULING_ENTSCHEID_NACH_WOCHEN * 7 ? ENTSCHEID_NACH_WOCHEN : eintrag.art === "einsteiger" ? NEULING_ENTSCHEID_NACH_WOCHEN : ENTSCHEID_NACH_WOCHEN;
      const zeitGrund = tage >= grenze * 7 ? (grenze === NEULING_ENTSCHEID_NACH_WOCHEN ? "zwoelf-monate" : "sechs-monate") : null;
      const grund = offenOhneMessung ? "nicht-messbar" : zeitGrund;
      if (grund) {
        entscheid = { seit: e.heute, grund, endetAm: shiftIsoDate(e.heute, ENTSCHEID_FRIST_TAGE) };
        aktion = { art: "entscheid-vermerken", grund };
      }
    }
  }

  const laeuft = !(aktion?.art === "beenden");
  return {
    laeuft,
    eintrag,
    abgeleitet,
    woche,
    ohneIntensitaetBis: ohneJetzt,
    fenster,
    kriterien,
    verlaengertBis,
    entscheid,
    // Eine neue lange Pause geht allem vor: sie ersetzt die laufende Phase.
    aktion: beginnen ?? aktion,
    steuerung,
    text: fundamentText({ eintrag, woche, ohneJetzt, fenster, kriterien, verlaengertBis, entscheid, aktion, laeuft, heute: e.heute }) + pauseSatz,
  };
}

const GRUND_TEXT: Record<string, string> = {
  "nicht-messbar": "die Kriterien lassen sich nicht alle messen — die messbaren sind erfuellt",
  "sechs-monate": "die Phase laeuft seit rund sechs Monaten",
  "zwoelf-monate": "die Phase laeuft seit zwoelf Monaten",
};

function fundamentText(x: {
  eintrag: FundamentEintrag;
  woche: number;
  ohneJetzt: string | null;
  fenster: FundamentLage["fenster"];
  kriterien: FundamentLage["kriterien"];
  verlaengertBis: string | null;
  entscheid: FundamentLage["entscheid"];
  aktion: FundamentLage["aktion"];
  laeuft: boolean;
  heute: string;
}): string {
  const { eintrag } = x;
  const art =
    eintrag.art === "wiedereinstieg"
      ? `Wiedereinstieg nach langer Pause${eintrag.pauseWochen ? ` (${eintrag.pauseWochen} Wochen)` : ""}`
      : "Einsteiger (echter Neuling)";
  const zeilen = [`AKTIV: ${art}, seit ${mitJahr(eintrag.beginn)}, Woche ${x.woche}. Quelle: ${eintrag.quelle}.`];
  // Was diese Woche gilt (lib/fundamentSteuerung, Phase 4) — hier die Kernsaetze.
  zeilen.push(
    eintrag.art === "wiedereinstieg"
      ? x.ohneJetzt
        ? `Diese Woche: keine Intensitaet (Schwelle/HIT) bis ${kurz(x.ohneJetzt)}, Umfang linear, hoechstens +10 % je Woche, kein Blockzyklus.`
        : `Diese Woche: genau EINE Schwelleneinheit, keine Formate ueber der Schwelle, Umfang linear (hoechstens +10 % je Woche), kein Blockzyklus, Feldtest alle 4 Wochen.`
      : `Diese Woche: Einsteiger-Formen (Steigerungslaeufe oder Antritte, alle 2-3 Wochen eine moderate Tempo-Einheit), lineare Steigerung hoechstens +10 % je Woche, kein Blockzyklus, Feldtest alle 4 Wochen. Fundament heisst nie monatelang nichts oberhalb der Grundlage.`,
  );
  if (!x.fenster || !x.kriterien) {
    zeilen.push(`Kriterien: noch nicht pruefbar — sie gelten ueber ${KRITERIEN_WOCHEN} ganze Wochen${eintrag.art === "wiedereinstieg" ? " nach den zwei Wochen ohne Intensitaet" : ""}. Erste Pruefung: ${mitJahr(naechstePruefung(eintrag, x.heute))}.`);
  } else {
    const k = x.kriterien;
    zeilen.push(`Kriterien (Wochen ${kurz(x.fenster.von)} bis ${kurz(x.fenster.bis)}): 1. ${k.erfuellung.text} [${k.erfuellung.stand}]. 2. ${k.grundlage.text} [${k.grundlage.stand}]. 3. ${k.schwelle.text} [${k.schwelle.stand}]. Naechste Pruefung: ${mitJahr(naechstePruefung(eintrag, x.heute))}.`);
  }
  if (x.verlaengertBis) {
    const v = (eintrag.verlaengerungen ?? []).at(-1);
    zeilen.push(`Begruendet verlaengert bis ${mitJahr(x.verlaengertBis)}${v ? ` ("${v.grund}")` : ""}.`);
  }
  if (x.aktion?.art === "beenden") {
    zeilen.push(
      x.aktion.grund === "kriterien"
        ? `ENDE: alle Kriterien erfuellt — die Phase endet heute${eintrag.art === "einsteiger" ? ", das Level wird Amateur" : ""}, danach gilt die regulaere Steuerung. Sag es dem Athleten in Klartext.`
        : `ENDE: der Entscheid war seit ${kurz(x.entscheid!.seit)} faellig und blieb ohne begruendete Verlaengerung — die Phase endet heute${eintrag.art === "einsteiger" ? ", das Level wird Amateur" : ""}.`,
    );
  } else if (x.entscheid) {
    zeilen.push(
      `ENTSCHEID FAELLIG seit ${kurz(x.entscheid.seit)}: ${GRUND_TEXT[x.entscheid.grund] ?? x.entscheid.grund}. Frag den Athleten: beenden, oder verlaengern mit Grund und Datum` +
        (eintrag.art === "einsteiger" && x.entscheid.grund === "sechs-monate" ? ` ("laeuft planmaessig" ist bei einem Neuling ein Grund)` : "") +
        `. Ohne Antwort endet die Phase am ${mitJahr(x.entscheid.endetAm)}. Es gibt keine stille Verlaengerung.`,
    );
  }
  zeilen.push(
    "Diese Phase steht NUR hier, gerechnet — nie im Gedaechtnis. Beginn, Verlaengerung und Ende setzt du ueber update_athlete_settings (fundament), nie als Notiz; eine Verlaengerung braucht Grund und Datum.",
  );
  return zeilen.join("\n");
}

// ── Der Waechter (R-86, "Fundament-Fallen-Guard") ───────────────────────────

/** "Mehr als 12 Wochen ohne einen einzigen Z4/Z5-Reiz" (11.4). */
export const WAECHTER_WOCHEN = 12;

export type Waechter = {
  /** Meldet der Waechter? Nur bei tragender Messung und unauffaelligen Signalen. */
  aktiv: boolean;
  /** Der letzte Reiz mit Dosis (gemessen oder geplant und nicht ausgefallen) — null, wenn keiner im Fenster. */
  letzterReiz: string | null;
  /** Warum er schweigt, obwohl kein Reiz da ist (Krankheit, Pause, Belastung, Verlaengerung). */
  schweigtWeil: string | null;
  /**
   * Die Zeit ohne Reiz ist eine Luecke in den Daten: er hat trainiert, ohne alles aufzuzeichnen. Eine Meldung,
   * die schon steht, stimmt dann nicht und wird zurueckgenommen (lib/fundamentPflege.ts).
   */
  ausLuecke?: boolean;
  text: string;
};

/**
 * Unabhaengig von Level und Phase: mehr als zwoelf Wochen ohne einen einzigen Reiz
 * ab der Schwelle, bei unauffaelligen Signalen — dann ist die Vorsichtsphase eine
 * Falle geworden (11.4). Was ein Reiz ist, sagt lib/reiz.ts (Steuergroesse der
 * Sportart, Mindestdosis, sonst der Plan). Ohne tragende Messung ist "kein Reiz"
 * keine Aussage — dann steht "nicht messbar", nie ein Alarm.
 */
export function waechterAus(a: {
  verlauf: ReizVerlauf | null;
  /** Die Signale, bei denen eine lange Zeit ohne Reiz Absicht ist. */
  krank: boolean;
  pause: boolean;
  belastungsWarnung: boolean;
  verlaengert: boolean;
}): Waechter {
  const v = a.verlauf;
  if (!v) return { aktiv: false, letzterReiz: null, schweigtWeil: null, text: "In dieser Nachricht nicht gerechnet (die Einheiten sind hier nicht geladen)." };
  if (v.letzterReiz) {
    return {
      aktiv: false,
      letzterReiz: v.letzterReiz,
      schweigtWeil: null,
      text: `Letzter Reiz ab der Schwelle mit Dosis: ${mitJahr(v.letzterReiz)} (vor ${v.tageOhne} Tagen${v.letzteQuelle === "plan" ? ", laut Plan" : ""}). Unauffaellig.`,
    };
  }
  if (!v.aussagekraeftig) {
    return {
      aktiv: false,
      letzterReiz: null,
      schweigtWeil: null,
      ausLuecke: v.lueckeBis != null,
      text:
        `Nicht messbar: ${v.einheiten} Einheiten in ${WAECHTER_WOCHEN} Wochen, davon ${v.messbar} mit einer Steuergroesse (Pace, Leistung, Puls gegen die Schwelle)` +
        (v.lueckeBis
          ? `. Bis ${mitJahr(v.lueckeBis)} hat er nach eigenen Worten trainiert, ohne alles aufzuzeichnen`
          : v.datenSeit
            ? `, Aufzeichnung seit ${mitJahr(v.datenSeit)}`
            : "") +
        `. "Kein Reiz" ist damit keine Aussage ueber das Training.`,
    };
  }
  const grund = a.krank ? "Krankheitszeichen" : a.pause ? "Trainingspause" : a.belastungsWarnung ? "Belastungswarnung" : a.verlaengert ? "begruendete Verlaengerung der Fundamentphase" : null;
  if (grund) {
    return { aktiv: false, letzterReiz: null, schweigtWeil: grund, text: `Seit mehr als ${WAECHTER_WOCHEN} Wochen kein Reiz ab der Schwelle — derzeit erklaert (${grund}), deshalb keine Meldung.` };
  }
  return {
    aktiv: true,
    letzterReiz: null,
    schweigtWeil: null,
    text:
      `FUNDAMENT-FALLE (R-86): mehr als ${WAECHTER_WOCHEN} Wochen ohne einen einzigen Reiz ab der Schwelle (15 Min an oder 12 Min ueber der Schwelle in einer Einheit), bei unauffaelligen Signalen. ` +
      `Laeuft eine Fundamentphase, pruef ihre Kriterien; sonst gehoert wieder ein Reiz in den Plan. Sag es dem Athleten in Klartext und begruende es nicht mit einem Etikett aus dem Gedaechtnis.`,
  };
}

/**
 * Der Auftrag ans Ende des Kontexts jedes Neuaufbaus (auch der Wochenplanung), solange die Phase
 * laeuft — dasselbe Muster wie gemeinsameTermineAuftrag und wochenvertragAuftrag.
 */
export function fundamentAuftrag(s: FundamentSteuerung): string {
  if (!s.laeuft || !s.art || !s.beginn) return "";
  const kopf = `\n\n## Fundamentphase — gilt fuer diese Planung (gerechnet, R-86)\n`;
  if (s.art === "wiedereinstieg") {
    return (
      kopf +
      `Langer Wiedereinstieg seit ${mitJahr(s.beginn)}. KEIN Blockzyklus; der Umfang steigt linear, hoechstens +10 % je Woche gegenueber der Vorwoche. ` +
      (s.ohneIntensitaetBis ? `Bis ${kurz(s.ohneIntensitaetBis)} keine Intensitaet (Schwelle/HIT). Danach ` : "") +
      `GENAU EINE Schwelleneinheit je Kalenderwoche (sessionTyp "schwelle", arbeitMin mindestens 15) und NICHTS ueber der Schwelle — kein sessionTyp "hit", keine VO2max-Formate, auch nicht fuer Masters. ` +
      `Alle 4 Wochen ersetzt ein Feldtest die Schwelleneinheit — er steht als sessionTyp "schwelle" mit arbeitMin (die Testdauer) im Plan. Die Phase endet ueber ihre Kriterien, nicht durch dich.`
    );
  }
  return (
    kopf +
    `Einsteiger-Fundament seit ${mitJahr(s.beginn)}. KEIN Blockzyklus; lineare Steigerung, hoechstens +10 % je Woche. ` +
    `Einsteiger-Formen von Anfang an: Steigerungslaeufe oder lockere Antritte am Ende lockerer Einheiten (z1z2), alle 2-3 Wochen eine moderate Tempo-Einheit (sessionTyp "schwelle", mit arbeitMin). ` +
    `Fundament heisst nie monatelang nichts oberhalb der Grundlage. Alle 4 Wochen ein kurzer Standardtest.`
  );
}

/** Welche Testart und welcher Takt waehrend der Phase gilt (R-39: 4 Wochen im Wiedereinstieg und Aufbau). */
export function testTaktFuer(level: Level, s: FundamentSteuerung): { level: Level; intervallWochen?: number } {
  if (!s.laeuft) return { level };
  return { level: level === "einsteiger" ? "einsteiger" : "amateur", intervallWochen: 4 };
}

// ── Aenderungen ueber das Werkzeug (update_athlete_settings, Feld "fundament") ──

export type FundamentWerkzeugEingabe = { aktion?: string; pauseWochen?: number; bis?: string; grund?: string };

/**
 * Was eine Aenderung durch den Coach bewirkt — geprueft im Code, nie im Prompt:
 *   beginnen    nur ohne laufende Phase, nur fuer einen Wiedereinstieg ab 12 Wochen
 *               Pause (darunter gilt der kurze automatisch), nie fuer einen Neuling;
 *   verlaengern nur mit Grund UND Datum, hoechstens 12 Wochen — ein Neuling bis zum
 *               12-Monats-Punkt ("laeuft planmaessig" ist bei ihm ein Grund);
 *   beenden     nur mit Grund; beim Einsteiger wird das Level Amateur (Entscheid 1);
 *   keinePause  er hat trainiert, nur nicht aufgezeichnet: bis heute ist keine Luecke eine
 *               Pause. Auch bevor die Planpflege die Phase beginnt, sonst sagte sie ihm kurz
 *               nach seinem Widerspruch wieder dasselbe (27.12.2026). Die Phase eines
 *               Neulings haengt nicht an einer Pause und laeuft weiter.
 * Es gibt keine stille Verlaengerung: ohne Datum keine.
 */
export function fundamentAenderung(a: {
  eintrag: FundamentEintrag | null | undefined;
  level: Level;
  setupAm: string | null;
  heute: string;
  eingabe: FundamentWerkzeugEingabe;
}): { ok: true; eintrag: FundamentEintrag; level?: Level; text: string } | { ok: false; text: string } {
  const s = fundamentSteuerungAus({ eintrag: a.eintrag ?? null, level: a.level, setupAm: a.setupAm, heute: a.heute });
  const { eintrag } = fundamentEintragAus({ eintrag: a.eintrag ?? null, level: a.level, setupAm: a.setupAm });
  const grund = (a.eingabe.grund ?? "").trim();
  switch (a.eingabe.aktion) {
    case "beginnen": {
      const wochen = Math.round(Number(a.eingabe.pauseWochen));
      if (!Number.isFinite(wochen) || wochen < FUNDAMENT_PAUSE_WOCHEN) {
        return { ok: false, text: `Fundamentphase NICHT begonnen: sie gilt ab ${FUNDAMENT_PAUSE_WOCHEN} Wochen Pause (genannt: ${a.eingabe.pauseWochen ?? "nichts"}). Eine kuerzere Pause ist der kurze Wiedereinstieg — der gilt automatisch aus den Trainingstagen.` };
      }
      if (a.level === "einsteiger") {
        return { ok: false, text: "Fundamentphase NICHT begonnen: ein Neuling hat keinen Wiedereinstieg. Hat er schon Jahre trainiert, stell zuerst das Level auf amateur und beginne dann den Wiedereinstieg." };
      }
      if (s.laeuft) return { ok: false, text: `Fundamentphase laeuft schon (${s.art}, seit ${mitJahr(s.beginn!)}) — nichts geaendert.` };
      return {
        ok: true,
        eintrag: { art: "wiedereinstieg", beginn: a.heute, quelle: "athlet", pauseWochen: wochen },
        text: `Fundamentphase (Wiedereinstieg nach ${wochen} Wochen Pause) beginnt heute: zwei Wochen ohne Intensitaet, danach genau eine Schwelleneinheit je Woche, kein Blockzyklus — bis die Kriterien erfuellt sind.`,
      };
    }
    case "verlaengern": {
      if (!s.laeuft || !eintrag) return { ok: false, text: "Es laeuft keine Fundamentphase — nichts zu verlaengern." };
      if (grund.length < 3) return { ok: false, text: "Verlaengerung NICHT gespeichert: sie braucht einen Grund in den Worten des Athleten." };
      const bis = a.eingabe.bis ?? "";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(bis) || bis <= a.heute) {
        return { ok: false, text: `Verlaengerung NICHT gespeichert: sie braucht ein Datum nach heute (YYYY-MM-DD), bis wann sie gilt. Eine stille Verlaengerung gibt es nicht.` };
      }
      const neuling = eintrag.art === "einsteiger" && tageZwischen(eintrag.beginn, a.heute) < NEULING_ENTSCHEID_NACH_WOCHEN * 7;
      const spaetestens = neuling ? shiftIsoDate(eintrag.beginn, NEULING_ENTSCHEID_NACH_WOCHEN * 7 - 1) : shiftIsoDate(a.heute, VERLAENGERUNG_MAX_TAGE);
      if (bis > spaetestens) {
        return { ok: false, text: `Verlaengerung NICHT gespeichert: hoechstens bis ${mitJahr(spaetestens)} — danach wird neu entschieden, nie still verlaengert.` };
      }
      return {
        ok: true,
        eintrag: { ...eintrag, verlaengerungen: [...(eintrag.verlaengerungen ?? []), { am: a.heute, bis, grund }] },
        text: `Fundamentphase begruendet verlaengert bis ${mitJahr(bis)} ("${grund}").`,
      };
    }
    case "beenden": {
      if (!s.laeuft || !eintrag) return { ok: false, text: "Es laeuft keine Fundamentphase — nichts zu beenden." };
      if (grund.length < 3) return { ok: false, text: "Fundamentphase NICHT beendet: das Ende braucht einen Grund in den Worten des Athleten." };
      return {
        ok: true,
        eintrag: { ...eintrag, ende: { am: a.heute, grund: "athlet" } },
        ...(eintrag.art === "einsteiger" ? { level: "amateur" as Level } : {}),
        text: `Fundamentphase beendet ("${grund}")${eintrag.art === "einsteiger" ? " — das Level ist jetzt Amateur" : ""}; ab jetzt gilt die regulaere Steuerung.`,
      };
    }
    case "keinePause": {
      if (grund.length < 3) return { ok: false, text: "NICHT festgehalten: es braucht als grund seine Worte, was er in dieser Zeit trainiert hat." };
      const ende = { am: a.heute, grund: "athlet" as const };
      const laeuftNachPause = s.laeuft && s.art === "wiedereinstieg";
      return {
        ok: true,
        eintrag: { ...(eintrag ?? { art: "wiedereinstieg", beginn: a.heute, quelle: "athlet", ende }), ohnePauseBis: a.heute, ...(laeuftNachPause ? { ende } : {}) },
        text:
          `Festgehalten: die Luecke in den Aufzeichnungen war keine Pause ("${grund}"). Kein Wiedereinstieg` +
          `${laeuftNachPause ? ", und die Fundamentphase ist beendet" : ""}; ab jetzt gilt die regulaere Steuerung.`,
      };
    }
    default:
      return { ok: false, text: `Fundamentphase: unbekannte Aktion "${a.eingabe.aktion ?? ""}" — erlaubt sind beginnen, verlaengern, beenden, keinePause.` };
  }
}

/**
 * Ein Levelwechsel ueber das Werkzeug traegt die Phase mit: auf "einsteiger" beginnt
 * eine neue Einsteiger-Phase ab heute (nicht ab der Einrichtung, die Monate her sein
 * kann), weg von "einsteiger" endet eine laufende. null = nichts zu schreiben.
 */
export function fundamentNachLevelwechsel(a: {
  eintrag: FundamentEintrag | null | undefined;
  alt: Level;
  neu: Level;
  setupAm: string | null;
  heute: string;
}): FundamentEintrag | null {
  if (a.alt === a.neu) return null;
  if (a.neu === "einsteiger") return { art: "einsteiger", beginn: a.heute, quelle: "athlet", ...(a.eintrag?.ohnePauseBis ? { ohnePauseBis: a.eintrag.ohnePauseBis } : {}) };
  const s = fundamentSteuerungAus({ eintrag: a.eintrag ?? null, level: a.alt, setupAm: a.setupAm, heute: a.heute });
  if (!s.laeuft || s.art !== "einsteiger") return null;
  const { eintrag } = fundamentEintragAus({ eintrag: a.eintrag ?? null, level: a.alt, setupAm: a.setupAm });
  return eintrag ? { ...eintrag, ende: { am: a.heute, grund: "level" } } : null;
}

// ── Was /plan zeigt ─────────────────────────────────────────────────────────

const wochentagLang = (iso: string) => {
  const t = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"][new Date(`${iso}T12:00:00Z`).getUTCDay()];
  return `${t}, ${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}.`;
};

/**
 * Die Hinweise auf /plan — nur aus dem, was die Planpflege gespeichert hat (Eintrag,
 * vermerkter Entscheid, gemeldeter Waechter). /plan rechnet keine eigene Lage: sonst
 * saehe die Seite eine andere als Planung und Chat. In den Worten des Athleten, mit
 * Umlauten, ohne Regelnummer.
 */
export function fundamentHinweise(a: {
  steuerung: FundamentSteuerung;
  eintrag: FundamentEintrag | null | undefined;
  waechterGemeldet: boolean;
  heute: string;
  /** Die Hauptsportart: bei Motocross, Fussball und Fitness zaehlt nur das erste Kriterium. */
  sport?: string | null;
}): { art: "info" | "warnung"; dringend: boolean; text: string }[] {
  const out: { art: "info" | "warnung"; dringend: boolean; text: string }[] = [];
  const s = a.steuerung;
  if (s.laeuft && s.beginn && s.art) {
    const e = a.eintrag?.entscheid ?? null;
    const nachVerlaengert = e && (a.eintrag?.verlaengerungen ?? []).some((v) => v.am >= e.seit);
    const entscheid = e && !nachVerlaengert ? e : null;
    // Mit einem faelligen Entscheid zaehlt dessen Frist, sie steht in der Zeile darunter.
    // Das Datum bringt seinen Punkt mit ("Montag, 25.1.").
    const ende = `Sie endet, sobald ${endeBedingung(s.art, a.sport)}.${entscheid ? "" : ` Nächste Prüfung: ${wochentagLang(naechstePruefung({ art: s.art, beginn: s.beginn }, a.heute))}`}`;
    out.push({
      art: "info",
      dringend: false,
      text:
        s.art === "wiedereinstieg"
          ? `Du bist seit ${wochentagLang(s.beginn)} in der Fundamentphase nach deiner Pause: ` +
            (s.ohneIntensitaetBis
              ? `bis ${wochentagLang(s.ohneIntensitaetBis)} nur lockere Einheiten, danach eine Schwelleneinheit pro Woche.`
              : "eine Schwelleneinheit pro Woche, noch nichts darüber, ein ruhiger Aufbau.") +
            ` ${ende}`
          : `Du bist seit ${wochentagLang(s.beginn)} in der Fundamentphase für Einsteiger: lockere Einheiten mit Steigerungen, alle zwei bis drei Wochen ein Tempo, ein ruhiger Aufbau. ${ende}`,
    });
    if (entscheid) {
      out.push({
        art: "warnung",
        dringend: true,
        // Das Datum endet mit seinem Punkt ("Sonntag, 22.11.") — er schliesst auch den Satz.
        text: `Für deine Fundamentphase ist ein Entscheid fällig: beenden, oder mit einem Grund verlängern? Sag es dem Coach im Chat. Ohne Antwort endet sie am ${wochentagLang(shiftIsoDate(entscheid.seit, ENTSCHEID_FRIST_TAGE))}`,
      });
    }
  }
  if (a.waechterGemeldet) {
    out.push({
      art: "warnung",
      dringend: true,
      text: "Seit über zwölf Wochen war keine Einheit an oder über der Schwelle dabei. Sprich mit dem Coach darüber, ob wieder etwas Intensität dazukommt.",
    });
  }
  return out;
}
