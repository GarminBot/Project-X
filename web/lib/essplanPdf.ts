// Die zwei PDFs zum Wochen-Essplan: die Einkaufsliste (A4 hoch) und der
// Essensplan (A4 quer).
//
// ── WOHER DAS AUSSEHEN KOMMT ────────────────────────────────────────────────
//
// Gewuenscht am 28.09.2026, mit zwei Vorlagen („so soll es aussehen"): eine
// Einkaufsliste mit Kopfband, Kategorien als Balken, Kaestchen zum Abhaken,
// Mengen fett und rechtsbuendig und einem Hinweis unten — und ein Essensplan
// quer mit einer Karte je Tag. Entschieden dazu: die Farben der App
// (Signalrot), zwei getrennte Dateien, KEINE Rezeptschritte (der Plan hat
// keine, die Vorlage hatte „So gehts"), und die Mengen fuer so viele Personen,
// wie der Plan gerechnet wurde (grundlage.personen).
//
// ── NICHTS WIRD HIER NEU GERECHNET ──────────────────────────────────────────
//
// Beide Dateien zeigen den GESPEICHERTEN Plan so, wie /ernaehrung ihn zeigt —
// dieselben Gerichte, dieselben Mengen, dieselbe Einkaufsliste. Die Route
// (app/api/ernaehrung/pdf) und Telegram (lib/telegram.ts) laden den Plan und
// rufen baueEssplanPdf(); beide bekommen dieselben Bytes.
//
// ── SCHRIFT ─────────────────────────────────────────────────────────────────
//
// Helvetica aus den 14 Standardschriften: nichts einzubetten, die Datei bleibt
// bei rund 5-15 KB. Sie kann nur WinAnsi (Latin-1 plus 27 Zeichen) — ein "→"
// oder ein Emoji aus der Modellantwort liesse pdf-lib werfen, und die GANZE
// Datei kaeme nicht. druckbar() ersetzt oder streicht deshalb jedes andere
// Zeichen. Gemessen am 28.09.2026 in allen vier Plaenen der Produktion: genau
// ein solches Zeichen, fuenfmal "↔".
//
// ── AUFBAU ──────────────────────────────────────────────────────────────────
//
// Die Anordnung (Zeilen umbrechen, Spalten fuellen, Karten auf Seiten
// verteilen) ist rein und bekommt die Schriftbreite als Funktion (Messer) —
// pruefbar ohne PDF. Gezeichnet wird erst ganz unten.

import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import type { EssplanInhalt, EssplanTag } from "@/db/schema";
import { datumKurz, literText, MAHLZEIT_NAMEN, planPersonen, zubereitungHinweis, type GespeicherterPlan } from "./essplan";
import { PDF_NAMEN, zeitraumKurz, type PdfArt } from "./essplanDatei";
import { EIGENE_ANGABEN, GARMIN, KEINE_QUELLEN, ausGarminDaten, vereineQuellen, type Quellen } from "./garminNennung";

// ── ZEICHEN ─────────────────────────────────────────────────────────────────

/** Die 27 Zeichen, die WinAnsi zusaetzlich zu Latin-1 kann (Bytes 0x80-0x9F). */
const WIN_ANSI_EXTRA = new Set([
  0x20ac, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039, 0x0152, 0x017d, 0x2018, 0x2019, 0x201c,
  0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0x017e, 0x0178,
]);

/** Kann Helvetica dieses Zeichen setzen? Deckt sich mit getCharacterSet() von pdf-lib (Test). */
export function istWinAnsi(cp: number): boolean {
  return (cp >= 0x20 && cp <= 0x7e) || (cp >= 0xa0 && cp <= 0xff) || WIN_ANSI_EXTRA.has(cp);
}

/** Was es in WinAnsi nicht gibt, aber einen lesbaren Ersatz hat. */
const ERSATZ: Record<string, string> = {
  "→": "->",
  "⇒": "->",
  "➜": "->",
  "←": "<-",
  "↔": "–",
  "⇄": "–",
  "≈": "ca.",
  "≤": "<=",
  "≥": ">=",
  "−": "-",
  "‐": "-",
  "‑": "-",
  "‒": "–",
  "―": "—",
  "′": "'",
  "″": '"',
  "⅓": "1/3",
  "⅔": "2/3",
  "⅕": "1/5",
  "⅛": "1/8",
  "ﬁ": "fi",
  "ﬂ": "fl",
  // Buchstaben mit Strich zerfallen nicht in Grundbuchstabe + Akzent (NFD).
  "Ł": "L",
  "ł": "l",
  "Đ": "D",
  "đ": "d",
  "Ħ": "H",
  "ħ": "h",
  "ı": "i",
  // Schweizer Schreibweise, auch wenn WinAnsi "ß" koennte (CLAUDE.md).
  "ß": "ss",
  "ẞ": "SS",
  // Weiche Trennung und unsichtbare Zeichen: weg.
  "­": "",
  "​": "",
  "‌": "",
  "‍": "",
  "⁠": "",
  "﻿": "",
};

/** Schmale und feste Leerzeichen, die WinAnsi nicht kennt — werden zu einem geschuetzten Leerzeichen. */
const SCHMALE_LEERZEICHEN = /[    ]/g;

/**
 * Ein Text, den Helvetica setzen kann. Ersetzt, was einen Ersatz hat, nimmt
 * bei Buchstaben mit fremdem Akzent (ő, ł, č) den Grundbuchstaben und laesst
 * alles andere (Emoji, Symbole) weg. Zeilenumbrueche und Tabs werden
 * Leerzeichen — die Zeilen setzt umbrechen().
 */
export function druckbar(text: string, kann: (cp: number) => boolean = istWinAnsi): string {
  let out = "";
  for (const zeichen of text.normalize("NFC").replace(SCHMALE_LEERZEICHEN, " ").replace(/[\t\r\n]+/g, " ")) {
    const cp = zeichen.codePointAt(0)!;
    const ersatz = ERSATZ[zeichen];
    if (ersatz !== undefined) {
      out += ersatz;
      continue;
    }
    if (kann(cp)) {
      out += zeichen;
      continue;
    }
    const basis = zeichen.normalize("NFD").replace(/[̀-ͯ]/g, "");
    if (basis && basis !== zeichen && [...basis].every((c) => kann(c.codePointAt(0)!))) out += basis;
  }
  return out.replace(/ {2,}/g, " ").trim();
}

// ── ZEILEN ──────────────────────────────────────────────────────────────────

export type Schnitt = "normal" | "fett";
/** Breite eines Textes in pt. */
export type Messer = (text: string, groesse: number, schnitt: Schnitt) => number;

/**
 * Bricht einen Text in Zeilen von hoechstens `breite`. Nur an gewoehnlichen
 * Leerzeichen — "200 g" mit geschuetztem Leerzeichen bleibt beisammen. Ein
 * Wort, das allein zu breit ist, wird hart geteilt. `ersteBreite` fuer eine
 * erste Zeile mit Vorspann ("Menge: …").
 */
export function umbrechen(
  text: string,
  breite: number,
  groesse: number,
  schnitt: Schnitt,
  miss: Messer,
  ersteBreite: number = breite,
): string[] {
  const woerter = text.split(/ +/).filter(Boolean);
  const zeilen: string[] = [];
  const platz = () => (zeilen.length === 0 ? ersteBreite : breite);
  let zeile = "";
  for (const wort of woerter) {
    const versuch = zeile ? `${zeile} ${wort}` : wort;
    if (miss(versuch, groesse, schnitt) <= platz()) {
      zeile = versuch;
      continue;
    }
    if (zeile) {
      zeilen.push(zeile);
      zeile = "";
    }
    let rest = wort;
    while (miss(rest, groesse, schnitt) > platz() && rest.length > 1) {
      let n = rest.length - 1;
      while (n > 1 && miss(rest.slice(0, n), groesse, schnitt) > platz()) n--;
      zeilen.push(rest.slice(0, n));
      rest = rest.slice(n);
    }
    zeile = rest;
  }
  if (zeile) zeilen.push(zeile);
  return zeilen;
}

// ── EINKAUFSLISTE: ANORDNUNG ────────────────────────────────────────────────

const A4_HOCH: [number, number] = [595.28, 841.89];
const A4_QUER: [number, number] = [841.89, 595.28];

/** Masse der Einkaufsliste in pt — abgenommen an der Vorlage (37 pt Rand, 16.4 pt je Zeile). */
export const LISTE = {
  rand: 36,
  kopf: 72,
  abstandOben: 18,
  fussRaum: 52,
  spaltenAbstand: 22,
  balken: 15,
  unterBalken: 3,
  zeile: 11,
  zeilePolster: 5.5,
  blockAbstand: 14,
  kasten: 9.5,
  einzug: 17,
  rechts: 3,
  groesse: 9,
  kategorieGroesse: 10,
  /** Mehr als diesen Anteil der Zeile bekommt eine Menge nicht — sonst umbricht sie. */
  mengeAnteil: 0.45,
  luecke: 8,
} as const;

export type ListenZeile = { name: string[]; menge: string[]; hoehe: number };
export type ListenBlock = { kategorie: string; fortsetzung: boolean; zeilen: ListenZeile[]; hoehe: number };

function listenZeile(name: string, menge: string, spaltenBreite: number, miss: Messer): ListenZeile {
  const verfuegbar = spaltenBreite - LISTE.einzug - LISTE.rechts;
  const mengeZeilen = menge ? umbrechen(menge, verfuegbar * LISTE.mengeAnteil, LISTE.groesse, "fett", miss) : [];
  const mengeBreite = Math.max(0, ...mengeZeilen.map((z) => miss(z, LISTE.groesse, "fett")));
  const nameZeilen = umbrechen(name, verfuegbar - (mengeBreite > 0 ? mengeBreite + LISTE.luecke : 0), LISTE.groesse, "normal", miss);
  const n = Math.max(1, nameZeilen.length, mengeZeilen.length);
  return { name: nameZeilen, menge: mengeZeilen, hoehe: n * LISTE.zeile + LISTE.zeilePolster };
}

/**
 * Eine Kategorie je Block. Ist eine allein hoeher als eine Spalte, wird sie an
 * einer Zeilengrenze geteilt — der Rest steht mit "(Forts.)" darueber.
 */
export function einkaufslisteBloecke(inhalt: EssplanInhalt, spaltenBreite: number, spaltenHoehe: number, miss: Messer): ListenBlock[] {
  const bloecke: ListenBlock[] = [];
  const kopf = LISTE.balken + LISTE.unterBalken;
  for (const k of inhalt.einkaufsliste) {
    let teil: ListenZeile[] = [];
    let hoehe = kopf;
    let fortsetzung = false;
    for (const a of k.artikel) {
      const z = listenZeile(a.name, a.menge, spaltenBreite, miss);
      if (teil.length > 0 && hoehe + z.hoehe > spaltenHoehe) {
        bloecke.push({ kategorie: k.kategorie, fortsetzung, zeilen: teil, hoehe });
        teil = [];
        hoehe = kopf;
        fortsetzung = true;
      }
      teil.push(z);
      hoehe += z.hoehe;
    }
    if (teil.length > 0) bloecke.push({ kategorie: k.kategorie, fortsetzung, zeilen: teil, hoehe });
  }
  return bloecke;
}

/**
 * Verteilt Bloecke auf Seiten mit je zwei Spalten: der Reihe nach, eine
 * Kategorie nie auseinander. Die LETZTE Seite wird ausgeglichen — wie in der
 * Vorlage stehen links zwei, rechts vier Kategorien, statt dass links alles
 * steht und rechts nichts. Ergebnis: Seiten → Spalten → Blocknummern.
 */
export function verteileSpalten(hoehen: number[], spaltenHoehe: number, abstand: number): number[][][] {
  const summe = (ids: number[]) => ids.reduce((s, id, j) => s + hoehen[id] + (j > 0 ? abstand : 0), 0);
  const seiten: number[][][] = [];
  let seite: number[][] = [[]];
  for (let i = 0; i < hoehen.length; i++) {
    const spalte = seite[seite.length - 1];
    if (spalte.length > 0 && summe([...spalte, i]) > spaltenHoehe) {
      if (seite.length < 2) seite.push([i]);
      else {
        seiten.push(seite);
        seite = [[i]];
      }
      continue;
    }
    spalte.push(i);
  }
  seiten.push(seite);

  const letzte = seiten[seiten.length - 1].flat();
  let beste = seiten[seiten.length - 1];
  let besteMax = Infinity;
  for (let k = 0; k <= letzte.length; k++) {
    const links = letzte.slice(0, k);
    const rechts = letzte.slice(k);
    const hoechste = Math.max(summe(links), summe(rechts));
    if (summe(links) > spaltenHoehe || summe(rechts) > spaltenHoehe) continue;
    // "<=": bei Gleichstand die linke Spalte voller — so liest man.
    if (hoechste <= besteMax) {
      besteMax = hoechste;
      beste = [links, rechts];
    }
  }
  seiten[seiten.length - 1] = beste.filter((s, i) => i === 0 || s.length > 0);
  return seiten;
}

/** Titel im Kopfband: "Einkaufsliste" oder "Einkaufsliste für 3 Personen". */
export function listenTitel(personen: number): string {
  return personen > 1 ? `Einkaufsliste für ${personen} Personen` : "Einkaufsliste";
}

/** Der Hinweis unten — wie in der Vorlage. */
export function listenHinweis(inhalt: EssplanInhalt, personen: number): string {
  const teile = [personen > 1 ? `Mengen für ${personen} Personen hochgerechnet.` : "Mengen für eine Person."];
  if (inhalt.einkaufsliste.some((k) => /vorrat/i.test(k.kategorie))) teile.push("Vorratsartikel nur kaufen, wenn sie fehlen.");
  return `Hinweis: ${teile.join(" ")}`;
}

// ── ESSENSPLAN: ANORDNUNG ───────────────────────────────────────────────────

/** Masse des Essensplans in pt (A4 quer). `s` skaliert die Schrift, falls eine Karte sonst nicht passt. */
export const PLAN = {
  rand: 30,
  titelGrundlinie: 38,
  untertitelGrundlinie: 54,
  rasterOben: 64,
  unten: 28,
  abstand: 10,
  polster: 7,
  kopf: 10.5,
  fokus: 7.5,
  titel: 8.5,
  text: 8,
  fuss: 7.3,
  mahlzeitAbstand: 3.5,
} as const;

export type KartenStil = "kopf" | "fokus" | "titel" | "menge" | "fuss" | "punkt";
/** Eine gesetzte Zeile einer Karte. `vorspann` steht fett davor (nur erste Zeile von "Menge"). */
export type KartenZeile = { stil: KartenStil; text: string; vorspann?: string; groesse: number; hoehe: number; abstandVor: number };
export type Karte = { zeilen: KartenZeile[]; hoehe: number };

const ZEILENFAKTOR = 1.25;

function stilSchnitt(stil: KartenStil): Schnitt {
  return stil === "kopf" || stil === "titel" ? "fett" : "normal";
}

/** Setzt einen Absatz in Kartenzeilen. */
function absatz(
  stil: KartenStil,
  text: string,
  groesse: number,
  breite: number,
  miss: Messer,
  abstandVor: number,
  vorspann?: string,
): KartenZeile[] {
  const vorspannBreite = vorspann ? miss(`${vorspann} `, groesse, "fett") : 0;
  const zeilen = umbrechen(text, breite, groesse, stilSchnitt(stil), miss, breite - vorspannBreite);
  return zeilen.map((t, i) => ({
    stil,
    text: t,
    ...(i === 0 && vorspann ? { vorspann } : {}),
    groesse,
    hoehe: groesse * ZEILENFAKTOR,
    abstandVor: i === 0 ? abstandVor : 0,
  }));
}

function kartenHoehe(zeilen: KartenZeile[], s: number): number {
  return zeilen.reduce((h, z) => h + z.abstandVor + z.hoehe, 0) + 2 * PLAN.polster * s;
}

/** Die Tages-Grundlage, wie der Plan sie gespeichert hat. */
type TagGrund = GespeicherterPlan["grundlage"]["tage"][number];

function tausender(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "'");
}

/** Die Karte eines Tages: Kopf (Datum und Training), Fokus, Mahlzeiten, Energie und Trinken. */
export function tagesKarte(tag: EssplanTag, grund: TagGrund | undefined, personen: number, breite: number, miss: Messer, s = 1): Karte {
  const innen = breite - 2 * PLAN.polster * s;
  const zeilen: KartenZeile[] = [];
  const training = grund?.training ? druckbar(grund.training) : "";
  zeilen.push(...absatz("kopf", `${datumKurz(tag.datum)}${training ? ` – ${training}` : ""}`, PLAN.kopf * s, innen, miss, 0));
  if (tag.fokus) zeilen.push(...absatz("fokus", druckbar(tag.fokus), PLAN.fokus * s, innen, miss, 1 * s));
  for (const m of tag.mahlzeiten) {
    const hinweis = zubereitungHinweis(m);
    const titel = `${MAHLZEIT_NAMEN[m.art]}${m.zeitpunkt ? ` (${druckbar(m.zeitpunkt)})` : ""} – ${druckbar(m.gericht)}${hinweis ? ` (${hinweis})` : ""}`;
    zeilen.push(...absatz("titel", titel, PLAN.titel * s, innen, miss, PLAN.mahlzeitAbstand * s));
    // Bei mehreren Personen die Mengen fuer alle (wie in der Vorlage); fehlen
    // sie, steht ehrlich "pro Person" da statt einer falschen Zahl.
    const fuerAlle = personen > 1 && m.fuerAlle ? druckbar(m.fuerAlle) : "";
    const menge = fuerAlle || druckbar(m.portion);
    if (menge) {
      const vorspann = personen > 1 && !fuerAlle ? "Menge pro Person:" : "Menge:";
      zeilen.push(...absatz("menge", menge, PLAN.text * s, innen, miss, 0, vorspann));
    }
  }
  // Was heute fuer spaeter gekocht wird (Meal Prep, 09.12.2026) — nach den
  // Mahlzeiten, wie in der App und in der Mail.
  const vorkochen = tag.vorkochen ? druckbar(tag.vorkochen) : "";
  if (vorkochen) zeilen.push(...absatz("menge", vorkochen, PLAN.text * s, innen, miss, PLAN.mahlzeitAbstand * s, "Vorkochen:"));
  const liter = grund ? literText(grund.trinkenMinMl, grund.trinkenMaxMl) : null;
  const fuss = [grund?.kcal != null ? `~${tausender(grund.kcal)} kcal` : null, liter ? `trinken ${liter}` : null].filter(
    (x): x is string => Boolean(x),
  );
  if (fuss.length > 0) {
    zeilen.push(...absatz("fuss", `${fuss.join(" · ")}${personen > 1 ? " (für dich)" : ""}`, PLAN.fuss * s, innen, miss, 3 * s));
  }
  return { zeilen, hoehe: kartenHoehe(zeilen, s) };
}

/** Die Tipps des Plans als letzte Karte. */
export function tippsKarte(tipps: string[], breite: number, miss: Messer, s = 1): Karte | null {
  const saubere = tipps.map((t) => druckbar(t)).filter(Boolean);
  if (saubere.length === 0) return null;
  const innen = breite - 2 * PLAN.polster * s;
  const zeilen: KartenZeile[] = [...absatz("kopf", "Tipps", PLAN.kopf * s, innen, miss, 0)];
  for (const t of saubere) zeilen.push(...absatz("punkt", `• ${t}`, PLAN.text * s, innen, miss, 3 * s));
  return { zeilen, hoehe: kartenHoehe(zeilen, s) };
}

export type PlanAnordnung = {
  /** Karten je Reihe. */
  k: number;
  /** Schriftfaktor (1 = wie oben). */
  s: number;
  breite: number;
  karten: Karte[];
  /** Seiten → Reihen → Kartennummern. */
  seiten: number[][][];
};

/**
 * Wie viele Karten nebeneinander? Die Vorlage hatte drei bzw. zwei, weil
 * jede Karte Rezepte trug. Ohne Rezepte passt die Woche meist auf EINE
 * Seite zu vier Spalten (sieben Tage und die Tipps) — die Seite fuer den
 * Kuehlschrank. Gewaehlt wird die Anordnung mit den wenigsten Seiten, bei
 * Gleichstand die breitere. Passt selbst zu zweit eine Karte nicht auf eine
 * Seite, wird die Schrift in Schritten kleiner (bis 72 %).
 */
export function ordneKarten(
  baue: (breite: number, s: number) => Karte[],
  seitenBreite: number,
  inhaltHoehe: number,
): PlanAnordnung {
  for (const s of [1, 0.92, 0.85, 0.78, 0.72]) {
    let beste: PlanAnordnung | null = null;
    for (const k of [4, 3, 2]) {
      const breite = (seitenBreite - 2 * PLAN.rand - (k - 1) * PLAN.abstand) / k;
      const karten = baue(breite, s);
      if (karten.some((c) => c.hoehe > inhaltHoehe)) continue;
      const reihen: number[][] = [];
      for (let i = 0; i < karten.length; i += k) reihen.push(karten.slice(i, i + k).map((_, j) => i + j));
      const seiten: number[][][] = [];
      let seite: number[][] = [];
      let belegt = 0;
      for (const reihe of reihen) {
        const h = Math.max(...reihe.map((i) => karten[i].hoehe));
        const noetig = (seite.length > 0 ? PLAN.abstand : 0) + h;
        if (seite.length > 0 && belegt + noetig > inhaltHoehe) {
          seiten.push(seite);
          seite = [];
          belegt = 0;
        }
        belegt += seite.length > 0 ? PLAN.abstand + h : h;
        seite.push(reihe);
      }
      if (seite.length > 0) seiten.push(seite);
      if (!beste || seiten.length <= beste.seiten.length) beste = { k, s, breite, karten, seiten };
    }
    if (beste) return beste;
  }
  // Nicht erreichbar mit den Laengengrenzen aus leseEntwurf — und falls doch,
  // lieber zu eng als gar keine Datei.
  const breite = (seitenBreite - 2 * PLAN.rand - PLAN.abstand) / 2;
  const karten = baue(breite, 0.72);
  return { k: 2, s: 0.72, breite, karten, seiten: karten.map((_, i) => [[i]]) };
}

export function planTitel(start: string, personen: number): string {
  return personen > 1 ? `Essensplan für ${personen} Personen · ${zeitraumKurz(start)}` : `Essensplan ${zeitraumKurz(start)}`;
}

/** `quellen` aus der Grundlage: Energie und Mengen sind auch aus Garmins Messwerten gerechnet, und jede Seite sagt das (lib/garminNennung.ts). */
export function planUntertitel(proteinZielG: number | null, personen: number, quellen?: Quellen): string {
  const garmin = ausGarminDaten(vereineQuellen(EIGENE_ANGABEN, quellen ?? KEINE_QUELLEN));
  return [
    "Abgestimmt auf dein Training.",
    personen > 1 ? `Mengen für ${personen} Personen.` : null,
    proteinZielG != null ? `Proteinziel ${proteinZielG} g pro Tag${personen > 1 ? " (für dich)" : ""}.` : null,
    garmin ? `Gerechnet ${druckbar(garmin)}.` : null,
  ]
    .filter(Boolean)
    .join(" ");
}

// ── ZEICHNEN ────────────────────────────────────────────────────────────────

function farbe(hex: string): RGB {
  const n = parseInt(hex.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

/** Die Farben der App (app/globals.css, helles Schema). */
const F = {
  rot: farbe("#d92b20"), // --brand-fill
  rotDunkel: farbe("#bf241a"), // --brand-fill-hover
  // Auf der Toenung steht Tinte, NICHT Rot: Signalrot auf #FBE4E1 hat nur 4.0:1 (globals.css).
  toenung: farbe("#fbe4e1"), // --brand-tint
  tinte: farbe("#1c1414"), // --ink
  tinteWeich: farbe("#3b3132"), // --ink-soft
  gedaempft: farbe("#62585a"), // --muted
  blass: farbe("#756a6c"), // --faint
  haar: farbe("#e8dedc"), // --hairline
  flaeche: farbe("#faf7f6"), // --background
  weiss: rgb(1, 1, 1),
};

type Schriften = { normal: PDFFont; fett: PDFFont };

function messerFuer(f: Schriften): Messer {
  return (text, groesse, schnitt) => (schnitt === "fett" ? f.fett : f.normal).widthOfTextAtSize(text, groesse);
}

/** Ein Rechteck mit runden Ecken; (x, yOben) ist die linke obere Ecke. */
function abgerundet(page: PDFPage, x: number, yOben: number, w: number, h: number, r: number, fuellung: RGB): void {
  const pfad = `M ${r} 0 H ${w - r} Q ${w} 0 ${w} ${r} V ${h - r} Q ${w} ${h} ${w - r} ${h} H ${r} Q 0 ${h} 0 ${h - r} V ${r} Q 0 0 ${r} 0 Z`;
  page.drawSvgPath(pfad, { x, y: yOben, color: fuellung, borderWidth: 0 });
}

function seitenzahl(page: PDFPage, f: Schriften, nummer: number, von: number, breite: number, y: number): void {
  if (von < 2) return;
  const t = `Seite ${nummer} von ${von}`;
  page.drawText(t, { x: breite - 30 - f.normal.widthOfTextAtSize(t, 7.5), y, size: 7.5, font: f.normal, color: F.blass });
}

function zeichneEinkaufsliste(doc: PDFDocument, f: Schriften, plan: GespeicherterPlan, personen: number): void {
  const miss = messerFuer(f);
  const [W, H] = A4_HOCH;
  const spaltenBreite = (W - 2 * LISTE.rand - LISTE.spaltenAbstand) / 2;
  const oben = H - LISTE.kopf - LISTE.abstandOben;
  const spaltenHoehe = oben - LISTE.fussRaum;
  const inhalt: EssplanInhalt = {
    ...plan.inhalt,
    einkaufsliste: plan.inhalt.einkaufsliste
      .map((k) => ({
        kategorie: druckbar(k.kategorie) || "Übriges",
        artikel: k.artikel.map((a) => ({ name: druckbar(a.name), menge: druckbar(a.menge) })).filter((a) => a.name),
      }))
      .filter((k) => k.artikel.length > 0),
  };
  const bloecke = einkaufslisteBloecke(inhalt, spaltenBreite, spaltenHoehe, miss);
  const seiten = bloecke.length > 0 ? verteileSpalten(bloecke.map((b) => b.hoehe), spaltenHoehe, LISTE.blockAbstand) : [[[]]];
  const titel = listenTitel(personen);
  const rechts = `Wochenplan ${zeitraumKurz(plan.start)}`;
  const hinweis = listenHinweis(inhalt, personen);

  seiten.forEach((spalten, nr) => {
    const page = doc.addPage(A4_HOCH);
    page.drawRectangle({ x: 0, y: H - LISTE.kopf, width: W, height: LISTE.kopf, color: F.rot });
    page.drawText(titel, { x: LISTE.rand, y: H - LISTE.kopf / 2 - 6.5, size: 18, font: f.fett, color: F.weiss });
    page.drawText(rechts, {
      x: W - LISTE.rand - f.normal.widthOfTextAtSize(rechts, 9.5),
      y: H - LISTE.kopf / 2 - 3.4,
      size: 9.5,
      font: f.normal,
      color: F.weiss,
    });
    if (bloecke.length === 0) {
      page.drawText("Die Einkaufsliste ist leer.", { x: LISTE.rand, y: oben - 12, size: 10, font: f.normal, color: F.gedaempft });
    }
    spalten.forEach((ids, sp) => {
      const x = LISTE.rand + sp * (spaltenBreite + LISTE.spaltenAbstand);
      let y = oben;
      ids.forEach((id, j) => {
        if (j > 0) y -= LISTE.blockAbstand;
        const b = bloecke[id];
        abgerundet(page, x, y, spaltenBreite, LISTE.balken, 3, F.toenung);
        page.drawText(b.fortsetzung ? `${b.kategorie} (Forts.)` : b.kategorie, {
          x: x + 7,
          y: y - LISTE.balken + 3.9,
          size: LISTE.kategorieGroesse,
          font: f.fett,
          color: F.tinte,
        });
        y -= LISTE.balken + LISTE.unterBalken;
        for (const z of b.zeilen) {
          const grund = y - 9.5;
          page.drawRectangle({ x: x + 2, y: grund - 1.5, width: LISTE.kasten, height: LISTE.kasten, borderColor: F.tinteWeich, borderWidth: 0.8 });
          z.name.forEach((t, i) =>
            page.drawText(t, { x: x + LISTE.einzug, y: grund - i * LISTE.zeile, size: LISTE.groesse, font: f.normal, color: F.tinte }),
          );
          z.menge.forEach((t, i) =>
            page.drawText(t, {
              x: x + spaltenBreite - LISTE.rechts - f.fett.widthOfTextAtSize(t, LISTE.groesse),
              y: grund - i * LISTE.zeile,
              size: LISTE.groesse,
              font: f.fett,
              color: F.tinte,
            }),
          );
          const unten = y - z.hoehe + 1.5;
          page.drawLine({ start: { x: x + LISTE.einzug, y: unten }, end: { x: x + spaltenBreite - LISTE.rechts, y: unten }, thickness: 0.6, color: F.haar });
          y -= z.hoehe;
        }
      });
    });
    if (nr === seiten.length - 1) {
      page.drawText(hinweis, { x: (W - f.normal.widthOfTextAtSize(hinweis, 8)) / 2, y: 28, size: 8, font: f.normal, color: F.blass });
    }
    seitenzahl(page, f, nr + 1, seiten.length, W, 14);
  });
}

function zeichneEssensplan(doc: PDFDocument, f: Schriften, plan: GespeicherterPlan, personen: number): void {
  const miss = messerFuer(f);
  const [W, H] = A4_QUER;
  const inhaltHoehe = H - PLAN.rasterOben - PLAN.unten;
  const baue = (breite: number, s: number): Karte[] => {
    const karten = plan.inhalt.tage.map((tag) =>
      tagesKarte(tag, plan.grundlage.tage.find((x) => x.datum === tag.datum), personen, breite, miss, s),
    );
    const tipps = tippsKarte(plan.inhalt.tipps, breite, miss, s);
    return tipps ? [...karten, tipps] : karten;
  };
  const a = ordneKarten(baue, W, inhaltHoehe);
  const titel = planTitel(plan.start, personen);
  // Zwei lange Geraetenamen koennen breiter sein als die Seite: dann ohne
  // Modell, statt am Rand abgeschnitten.
  const mitQuellen = (q?: Quellen) => planUntertitel(plan.grundlage.proteinZielG, personen, q);
  const mitModell = mitQuellen(plan.grundlage.quellen);
  const untertitel = miss(mitModell, 8, "normal") <= W - 2 * PLAN.rand ? mitModell : mitQuellen({ garmin: [GARMIN], andere: true });

  const farbeVon: Record<KartenStil, RGB> = {
    kopf: F.rotDunkel,
    fokus: F.gedaempft,
    titel: F.tinte,
    menge: F.tinteWeich,
    fuss: F.gedaempft,
    punkt: F.tinteWeich,
  };

  a.seiten.forEach((reihen, nr) => {
    const page = doc.addPage(A4_QUER);
    page.drawText(titel, { x: (W - f.fett.widthOfTextAtSize(titel, 16)) / 2, y: H - PLAN.titelGrundlinie, size: 16, font: f.fett, color: F.tinte });
    page.drawText(untertitel, { x: PLAN.rand, y: H - PLAN.untertitelGrundlinie, size: 8, font: f.normal, color: F.gedaempft });
    let y = H - PLAN.rasterOben;
    reihen.forEach((reihe, r) => {
      if (r > 0) y -= PLAN.abstand;
      const h = Math.max(...reihe.map((i) => a.karten[i].hoehe));
      reihe.forEach((i, sp) => {
        const x = PLAN.rand + sp * (a.breite + PLAN.abstand);
        page.drawRectangle({ x, y: y - h, width: a.breite, height: h, color: F.flaeche, borderColor: F.haar, borderWidth: 0.8 });
        let zy = y - PLAN.polster * a.s;
        for (const z of a.karten[i].zeilen) {
          zy -= z.abstandVor;
          const grund = zy - z.hoehe * 0.78;
          let zx = x + PLAN.polster * a.s;
          if (z.vorspann) {
            page.drawText(z.vorspann, { x: zx, y: grund, size: z.groesse, font: f.fett, color: F.tinte });
            zx += f.fett.widthOfTextAtSize(`${z.vorspann} `, z.groesse);
          }
          page.drawText(z.text, { x: zx, y: grund, size: z.groesse, font: stilSchnitt(z.stil) === "fett" ? f.fett : f.normal, color: farbeVon[z.stil] });
          zy -= z.hoehe;
        }
      });
      y -= h;
    });
    seitenzahl(page, f, nr + 1, a.seiten.length, W, 14);
  });
}

/**
 * Die Datei zu einem gespeicherten Plan. Wirft nur, wenn pdf-lib selbst
 * scheitert — jedes Zeichen ist vorher durch druckbar() gegangen.
 */
export async function baueEssplanPdf(art: PdfArt, plan: GespeicherterPlan): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const f: Schriften = { normal: await doc.embedFont(StandardFonts.Helvetica), fett: await doc.embedFont(StandardFonts.HelveticaBold) };
  const personen = planPersonen(plan.grundlage);
  doc.setTitle(druckbar(`${PDF_NAMEN[art]} ${zeitraumKurz(plan.start)}`));
  doc.setAuthor("sniixx");
  doc.setCreator("sniixx");
  doc.setProducer("sniixx");
  doc.setSubject("Wochen-Essplan");
  doc.setLanguage("de-CH");
  if (art === "einkaufsliste") zeichneEinkaufsliste(doc, f, plan, personen);
  else zeichneEssensplan(doc, f, plan, personen);
  return doc.save();
}
