// Abwechslung im Wochen-Ernaehrungsplan (26.10.2026).
//
// ── WARUM ───────────────────────────────────────────────────────────────────
//
// Fynn, 26.10.2026: "die menüs vom menü plan sind immer sehr sehr ähnlich und
// immer sehr gleich". Gemessen am selben Tag an allen 21 Plaenen der
// Produktion (5 Konten, nur gelesen):
//   - Woertlich war kaum ein Gericht doppelt (0-1 von 20 zur Vorwoche),
//     gefuehlt alles: Poulet mit Reis, Bolognese, ein Curry, Lachs mit
//     Kartoffeln, Omelett. Das Modell sah nie, was es letzte Woche geplant
//     hatte, und griff jede Woche ins selbe Repertoire.
//   - In 9 von 21 Wochen waren alle sieben Mittagessen die Reste vom
//     Vorabend. Der Prompt verlangte es ("Reste vom Abendessen als
//     Mittagessen am naechsten Tag").
//   - Fruehstueck: Haferflocken an vier bis sechs von sieben Tagen, bei einem
//     Konto drei Wochen lang jeden Tag Skyr. "Zwei bis drei Fruehstuecke im
//     Wechsel" stand ebenfalls im Prompt.
//   - Dazu in seinem eigenen Plan vom 26.10. bei 5 von 7 Abendessen das
//     Selbstgespraech des Modells im Namen ("dazu Tofu... kein Tofu —
//     Bergkäse"). 7 von 641 Gerichten insgesamt, alle von GLM.
//
// ── WAS FYNN ENTSCHIEDEN HAT (Rueckfrage 26.10.2026, nicht neu aufrollen) ───
//
//   - Reste umgewandelt: hoechstens drei Mittagessen aus Resten, und dann
//     anders gegessen statt aufgewaermt.
//   - Die Gerichte der letzten zwei Plaene meiden, hoechstens zwei uebernehmen.
//   - Jede Woche andere Kuechen plus das Saisongemuese des Monats.
//   - Mindestens vier verschiedene Fruehstuecke, keines oefter als zweimal.
//
// ── UND AM 09.12.2026 ───────────────────────────────────────────────────────
//
// Eine Bewertung: "Ich kann nicht 2 mal am Tag kochen mit 5 Zutaten pro
// Mahlzeit." Die Regeln oben hiessen genau das. Fynn hat entschieden
// («Wählbar, Standard Meal Prep», KOCHWEISEN in lib/essplan.ts): Vorkochen
// ist die Vorgabe — hoechstens einmal am Tag kochen, mittags Vorgekochtes,
// dasselbe Gericht bis dreimal (vorkochBefunde unten). Die Reste-Grenze, die
// sieben Abendessen und hoechstens zwei gleiche Fruehstuecke gelten nur noch
// fuer "jeden Tag frisch". Vorwochen, Kuechen und Saison gelten fuer beide.
//
// ── WER WAS ENTSCHEIDET ─────────────────────────────────────────────────────
//
// Die Gerichte waehlt weiter der Coach. Diese Datei gibt ihm, was er dafuer
// nicht wissen kann: was er zuletzt geplant hat, welche Kuechen diese Woche
// dran sind (rotierend, je Athlet anders gemischt) und was im Monat Saison
// hat. Hinterher prueft vielfaltBefunde() das Ergebnis — WEICH wie das
// Protein: einmal nachbessern lassen, daran allein scheitert kein Plan.
//
// Ohne Datenbank und ohne Modell; die Vorwochen laedt lib/essplanRepo.ts.

import type { ErnaehrungVorlieben, EssplanInhalt, EssplanMahlzeit } from "@/db/schema";
// Nur in diese Richtung: lib/essplan.ts importiert nichts von hier. Die
// Grenzen (RESTE_MITTAG_MAX …) stehen dort, weil der Prompt sie beim Laden
// des Moduls braucht — ein Kreis machte die Ladereihenfolge zum Fehler.
import {
  datumKurz,
  FRUEHSTUECK_GLEICH_MAX,
  KOCHWEISE_VORGABE,
  MAHLZEIT_NAMEN,
  normalisiere,
  RESTE_MITTAG_MAX,
  verstoesseImText,
  VORKOCHEN_FRUEHSTUECK_GLEICH_MAX,
  VORKOCHEN_GERICHT_MAX,
  VORKOCHEN_HALTBAR_TAGE,
  VORWOCHEN_GLEICH_MAX,
  type Kochweise,
  type Verstoss,
} from "./essplan";

// ── KUECHEN DER WOCHE ───────────────────────────────────────────────────────

export type Kueche = {
  id: string;
  name: string;
  /**
   * Allergien, ohne die diese Kueche kaum geht (Sojasauce, Fischsauce,
   * Tahini). Wer sie angegeben hat, bekommt die Kueche nicht vorgeschlagen —
   * sonst schoebe der Anstoss das Modell genau dorthin, wo die Pruefung den
   * Plan verwirft.
   */
  meiden?: string[];
};

// Italienisch fehlt mit Absicht: es war ohnehin in fast jeder Woche (Pasta,
// Bolognese, Risotto) und bleibt an den freien Abenden moeglich.
export const KUECHEN: readonly Kueche[] = [
  { id: "schweiz", name: "Schweizer Klassiker" },
  { id: "mexiko", name: "Mexikanisch" },
  { id: "indien", name: "Indisch" },
  { id: "levante", name: "Levante und Nordafrika", meiden: ["sesam"] },
  { id: "japan-korea", name: "Japanisch und Koreanisch", meiden: ["soja"] },
  { id: "china", name: "Chinesisch", meiden: ["soja"] },
  { id: "suedostasien", name: "Thailändisch und Vietnamesisch", meiden: ["fisch"] },
  { id: "griechenland", name: "Griechisch" },
  { id: "iberien", name: "Spanisch und Portugiesisch" },
  { id: "frankreich", name: "Französisch" },
];

export const KUECHEN_JE_WOCHE = 3;

/** Tage seit 1970 — Wochen zaehlen ab hier, damit Plaene im Abstand von 7 Tagen immer die naechste Woche sind. */
function tagNummer(iso: string): number {
  return Math.floor(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / 86_400_000);
}

function wocheVon(iso: string): number {
  return Math.floor(tagNummer(iso) / 7);
}

/** FNV-1a, 32 Bit — genug, um je Athlet eine andere Reihenfolge zu bekommen. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Fisher-Yates mit mulberry32: dieselbe Saat, dieselbe Reihenfolge. */
function mischen<T>(liste: readonly T[], saat: number): T[] {
  const out = [...liste];
  let a = saat || 1;
  const zufall = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(zufall() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Ein Fenster von `n` Eintraegen, das jede Woche um `n` weiterrueckt — auf
 * einer je Athlet gemischten Reihe. Zwei aufeinanderfolgende Wochen teilen
 * nichts, solange die Reihe mindestens 2n lang ist; und weil die Reihe nicht
 * durch n teilbar sein muss, wechseln auch die Paarungen.
 */
function fenster<T>(reihe: readonly T[], woche: number, n: number): T[] {
  const k = Math.min(n, reihe.length);
  if (k === 0) return [];
  const anfang = (((woche * k) % reihe.length) + reihe.length) % reihe.length;
  return Array.from({ length: k }, (_, i) => reihe[(anfang + i) % reihe.length]);
}

export function kuechenDerWoche(start: string, userId: string, vorlieben: ErnaehrungVorlieben | null | undefined): Kueche[] {
  const allergien = vorlieben?.allergien ?? [];
  const passend = KUECHEN.filter((k) => !(k.meiden ?? []).some((a) => allergien.includes(a)));
  return fenster(mischen(passend, hash(`kueche:${userId}`)), wocheVon(start), KUECHEN_JE_WOCHE);
}

// ── SAISON ──────────────────────────────────────────────────────────────────
//
// Quelle: WWF Schweiz, "Saisontabelle Gemüse" und "Saisontabelle Früchte"
// (2014): "die üblichen Ernte- und Lagerzeiten für Gemüse und Früchte, die in
// der Schweiz und in angrenzenden Gebieten im Freiland oder unter ungeheizten
// Plastikhochtunnels gezogen werden".
// https://www.wwf.ch/sites/default/files/doc-2017-08/2014-01-saisontabelle.pdf
// Am 26.10.2026 aus den Pixeln der Tabelle gelesen (je Zelle der Anteil
// farbiger Flaeche), nicht abgetippt; nur volle Monate, halbe fallen weg.
//
// Nicht uebernommen: Kraeuter; Kartoffeln, Rüebli, Zwiebeln, Lauch und
// Knoblauch (das ganze Jahr da und ohnehin in jedem Plan); Früchte, die man
// im Supermarkt kaum frisch bekommt (Hagebutten, Sanddorn, Jostabeeren,
// Weichseln, Stachelbeeren, Cassis). Rhabarber steht in der Tabelle beim
// Gemüse, gegessen wird er wie Obst — hier bei den Früchten.

type SaisonArt = "gemuese" | "salat" | "frucht";

export const SAISON: readonly (readonly [name: string, art: SaisonArt, monate: readonly number[]])[] = [
  ["Auberginen", "gemuese", [6, 7, 8, 9]],
  ["Batavia", "salat", [4, 5, 6, 7, 8, 9, 10]],
  ["Blumenkohl", "gemuese", [6, 7, 8, 9, 10, 11]],
  ["Bohnen", "gemuese", [7, 8, 9]],
  ["Broccoli", "gemuese", [6, 7, 8, 9, 10]],
  ["Chicorée", "salat", [1, 2, 3, 4, 11, 12]],
  ["Cicorino rosso", "salat", [1, 2, 3, 8, 9, 10, 11, 12]],
  ["Chinakohl", "gemuese", [1, 2, 5, 6, 7, 8, 9, 10, 11, 12]],
  ["Cima di rapa", "gemuese", [4, 5, 6, 9, 10]],
  ["Eichblattsalat", "salat", [4, 5, 6, 7, 8, 9, 10]],
  ["Eisbergsalat", "salat", [5, 6, 7, 8, 9, 10, 11]],
  ["Endivien", "salat", [8, 9, 10, 11]],
  ["Erbsen", "gemuese", [6, 7]],
  ["Federkohl", "gemuese", [1, 2, 11, 12]],
  ["Fenchel", "gemuese", [6, 7, 8, 9, 10]],
  ["Frühkartoffeln", "gemuese", [6, 7, 8]],
  ["Gurken", "gemuese", [5, 6, 7, 8, 9]],
  ["Rotkabis", "gemuese", [1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12]],
  ["Weisskabis", "gemuese", [1, 2, 3, 4, 7, 8, 9, 10, 11, 12]],
  ["Kefen", "gemuese", [6, 7, 8]],
  ["Knollensellerie", "gemuese", [1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12]],
  ["Kohlrabi", "gemuese", [5, 6, 7, 8, 9, 10]],
  ["Kopfsalat", "salat", [4, 5, 6, 7, 8, 9, 10]],
  ["Krautstiel", "gemuese", [4, 5, 6, 7, 8, 9, 10]],
  ["Kürbis", "gemuese", [1, 2, 8, 9, 10, 11, 12]],
  ["Lattich", "salat", [5, 6, 7, 8, 9, 10]],
  ["Lollo", "salat", [4, 5, 6, 7, 8, 9, 10]],
  ["Zuckermais", "gemuese", [8, 9, 10]],
  ["Nüsslisalat", "salat", [1, 2, 3, 4, 5, 8, 9, 10, 11, 12]],
  ["Pak-Choi", "gemuese", [5, 6, 7, 8, 9, 10]],
  ["Pastinaken", "gemuese", [1, 2, 3, 10, 11, 12]],
  ["Peperoni", "gemuese", [6, 7, 8, 9, 10]],
  ["Petersilienwurzel", "gemuese", [1, 2, 3, 4, 9, 10, 11, 12]],
  ["Radieschen", "gemuese", [4, 5, 6, 7, 8, 9, 10]],
  ["Randen", "gemuese", [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  ["Rettich", "gemuese", [4, 5, 6, 7, 8, 9, 10, 11]],
  ["Rhabarber", "frucht", [4, 5, 6]],
  ["Romanesco", "gemuese", [6, 7, 8, 9, 10, 11]],
  ["Rosenkohl", "gemuese", [1, 2, 3, 9, 10, 11, 12]],
  ["Rucola", "salat", [4, 5, 6, 7, 8, 9, 10]],
  ["Schnittmangold", "gemuese", [5, 6, 7, 8, 9, 10]],
  ["Schwarzwurzel", "gemuese", [1, 2, 3, 10, 11, 12]],
  ["Spargeln", "gemuese", [5, 6]],
  ["Spinat", "gemuese", [2, 3, 4, 5, 10, 11]],
  ["Stangensellerie", "gemuese", [6, 7, 8, 9, 10]],
  ["Tomaten", "gemuese", [6, 7, 8, 9, 10]],
  ["Topinambur", "gemuese", [1, 2, 3, 10, 11, 12]],
  ["Wirz", "gemuese", [1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12]],
  ["Zucchetti", "gemuese", [6, 7, 8, 9]],
  ["Zuckerhut", "salat", [1, 2, 8, 9, 10, 11, 12]],
  ["Äpfel", "frucht", [1, 2, 3, 4, 7, 8, 9, 10, 11, 12]],
  ["Aprikosen", "frucht", [7, 8]],
  ["Baumnüsse", "frucht", [1, 2, 10, 11, 12]],
  ["Birnen", "frucht", [1, 2, 3, 8, 9, 10, 11, 12]],
  ["Brombeeren", "frucht", [7, 8, 9]],
  ["Erdbeeren", "frucht", [6, 7, 8]],
  ["Feigen", "frucht", [7, 8, 9]],
  ["Heidelbeeren", "frucht", [7, 8]],
  ["Himbeeren", "frucht", [6, 7, 8, 9]],
  ["Johannisbeeren", "frucht", [6, 7, 8]],
  ["Kirschen", "frucht", [6, 7, 8]],
  ["Kiwi", "frucht", [1, 2, 3, 10, 11, 12]],
  ["Marroni", "frucht", [1, 2, 3, 10, 11, 12]],
  ["Mirabellen", "frucht", [8, 9]],
  ["Nektarinen", "frucht", [7, 8]],
  ["Pfirsiche", "frucht", [7, 8]],
  ["Pflaumen", "frucht", [8, 9]],
  ["Quitten", "frucht", [10, 11]],
  ["Reineclauden", "frucht", [8, 9]],
  ["Trauben", "frucht", [9, 10]],
  ["Zwetschgen", "frucht", [8, 9]],
];

export const MONATSNAMEN = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

/** Wie viel Gemuese und Obst je Woche im Mittelpunkt steht. */
export const SCHWERPUNKT_GEMUESE = 4;
export const SCHWERPUNKT_FRUECHTE = 2;

export type SaisonWoche = { monat: string; schwerpunkt: string[]; uebrige: string[] };

/**
 * Was im Monat des Starttags Saison hat — und davon, rotierend wie die
 * Kuechen, vier Gemuese und zwei Fruechte im Mittelpunkt. Eine lange Liste
 * allein aendert wenig: das Modell nimmt daraus wieder Broccoli und Rüebli.
 *
 * Was gegen seine Angaben verstoesst (Baumnüsse bei Nussallergie) oder was er
 * nicht mag, faellt weg — dieselbe Pruefung wie fuer den fertigen Plan.
 */
export function saisonDerWoche(start: string, userId: string, vorlieben: ErnaehrungVorlieben | null | undefined): SaisonWoche {
  const monat = Number(start.slice(5, 7));
  const erlaubt = SAISON.filter(([name, , monate]) => monate.includes(monat) && verstoesseImText(name, vorlieben).length === 0);
  const woche = wocheVon(start);
  const saat = hash(`saison:${userId}:${monat}`);
  const gemuese = fenster(mischen(erlaubt.filter(([, art]) => art === "gemuese").map(([n]) => n), saat), woche, SCHWERPUNKT_GEMUESE);
  const fruechte = fenster(mischen(erlaubt.filter(([, art]) => art === "frucht").map(([n]) => n), saat + 1), woche, SCHWERPUNKT_FRUECHTE);
  const schwerpunkt = [...gemuese, ...fruechte];
  return {
    monat: MONATSNAMEN[monat - 1],
    schwerpunkt,
    uebrige: erlaubt.map(([n]) => n).filter((n) => !schwerpunkt.includes(n)),
  };
}

// ── GERICHTE LESEN ──────────────────────────────────────────────────────────
//
// Die Namen aus den gespeicherten Plaenen sind keine sauberen Namen: "Reste
// vom Mo-Abend: Spaghetti Bolognese, grosszügig", "Haferflocken mit Quark &
// Banane: 80 g Haferflocken, 300 ml Milch …", "Vor dem Long Run (2-3 h
// vorher): 80 g Haferflocken …" (alle so in der Produktion). Zum Vergleichen
// braucht es den Kern, zum Zeigen einen kurzen Namen.

/** Am Anfang steht ein Anlass, kein Gericht ("Nach dem Training: …", "Klein und leicht vor dem Lauf: …"). */
const ANLASS_VORN = /^\s*(vor|nach|während|waehrend|unterwegs|klein|leicht|direkt|vorkoch\w*|vorgekocht|meal|post|pre|carbo)\b/i;

/** Kommt das Mittagessen aus Resten? So, wie die Plaene es schreiben. */
export function istReste(gericht: string): boolean {
  return /(^|[\s(:-])rest(e|en)?(?=[\s,:)-]|$)|resteverwert|vom vortag|vom vorabend|von gestern|rückstand|\bvom (mo|di|mi|do|fr|sa|so|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)\b/i.test(gericht);
}

/** «Auswärts essen» ist kein Gericht, sondern seine Ansage: es zaehlt in keiner Regel zur Abwechslung. */
export const istAuswaerts = (gericht: string): boolean => /^\s*ausw(?:ä|ae)rts\b/i.test(gericht);

/** Mengen im Namen ("80 g Haferflocken mit 350 ml Milch") — sie gehoeren in die Portion. */
const MENGE_IM_NAMEN = /(^|\s)\d+([.,]\d+)?\s*(g|kg|ml|dl|cl|l|el|tl|stück|stueck|stk|scheiben?|handvoll|becher|dosen?|portionen?)?(?=[\s,;.+]|$)\.?/gi;

/** Ohne Reste-Hinweis und Tag: "Bolognese-Reste vom Montag" → "Bolognese". */
function ohneResteHinweis(s: string): string {
  return s
    .replace(/\b(vom|von)\s+(gestern|vortag|vorabend|heute|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|mo|di|mi|do|fr|sa|so)(-?(abend|mittag))?\b\.?/gi, " ")
    .replace(/(^|[\s-])rest(e|en)?(?=[\s,-]|$)/gi, " ");
}

function aufgeraeumt(s: string): string {
  return s
    .replace(MENGE_IM_NAMEN, " ")
    .replace(/\s*-\s+|\s+-\s*/g, " ")
    .replace(/\s+([,;.])/g, "$1")
    .replace(/\s+/g, " ")
    .replace(/^[\s,;.:+&-]+|[\s,;.:+&-]+$/g, "")
    .replace(/\s+(und|mit|oder|dazu)$/i, "");
}

/**
 * Ein kurzer Name zum Zeigen und Vergleichen:
 * "Reste vom Mo-Abend: Spaghetti Bolognese, grosszügig" → "Spaghetti Bolognese, grosszügig",
 * "Bolognese-Reste vom Montag: 150 g Pasta, 150 g Sauce" → "Bolognese",
 * "Vor dem Long Run (2-3 h vorher): 80 g Haferflocken mit 350 ml Milch" → "Haferflocken mit Milch",
 * "Carbo-Loading: Pasta mit Tomatensauce" → "Pasta mit Tomatensauce".
 *
 * Beim Doppelpunkt entscheidet, was danach kommt: nur Mengen ("80 g …") —
 * dann steht das Gericht davor, ausser davor steht bloss ein Anlass; sonst
 * ist das davor eine Ueberschrift und das Gericht folgt.
 */
export function gerichtName(gericht: string): string {
  let s = gericht.replace(/\([^)]*\)/g, " ");
  const i = s.indexOf(":");
  if (i >= 0) {
    const vor = aufgeraeumt(ohneResteHinweis(s.slice(0, i)));
    const nach = s.slice(i + 1);
    s = /^\s*\d/.test(nach) && vor && !ANLASS_VORN.test(vor) ? vor : nach;
  }
  s = aufgeraeumt(ohneResteHinweis(s));
  if (s.length <= 50) return s;
  const kurz = s.slice(0, 50);
  return aufgeraeumt(kurz.slice(0, Math.max(kurz.lastIndexOf(" "), 25)));
}

const MENGEN = /\b\d+([.,]\d+)?\s*(g|kg|ml|dl|cl|l|el|tl|stueck|stk|scheiben?|handvoll|becher|dose|dosen|portion(en)?)?\b/g;
const FUELLER = /\b(gross|grosse|grosser|grosses|kleine?|kleiner|schnelle?|schneller|warme?|warmer|kalte?|kalter|klassische?|einfache?|fruehstueck)\b/g;

function bereinigt(s: string): string {
  return s.replace(MENGEN, " ").replace(/[^a-z ]/g, " ").replace(FUELLER, " ").replace(/\s+/g, " ").trim();
}

/**
 * Das Grundrezept eines Fruehstuecks: was vor "mit" steht. "Haferflocken mit
 * Banane" und "Haferflocken-Bowl mit Apfel" sind dasselbe Fruehstueck —
 * genau so steht es in der Regel an das Modell.
 */
export function fruehstueckKern(gericht: string): string {
  if (istAuswaerts(gericht)) return "";
  const name = gerichtName(gericht).replace(/[-\s]?(bowl|frühstück|fruehstueck)\b/gi, " ");
  return bereinigt(normalisiere(name).split(/\s(?:mit|und|an|auf|dazu|aus)\s|[,&+;/]/)[0]);
}

/** Ein Gericht zum Wiedererkennen: der Name bis zur ersten Beigabe ("Poulet mit Reis und Broccoli" → "poulet mit reis"). */
export function gerichtSchluessel(gericht: string): string {
  if (istAuswaerts(gericht)) return "";
  return bereinigt(normalisiere(gerichtName(gericht)).split(/[,;+&/]|\s(?:und|dazu|oder)\s/)[0]);
}

/**
 * Hat das Modell laut gedacht? "Nudeln … dazu Tofu... kein Tofu — Bergkäse",
 * "Poulet-Schenkelpolder... einfach: Reis …", "Zopf nicht — Ruchbrot …" (so
 * in der Produktion, 7 von 641 Gerichten). Geprueft nur Gericht und Portion:
 * in Tipps und Fokus steht Fliesstext, dort waere "besser — direkt" ein
 * Fehlalarm (auch so gemessen).
 */
const SELBSTGESPRAECH = /(\.\.\.|…)\s*[a-zäöü]|\b(nein|lieber|einfach|stopp|korrektur)\s*(?:[:—–]|\s-\s)|\b(nicht|kein|keine)\s*[—–]|\?\s*[—–]/i;

export function selbstgespraech(text: string): boolean {
  return SELBSTGESPRAECH.test(text);
}

// ── VORWOCHEN ───────────────────────────────────────────────────────────────

export type VorwochenPlan = { start: string; inhalt: EssplanInhalt };

/** Wie viele Plaene zurueck — und wie weit hoechstens (ein Plan von vor drei Monaten ist keine Vorwoche). */
export const VORWOCHEN_PLAENE = 2;
export const VORWOCHEN_TAGE = 21;

export type VorwochenGerichte = { fruehstueck: string[]; haupt: string[]; snack: string[] };

/**
 * Die Gerichte der letzten Plaene, je Art einmal, ohne Reste und ohne
 * Selbstgespraech — und ohne, was nach seinen HEUTIGEN Angaben nicht mehr
 * geht: der Prompt erlaubt, zwei davon zu uebernehmen, und wer seit letzter
 * Woche vegetarisch isst, soll das Geschnetzelte nicht als Vorschlag sehen.
 */
export function vorwochenGerichte(plaene: readonly VorwochenPlan[], vorlieben?: ErnaehrungVorlieben | null): VorwochenGerichte {
  const out: VorwochenGerichte = { fruehstueck: [], haupt: [], snack: [] };
  const gesehen = new Set<string>();
  for (const plan of plaene) {
    for (const tag of plan.inhalt.tage) {
      for (const m of tag.mahlzeiten) {
        if (selbstgespraech(m.gericht) || istAuswaerts(m.gericht)) continue;
        const name = gerichtName(m.gericht);
        if (!name) continue;
        if (verstoesseImText(`${m.gericht} — ${m.portion}`, vorlieben).length > 0) continue;
        const ziel = m.art === "fruehstueck" ? out.fruehstueck : m.art === "snack" ? out.snack : out.haupt;
        const k = `${m.art === "abend" ? "mittag" : m.art}:${m.art === "fruehstueck" ? fruehstueckKern(name) : gerichtSchluessel(name)}`;
        if (gesehen.has(k)) continue;
        gesehen.add(k);
        ziel.push(name);
      }
    }
  }
  return { fruehstueck: out.fruehstueck.slice(0, 12), haupt: out.haupt.slice(0, 28), snack: out.snack.slice(0, 12) };
}

// ── DER BLOCK FUER DIE ANFRAGE ──────────────────────────────────────────────

/**
 * <abwechslung> und, wenn es Vorwochen gibt, <vorwochen>. Was das Modell
 * damit tun soll, steht in ESSPLAN_SYSTEM (lib/essplan.ts) — hier nur die
 * Daten.
 */
export function abwechslungBlock(p: {
  start: string;
  userId: string;
  vorlieben: ErnaehrungVorlieben | null | undefined;
  vorwochen: readonly VorwochenPlan[];
}): string {
  const kuechen = kuechenDerWoche(p.start, p.userId, p.vorlieben);
  const saison = saisonDerWoche(p.start, p.userId, p.vorlieben);
  const zeilen = [
    kuechen.length > 0 ? `Küchen dieser Woche: ${kuechen.map((k) => k.name).join(", ")}.` : "",
    saison.schwerpunkt.length > 0 ? `Saison im ${saison.monat}, diese Woche im Mittelpunkt: ${saison.schwerpunkt.join(", ")}.` : "",
    saison.uebrige.length > 0 ? `Ebenfalls Saison: ${saison.uebrige.join(", ")}.` : "",
  ].filter(Boolean);
  const v = vorwochenGerichte(p.vorwochen, p.vorlieben);
  const alt = [
    v.fruehstueck.length > 0 ? `Frühstück: ${v.fruehstueck.join("; ")}` : "",
    v.haupt.length > 0 ? `Mittag und Abend: ${v.haupt.join("; ")}` : "",
    v.snack.length > 0 ? `Snacks: ${v.snack.join("; ")}` : "",
  ].filter(Boolean);
  return [
    zeilen.length > 0 ? `<abwechslung>\n${zeilen.join("\n")}\n</abwechslung>` : "",
    alt.length > 0 ? `<vorwochen>\n${alt.join("\n")}\n</vorwochen>` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

// ── PRUEFUNG DES ENTWURFS ───────────────────────────────────────────────────

/**
 * Haelt sich der Entwurf an die Abwechslung? Alles WEICH: der zweite Entwurf
 * bekommt die Befunde (<nachbessern>), bleibt er schlechter, gilt der erste.
 *
 * Verglichen wird ueber den Kern des Namens (fruehstueckKern,
 * gerichtSchluessel). Das findet "Haferflocken mit Banane" neben
 * "Haferflocken-Bowl mit Apfel", nicht aber dasselbe Gericht unter einem
 * ganz anderen Namen — fuer das steht die Regel im Prompt. Ein Fehlalarm ist
 * damit selten (gleicher Kern heisst gleiches Grundrezept), ein Durchrutscher
 * moeglich.
 */
export function vielfaltBefunde(
  inhalt: EssplanInhalt,
  vorwochen: readonly VorwochenPlan[] = [],
  /** Seit dem 09.12.2026 (KOCHWEISEN in lib/essplan.ts): die Regeln INNERHALB der Woche haengen davon ab. */
  kochweise: Kochweise = KOCHWEISE_VORGABE,
): Verstoss[] {
  const out: Verstoss[] = [];
  for (const tag of inhalt.tage) {
    for (const m of tag.mahlzeiten) {
      if (selbstgespraech(m.gericht) || selbstgespraech(m.portion)) {
        out.push({
          art: "weich",
          regel: "Überlegung im Text — nur das fertige Gericht nennen",
          wort: (selbstgespraech(m.gericht) ? m.gericht : m.portion).slice(0, 80),
          wo: `${datumKurz(tag.datum)} ${MAHLZEIT_NAMEN[m.art]}`,
        });
      }
    }
  }

  // Reste-Mittage begrenzt nur "frisch" — beim Vorkochen sind sie der Sinn
  // der Sache (Bewertung vom 09.12.2026, KOCHWEISEN in lib/essplan.ts).
  if (kochweise === "frisch") {
    const mittage = inhalt.tage.flatMap((t) => t.mahlzeiten.filter((m) => m.art === "mittag"));
    const reste = mittage.filter((m) => istReste(m.gericht)).length;
    if (reste > RESTE_MITTAG_MAX) {
      out.push({ art: "weich", regel: `Reste an ${reste} Mittagen — höchstens ${RESTE_MITTAG_MAX}, und dann umgewandelt statt aufgewärmt`, wort: "", wo: "Woche" });
    }
  }

  const fruehstueckMax = kochweise === "frisch" ? FRUEHSTUECK_GLEICH_MAX : VORKOCHEN_FRUEHSTUECK_GLEICH_MAX;
  const fruehstuecke = new Map<string, { n: number; name: string }>();
  for (const tag of inhalt.tage) {
    // Je Tag einmal, auch wenn zwei Fruehstuecke dastehen.
    const kerne = new Set(tag.mahlzeiten.filter((m) => m.art === "fruehstueck").map((m) => fruehstueckKern(m.gericht)).filter(Boolean));
    for (const k of kerne) {
      const name = tag.mahlzeiten.find((m) => m.art === "fruehstueck" && fruehstueckKern(m.gericht) === k)!.gericht;
      const x = fruehstuecke.get(k) ?? { n: 0, name: gerichtName(name) };
      x.n++;
      fruehstuecke.set(k, x);
    }
  }
  for (const { n, name } of fruehstuecke.values()) {
    if (n > fruehstueckMax) {
      out.push({ art: "weich", regel: `Frühstück «${name}» an ${n} Tagen — keines öfter als ${fruehstueckMax}-mal`, wort: "", wo: "Woche" });
    }
  }

  if (kochweise === "frisch") {
    const abende = new Map<string, { n: number; name: string }>();
    for (const m of inhalt.tage.flatMap((t) => t.mahlzeiten.filter((x) => x.art === "abend"))) {
      const k = gerichtSchluessel(m.gericht);
      if (!k) continue;
      const x = abende.get(k) ?? { n: 0, name: gerichtName(m.gericht) };
      x.n++;
      abende.set(k, x);
    }
    for (const { n, name } of abende.values()) {
      if (n > 1) out.push({ art: "weich", regel: `Abendessen «${name}» ${n}-mal in der Woche — sieben verschiedene`, wort: "", wo: "Woche" });
    }
  } else {
    out.push(...vorkochBefunde(inhalt));
  }

  if (vorwochen.length > 0) {
    const alt = new Set(
      vorwochen.flatMap((p) =>
        p.inhalt.tage.flatMap((t) =>
          t.mahlzeiten.filter((m) => (m.art === "mittag" || m.art === "abend") && !istReste(m.gericht) && !selbstgespraech(m.gericht)).map((m) => gerichtSchluessel(m.gericht)),
        ),
      ),
    );
    alt.delete("");
    const gleich = new Map<string, string>();
    for (const m of inhalt.tage.flatMap((t) => t.mahlzeiten.filter((x) => (x.art === "mittag" || x.art === "abend") && !istReste(x.gericht)))) {
      const k = gerichtSchluessel(m.gericht);
      if (k && alt.has(k) && !gleich.has(k)) gleich.set(k, gerichtName(m.gericht));
    }
    if (gleich.size > VORWOCHEN_GLEICH_MAX) {
      out.push({
        art: "weich",
        regel: `${gleich.size} Gerichte wie in den letzten Wochen (${[...gleich.values()].join(", ")}) — höchstens ${VORWOCHEN_GLEICH_MAX}`,
        wort: "",
        wo: "Woche",
      });
    }
  }
  return out;
}

// ── MEAL PREP ───────────────────────────────────────────────────────────────

/**
 * Haelt sich ein Meal-Prep-Plan an das, was der Prompt verlangt
 * (kochweiseBlock in lib/essplan.ts)? WEICH wie die Abwechslung.
 *
 * Geprueft wird, was sich am Plan selbst ablesen laesst: wie oft am Tag
 * "kochen" dasteht, ob das Mittagessen gekocht wird, ob Vorgekochtes eine
 * Quelle hat (ein Tag mit «vorkochen» innert der Haltbarkeit) und wie oft
 * dasselbe Gericht vorkommt. Nicht geprueft: die Zahl der Zutaten (sie
 * stehen nur als Freitext in der Portion) — dafuer steht die Regel im Prompt.
 *
 * Ohne `zubereitung` (ein Modell ohne strenges Schema, Plaene vor dem
 * 09.12.2026) faellt der Teil weg, der sie braucht: geraten wird nicht.
 */
export function vorkochBefunde(inhalt: EssplanInhalt): Verstoss[] {
  const out: Verstoss[] = [];
  const mitZubereitung = inhalt.tage.some((t) => t.mahlzeiten.some((m) => m.zubereitung));
  if (mitZubereitung) {
    inhalt.tage.forEach((tag, i) => {
      const wo = datumKurz(tag.datum);
      const gekocht = tag.mahlzeiten.filter((m) => m.zubereitung === "kochen");
      if (gekocht.length > 1) {
        out.push({
          art: "weich",
          regel: `${gekocht.length}-mal kochen an einem Tag (${gekocht.map((m) => MAHLZEIT_NAMEN[m.art]).join(", ")}) — höchstens einmal, mittags Vorgekochtes oder ohne Kochen`,
          wort: "",
          wo,
        });
      } else if (gekocht.some((m) => m.art === "mittag")) {
        out.push({ art: "weich", regel: "Mittagessen frisch gekocht — mittags Vorgekochtes oder ohne Kochen", wort: "", wo });
      }
      // Die Quelle: ein Tag mit «vorkochen» innert der Haltbarkeit (Kochtag
      // mitgezaehlt, also die zwei Tage davor). Derselbe Tag zaehlt nur fuer
      // Abend und Snack — mittags ist das Vorgekochte vom Abend noch nicht da.
      const ohneQuelle = (m: EssplanMahlzeit) => {
        const bis = m.art === "abend" || m.art === "snack" ? i + 1 : i;
        return !inhalt.tage.slice(Math.max(0, i - (VORKOCHEN_HALTBAR_TAGE - 1)), bis).some((t) => t.vorkochen);
      };
      const vorgekocht = tag.mahlzeiten.find((m) => m.zubereitung === "vorgekocht" && ohneQuelle(m));
      if (vorgekocht) {
        out.push({
          art: "weich",
          regel:
            i === 0
              ? "vorgekocht am ersten Tag — es ist noch nichts vorgekocht, also ohne Kochen"
              : `vorgekocht, aber an den ${VORKOCHEN_HALTBAR_TAGE - 1} Tagen davor steht kein «vorkochen» (Vorgekochtes hält ${VORKOCHEN_HALTBAR_TAGE} Tage, der Kochtag mitgezählt) — am Kochtag eintragen, was für welche Mahlzeit vorgekocht wird`,
          wort: gerichtName(vorgekocht.gericht).slice(0, 80),
          wo: `${wo} ${MAHLZEIT_NAMEN[vorgekocht.art]}`,
        });
      }
    });
  }

  // Dasselbe Gericht: hoechstens dreimal, nie mittags und abends am selben Tag.
  const gerichte = new Map<string, { n: number; name: string }>();
  for (const tag of inhalt.tage) {
    const heute = new Map<string, string>();
    for (const m of tag.mahlzeiten.filter((x) => x.art === "mittag" || x.art === "abend")) {
      const k = gerichtSchluessel(m.gericht);
      if (!k) continue;
      if (heute.has(k)) {
        out.push({ art: "weich", regel: `«${gerichtName(m.gericht)}» mittags und abends am selben Tag`, wort: "", wo: datumKurz(tag.datum) });
        continue;
      }
      heute.set(k, m.gericht);
      const x = gerichte.get(k) ?? { n: 0, name: gerichtName(m.gericht) };
      x.n++;
      gerichte.set(k, x);
    }
  }
  for (const { n, name } of gerichte.values()) {
    if (n > VORKOCHEN_GERICHT_MAX) {
      out.push({ art: "weich", regel: `«${name}» ${n}-mal in der Woche — dasselbe Gericht höchstens ${VORKOCHEN_GERICHT_MAX}-mal`, wort: "", wo: "Woche" });
    }
  }
  return out;
}
