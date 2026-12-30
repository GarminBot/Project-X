// ── DAS GEDAECHTNIS FUER DIE PLANUNG ────────────────────────────────────────
//
// Wovon ein Eintrag handelt (Kategorie), ob er in einem neueren aufgeht, und was davon die
// Planung bekommt. Was im GESPRAECH dabei ist, steht in gedaechtnisGespraech.ts: dort kann der
// Coach nachlesen, und der Platz ist knapp. Die Planung kann kein Werkzeug aufrufen. Sie bekommt
// deshalb alles, was gilt, bis 80'000 Zeichen, und erst darueber faellt etwas weg, das
// Unwichtigste zuerst.
//
// ZWEI LEHREN, DIE HIER WEITER GELTEN
//   - Die Rangfolge ist eine Garantie, keine Punktezahl. Zuerst gingen schlicht die neuesten
//     zwoelf Eintraege mit, fast immer die letzten Planaenderungen, und «Knie-Operation» fiel
//     hinten heraus. Danach je Kategorie die zwei neuesten, und die dritte Abmachung verschwand
//     hinter zwei neueren (26.10.2026).
//   - Ein Eintrag faellt als Wiederholung nur weg, wenn er VOLLSTAENDIG in einem neueren aufgeht.
//     Eine Aehnlichkeitsschwelle hat achtzehn verschiedene Eintraege auf einen zusammengestrichen.

import type { MemoryEntry } from "../repo";
import { istDaueraussage, istGemerkt } from "./episodisch";
import { istDokumentEintrag, standVon, ueberholtVermerk, type GedaechtnisStand } from "./gedaechtnisStruktur";

export { istDokumentEintrag };

export type MemoryKategorie =
  | "gesundheit"
  | "ziel"
  | "termin"
  | "ernaehrung"
  | "ausruestung"
  | "vorliebe"
  | "verlauf";

/**
 * Kategorie-Erkennung über Wortstämme. Reihenfolge = Priorität: eine Zeile
 * über Knieschmerzen beim Vereinstraining ist zuerst eine Gesundheitssache.
 *
 * Bewusst Stammformen statt ganzer Wörter ("verletz" trifft verletzt,
 * Verletzung, verletzte) — deutsche Beugung sonst als Liste unpflegbar.
 */
const KATEGORIE_WORTE: { kategorie: MemoryKategorie; worte: string[] }[] = [
  {
    kategorie: "gesundheit",
    worte: [
      "verletz", "schmerz", "knie", "achilles", "ruecken", "huefte", "wade", "sehne", "zerrung",
      "operation", "krank", "fieber", "infekt", "medikament", "asthma", "physio", "reha", "bandscheibe",
    ],
  },
  {
    kategorie: "ziel",
    worte: ["ziel", "wettkampf", "marathon", "halbmarathon", "rennen", "startet am", "zielzeit", "bestzeit", "saison", "quali"],
  },
  {
    kategorie: "termin",
    // "doppel", "abmachung", "ruhetag", "wochenstruktur" seit 26.10.2026:
    // "Feste Doppeltage-Abmachung: Di und Do sind Doppeleinheiten — morgens
    // Lauf, abends Kraft" traf KEINES der Worte, landete in "verlauf" und
    // damit ausserhalb der Pflichtmenge. Genau die Sorte Satz, die eine Woche
    // dauerhaft festlegt ("Vereinbarung" fing "verein" schon immer). Wochentage
    // stehen hier bewusst NICHT: "Hume-Messung am Sonntag" machte jede
    // Koerperanalyse zum Termin, und die belegten dann die zwei Pflichtplaetze.
    worte: [
      "fix", "immer am", "jeden ", "woechentlich", "verein", "mannschaft", "training am", "arbeitet", "schicht", "urlaub", "ferien",
      "doppel", "abmachung", "ruhetag", "wochenstruktur",
    ],
  },
  {
    kategorie: "ernaehrung",
    // "fueling", "verpflegung", "kohlenhydrat" und "nahrung" ergaenzt: an den
    // echten Eintraegen aufgefallen. Die stehende Anweisung "Fueling-Info bei
    // Rennwochenenden IMMER proaktiv im Morgenbericht mitschicken" enthielt
    // KEINES der bisherigen Worte, landete deshalb in der Sammelkategorie
    // "verlauf" — und damit ausserhalb der Pflichtmenge, die nur fuer harte
    // Kategorien gilt. Sie war in der Morgennachricht also auch dann
    // unsichtbar, als sie nicht mehr als abgelaufen galt.
    worte: [
      "vertraegt", "unvertraeglich", "allergi", "gel", "riegel", "koffein", "laktose", "gluten",
      "vegan", "vegetarisch", "essen", "trinken", "magen",
      "fueling", "verpflegung", "kohlenhydrat", "nahrung", "kcal", "elektrolyt",
    ],
  },
  {
    kategorie: "vorliebe",
    worte: ["mag ", "hasst", "hasse", "lieber", "liebsten", "gerne", "ungern", "bevorzugt", "keine lust", "motiviert"],
  },
  {
    kategorie: "ausruestung",
    worte: ["schuh", "rad ", "velo", "uhr", "pulsgurt", "brustgurt", "wattmess", "rolle", "laufband", "stryd"],
  },
];

/** Diese Kategorien dürfen NIE von Rauschen verdrängt werden. */
const HARTE_KATEGORIEN: MemoryKategorie[] = ["gesundheit", "ziel", "termin", "ernaehrung"];

/** Gehoert der Eintrag in eine harte Kategorie (Abmachung, Gesundheit, Ernaehrung, Ziel)? */
export function istHarterEintrag(inhalt: string): boolean {
  return HARTE_KATEGORIEN.includes(kategorisiere(inhalt));
}

export type MemorySelection = {
  eintraege: MemoryEntry[];
  /** Fertiger Textblock für den Prompt. */
  text: string;
  /** Für die Kostenmessung/Diagnose. */
  ausgewaehlt: number;
  gesamt: number;
  /** Wie viele Einträge als Wiederholung eines neueren erkannt wurden. */
  entdoppelt: number;
  /** Wie viele als überholte Momentaufnahme gelten (siehe episodisch.ts). */
  abgelaufen: number;
  /** Zeichen des erzeugten Blocks (ohne Hinweiszeile). */
  zeichen: number;
};

function normalisiere(s: string): string {
  return s
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss");
}

/** Wörter ab 4 Zeichen — kürzere sind als Suchbegriff wertlos. */
function woerter(text: string): string[] {
  return normalisiere(text)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4);
}

/**
 * Die Woerter, an denen das Entdoppeln Eintraege unterscheidet — die Woerter
 * ab 4 Zeichen UND die Wochentags-Kuerzel.
 *
 * Ohne die Kuerzel war "Mi Ruhetag" nur {ruhetag} und ging in JEDEM neueren
 * Termin-Eintrag auf, der "Ruhetag" sagt — auch in "Sonntag ist kein Ruhetag
 * mehr". Seit Abmachungen mit "Ruhetag" und "Doppel" in die Kategorie Termin
 * fallen (26.10.2026), stehen genau solche kurzen Saetze nebeneinander, und
 * der verworfene sagte etwas anderes als der behaltene.
 */
export function unterscheidendeWoerter(text: string): Set<string> {
  // Zahlen und "nie" seit dem 22.12.2026: "Am 26. und 27.12. findet kein Motocross statt"
  // ging sonst in "Kein MX unter der Woche, Motocross findet nur am Wochenende statt" auf,
  // und die Ausnahme verschwand hinter der Regel, von der sie abweicht.
  const kuerzel = normalisiere(text)
    .split(/[^a-z0-9]+/)
    .filter((w) => /^(mo|di|mi|do|fr|sa|so|mx|nie|\d{1,3})$/.test(w));
  return new Set([...woerter(text), ...kuerzel]);
}

/**
 * Stärkster Treffer gewinnt, nicht der erste.
 *
 * Warum nicht einfach die erste passende Liste: "Verträgt keine Gels mit
 * Koffein, Magenprobleme im Wettkampf" landete so unter „Ziel" (weil
 * „wettkampf" vorkommt) statt unter „Ernährung" — und wäre bei einer Frage
 * zur Verpflegung schlechter gewichtet worden. Vier Ernährungs-Treffer gegen
 * einen Ziel-Treffer ist eindeutig; bei Gleichstand entscheidet die
 * Reihenfolge oben (Gesundheit zuerst).
 */
export function kategorisiere(inhalt: string): MemoryKategorie {
  const n = normalisiere(inhalt);
  let beste: MemoryKategorie = "verlauf";
  let bestTreffer = 0;
  for (const { kategorie, worte } of KATEGORIE_WORTE) {
    const treffer = worte.filter((w) => trifft(n, w)).length;
    if (treffer > bestTreffer) {
      bestTreffer = treffer;
      beste = kategorie;
    }
  }
  return beste;
}

/**
 * Stichwort-Treffer mit Wortgrenze vorne — deutsche Komposita beachtet.
 *
 * VORHER: reines `includes()`. An echten Produktionsdaten sichtbar geworden —
 * ein Eintrag "Fynn wuenscht, dass ich mich vom strikten Phasenplan loese"
 * landete unter "ernaehrung", ein PDF ueber Trainingsplaene unter
 * "gesundheit". Die Ursache sind Teilstring-Treffer mitten im Wort:
 *   "gel"   trifft Regel, festgelegt, gelegentlich, angelegt, Spiegel
 *   "essen" trifft gemessen, vergessen, interessant
 *   "uhr"   trifft Ausfuehrung, durchgefuehrt, Fuehrung, Erfahrung
 *   "ziel"  trifft zielgerichtet (gewollt), aber auch verzielt/... (ungewollt)
 * Eine falsche Kategorie ist nicht kosmetisch: sie entscheidet ueber die
 * Pflichtmenge (HARTE_KATEGORIEN) und damit darueber, was garantiert in den
 * Prompt geht.
 *
 * DIE REGEL ist dieselbe wie in lib/engines/wettkampf.ts, und aus demselben
 * Grund: im Deutschen steht das Stichwort oft am ANFANG eines Kompositums
 * ("Vereinstraining", "Knieschmerzen", "Wettkampfwoche"), aber praktisch nie
 * mitten drin. Wortgrenze vorne, freies Ende.
 *
 * Stichworte, die bewusst mit Leerzeichen enden ("rad ", "mag ", "jeden "),
 * tragen ihre Abgrenzung schon selbst — die bleiben unveraendert.
 */
function trifft(text: string, wort: string): boolean {
  if (wort.endsWith(" ")) return text.includes(wort);
  const escaped = wort.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}`).test(text);
}

/**
 * Sagt der ältere Eintrag NICHTS, was im neueren nicht schon steht?
 *
 * Bewusst Enthaltensein statt Ähnlichkeit: eine Ähnlichkeitsschwelle (Jaccard)
 * hat im Test 18 inhaltlich verschiedene Einträge auf einen zusammengestrichen,
 * weil sie dieselbe Floskel teilten und sich nur in EINEM Wort unterschieden —
 * und genau dieses eine Wort war der ganze Inhalt. Diese Regel kann per
 * Konstruktion keinen eigenständigen Begriff verlieren: sie wirft nur weg, was
 * vollständig im neueren Eintrag aufgeht.
 */
export function gehtVollstaendigAufIn(aelter: Set<string>, neuer: Set<string>): boolean {
  if (aelter.size === 0) return true;
  for (const w of aelter) if (!neuer.has(w)) return false;
  return true;
}

/** Zeichen, die das Gedaechtnis in der Planung hoechstens belegt, und wie lang ein Eintrag darin sein darf. */
export const PLANUNG = { budgetZeichen: 80_000, eintragZeichen: 2_000, dokumentZeichen: 12_000 } as const;

/** Was zuerst hineinkommt, falls nicht alles Platz hat: das Aerztliche, dann Abmachungen, dann Gesundheit. */
function rang(e: MemoryEntry, kategorie: MemoryKategorie, stand: GedaechtnisStand): number {
  if (stand.urheber === "arzt") return 0;
  if (kategorie === "termin" || (stand.sicher && stand.art === "abmachung") || istDaueraussage(e.content)) return 1;
  if (kategorie === "gesundheit") return 2;
  if (stand.sicher && stand.art === "ausruestung") return 3;
  if (kategorie === "ernaehrung") return 4;
  if (kategorie === "ziel") return 5;
  // Ein nicht uebernommener Testwert ist eine offene Aufgabe, kein Hintergrundwissen.
  return istGemerkt(e.source) || e.source === "manual" || e.source === "testwerte-vorschlag" ? 6 : 7;
}

/**
 * Das Gedaechtnis fuer die Planung. `memory` neueste zuerst, wie getMemoryEntries es liefert.
 *
 * Bis zum 26.10.2026 ging hier jeder Eintrag ungekuerzt hinein: bei mehreren hundert waere das ein
 * Vielfaches des Planungskontexts geworden, und die Abmachung haette irgendwo in der Mitte
 * gestanden. Bei einem gewoehnlichen Konto steht weiter alles da, auch Ueberholtes mit seiner
 * Marke, denn in «Seit dem 26.07. Knieschmerzen» kann trotz vergangenem Datum ein Fakt stecken.
 * Nur Ersetztes nicht: das hat einen Nachfolger.
 */
export function planungsGedaechtnis(memory: readonly MemoryEntry[], jetztRoh = Date.now()): MemorySelection {
  // Auf den Tag gerundet, wie im Gespraech: die Auswahl kippt sonst zwischen zwei Aufrufen.
  const jetzt = Math.floor(jetztRoh / 86_400_000) * 86_400_000;
  if (memory.length === 0) {
    return { eintraege: [], text: "Noch nichts hinterlegt.", ausgewaehlt: 0, gesamt: 0, entdoppelt: 0, abgelaufen: 0, zeichen: 0 };
  }
  const alle = memory
    .map((e, index) => ({ e, index, kategorie: kategorisiere(e.content), stand: standVon(e, jetzt), worte: unterscheidendeWoerter(e.content) }))
    .filter((x) => !x.stand.ersetzt);

  // Zuerst das Gueltige: ein Ueberholter, der zufaellig dieselben Worte traegt, verdraengt keinen, der gilt.
  const behalten: typeof alle = [];
  for (const x of [...alle.filter((x) => !x.stand.abgelaufen), ...alle.filter((x) => x.stand.abgelaufen)]) {
    if (!behalten.some((b) => b.kategorie === x.kategorie && gehtVollstaendigAufIn(x.worte, b.worte))) behalten.push(x);
  }

  const zeile = ({ e, stand }: (typeof alle)[number]) => {
    const max = istDokumentEintrag(e) ? PLANUNG.dokumentZeichen : PLANUNG.eintragZeichen;
    // Das Datum steht dabei: ohne es sah «der Longrun findet am Sonntag statt» von gestern genauso
    // aus wie von vor drei Wochen.
    return `- [${e.source}, ${e.createdAt.toISOString().slice(0, 10)}] ${e.content.length > max ? `${e.content.slice(0, max)}…` : e.content}${stand.abgelaufen ? ueberholtVermerk(e, stand) : ""}`;
  };
  const platz = (x: (typeof alle)[number]) => (x.stand.abgelaufen ? 9 : rang(x.e, x.kategorie, x.stand));
  const drin = new Map<string, string>();
  let zeichen = 0;
  for (const x of [...behalten].sort((a, b) => platz(a) - platz(b) || a.index - b.index)) {
    const text = zeile(x);
    if (zeichen + text.length + 1 > PLANUNG.budgetZeichen) continue;
    drin.set(x.e.id, text);
    zeichen += text.length + 1;
  }

  const eintraege = memory.filter((e) => drin.has(e.id));
  const text = eintraege.map((e) => drin.get(e.id)).join("\n");
  return {
    eintraege,
    text: text + (eintraege.length < memory.length ? `\n(${eintraege.length}/${memory.length} Eintraege — die uebrigen sind Wiederholungen, ueberholt oder passten nicht mehr ins Budget.)` : ""),
    ausgewaehlt: eintraege.length,
    gesamt: memory.length,
    entdoppelt: alle.length - behalten.length,
    abgelaufen: alle.filter((x) => x.stand.abgelaufen).length,
    zeichen: text.length,
  };
}
