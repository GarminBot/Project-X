// Wettkampfprognose im Verlauf, Tag fuer Tag: 5 km, 10 km, Halbmarathon, Marathon.
//
// Zwei Quellen, dieselbe Form (PrognoseTag) und dieselbe Anzeige: die EIGENE
// Rechnung aus den Laeufen (lib/eigenePrognose.ts) und Garmins Prognose aus
// gespeicherten Tagen. Die Seite zeigt die beiden NIE gemeinsam, sondern
// schaltet um: zwei Kurven verschiedener Herkunft unter derselben Ueberschrift
// waeren ein Widerspruch.
//
// Garmin gibt seine Prognose ueber die Schnittstelle nicht weiter. Was in
// `garmin_metrics` steht, stammt aus der Zeit davor und bleibt sichtbar, solange
// es ins Fenster faellt. STRAVA zeigt seine "Performance Predictions" nur in der
// App. Sonst steht nur die eigene Rechnung, darunter der Grund (PROGNOSE_LEER_GRUND).
//
// Reine Funktionen, kein React, keine Datenbank — damit sie im Test ohne
// Browser laufen. Datumsarithmetik ueber lib/time.ts (shiftIsoDate), wie im
// Rest des Projekts.

import { formatWert } from "./svgChart";
import { shiftIsoDate } from "./time";

export const PROGNOSE_DISTANZEN = [
  { key: "race5kSec", label: "5 km" },
  { key: "race10kSec", label: "10 km" },
  { key: "raceHalfSec", label: "Halbmarathon" },
  { key: "raceMarathonSec", label: "Marathon" },
] as const;
export type PrognoseKey = (typeof PROGNOSE_DISTANZEN)[number]["key"];

/** Die vier Zeitfenster der Ansicht — so, wie der Athlet sie bestellt hat. */
export const PROGNOSE_FENSTER = [
  { tage: 7, label: "1 Woche" },
  { tage: 30, label: "1 Monat" },
  { tage: 120, label: "4 Monate" },
  { tage: 182, label: "6 Monate" },
] as const;
/** Das laengste Fenster: so viele Tage laedt die Seite, alles Kuerzere ist ein Ausschnitt davon. */
export const PROGNOSE_MAX_TAGE = 182;
/** Abstand fuer die Kennzahl "vor 4 Wochen". */
export const VERGLEICH_TAGE = 28;

/** Eine Zeile des Verlaufs: ein Tag, bis zu vier Zeiten in Sekunden. */
export type PrognoseTag = {
  date: string;
  race5kSec: number | null;
  race10kSec: number | null;
  raceHalfSec: number | null;
  raceMarathonSec: number | null;
};

/**
 * Plausibilitaet in Sekunden. Unter dem Weltrekord oder ueber einem halben
 * Tag ist es keine Prognose, sondern eine andere Einheit: lieber kein Wert als
 * ein falscher.
 */
export const BAND: Record<PrognoseKey, [number, number]> = {
  race5kSec: [10 * 60, 90 * 60],
  race10kSec: [20 * 60, 3 * 3600],
  raceHalfSec: [50 * 60, 6 * 3600],
  raceMarathonSec: [100 * 60, 12 * 3600],
};

export type PrognoseVerlauf = {
  /** Lueckenlose Tagesliste, der letzte Eintrag ist `heute`. */
  tage: string[];
  reihen: { key: PrognoseKey; label: string; werte: (number | null)[] }[];
  /** Ein Satz je Tag fuer die Zeile unter dem Bild; ein Tag ohne Prognose traegt "kein Wert". */
  detail: string[];
  hatWerte: boolean;
};

/**
 * Den Verlauf fuer die Ansicht bauen: eine lueckenlose Tagesachse bis heute,
 * je Distanz eine Reihe (null an Tagen ohne Eintrag — das Bild zeigt dann
 * eine Luecke, keine erfundene Linie), und die Detailzeile je Tag.
 */
export function bauePrognoseVerlauf(zeilen: PrognoseTag[], heute: string, tage = PROGNOSE_MAX_TAGE): PrognoseVerlauf {
  const nachDatum = new Map(zeilen.map((z) => [z.date, z] as const));
  const achse: string[] = [];
  for (let i = tage - 1; i >= 0; i--) achse.push(shiftIsoDate(heute, -i));
  const reihen = PROGNOSE_DISTANZEN.map((d) => ({ key: d.key, label: d.label, werte: achse.map((t) => nachDatum.get(t)?.[d.key] ?? null) }));
  const detail = achse.map((t) => {
    const z = nachDatum.get(t);
    // "kein Wert" statt leer: die Zeile unter dem Bild faengt einen leeren
    // Text NICHT ab (`?? ` greift nur bei null/undefined), es stuende dort
    // "07.05. ·" mit nichts dahinter. In einem 6-Monate-Fenster ist das der
    // haeufigste Tag, nicht der Randfall.
    if (!z) return "kein Wert";
    const satz = PROGNOSE_DISTANZEN.filter((d) => z[d.key] != null)
      .map((d) => `${d.label} ${formatWert(z[d.key], "dauer")}`)
      .join(" · ");
    return satz || "kein Wert";
  });
  return { tage: achse, reihen, detail, hatWerte: reihen.some((r) => r.werte.some((v) => v != null)) };
}

export type PrognoseKennzahl = {
  key: PrognoseKey;
  label: string;
  /** Formatiert, null wenn es keine Prognose gibt. */
  wert: string | null;
  /** Datum des Werts — steht in der Notiz, wenn es nicht heute ist. */
  datum: string | null;
  /** Sekunden gegenueber dem Vergleichswert: negativ heisst schneller. */
  deltaSek: number | null;
  vergleichDatum: string | null;
  notiz: string | null;
  ton: "gut" | "warn" | null;
};

/** "26 s" oder "2 min 5 s" — fuer die Notiz, nie mit Vorzeichen. */
export function deltaText(sek: number): string {
  const s = Math.abs(Math.round(sek));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r ? `${m} min ${r} s` : `${m} min`;
}

/** "12.09." aus "2026-09-12" — ohne Jahr, das steht in der Achse. */
const kurzDatum = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

/** Ganze Tage zwischen zwei ISO-Datumsangaben — reine Datums-Arithmetik, keine Zeitzone im Spiel. */
const tageZwischen = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);

/**
 * Bis zu diesem Abstand heisst der Vergleich "vor 4 Wochen". Darueber wird das
 * Datum genannt: der Vergleichswert ist der letzte VOR der 28-Tage-Grenze, und
 * nach einer Luecke (Uhr nicht getragen) kann der Monate alt sein. "vor 4
 * Wochen 25:10 · 2 min 32 s schneller" liest sich dann als Fortschritt in
 * einem Monat, den es so nie gab.
 */
const VERGLEICH_NOCH_VIER_WOCHEN = 35;

/**
 * Die Kennzahl je Distanz: der neueste Wert und der Abstand zum Wert von vor
 * VERGLEICH_TAGE Tagen (der letzte davor — an einem Tag ohne Eintrag wird
 * nicht interpoliert). Schneller ist gruen, langsamer gelb; unter 5 Sekunden
 * gilt als unveraendert, das ist Garmins Rundungsrauschen.
 */
export function prognoseKennzahlen(zeilen: PrognoseTag[], heute: string): PrognoseKennzahl[] {
  const sortiert = zeilen.filter((z) => z.date <= heute).slice().sort((a, b) => (a.date < b.date ? -1 : 1));
  return PROGNOSE_DISTANZEN.map((d) => {
    const mitWert = sortiert.filter((z) => z[d.key] != null);
    const letzte = mitWert[mitWert.length - 1];
    if (!letzte) return { key: d.key, label: d.label, wert: null, datum: null, deltaSek: null, vergleichDatum: null, notiz: null, ton: null };
    const grenze = shiftIsoDate(letzte.date, -VERGLEICH_TAGE);
    const vergleich = [...mitWert].reverse().find((z) => z.date <= grenze) ?? null;
    const deltaSek = vergleich ? (letzte[d.key] as number) - (vergleich[d.key] as number) : null;
    const teile: string[] = [];
    if (letzte.date !== heute) teile.push(`Stand ${kurzDatum(letzte.date)}`);
    let ton: "gut" | "warn" | null = null;
    if (vergleich && deltaSek != null) {
      const richtung = Math.abs(deltaSek) < 5 ? "unverändert" : deltaSek < 0 ? `${deltaText(deltaSek)} schneller` : `${deltaText(deltaSek)} langsamer`;
      const abstand = tageZwischen(letzte.date, vergleich.date);
      const woher = abstand <= VERGLEICH_NOCH_VIER_WOCHEN ? "vor 4 Wochen" : `gegenüber ${kurzDatum(vergleich.date)}`;
      teile.push(`${woher} ${formatWert(vergleich[d.key], "dauer")} · ${richtung}`);
      ton = Math.abs(deltaSek) < 5 ? null : deltaSek < 0 ? "gut" : "warn";
    } else {
      teile.push("noch kein Vergleich von vor 4 Wochen");
    }
    return {
      key: d.key,
      label: d.label,
      wert: formatWert(letzte[d.key], "dauer"),
      datum: letzte.date,
      deltaSek,
      vergleichDatum: vergleich?.date ?? null,
      notiz: teile.join(" · "),
      ton,
    };
  });
}

/**
 * Warum hier nur die eigene Rechnung steht (lib/eigenePrognose.ts). Der Satz
 * steht unter ihr und beantwortet die Frage, die sich jeder stellt, der in
 * Garmin Connect oder Strava eine Prognose sieht.
 */
export const PROGNOSE_LEER_GRUND =
  "Garmin und Strava zeigen eigene Prognosen nur in ihren Apps und geben sie nicht weiter. Deshalb steht hier nur unsere Rechnung.";
