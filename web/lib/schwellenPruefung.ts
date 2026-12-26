// Eine neue Schwelle gegen den Vorwert und die eigenen Leistungen pruefen, BEVOR sie gilt.
//
// ── DER ANLASS (Auftrag «Stabilisierung nach Audit», 22.12.2026, R-126) ─
// Ein voll gelaufener 20-Minuten-Test ergab einen Schwellenpuls deutlich unter dem alten, obwohl
// der Athlet schneller lief als vorher. Gespeichert wurde beides, und jede Zone verschob sich.
// SCHWELLEN_GRENZEN (lib/thresholds.ts) faengt nur Unsinn ab: beide Werte sind plausible Pulse.
//
// ── DIE REGEL ───────────────────────────────────────────────────────────────
// Weicht ein neuer Wert zu stark vom Vorwert ab, geht er gegen die Richtung der Leistung oder
// widerspricht er den Aufzeichnungen der letzten Wochen, wird er NICHT uebernommen. Er wartet als
// `__offen` in den Leistungseinstellungen, und der Coach fragt einmal nach. Uebernommen wird er
// erst, wenn der Athlet danach geschrieben hat. Was der Athlet selbst ins Formular tippt, ist
// seine Bestaetigung und wartet nicht (lib/schwellenFormular.ts).
//
// Solange die Frage zu Pace oder FTP nach einem Test offen ist, gibt es keine Baender daraus:
// Vorgaben nach Anstrengung (lib/zielBaender.ts, `ohne`).
//
// Rein, ohne Datenbank.

import type { PerformanceSettings, SchwelleOffen } from "@/db/schema";
import { formatPace } from "./analyticsShaping";
import { STARTWERTE } from "./startwerte";
import { schwellenWidersprueche, type WiderspruchEinheit } from "./schwellenWiderspruch";
import { FELD_SPORT, SCHWELLEN_GRENZEN, TEST_PROTOKOLLE, type SchwellenFeld, type TestProtokoll } from "./thresholds";
import { shiftIsoDate } from "./time";
import { classifySport } from "./trainingLoad";

const PULS_FELDER: ReadonlySet<SchwellenFeld> = new Set(["lthrRun", "lthrRide"]);
/** Die Leistung derselben Sportart, an der sich die Richtung des Pulses misst. */
const LEISTUNG_ZU_PULS: Partial<Record<SchwellenFeld, SchwellenFeld>> = { lthrRun: "thresholdPaceMinPerKm", lthrRide: "ftpWatts" };

export const FELD_NAME: Record<SchwellenFeld, string> = {
  ftpWatts: "FTP",
  lthrRide: "Schwellenpuls Rad",
  lthrRun: "Schwellenpuls Laufen",
  strydCpWatts: "Laufleistung (CP)",
  thresholdPaceMinPerKm: "Schwellenpace",
};

export function schwellenText(feld: SchwellenFeld, wert: number): string {
  if (feld === "thresholdPaceMinPerKm") return formatPace(wert);
  return PULS_FELDER.has(feld) ? `${wert} bpm` : `${wert} W`;
}

/**
 * Der Vorwert, wie ihn die HEUTIGE Umrechnung ergaebe. Bis zum 23.12.2026 galt fuer den reinen
 * 20-Minuten-Lauftest 98 % auch auf das Tempo; ein Wert von damals ist rund 3 % zu schnell. Ohne
 * diese Umrechnung hielte die Pruefung den naechsten Test fuer einen Einbruch, der keiner ist.
 */
export function vergleichbarerVorwert(bisher: PerformanceSettings | null | undefined, feld: SchwellenFeld): number | null {
  const wert = bisher?.[feld];
  if (typeof wert !== "number" || !(wert > 0)) return null;
  if (feld !== "thresholdPaceMinPerKm") return wert;
  const p = bisher?.paceProtokoll;
  if (!p || p.wert !== wert || !Object.prototype.hasOwnProperty.call(TEST_PROTOKOLLE, p.protokoll)) return wert;
  if (p.protokoll !== "20min_lauf") return wert;
  const damals = p.faktor ?? ALTER_LAUF_FAKTOR;
  const heute = TEST_PROTOKOLLE[p.protokoll as TestProtokoll].faktor;
  return Math.round(((wert * damals) / heute) * 100) / 100;
}
/** Was bis zum 23.12.2026 auf das Tempo des 20-Minuten-Lauftests angewandt wurde. */
export const ALTER_LAUF_FAKTOR = STARTWERTE.testfaktoren.lauf20MinTempoAlt;

/** +1 = die Leistung steigt, −1 = sie sinkt, 0 = gleich oder kein Vergleich. Bei der Pace ist kleiner besser. */
function richtung(feld: SchwellenFeld, alt: number | null, neu: number | null | undefined): -1 | 0 | 1 {
  if (alt == null || neu == null || neu === alt) return 0;
  const besser = feld === "thresholdPaceMinPerKm" ? neu < alt : neu > alt;
  return besser ? 1 : -1;
}

/**
 * Warum dieser Wert nicht ohne Rueckfrage gilt — oder null. `gleichzeitig` sind die anderen neuen
 * Werte desselben Tests: ein schnelleres Tempo mit deutlich tieferem Schwellenpuls passt nicht zusammen.
 */
export function pruefeNeueSchwelle(a: {
  feld: SchwellenFeld;
  neu: number;
  bisher: PerformanceSettings | null | undefined;
  gleichzeitig?: Partial<Record<SchwellenFeld, number>>;
  /** Die Aufzeichnungen; gezaehlt werden die letzten Wochen (STARTWERTE.schwelle.vergleichTage). */
  einheiten?: readonly WiderspruchEinheit[];
  heute: string;
}): string | null {
  const g = STARTWERTE.schwelle;
  const alt = vergleichbarerVorwert(a.bisher, a.feld);
  const name = FELD_NAME[a.feld];
  // Er kennt den gespeicherten Wert aus der App. Vergleicht die Pruefung mit einem umgerechneten,
  // stehen beide da — sonst nennt der Coach ihm eine Schwelle, die er nie hatte.
  const stand = a.bisher?.[a.feld];
  const vorher = alt == null ? "" : stand === alt || stand == null ? schwellenText(a.feld, alt) : `${schwellenText(a.feld, stand)} (mit der heutigen Umrechnung des Tests ${schwellenText(a.feld, alt)})`;
  const vonAuf = alt == null ? "" : `von ${vorher} auf ${schwellenText(a.feld, a.neu)}`;

  // ── 1. Gegen die Richtung der Leistung ───────────────────────────────────
  const leistung = LEISTUNG_ZU_PULS[a.feld];
  if (alt != null && leistung) {
    const altL = vergleichbarerVorwert(a.bisher, leistung);
    const neuL = a.gleichzeitig?.[leistung];
    const r = richtung(leistung, altL, neuL);
    const unterschied = a.neu - alt;
    if (r !== 0 && Math.abs(unterschied) > g.pulsRauschen && Math.sign(unterschied) !== r) {
      return `${name} ${vonAuf}, obwohl die Leistung im selben Test ${r > 0 ? "gestiegen" : "gesunken"} ist — das passt nicht zusammen`;
    }
  }

  // ── 2. Zu weit vom Vorwert weg ───────────────────────────────────────────
  if (alt != null) {
    if (PULS_FELDER.has(a.feld)) {
      const schlaege = Math.abs(a.neu - alt);
      if (schlaege > g.maxAbweichungPuls) return `${name} ${vonAuf}: ${schlaege} Schläge Unterschied`;
    } else {
      const anteil = Math.abs(a.neu - alt) / alt;
      if (anteil > g.maxAbweichungAnteil) return `${name} ${vonAuf}: ${Math.round(anteil * 1000) / 10} % Unterschied`;
    }
  }

  // ── 3. Gegen die besten Leistungen der letzten Wochen ────────────────────
  const ab = shiftIsoDate(a.heute, -g.vergleichTage);
  const neueWerte = { ...(a.bisher ?? {}), ...(a.gleichzeitig ?? {}), [a.feld]: a.neu, __bestaetigt: undefined };
  const w = schwellenWidersprueche(neueWerte, (a.einheiten ?? []).filter((e) => e.date >= ab)).find((x) => x.feld === a.feld);
  return w ? w.text.replace(/\.$/, "") : null;
}

/**
 * Ein Wert, der von selbst kommt (Garmin, Apple): nur uebernehmen, wenn er nicht springt. Ohne
 * Vorwert gilt er. Dieselben Grenzen wie oben, ohne die Aufzeichnungen.
 */
export function springtZuWeit(feld: SchwellenFeld, alt: number | null | undefined, neu: number): boolean {
  if (alt == null || !(alt > 0)) return false;
  if (PULS_FELDER.has(feld)) return Math.abs(neu - alt) > STARTWERTE.schwelle.maxAbweichungPuls;
  return Math.abs(neu - alt) / alt > STARTWERTE.schwelle.maxAbweichungAnteil;
}

/** Die offenen Fragen, die noch zum gespeicherten Stand gehoeren: ist der Vorwert ein anderer, ist die Frage erledigt. */
export function offeneSchwellen(s: PerformanceSettings | null | undefined): { feld: SchwellenFeld; offen: SchwelleOffen }[] {
  const o = s?.__offen;
  if (!o) return [];
  return (Object.keys(o) as SchwellenFeld[])
    .filter((f) => Object.prototype.hasOwnProperty.call(SCHWELLEN_GRENZEN, f) && o[f] != null && (s?.[f] ?? null) === (o[f]!.vorwert ?? null))
    .map((feld) => ({ feld, offen: o[feld]! }));
}

/**
 * Gespeicherte Werte, die der Coach selbst falsch genannt hat (lib/schwellenZweifel.ts): solange
 * derselbe Wert gilt und er ihn nicht bestaetigt hat.
 */
export function angezweifelteSchwellen(s: PerformanceSettings | null | undefined): { feld: SchwellenFeld; am: string }[] {
  const z = s?.__zweifel;
  if (!z) return [];
  return (Object.keys(z) as SchwellenFeld[])
    .filter((f) => Object.prototype.hasOwnProperty.call(SCHWELLEN_GRENZEN, f) && z[f]?.wert != null && s?.[f] === z[f].wert && s?.__bestaetigt?.[f] !== z[f].wert)
    .map((feld) => ({ feld, am: z[feld].am }));
}

/** Alle Felder, deren Wert gerade nicht feststeht: eine offene Rueckfrage oder ein Zweifel des Coachs. */
export const ungeklaerteSchwellen = (s: PerformanceSettings | null | undefined): SchwellenFeld[] => [
  ...new Set([...offeneSchwellen(s).map((o) => o.feld), ...angezweifelteSchwellen(s).map((z) => z.feld)]),
];

/** Dasselbe Objekt ohne die offenen Fragen dieser Felder. */
export function ohneOffene(s: PerformanceSettings, felder: readonly string[]): PerformanceSettings {
  if (!s.__offen || felder.length === 0) return s;
  const rest = Object.fromEntries(Object.entries(s.__offen).filter(([f]) => !felder.includes(f)));
  const kopie: PerformanceSettings = { ...s, __offen: rest };
  if (Object.keys(rest).length === 0) delete kopie.__offen;
  return kopie;
}

/**
 * Fuer welche Sportart die Baender warten, und warum: nach einem Test ist die Frage zu Pace oder
 * FTP offen, die eigenen Aufzeichnungen widerlegen den gespeicherten Wert, oder der Coach hat ihn
 * selbst falsch genannt. Ein Sprung, den Garmin oder Apple meldet, sperrt nichts: der bisherige
 * Wert gilt weiter.
 */
export function schwelleInKlaerung(
  s: PerformanceSettings | null | undefined,
  widersprochen: readonly string[] = [],
): { rad?: string; lauf?: string } {
  const out: { rad?: string; lauf?: string } = {};
  const setze = (feld: SchwellenFeld, text: string) => {
    const sport = FELD_SPORT[feld];
    if (!out[sport]) out[sport] = text;
  };
  for (const { feld, offen } of offeneSchwellen(s)) {
    if (offen.quelle !== "test" || (feld !== "ftpWatts" && feld !== "thresholdPaceMinPerKm")) continue;
    setze(feld, `${FELD_NAME[feld]} in Klärung (${offen.grund})`);
  }
  for (const feld of ["ftpWatts", "thresholdPaceMinPerKm"] as const) {
    if (widersprochen.includes(feld) && s?.[feld] != null) setze(feld, `${FELD_NAME[feld]} ${schwellenText(feld, s[feld]!)} passt nicht zu seinen eigenen Aufzeichnungen`);
  }
  for (const { feld } of angezweifelteSchwellen(s)) {
    if (feld === "ftpWatts" || feld === "thresholdPaceMinPerKm") setze(feld, `${FELD_NAME[feld]} ${schwellenText(feld, s![feld]!)} gilt als zweifelhaft und ist noch nicht geklärt`);
  }
  return out;
}

/** In welcher Sportart auch der Schwellenpuls zweifelhaft ist: dann entsteht auf der Uhr kein Pulsband daraus. */
export function schwellenpulsZweifelhaft(s: PerformanceSettings | null | undefined): { rad?: true; lauf?: true } {
  const felder = angezweifelteSchwellen(s).map((z) => z.feld);
  return { ...(felder.includes("lthrRide") ? { rad: true as const } : {}), ...(felder.includes("lthrRun") ? { lauf: true as const } : {}) };
}

/** Der Block im Coach-Kontext, unter den Leistungsschwellen. Leer ohne offene Frage. */
export function offeneSchwellenBlock(s: PerformanceSettings | null | undefined): string {
  const offen = offeneSchwellen(s);
  const zweifel = angezweifelteSchwellen(s).filter((z) => !offen.some((o) => o.feld === z.feld));
  if (offen.length === 0 && zweifel.length === 0) return "";
  const zeilen = offen.map(({ feld, offen: o }) => {
    const herkunft = o.quelle === "test" ? "aus seinem Test" : o.quelle === "garmin" ? "von Garmin" : "von Apple Health";
    return `- ${FELD_NAME[feld]} ${schwellenText(feld, o.wert)} ${herkunft}, NICHT übernommen: ${o.grund}. Es gilt weiter ${o.vorwert == null ? "kein Wert" : schwellenText(feld, o.vorwert)}. Feld: ${feld}.`;
  });
  if (zweifel.length > 0) {
    zeilen.push(
      ...zweifel.map(({ feld, am }) => `- ${FELD_NAME[feld]} ${schwellenText(feld, s![feld]!)}: du hast den Wert am ${am.slice(8, 10)}.${am.slice(5, 7)}. selbst fuer falsch erklaert. Bis zur Klaerung keine Vorgaben daraus, auch keine Pulsbereiche, sondern Anstrengung. Feld: ${feld}.`),
      "Geklaert wird das mit einem Test, mit einem neuen Wert von ihm oder mit schwelleBestaetigt, wenn er sagt, dass der Wert stimmt.",
    );
  }
  if (offen.length === 0) return ["## Schwellen offen (gerechnet)", ...zeilen].join("\n");
  return [
    "## Schwellen offen (gerechnet)",
    ...zeilen,
    "Frag EINMAL nach, was dahinter steckt (voll gelaufen oder gefahren? Brustgurt oder Handgelenk? Hitze, Krankheit, Strecke?). Bestaetigt er den neuen Wert, setz neuerWertBestaetigt mit dem Feld; will er den alten behalten, schwelleBestaetigt. Behaupte bis dahin nicht, der neue Wert gelte.",
  ].join("\n");
}

// ── DER ERSTE REIZ NACH EINER NEUEN SCHWELLE ────────────────────────────────
//
// «Der erste Schwellenreiz muss mit Anstrengung 6–7 von 10 machbar sein, sonst 2–3 % zurueck.»

export type SchwellenReiz = { date: string; sport: "rad" | "lauf"; rpe: number | null };

/** So hart darf der erste Schwellenreiz hoechstens sein. */
export const ERSTER_REIZ_RPE_MAX: number = STARTWERTE.schwelle.ersterReizRpeMax;
/** So weit geht die Schwelle zurueck (Mitte von 2 bis 3 %). */
export const ZURUECK_ANTEIL: number = STARTWERTE.schwelle.zurueckAnteil;

/**
 * Die Schwellenreize aus den Aufzeichnungen: am Tag einer geplanten Schwelleneinheit, oder am Titel
 * erkannt (der Chat laedt keine vergangenen Planzeilen).
 */
export function schwellenReizeAus(
  einheiten: readonly { date: string; type: string; title?: string | null; rpe?: number | null }[],
  geplant: readonly { date: string; title: string; sessionTyp?: string | null; outcome?: string | null }[] = [],
): SchwellenReiz[] {
  const tage = new Set(geplant.filter((p) => p.sessionTyp === "schwelle" && p.outcome !== "ausgefallen").map((p) => p.date));
  return einheiten.flatMap((e) => {
    const bucket = classifySport(e.type);
    const sport = bucket === "ride" ? "rad" : bucket === "run" ? "lauf" : null;
    if (!sport || (!tage.has(e.date) && !/schwelle|threshold/i.test(e.title ?? ""))) return [];
    return [{ date: e.date, sport, rpe: e.rpe ?? null } as SchwellenReiz];
  });
}

export type ErsterReiz = { feld: "ftpWatts" | "thresholdPaceMinPerKm"; date: string; rpe: number; bisher: number; vorschlag: number };

/**
 * War der erste Schwellenreiz seit dem letzten Test zu hart? Gezaehlt wird nur der ERSTE mit einer
 * eingegebenen Anstrengung, und nur, solange noch der Wert aus dem Test gilt.
 */
export function ersterReizZuHart(s: PerformanceSettings | null | undefined, reize: readonly SchwellenReiz[]): ErsterReiz[] {
  const out: ErsterReiz[] = [];
  for (const feld of ["ftpWatts", "thresholdPaceMinPerKm"] as const) {
    const wert = s?.[feld];
    const test = [...(s?.testVerlauf ?? [])].filter((t) => t.feld === feld).sort((a, b) => a.datum.localeCompare(b.datum)).pop();
    if (typeof wert !== "number" || !test || test.wert !== wert) continue;
    const erster = reize
      .filter((r) => r.sport === FELD_SPORT[feld] && r.date > test.datum && r.rpe != null)
      .sort((a, b) => a.date.localeCompare(b.date))[0];
    if (!erster || erster.rpe! <= ERSTER_REIZ_RPE_MAX) continue;
    const vorschlag = feld === "ftpWatts" ? Math.round(wert * (1 - ZURUECK_ANTEIL)) : Math.round(wert * (1 + ZURUECK_ANTEIL) * 100) / 100;
    out.push({ feld, date: erster.date, rpe: erster.rpe!, bisher: wert, vorschlag });
  }
  return out;
}

export function ersterReizBlock(liste: readonly ErsterReiz[]): string {
  if (liste.length === 0) return "";
  return [
    "## Schwelle nach dem Test zu hoch (gerechnet)",
    ...liste.map(
      (r) =>
        `- Der erste Schwellenreiz nach dem Test (${r.date.slice(8, 10)}.${r.date.slice(5, 7)}.) war Anstrengung ${r.rpe} von 10, machbar sein sollte er mit 6 bis ${ERSTER_REIZ_RPE_MAX}. ${FELD_NAME[r.feld]} von ${schwellenText(r.feld, r.bisher)} auf ${schwellenText(r.feld, r.vorschlag)} zurücknehmen.`,
    ),
    "Schlag es ihm mit genau dieser Zahl vor und setz sie mit update_performance_settings (ohne Testprotokoll), wenn er einverstanden ist.",
  ].join("\n");
}
