/**
 * Was auf dem Bild nach der Einheit steht — aus der Zeile, Garmins Detail,
 * der Spur und dem Verlauf zusammengestellt.
 *
 * Rein und ohne Netz, damit die Auswahl pruefbar ist (tests/einheitBild.test.mjs).
 * DIESELBEN ZAHLEN WIE IN DER NACHRICHT: Distanz, Dauer, Puls und Pace kommen
 * aus derselben zusammengefuehrten Zeile wie die Rueckmeldung des Coachs
 * (mergeGroupForCoaching in lib/sync.ts), die Belastung aus
 * belastungDerEinheit — nicht aus dem Verlauf nachgerechnet. Sonst stuende im
 * Bild "Ø 154 bpm" und zwei Zeilen darueber im Chat "Ø 156 bpm".
 */
import type { GarminActivityDetail } from "@/db/schema";
import { formatTempo } from "./analyticsShaping";
import type { EinheitBildDaten, Kennzahl, Runde } from "./einheitBild";
import type { Kurve } from "./einheitVerlauf";
import { alsZeile } from "./garminNennung";
import { hoehenmeterAb } from "./hoehenmeter";
import { istPistentag } from "./pistentag";
import type { Route } from "./route";
import { datumKurz, formatWert } from "./svgChart";
import { classifySport } from "./trainingLoad";
import { paceMinSek } from "./zeitformat";

/** Die Felder einer Einheit, die das Bild liest. */
export type BildEinheit = {
  id: string;
  title: string;
  date: string;
  startedAt?: string | null;
  type: string;
  distanceKm: number;
  durationMin: number;
  avgHr: number | null;
  avgPaceMinPerKm: number | null;
  avgWatts?: number | null;
  elevationGainM?: number | null;
  elevationLossM?: number | null;
  calories?: number | null;
  source: string;
  externalId?: string | null;
};

/** Mehr Zeilen machen das Bild zur Liste; der Rest steht als Zahl darunter. */
export const MAX_RUNDEN = 10;

const WOCHENTAG = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

function istKraft(typ: string): boolean {
  const t = typ.toLowerCase();
  return t.includes("strength") || t.includes("kraft") || t.includes("gym") || t.includes("weight");
}

/** Was die Uhr ausser Lauf, Rad, Schwimmen und Kraft kennt. */
const WEITERE: readonly [RegExp, string][] = [
  [/motocross/, "Motocross"],
  [/rowing/, "Rudern"],
  [/hiking/, "Wandern"],
  [/walking/, "Gehen"],
  [/golf/, "Golf"],
  [/soccer/, "Fussball"],
  // Nicht "stair_climbing": das ist der Treppensteiger.
  [/(?:indoor|rock)_climbing/, "Klettern"],
  [/mobility/, "Mobility"],
  [/yoga/, "Yoga"],
  [/ski/, "Ski"],
];

/** Die Sportart, wie er sie im Bild und in der Einheiten-Karte liest: "Lauf", "Rad", "Kraft" …, nie die Kennung der Uhr. */
export function sportName(typ: string): string {
  const t = typ.toLowerCase();
  const bucket = classifySport(typ);
  if (bucket === "run") return t.includes("trail") ? "Traillauf" : "Lauf";
  if (bucket === "ride") return t.includes("mountain") || t.includes("mtb") ? "Mountainbike" : "Rad";
  if (bucket === "swim") return "Schwimmen";
  if (istKraft(typ)) return "Kraft";
  // Strava und die manuelle Erfassung schreiben deutsch ("Fussball",
  // "Hyrox") — das kann so stehen. Garmins Kennungen ("indoor_rowing") nicht.
  if (/^[A-ZÄÖÜ][a-zäöü]+$/.test(typ.trim())) return typ.trim();
  return WEITERE.find(([muster]) => muster.test(t))?.[1] ?? "Training";
}

/**
 * Die Zeile unter dem Titel: "Lauf · Mi 21. Okt · 19:39".
 *
 * Die Uhrzeit aus der ZEICHENKETTE, nie ueber new Date(): started_at ist eine
 * Wanduhrzeit ohne Zone (db/schema.ts), und der Server laeuft in UTC.
 */
export function zeileText(e: Pick<BildEinheit, "type" | "date" | "startedAt">): string {
  const tag = new Date(`${e.date}T12:00:00Z`).getUTCDay();
  const teile = [sportName(e.type), `${WOCHENTAG[tag] ?? ""} ${datumKurz(e.date)}`.trim()];
  const uhr = e.startedAt?.match(/[T ](\d{2}:\d{2})/)?.[1];
  if (uhr) teile.push(uhr);
  return teile.join(" · ");
}

/**
 * Nur Zeichen, die die Schrift hat. Satori laedt fuer alles andere selbst
 * nach — Emoji von einem fremden Server, fehlende Schriften von Google —, und
 * genau diese Abrufe soll das Bild nicht machen: Strava-Titel tragen oft ein
 * 🏃, und der Name einer Einheit geht niemanden sonst etwas an.
 */
export function nurSchrift(text: string): string {
  return text
    .replace(/[\p{Extended_Pictographic}‍︎️⃣]/gu, "")
    .replace(/[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** "5:21/km" → ["5:21", "/km"], "28.4 km/h" → ["28.4", "km/h"]. */
function wertUndEinheit(text: string): [string, string] {
  const m = text.match(/^([\d:.,']+)\s*(.*)$/);
  return m ? [m[1], m[2]] : [text, ""];
}

/**
 * Die Dauer: auf die Sekunde, wenn wir sie kennen, sonst ehrlich in Minuten.
 * Die Runden summieren Garmins Stoppuhr; liegen sie mehr als eine Minute neben
 * der Dauer der Einheit, gehoeren sie nicht zu ihr (abgebrochener Abruf,
 * Teilaufzeichnung), und "54:00" wuerde eine Genauigkeit behaupten, die es nicht gibt.
 */
function dauer(e: BildEinheit, runden: GarminActivityDetail["runden"], verlaufSek: number | null): { zahl: Kennzahl; genau: number | null } {
  const soll = e.durationMin * 60;
  const summe = (runden ?? []).reduce((s, r) => s + (r.sekunden ?? 0), 0);
  const genau = summe > 0 && Math.abs(summe - soll) <= 60 ? summe : verlaufSek && Math.abs(verlaufSek - soll) <= 60 ? verlaufSek : null;
  if (genau != null) return { zahl: { label: "Zeit", wert: formatWert(genau, "dauer") }, genau };
  const m = Math.round(e.durationMin);
  if (m < 60) return { zahl: { label: "Zeit", wert: String(m), einheit: "Min" }, genau: null };
  return { zahl: { label: "Zeit", wert: `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`, einheit: "h" }, genau: null };
}

function distanz(e: BildEinheit): Kennzahl {
  if (classifySport(e.type) === "swim") return { label: "Distanz", wert: String(Math.round(e.distanceKm * 1000)), einheit: "m" };
  return { label: "Distanz", wert: e.distanceKm.toFixed(2), einheit: "km" };
}

function tempoKennzahl(e: BildEinheit): Kennzahl | null {
  const minProKm = e.avgPaceMinPerKm ?? (e.distanceKm > 0 && e.durationMin > 0 ? e.durationMin / e.distanceKm : null);
  if (minProKm == null) return null;
  const text = formatTempo(minProKm, e.type);
  if (!text) return null;
  const [wert, einheit] = wertUndEinheit(text);
  return { label: einheit === "km/h" ? "Ø Tempo" : "Ø Pace", wert, einheit };
}

function rundenZeilen(e: BildEinheit, runden: GarminActivityDetail["runden"]): { zeilen: Runde[]; gesamt: number; kopf: string } {
  const liste = (runden ?? []).filter((r) => (r.sekunden ?? 0) > 0);
  const rad = classifySport(e.type) === "ride";
  const zeilen = liste.slice(0, MAX_RUNDEN).map((r) => {
    const tempo =
      r.paceMinProKm && r.paceMinProKm > 0
        ? rad
          ? `${(60 / r.paceMinProKm).toFixed(1)} km/h`
          : classifySport(e.type) === "swim"
            ? `${paceMinSek(r.paceMinProKm / 10)}/100m`
            : `${paceMinSek(r.paceMinProKm)}/km`
        : "—";
    return {
      zeit: formatWert(r.sekunden ?? 0, "dauer"),
      distanz: r.distanzM && r.distanzM > 0 ? `${(r.distanzM / 1000).toFixed(2)} km` : "—",
      tempo,
      puls: r.puls ? String(r.puls) : "—",
    };
  });
  return { zeilen, gesamt: liste.length, kopf: rad ? "Tempo" : "Pace" };
}

/**
 * Die Ø-Angabe rechts ueber einer Kurve — aus der Zeile, nicht aus der Kurve.
 * Das Mittel der Kurve waere eine zweite Zahl fuer dieselbe Sache.
 */
function mittelText(k: Kurve, e: BildEinheit, tempo: Kennzahl | null, hoehe: Kennzahl | null): string | null {
  if (k.art === "pace" || k.art === "tempo") return tempo ? `Ø ${tempo.wert}${tempo.einheit === "km/h" ? " km/h" : tempo.einheit}` : null;
  if (k.art === "puls") return e.avgHr ? `Ø ${e.avgHr} bpm` : null;
  if (k.art === "leistung") return e.avgWatts ? `Ø ${e.avgWatts} W` : null;
  return hoehe ? `${hoehe.label === "Abfahrt" ? "−" : "+"}${hoehe.wert} m` : null;
}

/** Der Aufstieg; nach einem Tag auf der Piste die Abfahrt, denn hinauf fuehrt der Lift (lib/pistentag.ts). */
function hoehenKennzahl(e: BildEinheit, detail: GarminActivityDetail | null): Kennzahl | null {
  const piste = istPistentag(e);
  const m = piste ? hoehenmeterAb({ elevationLossM: e.elevationLossM, garminDetail: detail }) : e.elevationGainM;
  return m && m > 0 ? { label: piste ? "Abfahrt" : "Aufstieg", wert: String(m), einheit: "m" } : null;
}

export function bildDaten(p: {
  einheit: BildEinheit;
  /** Garmin als Quelle (lib/garminNennung.ts), sonst null. */
  nennung: string | null;
  detail: GarminActivityDetail | null;
  route: Route | null;
  kurven: Kurve[];
  dauerSek: number | null;
  belastung: number;
}): EinheitBildDaten {
  const e = p.einheit;
  const runden = rundenZeilen(e, p.detail?.runden);
  const { zahl: zeit, genau } = dauer(e, p.detail?.runden, p.dauerSek);
  const tempo = e.distanceKm > 0 ? tempoKennzahl(e) : null;
  // Die Zeitachse endet bei derselben Zahl wie "Zeit" oben: der letzte
  // Messpunkt liegt ein paar Sekunden vor dem Ende ("54:10" unter "54:13").
  const achseSek = genau != null && p.dauerSek != null && Math.abs(genau - p.dauerSek) <= 60 ? genau : p.dauerSek;

  const puls: Kennzahl | null = e.avgHr ? { label: "Ø Puls", wert: String(e.avgHr), einheit: "bpm" } : null;
  const belastung: Kennzahl | null = p.belastung > 0 ? { label: "Belastung", wert: String(p.belastung) } : null;
  const kalorien: Kennzahl | null = e.calories ? { label: "Kalorien", wert: String(e.calories), einheit: "kcal" } : null;

  // Kopf: mit Strecke Distanz, Zeit, Pace — ohne Strecke (Kraft, Rolle ohne
  // Sensor) die Zeit und was die Uhr sonst gemessen hat.
  const haupt: Kennzahl[] =
    e.distanceKm > 0
      ? [distanz(e), zeit, ...(tempo ? [tempo] : [])]
      : [zeit, ...[puls, belastung, kalorien].filter((k): k is Kennzahl => k != null)].slice(0, 3);

  const hoehe = hoehenKennzahl(e, p.detail);
  const weitere: (Kennzahl | null)[] = [
    puls,
    e.distanceKm > 0 ? hoehe : null,
    belastung,
    e.avgWatts ? { label: "Ø Leistung", wert: String(e.avgWatts), einheit: "W" } : null,
    kalorien,
    p.detail?.maxHr ? { label: "Max-Puls", wert: String(p.detail.maxHr), einheit: "bpm" } : null,
  ];
  const kennzahlen = weitere.filter((k): k is Kennzahl => k != null && !haupt.includes(k)).slice(0, 4);

  const zonen = (p.detail?.zonenMinuten ?? [])
    .filter((z) => z.minuten > 0)
    .map((z) => ({ zone: z.zone, minuten: Math.round(z.minuten) }));

  return {
    titel: nurSchrift(e.title) || sportName(e.type),
    zeile: zeileText(e),
    nennung: p.nennung ? nurSchrift(alsZeile(p.nennung)) : null,
    hauptzahlen: haupt,
    kennzahlen,
    route: p.route,
    kurven: p.kurven.map((k) => ({ ...k, mittel: mittelText(k, e, tempo, hoehe) })),
    dauerSek: achseSek,
    runden: runden.zeilen.length >= 2 ? runden.zeilen : [],
    rundenGesamt: runden.gesamt,
    tempoKopf: runden.kopf,
    zonen,
  };
}

/**
 * Gibt es etwas zu zeigen? Eine Karte, eine Kurve oder Runden — eine von Hand
 * erfasste Einheit mit Titel und Dauer bekommt kein Bild, das nur wiederholt,
 * was in der Nachricht steht (so entschieden am 24.10.2026).
 */
export function hatBildInhalt(d: EinheitBildDaten): boolean {
  return d.route != null || d.kurven.length > 0 || d.runden.length >= 2;
}
