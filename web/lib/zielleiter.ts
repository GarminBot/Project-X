// Die Zielleiter (R-134): fuer jedes Ziel, mit oder ohne Datum, der Standort aus Test oder
// Schaetzung, der Abstand, die Stufen dazwischen und was je Testzyklus zu erwarten ist. Dazu die
// Renneinteilung fuer die Tage vor einem Wettkampf (R-133).
//
// ── DER ANLASS (Fynns Auftrag «Stabilisierung nach Audit», 22.12.2026) ───────
//
// Neun Tage vor einem Rennen und nach einem einzigen Tempolauf schrieb der Coach, das Ziel sei
// «nicht erreichbar». Der Test drei Wochen davor sagte etwas anderes: das Ziel lag in der Spanne.
// Niemand hatte es gerechnet. Mit Wettkampfdatum gab es gar keinen Standort, ohne Datum einen
// Fortschrittspfad ohne Spanne, und beides stand nur im vollen Kontext.
//
// ── WAS SIE RECHNET ──────────────────────────────────────────────────────────
//
//   Standort   Laufen: die Wettkampfprognose fuer genau diese Strecke, mit Spanne
//              (lib/eigenePrognose.ts, dieselbe Zahl wie auf der Seite). Fehlt sie, die hinterlegte
//              Schwelle mit breiterer Spanne. Rad: die FTP. Ohne beides ist der Standort offen,
//              und ueber das Ziel laesst sich nichts sagen.
//   Abstand    von der Mitte des Standorts zum Ziel.
//   Hebel      reicht das Tempo schon und fehlt nur die Ausdauer fuer die Strecke, ist das eine
//              andere Aussage als «zu langsam».
//   Stufen     hoechstens vier, die erste drei Testzyklen entfernt, runde Zeiten. Die Dauer kommt
//              aus der Spanne je Testzyklus (lib/fortschrittspfad.ts spanneJeZyklus), von der Mitte des
//              Standorts aus. Steht ein Renntag ueber dieselbe Strecke daneben, gilt er mit (angeglichen).
//   Renntag    mit Datum: die Spanne, die bis dahin zu erwarten ist. Weiter als ein halbes Jahr wird
//              nicht hochgerechnet: die Spanne je Zyklus gilt fuer die naechsten Zyklen, nicht fuer
//              zwei Jahre am Stueck.
//
// Ein Ziel ohne Zeit («Bestzeit über 10 km») und eines ohne Zahl («fitter werden») bekommen Standort
// und die naechste Stufe, aber kein Urteil: es gibt keine Zahl, an der es zu messen waere.
//
// Rein, ohne Datenbank. Zusammengesetzt aus Profil und Wettkaempfen wird sie in lib/ziellage.ts.

import type { PerformanceSettings, WettkampfEckdaten } from "@/db/schema";
import { prognoseFuerKm, vdotAusLeistung, zeitFuerVdot, type EigenePrognose, type EigenePrognoseLage } from "./eigenePrognose";
import { distanzAus, GROSSER_ABSTAND_PROZENT, leistungszielAus, sekundenFuer, spanneJeZyklus, TESTZYKLUS_WOCHEN, zeitTokens, zielSchwellenpace, type Leistungsziel, type TestEintrag } from "./fortschrittspfad";
import { grundbreite, tempospanneText, tempoText, zeitspanneText, zielzeitText, type Zeitspanne } from "./prognoseSpanne";
import { STARTWERTE } from "./startwerte";

const Z = STARTWERTE.zielleiter;
const P = STARTWERTE.prognose;

export const tageBis = (von: string, bis: string) => Math.round((Date.parse(`${bis}T00:00:00Z`) - Date.parse(`${von}T00:00:00Z`)) / 86_400_000);
const kurzDatum = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
const prozentText = (x: number) => `${x < 3 ? Number(x.toFixed(1)) : Math.round(x)} %`;
/** Ein Satz, der mit einem Datum endet («am 05.12.»), bekommt keinen zweiten Punkt. */
const satz = (text: string) => (text.endsWith(".") ? text : `${text}.`);

// ── DAS ZIEL ─────────────────────────────────────────────────────────────────

/** Woran gemessen wird: eine Zahl, oder nur die Strecke oder die FTP ohne Zielwert. */
export type Zielmass = Leistungsziel | { art: "strecke"; km: number; label: string } | { art: "ftp"; label: string };

const istRad = (z: Zielmass): boolean => z.art === "rad" || z.art === "ftp";
/** Die Richtung der Skala: Zeiten werden kleiner, Watt groesser. */
type Skala = "lauf" | "rad";
const skalaVon = (z: Zielmass): Skala => (istRad(z) ? "rad" : "lauf");
/** Der Zielwert, null ohne Zahl. */
export const zielwertVon = (z: Zielmass): number | null => (z.art === "lauf" ? z.zeitSek : z.art === "rad" ? z.ftpWatt : null);

/** Was von einem Wettkampf fuer die Leiter zaehlt. */
export type Zielrennen = {
  name: string;
  date: string;
  priority?: string | null;
  sport?: string | null;
  kind?: string | null;
  note?: string | null;
  eckdaten?: WettkampfEckdaten | null;
  course?: { distanzM: number; hmAuf: number | null } | null;
};

export type Rennstrecke = { km: number; label: string; hoehenmeterJeKm: number | null };

const kmLabel = (km: number) => {
  if (Math.abs(km - 21.0975) <= 0.25) return "Halbmarathon";
  if (Math.abs(km - 42.195) <= 0.9) return "Marathon";
  return `${Number(km.toFixed(1))} km`;
};

/** «4:00/km» in einer Notiz, als Sekunden je Kilometer. */
const TEMPO = /(?<![\d:])(\d{1,2}):(\d{2})\s*(?:min\.?)?\s*(?:\/|pro|je)\s*km(?![a-zäöüß])/i;
function zieltempoAus(text: string): number | null {
  const m = TEMPO.exec(text);
  const sek = m ? Number(m[1]) * 60 + Number(m[2]) : 0;
  return sek >= 120 && sek <= 600 ? sek : null;
}

const ohneTempo = (text: string) => text.replace(/\d{1,2}:\d{2}\s*(?:min\.?)?\s*(?:\/|pro|je)\s*km/gi, " ");

/** Zeitangaben, die eine Zielzeit sein koennen: hinter «Ziel», «sub» oder «unter», nie eine Startzeit. */
function zieltexte(text: string): string[] {
  const out: string[] = [];
  // «ca. 30:07» ist kein Satzende.
  for (const satz of text.replace(/(?<![a-zäöüß])(ca|max|min|inkl|bzw)\.\s/gi, "$1 ").split(/(?<=[.;\n])\s+/)) {
    const m = /(?<![a-zäöüß])(?:ziel\w*|wunsch\w*|sub|unter|schaffen|laufen in)(?![a-zäöüß])/i.exec(satz.replace(/start\s*\/\s*ziel\w*/gi, (x) => " ".repeat(x.length)));
    if (!m) continue;
    // Was von einer Uhrzeit handelt, ist keine Zielzeit.
    out.push(satz.slice(m.index).replace(/\d{1,2}[:.]\d{2}\s*uhr/gi, " "));
  }
  return out;
}

/** Das Zieltempo aus der Notiz in Sekunden je Kilometer: es gilt auch, wo niemand die Strecke kennt. */
export function zieltempoDerNotiz(note: string | null | undefined): number | null {
  for (const t of zieltexte(note ?? "")) {
    const tempo = zieltempoAus(t);
    if (tempo) return tempo;
  }
  return null;
}

/** Laeuft er dort? Beim Triathlon ist die Strecke eine von dreien, dafuer gibt es keine Prognose. */
const istLaufrennen = (r: Zielrennen) => r.sport === "laufsport" && (r.kind == null || r.kind === "wettkampf");

/**
 * Die Laufstrecke eines Wettkampfs: das Streckenprofil, dann die Eckdaten, dann der Name, dann die
 * Notiz. Steht dort nur ein Tempo und eine Zeit («4:00/km, rund 30:07»), ergibt sich die Strecke daraus.
 */
export function rennstrecke(r: Zielrennen): Rennstrecke | null {
  if (!istLaufrennen(r)) return null;
  const mitHoehe = (km: number, hm: number | null | undefined): Rennstrecke => ({ km, label: kmLabel(km), hoehenmeterJeKm: hm != null && hm > 0 ? hm / km : null });
  const hm = r.course?.hmAuf ?? r.eckdaten?.hmAuf ?? null;
  if (r.course && r.course.distanzM >= 1000) return mitHoehe(r.course.distanzM / 1000, hm);
  if (r.eckdaten?.distanzKm != null && r.eckdaten.distanzKm >= 1) return mitHoehe(r.eckdaten.distanzKm, hm);
  const ausName = distanzAus(r.name) ?? kmAngabe(r.name);
  if (ausName) return mitHoehe(ausName.km, hm);
  const note = r.note ?? "";
  // «Distanz offen (Marathon / Halbmarathon / 10 km)»: mehrere zur Wahl heisst, sie steht nicht fest.
  if (/distanz\s+(?:noch\s+)?offen/i.test(note)) return null;
  const ausNotiz = kmAngabe(note) ?? distanzAus(ohneUmfang(note));
  if (ausNotiz) return mitHoehe(ausNotiz.km, hm);
  const tempo = zieltempoAus(note);
  const token = tempo ? zeitTokens(ohneTempo(note))[0] : undefined;
  if (!tempo || !token) return null;
  const zeit = sekundenFuer(token, 10);
  return zeit != null && zeit / tempo >= 1.5 && zeit / tempo <= 45 ? mitHoehe(Math.round((zeit / tempo) * 10) / 10, hm) : null;
}

/** «40 km pro Woche» ist sein Training und nicht die Strecke. */
const ohneUmfang = (text: string) => text.replace(/\d+(?:[.,]\d+)?\s*(?:km|k|kilometer)\s*(?:pro|je|\/)\s*(?:woche|tag|monat)/gi, " ");

/** «7.5 km», «12,9-13 km» (die erste Zahl). Nicht: «5 km pro Woche». */
function kmAngabe(text: string): { km: number; label: string } | null {
  const m = /(?<![\d.,])(\d{1,2}(?:[.,]\d{1,3})?)(?:\s*[-–]\s*\d{1,2}(?:[.,]\d{1,3})?)?\s*-?\s*km(?![a-zäöüß/])(?!\s*(?:pro|je|\/)\s*(?:woche|tag|monat|stunde|h))/i.exec(text.replace(/\([^)]*\)/g, " "));
  const km = m ? Number(m[1].replace(",", ".")) : 0;
  return km >= 1.5 && km <= 45 ? { km, label: kmLabel(km) } : null;
}

/**
 * Die Zielzeit eines Wettkampfs in Sekunden: die Notiz, dann sein Zieltext fuer dieselbe Strecke. Ein
 * eigenes Feld gibt es mit Absicht nicht: die Notiz sieht und aendert er selbst, und zwei Orte
 * liefen auseinander. Was gelesen wurde, sagt dem Coach die Antwort des Werkzeugs (rennantwort).
 */
export function rennzielSek(r: Zielrennen, strecke: Rennstrecke, goal?: string | null): number | null {
  const plausibel = (sek: number | null | undefined) => (sek != null && sek >= strecke.km * 120 && sek <= strecke.km * 720 ? sek : null);
  for (const t of zieltexte(r.note ?? "")) {
    const tempo = zieltempoAus(t);
    const zeiten = (text: string) => zeitTokens(text).flatMap((token) => plausibel(sekundenFuer(token, strecke.km)) ?? []);
    // Was zuerst steht, ist das Ziel: «Ziel 1:45, Vorjahr 5:10/km».
    const [zuerst] = zeiten(tempo ? t.slice(0, t.search(TEMPO)) : t);
    if (zuerst) return zuerst;
    // Steht die Zeit hinter dem Tempo («4:00/km, rund 30:07»), gilt sie, wenn beide zusammenpassen.
    if (tempo) return zeiten(ohneTempo(t)).find((sek) => Math.abs(sek - tempo * strecke.km) <= 0.03 * sek) ?? Math.round(tempo * strecke.km);
  }
  const z = leistungszielAus(goal);
  return z?.art === "lauf" && Math.abs(z.km - strecke.km) <= 0.03 * strecke.km ? z.zeitSek : null;
}

// ── DER STANDORT ─────────────────────────────────────────────────────────────

export type StandortQuelle = "test" | "leistung" | "puls" | "untergrenze" | "schwelle";

export type Standort = {
  /** Laufen: Sekunden fuer die Zielstrecke. Rad: Watt. */
  mitte: number;
  /** Das guenstige und das vorsichtige Ende: beim Laufen die kleinere und die groessere Zeit. */
  gut: number;
  tief: number;
  quelle: StandortQuelle;
  /** Der Tag der Leistung oder des Tests. */
  datum: string | null;
  /** Nur Laufen: was das Tempo allein hergaebe, ohne den Abschlag fuer fehlende Ausdauer. */
  nurTempo: number;
  /**
   * Eine lange Strecke, gerechnet nur aus der Schwelle: das Tempo ist bekannt, ob die Ausdauer
   * ueber die Strecke reicht, weiss niemand. Dann ist das Ziel nie «erreicht».
   */
  ausdauerOffen: boolean;
};

/** Laufen: die Prognose fuer diese Strecke, sonst die hinterlegte Schwelle. */
function laufStandort(km: number, a: Pick<LeiterEingabe, "prognose" | "schwellen" | "ungeklaert">): Standort | null {
  if (a.prognose?.ok) {
    const p = a.prognose.prognose;
    const z = prognoseFuerKm(p, km);
    if (!z) return null;
    return {
      mitte: z.mitte,
      gut: z.schnell,
      tief: z.langsam,
      quelle: quelleVon(p, a.schwellen),
      datum: p.anker.art === "puls" ? null : p.anker.datum,
      nurTempo: Math.min(z.mitte, Math.round(zeitFuerVdot(p.vdot, km))),
      ausdauerOffen: false,
    };
  }
  const pace = a.schwellen?.thresholdPaceMinPerKm;
  if (typeof pace !== "number" || !(pace > 0) || (a.ungeklaert ?? []).includes("thresholdPaceMinPerKm")) return null;
  if (km > 43 || km < 1.5) return null;
  const mitte = Math.round(zeitFuerVdot(vdotAusLeistung(60 / pace, 3600), km));
  const breite = Math.max(P.breiteSchwelle, grundbreite(km) + P.zuschlagPuls) / 100;
  return { mitte, gut: Math.round(mitte * (1 - breite)), tief: Math.round(mitte * (1 + breite)), quelle: "schwelle", datum: null, nurTempo: mitte, ausdauerOffen: km >= Z.ausdauerAbKm };
}

function quelleVon(p: EigenePrognose, s: PerformanceSettings | null | undefined): StandortQuelle {
  if (p.anker.art === "test") return "test";
  if (p.anker.art === "puls") return "puls";
  if (p.anker.art === "schnellster") return "untergrenze";
  // Die beste Aufzeichnung ist oft der Test selbst, mit Uhr gelaufen.
  const testTage = ((s as { testVerlauf?: TestEintrag[] } | null | undefined)?.testVerlauf ?? []).filter((e) => e.feld === "thresholdPaceMinPerKm").map((e) => e.datum);
  return testTage.includes(p.anker.datum) ? "test" : "leistung";
}

function radStandort(a: Pick<LeiterEingabe, "schwellen" | "ungeklaert">): Standort | null {
  const ftp = a.schwellen?.ftpWatts;
  if (typeof ftp !== "number" || !(ftp > 0) || (a.ungeklaert ?? []).includes("ftpWatts")) return null;
  const test = [...((a.schwellen as { testVerlauf?: TestEintrag[] }).testVerlauf ?? [])].filter((e) => e.feld === "ftpWatts").sort((x, y) => x.datum.localeCompare(y.datum)).pop();
  const getestet = test != null && test.wert === ftp;
  const breite = (getestet ? P.breiteFtpTest : P.breiteFtpSonst) / 100;
  return { mitte: ftp, gut: Math.round(ftp * (1 + breite)), tief: Math.round(ftp * (1 - breite)), quelle: getestet ? "test" : "schwelle", datum: getestet ? test.datum : null, nurTempo: ftp, ausdauerOffen: false };
}

// ── DIE LEITER ───────────────────────────────────────────────────────────────

export type LeiterEingabe = {
  ziel: Zielmass;
  heute: string;
  /** Der Renntag, wenn das Ziel ein Datum hat. Ohne Namen steht das Datum nur im Zieltext. */
  renntag?: { datum: string; name: string | null } | null;
  prognose: EigenePrognoseLage | null | undefined;
  /** Die SICHTBAREN Schwellen (lib/thresholds.ts), mit dem Testverlauf. */
  schwellen: PerformanceSettings | null | undefined;
  /** Felder, deren Wert offen ist oder den Aufzeichnungen widerspricht: aus ihnen kein Standort. */
  ungeklaert?: readonly string[];
  trainingAgeYears: number | null | undefined;
  wiedereinstieg: boolean;
};

/**
 * offen      kein Standort: ueber das Ziel laesst sich nichts sagen, zuerst der Test
 * ohneZahl   Standort und naechste Stufe, aber keine Zahl, an der das Ziel zu messen waere
 * erreicht   die Mitte des Standorts ist mindestens so gut wie das Ziel
 * spanne     das Ziel liegt in der heutigen Spanne
 * aufbau     mit dem Training bis zum Renntag (oder in rund einem Jahr) zu erwarten
 * weit       der Abstand ist gross: Stufen vorschlagen
 */
export type ZielLage = "offen" | "ohneZahl" | "erreicht" | "spanne" | "aufbau" | "weit";

export type Stufe = { wert: number; /** Monate ab heute, [frueh, spaet]. */ monate: [number, number] };

export type Zielleiter = {
  ziel: Zielmass;
  renntag: { datum: string; name: string | null; tage: number } | null;
  standort: Standort | null;
  lage: ZielLage;
  /** Prozent von der Mitte zum Ziel, 0 = erreicht. */
  abstandProzent: number;
  /** Was fehlt: Tempo (oder Leistung), Ausdauer fuer die Strecke, oder beides. null = nichts. */
  hebel: "tempo" | "ausdauer" | "beides" | null;
  /** Erwartete Verbesserung je Testzyklus in Prozent. */
  jeZyklus: [number, number];
  /** Dasselbe nahe am Ziel, und wie viele Prozent davor mit `jeZyklus` gehen: weit weg geht es schneller (spanneJeZyklus). */
  jeZyklusNah: [number, number];
  weitProzent: number;
  stufen: Stufe[];
  /** Mit Datum: was bis dahin zu erwarten ist; null = kein Datum oder zu weit weg zum Rechnen. */
  amRenntag: { gut: number; tief: number } | null;
};

/** Ist a mindestens so gut wie b? Zeiten: kleiner; Watt: groesser. */
const mindestens = (art: Skala, a: number, b: number) => (art === "lauf" ? a <= b : a >= b);
/** Wie viele Prozent besser muss `von` werden, um `nach` zu erreichen? */
const prozentBis = (art: Skala, von: number, nach: number) => Math.max(0, art === "lauf" ? ((von - nach) / nach) * 100 : ((nach - von) / von) * 100);
const monateAus = (wochen: number) => Math.max(1, Math.round(wochen / 4.35));
const quadratwurzel = (...x: number[]) => Math.sqrt(x.reduce((s, v) => s + v * v, 0));

/**
 * So viel zaehlen n Testzyklen zusammen: jeder bringt etwas weniger als der davor. Die Spanne je
 * Zyklus (R-91) gilt fuer den naechsten; einfach vervielfacht wurden aus 41 Minuten ueber 10 km in
 * einem halben Jahr 33.
 */
const wirksameZyklen = (n: number) => (1 - Math.pow(Z.abnahmeJeZyklus, n)) / (1 - Z.abnahmeJeZyklus);
/** Die Umkehrung: so viele Zyklen braucht es dafuer. Infinity, wenn der Fortschritt vorher ausläuft. */
const zyklenFuer = (wirksam: number) => {
  const rest = 1 - wirksam * (1 - Z.abnahmeJeZyklus);
  return rest <= 0 ? Infinity : Math.log(rest) / Math.log(Z.abnahmeJeZyklus);
};

/**
 * Prozent Verbesserung nach so vielen zaehlenden Zyklen, [langsam, schnell]: zuerst das Stueck weit weg
 * vom Ziel, dann der Rest mit der normalen Rate. Bis zum 26.12.2026 galt am Renntag die schnelle Rate fuer
 * die ganze Zeit und bei den Stufen nur fuer das erste Stueck: auf derselben Seite stand «am Renntag in
 * vier Monaten 36:20 bis 39:50» neben «36:45 (7 Monate bis über ein Jahr)».
 */
function fortschritt(l: Pick<Zielleiter, "jeZyklus" | "jeZyklusNah" | "weitProzent">, wirksam: number): [number, number] {
  const nach = (weitRate: number, nahRate: number) => {
    const weit = Math.min(wirksam, l.weitProzent / weitRate);
    return weit * weitRate + (wirksam - weit) * nahRate;
  };
  return [nach(l.jeZyklus[0], l.jeZyklusNah[0]), nach(l.jeZyklus[1], l.jeZyklusNah[1])];
}

type Hochrechenbar = Pick<Zielleiter, "ziel" | "standort" | "jeZyklus" | "jeZyklusNah" | "weitProzent">;

/**
 * Was in so vielen Tagen zu erwarten ist, wenn das Training laeuft. Die Mitte rueckt um die mittlere
 * Verbesserung je Testzyklus, dazu um die halbe noch fehlende Ausdauer: ob sie ganz kommt, haengt am
 * Umfang. Die drei Unsicherheiten (Standort, Fortschritt, Ausdauer) zaehlen zusammen wie
 * unabhaengige, als Wurzel der Quadrate. Die guenstigen Enden miteinander zu multiplizieren machte
 * aus einem Halbmarathon um 1:40 in vier Monaten «1:18 bis 1:42».
 */
export function erwartetIn(l: Hochrechenbar, tage: number): { gut: number; tief: number } | null {
  const s = l.standort;
  if (!s) return null;
  const zyklen = Math.floor(tage / (TESTZYKLUS_WOCHEN * 7));
  if (zyklen < 1) return { gut: s.gut, tief: s.tief };
  const [min, max] = fortschritt(l, wirksameZyklen(zyklen));
  const tempo = (min + max) / 200;
  const tempoOffen = (max - min) / 200;
  const weitGut = Math.abs(s.mitte - s.gut) / s.mitte;
  const weitTief = Math.abs(s.tief - s.mitte) / s.mitte;
  if (istRad(l.ziel)) {
    const mitte = s.mitte * (1 + tempo);
    return { gut: Math.round(mitte * (1 + quadratwurzel(weitGut, tempoOffen))), tief: Math.round(mitte * (1 - quadratwurzel(weitTief, tempoOffen))) };
  }
  const ausdauer = 1 - Math.pow(s.nurTempo / s.mitte, Math.min(1, tage / 7 / Z.ausdauerWochen[0]));
  // Prozent wie bei den Stufen: 10 % schneller heisst durch 1.1, nicht mal 0.9.
  const mitte = (s.mitte / (1 + tempo)) * (1 - ausdauer / 2);
  return { gut: Math.round(mitte * (1 - quadratwurzel(weitGut, tempoOffen, ausdauer / 2))), tief: Math.round(mitte * (1 + quadratwurzel(weitTief, tempoOffen, ausdauer / 2))) };
}

/** Dieselbe Strecke (oder beides FTP): nur dann stehen zwei Leitern in denselben Zahlen da. */
const gleicheStrecke = (a: Zielmass, b: Zielmass) => ("km" in a && "km" in b ? Math.abs(a.km - b.km) <= a.km * 0.005 : istRad(a) && istRad(b));

/**
 * Die Fristen der Stufen und die Spanne am Renntag stehen auf derselben Seite. Die Fristen rechnen von
 * der Mitte des Standorts aus, am Renntag zaehlen auch seine Enden: ohne Abgleich lag ein Ziel in fuenf
 * Monaten «in der Spanne» und brauchte daneben «mehr als ein Jahr» (gefunden am 26.12.2026). Reicht das
 * gute Ende am Renntag bis zur Stufe, liegt ihre fruehe Frist nicht nach dem Rennen; reicht das
 * vorsichtige nicht, liegt ihre spaete nicht davor. `rennen` enthaelt auch die Leiter selbst.
 */
export function angeglichen(l: Zielleiter, rennen: readonly (Zielleiter | null)[]): Zielleiter {
  const art = skalaVon(l.ziel);
  const stufen = l.stufen.map((s): Stufe => {
    let [frueh, spaet] = s.monate;
    for (const r of rennen) {
      if (!r?.renntag || !r.amRenntag || !gleicheStrecke(r.ziel, l.ziel)) continue;
      const monat = monateAus(r.renntag.tage / 7);
      if (mindestens(art, r.amRenntag.gut, s.wert)) frueh = Math.min(frueh, monat);
      if (!mindestens(art, r.amRenntag.tief, s.wert)) spaet = Math.max(spaet, monat);
    }
    return { ...s, monate: [frueh, spaet] };
  });
  return { ...l, stufen };
}

/** Eine Zahl, die man sich merkt: Zeiten auf 5 s bis 5 Min, Watt auf 5. */
function runde(art: Skala, wert: number): number {
  if (art === "rad") return Math.round(wert / 5) * 5;
  const schritt = wert < 1200 ? 5 : wert < 2400 ? 15 : wert < 4500 ? 30 : wert < 9000 ? 60 : 300;
  return Math.round(wert / schritt) * schritt;
}

/** Eine Leiter fuer sich. Neben anderen steht sie erst angeglichen (lib/ziellage.ts ziellageAus). */
export function zielleiter(a: LeiterEingabe): Zielleiter {
  const { ziel, heute } = a;
  const art = skalaVon(ziel);
  const zielWert = zielwertVon(ziel);
  const tage = a.renntag ? tageBis(heute, a.renntag.datum) : null;
  const renntag = a.renntag && tage != null && tage >= 0 ? { ...a.renntag, tage } : null;
  const standort = ziel.art === "lauf" || ziel.art === "strecke" ? laufStandort(ziel.km, a) : radStandort(a);
  if (!standort) {
    const jeZyklus = spanneJeZyklus(a);
    return { ziel, renntag, standort: null, lage: "offen", abstandProzent: 0, hebel: null, jeZyklus, jeZyklusNah: jeZyklus, weitProzent: 0, stufen: [], amRenntag: null };
  }

  const abstandProzent = zielWert == null ? 0 : prozentBis(art, standort.mitte, zielWert);
  // Das Tempo allein: beim Laufen ohne den Abschlag fuer die Ausdauer.
  const tempoProzent = zielWert == null ? 0 : prozentBis(art, standort.nurTempo, zielWert);
  const abschlag = art === "lauf" ? standort.mitte / standort.nurTempo : 1;
  const ausdauerFehlt = (abschlag - 1) * 100 >= Z.ausdauerAbProzent;
  const hebel: Zielleiter["hebel"] = abstandProzent <= 0 ? null : !ausdauerFehlt ? "tempo" : tempoProzent <= 0 ? "ausdauer" : "beides";
  const jeZyklus = spanneJeZyklus({ ...a, abstandProzent: tempoProzent });
  const jeZyklusNah = spanneJeZyklus(a);
  const weitProzent = Math.max(0, tempoProzent - GROSSER_ABSTAND_PROZENT);
  const rechnung: Hochrechenbar = { ziel, standort, jeZyklus, jeZyklusNah, weitProzent };

  // ── Bis zum Renntag ──────────────────────────────────────────────────────
  const zyklen = renntag ? Math.floor(renntag.tage / (TESTZYKLUS_WOCHEN * 7)) : 0;
  const amRenntag = renntag && zyklen <= Z.hochrechnungZyklen ? erwartetIn(rechnung, renntag.tage) : null;

  // ── Die Stufen ───────────────────────────────────────────────────────────
  // Wie lange eine Stufe dauert, haengt an ihr und am Standort, nicht am Ziel dahinter: sonst stand
  // hinter derselben Stufe einmal «2 bis 3 Monate» und einmal «3 Monate bis über ein Jahr». Gibt das
  // Tempo sie schon her, ist es eine Frage der Ausdauer, und zwar so viel davon, wie sie braucht.
  // Beides waechst nebeneinander: was laenger dauert, zaehlt.
  const monateBis = (wert: number): [number, number] => {
    const prozent = prozentBis(art, standort.mitte, wert);
    const tempoTeil = ausdauerFehlt ? prozentBis(art, standort.nurTempo, wert) : prozent;
    const ausdauerTeil = ausdauerFehlt ? Math.min(1, prozent / ((abschlag - 1) * 100)) : 0;
    const weit = Math.min(tempoTeil, weitProzent);
    const wochen = (weitRate: number, nahRate: number, ausdauerWochen: number) => Math.max(zyklenFuer(weit / weitRate + (tempoTeil - weit) / nahRate) * TESTZYKLUS_WOCHEN, ausdauerTeil * ausdauerWochen);
    return [monateAus(wochen(jeZyklus[1], jeZyklusNah[1], Z.ausdauerWochen[0])), monateAus(wochen(jeZyklus[0], jeZyklusNah[0], Z.ausdauerWochen[1]))];
  };
  // Eine Stufe liegt immer ausserhalb der heutigen Spanne: «Stufe 1:36 h» bei einem Standort von
  // 1:35 bis 1:46 h waere keine.
  const jeStufe = Math.max((wirksameZyklen(Z.zyklenJeStufe) * (jeZyklus[0] + jeZyklus[1])) / 2, prozentBis(art, standort.mitte, standort.gut) + Z.stufeUeberSpanneProzent);
  const besser = (prozent: number) => (art === "lauf" ? standort.mitte / (1 + prozent / 100) : standort.mitte * (1 + prozent / 100));
  if (zielWert == null) {
    const wert = runde(art, besser(jeStufe));
    return { ...rechnung, renntag, lage: "ohneZahl", abstandProzent: 0, hebel: null, stufen: [{ wert, monate: monateBis(wert) }], amRenntag };
  }
  const inSpanne = mindestens(art, standort.gut, zielWert);
  const stufen: Stufe[] = [];
  if (abstandProzent > 0 && !inSpanne) {
    const anzahl = Math.min(Z.maxStufen, Math.max(1, Math.ceil(abstandProzent / jeStufe)));
    for (let i = 1; i < anzahl; i++) {
      // Die erste Stufe liegt rund drei Testzyklen entfernt, der Rest teilt sich gleichmaessig auf.
      const prozent = i === 1 ? jeStufe : jeStufe + ((abstandProzent - jeStufe) * (i - 1)) / (anzahl - 1);
      const wert = runde(art, besser(prozent));
      const davor = stufen[stufen.length - 1]?.wert ?? standort.mitte;
      if (!mindestens(art, davor, wert) && !mindestens(art, wert, zielWert)) stufen.push({ wert, monate: monateBis(wert) });
    }
    stufen.push({ wert: zielWert, monate: monateBis(zielWert) });
  }

  const letzte = stufen[stufen.length - 1]?.monate ?? null;
  const lage: ZielLage =
    abstandProzent <= 0 && !standort.ausdauerOffen
      ? "erreicht"
      : abstandProzent <= 0 || inSpanne
        ? "spanne"
        : renntag
          ? amRenntag
            ? mindestens(art, amRenntag.gut, zielWert)
              ? "aufbau"
              : "weit"
            : letzte && renntag.tage / 30.4 < letzte[0]
              ? "weit"
              : "aufbau"
          : letzte && letzte[1] > 12
            ? "weit"
            : "aufbau";
  return { ...rechnung, renntag, lage, abstandProzent, hebel, stufen, amRenntag };
}

// ── DIE SAETZE ───────────────────────────────────────────────────────────────
//
// Fuer den Coach, die App und die Zusammenfassung der Aufnahme dieselben, in der Du-Form.

const strecke = (z: Zielmass) => z.label.replace(/ in .*$/, "");
/** Worueber die Zahl geht, ohne den Zielwert: «10 km», «Halbmarathon», «FTP». */
export const massText = (z: Zielmass) => (istRad(z) ? "FTP" : strecke(z));
export const zielwertText = (z: Zielmass, wert: number) => (istRad(z) ? `${Math.round(wert)} W` : zielzeitText(wert));
export const spannenText = (z: Zielmass, s: { gut: number; tief: number }) =>
  istRad(z) ? `${Math.round(s.tief)} bis ${Math.round(s.gut)} W` : zeitspanneText({ schnell: s.gut, langsam: s.tief });

const QUELLE: Record<StandortQuelle, (datum: string | null) => string> = {
  test: (d) => `aus deinem Test${d ? ` vom ${kurzDatum(d)}` : ""}`,
  leistung: (d) => `aus deiner besten Leistung der letzten zwölf Wochen${d ? ` am ${kurzDatum(d)}` : ""}`,
  puls: () => "aus Tempo und Puls deiner Läufe geschätzt",
  untergrenze: () => "vorsichtig gerechnet, ein voll gelaufener Test fehlt",
  schwelle: () => "aus der hinterlegten Schwelle geschätzt, ein aktueller Test fehlt",
};

/** Woher der Standort kommt: «aus deinem Test vom 05.12.» */
export const herkunftText = (s: Standort) => QUELLE[s.quelle](s.datum);

/** Die Spanne allein: «10 km in 39:50 bis 42:20», «FTP 218 bis 232 W». */
export function standortSpanne(l: Zielleiter): string {
  if (!l.standort) return "";
  return istRad(l.ziel) ? `FTP ${spannenText(l.ziel, l.standort)}` : `${strecke(l.ziel)} in ${spannenText(l.ziel, l.standort)}`;
}

/** «Standort heute: 10 km in 39:50 bis 42:20, aus deinem Test vom 05.12.» */
export function standortSatz(l: Zielleiter): string {
  if (!l.standort) return "Standort offen: Dafür braucht es zuerst einen Test.";
  return satz(`Standort heute: ${standortSpanne(l)}, ${herkunftText(l.standort)}`);
}

export function abstandSatz(l: Zielleiter): string {
  const wert = zielwertVon(l.ziel);
  if (l.lage === "offen" || wert == null) return "";
  const ziel = zielwertText(l.ziel, wert);
  if (l.standort?.ausdauerOffen && l.lage !== "aufbau" && l.lage !== "weit") {
    return `Vom Tempo her liegt ${ziel} in deiner Reichweite. Ob die Ausdauer über die ganze Strecke reicht, ist offen: Dazu fehlen Läufe.`;
  }
  if (l.lage === "erreicht") return `Das Ziel ${ziel} hast du nach dieser Rechnung schon erreicht.`;
  if (l.lage === "spanne") {
    return istRad(l.ziel) ? `Das Ziel ${ziel} liegt in dieser Spanne: Ein Test kann zeigen, ob du es schon hast.` : `Das Ziel ${ziel} liegt in dieser Spanne: An einem guten Tag ist es heute schon möglich.`;
  }
  const fehlt = `Bis ${ziel} fehlen rund ${prozentText(l.abstandProzent)}.`;
  if (l.hebel === "ausdauer") return `${fehlt} Das Tempo hast du, es fehlt die Ausdauer für die ganze Strecke.`;
  if (l.hebel === "beides") return `${fehlt} Ein Teil davon ist Ausdauer für die ganze Strecke, der Rest Tempo.`;
  return fehlt;
}

function monateText(m: [number, number]): string {
  if (m[0] > 12) return "mehr als ein Jahr";
  if (m[1] > 12) return `${m[0]} ${m[0] === 1 ? "Monat" : "Monate"} bis über ein Jahr`;
  return m[0] === m[1] ? `rund ${m[0]} ${m[0] === 1 ? "Monat" : "Monate"}` : `${m[0]} bis ${m[1]} Monate`;
}

/** Dasselbe hinter «in»: «in 2 bis 8 Monaten», «in 7 Monaten bis über einem Jahr». */
export function inMonaten(m: [number, number]): string {
  const monaten = (n: number) => (n === 1 ? "einem Monat" : `${n} Monaten`);
  if (m[0] > 12) return "in mehr als einem Jahr";
  if (m[1] > 12) return `in ${monaten(m[0])} bis über einem Jahr`;
  return m[0] === m[1] ? `in rund ${monaten(m[0])}` : `in ${m[0]} bis ${m[1]} Monaten`;
}

export function stufenSatz(l: Zielleiter): string {
  if (l.lage === "ohneZahl" && l.stufen[0]) return `Nächste Stufe: ${zielwertText(l.ziel, l.stufen[0].wert)} ${inMonaten(l.stufen[0].monate)}.`;
  if (l.stufen.length < 2) return l.stufen[0] ? `Dauer: ${monateText(l.stufen[0].monate)}.` : "";
  const teile = l.stufen.map((s) => `${zielwertText(l.ziel, s.wert)} (${monateText(s.monate)})`);
  return `Stufen: ${teile.slice(0, -1).join(", ")}, dann ${teile[teile.length - 1]}.`;
}

export function renntagSatz(l: Zielleiter): string {
  if (!l.renntag || !l.standort) return "";
  if (l.renntag.tage < TESTZYKLUS_WOCHEN * 7) return "";
  const tag = kurzDatum(l.renntag.datum);
  if (!l.amRenntag) return `Für ${l.renntag.name ? `${l.renntag.name} (${tag})` : `den ${tag}`} ist es noch zu früh für eine Hochrechnung.`;
  return `Bis ${l.renntag.name ? `${l.renntag.name} (${tag})` : `zum ${tag}`} zu erwarten, wenn das Training läuft wie geplant: ${spannenText(l.ziel, l.amRenntag)}.`;
}

export type Leiterteile = { standort: string; abstand: string; stufen: string };

/**
 * Die Leiter in drei Teilen, fuer die Zusammenfassung nach den ersten zwei Wochen (lib/kalibrierung.ts).
 * Dieselben Zahlen wie oben, ohne die Woerter, die dort schon als Ueberschrift stehen. Ohne Standort
 * leer: dass der Test fehlt, sagt die Zusammenfassung selbst. Ein grosser Abstand steht hier einmal
 * offen da, mit den Stufen (R-134).
 */
export function leiterTeile(l: Zielleiter): Leiterteile {
  if (!l.standort) return { standort: "", abstand: "", stufen: "" };
  const was = strecke(l.ziel);
  const heute = istRad(l.ziel) ? `Deine FTP liegt bei ${spannenText(l.ziel, l.standort)}` : `Nach heutigem Stand läufst du ${/^\d/.test(was) ? was : `den ${was}`} in ${spannenText(l.ziel, l.standort)}`;
  const mitStufen = l.lage === "aufbau" || l.lage === "weit" || l.lage === "ohneZahl";
  const stufen = !mitStufen || !l.stufen[0] ? "" : l.stufen.length > 1 ? stufenSatz(l).replace(/^Stufen: /, "") : `${zielwertText(l.ziel, l.stufen[0].wert)} ${inMonaten(l.stufen[0].monate)}.`;
  return {
    standort: `${heute} (${herkunftText(l.standort)}).`,
    abstand: [abstandSatz(l), l.lage === "weit" && l.stufen.length > 1 ? "Das ist ein grosser Abstand, darum geht es in Stufen." : "", renntagSatz(l)].filter(Boolean).join(" "),
    stufen: [stufen, zyklusSatz(l)].filter(Boolean).join(" "),
  };
}

// ── WETTKAMPFTEMPO ───────────────────────────────────────────────────────────

/**
 * «Wettkampftempo aus der Zielzeit, frühestens wenn es innerhalb von 3 % des aktuellen Testniveaus
 * liegt» (Fynns Delta vom 14.11.2026, R-91). Weiter weg trainieren die wettkampfspezifischen
 * Einheiten im Tempo des heutigen Standorts: ein Zieltempo, das er heute nicht laufen kann, macht
 * aus der Einheit einen Test, den er verliert.
 */
export const WETTKAMPFTEMPO_MAX_PROZENT = 3;

/** Die Zeile zum Wettkampftempo, nur fuer ein Laufziel mit Zeit und bekanntem Standort. */
export function wettkampftempoZeile(l: Zielleiter): string {
  if (l.ziel.art !== "lauf" || !l.standort) return "";
  const { km, zeitSek } = l.ziel;
  const ziel = `${tempoText(zeitSek / km)}/km`;
  // Ohne den Abschlag fuer die Ausdauer: die Abschnitte im Training sind kuerzer als das Rennen.
  const heute = `${tempoText(l.standort.nurTempo / km)}/km`;
  const prozent = prozentBis("lauf", l.standort.nurTempo, zeitSek);
  const kopf = `Wettkampftempo ${strecke(l.ziel)}: das Zieltempo ${ziel}`;
  // Ein Ziel, das langsamer ist als das heutige Niveau (Produktionsprobe 17.11.2026): das Zieltempo
  // ist frei, die Frage ist eine andere.
  if (prozent <= 0) return `${kopf} ist nicht schneller als dein heutiges Niveau (rund ${heute}): wettkampfspezifische Einheiten dürfen es nutzen${km >= Z.ausdauerAbKm ? "; über diese Strecke entscheidet die Ausdauer" : ""}.`;
  if (prozent <= WETTKAMPFTEMPO_MAX_PROZENT) return `${kopf} liegt innerhalb von ${WETTKAMPFTEMPO_MAX_PROZENT} % deines heutigen Niveaus (rund ${heute}): wettkampfspezifische Einheiten dürfen es nutzen.`;
  return `${kopf} liegt mehr als ${WETTKAMPFTEMPO_MAX_PROZENT} % über deinem heutigen Niveau. Wettkampfspezifische Einheiten laufen darum in rund ${heute}; das Zieltempo kommt erst, wenn der Abstand unter ${WETTKAMPFTEMPO_MAX_PROZENT} % liegt.`;
}

// ── DIE RENNEINTEILUNG ───────────────────────────────────────────────────────

export type Renneinteilung = {
  km: number;
  spanne: Zeitspanne;
  /** Womit die Einteilung rechnet: das Ziel, wenn es in der Spanne liegt, sonst die Mitte oder das schnelle Ende. */
  tempoSek: number;
  zielSek: number | null;
  /** in: in der Spanne; schneller: vor dem schnellen Ende; langsamer: hinter dem langsamen. */
  ziel: "in" | "schneller" | "langsamer" | null;
};

/** Die Einteilung fuer eine flache Strecke. null = keine Spanne, oder zu viel Hoehe fuer eine flach gerechnete Zeit. */
export function renneinteilung(a: { strecke: Rennstrecke; zielSek: number | null; prognose: EigenePrognoseLage | null | undefined; schwellen: PerformanceSettings | null | undefined; ungeklaert?: readonly string[] }): Renneinteilung | null {
  if ((a.strecke.hoehenmeterJeKm ?? 0) > Z.maxHoehenmeterJeKm) return null;
  const s = laufStandort(a.strecke.km, a);
  if (!s) return null;
  const km = a.strecke.km;
  const ziel = a.zielSek == null ? null : a.zielSek < s.gut ? "schneller" : a.zielSek > s.tief ? "langsamer" : "in";
  const zeit = ziel === "in" ? (a.zielSek as number) : ziel === "schneller" ? s.gut : ziel === "langsamer" ? (a.zielSek as number) : s.mitte;
  return { km, spanne: { km, mitte: s.mitte, schnell: s.gut, langsam: s.tief }, tempoSek: zeit / km, zielSek: a.zielSek, ziel };
}

/** Bis zu welchem Kilometer gebremst angelaufen wird, und ab welchem es frei ist: rund ein Viertel und die letzten drei Zehntel. */
const abschnitte = (km: number) => ({ an: Math.max(1, Math.round(km * 0.25)), frei: Math.max(2, Math.round(km * 0.7)) });

/** «Die ersten 2 km nicht schneller als 4:06/km, dann gleichmässig um 4:01/km, ab km 5 schneller, wenn noch etwas da ist.» */
export function einteilungSatz(r: Renneinteilung): string {
  const { an, frei } = abschnitte(r.km);
  // Zwei Prozent langsamer als das Renntempo: der Anfang fuehlt sich frisch an und ist es nicht.
  const start = tempoText(Math.round(r.tempoSek * 1.02));
  const mitte = `gleichmässig um ${tempoText(r.tempoSek)}/km`;
  return `${an === 1 ? "Den ersten Kilometer" : `Die ersten ${an} km`} nicht schneller als ${start}/km, dann ${mitte}, ab km ${frei} schneller, wenn noch etwas da ist.`;
}

export function rennspanneSatz(r: Renneinteilung): string {
  return `${zeitspanneText(r.spanne)}, das sind ${tempospanneText(r.spanne)}`;
}

/** «Je Testzyklus (rund 4 Wochen) sind 1 bis 2.5 % zu erwarten …» — die Faustregel hinter den Monaten. */
export function zyklusSatz(l: Zielleiter): string {
  if (l.lage !== "aufbau" && l.lage !== "weit" && l.lage !== "ohneZahl") return "";
  if (l.hebel === "ausdauer") return "";
  const zahl = (x: number) => String(Number(x.toFixed(1)));
  const schwelle = l.ziel.art === "lauf" ? ` Für das Ziel braucht es eine Schwelle von rund ${tempoText(zielSchwellenpace(l.ziel) * 60)}/km.` : "";
  return `Je Testzyklus (rund ${TESTZYKLUS_WOCHEN} Wochen) sind ${zahl(l.jeZyklus[0])} bis ${zahl(l.jeZyklus[1])} % zu erwarten, eine Faustregel aus dem Trainingsalter.${schwelle}`;
}

/** Die ganze Leiter in Saetzen, ohne Ueberschrift: Standort, Abstand, Stufen, Renntag, Faustregel. */
export function leiterSaetze(l: Zielleiter): string[] {
  return [standortSatz(l), abstandSatz(l), l.lage === "aufbau" || l.lage === "weit" || l.lage === "ohneZahl" ? stufenSatz(l) : "", renntagSatz(l), zyklusSatz(l)].filter(Boolean);
}
