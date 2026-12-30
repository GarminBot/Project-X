// Eine Woche, die er nach der Rueckfrage mit mehr Minuten wollte, als die Rechnung hergibt (29.12.2026).
//
// ── DER ANLASS ──────────────────────────────────────────────────────────────
// Der Coach nannte die Grenze der Woche und fragte, der Athlet sagte Ja, und im Plan stand, was er wollte.
// In derselben Nacht haette die App es selbst wieder weggenommen: die Umplanung bekam die gerechnete
// Grenze als Auftrag, das Netz und die Lastpruefung kuerzten nach derselben Zahl. Keiner von ihnen
// wusste von seinem Ja.
//
// ── DIE REGEL (R-120, R-128) ────────────────────────────────────────────────
// Was er ausdruecklich will (Stufe 2), geht der Lastbegrenzung vor (Stufe 4). In dieser Woche ist ihr Stand
// die Grenze: niemand kuerzt sie von sich aus, und fuer noch mehr braucht es ein neues Ja. Nur die
// Gesundheit geht vor: im Aufbau nach einer Krankheit gilt die Stufe.
//
// ── WOHER ES DER CODE WEISS ─────────────────────────────────────────────────
// Aus dem Aenderungsprotokoll (plan_aenderungen). Speichert das Werkzeug eine Aenderung mit seinem Ja,
// steht bei ihr der Befund, den er in Kauf nahm, mit Woche und Minuten: «Woche ab 02.03.: 260 Min geplant
// — hoechstens 230 Min». Das ist der Datensatz seiner Zusage (R-144), eine zweite Ablage braucht es nicht.
// Den Satz bauen lib/wochenumfang.ts und lib/lastJeSportart.ts; dass beides zusammenpasst, haelt
// tests/bestaetigteWoche.test.mjs fest.
//
// Reine Rechnung, ohne Datenbank. Geladen wird in lib/planProtokoll.ts (ladeBestaetigteWochen).

import { shiftIsoDate, wochenMontag } from "./time";
import type { UmfangPlanZeile } from "./wochenumfang";

export type BestaetigteWoche = {
  montag: string;
  /** Die Minuten der ganzen Woche, zu denen er Ja sagte. 0, wenn es nur um eine Sportart ging. */
  minuten: number;
  /** Dasselbe je Sportart mit Stossbelastung, unter ihrem Wort («Laufen», lib/lastJeSportart.ts stossWort). */
  jeSportart: Readonly<Record<string, number>>;
  /** Was ab heute in dieser Woche im Plan steht. */
  zeilen: readonly (UmfangPlanZeile & { detail?: string | null; watchSport?: string | null })[];
};

/** «Woche ab 02.03.: 260 Min geplant —», «Woche ab 02.03. (Entlastungswoche des Zyklus): 180 Min geplant —», «Woche ab 02.03.: 140 Min Laufen geplant —». */
const ZU_VIEL = /Woche ab (\d\d)\.(\d\d)\.(?: \([^)]*\))?: (\d+) Min (?:([A-ZÄÖÜ][a-zäöüß]+) )?(?:geplant )?—/g;

/** Der Montag zu «02.03.», im Jahr des geaenderten Tages. Null, wenn es keiner ist. */
function montagAus(tag: string, monat: string, nahe: string): string | null {
  const jahr = Number(nahe.slice(0, 4));
  const abstand = (iso: string) => Math.abs(Date.parse(iso) - Date.parse(nahe));
  const [iso] = [jahr - 1, jahr, jahr + 1].map((j) => `${j}-${monat}-${tag}`).filter((d) => !Number.isNaN(Date.parse(d))).sort((a, b) => abstand(a) - abstand(b));
  return iso && wochenMontag(iso) === iso ? iso : null;
}

/** Die Wochen ab der laufenden, zu denen er Ja sagte, aus den Vermerken des Protokolls. Noch ohne den Plan. */
export function wochenAusVermerken(vermerke: readonly { konflikt: string | null; datum: string }[], heute: string): Omit<BestaetigteWoche, "zeilen">[] {
  const wochen = new Map<string, { minuten: number; jeSportart: Record<string, number> }>();
  for (const { konflikt, datum } of vermerke) {
    for (const [, tag, monat, zahl, wort] of (konflikt ?? "").matchAll(ZU_VIEL)) {
      const montag = montagAus(tag, monat, datum);
      if (montag == null || montag < wochenMontag(heute)) continue;
      const w = wochen.get(montag) ?? { minuten: 0, jeSportart: {} };
      if (wort) w.jeSportart[wort] = Math.max(w.jeSportart[wort] ?? 0, Number(zahl));
      else w.minuten = Math.max(w.minuten, Number(zahl));
      wochen.set(montag, w);
    }
  }
  return [...wochen].map(([montag, w]) => ({ montag, ...w })).sort((a, b) => a.montag.localeCompare(b.montag));
}

/**
 * So viel traegt eine bestaetigte Woche: was heute schon in ihr steckt, mindestens aber, wozu er Ja sagte.
 * `gemacht` sind die Minuten vor heute, `minutenVon` zaehlt eine Planzeile (alles oder nur eine Sportart).
 */
export function standDerWoche(
  w: BestaetigteWoche,
  zugesagt: number,
  gemacht: ReadonlyMap<string, number>,
  heute: string,
  minutenVon: (z: BestaetigteWoche["zeilen"][number]) => number,
): number {
  let vorbei = 0;
  for (let i = 0; i < 7; i++) {
    const d = shiftIsoDate(w.montag, i);
    if (d < heute) vorbei += gemacht.get(d) ?? 0;
  }
  const geplant = w.zeilen.filter((z) => z.date >= heute && wochenMontag(z.date) === w.montag).reduce((s, z) => s + minutenVon(z), 0);
  return Math.max(zugesagt, Math.round(vorbei + geplant));
}
