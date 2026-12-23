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
import { istDaueraussage, istGemerkt, MERK_SOURCE, pruefeEpisodisch, VERFALL_TAGE } from "./episodisch";
import { regelArt } from "./regelErkennung";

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
 * der verworfene sagte etwas anderes als der behaltene. Als Suchwort fuer die
 * Frage bleiben die Kuerzel draussen: "so" und "do" waeren dort Rauschen.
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

/** Ein eingelesenes Dokument (PDF, Fremdplan, Phasenplan) statt einer Notiz — erkennbar an der Herkunft. */
export function istDokumentEintrag(e: Pick<MemoryEntry, "source">): boolean {
  return /^(pdf|plan|phaseplan):/.test(e.source ?? "");
}

function tageAlt(erstellt: Date, jetzt: number): number {
  return Math.max(0, (jetzt - erstellt.getTime()) / 86_400_000);
}

/** YYYY-MM-DD fuer die Anzeige im Prompt. */
function isoTag(d: Date): string {
  return d.toISOString().slice(0, 10);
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
  opts: {
    basisAnzahl?: number;
    trefferAnzahl?: number;
    maxZeichen?: number;
    budgetZeichen?: number;
    jetzt?: number;
    /** Ab wann eine Aussage ueber einen Tag als ueberholt gilt. */
    verfallTage?: number;
    /**
     * ALLE gueltigen Eintraege der harten Kategorien und alles bewusst
     * Gemerkte (coach-memo, manual, arzt) sind Pflicht — nicht nur zwei je
     * Kategorie. Fuer die grossen Fassungen (Chat bei voller Tiefe, Planung):
     * bei mehreren hundert Eintraegen darf keine Abmachung hinter zwei
     * neueren desselben Themas verschwinden. Gedeckelt ueber `pflichtBudget`,
     * in der Rangfolge arzt > termin > gesundheit > ernaehrung > ziel >
     * uebriges Gemerktes, je Rang das Neueste zuerst.
     */
    pflichtAlle?: boolean;
    /** Zeichen, die die Pflichtmenge hoechstens belegt (Vorgabe: budgetZeichen). */
    pflichtBudget?: number;
    /**
     * Bleibt Budget uebrig, gehen auch ueberholte Eintraege mit, die neuesten
     * zuerst. Fuer die Planung: sie sah bisher ALLES, auch "Seit dem 26.07.
     * Knieschmerzen" mit vergangenem Datum — das soll bei einem normalen Konto
     * so bleiben und erst bei sehr vielen Eintraegen wegfallen.
     */
    abgelaufeneAuffuellen?: boolean;
    /** Kuerzung fuer Dokumente (pdf:, plan:, phaseplan:) — ein Fremdplan braucht seinen Text. */
    dokumentMaxZeichen?: number;
    /**
     * Dokumente erst NACH der Auswahl verlaengern, mit diesem Zuschlag aufs Budget.
     *
     * Ohne das Feld (Planung) zaehlt ein Dokument schon in der Auswahl mit
     * `dokumentMaxZeichen`. Mit dem Feld (Chat) geht es dort mit `maxZeichen`
     * hinein wie jeder Eintrag. Erst danach werden die ausgewaehlten
     * Dokumente, das neueste zuerst, auf `dokumentMaxZeichen` verlaengert,
     * solange Restbudget plus Zuschlag reicht. Was ohne lange Dokumente
     * ausgewaehlt wuerde, bleibt damit genau so ausgewaehlt: ein langer
     * Fremdplan verdraengt keine Abmachung. Passt die lange Fassung nicht
     * mehr, bleibt die kurze: die Verlaengerung nimmt kein Dokument heraus.
     */
    dokumentZusatzZeichen?: number;
    /**
     * "werkzeug" (Chat): Etikett Kategorie, Hinweis auf manage_memory.
     * "planung": Etikett Quelle (der Planer erkennt so ein Dokument), Hinweis
     * ohne Werkzeug — die Planung kann keins aufrufen.
     */
    fassung?: "werkzeug" | "planung";
  } = {},
): MemorySelection {
  const BASIS_ANZAHL = opts.basisAnzahl ?? 12;
  const TREFFER_ANZAHL = opts.trefferAnzahl ?? 6;
  const MAX_ZEICHEN = opts.maxZeichen ?? 500;
  const BUDGET_ZEICHEN = opts.budgetZeichen ?? 2_500;
  const DOKUMENT_MAX = opts.dokumentMaxZeichen ?? MAX_ZEICHEN;
  const PFLICHT_BUDGET = opts.pflichtBudget ?? BUDGET_ZEICHEN;
  const verfallTage = opts.verfallTage ?? VERFALL_TAGE;
  // Auf den Tagesbeginn gerundet: die Auswahl darf sich innerhalb eines Tages
  // nicht aendern, sonst kippt bei zwei fast gleichauf liegenden Eintraegen die
  // Reihenfolge zwischen zwei Nachrichten — und mit ihr der Prompt-Cache.
  const jetzt = opts.jetzt ?? Math.floor(Date.now() / 86_400_000) * 86_400_000;

  if (memory.length === 0) {
    return { eintraege: [], text: "Noch nichts hinterlegt.", ausgewaehlt: 0, gesamt: 0, entdoppelt: 0, abgelaufen: 0, zeichen: 0 };
  }

  const worte = stichworte(frage);
  const frageKategorie = frage.trim() ? kategorisiere(frage) : null;

  // ── 1. Kategorisieren + Verfall pruefen ─────────────────────────────────
  const aufbereitet = memory.map((e, index) => ({
    e,
    index,
    kategorie: kategorisiere(e.content),
    // Fuers Entdoppeln — mit Wochentags-Kuerzeln, siehe unterscheidendeWoerter.
    unterscheidend: unterscheidendeWoerter(e.content),
    wortmenge: new Set(woerter(e.content)),
    // Aussagen ueber einen vergangenen Tag ("der Longrun findet am Sonntag
    // 26.07. statt") sind keine Fakten mehr. Siehe lib/engines/episodisch.ts
    // fuer den Anlass: die Morgennachricht sprach von Fussballmatches, die
    // zwei Wochen zurueck lagen.
    episodisch: pruefeEpisodisch(e.content, e.source, e.createdAt, jetzt, verfallTage),
  }));

  // ── 2. Entdoppeln (neuere gewinnt — memory ist neueste-zuerst) ───────────
  const behalten: typeof aufbereitet = [];
  let entdoppelt = 0;
  for (const kandidat of aufbereitet) {
    const doppelt = behalten.some(
      (b) => b.kategorie === kandidat.kategorie && gehtVollstaendigAufIn(kandidat.unterscheidend, b.unterscheidend),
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
    if (k.e.source === "manual" || istGemerkt(k.e.source)) punkte += 15;
    // Eine bindende aerztliche Einschraenkung schlaegt jede andere Quelle.
    // Sie steht ausserdem als eigener Block im Kontext (lib/coach.ts) — der
    // Bonus hier sorgt nur dafuer, dass sie zusaetzlich in der Auswahl
    // bleibt, falls der Block einmal nicht gerendert wird.
    if (k.e.source === "arzt") punkte += 100;
    // Ein nicht uebernommener Testwert ist eine offene Aufgabe fuer den
    // Coach, kein Hintergrundwissen — er soll ihn sehen und nachfragen.
    if (k.e.source === "testwerte-vorschlag") punkte += 20;

    const treffer = worte.length > 0 ? worte.filter((w) => k.wortmenge.has(w)).length : 0;
    if (worte.length > 0) {
      punkte += treffer * 25;
      if (frageKategorie && frageKategorie === k.kategorie) punkte += 20;
    }

    // ABGELAUFEN HEISST NICHT GELOESCHT, sondern "nur noch auf Nachfrage".
    //
    // Die Punkte fallen so weit, dass ein abgelaufener Eintrag hinter jedem
    // gueltigen liegt — er kommt nur noch mit, wenn die Frage ihn direkt
    // trifft (siehe die Schranke in der Auffuell-Schleife). Loeschen waere zu
    // scharf: "Seit dem 26.07. hat er Knieschmerzen" enthaelt ein vergangenes
    // Datum UND einen fortbestehenden Gesundheitsfakt; bei einer Frage zum
    // Knie muss der Satz wieder auftauchen koennen.
    if (k.episodisch.abgelaufen) punkte = punkte * 0.1 + treffer * 25;

    return { ...k, punkte, treffer };
  });

  // Kuerzung je Eintrag; ein Dokument (eingelesenes PDF, Fremdplan) darf
  // laenger bleiben, wenn der Aufrufer das will. Mit `dokumentZusatzZeichen`
  // erst nach der Auswahl (Schritt 4d), bis dahin kurz wie jeder Eintrag.
  const dokumentNachher = opts.dokumentZusatzZeichen !== undefined;
  const dokumentLang = new Set<string>();
  const kuerze = (e: MemoryEntry) => {
    const max = istDokumentEintrag(e) && (!dokumentNachher || dokumentLang.has(e.id)) ? DOKUMENT_MAX : MAX_ZEICHEN;
    return e.content.length > max ? `${e.content.slice(0, max)}…` : e.content;
  };

  // Die fertige Zeile, so wie sie im Prompt steht — das Budget zaehlt sie
  // MIT Etikett und Datum. Nur den Inhalt zu zaehlen, ueberzog das Budget bei
  // hunderten Eintraegen um rund ein Zehntel (gut 20 Zeichen Etikett je Zeile).
  const planung = opts.fassung === "planung";
  // Ein UEBERHOLTER Eintrag kommt noch mit, wenn die Frage ihn trifft oder die Planung
  // ihr Restbudget auffuellt — bisher ohne jedes Zeichen, dass er nicht mehr gilt. Das
  // Modell las "naechste 8 Wochen 2:2" vom August dann wie einen gueltigen Stand
  // (Audit Erich, F1). Die Marke gehoert zur Zeile, damit das Budget sie mitzaehlt.
  const marke = new Map(
    bewertet.filter((b) => b.episodisch.abgelaufen).map((b) => [b.e.id, ` [UEBERHOLT, gilt nicht mehr als Stand: ${b.episodisch.grund ?? "Zeit abgelaufen"}]`]),
  );
  // Was der MERK-LAUF aus dem Chat geholt hat und der Code pruefen koennte: im Gespraech
  // verweist die Zeile auf die feste Regel, setzen kann sie nur der Coach (lib/engines/
  // regelErkennung.ts). Bei manage_memory sagt es die Antwort des Werkzeugs, einmal genuegt.
  if (!planung) {
    for (const b of bewertet) {
      if (marke.has(b.e.id) || !(b.e.source === MERK_SOURCE || b.e.source.startsWith("plan:Chat"))) continue;
      const art = regelArt(b.e.content);
      if (art === "festeRegeln") marke.set(b.e.id, " [eine Regel: steht sie nicht unter «Feste Regeln», setz sie mit update_athlete_settings festeRegeln]");
      else if (art === "makroplan") marke.set(b.e.id, " [ein Makroplan: stehen die Wochen nicht im Wochenskelett, setz sie mit update_athlete_settings makroplan]");
    }
  }
  const zeile = (e: MemoryEntry) => `- [${planung ? e.source : kategorisiere(e.content)}, ${isoTag(e.createdAt)}] ${kuerze(e)}${marke.get(e.id) ?? ""}`;
  const laengeVon = (e: MemoryEntry) => zeile(e).length + 1;

  // ── 4a. Pflichtmenge ────────────────────────────────────────────────────
  const gewaehlt = new Set<string>();
  if (opts.pflichtAlle) {
    // Alles Gueltige der harten Kategorien und alles bewusst Gemerkte, in
    // fester Rangfolge, bis das Pflicht-Budget voll ist. Abgelaufenes nie —
    // dieselbe Garantie fuer FAKTEN wie in der knappen Fassung unten.
    const rang = (b: (typeof bewertet)[number]) =>
      b.e.source === "arzt"
        ? 0
        : b.kategorie === "termin" || istDaueraussage(b.e.content)
          ? 1
          : b.kategorie === "gesundheit"
            ? 2
            : b.kategorie === "ernaehrung"
              ? 3
              : b.kategorie === "ziel"
                ? 4
                : istGemerkt(b.e.source) || b.e.source === "manual"
                  ? 5
                  : 9;
    let pflichtZeichen = 0;
    for (const b of bewertet.filter((x) => !x.episodisch.abgelaufen && rang(x) < 9).sort((x, y) => rang(x) - rang(y) || x.index - y.index)) {
      const laenge = laengeVon(b.e);
      if (pflichtZeichen + laenge > PFLICHT_BUDGET) continue;
      gewaehlt.add(b.e.id);
      pflichtZeichen += laenge;
    }
  } else {
    for (const kat of HARTE_KATEGORIEN) {
      bewertet
        // Abgelaufene sind hier ausdruecklich ausgeschlossen: die Pflichtmenge
        // ist eine Garantie fuer FAKTEN. Genau ueber diesen Weg kam bisher
        // "Der Longrun findet am Sonntag 26.07. statt" (Kategorie "termin") in
        // jede einzelne Nachricht — 17 Tage nach dem Sonntag.
        .filter((b) => b.kategorie === kat && !b.episodisch.abgelaufen)
        .sort((a, b) => a.index - b.index) // neueste zuerst
        .slice(0, PFLICHT_JE_KATEGORIE)
        .forEach((b) => gewaehlt.add(b.e.id));
    }
  }

  // ── 4b. Rest nach Punkten auffüllen, bis Anzahl- ODER Zeichenbudget voll ─
  const grenze = worte.length > 0 ? BASIS_ANZAHL + TREFFER_ANZAHL : BASIS_ANZAHL;

  let zeichen = bewertet
    .filter((b) => gewaehlt.has(b.e.id))
    .reduce((s, b) => s + laengeVon(b.e), 0);

  // ── SPIELRAUM FÜR STICHWORT-TREFFER ─────────────────────────────────────
  //
  // Ohne diesen Zuschlag war die Relevanz-Suche in der Praxis TOT. Gemessen an
  // den echten Produktionswerten (200 Zeichen je Eintrag, 600 Zeichen Budget):
  // die Pflichtmenge belegte allein 899 Zeichen — die Schleife unten kam also
  // nie über die erste Prüfung hinaus, egal wonach der Athlet fragte. Damit
  // lief auch der Block "Dazu passend aus dem Gedächtnis" (lib/coach.ts)
  // dauerhaft leer, weil er die Differenz zweier identischer Auswahlen bildet.
  //
  // Das wiegt seit dem Verfall schwerer: Abgelaufenes kommt NUR noch über
  // einen Stichwort-Treffer zurück. Ohne Spielraum wäre "wie war mein Longrun
  // am 26.07.?" unbeantwortbar geworden.
  //
  // Bewusst eng und nur für echte Treffer: höchstens zwei zusätzliche
  // Einträge, und nur, wenn überhaupt eine Frage vorliegt. Bei proaktiven
  // Nachrichten ändert sich dadurch nichts.
  const TREFFER_SPIELRAUM = worte.length > 0 ? 2 * MAX_ZEICHEN : 0;

  // Ist die Pflichtmenge schon grösser als das Limit, bleibt sie trotzdem
  // vollständig — sie ist der Kern, nicht der Rest. Die Schleife bricht dann
  // beim ersten Durchlauf ab.
  for (const b of [...bewertet].sort((x, y) => y.punkte - x.punkte || x.index - y.index)) {
    if (gewaehlt.size >= grenze) break;
    if (gewaehlt.has(b.e.id)) continue;
    // Abgelaufenes kommt NUR mit, wenn die Frage es direkt trifft. Bei einer
    // proaktiven Nachricht gibt es keine Frage — dort bleibt es also immer
    // draussen, und genau das war der gemeldete Fall.
    if (b.episodisch.abgelaufen && b.treffer === 0) continue;
    const laenge = laengeVon(b.e);
    // Den Spielraum darf nur nutzen, was die Frage wirklich trifft.
    const grenzeHier = BUDGET_ZEICHEN + (b.treffer > 0 ? TREFFER_SPIELRAUM : 0);
    if (zeichen + laenge > grenzeHier) continue; // zu gross — nächster passt vielleicht
    gewaehlt.add(b.e.id);
    zeichen += laenge;
  }

  // ── 4c. Restbudget mit Ueberholtem fuellen (nur auf Wunsch, Planung) ─────
  if (opts.abgelaufeneAuffuellen) {
    // Ohne die ERSETZTEN: aufgefuellt wird, weil in "Seit dem 26.07. Knieschmerzen" trotz
    // vergangenem Datum ein Fakt stecken kann. Ein ersetzter Eintrag hat einen Nachfolger.
    for (const b of bewertet.filter((x) => x.episodisch.abgelaufen && !x.episodisch.ersetzt && !gewaehlt.has(x.e.id)).sort((x, y) => x.index - y.index)) {
      if (gewaehlt.size >= grenze) break;
      const laenge = laengeVon(b.e);
      if (zeichen + laenge > BUDGET_ZEICHEN) continue;
      gewaehlt.add(b.e.id);
      zeichen += laenge;
    }
  }

  // ── 4d. Dokumente verlaengern (nur mit dokumentZusatzZeichen, Chat) ──────
  //
  // Im Chat kam ein eingelesener Fremdplan bis zum 20.12.2026 mit 900 Zeichen
  // an, die Planung sah 12'000. Der Coach, der den Plan gerade uebernehmen
  // sollte, las also nur den Anfang. Dieselbe Asymmetrie wie bei Erichs
  // Doppeltagen (26.10.), diesmal bei Dokumenten.
  if (dokumentNachher) {
    const grenzeDokumente = BUDGET_ZEICHEN + (opts.dokumentZusatzZeichen ?? 0);
    for (const b of bewertet.filter((x) => gewaehlt.has(x.e.id) && istDokumentEintrag(x.e)).sort((x, y) => x.index - y.index)) {
      const kurz = laengeVon(b.e);
      dokumentLang.add(b.e.id);
      const lang = laengeVon(b.e);
      if (zeichen - kurz + lang > grenzeDokumente) {
        dokumentLang.delete(b.e.id);
        continue;
      }
      zeichen += lang - kurz;
    }
  }

  const ausgewaehlt = bewertet
    .filter((b) => gewaehlt.has(b.e.id))
    .sort((a, b) => a.index - b.index)
    .map((b) => b.e);

  // DATUM MIT AUSGEBEN — bis jetzt gingen die Eintraege nackt in den Prompt.
  //
  // Das Modell konnte damit nicht unterscheiden, ob "Der Longrun findet am
  // Sonntag statt" gestern oder vor drei Wochen geschrieben wurde: beides sah
  // aus wie ein gueltiger Fakt. Das Datum liegt vor (createdAt) und kostet
  // rund 13 Zeichen pro Eintrag — der billigste Teil dieser ganzen Runde.
  const text = ausgewaehlt.map(zeile).join("\n");

  // Der Hinweis geht bei JEDER Nachricht mit — deshalb bewusst knapp.
  const hinweis =
    memory.length > ausgewaehlt.length
      ? planung
        ? `\n(${ausgewaehlt.length}/${memory.length} Eintraege — die uebrigen sind Wiederholungen, ueberholt oder passten nicht mehr ins Budget.)`
        : `\n(${ausgewaehlt.length}/${memory.length} — Rest per manage_memory 'list'.)`
      : "";

  return {
    eintraege: ausgewaehlt,
    text: text + hinweis,
    ausgewaehlt: ausgewaehlt.length,
    gesamt: memory.length,
    entdoppelt,
    abgelaufen: bewertet.filter((b) => b.episodisch.abgelaufen).length,
    zeichen: text.length,
  };
}
