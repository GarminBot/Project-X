// Krankheitszeichen aus Apples Symptom-Protokoll und der Koerpertemperatur —
// als Regel gerechnet, damit das Tages-Gate (lib/gating.ts) sie anwenden kann,
// ohne dass das Modell daran denken muss.
//
// Seit dem 31.10.2026 auch aus dem Chat: was der Athlet dem Coach erzaehlt
// ("Husten, Druck auf der Brust, muss beim Gehen Pausen machen"), traegt
// log_health_metric unter denselben Namen in die manuelle Zeile desselben
// Tages, und healthMerge vereinigt die Symptome aller Quellen. Vorher sah die
// Sperre nur Apples Protokoll — Fynn meldete am 26.09. genau das im Chat und
// bekam 20 Minuten spaeter Rad eingetragen, zwei Tage spaeter einen Longrun.
//
// Abschnitt 11.2 des Referenzdokuments: Symptome UNTERHALB des Halses (Fieber,
// Husten, Gliederschmerzen) heissen Trainingsstopp, bis 48 h symptomfrei;
// Symptome OBERHALB (Schnupfen, Halsweh, Kopfschmerzen) erlauben leichtes
// Training, aber keine Intensitaet. Welche Symptome wohin gehoeren, steht in
// lib/healthkit/typen.ts (SYMPTOME_UNTERHALB_HALS / _OBERHALB_HALS) — die
// Einordnung ueber die drei Beispiele des Dokuments hinaus ist unsere.
//
// OFFEN, BIS ER SICH GESUND MELDET (22.12.2026). Bis dahin verfiel ein Symptom
// ohne neuen Eintrag nach zwei bis drei Tagen. Ein Athlet hustete drei Wochen,
// der Coach strich am 19.12. jedes Training bis zur Abklaerung — und drei Tage
// spaeter stand wieder ein langer Lauf im Plan, weil niemand nachgetragen hatte.
// Schweigen heisst nicht gesund: ein Infektzeichen bleibt offen, bis eine
// Entwarnung dasteht (tagesDetail.symptomfrei, log_health_metric), und solange
// fragt der Coach nach. Die 48 h zaehlen ab der Entwarnung.
//
// EIN ZUSTAND MIT VIER STUFEN (Auftrag «Stabilisierung», 22.12.2026, R-122):
// krank → Freigabe offen → Wiedereinstieg → frei. Bis dahin lief die Sperre 48 h nach der
// Entwarnung von selbst ab, und danach stand sofort wieder alles im Plan. Seither:
//   - Frei gibt nur er: am zweiten Tag nach der Entwarnung fragt der Coach, ob er 48 Stunden
//     beschwerdefrei ist. Ohne Ja bleibt der Plan gesperrt. Gute Nachtwerte zaehlen nicht.
//   - Der Wiedereinstieg dauert so lange wie die Krankheit (STARTWERTE.krankheit), das erste
//     Drittel kurz. Intensitaet, Sprints, Antritte und schwere Kraft erst danach.
//   - Auch der Wochenumfang kommt in Stufen zurueck (Fynn, 28.12.2026): waehrend des
//     Wiedereinstiegs 60 bis 70 % seines Schnitts, danach noch einmal so lange 90 bis 100 %.
//     Hier stehen nur die Tage dazu (`rueckkehr`), die Minuten rechnet lib/wochenumfang.ts.
//   - Laenger als zehn Tage krank, oder die Symptome kommen nach dem Einstieg zurueck:
//     Intensitaet erst, wenn er eine Abklaerung durch eine Fachperson bestaetigt.
// Was das fuer die Planzeilen heisst, steht in lib/krankheitSperre.ts.
//
// Importfrei bis auf die Tabellen, ohne Datenbank pruefbar. Wer die Tage nicht
// ohnehin ueber HEALTH_CONTEXT_DAYS geladen hat, nimmt ladeKrankheitsLage
// (lib/krankheitLaden.ts) — mit drei Tagen gerechnet waere alles Offene weg. Wer sie geladen
// hat, gibt die aelteren Krankheitstage dazu (ladeKrankheitsVorgeschichte, KRANKHEIT_FENSTER_TAGE).

import type { TagesDetail } from "@/db/schema";
import { SYMPTOM_NAMEN, SYMPTOME_OBERHALB_HALS, SYMPTOME_UNTERHALB_HALS } from "./healthkit/typen";
import { STARTWERTE } from "./startwerte";

/** Ab hier gilt die Koerpertemperatur als Fieber (11.2: Fieber = unterhalb). */
export const FIEBER_AB_C = 38.0;
/** 11.2: "bis 48 h symptomfrei" — zwei volle Kalendertage ohne Symptom. */
export const SYMPTOMFREI_TAGE = STARTWERTE.krankheit.symptomfreiTage;
/**
 * So weit reichen die Gesundheitstage, die der Kontext ohnehin laedt (HEALTH_CONTEXT_DAYS). KEINE
 * Frist: vergangene Zeit gibt nicht frei (R-122). Bis zum 23.12.2026 fiel eine Krankheit nach 60
 * Tagen aus dem Fenster und galt als «frei», ohne dass er sich gemeldet haette. Seither kommen die
 * Tage davor dazu, an denen etwas zur Krankheit steht (lib/krankheitLaden.ts).
 */
export const KRANKHEIT_FENSTER_TAGE = 60;
/**
 * Erst Eintraege ab diesem Tag bleiben offen; aeltere verfallen nach der alten
 * Regel (unterhalb drei Tage, oberhalb heute und gestern).
 *
 * WARUM EIN STICHTAG: vorher konnte niemand eine Entwarnung eintragen. Ohne ihn
 * waeren beim Ausliefern Konten gesperrt, deren Husten oder Erbrechen Wochen her
 * ist und nie abgemeldet werden konnte (Produktion am 22.12.2026: fuenf Konten mit
 * Eintraegen seit Ende Oktober). Der Fall, um den es geht, ist vom 19.12.
 */
export const OFFEN_AB = "2026-12-19";
/**
 * Erst eine Entwarnung ab diesem Tag braucht seine Bestaetigung nach 48 h. Aeltere laufen
 * wie frueher von selbst ab: wer sich davor gesund gemeldet hat, wurde nie danach gefragt
 * und waere beim Ausliefern ploetzlich wieder gesperrt.
 */
export const FREIGABE_AB = "2026-12-24";

export type KrankheitsZustand = "frei" | "krank" | "freigabeOffen" | "wiedereinstieg";

/** Der gestufte Einstieg. Ohne Freigabe eine Annahme fuer die Planung: als kaeme sie so frueh wie moeglich. */
export type Einstiegsfenster = {
  /** Erster Tag mit Training (unterhalb des Halses) bzw. erster Tag des Wiedereinstiegs. */
  ab: string;
  /** Vor diesem Tag kurz und locker, danach locker. */
  kurzVor: string;
  /** Erster Tag nach dem Wiedereinstieg. */
  ende: string;
  /** Ab hier wieder Intensitaet, Sprints, Antritte und schwere Kraft; null = erst nach bestaetigter Abklaerung. */
  intensitaetAb: string | null;
  /** So viele Tage war er krank. */
  krankTage: number;
};

/**
 * Wie der Wochenumfang nach einer Krankheit zurueckkommt: zwei Stufen, jede so lang wie der
 * Wiedereinstieg. Ohne Freigabe eine Annahme fuer die Planung, wie das Einstiegsfenster.
 */
export type Rueckkehr = {
  /** Der erste Tag mit einem Zeichen. */
  von: string;
  /** Die Freigabe: erster Tag der ersten Stufe. */
  ab: string;
  /** Erster Tag der zweiten Stufe. */
  stufe2: string;
  /** Erster Tag danach. */
  ende: string;
  /** Der Umfang jeder Stufe als Anteil an seinem Schnitt. */
  anteile: readonly [number, number];
  /** Und davor, solange er krank ist: nichts unterhalb des Halses, sonst wie die erste Stufe. */
  davor: number;
};

export type KrankheitsLage = {
  lage: "keine" | "oberhalb" | "unterhalb";
  /** Die beteiligten Symptome mit Stufe und juengstem Tag, neueste zuerst. */
  symptome: string[];
  /** Hoechste beteiligte Temperatur, falls ueber der Fieber-Grenze. */
  fieberC: number | null;
  /** Der juengste Tag mit einem Zeichen der jeweiligen Lage. */
  letzterTag: string | null;
  /**
   * Bei "unterhalb": fruehestens ab diesem Tag wieder trainieren (ISO). Solange die
   * Krankheit offen ist, unter der Annahme "ab heute symptomfrei" — er wandert mit.
   */
  freiAb: string | null;
  /** Seit wann die Krankheit ohne Entwarnung offen ist; null, wenn nichts offen ist. */
  offenSeit: string | null;
  /** Steht fuer heute schon ein Infektzeichen da? Dann wird heute nicht nochmals gefragt. */
  heuteEingetragen: boolean;
  /** Offene Brust-, Atem- oder Herzbeschwerden ohne gemeldete aerztliche Abklaerung. */
  arztOffen: string[];
  /** Die Stufe des Zustands. `lage` ist "keine", sobald er freigegeben hat; der Wiedereinstieg laeuft dann noch. */
  zustand: KrankheitsZustand;
  einstieg: Einstiegsfenster | null;
  /** Intensitaet wartet auf eine Fachperson: laenger als zehn Tage krank, oder nach dem Einstieg zurueck. */
  abklaerung: "dauer" | "rueckkehr" | null;
  /** Gesund gemeldet, die 48 h sind um, sein Ja dazu fehlt noch: heute fragen. */
  freigabeFrage: boolean;
  /** Wann er freigegeben hat (Zeitstempel ISO) — daran erkennt die Planpflege, dass der Plan folgen muss. */
  freigegebenAm: string | null;
  /**
   * Der Aufbau des Wochenumfangs nach jeder Krankheit, die noch nachwirkt. Bleibt auch bei "frei"
   * stehen: die zweite Stufe beginnt erst nach dem Wiedereinstieg.
   */
  rueckkehr: Rueckkehr[];
  /** Tage, an denen er krank war oder erst wieder einstieg: ihre Wochen sind keine normalen (lib/wochenumfang.ts). */
  krankZeiten: { von: string; bis: string }[];
  /** Fertiger Satz fuer den Kontext; leer bei "keine". */
  text: string;
};

export const UNTERHALB_NAMEN: ReadonlySet<string> = new Set([...SYMPTOME_UNTERHALB_HALS].map((t) => SYMPTOM_NAMEN[t]).filter(Boolean));
export const OBERHALB_NAMEN: ReadonlySet<string> = new Set([...SYMPTOME_OBERHALB_HALS].map((t) => SYMPTOM_NAMEN[t]).filter(Boolean));

/**
 * Die Symptome, die der Coach aus dem Chat eintragen kann — genau die, die die
 * Sperre kennt (unterhalb zuerst). Feste Reihenfolge: die Liste steht im
 * Werkzeug-Schema, und das gehoert zum Prompt-Cache.
 */
export const KRANKHEITS_SYMPTOME: readonly string[] = [...UNTERHALB_NAMEN, ...OBERHALB_NAMEN];

/**
 * Die Tage mit einem Krankheitszeichen — ein Symptom aus der Liste (ober- oder
 * unterhalb des Halses) oder Fieber ab 38 °C. Fuer Rueckblicke ueber Wochen
 * (lib/fundament.ts, Kriterium 3: "ohne Krankheitswarnung danach"); fuer heute gilt
 * krankheitAus mit seinen Regeln. Dieselben Zeichen, dieselben Namen.
 */
export function krankheitsTage(tage: { date: string; tagesDetail?: TagesDetail | null }[]): string[] {
  const out = new Set<string>();
  for (const t of tage) {
    const td = t.tagesDetail;
    if (!td) continue;
    if (td.koerpertempC != null && td.koerpertempC >= FIEBER_AB_C) out.add(t.date);
    for (const name of Object.keys(td.symptome ?? {})) {
      if (UNTERHALB_NAMEN.has(name) || OBERHALB_NAMEN.has(name)) out.add(t.date);
    }
  }
  return [...out].sort();
}

/**
 * Kein Infektzeichen: Kopfschmerzen allein haben meist einen anderen Grund und
 * verfallen wie bisher nach einem Tag, statt offen zu bleiben.
 */
const VERFAELLT_IMMER: ReadonlySet<string> = new Set(["Kopfschmerzen"]);

/** Bei diesen gehoert der Rat dazu, aerztlich abzuklaeren (Herz und Lunge). */
export const ARZT_SYMPTOME: ReadonlySet<string> = new Set([
  "Engegefuehl/Schmerz in der Brust",
  "Atemnot",
  "Herzrasen/-stolpern",
  "Ausgelassener Herzschlag",
]);

/** Gehoert dieses Symptom zur strengeren Regel? (Fuer Rueckmeldungen ausserhalb von krankheitAus.) */
export function istUnterhalbDesHalses(name: string): boolean {
  return UNTERHALB_NAMEN.has(name);
}

const STUFE: Readonly<Record<number, string>> = { 1: "vorhanden", 2: "leicht", 3: "mittel", 4: "stark" };

function shift(iso: string, tage: number): string {
  const [j, m, t] = iso.split("-").map(Number);
  return new Date(Date.UTC(j, m - 1, t + tage)).toISOString().slice(0, 10);
}

/**
 * Offen, aber fuer heute nichts gesagt. Ein Auftrag zu FRAGEN: auf "noch nichts
 * eingetragen" hin schrieb das Chat-Modell den Husten vom 19.12. ungefragt fuer den
 * 22.12. fort (Modellprobe, 22.12.2026). "Im Chat", weil derselbe Kontext auch in den
 * Planlauf und in die Nachricht nach der Einheit geht.
 */
const HEUTE_OFFEN =
  "Wie es heute ist, hat er noch nicht gesagt: im Chat fragst du ihn das kurz in dieser Antwort (ausser er sagt es gerade oder du hast heute schon gefragt). " +
  "Fuer heute wird nur eingetragen, was er heute selbst sagt, nie ein alter Eintrag fortgeschrieben.";

const spaeter = (a: string, b: string): string => (a > b ? a : b);
const tageZwischen = (von: string, bis: string): number => Math.round((Date.parse(bis) - Date.parse(von)) / 86_400_000);
const tagKurz = (iso: string): string => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

/** Eine Krankheit: vom ersten bis zum letzten Zeichen, mit Entwarnung und Freigabe. */
type Episode = {
  von: string;
  bis: string;
  entwarnt: string | null;
  fruehestens: string | null;
  freigabe: string | null;
  /** Der Tag, an dem er die 48 h bestaetigt hat; die Freigabe kann einen Tag spaeter liegen. */
  bestaetigt: string | null;
  /** Tage dazwischen, an denen er gesund gemeldet war: sie zaehlen nicht als krank. */
  pause: number;
};

/**
 * Die Krankheiten, aelteste zuerst. Ein Zeichen VOR der Freigabe gehoert zur selben Krankheit,
 * eines danach ist eine neue. Bis zum 23.12.2026 zaehlten nur die 48 h nach der Entwarnung: wer
 * zehn Tage hustete, sich gesund meldete und zwei Tage spaeter wieder hustete, hatte ploetzlich
 * eine neue Krankheit von einem Tag, und der Einstieg dauerte drei statt zehn Tage.
 */
function episodenAus(zeichenTage: readonly string[], entwarnungen: readonly string[], bestaetigungen: readonly string[]): Episode[] {
  const bilde = (von: string, bis: string, pause = 0): Episode => {
    const entwarnt = entwarnungen.find((d) => d >= bis) ?? null;
    if (!entwarnt) return { von, bis, entwarnt: null, fruehestens: null, freigabe: null, bestaetigt: null, pause };
    // 11.2: zwei volle Tage symptomfrei, ab der ERSTEN Entwarnung (eine zweite "immer noch
    // gesund" verlaengert nichts), nie frueher als nach dem letzten Symptomtag gerechnet.
    const fruehestens = spaeter(shift(bis, SYMPTOMFREI_TAGE + 1), shift(entwarnt, SYMPTOMFREI_TAGE));
    const ja = entwarnt < FREIGABE_AB ? fruehestens : (bestaetigungen.find((d) => d >= shift(entwarnt, SYMPTOMFREI_TAGE)) ?? null);
    return { von, bis, entwarnt, fruehestens, freigabe: ja ? spaeter(fruehestens, ja) : null, bestaetigt: ja, pause };
  };
  const out: Episode[] = [];
  for (const tag of zeichenTage) {
    const letzte = out.at(-1);
    if (letzte && !(letzte.freigabe && tag >= letzte.freigabe)) {
      // Erst ab zwei Tagen nach der Entwarnung war dazwischen wirklich Ruhe.
      const frei = letzte.entwarnt ? tageZwischen(letzte.entwarnt, tag) : 0;
      out[out.length - 1] = bilde(letzte.von, tag, letzte.pause + (frei >= SYMPTOMFREI_TAGE ? frei : 0));
    } else out.push(bilde(tag, tag));
  }
  return out;
}

/** So lange war er krank: bis zur Entwarnung; ohne eine bis und mit heute. */
const krankTageVon = (e: Episode, heute: string): number => Math.max(1, (e.entwarnt ? tageZwischen(e.von, e.entwarnt) : tageZwischen(e.von, heute) + 1) - e.pause);
const einstiegsTage = (krankTage: number): number =>
  Math.min(STARTWERTE.krankheit.wiedereinstiegMaxTage, Math.max(STARTWERTE.krankheit.wiedereinstiegMinTage, krankTage));

/** Warum Intensitaet auf eine Fachperson wartet, oder null. Offen zaehlen nur die Tage mit einem Zeichen. */
function abklaerungsGrund(e: Episode, vorher: Episode | undefined, heute: string): "dauer" | "rueckkehr" | null {
  const belegt = (e.entwarnt ? tageZwischen(e.von, e.entwarnt) : tageZwischen(e.von, e.bis) + 1) - e.pause;
  if (belegt > STARTWERTE.krankheit.abklaerungNachTagen) return "dauer";
  if (vorher?.freigabe && vorher.freigabe <= e.von) {
    const ende = shift(vorher.freigabe, einstiegsTage(krankTageVon(vorher, heute)));
    if (e.von < shift(ende, STARTWERTE.krankheit.rueckfallTage)) return "rueckkehr";
  }
  return null;
}

/**
 * Seit wann die Freigabe gilt, als Zeitstempel: der Moment, in dem er Ja sagte — oder der Beginn des
 * Freigabetags, wenn er es am Tag davor sagte. Dann hatte sein Ja allein noch nichts geaendert, und
 * die Planpflege muss an diesem Tag nachziehen (lib/plan.ts planRefreshNeed).
 */
function freigabeStempel(e: Episode, tage: readonly { date: string; tagesDetail?: TagesDetail | null }[]): string | null {
  const gesagt = tage.find((t) => t.date === e.bestaetigt && t.tagesDetail?.gesundGemeldetAm)?.tagesDetail?.gesundGemeldetAm ?? null;
  return gesagt && e.freigabe! > e.bestaetigt! ? `${e.freigabe}T00:00:00.000Z` : gesagt;
}

function einstiegAus(ab: string, krankTage: number, abklaerung: "dauer" | "rueckkehr" | null, abgeklaertAm: string | null): Einstiegsfenster {
  const dauer = einstiegsTage(krankTage);
  const ende = shift(ab, dauer);
  return {
    ab,
    kurzVor: shift(ab, Math.ceil(dauer * STARTWERTE.krankheit.kurzAnteil - 1e-9)),
    ende,
    intensitaetAb: !abklaerung ? ende : abgeklaertAm ? spaeter(ende, abgeklaertAm) : null,
    krankTage,
  };
}

const rueckkehrAus = (von: string, ab: string, krankTage: number, unterhalb: boolean): Rueckkehr => {
  const dauer = einstiegsTage(krankTage);
  const anteile = unterhalb ? STARTWERTE.krankheit.umfangUnterhalb : STARTWERTE.krankheit.umfangOberhalb;
  return { von, ab, stufe2: shift(ab, dauer), ende: shift(ab, 2 * dauer), anteile, davor: unterhalb ? 0 : anteile[0] };
};

const ABKLAERUNG_WARUM = {
  dauer: `die Symptome dauerten laenger als ${STARTWERTE.krankheit.abklaerungNachTagen} Tage`,
  rueckkehr: "die Symptome kamen nach dem Wiedereinstieg zurueck",
} as const;

type Zeichen = { tag: string; name: string; text: string; tempC: number | null; unterhalb: boolean; verfaellt: boolean };

function zeichenAus(tag: string, td: TagesDetail): Zeichen[] {
  const alt = tag < OFFEN_AB;
  const out: Zeichen[] = [];
  const temp = td.koerpertempC;
  if (temp != null && temp >= FIEBER_AB_C) {
    out.push({ tag, name: "Fieber", text: `Fieber ${temp.toFixed(1)} °C (${tag})`, tempC: temp, unterhalb: true, verfaellt: alt });
  }
  for (const [name, stufe] of Object.entries(td.symptome ?? {})) {
    const unterhalb = UNTERHALB_NAMEN.has(name);
    if (!unterhalb && !OBERHALB_NAMEN.has(name)) continue;
    out.push({ tag, name, text: `${name} (${STUFE[stufe] ?? stufe}, ${tag})`, tempC: null, unterhalb, verfaellt: alt || VERFAELLT_IMMER.has(name) });
  }
  return out;
}

/**
 * `tage`: Gesundheitszeilen mit tagesDetail, Reihenfolge beliebig, auch mehrere je
 * Tag. Aelteres als KRANKHEIT_FENSTER_TAGE gehoert dazu, sonst endete eine offene Krankheit von selbst.
 *
 * Eine Entwarnung schliesst alles bis und mit ihrem Tag; ein Symptom an einem
 * spaeteren Tag oeffnet wieder. Meldet er sich am selben Tag erst gesund und dann
 * doch wieder krank, nimmt log_health_metric die Entwarnung zurueck.
 */
export function krankheitAus(tage: { date: string; tagesDetail?: TagesDetail | null }[], heute: string): KrankheitsLage {
  const relevant = tage
    .filter((t) => t.tagesDetail != null && t.date <= heute)
    .sort((a, b) => b.date.localeCompare(a.date));
  const zeichen = relevant.flatMap((t) => zeichenAus(t.date, t.tagesDetail!));
  // Neueste zuerst, wie die Tage.
  const entwarnungen = relevant.filter((t) => t.tagesDetail!.symptomfrei === true).map((t) => t.date);
  const entwarnt = (tag: string) => entwarnungen.length > 0 && entwarnungen[0] >= tag;
  const offen = zeichen.filter((z) => !z.verfaellt && !entwarnt(z.tag));

  // Bestaetigt hat er an jedem Tag, an dem er sich gesund meldete: die Meldung selbst kann einen
  // frueheren Tag nennen ("seit Montag beschwerdefrei"), gesagt hat er es an dem Tag mit dem Stempel.
  const bestaetigungen = relevant.filter((t) => t.tagesDetail!.symptomfrei === true || t.tagesDetail!.gesundGemeldetAm).map((t) => t.date);
  const aufsteigend = (l: readonly string[]) => [...new Set(l)].sort();
  const episoden = episodenAus(aufsteigend(zeichen.filter((z) => !z.verfaellt).map((z) => z.tag)), aufsteigend(entwarnungen), aufsteigend(bestaetigungen));
  const jetzt = episoden.at(-1);
  const gesperrt = jetzt != null && !(jetzt.freigabe && jetzt.freigabe <= heute);
  // Genannt wird, was seit der letzten Entwarnung davor kam: der Husten, von dem er sich gesund meldete,
  // steht nicht neben dem Fieber von heute. Fuer die Dauer zaehlt er weiter mit (episodenAus).
  const zuvorEntwarnt = jetzt ? (entwarnungen.find((d) => d >= jetzt.von && d < jetzt.bis) ?? "") : "";
  const betrifft = (z: Zeichen) => !z.verfaellt && gesperrt && z.tag >= jetzt!.von && z.tag > zuvorEntwarnt;

  /** Fruehester Tag wieder im Training, gerechnet, als kaeme sein Ja so frueh wie moeglich. */
  const freiNach = (z: Zeichen): string => {
    const nachSymptom = shift(z.tag, SYMPTOMFREI_TAGE + 1);
    if (z.verfaellt) return nachSymptom;
    if (!jetzt?.entwarnt) return spaeter(nachSymptom, shift(heute, SYMPTOMFREI_TAGE));
    return jetzt.freigabe ?? (jetzt.fruehestens! > heute ? jetzt.fruehestens! : shift(heute, 1));
  };
  const unterhalb = zeichen.filter((z) => z.unterhalb && (z.verfaellt ? freiNach(z) > heute : betrifft(z)));
  // Oberhalb: was gesperrt ist, dazu Verfallendes von heute oder gestern.
  const oberhalb = zeichen.filter((z) => !z.unterhalb && (z.verfaellt ? !entwarnt(z.tag) && z.tag >= shift(heute, -1) : betrifft(z)));

  const abklaerung = jetzt ? abklaerungsGrund(jetzt, episoden.at(-2), heute) : null;
  // Die Abklaerung gilt fuer das, was sie noetig machte: ein Arztbesuch am zweiten Tag sagt nichts
  // ueber Symptome, die danach noch zwei Wochen dauerten. Die Tage stehen neueste zuerst.
  const abklaerungAb = jetzt && (abklaerung === "dauer" ? shift(jetzt.von, STARTWERTE.krankheit.abklaerungNachTagen) : jetzt.von);
  const abgeklaertAm = abklaerungAb ? (relevant.find((t) => t.tagesDetail!.arztAbgeklaert === true && t.date >= abklaerungAb)?.date ?? null) : null;

  // Der laufende Wiedereinstieg nach der juengsten freigegebenen Krankheit.
  const nach = jetzt?.freigabe && !gesperrt ? einstiegAus(jetzt.freigabe, krankTageVon(jetzt, heute), abklaerung, abgeklaertAm) : null;
  const laufend = nach && !(nach.intensitaetAb && nach.intensitaetAb <= heute) ? nach : null;

  // ── WAS DER WOCHENUMFANG DAVON WISSEN MUSS (lib/wochenumfang.ts) ──
  const beteiligte = unterhalb.length > 0 ? unterhalb : oberhalb;
  // Als Annahme fuer die Planung: die Freigabe kommt so frueh wie moeglich.
  const annahme = gesperrt ? beteiligte.map(freiNach).reduce(spaeter, heute) : null;
  const warUnterhalb = (e: Episode) => zeichen.some((z) => !z.verfaellt && z.unterhalb && z.tag >= e.von && z.tag <= e.bis);
  const rueckkehr = episoden.flatMap((e) => {
    const ab = e === jetzt && gesperrt ? annahme : e.freigabe;
    const r = ab ? rueckkehrAus(e.von, ab, krankTageVon(e, heute), warUnterhalb(e)) : null;
    // Eine Woche ueber das Ende hinaus: die letzte Stufe kann mitten in der laufenden Woche enden.
    return r && heute < shift(r.ende, 7) ? [r] : [];
  });
  const krankZeiten = [
    ...episoden.map((e) => ({ von: e.von, bis: e.freigabe && !(e === jetzt && gesperrt) ? shift(e.freigabe, einstiegsTage(krankTageVon(e, heute)) - 1) : heute })),
    // Aeltere Zeichen bilden keine Krankheit mit Freigabe: der Tag selbst und die 48 h danach.
    ...zeichen.filter((z) => z.tag < OFFEN_AB && !VERFAELLT_IMMER.has(z.name)).map((z) => ({ von: z.tag, bis: shift(z.tag, SYMPTOMFREI_TAGE) })),
  ];

  const lage = unterhalb.length > 0 ? "unterhalb" : oberhalb.length > 0 ? "oberhalb" : "keine";
  if (lage === "keine") {
    const leer = { lage: "keine" as const, symptome: [], fieberC: null, letzterTag: null, freiAb: null, offenSeit: null, heuteEingetragen: false, arztOffen: [], freigabeFrage: false, rueckkehr, krankZeiten };
    const einstieg = laufend;
    if (!einstieg) {
      return { ...leer, zustand: "frei", einstieg: null, abklaerung: null, freigegebenAm: null, text: "" };
    }
    const wartet = einstieg.intensitaetAb == null;
    return {
      ...leer,
      zustand: "wiedereinstieg",
      einstieg,
      abklaerung: wartet ? abklaerung : null,
      freigegebenAm: freigabeStempel(jetzt!, relevant),
      text:
        `Wiedereinstieg nach der Krankheit (${einstieg.krankTage} ${einstieg.krankTage === 1 ? "Tag" : "Tage"} krank, freigegeben am ${jetzt!.freigabe}): ` +
        (heute < einstieg.kurzVor ? `bis und mit ${tagKurz(shift(einstieg.kurzVor, -1))} kurz und locker (hoechstens ${STARTWERTE.krankheit.kurzMaxMin} Minuten), ` : "") +
        (heute < einstieg.ende ? `bis und mit ${tagKurz(shift(einstieg.ende, -1))} nur locker. ` : "weiter nur locker. ") +
        `Auch der Wochenumfang kommt in Stufen zurueck; die Minuten rechnet der Code. ` +
        (wartet
          ? `Intensitaet, Sprints, Antritte und schwere Kraft erst, wenn er sagt, dass eine Fachperson es abgeklaert hat (${ABKLAERUNG_WARUM[abklaerung!]}); dann traegst du arztAbgeklaert ein.`
          : `Intensitaet, Sprints, Antritte und schwere Kraft wieder ab ${tagKurz(einstieg.intensitaetAb!)}`) +
        " Fragt er danach oder will er hart trainieren, sagst du ihm das einmal klar mit diesem Datum. Gute Nachtwerte verkuerzen es nicht.",
    };
  }

  // Je Symptom nur der juengste Eintrag: ueber Wochen staende derselbe Husten sonst zehnmal da.
  const beteiligt = new Map<string, string>();
  for (const z of zeichen) if ((unterhalb.includes(z) || oberhalb.includes(z)) && !beteiligt.has(z.name)) beteiligt.set(z.name, z.text);
  const symptome = [...beteiligt.values()];
  const temperaturen = unterhalb.map((z) => z.tempC).filter((t): t is number => t != null);
  const offenSeit = offen.at(-1)?.tag ?? null;
  const heuteEingetragen = offen[0]?.tag === heute;

  // Eine gemeldete Abklaerung deckt ab, was bis dahin schon da war. Kommt danach ein
  // anderes dieser Zeichen dazu, gilt der Rat wieder.
  const abgeklaert = relevant.find((t) => t.tagesDetail!.arztAbgeklaert === true)?.date ?? null;
  const arztOffen = [...new Set(offen.map((z) => z.name))].filter(
    (n) => ARZT_SYMPTOME.has(n) && !(abgeklaert && offen.some((z) => z.name === n && z.tag <= abgeklaert)),
  );

  // Verfallendes (Kopfweh von heute) neben einer schon freigegebenen Krankheit oeffnet diese nicht wieder.
  const gemeldet = gesperrt && jetzt!.entwarnt ? jetzt! : null;
  const freigabeFrage = gemeldet != null && !gemeldet.freigabe && gemeldet.fruehestens! <= heute;
  const zustand: KrankheitsZustand = gemeldet || (offenSeit && offen[0].tag < shift(heute, -1)) ? "freigabeOffen" : "krank";
  const offenSatz = offenSeit
    ? ` Offen seit ${offenSeit}, letzter Eintrag ${offen[0].tag}: das gilt, bis er sagt, dass er wieder gesund ist, auch ohne neuen Eintrag und auch nach einer Nacht mit guten Werten. ` +
      (heuteEingetragen ? "Fuer heute ist es eingetragen." : HEUTE_OFFEN)
    : gemeldet
      ? ` Gesund gemeldet am ${gemeldet.entwarnt}. ` +
        (freigabeFrage
          ? "Die 48 h sind um, seine Freigabe fehlt noch: frag ihn einmal am Tag in einem kurzen Satz, ob er seit 48 Stunden beschwerdefrei ist, und trag sein Ja mit log_health_metric symptomfrei ein. Bis dahin bleibt der Plan gesperrt; gute Nachtwerte oder vergangene Tage geben nicht frei."
          : `Die 48 h laufen noch; am ${gemeldet.fruehestens} fragst du ihn, ob er 48 Stunden beschwerdefrei war. Erst sein Ja gibt frei.`)
      : "";
  // Verfallendes (Kopfweh) hat keinen Einstieg.
  const einstieg = gesperrt ? einstiegAus(annahme!, krankTageVon(jetzt!, heute), abklaerung, abgeklaertAm) : laufend;
  const einstiegSatz = einstieg
    ? (gesperrt
        ? ` Danach gestuft: ${tageZwischen(einstieg.ab, einstieg.kurzVor)} ${tageZwischen(einstieg.ab, einstieg.kurzVor) === 1 ? "Tag" : "Tage"} kurz und locker, dann locker mit weniger Wochenumfang; `
        : " Der Wiedereinstieg nach der Krankheit davor laeuft noch: ") +
      (einstieg.intensitaetAb
        ? `Intensitaet, Sprints, Antritte und schwere Kraft fruehestens ab ${einstieg.intensitaetAb}.`
        : `Intensitaet, Sprints, Antritte und schwere Kraft erst nach bestaetigter Abklaerung durch eine Fachperson (${ABKLAERUNG_WARUM[abklaerung!]}).`)
    : "";
  const stand = { zustand, einstieg, abklaerung: einstieg && einstieg.intensitaetAb == null ? abklaerung : null, freigabeFrage, freigegebenAm: null, rueckkehr, krankZeiten };
  const arztSatz =
    arztOffen.length > 0
      ? ` Nicht aerztlich abgeklaert: ${arztOffen.join(", ")} — der Rat zur aerztlichen Abklaerung bleibt, bis er sagt, dass sie erfolgt ist, oder bis er symptomfrei ist.`
      : "";

  if (lage === "unterhalb") {
    const freiAb = unterhalb.map(freiNach).reduce(spaeter);
    return {
      lage,
      symptome,
      fieberC: temperaturen.length > 0 ? Math.max(...temperaturen) : null,
      letzterTag: unterhalb[0].tag,
      freiAb,
      offenSeit,
      heuteEingetragen,
      arztOffen,
      ...stand,
      text:
        `Symptome unterhalb des Halses (${symptome.join(", ")}) — Trainingsstopp, bis 48 h symptomfrei (Abschnitt 11.2); ` +
        `bei Symptomfreiheit ab ${shift(freiAb, -SYMPTOMFREI_TAGE)} fruehestens am ${freiAb} wieder locker einsteigen (Abschnitt 11, Return to Training).` +
        einstiegSatz +
        offenSatz +
        arztSatz,
    };
  }
  return {
    lage,
    symptome,
    fieberC: null,
    letzterTag: oberhalb[0].tag,
    freiAb: null,
    offenSeit,
    heuteEingetragen,
    arztOffen,
    ...stand,
    text: `Erkaeltungszeichen oberhalb des Halses (${symptome.join(", ")}) — leichtes Training moeglich, Intensitaet meiden (Abschnitt 11.2).${einstiegSatz}${offenSatz}`,
  };
}

/** Was heute zu fragen ist, oder null: nichts offen, oder er hat heute schon etwas gesagt. */
function nachfrageArt(k: KrankheitsLage, heute?: string): "freigabe" | "abklaerung" | "offen" | null {
  if (k.freigabeFrage) return "freigabe";
  // Wartet die Intensitaet auf eine Fachperson: nach dem Wiedereinstieg einmal die Woche fragen.
  if (k.zustand === "wiedereinstieg" && k.abklaerung && k.einstieg && heute && heute >= k.einstieg.ende && tageZwischen(k.einstieg.ende, heute) % 7 === 0) return "abklaerung";
  return k.offenSeit && !k.heuteEingetragen ? "offen" : null;
}

/** Dieselbe Frage als fester Satz an ihn, wenn keine Morgennachricht kommt (lib/krankheitsFrage.ts). */
export function krankheitsFrageText(k: KrankheitsLage, heute: string): string | null {
  const art = nachfrageArt(k, heute);
  if (art === "freigabe") return "Bist du seit 48 Stunden beschwerdefrei? Schreib es mir kurz. Bis dahin lasse ich deinen Plan gesperrt.";
  if (art === "abklaerung") return "Harte Einheiten warten noch auf die Abklärung durch eine Fachperson. Warst du schon dort, und was hat sie gesagt?";
  if (art === "offen") {
    const was = k.symptome.map((s) => s.replace(/\s*\([^()]*\)$/, "")).join(", ") || "krank";
    return `Du hast gemeldet: ${was}. Ist das noch da? Schreib es mir kurz. ${k.lage === "unterhalb" ? "Bis du 48 Stunden beschwerdefrei bist, plane ich kein Training." : "Bis du dich gesund meldest, plane ich nur Lockeres."}`;
  }
  return null;
}

/**
 * Die Zeile fuer die Morgennachricht, wenn eine Krankheit offen ist und er heute noch
 * nichts dazu gesagt hat — sonst null. Die Morgennachricht kommt einmal am Tag, damit
 * auch die Frage. Kommt sie nicht, fragt lib/krankheitsFrage.ts.
 */
export function krankheitsNachfrage(k: KrankheitsLage, heute?: string): string | null {
  const art = nachfrageArt(k, heute);
  if (art === "freigabe") {
    return (
      "Krankheit gesund gemeldet, die Freigabe fehlt noch: frag in EINEM kurzen Satz, ob er seit 48 Stunden beschwerdefrei ist. " +
      "Bis er das bestaetigt, bleibt der Plan gesperrt, auch nach einer Nacht mit guten Werten — kuendige kein Training an, als waere er frei."
    );
  }
  if (art === "abklaerung") {
    return "Krankheit: Intensitaet wartet auf die Abklaerung durch eine Fachperson. Frag in EINEM kurzen Satz, ob sie erfolgt ist und was sie ergeben hat.";
  }
  if (art == null) return null;
  return (
    `Krankheit offen seit ${k.offenSeit} (${k.symptome.join(", ")}), heute noch nichts dazu gehoert: frag in EINEM kurzen Satz, ob es noch da ist. ` +
    (k.lage === "unterhalb"
      ? "Bis er sich gesund meldet und 48 h symptomfrei ist, ist Trainingspause — kuendige kein Training an, als waere er gesund."
      : "Bis er sich gesund meldet, nur locker, nichts Intensives.") +
    (k.arztOffen.length > 0 ? ` Dazu der Rat, ${k.arztOffen.join(", ")} aerztlich abklaeren zu lassen.` : "")
  );
}
