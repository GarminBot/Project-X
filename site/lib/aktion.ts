import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * Aktionscodes für die Website (01.12.2026): wer vom Flyer kommt
 * (sniixx.com/?einladung=CHLAUSLAUF…), sieht sein Angebot — ein Band oben und
 * die Tage auf den Probezeit-Knöpfen. Die Liste steht nur in
 * web/lib/aktionscodes.ts; gelesen wird sie hier per Regex aus dem Quelltext,
 * wie lib/zahlen.ts die anderen Dateien der App liest. Nie getippt.
 *
 * Beim Bau kommen nur Codes in die Seite, die dann noch gelten. Ob einer beim
 * Besuch noch gilt, prüft /bewegung.js gegen `bis` — die Seite ist statisch
 * und kann älter sein als der letzte Tag des Codes.
 *
 * Ohne Importe aus lib/ (die Tests laden die Datei direkt).
 */
export type Aktion = {
  code: string;
  /** Probezeit insgesamt mit diesem Code. */
  tage: number;
  /** Letzter gültiger Tag, Zürcher Datum (JJJJ-MM-TT). */
  gueltigBis: string;
  /** Erster Augenblick, an dem er NICHT mehr gilt: Mitternacht nach gueltigBis in Zürich, in ms. */
  bis: number;
};

const ZUERICH = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit" });
const tagIn = (ms: number) => ZUERICH.format(ms);

/** Mitternacht in Zürich nach dem Tag `tag` (JJJJ-MM-TT), in ms — Winter 23:00 UTC, Sommer 22:00 UTC. */
export function endeNach(tag: string): number {
  const [j, m, t] = tag.split("-").map(Number);
  const naechster = tagIn(Date.UTC(j, m - 1, t + 1, 12));
  for (const h of [22, 23]) {
    const ms = Date.UTC(j, m - 1, t, h);
    if (tagIn(ms) === naechster) return ms;
  }
  throw new Error(`endeNach: kein Tageswechsel in Zürich nach ${tag} gefunden`);
}

/** Die Einträge aus dem Quelltext von web/lib/aktionscodes.ts. Ein anders geformter Eintrag bricht laut. */
export function aktionenAus(quelltext: string): Aktion[] {
  const block = /export const AKTIONSCODES[^=]*=\s*\[([\s\S]*?)\n\];/.exec(quelltext)?.[1];
  if (block === undefined) throw new Error("aktionscodes.ts: AKTIONSCODES nicht gefunden — Definition verschoben?");
  const liste = [...block.matchAll(/code:\s*"([A-Z0-9]+)",\s*gesamtTage:\s*(\d+),\s*gueltigBis:\s*"(\d{4}-\d{2}-\d{2})"/g)].map((m) => ({
    code: m[1],
    tage: Number(m[2]),
    gueltigBis: m[3],
    bis: endeNach(m[3]),
  }));
  const eintraege = (block.match(/^\s*code:/gm) ?? []).length;
  if (liste.length !== eintraege) throw new Error(`aktionscodes.ts: ${eintraege} Einträge, aber ${liste.length} gelesen — code, gesamtTage und gueltigBis müssen zuerst stehen.`);
  return liste;
}

/** Was beim Bau noch gilt. */
export function aktiveAktionen(jetzt: number = Date.now(), quelltext?: string): Aktion[] {
  const text = quelltext ?? readFileSync(path.join(process.cwd(), "..", "web", "lib", "aktionscodes.ts"), "utf8");
  return aktionenAus(text).filter((a) => jetzt < a.bis);
}
