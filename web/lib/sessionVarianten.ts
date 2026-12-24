// R-84 — Session-Varianten-Bibliothek Rad/Lauf (Abschnitt 4.2).
//
// "Das Framework bestimmt den Slot (Zone, Dauer, Zweck), die Bibliothek
// bestimmt nur die Ausgestaltung innerhalb des Slots." Fuenf LIT-Varianten,
// alle physiologisch gleichwertig (Evidenz C/D) — Variabilitaet ist hier ein
// Werkzeug gegen Monotonie (Foster 1998), kein Leistungsversprechen. Dazu vier
// VO2max-Varianten; bei (b) und (c) gibt es echte Evidenz fuer bessere Wirkung
// als das klassische Format.
//
// ── WARUM DIE ROTATION GERECHNET WIRD ───────────────────────────────────────
// "Dieselbe Einheiten-Datei nicht mehr als 2x in Folge im selben Slot" ist eine
// Aussage ueber Wochen hinweg. Ein Modell, das bei jeder Planung neu und ohne
// Gedaechtnis entscheidet, kann sie nicht halten — dieselbe Begruendung wie bei
// der Schwellen-Rotation (lib/schwellenFormat.ts). Deshalb GIBT der Code vor,
// welche Variante an welchem Tag dran ist, statt nachzulesen, was zuletzt war.
//
// JE DATUM, NICHT "DER REIHE NACH". Ein Neuaufbau mitten in der Woche plant nur
// deren Rest (bis zum 12.11.2026 plante der rollende Tageslauf oft nur ein oder
// zwei Tage); eine Vorgabe "die erste lockere Einheit der Woche bekommt X" finge
// bei jedem Lauf von vorn an. Gerechnet wird
// deshalb aus dem fortlaufenden Tag: jeder Tag die naechste Variante der
// Liste. Weil 7 durch keine der Listenlaengen (2 bis 5) teilbar ist, bekommt
// derselbe Wochentag (= derselbe Slot im Wochenskelett) jede Woche eine andere
// Variante und durchlaeuft mit der Zeit alle — zweimal hintereinander dieselbe
// im selben Slot kommt per Konstruktion nicht vor, an zwei Tagen in Folge auch
// nicht. (Die erste Fassung rechnete Woche + Wochentag; bei fuenf Varianten
// bekamen Sonntag und der folgende Montag dadurch immer dieselbe.)

import type { Level } from "./framework";
import { kadenzAlsGefuehl } from "./kadenz";
import type { KadenzLage } from "./messbar";

export type LitId = "V1" | "V2" | "V3" | "V4" | "V5";
export type Vo2maxId = "a" | "b" | "c" | "d";

export type LitVariante = {
  id: LitId;
  /** Der Name, den der Athlet liest — nie das Kuerzel. */
  name: string;
  rad: string;
  lauf: string;
};

export type Vo2maxVariante = {
  id: Vo2maxId;
  name: string;
  format: string;
  /** Evidenzgrad und Kern der Aussage, aus der Tabelle in 4.2. */
  evidenz: string;
};

/** 4.2, LIT-Slot-Varianten — Reihenfolge und Inhalt wie in der Tabelle. */
export const LIT_VARIANTEN: readonly LitVariante[] = [
  { id: "V1", name: "gleichmaessig", rad: "steady Z1/Z2", lauf: "steady Z1/Z2" },
  { id: "V2", name: "Kadenz-Bloecke", rad: "4-6x5 min mit 95-105 U/min, dazwischen frei", lauf: "Kadenzfokus-Abschnitte mit 170-180 Schritten/min" },
  { id: "V3", name: "Antritte am Ende", rad: "4-6x15-20 s lockere Antritte am Ende, keine Sprints ans Limit", lauf: "4-6 Steigerungslaeufe am Ende" },
  { id: "V4", name: "Fahrtspiel im Z2-Deckel", rad: "vom Gelaende gefuehrt, der Puls-Deckel Z2 bleibt (Toleranz 5.7.1)", lauf: "lockeres Fartlek, der Z2-Deckel bleibt" },
  { id: "V5", name: "Negative Split", rad: "1. Haelfte unteres, 2. Haelfte oberes Z2-Band", lauf: "1. Haelfte unteres, 2. Haelfte oberes Z2-Band" },
];

/** 4.2, VO2max-Slot-Varianten. */
export const VO2MAX_VARIANTEN: readonly Vo2maxVariante[] = [
  { id: "a", name: "klassische VO2max-Intervalle", format: "4-5x4-5 min @ ~VO2max-Leistung, Pause 3-4 min", evidenz: "A, das Standardformat" },
  {
    id: "b",
    name: "Ronnestad-Kurzintervalle",
    format: "3 Serien a 13x30 s/15 s (30 s hart @ ~maximal aerob, 15 s locker), 3 min Serienpause",
    evidenz: "A/B — bei trainierten Radfahrern ueberlegene Anpassungen gegenueber gleich hart empfundenen 4x5 min (Ronnestad 2020/2021)",
  },
  {
    id: "c",
    name: "Bossi-Variation",
    format: "5x5 min: Grundlast ~VO2max-Ziel mit 3x30s-Surges pro Intervall, gleiche mittlere Leistung; beim Laufen ueber RPE-Surges",
    evidenz: "B — akut mehr Zeit nahe der VO2max bei gleichem RPE (Bossi 2020)",
  },
  { id: "d", name: "Huegelwiederholungen", format: "6-10x2-3 min bergauf @ VO2max-Effort, Trab- bzw. Roll-Pause", evidenz: "C — Gelaende-Variante der klassischen, beim Laufen gelenkschonender mit Kraftanteil" },
];

/** Einsteiger: "nur V1-V3". */
export function litAuswahl(level: Level): LitVariante[] {
  return level === "einsteiger" ? LIT_VARIANTEN.slice(0, 3) : [...LIT_VARIANTEN];
}

/**
 * Einsteiger: "(a)/(d)". Masters: "(b)/(c) zaehlen als der Pflicht-VO2max-Reiz
 * aus R-83" — die Rotation bietet ihnen genau diese beiden an. Ein Einsteiger
 * ab 45 bleibt bei (a)/(d): fuer ihn gilt die VO2max-Pflicht nicht (R-83 haengt
 * an der Schwellen-Rotation, die fuer Einsteiger nicht greift).
 */
export function vo2maxAuswahl(level: Level, masters: boolean): Vo2maxVariante[] {
  if (level === "einsteiger") return VO2MAX_VARIANTEN.filter((v) => v.id === "a" || v.id === "d");
  if (masters) return VO2MAX_VARIANTEN.filter((v) => v.id === "b" || v.id === "c");
  return [...VO2MAX_VARIANTEN];
}

const TAG_MS = 86_400_000;
/** Nullpunkt der Tageszaehlung. Welcher Tag, ist gleich — er muss nur fest sein. */
const NULL_TAG = Date.UTC(2026, 0, 5);

/** Wochentag 0 = Montag ... 6 = Sonntag. */
function wochentag(iso: string): number {
  return (new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7;
}

/** Fortlaufender Tag — auch vor dem Nullpunkt stetig. */
export function tagNummer(iso: string): number {
  return Math.round((Date.parse(`${iso}T00:00:00Z`) - NULL_TAG) / TAG_MS);
}

const rotiert = <T>(liste: readonly T[], iso: string): T =>
  liste[((tagNummer(iso) % liste.length) + liste.length) % liste.length];

/** Welche LIT-Variante traegt eine lockere Rad-/Lauf-Einheit an diesem Datum? */
export function litVarianteAm(iso: string, level: Level): LitVariante {
  return rotiert(litAuswahl(level), iso);
}

/** Welche VO2max-Variante traegt eine VO2max-Einheit an diesem Datum? */
export function vo2maxVarianteAm(iso: string, level: Level, masters: boolean): Vo2maxVariante {
  return rotiert(vo2maxAuswahl(level, masters), iso);
}

const KURZ_WOCHENTAG = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const anzeige = (iso: string) => `${KURZ_WOCHENTAG[wochentag(iso)]} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
const plus = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * TAG_MS).toISOString().slice(0, 10);

/**
 * Der Block fuer die Planung — nur im vollen Kontext, wie die Schwellen-Rotation:
 * im Chat entwirft niemand eine Woche.
 *
 * Je Datum des Planfensters die Variante, dazu, wie sie aussieht. Der Zweck
 * steht dabei, weil 4.2 Punkt 3 ihn verlangt: "der Athlet sieht, WARUM heute
 * dieses Format dran ist".
 */
/**
 * `radZuerst` (lib/sportreihe.ts, laufRadFolge): in welcher Folge Rad und Lauf
 * je Variante stehen — die eigene Sportart des Athleten zuerst. Die
 * Ueberschrift bleibt der Name des Abschnitts im Dokument.
 */
export function sessionVariantenBlock(a: {
  heute: string;
  level: Level;
  masters: boolean;
  tage?: number;
  radZuerst?: boolean;
  /** Fundamentphase, Wiedereinstieg (lib/fundament.ts): keine Formate ueber der Schwelle — dann keine VO2max-Varianten. */
  ohneVo2max?: boolean;
  /** Kommt seine Tritt- bzw. Schrittfrequenz an (lib/messbar.ts)? Sonst steht statt der Zahl das Gefuehl (R-150). */
  kadenz?: KadenzLage;
}): string {
  const tage = a.tage ?? 14;
  const radZuerst = a.radZuerst ?? true;
  const daten = Array.from({ length: tage }, (_, i) => plus(a.heute, i));
  const lit = daten.map((d) => `${anzeige(d)} ${litVarianteAm(d, a.level).name}`).join(" · ");
  const vo2 = daten.map((d) => `${anzeige(d)} ${vo2maxVarianteAm(d, a.level, a.masters).name}`).join(" · ");
  const form = (text: string) => (a.kadenz ? kadenzAlsGefuehl(text, a.kadenz) : text);
  const litAus = litAuswahl(a.level).map((v) => `- ${v.name}: ${radZuerst ? `Rad ${form(v.rad)}; Lauf ${form(v.lauf)}` : `Lauf ${form(v.lauf)}; Rad ${form(v.rad)}`}`);
  const vo2Aus = vo2maxAuswahl(a.level, a.masters).map((v) => `- ${v.name}: ${v.format} (Evidenz ${v.evidenz})`);
  const paar = radZuerst ? "Rad/Lauf" : "Lauf/Rad";
  return [
    "## Session-Varianten Rad/Lauf (R-84, 4.2)",
    "Das Framework bestimmt den Slot (Zone, Dauer, Zweck), die Variante nur seinen Inhalt: Wochenskelett, Slot-Zweck und Zonenbudget bleiben. Ein Slot, dessen Inhalt schon feststeht (Bergintervall nach R-78, Compromised-Lauf bei Hyrox, MX-Moto, fixer Termin), bleibt, wie er ist.",
    `Lockere ${radZuerst ? "Rad-/Lauf" : "Lauf-/Rad"}-Einheit (Z1/Z2) an diesem Datum: ${lit}`,
    a.ohneVo2max
      ? "VO2max-Einheit: keine — waehrend der Fundamentphase (Wiedereinstieg) gibt es nichts ueber der Schwelle."
      : `VO2max-Einheit ${paar} an diesem Datum: ${vo2}`,
    "So sehen sie aus:",
    ...litAus,
    ...(a.ohneVo2max ? [] : vo2Aus),
    "Die lockeren Varianten sind physiologisch gleichwertig (Evidenz C/D): sie wirken gegen Monotonie, sie versprechen keine Leistung." +
      (a.masters ? " Ronnestad-Kurzintervalle und Bossi-Variation zaehlen als der Pflicht-VO2max-Reiz ab 45 (R-83)." : "") +
      (a.level === "einsteiger" ? " Einsteiger: nur diese drei lockeren Formen und die zwei VO2max-Formen." : ""),
    "Nenn die Variante am Anfang des detail beim Namen und sag in einem Satz, warum diese Form heute dran ist — nie ein Kuerzel.",
  ].join("\n");
}

// ── Erkennung im Plantext (lib/planSanity.ts, Check 11) ─────────────────────

/** Welche LIT-Variante nennt der Text? null = keine erkennbare. */
export function litVarianteAus(text: string): LitId | null {
  if (/kadenz-?bl(?:ö|oe)ck|kadenzfokus|95\s*[-–]\s*105\s*U\/min|mit schnellen beinen/i.test(text)) return "V2";
  if (/antritt|steigerungsl(?:ä|ae)uf|strides/i.test(text)) return "V3";
  if (/fahrtspiel|fartlek/i.test(text)) return "V4";
  if (/negative?[\s-]?split/i.test(text)) return "V5";
  if (/gleichm(?:ä|ae)(?:ss|ß)ig|\bsteady\b/i.test(text)) return "V1";
  return null;
}

/** Welche VO2max-Variante nennt der Text? null = keine erkennbare. */
export function vo2maxVarianteAus(text: string): Vo2maxId | null {
  if (/r(?:ø|o|oe)nnestad|13\s*[x×]\s*30|30\s*s?\s*\/\s*15/i.test(text)) return "b";
  if (/bossi|\bsurges?\b/i.test(text)) return "c";
  if (/h(?:ü|ue)gel|bergauf/i.test(text)) return "d";
  if (/\b[45](?:\s*[-–]\s*5)?\s*[x×]\s*[45](?:\s*[-–]\s*5)?\s*min/i.test(text)) return "a";
  return null;
}
