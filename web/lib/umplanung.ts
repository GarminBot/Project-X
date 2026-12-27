// Die Umplanung EINER Woche als eigener, kleiner Modellaufruf (Auftrag vom 22.12.2026, 8.2; R-06, R-108).
//
// ── WARUM ES DAS GIBT ──────────────────────────────────────────────────────
//
// Faellt unter der Woche eine Einheit aus, sagt der Athlet einen Fahrtag ab, verabredet er sich oder
// meldet er eine Beschwerde, ging bisher dieselbe Anfrage hinaus wie fuer die Wochenplanung: das ganze
// Dokument, alle Bloecke, der Plan bis zum Ende der Vorschau neu. Gemessen am 27.12.2026: 61 solche
// Laeufe in 30 Tagen, und an einem Beispiel wurden sieben Tage neu geschrieben, weil EINE Einheit
// ausgefallen war. Hier sieht das Modell die betroffene Woche, liefert nur die Tage, die sich aendern,
// und der Code laesst alles andere stehen.
//
// ── WAS GLEICH BLEIBT ──────────────────────────────────────────────────────
//
// Dieselben Eingaben, dieselbe Pruefung und dieselben Netze wie beim Neuaufbau: `baueLage` und
// `schreibePlan` (lib/plan.ts) rechnen fuer beide. Was die kleine Anfrage weglaesst, steht unten beim
// Namen (BLOECKE_WEG, REGELN_WEG): ein neuer Block oder eine neue Regel geht mit, bis jemand ihn hier
// eintraegt. Umgekehrt die Kapitel des Dokuments: hier steht, welche eine Umplanung braucht.
//
// Rein: keine Datenbank, keine Uhr. Den Ablauf macht lib/umplanungAblauf.ts.

import type { ExtractedWorkout } from "./phasePlan";
import type { PlanAdherenceDay } from "./plan";
import type { GemeinsamerTermin } from "./partnerTermine";
import { genauBisAm, sonntagDerWoche, wochenplanungFaellig, type PlanFenster } from "./planFenster";
import { normalisiereBeschwerden, offeneBeschwerden } from "./beschwerden";
import { QUALITAET_SESSION_TYPEN } from "./intensitaet";
import { abgesagteFahrtage } from "./verfuegbarkeit";
import { TAGESZEILE } from "./llm/eingabeGrenze";
import { shiftIsoDate, tageZwischenIso, weekdayShortZurich, wochenMontag } from "./time";

// ── Was passiert ist ───────────────────────────────────────────────────────

export type UmplanungAnlass = {
  art: "ausfall" | "fahrtag" | "verabredung" | "beschwerde";
  /** Der Tag, um den es geht. Bei einer Beschwerde heute. */
  datum: string;
  /** Eine Zeile fuer das Modell. */
  text: string;
  /** Beim Ausfall der Titel der Einheit: am Doppeltag sagt er, welche (ausgefalleneZeilen). */
  titel?: string;
};

const tagText = (iso: string) => `${weekdayShortZurich(iso)} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

/** Was seit dem letzten Plan dazwischenkam — aus dem Stand, nicht aus dem Anstoss: so geht nichts verloren, was zusammenkommt. */
export function umplanungsAnlaesse(e: {
  heute: string;
  /** Wann zuletzt geplant wurde, ganz oder nur eine Woche (zuletztGeplantAm). */
  zuletzt: Date | null;
  einhaltung: readonly PlanAdherenceDay[];
  /** R-61: bei so vielen Einheiten je Woche wird ein verpasster Tag uebersprungen, nicht nachgeholt. */
  hoheDichte?: boolean;
  termine: readonly Pick<GemeinsamerTermin, "datum" | "startTime" | "dauerMin" | "typ" | "status" | "mit" | "eingetragen" | "eigeneAbsage" | "geaendertAm">[];
  verfuegbarkeit?: unknown;
  beschwerden?: unknown;
}): UmplanungAnlass[] {
  const seither = (ms: number) => Number.isFinite(ms) && (e.zuletzt == null || ms > e.zuletzt.getTime());
  const raus: UmplanungAnlass[] = [];
  for (const a of e.hoheDichte ? [] : e.einhaltung) {
    // Dieselbe Bedingung wie der Ausloeser (planRefreshNeed): ohne Aufzeichnung ist nicht ausgefallen.
    if (a.date >= e.heute || !((a.outcome === "ausgefallen" && !a.ohneAufzeichnung) || a.outcome === "teilweise")) continue;
    if (e.zuletzt != null && e.zuletzt.getTime() >= Date.parse(`${shiftIsoDate(a.date, 1)}T00:00:00Z`)) continue;
    const was = a.outcome === "teilweise" ? `nur zum Teil gemacht${a.actual ? ` (${a.actual})` : ""}` : "ausgefallen";
    raus.push({ art: "ausfall", datum: a.date, titel: a.planned, text: `${tagText(a.date)}: «${a.planned}» ist ${was}.${a.note ? ` Rueckmeldung: «${a.note}».` : ""}` });
  }
  for (const f of abgesagteFahrtage(e.verfuegbarkeit, e.heute)) {
    if (!seither(Date.parse(f.am))) continue;
    raus.push({ art: "fahrtag", datum: f.datum, text: `${tagText(f.datum)}: Der Fahrtag ist abgesagt${f.grund ? ` (${f.grund})` : ""}.` });
  }
  for (const t of e.termine) {
    if (!t.eingetragen || t.datum < e.heute || !t.geaendertAm || !seither(t.geaendertAm.getTime())) continue;
    const weg = t.status === "abgesagt" || t.eigeneAbsage;
    const wie = [t.typ, t.startTime ? `${t.startTime} Uhr` : null, t.dauerMin ? `${t.dauerMin} Min` : null].filter(Boolean).join(", ");
    raus.push({
      art: "verabredung",
      datum: t.datum,
      text: weg ? `${tagText(t.datum)}: Die gemeinsame Einheit mit ${t.mit} ist abgesagt.` : `${tagText(t.datum)}: Die gemeinsame Einheit mit ${t.mit} (${wie}) ist neu oder geaendert.`,
    });
  }
  for (const b of offeneBeschwerden(normalisiereBeschwerden(e.beschwerden))) {
    if (!seither(Date.parse(b.geaendertAm))) continue;
    raus.push({ art: "beschwerde", datum: e.heute, text: `${tagText(e.heute)}: Beschwerde «${b.ort}» ist neu oder hat sich geaendert. Was sie sperrt, steht unter «Gemeldete Beschwerden».` });
  }
  return raus;
}

// ── Klein, voll oder gar nicht ─────────────────────────────────────────────

/**
 * Ab dieser Stunde bleibt der heutige Tag stehen, wenn nur Vergangenes der Anlass ist: der Athlet hat
 * den Tag im Morgengruss gelesen und ist vielleicht schon unterwegs.
 */
export const HEUTE_BLEIBT_AB_STUNDE = 10;

export type UmplanungsWeg =
  | { weg: "klein"; fenster: PlanFenster; anlaesse: UmplanungAnlass[] }
  /** Nichts mehr zu retten: die Woche ist vorbei. Der Plan bleibt, wie er ist. */
  | { weg: "keiner"; grund: string }
  /** Der Neuaufbau ist zustaendig. */
  | { weg: "voll"; grund: string };

export function umplanungsWeg(e: {
  anlaesse: readonly UmplanungAnlass[];
  jetzt: Date;
  heute: string;
  /** Die Stunde beim Athleten (0–23). */
  stunde: number;
  /** Der letzte Neuaufbau (planLastRegeneratedAt): er sagt, bis wohin genau geplant ist und ob die Wochenplanung faellig ist. */
  anker: Date | null;
  /** Heute ist schon etwas aufgezeichnet oder zurueckgemeldet: der Tag ist gelaufen. */
  heuteErledigt: boolean;
}): UmplanungsWeg {
  if (e.anlaesse.length === 0) return { weg: "voll", grund: "kein Anlass gefunden, der sich auf eine Woche beschraenkt" };
  if (wochenplanungFaellig(e.jetzt, e.anker).faellig) return { weg: "voll", grund: "die Wochenplanung ist faellig" };
  const montag = wochenMontag(e.heute);
  // Was in der Vorwoche ausfiel, ist verfallen; diese Woche hat der Sonntagabend schon mit dem Wissen geplant.
  const offen = e.anlaesse.filter((a) => a.art !== "ausfall" || a.datum >= montag);
  if (offen.length === 0) return { weg: "keiner", grund: "der Ausfall liegt in der letzten Woche" };

  const wochen = new Set(offen.map((a) => wochenMontag(a.art === "ausfall" ? e.heute : a.datum)));
  if (wochen.size > 1) return { weg: "voll", grund: "mehr als eine Woche ist betroffen" };
  const woche = [...wochen][0];
  if (woche !== montag) {
    // Eine spaetere Woche: ganz, mit dem Stand, den sie hat (genau oder Vorschau).
    return { weg: "klein", fenster: { von: woche, genauBis: genauBisAm(e.heute, e.anker), bis: sonntagDerWoche(woche) }, anlaesse: offen };
  }
  const nurVergangenes = offen.every((a) => a.art === "ausfall");
  const heuteBleibt = e.heuteErledigt || (nurVergangenes && e.stunde >= HEUTE_BLEIBT_AB_STUNDE);
  const von = heuteBleibt ? shiftIsoDate(e.heute, 1) : e.heute;
  // Eine Beschwerde gilt ab heute und fuer jeden Tag danach: am Sonntagabend, wenn die neue Woche schon
  // steht, gehoert sie dazu. Die Vorschau dahinter haelt die Sperre des Codes (lib/beschwerdenAblauf.ts).
  const genauBis = genauBisAm(e.heute, e.anker);
  const bis = offen.some((a) => a.art === "beschwerde") ? genauBis : sonntagDerWoche(e.heute);
  if (von > bis) return { weg: "keiner", grund: "von dieser Woche ist nichts mehr uebrig" };
  return { weg: "klein", fenster: { von, genauBis, bis }, anlaesse: offen };
}

// ── Die Zeilen der Woche ───────────────────────────────────────────────────

/** Eine Planzeile, soweit die Umplanung sie braucht. */
export type PlanZeile = {
  id: string;
  date: string;
  title: string;
  detail: string | null;
  slot: string | null;
  sessionTyp?: string | null;
  durationMin?: number | null;
  arbeitMin?: number | null;
  startTime?: string | null;
  watchEligible?: boolean | null;
  watchPlan?: { sport: string } | null;
  pinned?: boolean | null;
};

/** So viele Tage nach dem Fenster gehen als feste Tage in die Pruefung: harte Tage brauchen 48 h, auch ueber den Sonntag hinweg. */
export const ANSCHLUSS_TAGE = 3;

type Spanne = Pick<PlanFenster, "von" | "bis">;

/**
 * Die Tage, die sich aendern duerfen: die des Fensters ohne vereinbarte Einheit. Ein vereinbarter Tag
 * ist als Ganzes zu, auch die zweite Einheit daneben: was der Athlet abgemacht hat, baut niemand um.
 */
export function offeneTage(zeilen: readonly PlanZeile[], f: Spanne): Set<string> {
  const zu = new Set(zeilen.filter((z) => z.pinned === true).map((z) => z.date));
  const raus = new Set<string>();
  for (let d = f.von; d <= f.bis; d = shiftIsoDate(d, 1)) if (!zu.has(d)) raus.add(d);
  return raus;
}

/** Was die Umplanung nicht anfassen darf, aber sehen muss: die vereinbarten Tage der Woche und die ersten Tage danach. */
export function festeZeilen<Z extends PlanZeile>(zeilen: readonly Z[], f: Spanne): Z[] {
  return stehendeZeilen(zeilen, f, offeneTage(zeilen, f));
}

/** Die Einheiten, die ausfielen oder abgebrochen wurden, wie sie im Plan stehen. */
export function ausgefalleneZeilen<Z extends PlanZeile>(anlaesse: readonly UmplanungAnlass[], zeilen: readonly Z[]): Z[] {
  return anlaesse.filter((a) => a.art === "ausfall").flatMap((a) => zeilen.filter((z) => z.date === a.datum && z.title === a.titel));
}

/** Fiel eine harte Einheit aus? Dann ist zu pruefen, ob sie in dieser Woche noch Platz hat (Gezaehlt). */
export const harteFielAus = (anlaesse: readonly UmplanungAnlass[], zeilen: readonly PlanZeile[]): boolean =>
  ausgefalleneZeilen(anlaesse, zeilen).some((z) => QUALITAET_SESSION_TYPEN.has(z.sessionTyp ?? ""));

export function aenderbareZeilen<Z extends PlanZeile>(zeilen: readonly Z[], f: Spanne): Z[] {
  const offen = offeneTage(zeilen, f);
  return zeilen.filter((z) => offen.has(z.date));
}

/**
 * Was stehen bleibt, wenn an den Tagen `neu` geschrieben wird: jede andere Zeile der Woche, dazu die
 * ersten Tage danach. Als feste Zeilen (mit id) sehen Regeln und Netze sie, aendern sie aber nicht.
 */
export function stehendeZeilen<Z extends PlanZeile>(zeilen: readonly Z[], f: Spanne, neu: ReadonlySet<string>): Z[] {
  const anschluss = shiftIsoDate(f.bis, ANSCHLUSS_TAGE);
  return zeilen.filter((z) => z.date >= f.von && z.date <= anschluss && (z.pinned === true || !neu.has(z.date)));
}

/** Eine stehende Zeile in der Form, in der das Modell Einheiten liefert. */
export function alsVorschlag(z: PlanZeile): ExtractedWorkout {
  return {
    date: z.date,
    title: z.title,
    detail: z.detail ?? "",
    durationMin: z.durationMin ?? undefined,
    arbeitMin: z.arbeitMin ?? null,
    sessionTyp: (z.sessionTyp ?? undefined) as ExtractedWorkout["sessionTyp"],
    slot: z.slot === "am" || z.slot === "pm" ? z.slot : null,
    startTime: z.startTime ?? null,
    watchEligible: z.watchEligible ?? false,
    watchSport: (z.watchPlan?.sport ?? undefined) as ExtractedWorkout["watchSport"],
  };
}

/** Ein Tag als Text: gleich heisst, der Athlet und die Uhr saehen keinen Unterschied. */
const tagesbild = (zeilen: readonly ExtractedWorkout[], tag: string): string =>
  JSON.stringify(
    zeilen
      .filter((w) => w.date === tag)
      .map((w) => [
        w.slot ?? "",
        w.title.trim(),
        (w.detail ?? "").replace(/\s+/g, " ").trim(),
        w.durationMin ?? 0,
        w.arbeitMin ?? 0,
        w.sessionTyp ?? "",
        w.startTime ?? "",
        w.watchEligible ? (w.watchSport ?? "ja") : "",
      ])
      .sort(),
  );

/** Aus der Antwort nur die Tage, die offen sind und danach wirklich anders dastehen. */
export function wirklichGeaendert(bisher: readonly ExtractedWorkout[], antwort: readonly ExtractedWorkout[], offen: ReadonlySet<string>): ExtractedWorkout[] {
  const anders = new Set([...offen].filter((tag) => antwort.some((w) => w.date === tag) && tagesbild(bisher, tag) !== tagesbild(antwort, tag)));
  return antwort.filter((w) => anders.has(w.date));
}

/** Die Woche nach der Umplanung: die geaenderten Tage ganz neu, alle anderen Wort fuer Wort. */
export function fuehreZusammen(bisher: readonly ExtractedWorkout[], geaendert: readonly ExtractedWorkout[]): ExtractedWorkout[] {
  const tage = new Set(geaendert.map((w) => w.date));
  const platz = (w: ExtractedWorkout) => `${w.date}|${w.slot ?? ""}`;
  return [...bisher.filter((w) => !tage.has(w.date)), ...geaendert].sort((a, b) => (platz(a) < platz(b) ? -1 : platz(a) > platz(b) ? 1 : 0));
}

// ── Der schlanke Kontext ───────────────────────────────────────────────────

/** Bloecke, die eine Umplanung nicht braucht: der Anfang der Ueberschrift. */
export const BLOECKE_WEG: readonly string[] = [
  // Essen und Trinken plant der Tag, nicht die Woche.
  "Ernährung heute",
  "Ernaehrung: was jetzt dran ist",
  "Ernährungsplan (Woche)",
  "Ergaenzungsnahrung",
  "Eisen (",
  // Prognose und Fortschritt: sie bestimmen den Block, und der steht.
  "Wettkampfprognose",
  "Zielleiter",
  "Reiz-Bilanz",
  "Rad-Bestwerte",
  "Renneinteilung",
  "Moegliche Wettkaempfe im Kalender",
  // Die Liste, was vor einer ganzen Planung zu pruefen ist, und die Rotation der Formen je Datum.
  "Pflicht-Checkliste vor der Planung",
  "Schwellen-Format dieser Woche",
  "Session-Varianten",
  "Einheitenfamilien",
  // Die Woche steht darunter Tag fuer Tag (wochenBlock).
  "Trainingsplan",
];

/** Bloecke, die nur etwas sagen, wenn etwas ansteht: beginnt der Text so, faellt der Block weg. */
const OHNE_BEFUND: readonly { block: string; text: RegExp }[] = [
  { block: "Wiedereinstieg", text: /^Nicht aktiv/ },
  { block: "Fundamentphase", text: /^Keine Fundamentphase/ },
  { block: "Ueberlastung (", text: /^Unauffaellig/ },
  { block: "Energieverfuegbarkeit", text: /^Unauffaellig/ },
];

/** So weit zurueck reichen die Tageslisten. Was laenger wirkt, steht gerechnet in den Bloecken darunter. */
const TAGE_JE_BLOCK: readonly { block: string; tage: number }[] = [
  { block: "Letzte Trainings", tage: 14 },
  { block: "Gesundheitsdaten", tage: 7 },
];

/** Die Tageszeilen eines Blocks ab `ab`; Zeilen ohne Datum bleiben, eingerueckte gehoeren zu ihrem Tag. */
function nurSeit(block: string, ab: string): string {
  let weg = false;
  return block
    .split("\n")
    .filter((l) => {
      const tag = TAGESZEILE.exec(l)?.[1];
      if (tag) weg = tag < ab;
      else if (!/^\s+\S/.test(l)) weg = false;
      return !weg;
    })
    .join("\n");
}

export function schlankerKontext(kontext: string, heute: string): string {
  return kontext
    .split(/\n(?=## )/)
    .filter((b) => {
      const kopf = b.replace(/^## /, "");
      if (BLOECKE_WEG.some((n) => kopf.startsWith(n))) return false;
      const text = b.slice(b.indexOf("\n") + 1).trimStart();
      return !OHNE_BEFUND.some((o) => kopf.startsWith(o.block) && o.text.test(text));
    })
    .map((b) => {
      const t = TAGE_JE_BLOCK.find((x) => b.startsWith(`## ${x.block}`));
      return t ? nurSeit(b, shiftIsoDate(heute, -(t.tage - 1))) : b;
    })
    .join("\n");
}

// ── Der Systemtext ─────────────────────────────────────────────────────────

/** Planungsregeln, die eine Umplanung nicht betreffen: der Anfang der Zeile (lib/phasePlan.ts planSystemRahmen). */
export const REGELN_WEG: readonly string[] = [
  // Den Block und seine Beschreibung bestimmt die Wochenplanung.
  "- Setze die Periodisierung",
  "- KEINE ERFUNDENE VORGESCHICHTE",
  "- Bestimme selbst, in welcher Trainingsphase",
  "- Skizziere in macroOutlook",
  "- WIDERSPRECHENDE QUELLEN",
  "- Beschreibt der Kontext nur Prinzipien",
  // Ihr Block geht nicht mit.
  "- SESSION-VARIANTEN (",
];

/** Kapitel des Trainingsdokuments fuer jede Umplanung: Entscheidungslogik, Abstand und Streichreihenfolge, mehrere Sportarten, Doppeltage, was locker bleibt. */
export const KAPITEL_IMMER: readonly string[] = ["4.1", "5.5", "8.4", "15.1", "16.5.2"];
/** Dazu bei einer Beschwerde. */
export const KAPITEL_BESCHWERDE: readonly string[] = ["11.2", "11.3"];
/** Dazu bei Motocross. */
export const KAPITEL_MX: readonly string[] = ["16.4.1", "16.4.2", "16.4.4"];

/** Die Kapitel aus dem Dokument, in dessen Reihenfolge. */
export function kapitelAuszug(dokument: string, nummern: readonly string[]): string {
  return dokument
    .split(/\n(?=#{2,4} )/)
    .filter((t) => nummern.includes(/^#{2,4} (\d+(?:\.\d+)*)\.? /.exec(t)?.[1] ?? ""))
    .map((t) => t.replace(/\n---\s*$/, "").trimEnd())
    .join("\n\n");
}

const SO_PASST_DU_AN = `So passt du an:
- Du aenderst so wenig wie moeglich. Der Athlet hat sich auf diese Woche eingestellt, und jede Aenderung bekommt er als Nachricht. Ein Tag aendert sich nur, wenn das, was passiert ist, oder ein genannter Verstoss es verlangt. Bleibt die Woche am besten, wie sie ist, lieferst du eine leere Liste.
- Du lieferst NUR die Tage, die sich aendern. Jeder Tag, den du nicht nennst, bleibt Wort fuer Wort stehen.
- Ein Tag, den du nennst, wird GANZ ersetzt: hat er zwei Einheiten und eine davon bleibt, lieferst du beide und uebernimmst die bleibende woertlich.
- Verlegst du eine Einheit, uebernimmst du title, detail, durationMin und arbeitMin, wie sie dastehen, und aenderst nur, was am neuen Tag nicht passt. Der Tag, von dem sie weggeht, aendert sich mit: nenn auch ihn, sonst steht sie zweimal im Plan.
- Aenderbar sind nur die Tage unter «Diese Tage darfst du aendern». Vergangenes, Vereinbartes und die Woche danach bleiben.
- Fiel eine Schluesseleinheit aus oder nimmt ihr ein Termin den Tag, legst du sie auf einen anderen Tag dieser Woche, wenn der Abstand harter Tage und die Grenze unter «Wochenumfang» es zulassen. Sonst verfaellt sie, und die Woche laeuft normal weiter.
- Eine harte Einheit bleibt ganz, oder sie faellt weg: Einlaufen, Pausen, Zahl und Laenge der Wiederholungen kuerzt du nie, damit sie noch in die Woche passt. An die Stelle der langen Einheit tritt sie nie.
- Ist ein gemeinsamer Termin lang, ist er die lange Einheit dieser Woche: die eigene faellt weg, und ihr Tag wird locker und kurz oder frei.
- Fiel lockerer Umfang aus, geht er hoechstens anteilig in die lockeren Einheiten, die noch kommen, nie in eine harte und nie ueber die Grenze unter «Wochenumfang».`;

/** Der Systemtext: Rolle, die Kapitel, die Regeln der Planung ohne jene, die nur eine ganze Planung betreffen. */
export function umplanungSystem(rahmen: string, kapitel: string): string {
  const regeln = rahmen
    .slice(rahmen.indexOf("\nRegeln:\n") + "\nRegeln:\n".length)
    .split(/\n(?=- )/)
    .filter((z) => !REGELN_WEG.some((r) => z.startsWith(r)))
    .join("\n");
  return `Du bist ein erfahrener Trainingscoach. Der Trainingsplan dieses Athleten steht und gilt. Jetzt ist etwas dazwischengekommen, und du passt EINE Woche daran an.

Verbindliche fachliche Grundlage — halte dich daran, das ist das Trainingskonzept dieses Athleten:
<trainingswissenschaft>
${kapitel}
</trainingswissenschaft>

${SO_PASST_DU_AN}

Regeln fuer jede Einheit, die du lieferst, und fuer die Woche, wie sie danach dasteht:
${regeln}`;
}

// ── Die Frage ──────────────────────────────────────────────────────────────

/** Ein vergangener Tag der Woche, wie er gelaufen ist. */
const gelaufen = (a: PlanAdherenceDay) => {
  const was = a.outcome === "gemacht" ? `gemacht${a.actual ? ` (${a.actual})` : ""}` : a.outcome === "teilweise" ? `zum Teil gemacht${a.actual ? ` (${a.actual})` : ""}` : a.actual ? `${a.outcome} (${a.actual})` : a.outcome;
  return `- ${tagText(a.date)} (${a.date}): ${a.planned} → ${was}${a.note ? ` — «${a.note}»` : ""}`;
};

const kurzZeile = (z: PlanZeile) =>
  `- ${tagText(z.date)} (${z.date})${z.slot === "am" ? " morgens" : z.slot === "pm" ? " abends" : ""}: ${z.title}${z.durationMin ? `, ${z.durationMin} Min` : ""}${z.sessionTyp ? ` [${z.sessionTyp}]` : ""}`;

/** Eine stehende Einheit in genau der Form, in der das Modell sie zurueckgibt. */
const alsJson = (z: PlanZeile) => {
  const w = alsVorschlag(z);
  return JSON.stringify({
    date: w.date,
    title: w.title,
    detail: w.detail,
    durationMin: w.durationMin ?? null,
    arbeitMin: w.arbeitMin ?? null,
    watchEligible: w.watchEligible,
    watchSport: w.watchSport ?? null,
    slot: w.slot ?? null,
    startTime: w.startTime ?? null,
    sessionTyp: w.sessionTyp ?? null,
  });
};

/** Die Woche Tag fuer Tag, was passiert ist und was am bisherigen Plan nicht mehr passt. */
export function umplanungsFrage(e: {
  /** Der schlanke Kontext (schlankerKontext). */
  kontext: string;
  heute: string;
  fenster: PlanFenster;
  zeilen: readonly PlanZeile[];
  einhaltung: readonly PlanAdherenceDay[];
  anlaesse: readonly UmplanungAnlass[];
  /** Was der bisherige Plan nach dem Ereignis bricht (baueLage zaehlend). */
  verstoesse: readonly string[];
}): string {
  const { von, bis } = e.fenster;
  const montag = wochenMontag(von);
  const z: string[] = [e.kontext.trimEnd(), "", `## Die Woche ab ${tagText(montag)}, wie sie steht`];
  const vorbei = e.einhaltung.filter((a) => a.date >= montag && a.date < von);
  // Heute steht nur dort, wenn der Tag gelaufen ist und die Aenderung morgen beginnt.
  const heuteZeilen = von > e.heute ? e.zeilen.filter((x) => x.date === e.heute && x.date >= montag) : [];
  if (vorbei.length > 0 || heuteZeilen.length > 0) {
    z.push("Vorbei:", ...vorbei.map(gelaufen), ...heuteZeilen.filter((x) => !vorbei.some((a) => a.date === x.date)).map((x) => `${kurzZeile(x)} (heute, bleibt)`));
  }
  const fehlend = ausgefalleneZeilen(e.anlaesse, e.zeilen);
  if (fehlend.length > 0) z.push("Was ausfiel, im Wortlaut:", ...fehlend.map(alsJson));
  const fest = festeZeilen(e.zeilen, e.fenster).filter((x) => x.date <= bis);
  if (fest.length > 0) z.push("Vereinbart, bleibt:", ...fest.map(kurzZeile));
  z.push("Diese Tage darfst du aendern:");
  for (const d of offeneTage(e.zeilen, e.fenster)) {
    const amTag = e.zeilen.filter((x) => x.date === d);
    z.push(`${tagText(d)}:${amTag.length === 0 ? " noch nichts geplant" : ""}`, ...amTag.map(alsJson));
  }
  const danach = e.zeilen.filter((x) => x.date > bis && tageZwischenIso(bis, x.date) <= 7);
  if (danach.length > 0) z.push("Danach (nur zum Mitlesen):", ...danach.map(kurzZeile));

  z.push("", "## Was passiert ist", ...e.anlaesse.map((a) => `- ${a.text}`));
  if (e.verstoesse.length > 0) z.push("", "## Was am bisherigen Plan jetzt nicht mehr stimmt", ...e.verstoesse.map((v) => `- ${v}`));
  return `<athleten_kontext>\n${z.join("\n")}\n</athleten_kontext>\n\nPass die Woche von ${von} bis ${bis} an und liefere nur die Tage, die sich aendern.`;
}

/** Der Nachsatz fuer den einen zweiten Versuch. */
export function umplanungsKorrektur(geaendert: readonly ExtractedWorkout[], verstoesse: readonly string[]): string {
  const tage = [...new Set(geaendert.map((w) => tagText(w.date)))].join(", ");
  return (
    `\n\nDein erster Vorschlag${tage ? ` (geaendert: ${tage})` : " (nichts geaendert)"} haelt feste Vorgaben nicht ein:\n` +
    verstoesse.map((v) => `- ${v}`).join("\n") +
    "\nLiefere alle Tage noch einmal, die sich gegenueber dem stehenden Plan aendern, so dass die Vorgaben eingehalten sind."
  );
}

/**
 * Was der Code an einer Woche zaehlt. `fest` laesst die Untergrenze harter Einheiten nach Wochenstunden
 * weg: hat eine harte Einheit in der angebrochenen Woche keinen Platz mehr, VERFAELLT sie (5.5 Punkt 6).
 * Sonst verlangte der Code sie zurueck, und das Modell quetschte sie hinein: acht statt vierzehn Minuten
 * Einlaufen, am Tag nach dem langen Lauf (Probe vom 27.12.2026, neuer Termin am Samstag).
 *
 * `alle` nimmt die Untergrenze dazu, wenn eine harte Einheit ausfiel: dann ist zu pruefen, ob sie in dieser
 * Woche noch Platz hat. Fehlte sie schon vorher, ist das Sache der Wochenplanung und kein Grund, nach
 * einem ausgefallenen lockeren Lauf eine harte Einheit nachzulegen.
 */
export type Gezaehlt = { alle: readonly string[]; fest: readonly string[] };

/**
 * Braucht es den zweiten Versuch? Ja, wenn der Vorschlag etwas Festes bricht, was der stehende Plan
 * nicht brach, oder wenn er von dem, was nicht mehr stimmte, nichts behob. Was schon vorher so dastand
 * und weniger wurde, ist kein Grund, die Woche noch einmal anzufassen.
 */
export function nochEinVersuch(vorher: Gezaehlt, nachher: Gezaehlt): boolean {
  const alt = new Set(vorher.fest);
  return nachher.fest.some((v) => !alt.has(v)) || (vorher.alle.length > 0 && nachher.alle.length >= vorher.alle.length);
}

/** Ist `neu` besser als `alt`? Zuerst zaehlt, was fest ist. */
export function besser(neu: Gezaehlt, alt: Gezaehlt): boolean {
  return neu.fest.length < alt.fest.length || (neu.fest.length === alt.fest.length && neu.alle.length < alt.alle.length);
}
