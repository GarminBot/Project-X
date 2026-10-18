/**
 * Ein kleiner Markdown-Leser fuer die oeffentliche Startseite
 * (content/landing.md) und die Rechtstexte.
 *
 * Bewusst keine Bibliothek: die Dokumente benutzen eine Handvoll Formen
 * (Ueberschriften, Listen mit Einrueckung, nummerierte Listen, Tabellen mit
 * Ausrichtungszeile, **fett**, `code`, Codebloecke und ---), und eine
 * vollstaendige Markdown-Bibliothek braechte HTML-Durchreichung mit — den
 * eigentlichen Einfallsweg, den man nicht ungeprueft in eine Seite rendern
 * will. Die bleibt weiterhin draussen.
 *
 * NACHTRAEGLICH DAZUGEKOMMEN: Ueberschriften der Ebenen 1 und 2 sowie Links.
 * Der urspruengliche Kopf lehnte beides mit ab ("Dinge, die ein Referenz-
 * dokument nie braucht"). Diese Begruendung war BEDARF, nicht Risiko — und
 * fuer eine Startseite kehrt der Bedarf sich um: ohne Link hat sie keinen
 * einzigen Handlungsaufruf, und ohne h1/h2 verschmolz eine "## Ueberschrift"
 * still mit dem folgenden Absatz zu einem Satz (der Auffangfall unten klebt
 * Absatzzeilen mit join(" ") zusammen). Der Betreiber haette das erst auf
 * der fertigen Seite gesehen.
 *
 * Der Risiko-Teil des alten Satzes gilt weiter und steht in ZIEL_ERLAUBT:
 * ein href kann javascript: oder data: tragen. Deshalb kommt genau eine
 * Stelle in Frage, an der ein Ziel geprueft wird — und was durchfaellt,
 * bleibt SICHTBAR als Rohtext stehen statt still zu verschwinden.
 *
 * Reine Funktionen ohne DOM: das Rendern uebernimmt
 * components/framework/MarkdownLeicht.tsx, geprueft wird hier.
 */

export type Inline =
  | { art: "text" | "fett" | "code"; text: string }
  | { art: "umbruch"; text: " " }
  | { art: "link"; text: string; ziel: string };

/**
 * Harter Zeilenumbruch: eine Absatzzeile, die mit einem Backslash endet,
 * bricht um (wie in CommonMark), statt mit der naechsten zusammenzufliessen.
 * Fuer Anschriften — bis zum 18.10.2026 lief die Anschrift im Impressum
 * und in der Datenschutzerklaerung in EINER Zeile durch, Firma, Inhaber,
 * Strasse und Ort hintereinander, weil der Absatz alle Zeilen mit einem
 * Leerzeichen verbindet.
 * Zwei Leerzeichen am Zeilenende (die andere CommonMark-Form) zaehlen
 * bewusst nicht: man sieht sie nicht, und Editoren entfernen sie.
 *
 * Als Text traegt der Umbruch ein Leerzeichen: so liest `nurText` ihn wie
 * bisher, und ein Leser ohne eigene Darstellung zeigt dasselbe wie vorher.
 * Intern ein Trennzeichen, das in keinem Text vorkommt (U+2028); `inline` laeuft
 * ueber den ganzen Absatz, damit **fett** ueber zwei Zeilen fett bleibt.
 */
const UMBRUCH = String.fromCharCode(0x2028);

function mitUmbruechen(teile: Inline[]): Inline[] {
  const out: Inline[] = [];
  for (const t of teile) {
    if (t.art === "umbruch" || !t.text.includes(UMBRUCH)) {
      out.push(t);
      continue;
    }
    t.text.split(UMBRUCH).forEach((stueck, i) => {
      if (i > 0) out.push({ art: "umbruch", text: " " });
      if (stueck) out.push({ ...t, text: stueck });
    });
  }
  return out;
}

/**
 * Welche Linkziele durchgelassen werden.
 *
 * - "/pfad" — eigene Seiten. Die Verneinung schliesst "//fremde.example" und
 *   "/\fremde.example" aus: beides fuehrt im Browser auf einen fremden Host
 *   (der Backslash wird zu einem Schraegstrich normalisiert), sieht in der
 *   Markdown-Datei aber aus wie ein interner Pfad.
 * - "https://" — bewusst ohne http:, damit aus einer Textdatei keine
 *   ungesicherte Verbindung entstehen kann.
 * - "mailto:" — der Weg, ueber den ein Besucher Zugang anfragt, solange es
 *   kein Formular gibt.
 * - "#anker" — Sprungmarken innerhalb derselben Seite.
 *
 * Alles andere (javascript:, data:, vbscript:, file:) faellt durch.
 */
const ZIEL_ERLAUBT = /^(?:\/(?![/\\])|https:\/\/|mailto:|#)/i;

export function zielErlaubt(ziel: string): boolean {
  return ZIEL_ERLAUBT.test(ziel.trim());
}

export type ListenPunkt = { inhalt: Inline[]; kinder: Liste | null };
export type Liste = { art: "ul" | "ol"; punkte: ListenPunkt[] };

export type Block =
  | { art: "h1"; inhalt: Inline[] }
  | { art: "h2"; inhalt: Inline[] }
  | { art: "h3"; inhalt: Inline[] }
  | { art: "p"; inhalt: Inline[] }
  | { art: "liste"; liste: Liste }
  | { art: "tabelle"; kopf: Inline[][]; zeilen: Inline[][][] }
  | { art: "code"; text: string }
  | { art: "hr" };

/**
 * **fett**, `code` und [Text](Ziel) im Fliesstext. Ein einzelnes Sternchen
 * ("3 * 4") bleibt Text.
 *
 * Die Reihenfolge der Alternativen ist bedeutsam: Backticks stehen VOR dem
 * Link, damit `[a](b)` in Code-Auszeichnung Code bleibt. Verschachtelung in
 * die andere Richtung gibt es bewusst nicht — **[a](b)** liest sich als
 * fetter Text mit sichtbaren Klammern, und [**a**](b) als Link mit
 * sichtbaren Sternchen. Beides faellt in einer Textdatei sofort auf, waehrend
 * eine verschachtelte Zerlegung den Leser hier deutlich mehr kosten wuerde
 * als sie taugt.
 *
 * Ein Link mit unerlaubtem Ziel wird NICHT stillschweigend zu Text: die
 * ganze Markdown-Schreibweise bleibt sichtbar stehen. Wer javascript: in die
 * Datei schreibt, sieht auf der Seite "[klick](javascript:...)" — kaputt und
 * erkennbar, statt einem Wort, dem man nicht ansieht, dass es nicht klickt.
 */
export function inline(text: string): Inline[] {
  const out: Inline[] = [];
  const re = /(\*\*([^*]+?)\*\*)|(`([^`]+?)`)|(\[([^\]]+?)\]\(([^)\s]+?)\))/g;
  let pos = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > pos) out.push({ art: "text", text: text.slice(pos, m.index) });
    if (m[2] != null) out.push({ art: "fett", text: m[2] });
    else if (m[4] != null) out.push({ art: "code", text: m[4] });
    else if (m[6] != null && m[7] != null) {
      if (zielErlaubt(m[7])) out.push({ art: "link", text: m[6], ziel: m[7].trim() });
      else out.push({ art: "text", text: m[0] });
    }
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
      // Die letzte Zeile behaelt ihren Backslash: dort gibt es nichts umzubrechen.
      const text = absatz.map((z, i) => (i < absatz.length - 1 && z.endsWith("\\") ? `${z.slice(0, -1).trimEnd()}${UMBRUCH}` : i < absatz.length - 1 ? `${z} ` : z)).join("");
      bloecke.push({ art: "p", inhalt: mitUmbruechen(inline(text)) });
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

    // Die Ebene kommt aus der Rautenzahl. Vier und mehr fallen weiterhin auf
    // h3 zusammen: die Referenzdokumente enthalten keine solche Zeile, und
    // eine vierte Ebene braucht keine der beiden Seiten.
    const ueberschrift = /^(#{1,6})\s+(.*)$/.exec(z);
    if (ueberschrift) {
      absatzSchliessen();
      const art = ueberschrift[1].length === 1 ? "h1" : ueberschrift[1].length === 2 ? "h2" : "h3";
      bloecke.push({ art, inhalt: inline(ueberschrift[2].trim()) });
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

/**
 * Die Sprungmarke einer Ueberschrift: "Übungsvideos" → "uebungsvideos",
 * "Wo die Daten liegen" → "wo-die-daten-liegen". Hier und nicht in der
 * Komponente, damit ein Link wie "/datenschutz#uebungsvideos" pruefbar ist
 * (tests/uebungVideos.test.mjs) — der Test-Loader kann kein JSX.
 */
export function anker(text: string): string {
  return text
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
