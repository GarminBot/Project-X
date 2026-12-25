// Messreihen, die kein Geraet liefert: Magermasse, Bauchumfang, Laktat (R-131).
//
// Bis zum 25.12.2026 standen sie als Notizen im Gedaechtnis, jede Koerperanalyse mit rund fuenfzehn
// Zahlen. Bei einem Konto war das mehr als die Haelfte dessen, was der Coach vor jeder Antwort las,
// und ein Verlauf war daraus nicht zu lesen. Jetzt steht jede Zahl mit ihrem Tag in der Tabelle
// `messwerte`, und im Gespraech eine Zeile je Groesse.
//
// Was health_metrics kennt (Gewicht, Koerperfett in Prozent, Ruhepuls, HRV), geht dorthin: daran
// haengen der Kalorienbedarf (lib/tdee.ts), die Bereitschaft und /analytics.
//
// Rein, ohne Datenbank. Gelesen und geschrieben wird in lib/repo.ts, eingetragen ueber
// log_health_metric (lib/healthLogTool.ts, Eingabe `werte`).

import { flach, gemeinsameThemen } from "./engines/themen";
import { istIsoTag } from "./freischaltung";
import { grenzeText, istPlausibel } from "./healthLimits";
import { STARTWERTE } from "./startwerte";

export type Messwert = { /** YYYY-MM-DD */ datum: string; groesse: string; wert: number; einheit: string };
export type Messreihe = { groesse: string; einheit: string; /** Der aelteste zuerst. */ werte: Messwert[] };
/** Was in health_metrics eine eigene Spalte hat. */
export type Tageswerte = Partial<Record<"weightKg" | "bodyFatPct" | "restingHr" | "hrv", number>>;

/** So viele Werte nimmt ein Aufruf. Eine Koerperanalyse hat rund fuenfzehn. */
const WERTE_MAX = 200;
const NAME_MAX = 40;

const EINHEITEN: readonly [RegExp, string][] = [
  [/^(?:kg|kilos?|kilogramm)$/i, "kg"],
  [/^(?:%|prozent|percent)$/i, "%"],
  [/^(?:l|liter)$/i, "l"],
  [/^(?:cm|zentimeter)$/i, "cm"],
  [/^(?:mm|millimeter)$/i, "mm"],
  [/^mmol(?:\s*\/\s*l)?$/i, "mmol/l"],
];
const bekannteEinheit = (s: string): string | null => EINHEITEN.find(([r]) => r.test(s.trim()))?.[1] ?? null;

/** Der Name ohne seine Einheit: «Magermasse (kg)» und «Magermasse kg» sind Magermasse in kg, «Magermasse (Beine)» eine eigene Groesse. */
function nameUndEinheit(name: unknown, einheit: unknown): { groesse: string; einheit: string } | null {
  if (typeof name !== "string") return null;
  const text = name.replace(/\s+/g, " ").trim();
  const hinten = /^(.+?)(?: ?\( ?([^()]+?) ?\)| ([\p{L}/]+)| ?(%))$/u.exec(text);
  const imNamen = hinten ? bekannteEinheit(hinten[2] ?? hinten[3] ?? hinten[4]) : null;
  const groesse = (imNamen && hinten ? hinten[1] : text).slice(0, NAME_MAX).trim();
  if (!/\p{L}{2,}/u.test(groesse)) return null;
  const genannt = typeof einheit === "string" ? (bekannteEinheit(einheit) ?? einheit.trim().slice(0, 12)) : "";
  return { groesse: groesse[0].toUpperCase() + groesse.slice(1), einheit: genannt || imNamen || "" };
}

/** Dieselbe Groesse, anders geschrieben: «Bauch-Umfang», «bauchumfang (cm)». */
const schluessel = (groesse: string): string => flach(nameUndEinheit(groesse, "")?.groesse ?? groesse).replace(/ /g, "");

const GEWICHT = /^(?:koerper)?gewicht$/;
const KOERPERFETT = /^(?:gesamt)?(?:koerper)?fett(?:anteil|prozent)?$|^kfa$/;
/** Was im selben Werkzeug ein eigenes Feld mit eigener Pruefung hat. */
const EIGENES_FELD: Readonly<Record<string, string>> = { schlaf: "sleepHours", schlafdauer: "sleepHours", stress: "stressScore" };

function tagesfeld(k: string, einheit: string): keyof Tageswerte | null {
  if (GEWICHT.test(k)) return "weightKg";
  if (KOERPERFETT.test(k) && (einheit === "%" || einheit === "")) return "bodyFatPct";
  return k === "ruhepuls" ? "restingHr" : k === "hrv" ? "hrv" : null;
}

/** Werte des Koerpers: sie sind ausgeblendet, solange es sein Gewicht ist (lib/koerperkomposition.ts, RF-12). */
export const istKoerperwert = (groesse: string): boolean =>
  /masse|fett|gewicht|musk|skelett|wasser|mineral|knochen|umfang|taille|huefte|bauch|bmi|kfa|segment|torso|rumpf|verhaeltnis/.test(flach(groesse));

/** «65,6 kg» und 65.6 sind dieselbe Zahl. Ein Bereich oder ein Wort ist keine. */
export function messzahl(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const m = typeof v === "string" ? /^\s*(-?\d+(?:[.,]\d+)?)\s*(?:%|\p{L}[\p{L}/]*)?\s*$/u.exec(v) : null;
  return m ? Number(m[1].replace(",", ".")) : null;
}

/** Jede Zahl in einer Eingabe, wie tief sie auch steckt. */
export function zahlenIn(x: unknown): number[] {
  if (x && typeof x === "object") return Object.values(x).flatMap(zahlenIn);
  const n = messzahl(x);
  return n == null ? [] : [n];
}

/** «62,4 kg», «23,1 %», «74 cm»: eine Zahl mit der Einheit einer Messung. */
const GEMESSEN = /(?<![\d.,])(\d{1,3}(?:[.,]\d{1,2})?)\s*(kg|%|cm|mmol(?:\/l)?)(?![\wäöüß])/gi;

/**
 * Was er in derselben Nachricht gemessen hat und nirgends steht. Schickt er zwei Analysen auf einmal,
 * trug das Modell nur die neue ein und sagte «Eingetragen» (Probe mit dem echten Modell, 26.12.2026).
 */
export function nochNichtEingetragen(nachricht: string, eingetragen: readonly number[]): string[] {
  const da = new Set(eingetragen);
  const offen = [...nachricht.matchAll(GEMESSEN)].filter((m) => !da.has(Number(m[1].replace(",", "."))));
  return [...new Set(offen.map((m) => `${m[1]} ${m[2]}`))];
}

/** Die Liste, auch als JSON-Text; null, wenn es keine ist. */
export function alsListe(roh: unknown): Record<string, unknown>[] | null {
  let liste = roh;
  if (typeof liste === "string") {
    try {
      liste = JSON.parse(liste);
    } catch {
      return null;
    }
  }
  return Array.isArray(liste) ? liste.map((x) => (x && typeof x === "object" ? (x as Record<string, unknown>) : { groesse: x })) : null;
}

/** In welche Reihe ein Wert gehoert. Nie zwei Einheiten in einer: Muskelmasse in Prozent bekommt neben der in Kilogramm eine eigene. */
function reiheFuer(name: string, einheit: string, reihen: readonly { groesse: string; einheit: string }[]): { groesse: string; einheit: string } {
  const gleich = reihen.filter((r) => schluessel(r.groesse) === schluessel(name));
  const da = gleich.find((r) => r.einheit === einheit) ?? (einheit === "" ? gleich[0] : gleich.find((r) => r.einheit === ""));
  if (da) return { groesse: da.groesse, einheit: da.einheit || einheit };
  return { groesse: gleich.length > 0 ? `${name} (${einheit})` : name, einheit };
}

/**
 * Die Werte, wie das Modell sie schickt: je Wert {groesse, wert, einheit, date}. Was nicht passt,
 * kommt einzeln zurueck, statt alles zu kippen (wie reiheAusEingabe in lib/healthLogTool.ts).
 */
export function werteAusEingabe(
  roh: unknown,
  p: { heute: string; /** Fuer Werte ohne eigenes Datum. */ tag: string; bestand: readonly Messwert[] },
): { werte: Messwert[]; tage: Map<string, Tageswerte>; abgelehnt: string[] } | { fehler: string } {
  const liste = alsListe(roh);
  if (!liste) return { fehler: "werte muss eine Liste sein: je Wert groesse, wert, einheit und date." };
  if (liste.length > WERTE_MAX) return { fehler: `werte nimmt höchstens ${WERTE_MAX} Werte je Aufruf, teile sie auf.` };

  const reihen: { groesse: string; einheit: string }[] = messreihen(p.bestand).map(({ groesse, einheit }) => ({ groesse, einheit }));
  const neu = new Map<string, Messwert>();
  const tage = new Map<string, Tageswerte>();
  const abgelehnt: string[] = [];
  for (const e of liste) {
    const kopf = nameUndEinheit(e.groesse, e.einheit);
    if (!kopf) {
      abgelehnt.push(`ein Wert ohne groesse (${JSON.stringify(e).slice(0, 60)})`);
      continue;
    }
    const datum = typeof e.date === "string" && e.date.trim() ? e.date.trim() : p.tag;
    const nein = (grund: string) => abgelehnt.push(`${kopf.groesse} ${String(e.wert ?? "ohne Wert")} (${datum}): ${grund}`);
    const wert = messzahl(e.wert);
    const k = schluessel(kopf.groesse);
    const feld = tagesfeld(k, kopf.einheit);
    if (wert == null) nein("keine Zahl");
    else if (!istIsoTag(datum)) nein("kein gültiges Datum");
    else if (datum > p.heute) nein("liegt in der Zukunft");
    else if (EIGENES_FELD[k]) nein(`gehört ins Feld ${EIGENES_FELD[k]}`);
    else if (feld === "weightKg" && !["kg", ""].includes(kopf.einheit)) nein("Gewicht nur in kg");
    else if (feld) {
      const v = feld === "restingHr" ? Math.round(wert) : wert;
      const schon = tage.get(datum)?.[feld];
      if (!istPlausibel(feld, v)) nein(`unplausibel (erwartet ${grenzeText(feld)})`);
      else if (schon != null && schon !== v) nein(`steht zweimal da, ${schon} genommen`);
      else tage.set(datum, { ...tage.get(datum), [feld]: v });
    } else {
      // Koerperfett in Kilogramm ist die Fettmasse.
      const ziel = reiheFuer(KOERPERFETT.test(k) ? "Fettmasse" : kopf.groesse, kopf.einheit, reihen);
      const schon = neu.get(`${ziel.groesse}|${datum}`);
      if (schon && schon.wert !== wert) nein(`steht zweimal da, ${schon.wert} genommen`);
      else neu.set(`${ziel.groesse}|${datum}`, { datum, wert, ...ziel });
      reihen.push(ziel);
    }
  }
  return { werte: [...neu.values()], tage, abgelehnt };
}

/**
 * Welche gespeicherten Werte mit `delete` weg sollen. Ohne Datum nur, wenn es einen einzigen gibt.
 * Gewicht und Co. stehen beim Tag, nicht in einer Reihe.
 */
export function werteZumLoeschen(
  roh: unknown,
  p: { heute: string; tag: string | null; bestand: readonly Messwert[]; koerperAus: boolean },
): { weg: Messwert[]; offen: string[] } {
  const weg: Messwert[] = [];
  const offen: string[] = [];
  for (const e of alsListe(roh) ?? []) {
    const kopf = nameUndEinheit(e.groesse, e.einheit);
    if (!kopf) continue;
    const datum = typeof e.date === "string" && e.date.trim() ? e.date.trim() : p.tag;
    const reihen = messreihen(p.bestand).filter((r) => schluessel(r.groesse) === schluessel(kopf.groesse) && (!kopf.einheit || r.einheit === kopf.einheit));
    const treffer = reihen.flatMap((r) => r.werte).filter((w) => !datum || w.datum === datum);
    const zeige = (r: Messreihe) =>
      p.koerperAus && istKoerperwert(r.groesse) ? `${r.groesse} vom ${r.werte.map((w) => tagKurz(w.datum, p.heute)).join(", ")}` : reihenZeile(r, p.heute, WERTE_MAX);
    if (treffer.length === 1) weg.push(treffer[0]);
    else if (reihen.length > 0) offen.push(`${treffer.length === 0 ? `Am ${datum} steht kein Wert, da ist` : "Welcher Wert?"} ${reihen.map(zeige).join("; ")}`);
    else if (tagesfeld(schluessel(kopf.groesse), kopf.einheit)) offen.push(`${kopf.groesse}: das steht beim Tag, lösch ihn mit delete und date, ohne werte`);
    else offen.push(`${kopf.groesse}: dazu ist nichts gespeichert`);
  }
  return { weg, offen };
}

/** Je Groesse eine Reihe: die zuletzt gemessene zuerst, am selben Tag die laengere. */
export function messreihen(werte: readonly Messwert[]): Messreihe[] {
  const je = new Map<string, Messwert[]>();
  for (const w of werte) je.set(w.groesse, [...(je.get(w.groesse) ?? []), w]);
  const letzter = (r: Messreihe) => r.werte[r.werte.length - 1].datum;
  return [...je]
    .map(([groesse, liste]) => {
      const sortiert = liste.sort((a, b) => a.datum.localeCompare(b.datum));
      return { groesse, einheit: sortiert.findLast((w) => w.einheit)?.einheit ?? "", werte: sortiert };
    })
    .sort((a, b) => letzter(b).localeCompare(letzter(a)) || b.werte.length - a.werte.length || a.groesse.localeCompare(b.groesse, "de"));
}

/** «18.10.», in einem anderen Jahr «18.10.2025». */
const tagKurz = (iso: string, heute: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4) === heute.slice(0, 4) ? "" : iso.slice(0, 4)}`;
const zahl = (n: number) => String(Math.round(n * 100) / 100);

/** «Magermasse (kg): 64.8 (18.10.) → 65.6 (25.10.)». Bei einer langen Reihe der erste und die letzten Werte. */
export function reihenZeile(r: Messreihe, heute: string, hoechstens: number): string {
  const punkt = (w: Messwert) => `${zahl(w.wert)} (${tagKurz(w.datum, heute)})`;
  const text = r.werte.length > hoechstens ? `${punkt(r.werte[0])} … ${r.werte.slice(1 - hoechstens).map(punkt).join(" → ")}` : r.werte.map(punkt).join(" → ");
  const einheit = r.einheit && !r.groesse.endsWith(`(${r.einheit})`) ? ` (${r.einheit})` : "";
  return `${r.groesse}${einheit}: ${text}`;
}

/** Was eben eingetragen wurde, mit dem Wert davor: daran sieht der Coach die Richtung, ohne zu rechnen. */
export function eingetragenText(neu: readonly Messwert[], bestand: readonly Messwert[], p: { heute: string; koerperAus: boolean }): string {
  return messreihen(neu)
    .map((r) => {
      const w = r.werte[r.werte.length - 1];
      if (r.werte.length > 1) return `${r.groesse} ${r.werte.length} Werte`;
      const davor = p.koerperAus && istKoerperwert(r.groesse) ? null : bestand.filter((b) => b.groesse === r.groesse && b.datum < w.datum).sort((a, b) => b.datum.localeCompare(a.datum))[0];
      return `${r.groesse} ${zahl(w.wert)}${w.einheit ? ` ${w.einheit}` : ""}${davor ? ` (${tagKurz(davor.datum, p.heute)}: ${zahl(davor.wert)})` : ""}`;
    })
    .join(", ");
}

const TAGES_NAME: Record<keyof Tageswerte, (v: number) => string> = {
  weightKg: (v) => `Gewicht ${zahl(v)} kg`,
  bodyFatPct: (v) => `Körperfett ${zahl(v)} %`,
  restingHr: (v) => `Ruhepuls ${v}`,
  hrv: (v) => `HRV ${zahl(v)} ms`,
};
/** Was davon in den Tag ging: «Gewicht 80.7 kg, Körperfett 14 %». Bei mehreren Tagen steht das Datum dabei. */
export function tageswerteText(tage: ReadonlyMap<string, Tageswerte>, heute: string): string {
  return [...tage]
    .map(([datum, t]) => (Object.keys(t) as (keyof Tageswerte)[]).map((f) => TAGES_NAME[f](t[f]!)).join(", ") + (tage.size > 1 ? ` (${tagKurz(datum, heute)})` : ""))
    .join(", ");
}

const sichtbar = (werte: readonly Messwert[], koerperAus: boolean | undefined) => messreihen(koerperAus ? werte.filter((w) => !istKoerperwert(w.groesse)) : werte);

/** Der Block im Gespraech: je Groesse die letzten Werte, und was keinen Platz hat, beim Namen. Leer ohne Messreihen. */
export function messreihenBlock(werte: readonly Messwert[], p: { heute: string; koerperAus?: boolean }): string {
  const S = STARTWERTE.messreihen;
  const zeilen: string[] = [];
  const rest: string[] = [];
  let platz: number = S.zeichen;
  for (const r of sichtbar(werte, p.koerperAus)) {
    const zeile = `- ${reihenZeile(r, p.heute, S.werteJeReihe)}`;
    if (rest.length === 0 && zeile.length <= platz) {
      zeilen.push(zeile);
      platz -= zeile.length;
    } else rest.push(r.groesse);
  }
  if (zeilen.length === 0) return "";
  const nachsatz = rest.length > 0 ? `\n- Dazu gemessen: ${rest.join(", ")}. Die Zahlen stehen da, sobald er danach fragt.` : "";
  return `## Messreihen (von ihm, nicht vom Geraet; Neues mit log_health_metric werte)\n${zeilen.join("\n")}${nachsatz}`;
}

/** Eine Frage nach der ganzen Messung statt nach einer Groesse. */
const NACH_ALLEM = /koerper ?(?:analyse|zusammensetzung|werte|messung)|messwert|messreihe|messungen|waage/;

/** Fragt er nach einer Groesse, kommt ihre ganze Reihe mit. Nur, was der Block oben gekuerzt oder weggelassen hat. */
export function messreihenZurFrage(werte: readonly Messwert[], frage: string, p: { heute: string; koerperAus?: boolean }): string {
  const n = flach(frage);
  if (werte.length === 0 || !n) return "";
  const oben = messreihenBlock(werte, p);
  const alle = NACH_ALLEM.test(n);
  // «Mein Fett» meint auch die Fettmasse: ein Wort der Frage steht am Anfang eines Worts der Groesse.
  const worte = n.split(" ").filter((w) => w.length >= 4);
  const gemeint = (groesse: string) => gemeinsameThemen(groesse, frage) > 0 || flach(groesse).split(" ").some((g) => worte.some((w) => g.startsWith(w)));
  return sichtbar(werte, p.koerperAus)
    .filter((r) => alle || gemeint(r.groesse))
    .map((r) => `- ${reihenZeile(r, p.heute, STARTWERTE.messreihen.werteZurFrage)}`)
    .filter((zeile) => !oben.includes(zeile))
    .join("\n");
}
