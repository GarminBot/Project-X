// Die Reiz-Bilanz: wieviel Laufzeit tatsaechlich ueber, an und unter der Schwelle
// lag — ueber die letzten 28 und 84 Tage.
//
// ── WARUM ES DAS GIBT ───────────────────────────────────────────────────────
// Audit vom 10.11.2026 (Erich, F2): "Der Regelkreis ist offen." Die Zonenminuten
// gingen nur fuer die LETZTE Einheit in den Kontext. Der Coach plante eine
// Verteilung, deren Ist er nie sah — der Athlet sah sie in einer eigenen
// Auswertung. Als Erich am 10.11. "0 % Intensitaet in sechs Monaten" sagte, hat
// der Coach die Zahl geglaubt statt nachgerechnet und in 90 Minuten fuenf
// Antworten mit drei Begruendungen gegeben. Gemessen waren es 36 Minuten ueber
// der Schwelle in elf Wochen.
//
// Hier steht das Ist als gerechnete Groesse: EINE Zahl fuer Coach und Athlet,
// mit derselben Zaehlung wie die Pace-Zonen auf /analytics (lib/paceZonen.ts) —
// nur als Verlauf statt fuer den gewaehlten Zeitraum.
//
// ── WOHER DIE RUNDEN KOMMEN ─────────────────────────────────────────────────
// getActivities laedt die Runden nur fuer die 20 neuesten Zeilen. Die Sekunden je
// Zone summiert deshalb die Datenbank (lib/repo.ts getReizDatenSeit, geladen ueber
// lib/reizDatenLaden.ts) und gibt sie je Einheit als `paceZonen` mit. Eine Einheit
// mit eigenen `runden` (Tests, frische Zeilen) zaehlt aus diesen.
//
// ── WAS GEZAEHLT WIRD ───────────────────────────────────────────────────────
// Nur Laeufe, nach der Pace jeder Runde gegen die Schwellenpace des Athleten:
//   ueber der Schwelle   Pace-Zone 5 (schneller als 99 % der Schwellenpace)
//   an der Schwelle      Pace-Zone 4 (Sub-Schwelle bis Schwelle)
//   Tempo                Pace-Zone 3
//   locker               Pace-Zonen 1 und 2
// Ein Lauf ist ein REIZ erst mit der Mindestdosis (lib/reiz.ts, 4.2 Punkt 4):
// 15 Minuten ab der Schwelle oder 12 Minuten darueber. Bis zum 11.11.2026 zaehlte
// hier ein Lauf ab FUENF Minuten ueber der Schwelle — eine Zahl ohne Grundlage
// im Dokument; drei Steigerungen hiessen damit "Ueber-Schwellen-Reiz".
// Ein Lauf ohne Runden zaehlt als Ganzes nach seiner Ø-Pace — Intervalle fehlen
// dort, deshalb nennt der Block, wie viele Laeufe gemessen und wie viele
// geschaetzt sind, und urteilt nur, wenn genug gemessen ist. Die Pace ist nicht
// hoehenkorrigiert.
//
// "Rollend" heisst hier 28 und 84 TAGE, nie "Woche" (CLAUDE.md: eine Woche ist
// Montag bis Sonntag).
//
// Reine Rechnung, keine Datenbank. Rad und Leistung fehlen bewusst: dort liefert
// die Uhr Zonenminuten je Fahrt; den Waechter fuer alle Sportarten rechnet
// lib/reiz.ts (reizVerlauf).

import type { GarminRunde } from "@/db/schema";
import { paceZonenZeit, RUNDEN_MINDESTDECKUNG } from "./paceZonen";
import { VO2MAX_SPAETESTENS_TAGE } from "./masters";
import { MINDESTDOSIS_MIN, urteilAusMessung } from "./reiz";
import { classifySport } from "./trainingLoad";
import { shiftIsoDate, weekdayShortZurich } from "./time";
import { paceMinSek } from "./zeitformat";

/**
 * Die Format-Rotation (R-52) sieht den Ueber-Schwellen-Reiz regelmaessig vor: nach drei
 * Wochen ohne steht der Hinweis im Block. Ab 45 gilt die engere Grenze des Erhalts
 * (R-83, Update vom 11.11.2026: mind. alle 1-2 Wochen — lib/masters.ts
 * VO2MAX_SPAETESTENS_TAGE).
 */
export const UEBER_REIZ_FAELLIG_TAGE = 21;
/** Der Hinweis "faellig" braucht eine tragfaehige Messung: so viele Laeufe aus Runden … */
export const HINWEIS_MIN_GEMESSEN = 6;
/** … und hoechstens dieser Anteil nur geschaetzter Laeufe (in denen Intervalle unsichtbar sind). */
export const HINWEIS_MAX_GESCHAETZT_ANTEIL = 0.25;

export type ReizEinheit = {
  id?: string;
  date: string;
  type: string;
  durationMin: number;
  avgPaceMinPerKm?: number | null;
  /** Sekunden je Pace-Zone 1-5, in der Datenbank summiert (lib/repo.ts getReizDatenSeit). */
  paceZonen?: { gedecktSek: number; zonenSek: readonly number[] } | null;
  /** Die Runden selbst — wo sie vorliegen; sonst zaehlen `paceZonen`. */
  runden?: GarminRunde[] | null;
};

export type ReizZeitraum = {
  tage: number;
  /** Laufminuten insgesamt (nur Laeufe mit Tempo). */
  minuten: number;
  ueber: number;
  an: number;
  tempo: number;
  locker: number;
  /** Anteil ueber der Schwelle an der Laufzeit, in Prozent mit einer Nachkommastelle — null ohne Laufzeit. */
  anteilUeberPct: number | null;
  /** Laeufe, die die Mindestdosis erreichen (15 Min ab der Schwelle oder 12 Min darueber). */
  reize: number;
  /** Davon mit 12 Minuten ueber der Schwelle (VO2max-Reiz). */
  ueberReize: number;
  /** Laeufe mit harter Zeit unter der Dosis ("faerbt, fuellt nicht"). */
  darunter: number;
  gemessen: number;
  geschaetzt: number;
  ohne: number;
};

export type ReizBilanz = {
  schwellenpace: number;
  kurz: ReizZeitraum;
  lang: ReizZeitraum;
  /** Der juengste Lauf mit VO2max-Reiz (12 Min ueber der Schwelle) in den letzten 84 Tagen. */
  letzterUeberReiz: string | null;
  tageSeitUeberReiz: number | null;
  /** Steht der Hinweis "mehr als drei Wochen ohne" im Text? */
  faellig: boolean;
  text: string;
};

const TAGE_KURZ = 28;
const TAGE_LANG = 84;

const kurzDatum = (iso: string) => `${weekdayShortZurich(iso)} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
const tageZwischen = (von: string, bis: string) =>
  Math.round((new Date(`${bis}T00:00:00Z`).getTime() - new Date(`${von}T00:00:00Z`).getTime()) / 86_400_000);

type Gezaehlt = { minuten: number[]; art: "gemessen" | "geschaetzt" | "ohne" };

/**
 * Die Minuten je Zone fuer EINEN Lauf. Zuerst die Summen aus der Datenbank, sonst
 * die Runden der Zeile, sonst die Ø-Pace — dieselbe Regel und dieselbe
 * Mindestdeckung wie lib/paceZonen.ts.
 */
function zaehle(e: ReizEinheit, schwellenpace: number): Gezaehlt {
  const s = e.paceZonen;
  if (s && e.durationMin > 0 && s.gedecktSek >= e.durationMin * 60 * RUNDEN_MINDESTDECKUNG) {
    return { minuten: [0, 1, 2, 3, 4].map((i) => (s.zonenSek[i] ?? 0) / 60), art: "gemessen" };
  }
  const z = paceZonenZeit([{ type: e.type, durationMin: e.durationMin, avgPaceMinPerKm: e.avgPaceMinPerKm, runden: e.runden ?? null }], schwellenpace);
  return { minuten: z.minuten, art: z.gemessen > 0 ? "gemessen" : z.geschaetzt > 0 ? "geschaetzt" : "ohne" };
}

const urteil = (z: Gezaehlt) => urteilAusMessung({ quelle: "pace", genau: z.art === "gemessen", anMin: z.minuten[3], ueberMin: z.minuten[4] });

function zeitraum(laeufe: readonly { e: ReizEinheit; z: Gezaehlt }[], heute: string, tage: number): ReizZeitraum {
  const ab = shiftIsoDate(heute, -(tage - 1));
  const drin = laeufe.filter((l) => l.e.date >= ab);
  const sum = [0, 0, 0, 0, 0];
  for (const l of drin) for (let i = 0; i < 5; i++) sum[i] += l.z.minuten[i];
  const [z1, z2, z3, z4, z5] = sum;
  const minuten = z1 + z2 + z3 + z4 + z5;
  const urteile = drin.map((l) => urteil(l.z));
  return {
    tage,
    minuten: Math.round(minuten),
    ueber: Math.round(z5),
    an: Math.round(z4),
    tempo: Math.round(z3),
    locker: Math.round(z1 + z2),
    anteilUeberPct: minuten > 0 ? Math.round((z5 / minuten) * 1000) / 10 : null,
    reize: urteile.filter((u) => u.zaehlt).length,
    ueberReize: urteile.filter((u) => u.art === "vo2max").length,
    darunter: urteile.filter((u) => u.darunter).length,
    gemessen: drin.filter((l) => l.z.art === "gemessen").length,
    geschaetzt: drin.filter((l) => l.z.art === "geschaetzt").length,
    ohne: drin.filter((l) => l.z.art === "ohne").length,
  };
}

const DOSIS = `mindestens ${MINDESTDOSIS_MIN.schwelle} Min ab der Schwelle oder ${MINDESTDOSIS_MIN.vo2max} Min darueber`;

const zeile = (z: ReizZeitraum) =>
  z.minuten === 0
    ? `Letzte ${z.tage} Tage: keine Laeufe mit Tempo.`
    : `Letzte ${z.tage} Tage: ${z.minuten} Min Laufzeit — ueber der Schwelle ${z.ueber} Min (${z.anteilUeberPct} %), an der Schwelle ${z.an} Min, Tempo ${z.tempo} Min, locker ${z.locker} Min. ` +
      `Laeufe mit Reiz (${DOSIS}): ${z.reize}, davon ${z.ueberReize} ueber der Schwelle` +
      (z.darunter > 0 ? `; ${z.darunter} mit harter Zeit unter dieser Dosis (zaehlt nicht als Reiz).` : ".");

/**
 * Die Bilanz — oder null, wenn es nichts zu rechnen gibt (keine Schwellenpace,
 * keine Laeufe in 84 Tagen). Ohne Schwellenpace wird nichts geschaetzt: die
 * Zonen haengen an ihr, und eine erfundene waere schlechter als kein Block.
 *
 * `hinweis`: darf der Block sagen, ein Ueber-Schwellen-Reiz sei faellig? Nur fuer
 * Athleten, deren Ausdauer das Laufen IST und die keine Einsteiger sind — ein
 * Radfahrer mit zwei lockeren Laeufen bekaeme sonst einen Planungsauftrag fuer
 * eine Sportart, die nicht seine ist. Und nur mit einer tragfaehigen Messung
 * (genug Laeufe aus Runden, wenige nur geschaetzt, Daten seit mindestens drei
 * Wochen) — sonst ist "keiner gefunden" eine Aussage ueber die Daten, nicht
 * ueber das Training.
 */
export function reizBilanz(
  einheiten: readonly ReizEinheit[],
  schwellenpace: number | null | undefined,
  heute: string,
  opts: { masters?: boolean; hinweis?: boolean } = {},
): ReizBilanz | null {
  if (!schwellenpace || !Number.isFinite(schwellenpace) || schwellenpace <= 0) return null;
  const ab = shiftIsoDate(heute, -(TAGE_LANG - 1));
  const laeufe = einheiten
    .filter((e) => e.date >= ab && e.date <= heute && classifySport(e.type) === "run")
    .map((e) => ({ e, z: zaehle(e, schwellenpace) }));
  const lang = zeitraum(laeufe, heute, TAGE_LANG);
  if (lang.gemessen + lang.geschaetzt === 0) return null;
  const kurz = zeitraum(laeufe, heute, TAGE_KURZ);

  const letzter =
    laeufe
      .filter((l) => urteil(l.z).art === "vo2max")
      .map((l) => l.e.date)
      .sort()
      .at(-1) ?? null;
  const seit = letzter ? tageZwischen(letzter, heute) : null;

  // Ab 45 ist der Reiz nach 14 Tagen faellig, sonst nach 21 (siehe UEBER_REIZ_FAELLIG_TAGE).
  const grenze = opts.masters ? VO2MAX_SPAETESTENS_TAGE : UEBER_REIZ_FAELLIG_TAGE;
  // Wie belastbar ist "keiner gefunden"? In einem nur geschaetzten Lauf sind
  // Intervalle unsichtbar.
  const gezaehlt = lang.gemessen + lang.geschaetzt;
  const tragfaehig =
    lang.gemessen >= HINWEIS_MIN_GEMESSEN &&
    lang.geschaetzt <= gezaehlt * HINWEIS_MAX_GESCHAETZT_ANTEIL &&
    laeufe.some((l) => tageZwischen(l.e.date, heute) >= grenze);
  const vorbehalt = lang.geschaetzt > 0 ? ` — unter den gemessenen; in den ${lang.geschaetzt} nur geschaetzten Laeufen waeren Intervalle nicht zu sehen` : "";

  const was = `Letzter Lauf mit Reiz ueber der Schwelle (mindestens ${MINDESTDOSIS_MIN.vo2max} Min darueber)`;
  const letzterSatz = letzter
    ? `${was}: ${kurzDatum(letzter)} (${seit === 0 ? "heute" : seit === 1 ? "gestern" : `vor ${seit} Tagen`}).`
    : `${was}: keiner in den letzten ${TAGE_LANG} Tagen${vorbehalt}.`;
  const faellig = opts.hinweis === true && tragfaehig && (seit == null || seit > grenze);
  const faelligSatz = faellig
    ? ` Das sind mehr als ${grenze / 7} Wochen ohne Ueber-Schwellen-Reiz im Laufen: die Format-Rotation (R-52) sieht ihn regelmaessig vor` +
      (opts.masters ? ", und ab 45 Jahren ist er mind. alle 1-2 Wochen Pflicht (R-83)" : "") +
      `. Der naechste Qualitaetstag ist ein solcher, wenn nichts dagegen spricht (Krankheit, aktiver Wiedereinstieg, Fundamentphase, Taper). Nenne es nicht Absicht, wenn es keine war.`
    : "";
  const grundlage =
    `Grundlage: ${lang.gemessen} Laeufe aus Runden gemessen` +
    (lang.geschaetzt > 0 ? `, ${lang.geschaetzt} nach ihrer Ø-Pace geschaetzt (Intervalle darin fehlen)` : "") +
    (lang.ohne > 0 ? `, ${lang.ohne} ohne Tempo nicht gezaehlt` : "") +
    `. Die Pace ist nicht hoehenkorrigiert; Rad und andere Sportarten stehen hier nicht.`;

  return {
    schwellenpace,
    kurz,
    lang,
    letzterUeberReiz: letzter,
    tageSeitUeberReiz: seit,
    faellig,
    text:
      `${zeile(kurz)}\n${zeile(lang)}\n${letzterSatz}${faelligSatz}\n${grundlage}\n` +
      `Das ist das IST, gerechnet gegen die Schwellenpace ${paceMinSek(schwellenpace)}/km. Nennt der Athlet oder nennst du eine Zahl zur Intensitaetsverteilung, steht sie hier: ` +
      `rechne nicht neu, stimm keiner Zahl zu, die hier nicht steht, und sag dazu, dass sie nur das Laufen zaehlt.`,
  };
}
