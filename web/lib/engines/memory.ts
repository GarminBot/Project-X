// ── EBENE 4: MEMORY ENGINE ──────────────────────────────────────────────────
//
// Wählt aus, WAS das Modell über den Athleten wissen muss — statt jedes Mal
// alles mitzuschicken.
//
// WARUM: Bisher gab es zwei Extreme. Entweder ging das komplette Gedächtnis
// mit (bei einem echten Konto 41'093 Zeichen, rund 12'000 Tokens — dominiert
// von einem einzigen eingelesenen PDF), oder eine einmalig verdichtete
// Fassung (lib/brain.ts), die zwar klein ist, aber IMMER dieselbe: Fragt der
// Athlet nach seinem Knie, bekommt er dieselben 1'400 Tokens wie bei einer
// Frage zur Ernährung. Beides ist verschwenderisch.
//
// ── Was die erste Fassung noch falsch machte ────────────────────────────────
// Sie nahm als Grundmenge schlicht die NEUESTEN zwölf Einträge. Auf der
// Admin-Seite direkt sichtbar geworden: bei 24 Einträgen gingen 18 mit, davon
// 14 belanglose Chat-Notizen — 8 % gespart. Auf einem echten Konto sind die
// neuesten zwölf Einträge fast immer die letzten zwölf Planänderungen, während
// "Knie-Operation 2023" und "verträgt keine Koffein-Gels" hinten runterfallen.
//
// Diese Fassung arbeitet in vier Schritten:
//   1. KATEGORISIEREN — jeder Eintrag bekommt eine von sieben Kategorien
//      (Gesundheit, Ziel, Termin, Ernährung, Ausrüstung, Vorliebe, Verlauf).
//   2. ENTDOPPELN — zwei Einträge derselben Kategorie mit hoher Wort-
//      überlappung sind dieselbe Information; nur der neuere überlebt. Das
//      räumt wiederholte Anweisungen derselben Art weg.
//   3. PFLICHTMENGE — aus den vier "harten" Kategorien geht das Neueste IMMER
//      mit. Rauschen kann diese Fakten damit nicht mehr verdrängen; genau das
//      war vorher nur eine Punktezahl, die man überbieten konnte.
//   4. BUDGET — der Rest wird nach Punkten aufgefüllt, bis eine harte
//      Zeichengrenze erreicht ist. Die Kontextgrösse ist damit gedeckelt,
//      unabhängig davon, ob jemand 20 oder 2'000 Einträge hat.
//
// Der Rückfall bleibt bewusst grosszügig: Findet die Auswahl nichts, geht das
// verdichtete Gehirn mit. Ein Coach, der wichtige Dinge "vergisst", ist
// teurer als ein paar hundert Tokens.

import type { MemoryEntry } from "../repo";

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
    worte: ["fix", "immer am", "jeden ", "woechentlich", "verein", "mannschaft", "training am", "arbeitet", "schicht", "urlaub", "ferien"],
  },
  {
    kategorie: "ernaehrung",
    worte: ["vertraegt", "unvertraeglich", "allergi", "gel", "riegel", "koffein", "laktose", "gluten", "vegan", "vegetarisch", "essen", "trinken", "magen"],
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

/** Wie viele Einträge je harter Kategorie garantiert mitgehen. */
const PFLICHT_JE_KATEGORIE = 2;

/** Halbwertszeit der Aktualität in Tagen — nach 45 Tagen zählt ein Eintrag halb. */
const AKTUALITAET_HALBWERT_TAGE = 45;

export type MemorySelection = {
  eintraege: MemoryEntry[];
  /** Fertiger Textblock für den Prompt. */
  text: string;
  /** Für die Kostenmessung/Diagnose. */
  ausgewaehlt: number;
  gesamt: number;
  /** Wie viele Einträge als Wiederholung eines neueren erkannt wurden. */
  entdoppelt: number;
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

function stichworte(frage: string): string[] {
  return [...new Set(woerter(frage))];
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
    const treffer = worte.filter((w) => n.includes(w)).length;
    if (treffer > bestTreffer) {
      bestTreffer = treffer;
      beste = kategorie;
    }
  }
  return beste;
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
function gehtVollstaendigAufIn(aelter: Set<string>, neuer: Set<string>): boolean {
  if (aelter.size === 0) return true;
  for (const w of aelter) if (!neuer.has(w)) return false;
  return true;
}

function tageAlt(erstellt: Date, jetzt: number): number {
  return Math.max(0, (jetzt - erstellt.getTime()) / 86_400_000);
}

/**
 * Wählt die Gedächtnis-Einträge aus, die für DIESE Anfrage zählen.
 * `frage` leer lassen für proaktive Nachrichten (dann zählen nur Wichtigkeit
 * und Aktualität).
 *
 * `memory` wird neueste-zuerst erwartet (so liefert es der Tresor).
 */
export function selectRelevantMemory(
  memory: MemoryEntry[],
  frage = "",
  opts: { basisAnzahl?: number; trefferAnzahl?: number; maxZeichen?: number; budgetZeichen?: number; jetzt?: number } = {},
): MemorySelection {
  const BASIS_ANZAHL = opts.basisAnzahl ?? 12;
  const TREFFER_ANZAHL = opts.trefferAnzahl ?? 6;
  const MAX_ZEICHEN = opts.maxZeichen ?? 500;
  const BUDGET_ZEICHEN = opts.budgetZeichen ?? 2_500;
  // Auf den Tagesbeginn gerundet: die Auswahl darf sich innerhalb eines Tages
  // nicht aendern, sonst kippt bei zwei fast gleichauf liegenden Eintraegen die
  // Reihenfolge zwischen zwei Nachrichten — und mit ihr der Prompt-Cache.
  const jetzt = opts.jetzt ?? Math.floor(Date.now() / 86_400_000) * 86_400_000;

  if (memory.length === 0) {
    return { eintraege: [], text: "Noch nichts hinterlegt.", ausgewaehlt: 0, gesamt: 0, entdoppelt: 0, zeichen: 0 };
  }

  const worte = stichworte(frage);
  const frageKategorie = frage.trim() ? kategorisiere(frage) : null;

  // ── 1. Kategorisieren ────────────────────────────────────────────────────
  const aufbereitet = memory.map((e, index) => ({
    e,
    index,
    kategorie: kategorisiere(e.content),
    wortmenge: new Set(woerter(e.content)),
  }));

  // ── 2. Entdoppeln (neuere gewinnt — memory ist neueste-zuerst) ───────────
  const behalten: typeof aufbereitet = [];
  let entdoppelt = 0;
  for (const kandidat of aufbereitet) {
    const doppelt = behalten.some(
      (b) => b.kategorie === kandidat.kategorie && gehtVollstaendigAufIn(kandidat.wortmenge, b.wortmenge),
    );
    if (doppelt) entdoppelt++;
    else behalten.push(kandidat);
  }

  // ── 3. Bewerten ─────────────────────────────────────────────────────────
  const bewertet = behalten.map((k) => {
    // Aktualität als weiche Kurve über das echte Datum. Die alte Formel
    // (20 minus Position) machte Eintrag 21 und Eintrag 500 ununterscheidbar.
    const alter = tageAlt(k.e.createdAt, jetzt);
    let punkte = 30 * Math.pow(0.5, alter / AKTUALITAET_HALBWERT_TAGE);

    if (HARTE_KATEGORIEN.includes(k.kategorie)) punkte += 40;
    // Vom Athleten selbst hinterlegt bzw. bewusst gemerkt wiegt schwerer als
    // das, was nebenbei aus einem Gespräch mitgeschrieben wurde.
    if (k.e.source === "manual" || k.e.source === "coach-memo") punkte += 15;

    if (worte.length > 0) {
      const treffer = worte.filter((w) => k.wortmenge.has(w)).length;
      punkte += treffer * 25;
      if (frageKategorie && frageKategorie === k.kategorie) punkte += 20;
    }
    return { ...k, punkte };
  });

  // ── 4a. Pflichtmenge je harter Kategorie ────────────────────────────────
  const gewaehlt = new Set<string>();
  for (const kat of HARTE_KATEGORIEN) {
    bewertet
      .filter((b) => b.kategorie === kat)
      .sort((a, b) => a.index - b.index) // neueste zuerst
      .slice(0, PFLICHT_JE_KATEGORIE)
      .forEach((b) => gewaehlt.add(b.e.id));
  }

  // ── 4b. Rest nach Punkten auffüllen, bis Anzahl- ODER Zeichenbudget voll ─
  const grenze = worte.length > 0 ? BASIS_ANZAHL + TREFFER_ANZAHL : BASIS_ANZAHL;
  const kuerze = (s: string) => (s.length > MAX_ZEICHEN ? `${s.slice(0, MAX_ZEICHEN)}…` : s);

  let zeichen = bewertet
    .filter((b) => gewaehlt.has(b.e.id))
    .reduce((s, b) => s + kuerze(b.e.content).length, 0);

  // Ist die Pflichtmenge schon grösser als das Limit, bleibt sie trotzdem
  // vollständig — sie ist der Kern, nicht der Rest. Die Schleife bricht dann
  // beim ersten Durchlauf ab.
  for (const b of [...bewertet].sort((x, y) => y.punkte - x.punkte || x.index - y.index)) {
    if (gewaehlt.size >= grenze) break;
    if (gewaehlt.has(b.e.id)) continue;
    const laenge = kuerze(b.e.content).length;
    if (zeichen + laenge > BUDGET_ZEICHEN) continue; // zu gross — nächster passt vielleicht
    gewaehlt.add(b.e.id);
    zeichen += laenge;
  }

  const ausgewaehlt = bewertet
    .filter((b) => gewaehlt.has(b.e.id))
    .sort((a, b) => a.index - b.index)
    .map((b) => b.e);

  const text = ausgewaehlt.map((e) => `- [${kategorisiere(e.content)}] ${kuerze(e.content)}`).join("\n");

  // Der Hinweis geht bei JEDER Nachricht mit — deshalb bewusst knapp.
  const hinweis =
    memory.length > ausgewaehlt.length
      ? `\n(${ausgewaehlt.length}/${memory.length} — Rest per manage_memory 'list'.)`
      : "";

  return {
    eintraege: ausgewaehlt,
    text: text + hinweis,
    ausgewaehlt: ausgewaehlt.length,
    gesamt: memory.length,
    entdoppelt,
    zeichen: text.length,
  };
}
