/**
 * Die Bewertungen auf der Startseite (seit dem 18.10.2026).
 *
 * Die App fragt jede Athletin und jeden Athleten nach zwei Wochen einmal nach
 * einer Note von 1 bis 5 und schreibt den Stand als content/bewertungen.json
 * ueber GitHub ins Repo (web/lib/bewertungWebsite.ts) — der Schnitt ueber ALLE
 * Antworten, einzeln nur die Stimmen, denen der Athlet zugestimmt und die der
 * Inhaber freigegeben hat. Die Form der Datei kommt aus web/lib/bewertung.ts
 * (websiteStand); tests/bewertungen.test.mjs haelt beide gleich.
 *
 * Fehlt die Datei, gibt es keinen Abschnitt. Ist sie kaputt, bricht der Bau —
 * lieber laut als eine Seite mit erfundenen Zahlen. Rein bis auf das Lesen der
 * Datei, ohne Importe ohne Endung (der Test laedt dieses Modul direkt).
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

/** Unter so vielen Bewertungen kein Abschnitt — „5.0 aus 1“ sagt nichts. Dieselbe Zahl wie web/lib/bewertung.ts WEBSITE_MINDESTENS. */
export const BEWERTUNGEN_MINDESTENS = 3;

export type Stimme = { wert: number; text: string | null; name: string | null; sportart: string | null; monat: string };
export type Bewertungen = {
  anzahl: number;
  schnitt: number | null;
  verteilung: Record<"1" | "2" | "3" | "4" | "5", number>;
  stimmen: Stimme[];
};

const istNote = (w: unknown): w is number => typeof w === "number" && Number.isInteger(w) && w >= 1 && w <= 5;
const textOderNull = (t: unknown, max: number): t is string | null => t === null || (typeof t === "string" && t.trim().length > 0 && t.length <= max);

/** Prueft die Datei und gibt sie typisiert zurueck — oder wirft mit dem Grund. */
export function pruefeBewertungen(roh: unknown): Bewertungen {
  const f = (grund: string) => new Error(`content/bewertungen.json: ${grund}`);
  if (!roh || typeof roh !== "object") throw f("kein Objekt");
  const b = roh as Record<string, unknown>;
  if (typeof b.anzahl !== "number" || !Number.isInteger(b.anzahl) || b.anzahl < 0) throw f("anzahl fehlt");
  const v = b.verteilung as Record<string, unknown> | undefined;
  if (!v || typeof v !== "object") throw f("verteilung fehlt");
  let summe = 0;
  for (const k of ["1", "2", "3", "4", "5"]) {
    const n = v[k];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0) throw f(`verteilung.${k} fehlt`);
    summe += n;
  }
  if (summe !== b.anzahl) throw f("verteilung passt nicht zur anzahl");
  if (b.anzahl === 0 ? b.schnitt !== null : typeof b.schnitt !== "number") throw f("schnitt passt nicht zur anzahl");
  if (b.anzahl > 0) {
    const gerechnet = Math.round(([1, 2, 3, 4, 5].reduce((s, w) => s + w * (v[String(w)] as number), 0) / b.anzahl) * 10) / 10;
    if (gerechnet !== b.schnitt) throw f(`schnitt ${b.schnitt} ist nicht der Schnitt der verteilung (${gerechnet})`);
  }
  if (!Array.isArray(b.stimmen)) throw f("stimmen fehlt");
  for (const [i, s] of (b.stimmen as Record<string, unknown>[]).entries()) {
    if (!istNote(s?.wert)) throw f(`stimmen[${i}].wert ist keine Note von 1 bis 5`);
    if (!textOderNull(s.text, 600)) throw f(`stimmen[${i}].text`);
    if (!textOderNull(s.name, 60)) throw f(`stimmen[${i}].name`);
    if (!textOderNull(s.sportart, 60)) throw f(`stimmen[${i}].sportart`);
    // „Ohne Namen“ heisst auch ohne Sportart (web/lib/bewertung.ts websiteStand).
    if (s.name === null && s.sportart !== null) throw f(`stimmen[${i}] hat eine Sportart ohne Namen`);
    if (typeof s.monat !== "string" || !/^\d{4}-\d{2}$/.test(s.monat)) throw f(`stimmen[${i}].monat`);
  }
  return b as unknown as Bewertungen;
}

/** Zeigt die Startseite den Abschnitt? */
export function zeigeBewertungen(b: Bewertungen | null): b is Bewertungen {
  return b != null && b.anzahl >= BEWERTUNGEN_MINDESTENS;
}

/** „2026-10“ → „Oktober 2026“. */
export function monatText(monat: string): string {
  const d = new Date(`${monat}-15T12:00:00Z`);
  return new Intl.DateTimeFormat("de-CH", { month: "long", year: "numeric", timeZone: "UTC" }).format(d);
}

/** Die Datei aus dem Repo — null, wenn es (noch) keine gibt. */
export function leseBewertungen(verzeichnis = path.join(process.cwd(), "content")): Bewertungen | null {
  const datei = path.join(verzeichnis, "bewertungen.json");
  if (!existsSync(datei)) return null;
  return pruefeBewertungen(JSON.parse(readFileSync(datei, "utf8")));
}
