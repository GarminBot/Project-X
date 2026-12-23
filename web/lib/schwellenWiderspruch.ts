// Eine Schwelle, die den eigenen Aufzeichnungen klar widerspricht.
//
// ── DER ANLASS (Analyse aller Konten, 15.11.2026; Entscheid 17.11.2026 ueber die Koordination) ─
// Drei Konten standen mit Schwellen da, die ihre eigenen Laeufe widerlegen:
//   - Schwellenpace 7:01/km, gelaufen 6:37/km ueber mehr als 20 Minuten bei Ø 145 bpm
//     (Schwellenpuls 179): die "Schwelle" ist ein Dauerlauftempo.
//   - Schwellenpace 6:16/km, gelaufen 6:05/km bei hoechstens Ø 136 bpm (Schwellenpuls 159).
//   - Schwellenpuls 182, ein Marathon mit Ø 183 bpm ueber fast vier Stunden.
// Jede Zone, jedes Ziel auf der Uhr und die Belastungsrechnung haengen an diesen Zahlen.
//
// ── DIE REGEL ───────────────────────────────────────────────────────────────
// Der Code ueberschreibt nie eine Schwelle (sie kann aus einem Labortest stammen, und eine
// Aufzeichnung kann einen falschen Puls tragen). Er nennt dem Coach den Widerspruch mit der
// Aufzeichnung, die ihn belegt, und der Coach fragt einmal nach oder schlaegt einen Test vor.
//
// Klar heisst (gemessen an allen Konten der Produktion am 17.11.2026, nur lesend):
//   - Schwellenpace zu langsam: eine Laufeinheit ab MIN_MINUTEN, mindestens so schnell wie die
//     Schwellenpace, bei einem Ø-Puls unter PULS_LOCKER_ANTEIL des Schwellenpulses — so schnell
//     und dabei locker. Ohne Puls: mehr als PACE_SPIELRAUM schneller als die Schwelle.
//   - Schwellenpuls zu tief: eine Einheit derselben Sportart ab LANG_MINUTEN mit einem Ø-Puls
//     ueber dem Schwellenpuls (so lange haelt niemand mehr als die Schwelle), oder ab MIN_MINUTEN
//     mehr als PULS_SPIELRAUM darueber.
// Ein zu HOHER Schwellenpuls laesst sich aus Durchschnitten nicht belegen: ein Feldtest steht
// oft als eine Aufzeichnung mit Ein- und Auslaufen da, ihr Durchschnitt liegt weit unter der
// Schwelle (an einem Konto mit einem Test vom 19.09. gemessen). Deshalb keine Regel dafuer.
//
// Rein, ohne Datenbank.

import { formatPace } from "./analyticsShaping";
import { classifySport } from "./trainingLoad";

/** Kuerzer sagt der Durchschnitt nichts ueber die Dauerleistung (wie in lib/thresholds.ts). */
export const MIN_MINUTEN = 20;
/** Ab so lange liegt kein Durchschnitt mehr ueber der Schwelle. */
export const LANG_MINUTEN = 60;
/** Unter diesem Anteil des Schwellenpulses ist eine Einheit locker. */
export const PULS_LOCKER_ANTEIL = 0.9;
/**
 * Ohne Puls: so viel schneller als die Schwellenpace (Anteil der Pace).
 *
 * Muss ueber dem Abzug der Testprotokolle liegen: seit dem 23.12.2026 ergibt ein 20-Minuten-Test
 * eine Schwellenpace, die 5 % langsamer ist als der Test selbst (lib/thresholds.ts, Faktor 0.95).
 * Mit 5 % Spielraum widersprach damit je nach Rundung der Test dem Wert, der aus ihm stammt.
 */
export const PACE_SPIELRAUM = 0.06;
/** Ein Ø-Puls von 20 bis 60 Minuten darf so weit ueber der Schwelle liegen (Anteil). */
export const PULS_SPIELRAUM = 0.03;

export type WiderspruchEinheit = {
  date: string;
  type: string;
  title?: string | null;
  durationMin: number;
  avgHr: number | null;
  avgPaceMinPerKm: number | null;
};

export type SchwellenWerte = {
  thresholdPaceMinPerKm?: number | null;
  lthrRun?: number | null;
  lthrRide?: number | null;
  /**
   * Werte, die der Athlet trotz des Hinweises bestaetigt hat (update_performance_settings,
   * `schwelleBestaetigt`): solange der Wert gleich bleibt, kein Hinweis mehr. Ein Konto stand
   * am 14.11. mit «Stehen lassen» da, und ohne diese Marke kaeme die Frage wieder.
   */
  __bestaetigt?: Record<string, number> | null;
};

/** Ein bestaetigter Wert gilt, solange er sich nicht aendert. */
function bestaetigt(s: SchwellenWerte, feld: "thresholdPaceMinPerKm" | "lthrRun" | "lthrRide"): boolean {
  const b = s.__bestaetigt?.[feld];
  return b != null && b === s[feld];
}

export type SchwellenWiderspruch = {
  feld: "thresholdPaceMinPerKm" | "lthrRun" | "lthrRide";
  /** Ein Satz fuer den Coach, mit Datum, Dauer und Werten der Einheit, die es belegt. */
  text: string;
};

const datum = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

function istLauf(e: WiderspruchEinheit): boolean {
  return classifySport(e.type) === "run";
}
function istRad(e: WiderspruchEinheit): boolean {
  return classifySport(e.type) === "ride";
}

/** Die Einheit, die den Widerspruch am deutlichsten zeigt — die eine, die der Coach nennt. */
function deutlichste<T>(liste: T[], mass: (x: T) => number): T | null {
  let best: T | null = null;
  for (const x of liste) if (best == null || mass(x) > mass(best)) best = x;
  return best;
}

export function schwellenWidersprueche(s: SchwellenWerte | null | undefined, einheiten: readonly WiderspruchEinheit[]): SchwellenWiderspruch[] {
  if (!s) return [];
  const aus: SchwellenWiderspruch[] = [];
  const lang = einheiten.filter((e) => e.durationMin >= MIN_MINUTEN);

  const pace = s.thresholdPaceMinPerKm ?? null;
  if (pace != null && pace > 0 && !bestaetigt(s, "thresholdPaceMinPerKm")) {
    const lthr = s.lthrRun ?? null;
    const zuSchnell = lang.filter((e) => {
      if (!istLauf(e) || e.avgPaceMinPerKm == null || e.avgPaceMinPerKm <= 2 || e.avgPaceMinPerKm >= 12) return false;
      if (lthr != null && e.avgHr != null) return e.avgPaceMinPerKm <= pace && e.avgHr < lthr * PULS_LOCKER_ANTEIL;
      return e.avgPaceMinPerKm < pace * (1 - PACE_SPIELRAUM);
    });
    const e = deutlichste(zuSchnell, (x) => pace - (x.avgPaceMinPerKm ?? pace));
    if (e) {
      const puls = e.avgHr != null && lthr != null ? ` bei Ø ${e.avgHr} bpm, also locker (Schwellenpuls ${lthr})` : "";
      aus.push({
        feld: "thresholdPaceMinPerKm",
        text: `Schwellenpace ${formatPace(pace)} wirkt zu langsam: am ${datum(e.date)} ${Math.round(e.durationMin)} Min Lauf in ${formatPace(e.avgPaceMinPerKm!)}${puls}.`,
      });
    }
  }

  for (const [feld, sportOk, name] of [
    ["lthrRun", istLauf, "Laufen"],
    ["lthrRide", istRad, "Rad"],
  ] as const) {
    const lthr = s[feld] ?? null;
    if (lthr == null || lthr <= 0 || bestaetigt(s, feld)) continue;
    const drueber = lang.filter(
      (e) => sportOk(e) && e.avgHr != null && (e.durationMin >= LANG_MINUTEN ? e.avgHr > lthr : e.avgHr > lthr * (1 + PULS_SPIELRAUM)),
    );
    const e = deutlichste(drueber, (x) => (x.avgHr ?? 0) * Math.min(x.durationMin, 240));
    if (e) {
      aus.push({
        feld,
        text: `Schwellenpuls ${name} ${lthr} bpm wirkt zu tief: am ${datum(e.date)} ${Math.round(e.durationMin)} Min mit Ø ${e.avgHr} bpm — so lange liegt kein Durchschnitt über der Schwelle (oder der Puls dieser Aufzeichnung stimmt nicht).`,
      });
    }
  }
  return aus;
}

/** Der Block im Coach-Kontext, leer ohne Widerspruch. */
export function schwellenWiderspruchBlock(w: readonly SchwellenWiderspruch[]): string {
  if (w.length === 0) return "";
  return [
    "## Schwellen pruefen (gerechnet)",
    ...w.map((x) => `- ${x.text}`),
    "Aendere keine Schwelle von dir aus. Sprich es EINMAL an, wenn es passt: frag, ob die Zahl noch stimmt (woher sie kommt), oder schlag einen Test vor. Nennt er einen neuen Wert, setz ihn mit update_performance_settings. Will er die Zahl behalten, setz schwelleBestaetigt mit dem Feld: dann kommt dieser Hinweis nicht wieder, bis sich die Zahl aendert. Ziele bis dahin eher nach Gefühl und RPE als nach dieser Zahl.",
  ].join("\n");
}
