/**
 * Ein kleiner Markdown-Leser fuer die zwei Referenzdokumente auf /framework.
 *
 * Bewusst keine Bibliothek: die Dokumente benutzen genau sieben Formen
 * (Zwischenueberschriften ###, Listen mit Einrueckung, nummerierte Listen,
 * Tabellen mit Ausrichtungszeile, **fett**, `code`, Codebloecke und ---),
 * und eine vollstaendige Markdown-Bibliothek braechte HTML-Durchreichung,
 * Links und Bilder mit — Dinge, die ein Referenzdokument nie braucht und
 * die man nicht ungeprueft in eine Seite rendern will.
 *
 * Reine Funktionen ohne DOM: das Rendern uebernimmt
 * components/framework/MarkdownLeicht.tsx, geprueft wird hier.
 */

export type Inline = { art: "text" | "fett" | "code"; text: string };

export type ListenPunkt = { inhalt: Inline[]; kinder: Liste | null };
export type Liste = { art: "ul" | "ol"; punkte: ListenPunkt[] };

export type Block =
  | { art: "h3"; inhalt: Inline[] }
  | { art: "p"; inhalt: Inline[] }
  | { art: "liste"; liste: Liste }
  | { art: "tabelle"; kopf: Inline[][]; zeilen: Inline[][][] }
  | { art: "code"; text: string }
  | { art: "hr" };

/** **fett** und `code` im Fliesstext. Ein einzelnes Sternchen ("3 * 4") bleibt Text. */
export function inline(text: string): Inline[] {
  const out: Inline[] = [];
  const re = /(\*\*([^*]+?)\*\*)|(`([^`]+?)`)/g;
  let pos = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > pos) out.push({ art: "text", text: text.slice(pos, m.index) });
    if (m[2] != null) out.push({ art: "fett", text: m[2] });
    else if (m[4] != null) out.push({ art: "code", text: m[4] });
    pos = m.index + m[0].length;
  }
  if (pos < text.length) out.push({ art: "text", text: text.slice(pos) });
  return out;
}

const LISTENPUNKT = /^(\s*)(?:[-*]|(\d+)\.)\s+(.*)$/;
const TABELLENZEILE = /^\s*\|.*\|\s*$/;
const AUSRICHTUNG = /^\s*\|(\s*:?-+:?\s*\|)+\s*$/;

function zellen(zeile: string): Inline[][] {
  const innen = zeile.trim().replace(/^\|/, "").replace(/\|$/, "");
  return innen.split("|").map((z) => inline(z.trim()));
}

type RohPunkt = { tiefe: number; nummeriert: boolean; text: string };

/** Baut aus flachen Punkten mit Einruecktiefe einen Listenbaum (eine Ebene je 2 Spaces). */
function baueListe(punkte: RohPunkt[], von: number, bis: number): Liste {
  const basis = punkte[von].tiefe;
  const liste: Liste = { art: punkte[von].nummeriert ? "ol" : "ul", punkte: [] };
  let i = von;
  while (i < bis) {
    const p = punkte[i];
    let j = i + 1;
    while (j < bis && punkte[j].tiefe > basis) j++;
    liste.punkte.push({
      inhalt: inline(p.text),
      kinder: j > i + 1 ? baueListe(punkte, i + 1, j) : null,
    });
    i = j;
  }
  return liste;
}

export function parseMarkdown(text: string): Block[] {
  const zeilen = text.replace(/\r\n?/g, "\n").split("\n");
  const bloecke: Block[] = [];
  let absatz: string[] = [];

  const absatzSchliessen = () => {
    if (absatz.length) {
      bloecke.push({ art: "p", inhalt: inline(absatz.join(" ")) });
      absatz = [];
    }
  };

  let i = 0;
  while (i < zeilen.length) {
    const z = zeilen[i];

    if (/^\s*```/.test(z)) {
      absatzSchliessen();
      const code: string[] = [];
      i++;
      while (i < zeilen.length && !/^\s*```/.test(zeilen[i])) code.push(zeilen[i++]);
      i++; // schliessende Zeile
      bloecke.push({ art: "code", text: code.join("\n") });
      continue;
    }

    if (/^\s*$/.test(z)) {
      absatzSchliessen();
      i++;
      continue;
    }

    if (/^---+\s*$/.test(z)) {
      absatzSchliessen();
      bloecke.push({ art: "hr" });
      i++;
      continue;
    }

    const ueberschrift = /^#{3,}\s+(.*)$/.exec(z);
    if (ueberschrift) {
      absatzSchliessen();
      bloecke.push({ art: "h3", inhalt: inline(ueberschrift[1].trim()) });
      i++;
      continue;
    }

    if (TABELLENZEILE.test(z)) {
      absatzSchliessen();
      const roh: string[] = [];
      while (i < zeilen.length && TABELLENZEILE.test(zeilen[i])) roh.push(zeilen[i++]);
      const ohneAusrichtung = roh.filter((r) => !AUSRICHTUNG.test(r));
      if (ohneAusrichtung.length === 0) continue;
      const [kopf, ...rest] = ohneAusrichtung.map(zellen);
      // Eine Tabelle ohne Ausrichtungszeile hat keinen Kopf — dann ist die
      // erste Zeile eine gewoehnliche Datenzeile.
      const hatKopf = roh.length > 1 && AUSRICHTUNG.test(roh[1]);
      bloecke.push(hatKopf ? { art: "tabelle", kopf, zeilen: rest } : { art: "tabelle", kopf: [], zeilen: [kopf, ...rest] });
      continue;
    }

    if (LISTENPUNKT.test(z)) {
      absatzSchliessen();
      const punkte: RohPunkt[] = [];
      while (i < zeilen.length) {
        const m = LISTENPUNKT.exec(zeilen[i]);
        if (m) {
          punkte.push({ tiefe: Math.floor(m[1].length / 2), nummeriert: m[2] != null, text: m[3].trim() });
          i++;
          continue;
        }
        // Eine eingerueckte Fortsetzungszeile gehoert zum letzten Punkt.
        if (punkte.length && /^\s{2,}\S/.test(zeilen[i]) && !/^\s*$/.test(zeilen[i])) {
          punkte[punkte.length - 1].text += " " + zeilen[i].trim();
          i++;
          continue;
        }
        break;
      }
      bloecke.push({ art: "liste", liste: baueListe(punkte, 0, punkte.length) });
      continue;
    }

    absatz.push(z.trim());
    i++;
  }
  absatzSchliessen();
  return bloecke;
}

/** Nur der Text, ohne Auszeichnung — fuer Ueberschriften im Inhaltsverzeichnis und Tests. */
export function nurText(inhalt: Inline[]): string {
  return inhalt.map((t) => t.text).join("");
}
