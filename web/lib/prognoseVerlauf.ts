// Wettkampfprognose im Verlauf — Garmins Zahl, Tag fuer Tag.
//
// WAS HIER STEHT UND WAS NICHT: Garmin rechnet fuer 5 km, 10 km, Halbmarathon
// und Marathon eine Prognose (VO2max plus Trainingshistorie, flache Strecke)
// und weist sie in Connect je Tag aus. Hier steht, wie DIESE Zahl gelesen,
// nachgeladen und angezeigt wird. Verlauf und Kennzahlen (bauePrognoseVerlauf,
// prognoseKennzahlen) lesen seit dem 23.09.2026 auch die EIGENE Prognose
// (lib/eigenePrognose.ts) — dieselbe Form (PrognoseTag), dieselbe Anzeige.
//
// Bis zum 23.09.2026 galt: keine eigene Schaetzung daneben, weil zwei Kurven
// verschiedener Herkunft unter derselben Ueberschrift die Sorte Widerspruch
// waeren, die dieses Projekt schon bei der Readiness (Uhr gegen Norm)
// auseinanderhalten musste. Der Betreiber hat das ueberstimmt, weil Athleten
// ohne Garmin-Prognose eine leere Ansicht sahen. Der Einwand bleibt geloest:
// die Seite zeigt die beiden NIE gemeinsam, sondern schaltet um.
//
// WOHER DER VERLAUF KOMMT: einmalig aus Garmins Jahres-Endpunkt
// (`racepredictions/daily`, bis 365 Tage zurueck, EIN Abruf), danach aus dem
// taeglichen Schnappschuss (lib/garminMetrics.ts, `racepredictions/latest`).
// Beides landet in derselben Tabelle `garmin_metrics` — eine Zeile je Tag,
// kein zweiter Speicher fuer dieselbe Zahl.
//
// STRAVA hat seit April 2025 "Performance Predictions", aber nur in der App
// (Abo) und NICHT in der API — Referenz, Swagger und Changelog 2025/2026
// kennen das Wort "prediction" nicht. Bei Athleten ohne Garmin-Prognose
// steht deshalb nur die eigene Rechnung, darunter der Grund, warum Garmins
// fehlt (prognoseLeerGrund).
//
// Reine Funktionen, kein React, keine Datenbank — damit sie im Test ohne
// Browser laufen. Datumsarithmetik ueber lib/time.ts (shiftIsoDate), wie im
// Rest des Projekts.

import { beschreibeForm, istObj, sammleListe } from "./garminAntwort";
import { formatWert } from "./svgChart";
import { shiftIsoDate, zonenTeile } from "./time";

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
export const BAND: Record<PrognoseKey, [number, number]> = {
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
  /**
   * Hatte der TAGES-Schnappschuss beim letzten Versuch eine Prognose?
   *
   * Nur dafuer da, eine AENDERUNG zu erkennen: "damals keine, heute eine"
   * heisst neue Uhr und rechtfertigt einen sofortigen zweiten Versuch. Ohne
   * dieses Feld war die Regel unten "leer + heute eine Prognose" dauerhaft
   * wahr — und damit kein einmaliger Nachschlag, sondern ein Abruf bei jedem
   * Schnappschuss (siehe prognoseNachladenFaellig).
   */
  hattePrognose?: boolean;
};

/**
 * Eine Zahl tolerant lesen — GENAU wie `findeZahl` im Schnappschuss-Pfad
 * (lib/garminMetrics.ts): Garmin liefert dieselben Zeitfelder je nach
 * Endpunkt als Zahl ODER als Zeichenkette. Zwei Leser derselben Felder mit
 * verschiedener Toleranz waeren zwei Wahrheiten — der Verlauf bliebe leer
 * ("unlesbar"), waehrend der heutige Stand aus derselben Zahl danebensteht.
 * Der leere String faellt bewusst raus (`Number("")` ist 0); alles andere
 * fangen die Plausibilitaets-Baender.
 */
const zahl = (v: unknown): number | null => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim()) {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
};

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
  // ZUERST die Liste, der Einzeltag nur als Rueckfall. Andersherum gewinnt ein
  // Umschlag, der SELBST eines der Datumsfelder traegt (Garmins Antworten tun
  // das oft, z.B. `{userProfilePK, calendarDate, racePredictions: [...]}`):
  // dann waere genau EIN Tag gelesen worden, das Ergebnis hiesse "ok" — und
  // "ok" heisst "nie wieder versuchen". Ein Umschlag ohne Liste faellt
  // weiterhin auf den Einzeltag zurueck, es geht also nichts verloren.
  const ausListe = sammleListe(daten, ["racePredictions", "predictions", "dailyRacePredictions", "values", "items"]);
  const liste = ausListe.length > 0 ? ausListe : istObj(daten) && datumAus(daten) ? [daten] : [];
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
 *  - leer, und seit dem letzten Versuch ist eine Prognose DAZUGEKOMMEN
 *    (damals keine im Schnappschuss, heute eine): sofort — der Athlet hat
 *    offenbar eine neue Uhr, die es rechnet; die Historie soll nicht eine
 *    Woche warten.
 *  - sonst (leer/unlesbar/fehler): fruehestens nach NACHLADEN_WIEDERHOLUNG_MS.
 *
 * WARUM DIE AENDERUNG EINE AENDERUNG SEIN MUSS, nicht nur ein Zustand: die
 * erste Fassung fragte bloss "leer UND heute eine Prognose". Das ist genau der
 * Normalfall eines Athleten, dessen `latest`-Endpunkt liefert, waehrend der
 * Jahres-Endpunkt mit 404 antwortet (dessen Form ist hier nicht aus einem
 * eigenen Abruf belegt) — die Bedingung blieb dauerhaft wahr, und aus dem
 * einen Abruf je Athlet wurde einer bei JEDEM Schnappschuss, also rund 32 am
 * Tag gegen Garmins inoffizielle Schnittstelle. Deshalb entscheidet der
 * mitgefuehrte `hattePrognose`.
 *
 * Ein alter Stand OHNE das Feld gilt bewusst als "unbekannt" und loest KEINE
 * Sofort-Wiederholung aus: der Wochen-Takt greift, schreibt das Feld, und ab
 * dem naechsten Mal entscheidet die Regel wieder scharf. Andersherum
 * (`!== true`) waere die Schleife fuer jeden bestehenden Stand geblieben.
 */
export function prognoseNachladenFaellig(stand: PrognoseVerlaufStand | null | undefined, jetztMs: number, snapHatPrognose: boolean): boolean {
  if (!stand) return true;
  if (stand.ergebnis === "ok") return false;
  if (stand.ergebnis === "leer" && snapHatPrognose && stand.hattePrognose === false) return true;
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
 * Warum es keine GARMIN-Prognose gibt. Seit dem 23.09.2026 steht der Satz
 * unter der eigenen Rechnung (lib/eigenePrognose.ts) statt in einer leeren
 * Ansicht — er beantwortet, warum der Reiter "Garmin" fehlt. Der Satz zu
 * Strava steht in jedem Fall, weil er die Frage beantwortet, die sich der
 * Athlet als Naechstes stellt.
 */
export function prognoseLeerGrund(p: { garminVerbunden: boolean; stand: PrognoseVerlaufStand | null; zone?: string | null }): string {
  // `am` ist ein UTC-Zeitstempel. Ohne Umrechnung steht bei einem Abruf um
  // 01:30 Ortszeit der VORTAG in der Begruendung — dieselbe Falle, die in
  // diesem Projekt schon den Fallback-Plan und den Apple-Health-Eingang
  // getroffen hat. Ohne Zone bleibt es beim Datumsteil, das ist der alte Stand.
  const amTag = (iso: string) => (p.zone ? zonenTeile(Date.parse(iso), p.zone).iso : iso.slice(0, 10));
  const strava = "Strava zeigt seine Performance Predictions nur in der App und gibt sie nicht über die Schnittstelle heraus.";
  const nurUnsere = "Deshalb steht hier nur unsere eigene Rechnung.";
  if (!p.garminVerbunden) {
    return `Eine zweite Prognose zum Vergleich gäbe es von einer Uhr, die sie selbst rechnet — heute ist das nur Garmin (neuere Modelle, in Garmin Connect sichtbar). ${strava} ${nurUnsere}`;
  }
  const s = p.stand;
  if (!s) return `Garmins Verlauf wird mit dem nächsten Garmin-Abgleich geholt, bis ein Jahr zurück. ${strava}`;
  if (s.ergebnis === "leer") {
    return `Garmin liefert für dein Konto keine Wettkampfprognose (geprüft am ${kurzDatum(amTag(s.am))}). Ältere Uhren wie der Forerunner 645 rechnen sie nur auf der Uhr selbst, nicht in Garmin Connect. ${strava} ${nurUnsere}`;
  }
  if (s.ergebnis === "unlesbar") {
    return `Garmin hat einen Verlauf geschickt, aber in einer Form, die wir noch nicht lesen (${s.form ?? "unbekannt"}). Der Abruf wird wöchentlich wiederholt; der heutige Stand kommt trotzdem täglich.`;
  }
  return `Der Abruf des Verlaufs ist zuletzt fehlgeschlagen (${kurzDatum(amTag(s.am))}) und wird wöchentlich wiederholt. ${strava}`;
}
