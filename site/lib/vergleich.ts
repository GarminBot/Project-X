/**
 * Die Tabelle „Persönlicher Coach oder KI-Coach?" (content/start/vergleich.md):
 * erste Spalte das Kriterium, zweite der Coach, dritte Sniixx. Gezeigt in
 * components/Vergleich.tsx.
 *
 * Ohne Laufzeit-Importe, damit der Test sie direkt liest (tests/start.test.mjs)
 * — die Funktion bekommt die Bloecke aus parseMarkdown (lib/markdownLeicht.ts).
 * Eine Zeile ohne drei gefuellte Zellen bricht den Bau.
 */
import type { Block, Inline } from "./markdownLeicht";

export type VergleichTabelle = { spalten: [string, string]; zeilen: [string, string, string][] };

const text = (teile: Inline[]) => teile.map((t) => t.text).join("").trim();

export function vergleichAus(bloecke: Block[]): VergleichTabelle {
  const tabelle = bloecke.find((b) => b.art === "tabelle");
  if (!tabelle || tabelle.art !== "tabelle") throw new Error("content/start/vergleich.md: keine Tabelle gefunden.");
  const kopf = tabelle.kopf.map(text);
  if (kopf.length !== 3) throw new Error("content/start/vergleich.md: die Tabelle braucht drei Spalten (Kriterium, Coach, Sniixx).");
  const zeilen = tabelle.zeilen.map((z, i) => {
    const zellen = z.map(text);
    if (zellen.length !== 3 || zellen.some((c) => !c)) throw new Error(`content/start/vergleich.md: Zeile ${i + 1} hat nicht drei gefüllte Zellen.`);
    return zellen as [string, string, string];
  });
  return { spalten: [kopf[1], kopf[2]], zeilen };
}
