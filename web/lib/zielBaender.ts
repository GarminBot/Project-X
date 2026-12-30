// Zielwerte fuer Intervalle rechnet der Code, relativ zum letzten Testwert (Fynns Delta vom
// 14.11.2026, "Zielwerte werden berechnet"; die Nummer kommt mit dem Register).
//
// Anlass aus seinen Gegenproben: bei einem Rad-Konto standen fuer Bossi-Intervalle eine Grundlast
// von 265–275 W und Surges von 300–320 W bei einer FTP von 223 W, im Mittel rund 125 % der FTP
// ueber 5×5 Minuten statt im VO2max-Band. Bei einem Laeufer beruehrten sich das Schwellen- und das
// VO2max-Band bei 4:05/km. Das Modell rechnete die Zielwerte selbst.
//
//   Rad      Anteile der FTP: Grundlage 56–75 % (Coggan Z2), Sub-Schwelle 88–95 %, Schwelle 95–102 %,
//            Ueber-Schwelle 103–108 %, VO2max-Langintervalle (3–5 Min, mittlere Leistung) 108–120 %,
//            Kurzintervalle 30/15 und 40/20 (Arbeitsphase) 120–140 %. Bossi: das Mittel im
//            VO2max-Band, die Grundlast darunter (107–112 %), die Surges darueber (130–135 %).
//   Laufen   Anteile der Schwellenpace in Sekunden je km (mehr heisst langsamer): Grundlage
//            1.14–1.29 (Pace-Zone 2, lib/uhr/zielUmrechnung.ts), Sub-Schwelle 105–110 %, Schwelle
//            99–103 %, VO2max-Intervalle 93–97 %.
//
// Die Baender zweier Reizarten ueberlappen nie: wo das Delta zwei Grenzen gleich setzt (95 %, 108 %,
// 120 %), beginnt die hoehere Reizart einen Watt darueber. Ein Wert ausserhalb seines Bands wird
// nicht ausgegeben: die Pruefung meldet ihn, und der Coach sagt «Test fällig, Zonen prüfen».
//
// Reine Rechnung (Satzteile lesen wie lib/testOhneZiel.ts, aber eigenstaendig: dort geht es um den
// Test, hier um die Zahl im Training).

import type { Geraet, PerformanceSettings } from "@/db/schema";
import { geraetImText, geraetText, schwelleAmGeraet } from "./messbar";
import { PACE_FAKTOR } from "./uhr/zielUmrechnung";
import { familieDerPlanzeile } from "./wochenvertrag";
import { istLeistungstest } from "./testOhneZiel";
import { istErsatzTitel } from "./ersatzTitel";
import { istMxEinheit } from "./mx";
import { sportFamilie, watchSportHinweis, type SportFamilie } from "./sportFamilie";
import { messgroessenFuer, reihenfolgeText } from "./sportProfil";

export type ReizBand = "grundlage" | "subschwelle" | "schwelle" | "ueberschwelle" | "vo2max" | "kurzintervall";

/** Die Reihenfolge, in der die Baender aufsteigen — fuer den Abstand zwischen ihnen. */
const REIHE: readonly ReizBand[] = ["grundlage", "subschwelle", "schwelle", "ueberschwelle", "vo2max", "kurzintervall"];

export const RAD_ANTEILE: Record<ReizBand, readonly [number, number]> = {
  grundlage: [0.56, 0.75],
  subschwelle: [0.88, 0.95],
  schwelle: [0.95, 1.02],
  ueberschwelle: [1.03, 1.08],
  vo2max: [1.08, 1.2],
  kurzintervall: [1.2, 1.4],
};

/** Bossi: das Mittel liegt im VO2max-Band, die Grundlast darunter, die Surges darueber. */
export const BOSSI_ANTEILE = { grundlast: [1.07, 1.12], surges: [1.3, 1.35] } as const;

/** Laufen: Vielfache der Schwellenpace (Sekunden je km). Kein Ueber-Schwellen- und kein Kurzband. */
export const LAUF_ANTEILE: Partial<Record<ReizBand, readonly [number, number]>> = {
  grundlage: [PACE_FAKTOR.z2, PACE_FAKTOR.z1],
  subschwelle: [1.05, 1.1],
  schwelle: [0.99, 1.03],
  vo2max: [0.93, 0.97],
};

/** Spielraum um ein Band: das Modell rundet auf 5 W oder 5 s, und das soll keinen Befund geben. */
export const TOLERANZ = 0.01;

export type Band = { von: number; bis: number };

export type RadBaender = { ftp: number; baender: Record<ReizBand, Band>; bossi: { grundlast: Band; surges: Band } };

export type Zielbaender = {
  rad: RadBaender | null;
  /** Geraete, die mehr oder weniger zeigen als sein Leistungsmesser (lib/messbar.ts): eigene Baender. */
  radGeraete?: { geraet: Geraet; baender: RadBaender }[];
  /** Sekunden je km, `von` die schnellere Grenze. */
  lauf: { schwelleSek: number; baender: Partial<Record<ReizBand, Band>> } | null;
  /**
   * Warum es in einer Sportart KEINE Zahlen gibt, obwohl eine Schwelle da ist (23.12.2026): die
   * Schwelle ist in Klaerung (lib/schwellenPruefung.ts), oder der Athlet sieht die Groesse gar nicht
   * (kein Leistungsmesser, lib/messbar.ts). Dann ist jede Watt- oder Pace-Vorgabe ein Verstoss.
   */
  ohne?: { rad?: string; lauf?: string };
};

const NAME: Record<ReizBand, string> = {
  grundlage: "Grundlage",
  subschwelle: "Sub-Schwelle/Sweet Spot",
  schwelle: "Schwelle",
  ueberschwelle: "Über-Schwelle",
  vo2max: "VO2max (3–5 Min, mittlere Leistung)",
  kurzintervall: "Kurzintervalle 30/15, 40/20 (Arbeitsphase)",
};

/** Die Baender aus den Schwellen — oder null je Sportart, wenn ihr Testwert fehlt oder sie gesperrt ist (`ohne`). */
export function zielbaenderAus(s: PerformanceSettings | null | undefined, ohne: { rad?: string; lauf?: string } = {}): Zielbaender {
  const ftp = !ohne.rad && typeof s?.ftpWatts === "number" && s.ftpWatts > 0 ? s.ftpWatts : null;
  const pace = !ohne.lauf && typeof s?.thresholdPaceMinPerKm === "number" && s.thresholdPaceMinPerKm > 0 ? s.thresholdPaceMinPerKm : null;
  const rad = ftp ? radBaender(ftp) : null;
  const radGeraete = ftp
    ? (s?.geraete ?? []).filter((g) => g.sport === "rad" && g.versatzProzent).map((g) => ({ geraet: g, baender: radBaender(schwelleAmGeraet(ftp, g)) }))
    : [];
  let lauf: Zielbaender["lauf"] = null;
  if (pace) {
    const schwelleSek = Math.round(pace * 60);
    const baender: Partial<Record<ReizBand, Band>> = {};
    for (const art of REIHE) {
      const a = LAUF_ANTEILE[art];
      if (a) baender[art] = { von: Math.round(schwelleSek * a[0]), bis: Math.round(schwelleSek * a[1]) };
    }
    lauf = { schwelleSek, baender };
  }
  return { rad, lauf, ...(radGeraete.length > 0 ? { radGeraete } : {}), ...(ohne.rad || ohne.lauf ? { ohne } : {}) };
}

function radBaender(ftp: number): RadBaender {
  const baender = {} as Record<ReizBand, Band>;
  let vorher: Band | null = null;
  for (const art of REIHE) {
    const [lo, hi] = RAD_ANTEILE[art];
    let von = Math.round(ftp * lo);
    const bis = Math.round(ftp * hi);
    if (vorher && von <= vorher.bis) von = vorher.bis + 1;
    baender[art] = { von, bis };
    vorher = baender[art];
  }
  const b = (a: readonly [number, number]): Band => ({ von: Math.round(ftp * a[0]), bis: Math.round(ftp * a[1]) });
  return { ftp, baender, bossi: { grundlast: b(BOSSI_ANTEILE.grundlast), surges: b(BOSSI_ANTEILE.surges) } };
}

export function paceText(sek: number): string {
  const s = Math.round(sek);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
const wattBand = (b: Band) => `${b.von}–${b.bis} W`;
const paceBand = (b: Band) => `${paceText(b.von)}–${paceText(b.bis)}/km`;

/**
 * Der Block im Kontext, unter den Leistungsschwellen: die Zahlen, die der Coach in Einheiten
 * schreiben darf. Leer, wenn kein Testwert da ist.
 */
export function zielbaenderBlock(b: Zielbaender): string {
  const zeilen: string[] = [];
  if (b.rad) {
    const r = b.rad;
    zeilen.push(
      `Rad (FTP ${r.ftp} W): ` +
        REIHE.map((art) => `${NAME[art]} ${wattBand(r.baender[art])}`).join(" · ") +
        ` · Bossi: Grundlast ${wattBand(r.bossi.grundlast)}, Surges ${wattBand(r.bossi.surges)} (das Mittel im VO2max-Band).`,
    );
  }
  for (const { geraet, baender } of b.radGeraete ?? []) {
    zeilen.push(
      `${geraetText(geraet)} → dort gilt ${baender.ftp} W als Schwelle: ` +
        REIHE.map((art) => `${NAME[art]} ${wattBand(baender.baender[art])}`).join(" · ") +
        `. Nenn das Gerät im Titel oder am Anfang der Beschreibung, wenn du diese Zahlen nimmst. Seine FTP bleibt ${b.rad?.ftp} W.`,
    );
  }
  if (b.lauf) {
    const l = b.lauf;
    zeilen.push(
      `Laufen (Schwelle ${paceText(l.schwelleSek)}/km): ` +
        REIHE.filter((art) => l.baender[art]).map((art) => `${NAME[art]} ${paceBand(l.baender[art]!)}`).join(" · ") +
        ".",
    );
  }
  const gesperrt = ohneZeilen(b);
  if (zeilen.length === 0) return gesperrt.length > 0 ? `## Zielbänder\n${gesperrt.join("\n")}` : "";
  zeilen.push(...gesperrt);
  return (
    `## Zielbänder (gerechnet aus dem letzten Test)\n${zeilen.join("\n")}\n` +
    `Zielwerte in Einheiten (Watt beim Rad, Pace beim Laufen) NUR aus diesen Bändern, je Reizart ihr Band — rechne keine eigenen. ` +
    `Passt keines (der Test ist alt, die Werte wirken falsch), nenn keine Zahl und sag «Test fällig, Zonen prüfen». Die Bänder zweier Reizarten überlappen nicht.`
  );
}

/** Womit vorgegeben wird, wenn die erste Messgroesse fehlt: die naechsten aus dem Sportprofil. */
const ersatzVorgabe = (d: "rad" | "lauf"): string =>
  reihenfolgeText(d === "rad" ? messgroessenFuer("radsport", "rad", ["watt"]) : messgroessenFuer("laufsport", "lauf", ["tempo"]));

/** Je gesperrter Sportart eine Zeile: keine Zahl, und wonach die Vorgabe stattdessen geht. */
function ohneZeilen(b: Zielbaender): string[] {
  const out: string[] = [];
  if (b.ohne?.rad) out.push(`Rad: KEINE Watt und keine % FTP (${b.ohne.rad}). Vorgaben als ${ersatzVorgabe("rad")}.`);
  if (b.ohne?.lauf) out.push(`Laufen: KEINE Pace (${b.ohne.lauf}). Vorgaben als ${ersatzVorgabe("lauf")}.`);
  return out;
}

/** Der Auftrag am Kontextende des Neuaufbaus — kurz, die Zahlen stehen im Block. */
export function zielwertAuftrag(b: Zielbaender): string {
  const gesperrt = ohneZeilen(b);
  if (!b.rad && !b.lauf) return gesperrt.length > 0 ? `\n\nZIELWERTE (gerechnet): ${gesperrt.join(" ")} Eine Zahl daraus zählt als Verstoss.` : "";
  return (
    (gesperrt.length > 0 ? `\n\nOHNE ZAHL: ${gesperrt.join(" ")}` : "") +
    `\n\nZIELWERTE (gerechnet): Watt- und Pace-Vorgaben harter Einheiten und der Grundlage stammen aus «## Zielbänder», je Reizart ihr Band. ` +
    `Bossi: Grundlast und Surges aus ihren Bändern, das Mittel im VO2max-Band. Eine Zahl ausserhalb ihres Bands zählt als Verstoss.`
  );
}

// ── PRUEFEN: welche Zahl steht wo ───────────────────────────────────────────

type Ziel = { art: ReizBand } | { bossi: "grundlast" | "surges" };

const NEBENTEIL = /(ein(?:roll|lauf|fahr)|aus(?:roll|lauf|fahr)|aufw[aä]rm|warm-?up|cool-?down|pause|erholung|locker|trab|zwischen)/i;
/** Davon, was selbst ein Tempo hat: in «4×8 Min, Pause 90 s (4:05/km)» meint die Klammer die Arbeit. */
const NEBENTEIL_MIT_TEMPO = /(ein(?:roll|lauf|fahr)|aus(?:roll|lauf|fahr)|aufw[aä]rm|warm-?up|cool-?down|locker|trab)/i;
const OHNE_BAND = /(sprint|antritt|anaerob|attacke|steigerung|strides|neuromusk|wettkampftempo|renntempo|zieltempo|rennsimulation|marathontempo|halbmarathon|10-?km-?(?:pace|tempo)|5-?km-?(?:pace|tempo))/i;
/** Ein Satzteil einer lockeren Einheit, der einen Block knapp unter der Schwelle nennt. */
const SUB_IM_LOCKEREN = /sweet\s*-?\s*spot|sub-?\s*schwell|knapp\s+unter\s+(?:der\s+)?schwelle/i;

/**
 * Welche Reizarten ein Text nennt — alle, nicht nur die erste: eine Zeile «Schwelle 3×10 Min,
 * am Samstag VO2max» meint beide, und eine Zahl passt dann zu einem der beiden Baender. Das Wort
 * «Schwelle» in «über der Schwelle» oder «Sub-Schwelle» zaehlt nicht als die Schwelle selbst.
 */
function zieleIm(text: string, bossiZeile = false): Ziel[] {
  const t = text.toLowerCase();
  const out: Ziel[] = [];
  // Grundlast und Surges einer Bossi-Einheit haben ihre eigenen Baender: nennt der Text sie,
  // gilt nur deren Band — sonst ginge eine zu hohe Grundlast im VO2max-Band durch. Nur in einer
  // Bossi-Einheit: «keine Spitzen» oder «Grundlast» in einer anderen Zeile meinen etwas anderes
  // (Produktionsprobe 17.11.2026: Mikrointervalle wurden gegen das Surge-Band geprueft).
  if (bossiZeile && /grundlast/.test(t)) out.push({ bossi: "grundlast" });
  if (bossiZeile && /surge/.test(t)) out.push({ bossi: "surges" });
  if (out.length > 0) return out;
  if (/over-?\s*unders?|over\s*\/\s*under|über-?\s*unter/.test(t)) out.push({ art: "schwelle" }, { art: "ueberschwelle" });
  if (/mikrointervall|micro-?burst/.test(t)) out.push({ art: "ueberschwelle" }, { art: "kurzintervall" });
  if (/(?:^|[^\d])(?:30\s*\/\s*15|40\s*\/\s*20|30\s*\/\s*30|15\s*\/\s*15)(?!\d)|kurzintervall|r(?:ø|o|oe)nnestad/.test(t)) out.push({ art: "kurzintervall" });
  if (/bossi|vo2|hit-?intervall|(?:^|[^\d])[3-6]\s*[x×]\s*[3-5]\s*min/.test(t)) out.push({ art: "vo2max" });
  const ueber = /(?:über|ueber)\s*(?:der\s*)?schwelle|(?:über|ueber)-?schwell|supra/;
  const unter = /sweet\s*-?\s*spot|sub-?\s*schwell|unter\s*(?:der\s*)?schwelle/;
  if (ueber.test(t)) out.push({ art: "ueberschwelle" });
  if (unter.test(t)) out.push({ art: "subschwelle" });
  const ohneNachbarn = t.replace(new RegExp(ueber.source, "g"), " ").replace(new RegExp(unter.source, "g"), " ");
  if (/schwelle|threshold|ftp-?intervall|cruise|tempodauer|double-?threshold/.test(ohneNachbarn)) out.push({ art: "schwelle" });
  if (/grundlage|z(?:one)?\s*2(?!\d)|lit(?![a-zäöü])/.test(t)) out.push({ art: "grundlage" });
  // Je Reizart einmal: «Über-Schwellen-Mikrointervalle» nennt die Ueber-Schwelle zweimal.
  return out.filter((x, i) => out.findIndex((y) => ("art" in x && "art" in y ? x.art === y.art : !("art" in x) && !("art" in y) && x.bossi === y.bossi)) === i);
}

/** Ohne Wort im Text: was der Session-Typ zulaesst. */
function zieleDesTyps(sessionTyp: string | null | undefined): Ziel[] | null {
  if (sessionTyp === "schwelle") return [{ art: "subschwelle" }, { art: "schwelle" }, { art: "ueberschwelle" }];
  if (sessionTyp === "hit") return [{ art: "ueberschwelle" }, { art: "vo2max" }, { art: "kurzintervall" }];
  if (sessionTyp === "z1z2") return [{ art: "grundlage" }];
  return null;
}

/** `kopf`: wovon der Teil handelt, wenn er es selbst nicht sagt. */
type Satzteil = { text: string; kopf: string };

/** Ein blosser Zielwert: «6:45–7:05/km», «bei 180 W». Mit Dauer oder Wiederholung ist es ein eigener Block. */
const NUR_ZIEL = /^(?:(?:bei|ca|rund|etwa|mit|auf|bis|unter|über|max|w|watt|km|pro|bpm|puls|ftp|der|deiner|von)(?![a-zäöüß])|[\d\s:./%–-])+$/i;
/** «ca.» und «max.» beenden keinen Satz, der Titel «Rad VO2max.» schon. */
const TRENNER = /([;()]|,(?!\d)|\s[—–]\s|(?<!(?<![a-zäöüß\d])(?:ca|max|inkl|evtl|bzw|ggf))\.\s|\n)/i;

/**
 * Satzteile: an Komma, Strichpunkt, Klammer, Gedankenstrich und Satzende — der Doppelpunkt bleibt
 * beim Etikett. Eine Klammer und eine nackte Zahl gehoeren zum Teil davor (27.12.2026): in «10 Min
 * locker einlaufen (6:45–7:05/km, kurze Schritte)» galt das Tempo sonst als das der Schwelle.
 */
function satzteile(text: string): Satzteil[] {
  const out: Satzteil[] = [];
  /** Wovon die offenen Klammern handeln, die innerste zuletzt. */
  let klammern: string[] = [];
  let davor = "";
  for (const stueck of text.split(TRENNER)) {
    const t = stueck.trim();
    if (t === "(") klammern.push(davor);
    else if (t === ")") davor = klammern.pop() ?? davor;
    else if (t === "." || stueck === "\n") {
      davor = "";
      klammern = [];
    } else if (t && !/^[;,—–]$/.test(t)) {
      const kopf = klammern.at(-1) ?? (NUR_ZIEL.test(t) ? davor : "");
      out.push({ text: t, kopf });
      // Ohne das Etikett der Einheit: in «Bossi-Variation: 10 Min einlaufen (…)» geht es ums Einlaufen.
      if (!kopf) davor = t.split(/:\s/).at(-1)!;
    }
  }
  return out;
}

type Wert = { von: number; bis: number; roh: string };

const WATT = /(\d{2,4})(?:\s*(?:[–-]|bis)\s*(\d{2,4}))?\s*(?:W|Watt)(?![a-zA-ZäöüÄÖÜ/])/g;
const PROZENT_FTP = /(\d{2,3})(?:\s*(?:[–-]|bis)\s*(\d{2,3}))?\s*%\s*(?:der\s+|deiner\s+|von\s+(?:der\s+)?)?FTP/gi;
const PACE = /(\d{1,2}):(\d{2})(?:\s*(?:[–-]|bis)\s*(\d{1,2}):(\d{2}))?\s*(?:min\s*)?(?:\/\s*km|pro\s+km)/gi;

function wattWerte(teil: string, ftp: number): Wert[] {
  const out: Wert[] = [];
  for (const m of teil.matchAll(WATT)) {
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    out.push({ von: Math.min(a, b), bis: Math.max(a, b), roh: m[0].trim() });
  }
  for (const m of teil.matchAll(PROZENT_FTP)) {
    const a = (Number(m[1]) / 100) * ftp;
    const b = m[2] ? (Number(m[2]) / 100) * ftp : a;
    out.push({ von: Math.min(a, b), bis: Math.max(a, b), roh: m[0].trim() });
  }
  return out;
}

function paceWerte(teil: string): Wert[] {
  const out: Wert[] = [];
  for (const m of teil.matchAll(PACE)) {
    const a = Number(m[1]) * 60 + Number(m[2]);
    const b = m[3] ? Number(m[3]) * 60 + Number(m[4]) : a;
    out.push({ von: Math.min(a, b), bis: Math.max(a, b), roh: m[0].trim() });
  }
  return out;
}

/**
 * Liegt der Wert in einem der Baender? Aneinander grenzende Baender (Schwelle und Ueber-Schwelle
 * bei Over-Unders) gelten als eines, damit ein Bereich ueber beide passt; zwischen zwei Baendern
 * mit Luecke (Grundlage und Schwelle) passt nichts. Die Grundlage hat nur ihre harte Seite: beim
 * Rad die obere Grenze, beim Laufen die schnelle (kleinere Zahl ist schneller).
 */
function passt(w: Wert, baender: readonly Band[], spiel: number, o: { nurGrundlage: boolean; lauf: boolean }): boolean {
  if (o.nurGrundlage) {
    const g = baender[0];
    return o.lauf ? w.von >= g.von - spiel : w.bis <= g.bis + spiel;
  }
  // Beim Rad liegt zwischen Schwelle (bis 102 %) und Ueber-Schwelle (ab 103 %) ein Prozent: das ist
  // die ganzzahlige Grenze des Deltas, keine Luecke — Over-Unders laufen darueber. Beim Laufen sind
  // die Luecken (97/99, 103/105 %) Absicht: dort beruehren sich zwei Reizarten nie.
  const luecke = o.lauf ? 1 : 1 + Math.round(spiel);
  const sortiert = [...baender].sort((a, b) => a.von - b.von);
  const zusammen: Band[] = [];
  for (const b of sortiert) {
    const letztes = zusammen[zusammen.length - 1];
    if (letztes && b.von <= letztes.bis + luecke) letztes.bis = Math.max(letztes.bis, b.bis);
    else zusammen.push({ ...b });
  }
  return zusammen.some((b) => w.von >= b.von - spiel && w.bis <= b.bis + spiel);
}

export type ZielwertZeile = { date: string; title: string; detail?: string | null; sessionTyp?: string | null; watchSport?: string | null };
export type ZielwertBefund = { datum: string; text: string; athletenText: string };

const kurzDatum = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

/**
 * Die Zielwerte der Planzeilen ab `ab` gegen ihre Baender. Gelesen wird je Satzteil: Einlaufen,
 * Pausen und Auslaufen sind kein Zielwert, Sprints und Wettkampftempo haben kein Band. Ein
 * Satzteil ohne Reizwort gilt als das, was die Zeile nennt, sonst als das, was ihr Typ zulaesst.
 * Die Grundlage hat nur eine Obergrenze: langsamer als die Zone ist nie zu hart.
 */
export function zielwertBefunde(
  zeilen: readonly ZielwertZeile[],
  b: Zielbaender,
  opts: { ab: string; hauptFamilie?: SportFamilie | null },
): ZielwertBefund[] {
  if (!b.rad && !b.lauf && !b.ohne) return [];
  const out: ZielwertBefund[] = [];
  for (const z of zeilen) {
    if (z.date < opts.ab) continue;
    if (z.sessionTyp !== "schwelle" && z.sessionTyp !== "hit" && z.sessionTyp !== "z1z2") continue;
    if (istErsatzTitel(z.title) || istLeistungstest(z) || istMxEinheit(z.title, z.detail)) continue;
    const vomTitel = familieDerPlanzeile(z.title);
    const familie =
      (vomTitel && vomTitel !== "sonst" && vomTitel !== "kraft" ? vomTitel : null) ??
      sportFamilie(watchSportHinweis(z.watchSport ?? undefined)) ??
      opts.hauptFamilie ??
      null;
    const text = `${z.title}. ${z.detail ?? ""}`;
    // Steht das Geraet im Text, gelten SEINE Baender: 250 W am Rad sind auf einer Rolle, die
    // 8 % weniger zeigt, 230 W.
    const amGeraet = familie === "rad" && b.radGeraete ? geraetImText(text, "rad", b.radGeraete.map((g) => g.geraet)) : null;
    const rad = familie === "rad" ? (b.radGeraete?.find((g) => g.geraet === amGeraet)?.baender ?? b.rad) : null;
    const lauf = familie === "lauf" ? b.lauf : null;
    // Gesperrt: hier zaehlt JEDE Zahl, auch im Einfahren — er kann sie nicht sehen, oder sie
    // kommt aus einer Schwelle, die gerade niemand bestaetigt hat.
    const grund = familie === "rad" ? b.ohne?.rad : familie === "lauf" ? b.ohne?.lauf : undefined;
    if (grund) {
      const zahl = (familie === "rad" ? wattWerte(text, 100) : paceWerte(text))[0];
      if (zahl) {
        const groesse = familie === "rad" ? "Watt" : "Pace";
        out.push({
          datum: z.date,
          text: `${kurzDatum(z.date)} "${z.title}": Vorgabe ${zahl.roh}, obwohl es dafür keine ${groesse} geben darf (${grund}). Schreib die Vorgabe als ${ersatzVorgabe(familie === "rad" ? "rad" : "lauf")}.`,
          athletenText: `Am ${kurzDatum(z.date)} steht «${zahl.roh}» als Vorgabe. Nimm dafür dein Gefühl: Der Coach stellt die Einheit noch auf Anstrengung um.`,
        });
      }
      continue;
    }
    if (!rad && !lauf) continue;
    const bossi = /bossi/i.test(text);
    // Eine lockere Einheit wird nur auf ihrer harten Seite geprueft, egal welches Wort sonst darin
    // steht: «deutlich unter der Schwelle» in einem langsamen Longrun ist kein Schwellenreiz
    // (Produktionsprobe 17.11.2026: zwei langsame Laeufe galten als «ausserhalb des Bands»).
    const locker = z.sessionTyp === "z1z2";
    const zeileZiele = locker ? [] : zieleIm(text, bossi);
    const standard = zeileZiele.length > 0 ? zeileZiele : zieleDesTyps(z.sessionTyp);
    for (const { text: teil, kopf } of satzteile(text)) {
      const selbst = locker ? [] : zieleIm(teil, bossi);
      const vomKopf = locker || selbst.length > 0 || !kopf ? [] : zieleIm(kopf, bossi);
      const eigene = selbst.length > 0 ? selbst : vomKopf;
      // In einer harten Einheit sind Einlaufen, Pausen und Auslaufen kein Zielwert. In der
      // Grundlage ist «locker» der Inhalt selbst, und dort zaehlt ohnehin nur die harte Seite.
      if (!locker && NEBENTEIL.test(teil) && !/grundlast/i.test(teil)) continue;
      if (!locker && eigene.length === 0 && NEBENTEIL_MIT_TEMPO.test(kopf)) continue;
      if (OHNE_BAND.test(teil) || OHNE_BAND.test(kopf)) continue;
      const ziele = eigene.length > 0 ? eigene : standard;
      if (!ziele || ziele.length === 0) continue;
      // Kennt die Sportart fuer eine der genannten Reizarten kein Band (beim Laufen Ueber-Schwelle
      // und Kurzintervalle), gibt es kein Urteil — sonst pruefte man gegen das Band daneben.
      if (lauf && ziele.some((x) => "art" in x && !lauf.baender[x.art])) continue;
      const werte = rad ? wattWerte(teil, rad.ftp) : paceWerte(teil);
      if (werte.length === 0) continue;
      const baender = ziele
        .map((x) => ("art" in x ? (rad ? rad.baender[x.art] : lauf!.baender[x.art]) : rad ? rad.bossi[x.bossi] : null))
        .filter((x): x is Band => x != null);
      if (baender.length === 0) continue;
      const nurGrundlage = ziele.every((x) => "art" in x && x.art === "grundlage");
      const spiel = (rad ? rad.ftp : lauf!.schwelleSek) * TOLERANZ;
      // Der kurze Block knapp unter der Schwelle in einer lockeren Einheit (Masters, die lange
      // Einheit mit Block, lib/einheitenFamilien.ts) zaehlt nicht als harter Tag: nennt der Satzteil
      // ihn, passt auch das Sub-Schwellen-Band. Langsamer als die Grundlage passt ohnehin.
      const sub = locker && SUB_IM_LOCKEREN.test(`${kopf} ${teil}`) ? (rad ? rad.baender.subschwelle : lauf!.baender.subschwelle) : null;
      const daneben = werte.find((w) => !passt(w, baender, spiel, { nurGrundlage, lauf: !rad }) && !(sub && passt(w, [sub], spiel, { nurGrundlage: false, lauf: !rad })));
      if (!daneben) continue;
      const bandText = ziele
        .map((x) => {
          if ("art" in x) {
            const band = rad ? rad.baender[x.art] : lauf!.baender[x.art];
            return band ? `${NAME[x.art]} ${rad ? wattBand(band) : paceBand(band)}` : null;
          }
          return rad ? `Bossi-${x.bossi === "grundlast" ? "Grundlast" : "Surges"} ${wattBand(rad.bossi[x.bossi])}` : null;
        })
        .filter(Boolean)
        .join(", ");
      const bezug = rad ? `FTP ${rad.ftp} W` : `Schwelle ${paceText(lauf!.schwelleSek)}/km`;
      out.push({
        datum: z.date,
        text:
          `${kurzDatum(z.date)} «${z.title}»: ${daneben.roh} liegt ausserhalb des gerechneten Bands (${bandText}; aus ${bezug}). ` +
          `Zielwerte nur aus «## Zielbänder» — passt keines, nenn keine Zahl und sag «Test fällig, Zonen prüfen».`,
        athletenText:
          `Die ${rad ? "Wattvorgabe" : "Tempovorgabe"} am ${kurzDatum(z.date)} passt nicht zu deinem letzten Test (${bezug}). ` +
          `Sag es dem Coach im Chat, er rechnet sie neu.`,
      });
      break;
    }
  }
  return out;
}
