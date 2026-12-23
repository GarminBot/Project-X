// Sportart-Grenze fuer Reihen und Schwellen.
//
// Der Anlass (07.09.2026): auf /analytics lag in der Rad-Leistungsreihe ein
// Punkt "Morning Run" mit 310 W — und mit ihm 64 weitere Laeufe. Erich traegt
// einen Laufleistungsmesser (Stryd, CP 373 W), und Laufwatt landen in
// DENSELBEN Spalten wie Radwatt (activities.avg_watts/normalized_watts). Das
// ist richtig so: die Spalte ist sportneutral, ein Watt ist ein Watt. Falsch
// war die Reihe: sie las "alles mit Watt" und legte die Rad-FTP darunter.
//
// Gegen 180 W Rad-FTP sind 310 W Laufleistung "ueber der FTP im roten
// Bereich" — gegen 373 W Stryd-CP sind sie ein lockerer Grundlagenlauf. Die
// Zahl war nie falsch, nur ihr Massstab. Deshalb gibt es hier GENAU EINE
// Stelle, die sagt, welche Schwelle zu welcher Sportart gehoert, und eine,
// die eine Reihe auf eine Sportart begrenzt. Wer Watt gegen eine Schwelle
// stellt oder eine Watt-Reihe zeichnet, geht hier durch — der Test in
// tests/sportreihe.test.mjs haelt das fest.
//
// Was das NICHT ist: eine Korrektur gespeicherter Daten. Es gibt nichts zu
// korrigieren. Ein Lauf mit 310 W ist ein Lauf mit 310 W.

import type { PerformanceSettings } from "@/db/schema";
import { classifySport, type SportBucket } from "./trainingLoad";
import { istMxEinheit } from "./mx";
import { sportFamilie, type SportFamilie } from "./sportFamilie";

export type Schwellenleistung = {
  watt: number | null;
  /** Welches Feld die Schwelle stellt — fuer Beschriftung und Erklaerung. */
  feld: "ftpWatts" | "strydCpWatts" | null;
  sport: SportBucket;
};

/**
 * Die Schwellenleistung, gegen die eine Einheit dieses Typs zu messen ist.
 *
 * Rad → FTP. Laufen → Stryd-CP (Critical Power). Alles andere → keine: fuer
 * Schwimmen, Kraft oder Fussball gibt es keine Watt-Schwelle, und eine
 * geliehene FTP waere genau der Fehler, den dieses Modul beseitigt. Ohne
 * passende Schwelle bleibt der Intensitaetsfaktor leer — lieber keine Zahl
 * als eine gegen den falschen Massstab.
 */
export function schwellenleistungFuer(type: string, settings: PerformanceSettings | null | undefined): Schwellenleistung {
  const sport = classifySport(type);
  const zahl = (v: number | undefined): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);
  if (sport === "ride") return { watt: zahl(settings?.ftpWatts), feld: "ftpWatts", sport };
  if (sport === "run") return { watt: zahl(settings?.strydCpWatts), feld: "strydCpWatts", sport };
  return { watt: null, feld: null, sport };
}

/**
 * Eine Reihe auf GENAU eine Sportart begrenzen. Trivial — und genau deshalb
 * als Funktion: die Analytics-Reihe hat sie vergessen, weil der Filter dort
 * ein Einzeiler zwischen zwanzig anderen war.
 */
export function nurSportart<T extends { type: string }>(activities: readonly T[], sport: SportBucket): T[] {
  return activities.filter((a) => classifySport(a.type) === sport);
}

// ── WELCHE DATEN ZUERST KOMMEN ──────────────────────────────────────────────
//
// Der Anlass (25.10.2026, Fynn): "wenn jemand Rad als Hauptsportart gewaehlt
// hat, kann es stoerend sein, wenn immer zuerst die Laufdaten kommen". Die App
// war auf Laeufer gebaut: Reiter "Laufen, Rad", Lauf-Schwellen vor der FTP,
// die Laufprognose vor der Leistung auf dem Rad, VO2max Laufen vor Rad, und
// auf dem Dashboard "Ø Tempo Laufen" auch fuer jemanden, der in 90 Tagen 60
// Mal Rad gefahren und 3 Mal gelaufen ist.
//
// Die Reihenfolge steht deshalb HIER und nur hier. Jede Seite, der Uhr-Block,
// der Coach-Kontext und die Werkzeuge ordnen ueber disziplinReihenfolge() —
// wer daneben wieder fest "Laufen, Rad" schreibt, faellt im Waechter
// tests/sportReihenfolge.test.mjs auf.
//
// Was das NICHT ist: ein Filter. Es faellt nichts weg; die Laufdaten eines
// Radfahrers stehen weiter da, nur nach seinen eigenen.

/** Eine Disziplin, nach der die App Daten ordnet — die Sportart-Familien ohne "sonst". */
export type Disziplin = Exclude<SportFamilie, "sonst">;

/**
 * So heisst eine Disziplin auf Seiten und im Coach-Kontext. Kraft heisst
 * Athletik (Wortwahl Fynn). "ski" heisst nur fuer Langlauf-Athleten
 * "Langlauf" (disziplinNamen) — die Geraete liefern Alpin, Skitour und
 * Langlauf oft gleich als "Ski", und ein Skitag eines Laeufers ist kein
 * Langlauf.
 */
export const DISZIPLIN_NAME: Record<Disziplin, string> = {
  lauf: "Laufen",
  rad: "Rad",
  schwimmen: "Schwimmen",
  kraft: "Athletik",
  fussball: "Fussball",
  ski: "Ski",
  mx: "Motocross",
};

/** Die Namen fuer EIN Profil: wer Langlauf als Haupt- oder Zweitsportart hat, liest "Langlauf" statt "Ski". */
export function disziplinNamen(sport: string | null | undefined, zweitsportarten?: readonly string[] | null): Record<Disziplin, string> {
  const langlauf = sport === "ski" || (zweitsportarten ?? []).includes("ski");
  return langlauf ? { ...DISZIPLIN_NAME, ski: "Langlauf" } : DISZIPLIN_NAME;
}

/**
 * Was je Hauptsportart vorn steht — so entschieden am 25.10.2026 (Fynn, per
 * Rueckfrage, nicht neu aufrollen):
 *   - Laufsport, Triathlon, Hyrox, Fussball: Laufen zuerst. Triathlon bewusst
 *     Laufen vor Rad ("wie heute"), Fussball mit seinen Matches und der
 *     Athletik gleich danach, Hyrox mit den Stationen (Athletik).
 *   - Radsport, MTB: Rad zuerst.
 *   - Motocross: Athletik, dann die Motos, dann Rad (die Rad-Grundlage der
 *     Trainingsgrundlagen, 16.4), dann Laufen.
 *   - Fitness: Athletik — danach die Zweitsportart, sonst die Stunden.
 *   - Langlauf: die Langlauf-Einheiten selbst (auch Rollski), dann Laufen,
 *     dann Rad.
 * Was hier nicht steht, ordnen Zweitsportarten und Trainingsstunden.
 */
const KOPF: Record<string, readonly Disziplin[]> = {
  laufsport: ["lauf", "rad"],
  radsport: ["rad", "lauf"],
  mtb: ["rad", "lauf"],
  triathlon: ["lauf", "rad", "schwimmen"],
  hyrox: ["lauf", "kraft"],
  fussball: ["lauf", "fussball", "kraft"],
  mx: ["kraft", "mx", "rad", "lauf"],
  fitness: ["kraft"],
  ski: ["ski", "lauf", "rad"],
};

/** Was nach Kopf, Zweitsportarten und Stunden noch fehlt, in dieser festen Folge. */
const REST: readonly Disziplin[] = ["lauf", "rad", "schwimmen", "kraft", "fussball", "ski", "mx"];

/** Ueber dieses Fenster entscheiden die Stunden, wo Kopf und Zweitsportart nichts sagen ("die letzten Wochen"). */
export const STUNDEN_FENSTER_TAGE = 28;

/**
 * Die Disziplin einer Einheit. Laufen, Rad und Schwimmen kommen aus
 * classifySport — dieselbe Grenze wie Tempo-Reihen, Zonen und Trainingslast,
 * sonst zaehlte ein "Sonstiges" mit dem Titel "Morning Run" im Wochenbalken
 * als Lauf und fehlte im Tempo-Trend. Erst was dort "other" ist, wird ueber
 * Typ und Titel benannt (Athletik, Fussball, Langlauf, Motocross).
 */
export function disziplinDerEinheit(a: { type: string; title?: string | null }): Disziplin | null {
  // Motos zuerst, ueber DIESELBE Erkennung wie Trainingslast und Planung
  // (lib/mx.ts istMxEinheit): Garmin liefert sie als type "other" mit dem
  // Titel "<Ort> Mo" — sportFamilie kennt "mo" nicht, und ohne diese Zeile
  // stand der eigene Teil "Motocross" beim MX-Fahrer leer (Pruefung
  // 25.10.2026). Ein Typ "motorcycling" laege sonst ueber "cycl" beim Rad.
  const b = classifySport(a.type);
  if ((b === "other" && istMxEinheit(a.type, a.title)) || /motocross|motorcycl|(^|[^a-z])mx([^a-z]|$)/i.test(a.type)) return "mx";
  if (b === "run") return "lauf";
  if (b === "ride") return "rad";
  if (b === "swim") return "schwimmen";
  const f = sportFamilie(a.type) ?? sportFamilie(a.title);
  // Ski ohne Pistentage: Garmin trennt "resort_skiing" vom Langlauf, und
  // Abfahrt ist weder Langlauf noch Ausdauertraining — sie stuende sonst mit
  // 40 km/h im Langlauf-Tempo. Wo eine Quelle nur "Ski" sagt, bleibt es Ski.
  if (f === "ski" && /resort|downhill|alpin|snowboard|piste/i.test(`${a.type} ${a.title ?? ""}`)) return null;
  if (f === "kraft" || f === "fussball" || f === "ski" || f === "mx") return f;
  return null;
}

type Einheit = { type: string; title?: string | null; durationMin: number; date: string };

/**
 * Die Reihenfolge der Disziplinen fuer EIN Profil. Immer alle sieben, damit
 * jeder Aufrufer jede Disziplin findet; vorn steht, was zur eigenen Sportart
 * gehoert.
 *
 * Aufbau: der Kopf der Hauptsportart (KOPF), dann je Zweitsportart deren
 * erste Disziplin, dann Laufen und Rad nach Trainingsstunden der letzten
 * STUNDEN_FENSTER_TAGE Tage (bei Gleichstand oder ohne Einheiten Laufen
 * zuerst), dann der Rest fest. Die Stunden entscheiden damit nur, wo Kopf und
 * Zweitsportart schweigen — heute nur bei Fitness ohne Zweitsportart.
 */
export function disziplinReihenfolge(
  sport: string | null | undefined,
  opts: { zweitsportarten?: readonly string[] | null; einheiten?: readonly Einheit[]; heute?: string } = {},
): Disziplin[] {
  const liste: Disziplin[] = [];
  const dazu = (d: Disziplin) => {
    if (!liste.includes(d)) liste.push(d);
  };
  for (const d of KOPF[sport ?? ""] ?? []) dazu(d);
  for (const z of opts.zweitsportarten ?? []) {
    const erste = KOPF[z]?.[0];
    if (erste) dazu(erste);
  }
  const offen = (["lauf", "rad"] as const).filter((d) => !liste.includes(d));
  if (offen.length === 2 && opts.einheiten && opts.heute) {
    const ab = shiftIso(opts.heute, -(STUNDEN_FENSTER_TAGE - 1));
    const min = { lauf: 0, rad: 0 };
    for (const e of opts.einheiten) {
      if (e.date < ab || e.date > opts.heute) continue;
      const d = disziplinDerEinheit(e);
      if (d === "lauf" || d === "rad") min[d] += e.durationMin;
    }
    if (min.rad > min.lauf) offen.reverse();
  }
  for (const d of offen) dazu(d);
  for (const d of REST) dazu(d);
  return liste;
}

/** Kommt a vor b? */
export function kommtVor(reihenfolge: readonly Disziplin[], a: Disziplin, b: Disziplin): boolean {
  return reihenfolge.indexOf(a) < reihenfolge.indexOf(b);
}

/**
 * Eine Liste nach Disziplin ordnen — stabil, damit innerhalb einer Disziplin
 * die bisherige Folge bleibt (z.B. Garmins typeId bei den Bestleistungen).
 * Was keine Disziplin hat, steht am Ende.
 */
export function ordneNachDisziplin<T>(items: readonly T[], disziplin: (t: T) => Disziplin | null | undefined, reihenfolge: readonly Disziplin[]): T[] {
  const rang = (t: T) => {
    const d = disziplin(t);
    const i = d ? reihenfolge.indexOf(d) : -1;
    return i < 0 ? reihenfolge.length : i;
  };
  return items
    .map((t, i) => ({ t, i, r: rang(t) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.t);
}

/** Laufen und Rad als Reihen-Eimer, in der Folge des Profils — fuer alles, was es nur fuer diese zwei gibt (VO2max, Tempo, Schwellen). */
export function laufRadFolge(reihenfolge: readonly Disziplin[]): ("run" | "ride")[] {
  return kommtVor(reihenfolge, "rad", "lauf") ? ["ride", "run"] : ["run", "ride"];
}

/**
 * Welche Sportart-Reihe fuer die Hauptsportart des Profils gemeint ist —
 * fuer Trends, die nur EINE Sportart abbilden duerfen (aerobe Oekonomie,
 * VO2max-Abgleich). Abgeleitet aus derselben Tabelle wie die Reihenfolge:
 * die erste Ausdauer-Reihe (Laufen oder Rad), die Hauptsportart oder
 * Zweitsportart FEST vorgeben. Seit dem 25.10.2026 heisst das auch:
 * Motocross → Rad, Fussball und Langlauf → Laufen. Bei Fitness ohne
 * Zweitsportart gibt es keine Vorgabe; dann entscheidet die Mehrheit der
 * Einheiten (efTrend).
 */
export function hauptSportBucket(profileSport: string | null | undefined, zweitsportarten?: readonly string[] | null): "run" | "ride" | undefined {
  const fest = [...(KOPF[profileSport ?? ""] ?? []), ...(zweitsportarten ?? []).map((z) => KOPF[z]?.[0])];
  const erste = fest.find((d) => d === "lauf" || d === "rad");
  return erste === "rad" ? "ride" : erste === "lauf" ? "run" : undefined;
}

function shiftIso(iso: string, tage: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + tage);
  return d.toISOString().slice(0, 10);
}

/** Sportarten, deren Summe in Kilometern etwas sagt; die uebrigen stehen in Minuten. */
const STRECKEN_DISZIPLINEN: ReadonlySet<Disziplin> = new Set<Disziplin>(["lauf", "rad", "schwimmen", "ski"]);

type Umfang = { type: string; title?: string | null; distanceKm?: number | null; durationMin?: number | null };

/**
 * Der Umfang je Sportart: "Laufen 3× 24 km, Rad 2× 61 km, Athletik 1× 45 Min".
 *
 * Kilometer werden NIE ueber Sportarten addiert (R-128, 23.12.2026): eine Radausfahrt von 60 km
 * neben zwei Laeufen ergab «76 km diese Woche», und daraus wurde ein Urteil ueber den Laufumfang.
 * Ueber alles zusammen sagt nur die Zeit etwas.
 */
export function umfangJeSportart(
  einheiten: readonly Umfang[],
  reihenfolge: readonly Disziplin[] = disziplinReihenfolge(null),
  namen: Record<Disziplin, string> = DISZIPLIN_NAME,
): string {
  const je = summeJeSportart(einheiten);
  return [...reihenfolge, null]
    .filter((d) => je.has(d))
    .map((d) => {
      const s = je.get(d)!;
      return `${d ? namen[d] : "Sonstiges"} ${s.n}× ${hatWeg(d, s.km) ? kmText(s.km) : `${Math.round(s.min)} Min`}`;
    })
    .join(", ");
}

/** Nur die Kilometer, fuer enge Stellen: "Laufen 24 km · Rad 61 km". Leer, wenn keine Sportart Weg hat. */
export function kilometerJeSportart(
  einheiten: readonly Umfang[],
  reihenfolge: readonly Disziplin[],
  namen: Record<Disziplin, string>,
  hoechstens = 2,
): string {
  const je = summeJeSportart(einheiten);
  return reihenfolge
    .filter((d) => hatWeg(d, je.get(d)?.km ?? 0))
    .slice(0, hoechstens)
    .map((d) => `${namen[d]} ${kmText(je.get(d)!.km)}`)
    .join(" · ");
}

const kmText = (km: number) => `${km < 10 ? km.toFixed(1) : km.toFixed(0)} km`;
const hatWeg = (d: Disziplin | null, km: number) => d != null && STRECKEN_DISZIPLINEN.has(d) && km >= 0.5;

function summeJeSportart(einheiten: readonly Umfang[]): Map<Disziplin | null, { n: number; km: number; min: number }> {
  const je = new Map<Disziplin | null, { n: number; km: number; min: number }>();
  for (const a of einheiten) {
    const d = disziplinDerEinheit(a);
    const s = je.get(d) ?? { n: 0, km: 0, min: 0 };
    s.n++;
    s.km += a.distanceKm ?? 0;
    s.min += a.durationMin ?? 0;
    je.set(d, s);
  }
  return je;
}
