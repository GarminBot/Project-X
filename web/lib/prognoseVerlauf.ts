// Wettkampfprognose im Verlauf — Garmins Zahl, Tag fuer Tag.
//
// WAS HIER STEHT UND WAS NICHT: Garmin rechnet fuer 5 km, 10 km, Halbmarathon
// und Marathon eine Prognose (VO2max plus Trainingshistorie, flache Strecke)
// und weist sie in Connect je Tag aus. Wir zeigen GENAU DIESE Zahl im Verlauf
// — keine eigene Schaetzung daneben. Das ist eine Entscheidung vom
// 15.09.2026: eine Riegel- oder VDOT-Rechnung aus Bestzeiten waere ungenauer
// als Garmins Modell, und zwei Kurven mit verschiedener Herkunft unter
// derselben Ueberschrift waeren die Sorte Widerspruch, die dieses Projekt
// schon bei der Readiness (Uhr gegen Norm) auseinanderhalten musste.
//
// WOHER DER VERLAUF KOMMT: einmalig aus Garmins Jahres-Endpunkt
// (`racepredictions/daily`, bis 365 Tage zurueck, EIN Abruf), danach aus dem
// taeglichen Schnappschuss (lib/garminMetrics.ts, `racepredictions/latest`).
// Beides landet in derselben Tabelle `garmin_metrics` — eine Zeile je Tag,
// kein zweiter Speicher fuer dieselbe Zahl.
//
// STRAVA hat seit April 2025 "Performance Predictions", aber nur in der App
// (Abo) und NICHT in der API — Referenz, Swagger und Changelog 2025/2026
// kennen das Wort "prediction" nicht. Deshalb bleibt die Ansicht bei
// Athleten ohne Garmin-Prognose LEER, mit dem Grund (prognoseLeerGrund).
//
// Reine Funktionen, kein React, keine Datenbank — damit sie im Test ohne
// Browser laufen. Datumsarithmetik ueber lib/time.ts (shiftIsoDate), wie im
// Rest des Projekts.

import { beschreibeForm, istObj, sammleListe } from "./garminAntwort";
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
/** Wie weit der Jahres-Endpunkt zurueck gefragt wird — die Bibliothek nennt 366 Tage als Obergrenze. */
export const NACHLADEN_TAGE = 365;
/** Ein nicht geglueckter Abruf wird fruehestens nach einer Woche wiederholt (ein Request je Athlet). */
export const NACHLADEN_WIEDERHOLUNG_MS = 7 * 24 * 3600 * 1000;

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
 * Tag ist es keine Prognose, sondern eine andere Einheit — dieselbe Regel
 * wie beim Last-Verhaeltnis (lib/garminMetrics.ts): lieber kein Wert als ein
 * falscher.
 */
const BAND: Record<PrognoseKey, [number, number]> = {
  race5kSec: [10 * 60, 90 * 60],
  race10kSec: [20 * 60, 3 * 3600],
  raceHalfSec: [50 * 60, 6 * 3600],
  raceMarathonSec: [100 * 60, 12 * 3600],
};

/** Garmins Feldnamen, in der Antwort von `latest` belegt (lib/garminMetrics.ts liest dieselben). */
const FELD: Record<PrognoseKey, string> = {
  race5kSec: "time5K",
  race10kSec: "time10K",
  raceHalfSec: "timeHalfMarathon",
  raceMarathonSec: "timeMarathon",
};

/** Zustand des einmaligen Nachladens, abgelegt in connections.meta.prognoseVerlauf (Garmin-Verbindung). */
export type PrognoseVerlaufStand = {
  /** ISO-Zeitpunkt des letzten Versuchs. */
  am: string;
  /** ok: Verlauf liegt vor; leer: Garmin hat nichts; unlesbar: Antwort da, kein Feld lesbar; fehler: Abruf gescheitert. */
  ergebnis: "ok" | "leer" | "unlesbar" | "fehler";
  /** Wie viele Tage geschrieben wurden (bei ok). */
  tage?: number;
  von?: string;
  bis?: string;
  /** Die Form der Antwort, wenn nichts lesbar war — damit der Feldname belegt statt geraten wird. */
  form?: string;
  fehler?: string;
};

const zahl = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Ein Feld tolerant lesen: direkt am Objekt, sonst eine Ebene tiefer. */
function feldZahl(obj: Record<string, unknown>, name: string): number | null {
  const direkt = zahl(obj[name]);
  if (direkt != null) return direkt;
  for (const v of Object.values(obj)) {
    if (istObj(v)) {
      const tiefer = zahl(v[name]);
      if (tiefer != null) return tiefer;
    }
  }
  return null;
}

function datumAus(obj: Record<string, unknown>): string | null {
  for (const k of ["calendarDate", "date", "calendarDateLocal", "day"]) {
    const v = obj[k];
    if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  }
  return null;
}

/**
 * Die Antwort des Jahres-Endpunkts lesen.
 *
 * Die Form ist nicht aus einem eigenen Abruf belegt (kein Garmin-Konto hier),
 * nur aus der Bibliothek und Community-Beschreibungen: eine Liste von Tagen
 * mit `calendarDate` und denselben Zeitfeldern wie `latest`. Deshalb
 * tolerant — Liste oder Objekt mit Liste, ein einzelner Tag ebenso — und
 * mit `form` als Diagnose, falls nichts passt. Tage nach `bis` (heute kommt
 * aus dem Schnappschuss) und Tage ohne einen einzigen plausiblen Wert fallen
 * weg; bei doppeltem Datum gewinnt der spaetere Eintrag.
 */
export function lesePrognoseVerlauf(daten: unknown, opts: { bis: string }): { tage: PrognoseTag[]; form: string } {
  const liste = istObj(daten) && datumAus(daten) ? [daten] : sammleListe(daten, ["racePredictions", "predictions", "dailyRacePredictions", "values", "items"]);
  const nachDatum = new Map<string, PrognoseTag>();
  for (const obj of liste) {
    const date = datumAus(obj);
    if (!date || date > opts.bis) continue;
    const tag: PrognoseTag = { date, race5kSec: null, race10kSec: null, raceHalfSec: null, raceMarathonSec: null };
    let hat = false;
    for (const d of PROGNOSE_DISTANZEN) {
      const v = feldZahl(obj, FELD[d.key]);
      if (v == null) continue;
      const [min, max] = BAND[d.key];
      if (v < min || v > max) continue;
      tag[d.key] = Math.round(v);
      hat = true;
    }
    if (hat) nachDatum.set(date, tag);
  }
  const tage = [...nachDatum.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return { tage, form: beschreibeForm(daten) };
}

/** Der Zeitraum fuer den Jahres-Endpunkt: bis GESTERN — heute schreibt der Schnappschuss. */
export function nachladeZeitraum(heute: string): { von: string; bis: string } {
  return { von: shiftIsoDate(heute, -NACHLADEN_TAGE), bis: shiftIsoDate(heute, -1) };
}

/**
 * Ist das Nachladen faellig?
 *
 *  - noch nie versucht: ja.
 *  - ok: nie wieder — ab da traegt der taegliche Schnappschuss.
 *  - leer, und der heutige Schnappschuss HAT eine Prognose: sofort — der
 *    Athlet hat offenbar eine neue Uhr, die es rechnet; die Historie soll
 *    nicht eine Woche warten.
 *  - sonst (leer/unlesbar/fehler): fruehestens nach NACHLADEN_WIEDERHOLUNG_MS.
 */
export function prognoseNachladenFaellig(stand: PrognoseVerlaufStand | null | undefined, jetztMs: number, snapHatPrognose: boolean): boolean {
  if (!stand) return true;
  if (stand.ergebnis === "ok") return false;
  if (stand.ergebnis === "leer" && snapHatPrognose) return true;
  const letzter = Date.parse(stand.am);
  if (!Number.isFinite(letzter)) return true;
  return jetztMs - letzter >= NACHLADEN_WIEDERHOLUNG_MS;
}

export function lesePrognoseVerlaufStand(meta: Record<string, unknown> | null | undefined): PrognoseVerlaufStand | null {
  const s = meta?.prognoseVerlauf as Partial<PrognoseVerlaufStand> | undefined;
  if (!s || typeof s.am !== "string" || !["ok", "leer", "unlesbar", "fehler"].includes(String(s.ergebnis))) return null;
  return s as PrognoseVerlaufStand;
}

export type PrognoseVerlauf = {
  /** Lueckenlose Tagesliste, der letzte Eintrag ist `heute`. */
  tage: string[];
  reihen: { key: PrognoseKey; label: string; werte: (number | null)[] }[];
  /** Ein Satz je Tag fuer die Zeile unter dem Bild — leer heisst "kein Wert". */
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
    if (!z) return "";
    return PROGNOSE_DISTANZEN.filter((d) => z[d.key] != null)
      .map((d) => `${d.label} ${formatWert(z[d.key], "dauer")}`)
      .join(" · ");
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
      teile.push(`vor 4 Wochen ${formatWert(vergleich[d.key], "dauer")} · ${richtung}`);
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
 * Warum die Ansicht leer ist — Entscheidung vom 15.09.2026: leer lassen,
 * aber mit Grund. Der Satz zu Strava steht in jedem Fall, weil er die Frage
 * beantwortet, die sich der Athlet als Naechstes stellt.
 */
export function prognoseLeerGrund(p: { garminVerbunden: boolean; stand: PrognoseVerlaufStand | null }): string {
  const strava = "Strava zeigt seine Performance Predictions nur in der App und gibt sie nicht über die Schnittstelle heraus.";
  const keineEigene = "Eine eigene Schätzung zeigen wir bewusst nicht — sie wäre ungenauer als beide.";
  if (!p.garminVerbunden) {
    return `Diese Ansicht braucht eine Uhr, die die Prognose selbst rechnet — heute ist das nur Garmin (neuere Modelle, in Garmin Connect sichtbar). ${strava} ${keineEigene}`;
  }
  const s = p.stand;
  if (!s) return `Der Verlauf wird mit dem nächsten Garmin-Abgleich geholt, bis ein Jahr zurück. ${strava}`;
  if (s.ergebnis === "leer") {
    return `Garmin liefert für dein Konto keine Wettkampfprognose (geprüft am ${kurzDatum(s.am.slice(0, 10))}). Ältere Uhren wie der Forerunner 645 rechnen sie nur auf der Uhr selbst, nicht in Garmin Connect. ${strava} ${keineEigene}`;
  }
  if (s.ergebnis === "unlesbar") {
    return `Garmin hat einen Verlauf geschickt, aber in einer Form, die wir noch nicht lesen (${s.form ?? "unbekannt"}). Der Abruf wird wöchentlich wiederholt; der heutige Stand kommt trotzdem täglich.`;
  }
  return `Der Abruf des Verlaufs ist zuletzt fehlgeschlagen (${kurzDatum(s.am.slice(0, 10))}) und wird wöchentlich wiederholt. ${strava}`;
}
