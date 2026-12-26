// Hoehenmeter pro Woche — was der Athlet tatsaechlich an Hoehe trainiert
// (AUFTRAG-STRECKE-UND-HOEHENMETER.md, Phase 1).
//
// ── WARUM ES DAS BRAUCHT ────────────────────────────────────────────────────
// Die Werte je Einheit lagen schon vor (Garmin-Detail, Apple Health), gingen
// aber nie in den Kontext — und bei einem reinen Strava-Konto gab es sie gar
// nicht, weil `total_elevation_gain` verworfen wurde. Gemessen am 23.09.2026:
// ein Athlet mit Trailrennen in neun Tagen hatte 28 Laeufe und Wanderungen in
// acht Wochen, alle ohne Hoehenmeter. Der Coach konnte nicht wissen, ob er
// ueberhaupt Hoehe trainiert.
//
// ── REIN, UND NUR ZAHLEN ────────────────────────────────────────────────────
// Kein Urteil wie "zu wenig": ob 400 Hm pro Woche fuer ein Rennen reichen,
// entscheidet der Coach aus dem Abstand zur Strecke (Phase 3) und nach den
// Regeln aus Phase 4 — nicht diese Datei.
//
// ── ZUSAMMENGEFUEHRT, NICHT ROH ─────────────────────────────────────────────
// Die Eingabe muessen die Einheiten NACH mergeDuplicateActivities sein.
// Garmin laedt dieselbe Einheit zu Strava hoch; roh gezaehlt kaeme jeder Berg
// doppelt in die Wochensumme.

import type { Sport } from "./framework";
import { istPistentag } from "./pistentag";
import { classifySport } from "./trainingLoad";

/** Wohin die Hoehenmeter einer Einheit zaehlen. */
export type HmBereich = "fuss" | "rad";

/**
 * Sportarten, bei denen ein Wettkampf eine Strecke mit Hoehenprofil hat.
 * Nur fuer sie gehoeren Hoehenmeter in den Kontext — fuer einen Fussballer
 * mit Uhr waeren 85 Hm pro Woche Rauschen. Phase 2 braucht dieselbe Liste
 * (Streckensuche nur fuer diese Sportarten).
 */
export const STRECKEN_SPORTARTEN: ReadonlySet<Sport> = new Set<Sport>(["laufsport", "radsport", "mtb", "triathlon", "ski"]);

/**
 * Motor hilft bergauf: E-Bike-Hoehenmeter sind kein Training der Beine.
 * Strava beschriftet sie "E-Bike", Garmin "e_bike_mountain"/"e_bike_fitness".
 */
const MOTOR = /e-?bike|e_bike|e-?mtb|e_mountain/;

/**
 * Zu Fuss unterwegs, ohne dass classifySport es als Lauf erkennt.
 *
 * Fuer classifySport ist Wandern, Gehen und Bergsteigen "other". Fuer die
 * Hoehenmeter zaehlen die Beine mit.
 */
const ZU_FUSS = /wander|hik|walk|trek|bergsteig|mountaineer|spazier|gehen/;

export function hmBereich(type: string): HmBereich | null {
  const t = type.toLowerCase();
  if (MOTOR.test(t)) return null;
  if (ZU_FUSS.test(t)) return "fuss";
  const bucket = classifySport(type);
  if (bucket === "run") return "fuss";
  if (bucket === "ride") return "rad";
  return null;
}

/** Was eine Einheit fuer diese Rechnung mitbringen muss. */
export type HmEinheit = {
  date: string;
  type: string;
  title: string;
  elevationGainM?: number | null;
  elevationLossM?: number | null;
  durationMin?: number | null;
  garminDetail?: { hoehenmeter?: number; hoehenmeterAb?: number } | null;
};

const plausibleHm = (wert: unknown): number | null =>
  typeof wert === "number" && Number.isFinite(wert) && wert >= 0 && wert <= 9000 ? Math.round(wert) : null;

/**
 * Hoehenmeter bergauf einer Einheit: die Spalte zuerst, das Detail nur als
 * Rueckfall (Zeilen, deren Detailabruf vor Migration 0106 lag und die der
 * Nachtrag nicht erfasst hat). Dieselbe Rangfolge wie bei den Kalorien.
 */
export function hoehenmeterAuf(a: Pick<HmEinheit, "elevationGainM" | "garminDetail">): number | null {
  return plausibleHm(a.elevationGainM ?? a.garminDetail?.hoehenmeter ?? null);
}

/**
 * Hoehenmeter bergab — dieselbe Rangfolge. Strava liefert keinen Abstieg, nur
 * Garmin und COROS; bei einem reinen Strava-Konto bleibt er deshalb leer.
 */
export function hoehenmeterAb(a: Pick<HmEinheit, "elevationLossM" | "garminDetail">): number | null {
  return plausibleHm(a.elevationLossM ?? a.garminDetail?.hoehenmeterAb ?? null);
}

/**
 * Die Hoehe einer Einheit in Worten: «450 Hm», nach einem Tag auf der Piste «4600 m Abfahrt» (dort macht
 * der Lift den Aufstieg, lib/pistentag.ts). Unter `ab` Metern nichts.
 */
export function hoehenText(a: Pick<HmEinheit, "type" | "elevationGainM" | "elevationLossM" | "garminDetail"> & { title?: string | null }, ab = 50): string | null {
  const piste = istPistentag(a);
  const m = piste ? hoehenmeterAb(a) : hoehenmeterAuf(a);
  if (m == null || m < ab) return null;
  return piste ? `${m} m Abfahrt` : `${m} Hm`;
}

export type HmLage = {
  bereich: HmBereich;
  /** Ø Hoehenmeter pro Woche ueber die letzten 4 Wochen; null = so viel Historie gibt es nicht. */
  schnitt4: number | null;
  /** Ø ueber die letzten 8 Wochen; null = so viel Historie gibt es nicht. */
  schnitt8: number | null;
  /** Die Einheit mit den meisten Hoehenmetern in 8 Wochen. */
  groesste: { hm: number; date: string; title: string } | null;
  /** Einheiten dieses Bereichs in 8 Wochen … */
  einheiten: number;
  /** … und wie viele davon keinen Wert haben. Ein Schnitt darueber waere zu tief. */
  ohneWert: number;
  /**
   * Ø Abstieg pro Woche (Phase 3), nur aus Einheiten MIT gemessenem Abstieg —
   * wie viele das sind, steht in `mitAbstieg`. null wie oben, wenn die
   * Historie fehlt, und wenn keine einzige Einheit einen Abstieg traegt.
   */
  abSchnitt4: number | null;
  abSchnitt8: number | null;
  mitAbstieg: number;
  /** Die laengste Einheit dieses Bereichs in 8 Wochen, nach Dauer (Phase 3). */
  laengste: { dauerMin: number; date: string; title: string } | null;
};

const TAG_MS = 86_400_000;
const tageZwischen = (von: string, bis: string) =>
  Math.round((new Date(`${bis}T00:00:00Z`).getTime() - new Date(`${von}T00:00:00Z`).getTime()) / TAG_MS);

/**
 * Wochenschnitt je Bereich.
 *
 * DIE HISTORIE ENTSCHEIDET, OB ES EINEN SCHNITT GIBT: liegt die erste
 * geladene Einheit weniger als 8 Wochen zurueck (neues Konto, frisch
 * verbundene Quelle), waere "Summe / 8" eine erfundene Zahl — die Wochen
 * davor waren nicht trainingsfrei, sie sind nur nicht da. Dann steht null.
 *
 * @param einheiten ZUSAMMENGEFUEHRT (mergeDuplicateActivities), alle Sportarten.
 * @param heute     ISO-Datum in der Zeitzone des Athleten.
 */
export function hoehenmeterLage(einheiten: HmEinheit[], heute: string): HmLage[] {
  if (einheiten.length === 0) return [];
  const aelteste = einheiten.reduce((min, a) => (a.date < min ? a.date : min), einheiten[0].date);
  const historieTage = tageZwischen(aelteste, heute) + 1;

  const lagen: HmLage[] = [];
  for (const bereich of ["fuss", "rad"] as const) {
    let summe4 = 0;
    let summe8 = 0;
    let anzahl = 0;
    let ohneWert = 0;
    let groesste: HmLage["groesste"] = null;
    let ab4 = 0;
    let ab8 = 0;
    let mitAbstieg = 0;
    let laengste: HmLage["laengste"] = null;
    for (const a of einheiten) {
      if (hmBereich(a.type) !== bereich) continue;
      const alter = tageZwischen(a.date, heute);
      if (alter < 0 || alter >= 56) continue;
      anzahl++;
      // Dauer und Abstieg zaehlen unabhaengig davon, ob der Anstieg bekannt ist.
      const dauer = typeof a.durationMin === "number" && Number.isFinite(a.durationMin) && a.durationMin > 0 ? Math.round(a.durationMin) : null;
      if (dauer != null && (!laengste || dauer > laengste.dauerMin)) laengste = { dauerMin: dauer, date: a.date, title: a.title };
      const ab = hoehenmeterAb(a);
      if (ab != null) {
        mitAbstieg++;
        ab8 += ab;
        if (alter < 28) ab4 += ab;
      }
      const hm = hoehenmeterAuf(a);
      if (hm == null) {
        ohneWert++;
        continue;
      }
      summe8 += hm;
      if (alter < 28) summe4 += hm;
      if (!groesste || hm > groesste.hm) groesste = { hm, date: a.date, title: a.title };
    }
    // Ohne einen einzigen Wert gibt es nichts zu sagen — auch keine "0".
    if (anzahl === 0 || anzahl === ohneWert) continue;
    lagen.push({
      bereich,
      schnitt4: historieTage >= 28 ? Math.round(summe4 / 4) : null,
      schnitt8: historieTage >= 56 ? Math.round(summe8 / 8) : null,
      groesste,
      einheiten: anzahl,
      ohneWert,
      abSchnitt4: mitAbstieg > 0 && historieTage >= 28 ? Math.round(ab4 / 4) : null,
      abSchnitt8: mitAbstieg > 0 && historieTage >= 56 ? Math.round(ab8 / 8) : null,
      mitAbstieg,
      laengste,
    });
  }
  return lagen;
}

/**
 * Die Kontextzeilen. Leer, wenn es nichts zu sagen gibt — dann kostet der
 * Block keinen einzigen Token.
 */
export function renderHoehenmeter(lagen: HmLage[]): string {
  return lagen
    .map((l) => {
      const teile: string[] = [];
      if (l.schnitt4 != null) teile.push(`Ø ${l.schnitt4}/Woche (4 Wochen)`);
      if (l.schnitt8 != null) teile.push(`Ø ${l.schnitt8}/Woche (8 Wochen)`);
      if (teile.length === 0) teile.push("noch keine 4 Wochen Historie");
      if (l.groesste) teile.push(`groesste Einheit ${l.groesste.hm} Hm (${l.groesste.date}, ${l.groesste.title})`);
      const luecke = l.ohneWert > 0 ? ` Bei ${l.ohneWert} von ${l.einheiten} Einheiten fehlt der Wert — der Schnitt liegt entsprechend zu tief.` : "";
      return `Hoehenmeter ${l.bereich === "fuss" ? "zu Fuss" : "Rad"}: ${teile.join(", ")}.${luecke}`;
    })
    .join("\n");
}
