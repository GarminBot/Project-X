/**
 * Die Grundsätze aus content/grundsaetze.md: je ein Abschnitt (## Titel),
 * darunter der Text in eigenen Worten und die Studien als Liste in EINER
 * Form:
 *
 *   - **Autoren Jahr** · [Titel](https://doi.org/10.…) · Zeitschrift
 *
 * Eine Zeile, die so nicht aussieht, bricht den Build laut ab — eine Quelle,
 * die still wegfällt, sähe niemand, und ein Grundsatz ohne seine Studie wäre
 * genau die Behauptung ohne Beleg, gegen die diese Seite steht.
 *
 * Reine Funktion, ohne Dateizugriff und ohne Importe — prüfbar mit node:test.
 * Sie bekommt die Abschnitte schon zerlegt (lib/kopf.ts, abschnitte).
 */

export type Studie = { autoren: string; jahr: number; titel: string; doi: string; zeitschrift: string };
export type Grundsatz = { titel: string; text: string; studien: Studie[] };

const STUDIE = /^- \*\*(.+?) (\d{4})\*\* · \[(.+?)\]\(https:\/\/doi\.org\/(10\.\d{4,9}\/[^\s)]+)\) · (.+)$/;

export function studieAus(zeile: string): Studie | null {
  const m = STUDIE.exec(zeile.trim());
  if (!m) return null;
  return { autoren: m[1].trim(), jahr: Number(m[2]), titel: m[3].trim(), doi: m[4], zeitschrift: m[5].trim() };
}

export function grundsaetzeAus(teile: { titel: string; text: string }[]): Grundsatz[] {
  return teile.map((t) => {
    const fliesstext: string[] = [];
    const studien: Studie[] = [];
    for (const zeile of t.text.split("\n")) {
      if (zeile.trim().startsWith("- ")) {
        const s = studieAus(zeile);
        if (!s) throw new Error(`content/grundsaetze.md, „${t.titel}“: Quelle nicht in der vorgesehenen Form: ${zeile.trim()}`);
        studien.push(s);
      } else fliesstext.push(zeile);
    }
    if (studien.length === 0) throw new Error(`content/grundsaetze.md, „${t.titel}“: ein Grundsatz ohne Studie`);
    return { titel: t.titel, text: fliesstext.join("\n").trim(), studien };
  });
}
