/**
 * Welche geplante Einheit gehoert zu welcher Aufzeichnung? (R-132, 23.12.2026)
 *
 * ── DER ANLASS ──────────────────────────────────────────────────────────────
 * Die Rueckmeldung nach dem Training nahm immer die ERSTE Einheit des Tages. Am
 * Doppeltag wurde der lockere Abendlauf damit als die Schwelle vom Morgen
 * beurteilt, und die Radfahrt als die geplante Kraft.
 *
 * ── DIE REGEL ───────────────────────────────────────────────────────────────
 * Zuerst die Sportart: eine andere passt nie, eine unbekannte nur, wenn nichts
 * Besseres da ist. Dann die Tageszeit (Startzeit, sonst Morgen oder Abend mit
 * der Grenze am Mittag), bei Gleichstand die Dauer, zuletzt die Reihenfolge im
 * Plan. Der ganze Tag wird auf einmal verteilt, jede Planeinheit hoechstens
 * einmal.
 *
 * Dieselben Massstaebe wie comparePlanToActual (lib/plan.ts), das den Tag vom
 * Plan aus abhakt und bei fehlender Startzeit bewusst "teilweise" sagt. Hier
 * wird von der Aufzeichnung aus gefragt, und eine Antwort braucht es fuer
 * jede einzelne.
 */
import type { SessionTyp } from "./gating";
import { passtZurEinheit, sportDerEinheit, watchSportHinweis } from "./sportFamilie";
import { ortszeitAusStempel } from "./time";

export type GeplanteEinheit = {
  title: string;
  sessionTyp?: SessionTyp | null;
  watchSport?: string | null;
  slot?: string | null;
  startTime?: string | null;
  durationMin?: number | null;
  outcome?: string | null;
};

export type TagesAufzeichnung = {
  id: string;
  title: string;
  type: string;
  distanceKm: number;
  durationMin: number;
  /** Ortszeit in den Ziffern (activities.started_at). */
  startedAt?: string | null;
};

const MITTAG = 12 * 60;

function minuten(uhrzeit: string | null | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(uhrzeit ?? "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

function istRuhe(p: GeplanteEinheit): boolean {
  return p.sessionTyp === "ruhe" || /ruhetag/i.test(p.title);
}

/** Minuten daneben. Ein passender Tagesabschnitt ist 0, "ganztags" liegt dazwischen. */
function zeitabstand(p: GeplanteEinheit, start: number | null): number {
  if (start == null) return MITTAG;
  const geplant = minuten(p.startTime);
  if (geplant != null) return Math.abs(start - geplant);
  if (p.slot === "am") return start < MITTAG ? 0 : start - MITTAG + 1;
  if (p.slot === "pm") return start >= MITTAG ? 0 : MITTAG - start;
  return 60;
}

// Stufen, die sich nie ueberholen: eine Zuordnung schlaegt keine, eine bekannte
// Sportart eine unbekannte, eine offene Einheit eine abgesagte — erst dann
// zaehlen die Minuten (hoechstens 1440).
const KEINE = 1_000_000;
const ABGESAGT = 100_000;
const SPORT_UNKLAR = 10_000;

function kosten(p: GeplanteEinheit, a: TagesAufzeichnung): number | null {
  const plan = sportDerEinheit(p.title, watchSportHinweis(p.watchSport), p.sessionTyp === "kraft" ? "kraft" : null);
  // "Kraft" mit Kilometern ist Stravas Sammeltyp, dann zaehlt nur der Titel (wie in lib/plan.ts).
  const ist = sportDerEinheit(a.title, a.distanceKm > 2 && /^kraft$/i.test(a.type) ? null : a.type);
  if (!passtZurEinheit(plan, ist)) return null;
  const klar = plan != null && plan === ist && plan !== "sonst";
  const dauer = p.durationMin && a.durationMin > 0 ? Math.min(Math.abs(p.durationMin - a.durationMin), 600) / 1000 : 0;
  return (
    zeitabstand(p, minuten(ortszeitAusStempel(a.startedAt))) +
    dauer +
    (klar ? 0 : SPORT_UNKLAR) +
    (p.outcome === "ausgefallen" ? ABGESAGT : 0)
  );
}

/**
 * Verteilt die Aufzeichnungen eines Tages auf seine Planeinheiten.
 *
 * @param aufzeichnungen je reale Einheit EINE (Dubletten zusammengefasst).
 * @returns Aufzeichnung-Id → Planeinheit. Was nicht drinsteht, war nicht geplant.
 */
export function ordneTagZu<P extends GeplanteEinheit>(geplant: readonly P[], aufzeichnungen: readonly TagesAufzeichnung[]): Map<string, P> {
  // Mehr als fuenf Einheiten plant niemand an einem Tag; die Schranke haelt die Suche klein.
  const plan = geplant.filter((p) => !istRuhe(p)).slice(0, 5);
  const ist = [...aufzeichnungen].sort((a, b) => (ortszeitAusStempel(a.startedAt) ?? "").localeCompare(ortszeitAusStempel(b.startedAt) ?? ""));
  const preis = plan.map((p) => ist.map((a) => kosten(p, a)));

  // Alle Verteilungen durchgehen und die guenstigste nehmen: der Reihe nach die
  // naechste zu greifen, gaebe der zweiten Einheit oft nur noch den Rest.
  let beste: { summe: number; wahl: (number | null)[] } = { summe: Infinity, wahl: [] };
  const suche = (i: number, summe: number, wahl: (number | null)[]) => {
    if (summe >= beste.summe) return;
    if (i === plan.length) {
      beste = { summe, wahl };
      return;
    }
    ist.forEach((_, j) => {
      const k = preis[i][j];
      if (k != null && !wahl.includes(j)) suche(i + 1, summe + k, [...wahl, j]);
    });
    suche(i + 1, summe + KEINE, [...wahl, null]);
  };
  suche(0, 0, []);

  const zuordnung = new Map<string, P>();
  beste.wahl.forEach((j, i) => {
    if (j != null) zuordnung.set(ist[j].id, plan[i]);
  });
  return zuordnung;
}

function name(p: GeplanteEinheit): string {
  const wann = p.startTime ? `${p.startTime} Uhr` : p.slot === "am" ? "morgens" : p.slot === "pm" ? "abends" : null;
  return `«${p.title}»${wann ? ` (${wann})` : ""}`;
}

/**
 * Der Satz fuer das Modell, nur am Tag mit mehreren Einheiten: welche davon das
 * war und welche noch keine Aufzeichnung hat. Sonst null.
 */
export function zuordnungsFakt<P extends GeplanteEinheit>(geplant: readonly P[], zuordnung: ReadonlyMap<string, P>, id: string): string | null {
  const plan = geplant.filter((p) => !istRuhe(p));
  if (plan.length < 2) return null;
  const eigene = zuordnung.get(id);
  const vergeben = new Set(zuordnung.values());
  const offen = plan.filter((p) => !vergeben.has(p) && p.outcome !== "ausgefallen" && p.outcome !== "erledigt");
  return (
    (eigene
      ? `Von den geplanten Einheiten dieses Tages ist das hier ${name(eigene)}. Vergleiche nur mit dieser.`
      : "Zu dieser Aufzeichnung passt keine der geplanten Einheiten dieses Tages.") +
    (offen.length > 0 ? ` Noch ohne Aufzeichnung: ${offen.map(name).join(", ")}.` : "")
  );
}
