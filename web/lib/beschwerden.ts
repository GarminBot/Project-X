// Gemeldete Beschwerden: Schmerz, Verletzung, Warnzeichen — als Struktur, an der
// der Plan haengt.
//
// ── DER ANLASS (15.11.2026) ────────────────────────────────────────────────
// Ein Athlet meldete am 12.11. einen Stich in der Wade. Der Coach sagte "Laufen
// bleibt gestrichen, eher ein bis zwei Wochen", stellte zwei Tage von Hand um und
// schrieb eine Notiz ins Gedaechtnis. Ab dem 17.11. stand der Plan von vor der
// Verletzung: VO2max-Intervalle, zwei Laeufe, ein Long Run von 108 Minuten, ein
// Feldtest. Die Notiz aendert keinen Plan und stoesst keine Neuplanung an; fuer
// gemeldeten Schmerz gab es keine Struktur (lib/injuryKriterien.ts ist eine
// Lastrechnung, lib/krankheit.ts kennt nur Krankheitszeichen).
//
// ── WAS HIER GILT (Trainingsgrundlagen 11.2, 11.3 und R-93, R-107) ──────────
//   - Schmerz bis 3 von 10 bei Belastung, am Morgen danach nicht schlechter und
//     der Alltag schmerzfrei: die Sportart bleibt erlaubt ("beobachten").
//   - Schmerz ueber 3, am Morgen danach schlechter oder schon das Gehen tut weh:
//     die betroffene Sportart pausiert, auch locker ("pause"). Ersatz mit weniger
//     Stossbelastung bei gleicher Zone und Dauer (15.4).
//   - Zurueck: zuerst nur Grundlage ("locker"), sobald der Alltag und ein einfacher
//     Belastungstest schmerzfrei sind. Intensitaet fruehestens nach einer
//     schmerzfreien Woche, Tests danach.
//   - Ueber zwei Wochen ohne Besserung: Abklaerung bei einer Fachperson empfehlen.
//   - Warnzeichen (Atemnot, Brustschmerz, Herzstolpern, Schwindel, Ohnmacht): keine
//     harte Einheit und kein Maximaltest, bis es abgeklaert oder eindeutig
//     abgeklungen ist — in jeder Sportart.
//   - Die App stellt nie eine Diagnose. `ort` beschreibt die Stelle, nicht die Ursache.
//
// ── CODE UND MODELL ────────────────────────────────────────────────────────
// Der Coach meldet, was der Athlet sagt (Werkzeug manage_injury). Die STUFE rechnet
// der Code aus den Angaben; strenger darf der Coach immer, lockerer nie. Was die
// Stufe sperrt, setzt der Code in jedem Schreibweg durch (wendeSperreAn): beim
// Melden sofort, vor jedem Neuaufbau, im Chat-Werkzeug und in der Planpflege. Der
// Coach entscheidet weiter, WIE die Woche ohne die Sportart aussieht — der Code
// garantiert nur, dass keine gesperrte Einheit im Plan steht.
//
// Rein und ohne Datenbank pruefbar. Importiert nur Typen und lib/sportFamilie.ts.

import type { Beschwerde, BeschwerdeMeldung, BeschwerdeStufe } from "@/db/schema";
import { sportFamilie, watchSportHinweis, type SportFamilie } from "./sportFamilie";

/** Bis zu diesem Schmerz bei Belastung (0–10) bleibt die Sportart erlaubt. */
export const SCHMERZ_GRENZE = 3;
/** So lange bleibt es nach einer Pause bei reiner Grundlage, bevor wieder Intensitaet moeglich ist ("1–2 schmerzfreie Wochen": die untere Grenze). */
export const LOCKER_MINDESTENS_TAGE = 7;
/** Ein Test fruehestens so viele Tage nach dem Abschluss ("Tests danach": erst eine Woche mit Intensitaet). Unsere Auslegung. */
export const TEST_NACH_ABSCHLUSS_TAGE = 7;
/** "Ueber zwei Wochen ohne Besserung": ab dann die Empfehlung zur Abklaerung. */
export const ABKLAERUNG_NACH_TAGEN = 14;
/** Nach so vielen Tagen ohne neue Meldung fragt der Coach von sich aus nach. */
export const NACHFRAGE_NACH_TAGEN = 3;
const VERLAUF_MAX = 20;
/** So viele offene Beschwerden gleichzeitig — mehr ist kein Trainingsthema mehr. */
export const OFFENE_MAX = 4;
const ERLEDIGTE_BEHALTEN = 6;
/** Wie weit zurueck der Beginn einer neuen Beschwerde liegen darf. */
const SEIT_HOECHSTENS_TAGE = 60;

/**
 * Die Sportarten, die eine Beschwerde sperren kann. "kraft" fehlt mit Absicht: Kraft
 * bleibt (R-68, Praevention erhoehen statt streichen), der Coach passt die Uebungen an.
 * Soll sie ganz ruhen, gibt es dafuer die Wochenregel {typ:"kraft", min:0, bis, grund}.
 */
export const BESCHWERDE_SPORTARTEN: readonly SportFamilie[] = ["lauf", "rad", "schwimmen", "fussball", "ski", "mx"];

/** Warnzeichen unter den Krankheitszeichen (Namen wie in lib/healthkit/typen.ts SYMPTOM_NAMEN). */
export const WARNZEICHEN_NAMEN: readonly string[] = [
  "Atemnot",
  "Engegefuehl/Schmerz in der Brust",
  "Herzrasen/-stolpern",
  "Ausgelassener Herzschlag",
  "Schwindel",
  "Ohnmacht",
];

const SPORT_NAME: Record<SportFamilie, string> = {
  lauf: "Laufen",
  rad: "Radfahren",
  schwimmen: "Schwimmen",
  kraft: "Kraft",
  fussball: "Fussball",
  ski: "Langlauf",
  mx: "Motocross",
  sonst: "Training",
};

const STRENGE: Record<BeschwerdeStufe, number> = { beobachten: 0, locker: 1, pause: 2 };

function shift(iso: string, tage: number): string {
  const [j, m, t] = iso.split("-").map(Number);
  return new Date(Date.UTC(j, m - 1, t + tage)).toISOString().slice(0, 10);
}

function tageZwischen(von: string, bis: string): number {
  return Math.round((Date.parse(`${bis}T00:00:00Z`) - Date.parse(`${von}T00:00:00Z`)) / 86_400_000);
}

const istTag = (s: unknown): s is string => {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

const istStufe = (s: unknown): s is BeschwerdeStufe => s === "pause" || s === "locker" || s === "beobachten";

/** "17.11." aus "2026-11-17" — fuer Texte an Athleten. */
export function tagKurz(iso: string): string {
  const [, m, t] = iso.split("-");
  return `${t}.${m}.`;
}

/** Fuer den Vergleich zweier Ortsangaben: klein, ohne Akzente, ß als ss. */
function falte(s: string): string {
  return s
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// ── Lesen ────────────────────────────────────────────────────────────────────

/**
 * Die gespeicherte Liste, geprueft. Was die Datenbank liefert, ist jsonb ohne Typ —
 * ein Eintrag, der nicht lesbar ist, faellt weg, statt die Sperre zu werfen.
 */
export function normalisiereBeschwerden(roh: unknown): Beschwerde[] {
  if (!Array.isArray(roh)) return [];
  const out: Beschwerde[] = [];
  for (const r of roh) {
    if (!r || typeof r !== "object") continue;
    const b = r as Record<string, unknown>;
    if (typeof b.id !== "string" || !b.id) continue;
    if (typeof b.ort !== "string" || !b.ort.trim()) continue;
    if (!istStufe(b.stufe) || !istTag(b.seit)) continue;
    const art = b.art === "warnzeichen" ? "warnzeichen" : "schmerz";
    const sportarten = Array.isArray(b.sportarten)
      ? [...new Set(b.sportarten.filter((s): s is SportFamilie => BESCHWERDE_SPORTARTEN.includes(s as SportFamilie)))]
      : [];
    if (art === "schmerz" && sportarten.length === 0 && b.stufe !== "beobachten") continue;
    const verlauf = Array.isArray(b.verlauf)
      ? (b.verlauf as unknown[]).filter((v): v is BeschwerdeMeldung => !!v && typeof v === "object" && istTag((v as { am?: unknown }).am))
      : [];
    out.push({
      id: b.id,
      art,
      ort: b.ort.trim().slice(0, 80),
      sportarten,
      stufe: b.stufe,
      seit: b.seit,
      stufeSeit: istTag(b.stufeSeit) ? b.stufeSeit : b.seit,
      verlauf,
      geaendertAm: typeof b.geaendertAm === "string" ? b.geaendertAm : `${b.seit}T00:00:00.000Z`,
      ...(istTag(b.ende) ? { ende: b.ende } : {}),
      ...(typeof b.endeGrund === "string" && b.endeGrund ? { endeGrund: b.endeGrund } : {}),
      ...(istTag(b.testAb) ? { testAb: b.testAb } : {}),
      ...(istTag(b.abklaerungEmpfohlenAm) ? { abklaerungEmpfohlenAm: b.abklaerungEmpfohlenAm } : {}),
    });
  }
  return out;
}

/** Die offenen Beschwerden (ohne Ende). */
export function offeneBeschwerden(liste: readonly Beschwerde[]): Beschwerde[] {
  return liste.filter((b) => !b.ende);
}

/** Der Zeitpunkt der letzten Aenderung, die den Plan betrifft — fuer planRefreshNeed. */
export function beschwerdenGeaendertAm(roh: unknown): Date | null {
  let max = 0;
  for (const b of normalisiereBeschwerden(roh)) {
    const t = Date.parse(b.geaendertAm);
    if (Number.isFinite(t) && t > max) max = t;
  }
  return max > 0 ? new Date(max) : null;
}

// ── Die Sperre ───────────────────────────────────────────────────────────────

export type SperrGrund = { stufe: "pause" | "locker"; ort: string; id: string; seit: string; stufeSeit: string; art: "schmerz" | "warnzeichen" };

export type Sperre = {
  /** Je Sportart-Familie die strengste geltende Stufe. */
  familien: Map<SportFamilie, SperrGrund>;
  /** Ein Warnzeichen: in KEINER Sportart eine harte Einheit oder ein Test ("locker"), oder gar kein Training ("pause"). */
  alle: SperrGrund | null;
  /** Nach einem Abschluss: ein Test in dieser Familie fruehestens ab dem Tag. */
  testAb: Map<SportFamilie, { ab: string; ort: string }>;
  leer: boolean;
};

/**
 * Was die gemeldeten Beschwerden heute sperren.
 *
 * Laufen zieht Fussball mit: wer nicht joggen kann, kann nicht Fussball spielen.
 * Umgekehrt gilt das nicht — eine Prellung vom Zweikampf sperrt nicht jeden Lauf,
 * das entscheidet der Coach ueber `sportarten`.
 */
export function sperreAus(liste: readonly Beschwerde[], heute: string): Sperre {
  const familien = new Map<SportFamilie, SperrGrund>();
  const testAb = new Map<SportFamilie, { ab: string; ort: string }>();
  let alle: SperrGrund | null = null;
  const strenger = (a: SperrGrund | undefined | null, b: SperrGrund) => !a || STRENGE[b.stufe] > STRENGE[a.stufe];
  for (const b of liste) {
    if (b.ende) {
      if (b.testAb && b.testAb > heute) {
        for (const f of mitGekoppelten(b.sportarten as SportFamilie[])) {
          const alt = testAb.get(f);
          if (!alt || b.testAb > alt.ab) testAb.set(f, { ab: b.testAb, ort: b.ort });
        }
      }
      continue;
    }
    if (b.stufe === "beobachten") continue;
    const grund: SperrGrund = { stufe: b.stufe, ort: b.ort, id: b.id, seit: b.seit, stufeSeit: b.stufeSeit, art: b.art };
    if (b.art === "warnzeichen") {
      if (strenger(alle, grund)) alle = grund;
      continue;
    }
    for (const f of mitGekoppelten(b.sportarten as SportFamilie[])) {
      if (strenger(familien.get(f), grund)) familien.set(f, grund);
    }
  }
  return { familien, alle, testAb, leer: familien.size === 0 && alle == null && testAb.size === 0 };
}

function mitGekoppelten(familien: readonly SportFamilie[]): SportFamilie[] {
  const s = new Set(familien);
  if (s.has("lauf")) s.add("fussball");
  return [...s];
}

// ── Welche Sportart ist eine Planzeile? ──────────────────────────────────────

export type SperrZeile = {
  date: string;
  title: string;
  detail?: string | null;
  sessionTyp?: string | null;
  durationMin?: number | null;
  arbeitMin?: number | null;
  /** Sportart der Uhr (watchPlan.sport bzw. NormalisierbarerTag.watchSport). */
  watchSport?: string | null;
  watchEligible?: boolean | null;
  outcome?: string | null;
};

const HAUPTSPORT_FAMILIE: Record<string, SportFamilie | null> = {
  laufsport: "lauf",
  radsport: "rad",
  mtb: "rad",
  hyrox: "lauf",
  fussball: "fussball",
  ski: "ski",
  // Triathlon, Fitness und MX tragen mehrere Ausdauersportarten: kein Rueckschluss.
  triathlon: null,
  fitness: null,
  mx: null,
};

const LAUF_IM_TEXT = /(\d\s?(?:min)?\/\s?km\b|\bmin\/km\b|schrittfrequenz|schritte\s?\/\s?min|\beinlaufen\b|\bauslaufen\b|\beintraben\b|\bsteigerungsl(?:ä|ae)uf|\blaufband\b|\bstrides?\b|\b(?:halb)?marathon\b)/i;
const RAD_IM_TEXT = /(trittfrequenz|\bu\/min\b|\brpm\b|wiegetritt|\bftp\b|\bergometer\b|\bpeloton\b|\bzwift\b|\brolle\b|\bspinning\b)/i;
const SCHWIMM_IM_TEXT = /(\bbahnen\b|\bkraul|\bschwimm)/i;
// Dehnen, Beweglichkeit, Spazieren: keine Belastung, die eine Sperre meint. Ohne
// diese Ausnahme las die Probe an echten Planzeilen "30 Min Stretching nach dem
// Lauf" als Lauf (das Wort steht in der Beschreibung).
const SCHONEND_IM_TITEL = /(stretch|dehn|mobili|yoga|faszien|blackroll|beweglich|spazier|meditation|atem(?:ü|ue)bung)/i;

/** Eine Einheit ohne Belastung (Dehnen, Beweglichkeit) — eine Sperre fasst sie nie an. */
export function istSchonendeZeile(z: Pick<SperrZeile, "title">): boolean {
  return SCHONEND_IM_TITEL.test(z.title);
}

/**
 * Der Teil des Titels, der sagt, WAS die Einheit ist. Was nach "statt", "vor", "nach"
 * oder in Klammern steht, ist Zusammenhang: "Lockeres Rad Z2 — Tag vor dem Long Run"
 * ist eine Radfahrt, "Lockerer Lauf (Ersatz für MX)" ein Lauf.
 */
function titelKopf(title: string): string {
  const kopf = title.split(/\s(?:statt|vor|nach)\s|\(/i)[0].trim();
  return kopf || title;
}

function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-zäöüß0-9]+/)
    .filter(Boolean);
}

// Woerter, die lib/sportFamilie.ts nicht kennt, in Plantiteln aber die Sportart sind.
// Gefunden am Test dieser Datei: "Lockere Ausfahrt" galt bei einem Laeufer als Lauf
// (Rueckfall auf die Hauptsportart) und waere in einer Laufpause ersetzt worden.
const ZUSATZ_WOERTER: [SportFamilie, RegExp][] = [
  ["rad", /^(ausfahrt\w*|longride|spinning|rollentraining|ergometer|peloton|indoorcycling)$/],
  ["lauf", /^(halbmarathon|marathon|jogging|traben|intervalllauf)$/],
];

/** Alle Sportart-Familien, die ein Text nennt — je Wort geprueft wie in lib/sportFamilie.ts. */
function familienImText(text: string | null | undefined): Set<SportFamilie> {
  const out = new Set<SportFamilie>();
  if (!text) return out;
  for (const t of tokens(text)) {
    const f = sportFamilie(t) ?? ZUSATZ_WOERTER.find(([, re]) => re.test(t))?.[0] ?? null;
    if (f && f !== "sonst") out.add(f);
  }
  return out;
}

/**
 * Die Sportart-Familien einer Planzeile und ob sie sicher sind.
 *
 * Planzeilen tragen keine Sportart-Spalte. Gelesen wird in dieser Reihenfolge: der
 * Titel und die Sportart der Uhr, sonst eindeutige Zeichen im Text (eine Pace je
 * Kilometer ist ein Lauf, eine Trittfrequenz eine Radfahrt), sonst die
 * Hauptsportart. Kraft erkennt der Typ. Eine gemischte Zeile ("Kraft + Ausfahrt")
 * traegt mehrere Familien.
 */
export function familienDerZeile(z: SperrZeile, hauptsport?: string | null): { familien: Set<SportFamilie>; sicher: boolean } {
  // Erst der Kopf des Titels; nennt er keine Sportart, der ganze Titel.
  let ausTitel = familienImText(titelKopf(z.title));
  if (ausTitel.size === 0) ausTitel = familienImText(z.title);
  const uhr = watchSportHinweis(z.watchSport ?? null);
  const ausUhr = uhr ? sportFamilie(uhr) : null;
  if (ausUhr && ausUhr !== "sonst") ausTitel.add(ausUhr);
  if (z.sessionTyp === "kraft") ausTitel.add("kraft");
  // Nennt der Titel nur Kraft, die Zeile ist aber eine Ausdauereinheit ("Grundlage
  // morgens + Maximalkraft abends" als z1z2), sagt er ueber die Ausdauer nichts.
  const nurKraft = ausTitel.size === 1 && ausTitel.has("kraft") && z.sessionTyp !== "kraft" && istAusdauerTyp(z.sessionTyp);
  if (ausTitel.size > 0 && !nurKraft) return { familien: ausTitel, sicher: true };

  const detail = `${z.title} ${z.detail ?? ""}`;
  const ausZeichen = new Set<SportFamilie>();
  if (LAUF_IM_TEXT.test(detail)) ausZeichen.add("lauf");
  if (RAD_IM_TEXT.test(detail)) ausZeichen.add("rad");
  if (SCHWIMM_IM_TEXT.test(detail)) ausZeichen.add("schwimmen");
  if (ausZeichen.size === 1) return { familien: nurKraft ? new Set([...ausZeichen, "kraft" as const]) : ausZeichen, sicher: true };

  // Der Text nennt genau EINE Sportart (ohne Kraft — "nach der Kraft locker auslaufen").
  const ausDetail = familienImText(detail);
  ausDetail.delete("kraft");
  if (ausZeichen.size === 0 && ausDetail.size === 1) return { familien: ausDetail, sicher: false };

  const haupt = hauptsport ? (HAUPTSPORT_FAMILIE[hauptsport] ?? null) : null;
  if (haupt && istAusdauerTyp(z.sessionTyp)) return { familien: new Set(nurKraft ? [haupt, "kraft" as const] : [haupt]), sicher: false };
  return { familien: nurKraft ? new Set<SportFamilie>(["kraft"]) : new Set(), sicher: false };
}

const istAusdauerTyp = (typ: string | null | undefined): boolean => typ === "z1z2" || typ === "schwelle" || typ === "hit" || typ == null || typ === "";

/** So beginnen die Titel, die wendeSperreAn selbst schreibt (ersatzFuer). */
const ERSATZ_TITEL = /^(Locker aufs Rad statt |Ersatz ohne |Locker statt «|Pause — )/;
const TEST_IM_TITEL = /\b(feldtest|leistungstest|rampentest|stufentest|laktattest|ftp-?test|css-?test|cooper-?test|maximaltest|zeitfahren|time ?trial|testlauf|test)\b/i;

/** Ein Leistungstest — am Titel erkannt, nie am Text ("nach dem Test locker" steht in vielen Beschreibungen). */
export function istTestZeile(z: Pick<SperrZeile, "title">): boolean {
  return TEST_IM_TITEL.test(z.title) && !ERSATZ_TITEL.test(z.title);
}

const istHart = (z: SperrZeile): boolean => z.sessionTyp === "schwelle" || z.sessionTyp === "hit" || istTestZeile(z);

// ── Die Sperre anwenden ──────────────────────────────────────────────────────

export type SperrErsatz = {
  title: string;
  detail: string;
  sessionTyp: string;
  durationMin: number | null;
  arbeitMin: null;
  watchSport: string | null;
  watchEligible: boolean;
};

export type SperrAenderung<T> = {
  zeile: T;
  ersatz: SperrErsatz;
  /** Kurz fuer Protokoll und Werkzeug-Rueckmeldung: "17.11. «VO2max …» → locker aufs Rad". */
  text: string;
};

export type SperrErgebnis<T> = {
  /** Die Zeilen nach der Sperre (dieselbe Reihenfolge; geaenderte tragen den Ersatz). */
  zeilen: T[];
  geaendert: SperrAenderung<T>[];
  /** Feste Termine und Wettkampftage, die in die Sperre fallen — der Code fasst sie nicht an. */
  fest: { date: string; title: string; grund: string }[];
};

export type SperrOptionen = {
  heute: string;
  hauptsport?: string | null;
  /**
   * Womit eine pausierte Laufeinheit ersetzt wird: "rad", wenn der Athlet Rad faehrt
   * (Sportart im Profil oder eine Fahrt in den letzten Wochen), sonst "offen".
   */
  ersatz?: "rad" | "offen";
};

const kurzTitel = (t: string): string => {
  const s = t.replace(/\s+/g, " ").trim();
  return s.length > 60 ? `${s.slice(0, 57)}…` : s;
};

/** Ist diese Zeile von einer Sperre betroffen — und von welcher? */
function sperrGrundFuer(z: SperrZeile, sperre: Sperre, opts: SperrOptionen): { grund: SperrGrund; familie: SportFamilie | null } | null {
  const typ = z.sessionTyp ?? null;
  if (typ === "ruhe" || istSchonendeZeile(z)) return null;
  // Ein Warnzeichen gilt fuer jede Sportart. Kraft bleibt aussen vor: gesperrt sind
  // harte Ausdauereinheiten und Tests, die Kraft beurteilt der Coach mit dem Athleten.
  if (sperre.alle && typ !== "kraft") {
    if (sperre.alle.stufe === "pause") return { grund: sperre.alle, familie: null };
    if (istHart(z)) return { grund: sperre.alle, familie: null };
  }
  if (sperre.familien.size === 0) return null;
  const { familien } = familienDerZeile(z, opts.hauptsport);
  let treffer: { grund: SperrGrund; familie: SportFamilie } | null = null;
  for (const f of familien) {
    const g = sperre.familien.get(f);
    if (g && (!treffer || STRENGE[g.stufe] > STRENGE[treffer.grund.stufe])) treffer = { grund: g, familie: f };
  }
  // Unbekannte Sportart bei einer Ausdauereinheit: im Zweifel betroffen, wenn eine
  // Ausdauersportart gesperrt ist — eine lockere Ersatzeinheit zu viel ist harmlos,
  // ein Intervall-Lauf auf einer verletzten Wade nicht.
  if (!treffer && familien.size === 0 && istAusdauerTyp(typ) && typ !== "kraft") {
    for (const f of ["lauf", "rad", "schwimmen", "ski"] as const) {
      const g = sperre.familien.get(f);
      if (g && (!treffer || STRENGE[g.stufe] > STRENGE[treffer.grund.stufe])) treffer = { grund: g, familie: f };
    }
  }
  if (!treffer) return null;
  if (treffer.grund.stufe === "pause") return treffer;
  // "locker": nur harte Einheiten und Tests weichen.
  return istHart(z) ? treffer : null;
}

function ersatzFuer(z: SperrZeile, g: SperrGrund, familie: SportFamilie | null, opts: SperrOptionen, sperre: Sperre): SperrErsatz {
  const dauer = z.durationMin != null && z.durationMin > 0 ? z.durationMin : null;
  const dauerText = dauer != null ? `${dauer} Min` : "Die geplante Zeit";
  const alt = kurzTitel(z.title);
  const stelle = g.ort;

  if (g.art === "warnzeichen") {
    if (g.stufe === "pause") {
      return {
        title: `Pause — ${stelle}`,
        detail:
          `Kein Training, bis «${stelle}» ärztlich abgeklärt oder eindeutig abgeklungen ist. Ersetzt «${alt}». ` +
          `Sag mir, sobald du mehr weisst — dann stelle ich den Plan wieder um.`,
        sessionTyp: "ruhe",
        durationMin: 0,
        arbeitMin: null,
        watchSport: null,
        watchEligible: false,
      };
    }
    return {
      title: `Locker statt «${alt}»`,
      detail:
        `${dauerText} locker im Grundlagenbereich, ohne harte Abschnitte. Die harte Einheit wartet, bis «${stelle}» ärztlich abgeklärt ` +
        `oder eindeutig abgeklungen ist. Kommt es unterwegs wieder, hör sofort auf.`,
      sessionTyp: "z1z2",
      durationMin: dauer,
      arbeitMin: null,
      watchSport: z.watchSport ?? null,
      watchEligible: false,
    };
  }

  const sport = familie ? SPORT_NAME[familie] : "Training";
  if (g.stufe === "locker") {
    const ab = shift(g.stufeSeit, LOCKER_MINDESTENS_TAGE);
    return {
      title: `Locker statt «${alt}»`,
      detail:
        `${dauerText} locker im Grundlagenbereich. Nach der Pause wegen «${stelle}» kommt zuerst nur Grundlage: ` +
        `harte Einheiten und Tests frühestens ab ${tagKurz(ab)}, wenn es bis dahin schmerzfrei bleibt. Meldet sich die Stelle, hör auf und sag es mir.`,
      sessionTyp: "z1z2",
      durationMin: dauer,
      arbeitMin: null,
      watchSport: z.watchSport ?? null,
      watchEligible: false,
    };
  }

  // Pause: Ersatz mit weniger Stossbelastung, gleiche Dauer, locker (15.4). Rad nur,
  // wenn Rad nicht selbst gesperrt ist und der Athlet eines hat.
  const radFrei = !sperre.familien.has("rad") && familie !== "rad";
  if (radFrei && opts.ersatz === "rad") {
    return {
      title: `Locker aufs Rad statt ${sport} — ${stelle}`,
      detail:
        `${dauerText} locker auf dem Rad statt «${alt}»: ${sport} pausiert wegen «${stelle}». Gleichmässig im Grundlagenbereich, ` +
        `ohne Antritte und ohne Wiegetritt. Spürst du die Stelle dabei, hör auf und sag es mir.`,
      sessionTyp: "z1z2",
      durationMin: dauer,
      arbeitMin: null,
      watchSport: "cycling",
      watchEligible: false,
    };
  }
  return {
    title: `Ersatz ohne ${sport} — ${stelle}`,
    detail:
      `${dauerText} locker mit etwas, das die Stelle nicht belastet (zum Beispiel Rad, Crosstrainer oder Schwimmen — was du hast) statt «${alt}»: ` +
      `${sport} pausiert wegen «${stelle}». Geht davon nichts schmerzfrei, ist heute frei. Sag mir, was du gemacht hast.`,
    sessionTyp: "z1z2",
    durationMin: dauer,
    arbeitMin: null,
    watchSport: null,
    watchEligible: false,
  };
}

/** Der Code hat diese Zeile schon ersetzt — sie wird nicht noch einmal angefasst. */
const istSchonErsatz = (z: SperrZeile): boolean => ERSATZ_TITEL.test(z.title);

/**
 * Die Sperre auf eine Zeilenliste anwenden. Rein: der Aufrufer schreibt.
 *
 * Nicht angefasst werden: vergangene Tage, Zeilen mit Ergebnis (erledigt,
 * ausgefallen), Ruhetage, und feste Termine oder Wettkampftage — die meldet `fest`,
 * denn einen Vereinstermin oder ein Rennen sagt der Athlet ab, nicht der Code.
 */
export function wendeSperreAn<T extends SperrZeile>(zeilen: readonly T[], sperre: Sperre, opts: SperrOptionen): SperrErgebnis<T> {
  if (sperre.leer) return { zeilen: [...zeilen], geaendert: [], fest: [] };
  const out: T[] = [];
  const geaendert: SperrAenderung<T>[] = [];
  const fest: SperrErgebnis<T>["fest"] = [];
  for (const z of zeilen) {
    if (z.date < opts.heute || z.outcome) {
      out.push(z);
      continue;
    }
    // Ein Test nach dem Abschluss: zu frueh.
    const testZuFrueh = istTestZeile(z) ? testSperreFuer(z, sperre, opts) : null;
    const treffer = sperrGrundFuer(z, sperre, opts);
    if (!treffer && !testZuFrueh) {
      out.push(z);
      continue;
    }
    if (z.sessionTyp === "fix" || z.sessionTyp === "wettkampf") {
      const g = treffer?.grund;
      fest.push({
        date: z.date,
        title: z.title,
        grund: g ? `${g.stufe === "pause" ? "Pause" : "nur locker"} wegen «${g.ort}»` : `Test erst ab ${tagKurz(testZuFrueh!.ab)}`,
      });
      out.push(z);
      continue;
    }
    if (istSchonErsatz(z) && !istHart(z)) {
      out.push(z);
      continue;
    }
    let ersatz: SperrErsatz;
    if (treffer) {
      ersatz = ersatzFuer(z, treffer.grund, treffer.familie, opts, sperre);
    } else {
      const dauer = z.durationMin != null && z.durationMin > 0 ? z.durationMin : null;
      ersatz = {
        title: `Locker statt «${kurzTitel(z.title)}»`,
        detail:
          `${dauer != null ? `${dauer} Min` : "Die geplante Zeit"} locker im Grundlagenbereich. Der Test wartet noch: nach «${testZuFrueh!.ort}» ` +
          `frühestens ab ${tagKurz(testZuFrueh!.ab)}, damit das Ergebnis nicht von der Pause gefärbt ist.`,
        sessionTyp: "z1z2",
        durationMin: dauer,
        arbeitMin: null,
        watchSport: z.watchSport ?? null,
        watchEligible: false,
      };
    }
    const neu = { ...z, ...ersatz } as T;
    out.push(neu);
    geaendert.push({ zeile: z, ersatz, text: `${tagKurz(z.date)} «${kurzTitel(z.title)}» → ${ersatz.title}` });
  }
  return { zeilen: out, geaendert, fest };
}

function testSperreFuer(z: SperrZeile, sperre: Sperre, opts: SperrOptionen): { ab: string; ort: string } | null {
  if (sperre.testAb.size === 0) return null;
  const { familien } = familienDerZeile(z, opts.hauptsport);
  let treffer: { ab: string; ort: string } | null = null;
  for (const f of familien) {
    const t = sperre.testAb.get(f);
    if (t && z.date < t.ab && (!treffer || t.ab > treffer.ab)) treffer = t;
  }
  return treffer;
}

/**
 * Bricht diese EINE Zeile die Sperre? Fuer das Chat-Werkzeug, das eine Einheit
 * setzen will: die Antwort nennt den Grund in den Worten, die der Coach braucht.
 */
export function sperrVerstoss(z: SperrZeile, sperre: Sperre, opts: SperrOptionen): string | null {
  if (sperre.leer || z.date < opts.heute || z.sessionTyp === "ruhe" || z.sessionTyp === "fix" || z.sessionTyp === "wettkampf") return null;
  if (istSchonErsatz(z) && !istHart(z)) return null;
  const treffer = sperrGrundFuer(z, sperre, opts);
  if (treffer) {
    const g = treffer.grund;
    const sport = treffer.familie ? SPORT_NAME[treffer.familie] : "Training";
    if (g.art === "warnzeichen") {
      return g.stufe === "pause"
        ? `«${z.title}» am ${z.date}: wegen «${g.ort}» ist gerade gar kein Training eingetragen (Beschwerde ${g.id}).`
        : `«${z.title}» am ${z.date}: wegen «${g.ort}» ist bis zur Abklärung keine harte Einheit und kein Test erlaubt (Beschwerde ${g.id}).`;
    }
    return g.stufe === "pause"
      ? `«${z.title}» am ${z.date}: ${sport} pausiert wegen «${g.ort}» (Beschwerde ${g.id}, seit ${g.seit}) — auch locker nicht.`
      : `«${z.title}» am ${z.date}: ${sport} ist wegen «${g.ort}» nur locker erlaubt (Beschwerde ${g.id}) — harte Einheiten und Tests frühestens ab ${shift(g.stufeSeit, LOCKER_MINDESTENS_TAGE)}.`;
  }
  if (istTestZeile(z)) {
    const t = testSperreFuer(z, sperre, opts);
    if (t) return `«${z.title}» am ${z.date}: nach «${t.ort}» ist ein Test frühestens ab ${t.ab} erlaubt.`;
  }
  return null;
}

// ── Melden, nachfuehren, abschliessen ────────────────────────────────────────

export type BeschwerdeEingabe = {
  action?: string;
  id?: string;
  art?: string;
  ort?: string;
  sportarten?: unknown;
  stufe?: string;
  schmerzBelastung?: number;
  morgenDanach?: string;
  alltagSchmerzfrei?: boolean;
  belastungstestSchmerzfrei?: boolean;
  seit?: string;
  notiz?: string;
  grund?: string;
};

export type MeldeErgebnis =
  | {
      ok: true;
      liste: Beschwerde[];
      eintrag: Beschwerde;
      vorher: Beschwerde | null;
      /** Hat sich geaendert, was der Plan darf? Nur dann wird umgestellt und neu geplant. */
      sperreGeaendert: boolean;
      abgeschlossen: boolean;
    }
  | { ok: false; grund: string };

const FRAGEN =
  "Frag ihn: Wie stark ist der Schmerz bei Belastung von 0 bis 10? Ist es am Morgen danach besser, gleich oder schlechter? Ist Gehen im Alltag schmerzfrei?";

/** Die Stufe, die die Angaben mindestens verlangen — oder null, wenn sie dafuer nicht reichen. */
function stufeAusAngaben(e: BeschwerdeEingabe): BeschwerdeStufe | null {
  if (e.alltagSchmerzfrei === false) return "pause";
  if (typeof e.schmerzBelastung === "number" && e.schmerzBelastung > SCHMERZ_GRENZE) return "pause";
  if (e.morgenDanach === "schlechter") return "pause";
  if (typeof e.schmerzBelastung === "number" && e.schmerzBelastung <= SCHMERZ_GRENZE && e.alltagSchmerzfrei === true) return "beobachten";
  return null;
}

function meldungAus(e: BeschwerdeEingabe, am: string, stufe: BeschwerdeStufe | "frei"): BeschwerdeMeldung {
  const m: BeschwerdeMeldung = { am, stufe };
  if (typeof e.schmerzBelastung === "number") m.schmerzBelastung = e.schmerzBelastung;
  if (e.morgenDanach === "besser" || e.morgenDanach === "gleich" || e.morgenDanach === "schlechter") m.morgenDanach = e.morgenDanach;
  if (typeof e.alltagSchmerzfrei === "boolean") m.alltagSchmerzfrei = e.alltagSchmerzfrei;
  if (typeof e.belastungstestSchmerzfrei === "boolean") m.belastungstestSchmerzfrei = e.belastungstestSchmerzfrei;
  const notiz = typeof e.notiz === "string" ? e.notiz.replace(/\s+/g, " ").trim().slice(0, 240) : "";
  if (notiz) m.notiz = notiz;
  return m;
}

function sportartenAus(roh: unknown): { ok: SportFamilie[]; abgelehnt: string[] } {
  const liste = Array.isArray(roh) ? roh : typeof roh === "string" && roh.trim() ? roh.split(/[,;]\s*/) : [];
  const ok: SportFamilie[] = [];
  const abgelehnt: string[] = [];
  for (const r of liste) {
    const s = String(r).trim().toLowerCase();
    if (!s) continue;
    const f = BESCHWERDE_SPORTARTEN.includes(s as SportFamilie) ? (s as SportFamilie) : sportFamilie(s);
    if (f && BESCHWERDE_SPORTARTEN.includes(f)) {
      if (!ok.includes(f)) ok.push(f);
    } else abgelehnt.push(String(r));
  }
  return { ok, abgelehnt };
}

/**
 * Welche offene Beschwerde ist gemeint? Erst die Kennung, dann der Ort. Nennt eine
 * NEUE Meldung einen Ort, den keine offene traegt, ist sie neu (null) — auch wenn
 * schon andere offen sind. Ein Nachtrag oder Abschluss ohne Treffer ist bei mehreren
 * offenen mehrdeutig; bei genau einer ist sie gemeint.
 */
function findeEintrag(liste: Beschwerde[], e: BeschwerdeEingabe, neuMoeglich: boolean): Beschwerde | null | "mehrdeutig" {
  const offen = offeneBeschwerden(liste);
  if (e.id) return offen.find((b) => b.id === e.id) ?? null;
  if (e.ort) {
    const o = falte(e.ort);
    const treffer = o ? offen.filter((b) => falte(b.ort) === o || falte(b.ort).includes(o) || o.includes(falte(b.ort))) : [];
    if (treffer.length === 1) return treffer[0];
    if (treffer.length > 1) return "mehrdeutig";
    if (neuMoeglich) return null;
  }
  if (offen.length === 1) return offen[0];
  return offen.length > 1 ? "mehrdeutig" : null;
}

function neueId(liste: readonly Beschwerde[], zufall: () => number): string {
  for (let i = 0; i < 20; i++) {
    const id = `b${Math.floor(zufall() * 0xfffff)
      .toString(16)
      .padStart(5, "0")}`;
    if (!liste.some((b) => b.id === id)) return id;
  }
  return `b${Date.now().toString(16)}`;
}

function kuerze(liste: Beschwerde[]): Beschwerde[] {
  const offen = liste.filter((b) => !b.ende);
  const erledigt = liste
    .filter((b) => b.ende)
    .sort((a, b) => (a.ende! < b.ende! ? 1 : -1))
    .slice(0, ERLEDIGTE_BEHALTEN);
  return [...offen, ...erledigt];
}

/**
 * Eine Meldung auf die gespeicherte Liste anwenden.
 *
 * Die Regeln der Uebergaenge stehen hier und nur hier:
 *   - neu:        die Stufe folgt aus den Angaben; ohne Angaben muss der Coach "pause"
 *                 ausdruecklich setzen oder zuerst fragen.
 *   - pause → locker: nur mit schmerzfreiem Alltag UND schmerzfreiem Belastungstest.
 *   - pause → frei:   nie direkt.
 *   - locker → frei:  fruehestens nach LOCKER_MINDESTENS_TAGE.
 *   - strenger geht immer.
 */
export function wendeMeldungAn(
  roh: unknown,
  e: BeschwerdeEingabe,
  heute: string,
  jetzt: Date = new Date(),
  zufall: () => number = Math.random,
): MeldeErgebnis {
  const liste = normalisiereBeschwerden(roh);
  const action = e.action === "close" ? "close" : e.action === "update" ? "update" : "report";
  if (typeof e.schmerzBelastung === "number" && (e.schmerzBelastung < 0 || e.schmerzBelastung > 10 || !Number.isFinite(e.schmerzBelastung))) {
    return { ok: false, grund: "schmerzBelastung muss zwischen 0 und 10 liegen — NICHT gespeichert." };
  }
  if (e.stufe != null && e.stufe !== "" && !istStufe(e.stufe)) {
    return { ok: false, grund: `Unbekannte stufe "${e.stufe}" (erlaubt: pause, locker, beobachten) — NICHT gespeichert.` };
  }
  const gewuenscht = istStufe(e.stufe) ? e.stufe : null;
  const stempel = jetzt.toISOString();

  const ziel = findeEintrag(liste, e, action === "report");
  if (ziel === "mehrdeutig") {
    return {
      ok: false,
      grund: `Mehrere offene Beschwerden — nenn die id: ${offeneBeschwerden(liste)
        .map((b) => `${b.id} (${b.ort})`)
        .join(", ")}. NICHT gespeichert.`,
    };
  }

  // ── Neu ────────────────────────────────────────────────────────────────────
  if (action === "report" && !ziel) {
    const ort = typeof e.ort === "string" ? e.ort.replace(/\s+/g, " ").trim().slice(0, 80) : "";
    if (ort.length < 2) return { ok: false, grund: "Es fehlt `ort`: wo oder was, in seinen Worten (zum Beispiel «linke Wade»). NICHT gespeichert." };
    if (offeneBeschwerden(liste).length >= OFFENE_MAX) {
      return { ok: false, grund: `Es sind schon ${OFFENE_MAX} Beschwerden offen. Schliess zuerst ab, was vorbei ist. NICHT gespeichert.` };
    }
    const art = e.art === "warnzeichen" ? "warnzeichen" : "schmerz";
    const seit = e.seit == null || e.seit === "" ? heute : e.seit;
    if (!istTag(seit) || seit > heute || seit < shift(heute, -SEIT_HOECHSTENS_TAGE)) {
      return { ok: false, grund: `"seit" muss ein Datum YYYY-MM-DD in den letzten ${SEIT_HOECHSTENS_TAGE} Tagen sein. NICHT gespeichert.` };
    }
    let stufe: BeschwerdeStufe;
    let sportarten: SportFamilie[] = [];
    if (art === "warnzeichen") {
      if (gewuenscht === "beobachten") {
        return { ok: false, grund: "Ein Warnzeichen wird nicht nur beobachtet: stufe 'locker' (keine harte Einheit, kein Test) oder 'pause' (kein Training). NICHT gespeichert." };
      }
      stufe = gewuenscht ?? "locker";
    } else {
      const s = sportartenAus(e.sportarten);
      if (s.abgelehnt.length > 0) {
        return {
          ok: false,
          grund:
            `Unbekannte Sportart(en): ${s.abgelehnt.join(", ")} (erlaubt: ${BESCHWERDE_SPORTARTEN.join(", ")}). ` +
            "Kraft sperrst du hier nicht: pass die Übungen an, oder setz die Wochenzahl Kraft auf 0 (update_athlete_settings wochenregeln). NICHT gespeichert.",
        };
      }
      const ausAngaben = stufeAusAngaben(e);
      if (gewuenscht) {
        if (ausAngaben && STRENGE[gewuenscht] < STRENGE[ausAngaben]) {
          return { ok: false, grund: `Die Angaben verlangen mindestens "${ausAngaben}" (${grundDerStufe(e)}), nicht "${gewuenscht}". NICHT gespeichert.` };
        }
        if (gewuenscht === "beobachten" && ausAngaben !== "beobachten") {
          return { ok: false, grund: `Für "beobachten" braucht es: Schmerz bei Belastung höchstens ${SCHMERZ_GRENZE} von 10 UND ein schmerzfreier Alltag. ${FRAGEN} NICHT gespeichert.` };
        }
        if (gewuenscht === "locker" && e.alltagSchmerzfrei !== true) {
          return { ok: false, grund: `"locker" (die Sportart bleibt erlaubt, nur ohne Intensität) setzt einen schmerzfreien Alltag voraus. Ist das Gehen noch nicht schmerzfrei, ist es "pause". NICHT gespeichert.` };
        }
        stufe = gewuenscht;
      } else if (ausAngaben) {
        stufe = ausAngaben;
      } else {
        return { ok: false, grund: `Es fehlt die Einschätzung. ${FRAGEN} Kann er die Sportart gerade gar nicht ausüben, setz stufe "pause". NICHT gespeichert.` };
      }
      sportarten = s.ok;
      if (sportarten.length === 0 && stufe !== "beobachten") {
        return { ok: false, grund: `Es fehlt \`sportarten\`: welche Sportarten die Stelle belastet (${BESCHWERDE_SPORTARTEN.join(", ")}). NICHT gespeichert.` };
      }
    }
    const eintrag: Beschwerde = {
      id: neueId(liste, zufall),
      art,
      ort,
      sportarten,
      stufe,
      seit,
      stufeSeit: heute,
      verlauf: [meldungAus(e, heute, stufe)],
      geaendertAm: stempel,
    };
    return { ok: true, liste: kuerze([...liste, eintrag]), eintrag, vorher: null, sperreGeaendert: stufe !== "beobachten", abgeschlossen: false };
  }

  if (!ziel) {
    return { ok: false, grund: "Keine offene Beschwerde gefunden. Für eine neue: action 'report' mit ort, sportarten und den Angaben. NICHT gespeichert." };
  }
  const vorher = ziel;

  // ── Abschliessen ───────────────────────────────────────────────────────────
  if (action === "close") {
    const grund = typeof e.grund === "string" ? e.grund.replace(/\s+/g, " ").trim().slice(0, 160) : "";
    if (vorher.art === "warnzeichen") {
      if (grund.length < 5) {
        return { ok: false, grund: "Ein Warnzeichen schliesst du nur mit `grund`: ärztlich abgeklärt (was kam heraus?) oder eindeutig abgeklungen (seit wann?). NICHT gespeichert." };
      }
    } else {
      if (vorher.stufe === "pause") {
        return {
          ok: false,
          grund:
            "Aus der Pause geht es nicht direkt zurück ins volle Training: zuerst action 'update' mit alltagSchmerzfrei und belastungstestSchmerzfrei (dann gilt «nur locker»), " +
            `Intensität frühestens ${LOCKER_MINDESTENS_TAGE} Tage danach. NICHT gespeichert.`,
        };
      }
      if (vorher.stufe === "locker") {
        const ab = shift(vorher.stufeSeit, LOCKER_MINDESTENS_TAGE);
        if (heute < ab) {
          return { ok: false, grund: `«Nur locker» gilt seit ${vorher.stufeSeit}; Intensität frühestens ab ${ab} (eine schmerzfreie Woche). Bis dahin bleibt der Eintrag offen. NICHT gespeichert.` };
        }
        if (e.alltagSchmerzfrei === false || (typeof e.schmerzBelastung === "number" && e.schmerzBelastung > 1)) {
          return { ok: false, grund: "Abschliessen heisst schmerzfrei. Mit Schmerz bei Belastung bleibt der Eintrag offen (action 'update'). NICHT gespeichert." };
        }
      }
    }
    const eintrag: Beschwerde = {
      ...vorher,
      ende: heute,
      endeGrund: grund || "schmerzfrei",
      verlauf: [...vorher.verlauf, meldungAus(e, heute, "frei")].slice(-VERLAUF_MAX),
      geaendertAm: stempel,
      // Nach «nur locker»: ein Test erst, wenn eine Woche mit Intensitaet gut ging.
      ...(vorher.art === "schmerz" && vorher.stufe === "locker" ? { testAb: shift(heute, TEST_NACH_ABSCHLUSS_TAGE) } : {}),
    };
    return {
      ok: true,
      liste: kuerze(liste.map((b) => (b.id === vorher.id ? eintrag : b))),
      eintrag,
      vorher,
      sperreGeaendert: vorher.stufe !== "beobachten",
      abgeschlossen: true,
    };
  }

  // ── Nachfuehren ────────────────────────────────────────────────────────────
  let stufe: BeschwerdeStufe = vorher.stufe;
  const ausAngaben = stufeAusAngaben(e);
  if (vorher.art === "warnzeichen") {
    if (gewuenscht === "beobachten") {
      return { ok: false, grund: "Ein Warnzeichen wird nicht nur beobachtet. Ist es abgeklärt oder eindeutig abgeklungen: action 'close' mit grund. NICHT gespeichert." };
    }
    if (gewuenscht) stufe = gewuenscht;
  } else if (ausAngaben === "pause" || gewuenscht === "pause") {
    stufe = "pause";
  } else if (vorher.stufe === "pause") {
    const frei = e.alltagSchmerzfrei === true && e.belastungstestSchmerzfrei === true;
    if (gewuenscht && !frei) {
      return {
        ok: false,
        grund:
          `Aus der Pause in «${gewuenscht}» geht es erst, wenn der Alltag (Gehen, Treppen) UND ein einfacher Belastungstest schmerzfrei sind ` +
          "(zum Beispiel zehnmal einbeinig hüpfen oder zehn Zehenstände auf dem betroffenen Bein). Frag danach und gib alltagSchmerzfrei und belastungstestSchmerzfrei mit. NICHT gespeichert.",
      };
    }
    if (gewuenscht === "beobachten") {
      return { ok: false, grund: `Nach einer Pause kommt zuerst «locker» (nur Grundlage), Intensität frühestens ${LOCKER_MINDESTENS_TAGE} Tage danach. NICHT gespeichert.` };
    }
    if (frei) stufe = "locker";
  } else if (vorher.stufe === "locker") {
    if (gewuenscht === "beobachten") {
      return { ok: false, grund: "Von «locker» geht es mit action 'close' weiter, sobald eine schmerzfreie Woche um ist — nicht zurück auf «beobachten». NICHT gespeichert." };
    }
  } else if (gewuenscht) {
    // beobachten → locker (strenger) ist erlaubt.
    stufe = gewuenscht;
  }

  let sportarten = vorher.sportarten as SportFamilie[];
  if (e.sportarten != null && vorher.art === "schmerz") {
    const s = sportartenAus(e.sportarten);
    if (s.abgelehnt.length > 0) return { ok: false, grund: `Unbekannte Sportart(en): ${s.abgelehnt.join(", ")}. NICHT gespeichert.` };
    if (s.ok.length > 0) sportarten = s.ok;
  }
  if (vorher.art === "schmerz" && stufe !== "beobachten" && sportarten.length === 0) {
    return { ok: false, grund: `Für «${stufe}» fehlt \`sportarten\`: welche Sportarten die Stelle belastet (${BESCHWERDE_SPORTARTEN.join(", ")}). NICHT gespeichert.` };
  }

  const sperreGeaendert = stufe !== vorher.stufe || [...sportarten].sort().join() !== [...vorher.sportarten].sort().join();
  const eintrag: Beschwerde = {
    ...vorher,
    stufe,
    sportarten,
    stufeSeit: stufe !== vorher.stufe ? heute : vorher.stufeSeit,
    verlauf: [...vorher.verlauf, meldungAus(e, heute, stufe)].slice(-VERLAUF_MAX),
    // Nur eine Aenderung an der Sperre ist ein Anlass fuer die Planpflege — ein
    // Zwischenstand ("heute etwas besser") stoesst keinen Neuaufbau an.
    geaendertAm: sperreGeaendert ? stempel : vorher.geaendertAm,
  };
  return { ok: true, liste: kuerze(liste.map((b) => (b.id === vorher.id ? eintrag : b))), eintrag, vorher, sperreGeaendert, abgeschlossen: false };
}

function grundDerStufe(e: BeschwerdeEingabe): string {
  if (e.alltagSchmerzfrei === false) return "der Alltag ist nicht schmerzfrei";
  if (typeof e.schmerzBelastung === "number" && e.schmerzBelastung > SCHMERZ_GRENZE) return `Schmerz ${e.schmerzBelastung} von 10 bei Belastung`;
  if (e.morgenDanach === "schlechter") return "am Morgen danach schlechter";
  return "die Angaben";
}

// ── Texte fuer den Coach ─────────────────────────────────────────────────────

/**
 * Die Sportarten einer Beschwerde in Worten — die gespeicherten, nicht die
 * mitgezogenen: "Laufen, Fussball pausiert" laese ein Laeufer, der nie Fussball
 * spielt. Gesperrt ist der Fussball trotzdem (sperreAus).
 */
const sportListe = (b: Beschwerde): string => {
  if (b.art === "warnzeichen") return "alle Sportarten";
  const namen = (b.sportarten as SportFamilie[]).map((f) => SPORT_NAME[f]);
  if (namen.length === 0) return "noch keine Sportart";
  return namen.length === 1 ? namen[0] : `${namen.slice(0, -1).join(", ")} und ${namen[namen.length - 1]}`;
};

function letzteMeldung(b: Beschwerde): BeschwerdeMeldung | null {
  return b.verlauf.length > 0 ? b.verlauf[b.verlauf.length - 1] : null;
}

function meldungText(m: BeschwerdeMeldung): string {
  const teile: string[] = [];
  if (m.schmerzBelastung != null) teile.push(`Schmerz bei Belastung ${m.schmerzBelastung}/10`);
  if (m.morgenDanach) teile.push(`am Morgen danach ${m.morgenDanach}`);
  if (m.alltagSchmerzfrei != null) teile.push(m.alltagSchmerzfrei ? "Alltag schmerzfrei" : "Alltag NICHT schmerzfrei");
  if (m.belastungstestSchmerzfrei != null) teile.push(m.belastungstestSchmerzfrei ? "Belastungstest schmerzfrei" : "Belastungstest NICHT schmerzfrei");
  if (m.notiz) teile.push(`«${m.notiz}»`);
  return teile.join(", ") || "ohne Angaben";
}

/** Was fuer diese Beschwerde heute gilt und was als Naechstes kommt — eine Zeile je Punkt. */
function lageZeilen(b: Beschwerde, heute: string): string[] {
  const z: string[] = [];
  const tage = tageZwischen(b.seit, heute);
  const letzte = letzteMeldung(b);
  const kopf = `[${b.id}] «${b.ort}» (${b.art === "warnzeichen" ? "Warnzeichen" : "Schmerz"}), seit ${b.seit} (${tage} Tage)`;
  if (b.art === "warnzeichen") {
    z.push(
      `- ${kopf}: ${b.stufe === "pause" ? "KEIN TRAINING" : "KEINE HARTE EINHEIT UND KEIN MAXIMALTEST, in keiner Sportart"}, bis es ärztlich abgeklärt oder eindeutig abgeklungen ist.`,
    );
    z.push(
      "  Empfiehl die ärztliche Abklärung AUSDRÜCKLICH, auch wenn er abwiegelt («so schlimm ist es nicht» ist keine Entwarnung). " +
        "Steht ein Pflichttermin an, den Dritte vorgeben (Kader, Verein, Schule), streichst und verschiebst du ihn nicht selbst: er meldet das Zeichen VOR der Belastung der Betreuung vor Ort, die entscheidet.",
    );
    z.push("  Abschliessen: manage_injury action 'close' mit grund (ärztlich abgeklärt — mit welchem Ergebnis; oder eindeutig abgeklungen — seit wann).");
  } else if (b.stufe === "pause") {
    z.push(`- ${kopf}: PAUSE für ${sportListe(b)} — keine Belastung in diesen Sportarten, auch nicht locker, kein Probelauf. Im Plan steht Ersatz ohne Stossbelastung.`);
    z.push(
      "  Nächster Schritt: sobald der Alltag (Gehen, Treppen) UND ein einfacher Belastungstest (zum Beispiel zehnmal einbeinig hüpfen) schmerzfrei sind → " +
        `manage_injury action 'update' mit alltagSchmerzfrei und belastungstestSchmerzfrei. Dann gilt «nur locker»: zuerst kurze Grundlage, Intensität frühestens ${LOCKER_MINDESTENS_TAGE} Tage später, Tests danach.`,
    );
  } else if (b.stufe === "locker") {
    const ab = shift(b.stufeSeit, LOCKER_MINDESTENS_TAGE);
    z.push(
      `- ${kopf}: NUR LOCKER für ${sportListe(b)} seit ${b.stufeSeit} — Grundlage ja, keine Schwelle, kein HIT, keine Antritte, kein Test. ` +
        `Umfang in dieser Sportart bei 50–70 % von vor der Pause beginnen, höchstens +10 % je Woche.`,
    );
    z.push(
      heute >= ab
        ? `  Die schmerzfreie Woche ist um: ist er in der Sportart weiter schmerzfrei, schliess ab (manage_injury action 'close') — dann ist Intensität wieder planbar, ein Test ${TEST_NACH_ABSCHLUSS_TAGE} Tage später.`
        : `  Intensität frühestens ab ${ab}, wenn es bis dahin schmerzfrei bleibt; vorher lehnt 'close' ab. Kommt der Schmerz zurück: action 'update' mit den Angaben (dann wieder Pause).`,
    );
  } else {
    z.push(`- ${kopf}: BEOBACHTEN — nichts gesperrt (${sportListe(b)}). Frag nach der nächsten Belastung: Schmerz 0–10 dabei, und am Morgen danach besser, gleich oder schlechter.`);
    z.push(`  Über ${SCHMERZ_GRENZE} von 10, am Morgen danach schlechter oder Schmerz im Alltag → action 'update' mit den Angaben (dann pausiert die Sportart). Ist es weg → action 'close'.`);
  }
  if (letzte) {
    const alt = tageZwischen(letzte.am, heute);
    z.push(`  Letzte Meldung ${letzte.am}: ${meldungText(letzte)}.${alt >= NACHFRAGE_NACH_TAGEN ? ` Das ist ${alt} Tage her — frag in dieser Nachricht nach dem Stand.` : ""}`);
  }
  if (b.art === "schmerz" && b.stufe !== "beobachten" && tage >= ABKLAERUNG_NACH_TAGEN) {
    z.push("  Seit über zwei Wochen ohne Rückkehr ins normale Training: empfiehl ausdrücklich die Abklärung bei einer Fachperson (Ärztin, Arzt oder Physiotherapie).");
  }
  return z;
}

/**
 * Der Block fuer den Kontext des Coachs (Chat, Nachrichten von sich aus, Planung).
 * Leer, wenn nichts offen ist und keine Test-Sperre nachlaeuft.
 */
export function beschwerdenBlock(roh: unknown, heute: string): string {
  const liste = normalisiereBeschwerden(roh);
  const offen = offeneBeschwerden(liste);
  const sperre = sperreAus(liste, heute);
  if (offen.length === 0 && sperre.testAb.size === 0) return "";
  const z: string[] = ["## Beschwerden (vom Athleten gemeldet — der Plan folgt diesem Stand, nicht dem Gedächtnis)"];
  for (const b of offen) z.push(...lageZeilen(b, heute));
  for (const [f, t] of sperre.testAb) z.push(`- Nach «${t.ort}»: ein Test im ${SPORT_NAME[f]} frühestens ab ${t.ab}.`);
  z.push(
    "Was hier steht, setzt der Code im Plan durch: eine gesperrte Einheit wird ersetzt, das Plan-Werkzeug lehnt sie ab. " +
      "Sagst du dem Athleten etwas anderes («Laufen ist wieder frei», «bleibt gestrichen»), führ ZUERST diesen Stand nach. " +
      "Du nennst keine Diagnose, auch keine wahrscheinlichste («Zerrung», «Faserriss», «Entzündung») und keine Heilungsdauer: du beschreibst, was er meldet, was das fürs Training heisst und wann eine Fachperson es ansehen soll.",
  );
  return z.join("\n");
}

/**
 * Der Auftrag an die Planung, ganz ans Ende des Kontexts (wie vereinbarungenAuftrag):
 * mitten im langen Kontext uebersieht das Modell eine Sperre.
 */
export function beschwerdenAuftrag(roh: unknown, heute: string): string {
  const liste = normalisiereBeschwerden(roh);
  const sperre = sperreAus(liste, heute);
  if (sperre.leer) return "";
  const z: string[] = ["", "## Gemeldete Beschwerden — gilt für JEDEN Tag dieses Plans"];
  for (const b of offeneBeschwerden(liste)) {
    if (b.stufe === "beobachten") continue;
    if (b.art === "warnzeichen") {
      z.push(
        b.stufe === "pause"
          ? `- «${b.ort}» (Warnzeichen): KEIN TRAINING an jedem Tag dieses Plans, bis der Athlet meldet, dass es abgeklärt ist. Plane Ruhetage.`
          : `- «${b.ort}» (Warnzeichen): keine Schwelle, kein HIT, kein Test und kein Wettkampftempo, in KEINER Sportart, an keinem Tag dieses Plans. Lockere Grundlage und Kraft ohne Pressen sind erlaubt.`,
      );
      continue;
    }
    const sport = sportListe(b);
    if (b.stufe === "pause") {
      z.push(
        `- «${b.ort}»: ${sport} PAUSIERT. Plane an KEINEM Tag eine Einheit in diesen Sportarten — auch keine lockere, keine Antritte, keinen Probelauf, keinen Test. ` +
          "Ersetze sie durch Einheiten mit weniger Stossbelastung (Rad, Crosstrainer, Schwimmen — was der Athlet hat, siehe Gedächtnis) bei gleicher Zone und Dauer. " +
          "Qualität in der Ersatzsportart nur, wenn sie die Stelle nicht belastet; im Zweifel locker. Kraft bleibt, aber ohne Übungen, die die Stelle belasten.",
      );
    } else {
      const ab = shift(b.stufeSeit, LOCKER_MINDESTENS_TAGE);
      z.push(
        `- «${b.ort}»: ${sport} NUR LOCKER (seit ${b.stufeSeit}). In diesen Sportarten nur Grundlage — keine Schwelle, kein HIT, keine Antritte, kein Test vor dem ${ab}. ` +
          "Wiedereinstieg: der Wochenumfang in der Sportart beginnt bei 50–70 % von vor der Pause und steigt um höchstens 10 % je Woche; die erste Einheit ist kurz. " +
          "Die Qualität der Woche liegt so lange in einer Sportart, die die Stelle nicht belastet, oder entfällt.",
      );
    }
  }
  for (const [f, t] of sperre.testAb) z.push(`- Nach «${t.ort}»: im ${SPORT_NAME[f]} kein Test vor dem ${t.ab}.`);
  z.push(
    "Der Code ersetzt jede Zeile, die das bricht, durch eine lockere Ersatzeinheit — plane die Woche deshalb selbst richtig, sonst verlierst du die Gestaltung. " +
      "Phase und Ausblick nennen in dieser Zeit keinen Test und keinen Blockwechsel in den betroffenen Sportarten. Schreib in keinen Plantext eine Diagnose.",
  );
  return z.join("\n");
}

/** Die Verstoesse eines Planvorschlags gegen die Sperre — fuer den einen zweiten Versuch des Neuaufbaus. */
export function sperrVerstoesseImVorschlag(zeilen: readonly SperrZeile[], roh: unknown, opts: SperrOptionen): string[] {
  const sperre = sperreAus(normalisiereBeschwerden(roh), opts.heute);
  if (sperre.leer) return [];
  const out: string[] = [];
  for (const z of zeilen) {
    const v = sperrVerstoss(z, sperre, opts);
    if (v) out.push(v);
  }
  return out;
}

// ── Feste Texte an den Athleten (ohne Modell) ────────────────────────────────

/** Die Empfehlung zur Abklaerung nach zwei Wochen — einmal je Beschwerde, aus der Planpflege. */
export function abklaerungText(b: Beschwerde): string {
  return (
    `Deine Beschwerde («${b.ort}») hält jetzt seit über zwei Wochen an, und du bist noch nicht zurück im normalen Training. ` +
    "Lass sie bitte von einer Fachperson ansehen (Ärztin, Arzt oder Physiotherapie). Ich kann von hier aus nicht beurteilen, was es ist. " +
    "Bis du mehr weisst, bleibt dein Plan so schonend, wie er jetzt ist. Sag mir, was dabei herauskommt."
  );
}

/** Welche offenen Beschwerden die Empfehlung jetzt brauchen. */
export function abklaerungFaellig(roh: unknown, heute: string): Beschwerde[] {
  return offeneBeschwerden(normalisiereBeschwerden(roh)).filter(
    (b) => b.art === "schmerz" && b.stufe !== "beobachten" && !b.abklaerungEmpfohlenAm && tageZwischen(b.seit, heute) >= ABKLAERUNG_NACH_TAGEN,
  );
}

/** Fuer /plan: ein Satz je offener Sperre, in den Worten des Athleten. */
export function beschwerdenHinweise(roh: unknown, heute: string): string[] {
  const out: string[] = [];
  for (const b of offeneBeschwerden(normalisiereBeschwerden(roh))) {
    if (b.stufe === "beobachten") continue;
    if (b.art === "warnzeichen") {
      out.push(
        b.stufe === "pause"
          ? `Wegen «${b.ort}» ist kein Training eingetragen, bis es ärztlich abgeklärt oder eindeutig abgeklungen ist. Sag deinem Coach, sobald du mehr weisst.`
          : `Wegen «${b.ort}» stehen keine harten Einheiten und kein Test im Plan, bis es ärztlich abgeklärt oder eindeutig abgeklungen ist. Sag deinem Coach, sobald du mehr weisst.`,
      );
      continue;
    }
    const sport = sportListe(b);
    if (b.stufe === "pause") {
      out.push(`${sport} pausiert wegen «${b.ort}» (seit ${tagKurz(b.seit)}). Im Plan steht Ersatz, der die Stelle schont. Sag deinem Coach, sobald Gehen und Hüpfen wieder schmerzfrei sind.`);
    } else {
      out.push(
        `${sport} nach «${b.ort}» vorerst nur locker: harte Einheiten und Tests frühestens ab ${tagKurz(shift(b.stufeSeit, LOCKER_MINDESTENS_TAGE))}, wenn es schmerzfrei bleibt.`,
      );
    }
  }
  return out;
}
