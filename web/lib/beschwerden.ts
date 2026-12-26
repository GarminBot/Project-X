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
// ── WAS HIER GILT (Trainingsgrundlagen 11.2, 11.3; dazu Schmerz-Monitoring und
//    Warnzeichen aus dem Trainingsdokument vom 14.11.2026, noch ohne Nummer im
//    Register) ───────────────────────────────────────────────────────────────
//   - Schmerz bis 3 von 10 bei Belastung, am Morgen danach nicht schlechter und
//     der Alltag schmerzfrei: die Sportart bleibt erlaubt ("beobachten").
//   - Schmerz ueber 3, am Morgen danach schlechter oder schon das Gehen tut weh:
//     die betroffene Sportart pausiert, auch locker ("pause"). Ersatz mit weniger
//     Stossbelastung bei gleicher Zone und Dauer (15.4).
//   - Zurueck: zuerst nur Grundlage ("locker"), sobald der Alltag und ein einfacher
//     Belastungstest schmerzfrei sind. Intensitaet fruehestens nach einer
//     schmerzfreien Woche, Tests danach.
//   - Ueber zwei Wochen ohne Besserung: Abklaerung bei einer Fachperson empfehlen.
//   - Danach (seit dem 23.12.2026, lib/beschwerdeRueckkehr.ts): in einer Sportart mit
//     Stossbelastung ein Wiederaufbau in Stufen, je Region gesperrte Bausteine bis 6 Wochen
//     nach dem Abschluss, und nach dem zweiten Rueckfall innert 8 Wochen keine Intensitaet,
//     bis eine Fachperson die Stelle angesehen hat.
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
import { ersatzArt, KRAFT_ERSATZ_PRAEFIXE, kraftErsatzArt } from "./ersatzTitel";
import { istBeinOrt } from "./koerperRegion";
import { istSchwereBeinkraft } from "./kraftAbstand";
import { BAUSTEIN_NAME, gesperrteIn, mitGehenAufgefuellt, ohneBausteine, type Baustein } from "./bausteinSperre";
import {
  STOSS_FAMILIEN,
  abklaerungOffenSeit,
  abklaerungTage,
  aufbauAus,
  aufbauMin,
  bausteinSperreAus,
  betroffeneSportarten,
  gleicherOrt,
  gleicheRegion,
  rueckfallTage,
  type Aufbau,
  type BausteinSperre,
} from "./beschwerdeRueckkehr";
import { leichteKraftStatt, lockerStattHart } from "./ersatzEinheit";
import type { NormalisierbarerTag } from "./planNormalize";
import { STARTWERTE } from "./startwerte";

/** Bis zu diesem Schmerz bei Belastung (0–10) bleibt die Sportart erlaubt. */
export const SCHMERZ_GRENZE = 3;
/** So lange bleibt es nach einer Pause bei reiner Grundlage, bevor wieder Intensitaet moeglich ist ("1–2 schmerzfreie Wochen": die untere Grenze). */
export const LOCKER_MINDESTENS_TAGE = 7;
/** Ein Test fruehestens so viele Tage nach dem Abschluss ("Tests danach": erst eine Woche mit Intensitaet). Unsere Auslegung. */
export const TEST_NACH_ABSCHLUSS_TAGE = 7;
/** "Ueber zwei Wochen ohne Besserung": ab dann die Empfehlung zur Abklaerung. */
export const ABKLAERUNG_NACH_TAGEN = 14;
/**
 * In der ersten Woche «nur locker»: so lang darf eine Einheit der betroffenen Sportart
 * hoechstens sein. Eine Obergrenze des Codes, keine Zahl aus den Grundlagen: die sagen
 * "50–70 % des Umfangs von vor der Pause, die erste Einheit kurz" — den Umfang von vor
 * der Pause kennt diese Datei nicht. 45 Minuten liegen fuer die Einheiten der Konten
 * (Grundlauf 60–90 Min) in diesem Band; den Rest regelt der Auftrag an die Planung.
 * Im Laufen und im Fussball gelten seit dem 23.12.2026 die Stufen des Wiederaufbaus.
 */
export const LOCKER_ERSTE_WOCHE_MAX_MIN = 45;
/** So lang muss eine Begruendung sein, mit der ein Warnzeichen gelockert oder geschlossen wird. */
const WARNZEICHEN_GRUND_MIN = 15;
/** Fuer neue Eintraege, die den Plan nie betroffen haben (beobachten): kein Anlass fuer die Planpflege. */
const NIE = "1970-01-01T00:00:00.000Z";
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
      ...(typeof b.rueckfaelle === "number" && b.rueckfaelle > 0 ? { rueckfaelle: b.rueckfaelle } : {}),
      ...(istTag(b.abklaerungOffenSeit) ? { abklaerungOffenSeit: b.abklaerungOffenSeit } : {}),
      ...(istTag(b.abgeklaertAm) ? { abgeklaertAm: b.abgeklaertAm } : {}),
      ...(typeof b.abgeklaertText === "string" && b.abgeklaertText ? { abgeklaertText: b.abgeklaertText } : {}),
      ...(typeof b.laengsteVorherMin === "number" && b.laengsteVorherMin > 0 ? { laengsteVorherMin: b.laengsteVorherMin } : {}),
    });
  }
  return out;
}

/** Die offenen Beschwerden (ohne Ende). */
export function offeneBeschwerden(liste: readonly Beschwerde[]): Beschwerde[] {
  return liste.filter((b) => !b.ende);
}

/**
 * Der Zeitpunkt der letzten Aenderung, die den Plan betrifft — fuer planRefreshNeed.
 * `geaendertAm` traegt nur Aenderungen an der Sperre; ein Eintrag, der nie etwas
 * gesperrt hat ("beobachten"), traegt NIE und zaehlt nicht.
 */
export function beschwerdenGeaendertAm(roh: unknown): Date | null {
  let max = 0;
  for (const b of normalisiereBeschwerden(roh)) {
    const t = Date.parse(b.geaendertAm);
    if (Number.isFinite(t) && t > max) max = t;
  }
  return max > 0 ? new Date(max) : null;
}

// ── Die Sperre ───────────────────────────────────────────────────────────────

export type SperrGrund = {
  stufe: "pause" | "locker";
  ort: string;
  id: string;
  seit: string;
  stufeSeit: string;
  art: "schmerz" | "warnzeichen";
  /** Der Wiederaufbau dieser Sportart: wie lang eine Einheit in welcher Woche hoechstens ist. */
  aufbau?: Aufbau;
  /** Die Intensitaet wartet auf eine Abklaerung durch eine Fachperson, kein Datum hebt das auf. */
  abklaerung?: true;
  /** Die Tage, an denen die Stelle zurueckkam (nur mit `abklaerung`). */
  rueckfaelle?: string[];
  /** Die Beschwerde selbst sperrt nicht (mehr): es gelten nur noch Wiederaufbau oder Abklaerung. */
  danach?: true;
  /** Die Sperre gilt nur fuer Tage davor (Ende des Wiederaufbaus). */
  bis?: string;
};

export type Sperre = {
  /** Je Sportart-Familie die strengste geltende Stufe. */
  familien: Map<SportFamilie, SperrGrund>;
  /** Ein Warnzeichen: in KEINER Sportart eine harte Einheit oder ein Test ("locker"), oder gar kein Training ("pause"). */
  alle: SperrGrund | null;
  /**
   * Nach einem Abschluss: ein Test in dieser Familie fruehestens ab dem Tag.
   * `gekoppelt`: die Familie stand nicht in der Beschwerde, sie haengt nur an einer,
   * die dort stand (Fussball am Laufen). Gesperrt ist sie gleich, genannt wird sie
   * nicht — "kein Test im Fussball" laese ein Laeufer, der nie Fussball spielt.
   */
  testAb: Map<SportFamilie, { ab: string; ort: string; gekoppelt?: boolean }>;
  /**
   * Eine Pause wegen einer Stelle an den Beinen, solange schon der Alltag schmerzt:
   * dann auch in der Ersatzsportart keine harte Einheit, nur Lockeres (`beinSperre`).
   * Kraft regelt `kraft`.
   */
  beine: SperrGrund | null;
  /**
   * Was eine Krafteinheit darf (seit dem 17.11.2026, Entscheid Fynn ueber die Koordination):
   * bei einer Pause wegen einer Stelle an den Beinen oder einem Warnzeichen nur Oberkoerper und
   * Rumpf ("ohneBeine"), in «nur locker» an den Beinen leichte Beinkraft ("leicht"), bei einem
   * Warnzeichen mit Pause gar kein Training ("pause"). Schwere Beinkraft erst nach dem Abschluss.
   */
  kraft: KraftSperre | null;
  /** Einzelne Bausteine, die je Region gesperrt sind (Spruenge, Sprints, Tempo bergab). */
  bausteine: BausteinSperre[];
  /** Es gilt nur die Baustein-Liste: keine Sportart, keine Stufe und kein Test ist gesperrt. */
  nurBausteine: boolean;
  leer: boolean;
};

export type KraftSperre = { stufe: "pause" | "ohneBeine" | "leicht"; grund: SperrGrund };
const KRAFT_STRENGE: Record<KraftSperre["stufe"], number> = { leicht: 1, ohneBeine: 2, pause: 3 };

// Welche Stelle ein Ort meint, steht fuer alle Leser in lib/koerperRegion.ts.
export { istBeinOrt };

/** Der zuletzt genannte Stand des Alltags: true heisst, Gehen oder Treppen schmerzen noch. */
function alltagSchmerztNoch(b: Beschwerde): boolean {
  for (let i = b.verlauf.length - 1; i >= 0; i--) {
    const a = b.verlauf[i].alltagSchmerzfrei;
    if (typeof a === "boolean") return !a;
  }
  return false;
}

/**
 * Sperrt diese Beschwerde auch harte Einheiten in der Ersatzsportart? Ja bei einer Pause
 * wegen einer Stelle an den Beinen, solange schon der Alltag schmerzt. Bis zum
 * 16.11.2026 stand das nur im Auftrag an die Planung, und das Modell plante trotzdem,
 * vier Tage nach dem Stich in der Wade, bei noch schmerzhaftem Gehen, VO2max-Intervalle
 * auf dem Rad und davor einen Hüpftest.
 */
export function beinSperre(b: Beschwerde): boolean {
  return !b.ende && b.art === "schmerz" && b.stufe === "pause" && alltagSchmerztNoch(b) && istBeinOrt(b.ort);
}

/**
 * Was die gemeldeten Beschwerden heute sperren.
 *
 * Laufen zieht Fussball mit: wer nicht joggen kann, kann nicht Fussball spielen.
 * Umgekehrt gilt das nicht — eine Prellung vom Zweikampf sperrt nicht jeden Lauf,
 * das entscheidet der Coach ueber `sportarten`.
 *
 * `ohneSpruenge`: ein neues Konto hat noch nicht gesagt, ob es Beschwerden hatte (lib/aufnahme.ts).
 * Dann sind Spruenge gesperrt, sonst nichts. Aufrufer mit dem Profil nehmen lib/aufnahmeSperre.ts.
 */
export function sperreAus(liste: readonly Beschwerde[], heute: string, opt: { ohneSpruenge?: boolean } = {}): Sperre {
  const familien = new Map<SportFamilie, SperrGrund>();
  const testAb = new Map<SportFamilie, { ab: string; ort: string; gekoppelt?: boolean }>();
  let alle: SperrGrund | null = null;
  let beine: SperrGrund | null = null;
  let kraft: KraftSperre | null = null;
  const bausteine: BausteinSperre[] = [];
  // Pause vor «nur locker» einer offenen Beschwerde, dann die Abklaerung, dann der Wiederaufbau
  // allein (er endet an einem Tag); unter zwei gleichen der, der laenger gilt.
  const rang = (g: SperrGrund) => (g.stufe === "pause" ? 3 : !g.danach ? 2 : g.abklaerung ? 1 : 0);
  const strenger = (a: SperrGrund | undefined | null, b: SperrGrund) => !a || rang(b) > rang(a) || (rang(b) === rang(a) && a.bis != null && (b.bis ?? "9999") > a.bis);
  const kraftStrenger = (neu: KraftSperre) => {
    if (!kraft || KRAFT_STRENGE[neu.stufe] > KRAFT_STRENGE[kraft.stufe]) kraft = neu;
  };
  for (const b of liste) {
    const aufbau = aufbauAus(b);
    const gesperrt = bausteinSperreAus(b, liste, heute);
    if (gesperrt) bausteine.push(gesperrt);
    const wartet = abklaerungOffenSeit(b, liste) != null;
    if (b.ende || b.stufe === "beobachten") {
      // Was die Beschwerde hinterlaesst: die Abklaerung gilt fuer jede ihrer Sportarten, der
      // Wiederaufbau nur, wo jeder Schritt ein Aufprall ist.
      const laeuft = aufbau && aufbau.bis > heute ? aufbau : null;
      for (const f of mitGekoppelten(betroffeneSportarten(b, liste))) {
        const stoss = laeuft && STOSS_FAMILIEN.has(f) ? laeuft : null;
        if (!wartet && !stoss) continue;
        const g: SperrGrund = {
          stufe: "locker", ort: b.ort, id: b.id, seit: b.seit, stufeSeit: b.stufeSeit, art: b.art, danach: true,
          ...(stoss ? { aufbau: stoss } : {}),
          ...(wartet ? { abklaerung: true as const, rueckfaelle: abklaerungTage(b, liste) } : { bis: stoss!.bis }),
        };
        if (strenger(familien.get(f), g)) familien.set(f, g);
      }
    }
    if (b.ende) {
      if (b.testAb) {
        const eigene = new Set(b.sportarten as SportFamilie[]);
        for (const f of mitGekoppelten(b.sportarten as SportFamilie[])) {
          // Ein Test erst, wenn eine Woche mit Intensitaet gut ging — und die beginnt nach dem Wiederaufbau.
          const nachAufbau = aufbau && STOSS_FAMILIEN.has(f) ? shift(aufbau.bis, TEST_NACH_ABSCHLUSS_TAGE) : b.testAb;
          const ab = nachAufbau > b.testAb ? nachAufbau : b.testAb;
          const alt = testAb.get(f);
          if (ab > heute && (!alt || ab > alt.ab)) testAb.set(f, { ab, ort: b.ort, ...(eigene.has(f) ? {} : { gekoppelt: true }) });
        }
      }
      continue;
    }
    if (b.stufe === "beobachten") continue;
    const grund: SperrGrund = {
      stufe: b.stufe, ort: b.ort, id: b.id, seit: b.seit, stufeSeit: b.stufeSeit, art: b.art,
      ...(wartet ? { abklaerung: true as const, rueckfaelle: abklaerungTage(b, liste) } : {}),
    };
    if (b.art === "warnzeichen") {
      if (strenger(alle, grund)) alle = grund;
      kraftStrenger({ stufe: b.stufe === "pause" ? "pause" : "ohneBeine", grund });
      continue;
    }
    for (const f of mitGekoppelten(b.sportarten as SportFamilie[])) {
      const g = aufbau && STOSS_FAMILIEN.has(f) ? { ...grund, aufbau } : grund;
      if (strenger(familien.get(f), g)) familien.set(f, g);
    }
    if (!beine && beinSperre(b)) beine = grund;
    // An den Beinen: in der Pause keine Beinuebungen (auch wenn das Gehen schon geht: der
    // Belastungstest fehlt noch), in «nur locker» leichte Beinkraft.
    if (istBeinOrt(b.ort)) kraftStrenger({ stufe: b.stufe === "pause" ? "ohneBeine" : "leicht", grund });
  }
  if (opt.ohneSpruenge) bausteine.push({ id: AUFNAHME_SPERRE, ort: "", bausteine: new Set(["sprung"]), sportarten: [], bis: null });
  const ohneStufe = familien.size === 0 && alle == null && beine == null && kraft == null && testAb.size === 0;
  return { familien, alle, testAb, beine, kraft, bausteine, nurBausteine: ohneStufe && bausteine.length > 0, leer: ohneStufe && bausteine.length === 0 };
}

/** Sperrt heute eine Beschwerde eine Sportart, eine Stufe oder einen Test? Die Baustein-Liste allein zaehlt nicht. */
export function sperrtEinheiten(roh: unknown, heute: string): boolean {
  const s = sperreAus(normalisiereBeschwerden(roh), heute);
  return !s.leer && !s.nurBausteine;
}

/** Der Satz fuer die Planung, solange Spruenge gesperrt sind — oder null. */
export function plyoSperre(roh: unknown, heute: string, opt: { ohneSpruenge?: boolean } = {}): string | null {
  const s = sperreAus(normalisiereBeschwerden(roh), heute, opt).bausteine.find((x) => x.bausteine.has("sprung"));
  if (s?.id === AUFNAHME_SPERRE) return "Gesperrt, bis er gesagt hat, dass er schmerzfrei springen kann: plane keine Sprünge und keine reaktive Kraft. Die übrige Kraft bleibt.";
  return s ? `Gesperrt wegen «${s.ort}», ${s.bis ? `bis und mit ${tagKurz(shift(s.bis, -1))}` : "solange die Beschwerde offen ist"}: plane keine Sprünge und keine reaktive Kraft. Die übrige Kraft bleibt.` : null;
}

/** Gilt dieser Grund fuer eine Zeile an diesem Tag? Der Wiederaufbau endet, die uebrigen Sperren nicht. */
const giltAm = (g: SperrGrund, tag: string): boolean => g.bis == null || tag < g.bis;

/** Ab wann in dieser Sportart wieder Intensitaet moeglich ist — null, solange sie auf die Abklaerung wartet. */
function intensitaetAb(g: SperrGrund): string | null {
  if (g.abklaerung) return null;
  return g.aufbau ? g.aufbau.bis : shift(g.stufeSeit, LOCKER_MINDESTENS_TAGE);
}

/** Wie lang eine Einheit der Sportart an diesem Tag hoechstens sein darf, oder null. */
function hoechstensMin(g: SperrGrund, tag: string): number | null {
  if (g.art !== "schmerz" || g.stufe !== "locker") return null;
  if (g.aufbau) return aufbauMin(g.aufbau, tag);
  return !g.danach && tag < shift(g.stufeSeit, LOCKER_MINDESTENS_TAGE) ? LOCKER_ERSTE_WOCHE_MAX_MIN : null;
}

function mitGekoppelten(familien: readonly SportFamilie[]): SportFamilie[] {
  const s = new Set(familien);
  if (s.has("lauf")) s.add("fussball");
  return [...s];
}

// ── Welche Sportart ist eine Planzeile? ──────────────────────────────────────

export type SperrZeile = {
  date: string;
  /** Tagesabschnitt (am, ganztags, pm) — fuer die Reihenfolge innerhalb eines Tages. */
  slot?: string | null;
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

/**
 * Die Sportart-Familie der Hauptsportart eines Profils, oder null, wo sie mehrere
 * Ausdauersportarten traegt (Triathlon, Fitness, MX). Die eine Stelle fuer alle Leser,
 * auch den Wochenvertrag: eine zweite Tabelle liefe auseinander.
 */
export function familieDerHauptsportart(hauptsport: string | null | undefined): SportFamilie | null {
  return hauptsport ? (HAUPTSPORT_FAMILIE[hauptsport] ?? null) : null;
}

const LAUF_IM_TEXT = /(\d\s?(?:min)?\/\s?km\b|\bmin\/km\b|schrittfrequenz|schritte\s?\/\s?min|\beinlaufen\b|\bauslaufen\b|\beintraben\b|\bsteigerungsl(?:ä|ae)uf|\blaufband\b|\bstrides?\b|\b(?:halb)?marathon\b)/i;
const RAD_IM_TEXT = /(trittfrequenz|\bu\/min\b|\brpm\b|wiegetritt|\bftp\b|\bergometer\b|\bpeloton\b|\bzwift\b|\brolle\b|\bspinning\b)/i;
const SCHWIMM_IM_TEXT = /(\bbahnen\b|\bkraul|\bschwimm)/i;
// Dehnen, Beweglichkeit, Spazieren: keine Belastung, die eine Sperre meint. Ohne
// diese Ausnahme las die Probe an echten Planzeilen "30 Min Stretching nach dem
// Lauf" als Lauf (das Wort steht in der Beschreibung).
const SCHONEND_IM_TITEL = /(stretch|dehn|mobili|yoga|faszien|blackroll|beweglich|spazier|meditation|atem(?:ü|ue)bung)/i;

/**
 * Eine Einheit ohne Belastung (Dehnen, Beweglichkeit) — eine Sperre fasst sie nie an.
 * Nur, wenn der Kopf des Titels daneben keine Sportart nennt und die Zeile nicht hart
 * ist: "Grundlauf Z2 mit Mobility-Block" und "Long Run + Dehnen" sind Laeufe (der
 * Pruefer fand am 15.11.2026 fuenf solche Titel, die eine Laufpause unterliefen).
 */
export function istSchonendeZeile(z: Pick<SperrZeile, "title"> & { sessionTyp?: string | null }): boolean {
  if (!SCHONEND_IM_TITEL.test(z.title)) return false;
  if (z.sessionTyp === "hit" || z.sessionTyp === "schwelle") return false;
  const andere = familienImText(titelKopf(z.title));
  andere.delete("kraft");
  return andere.size === 0;
}

// Ausweichsportarten mit wenig Stossbelastung. Der Auftrag an die Planung empfiehlt
// sie selbst ("Rad, Crosstrainer, Schwimmen"); ohne diese Liste lasen sie sich als
// "keine Sportart", fielen auf die Hauptsportart zurueck und wurden in einer Laufpause
// durch eine Radfahrt ersetzt (Pruefer, 15.11.2026). Ob die Stelle dabei mitarbeitet,
// beurteilt der Coach — gesperrt werden sie nur von einem Warnzeichen.
const AUSWEICH_WORT = /^(crosstrainer.*|cross|ellipse.*|ellipsentrainer.*|elliptical.*|aquajogg.*|aqua.*|wasserjogg.*|rudern|ruder.*|rowing|rower|stepper.*|skierg)$/;

/** Eine Ausweich-Einheit (Crosstrainer, Aquajogging, Rudern …), die keine sperrbare Sportart nennt. */
function istAusweichZeile(z: Pick<SperrZeile, "title">): boolean {
  // "Locker statt «Crosstrainer — 3×10 Min Schwelle»" ist weiter Crosstrainer: sonst las
  // der zweite Lauf der Sperre den Ersatz ueber die Hauptsportart als Lauf.
  const kopf = titelKopf(ersatzArt(z.title) === "locker" ? innererTitel(z.title) : z.title);
  if (!tokens(kopf).some((t) => AUSWEICH_WORT.test(t))) return false;
  const andere = familienImText(kopf);
  andere.delete("kraft");
  return andere.size === 0;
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
  // "Rennvelo" (Schweiz): lib/sportFamilie.ts kennt nur Woerter, die mit "velo" beginnen.
  ["rad", /^(ausfahrt\w*|longride|spinning|rollentraining|ergometer|peloton|indoorcycling|\w+velo\w*)$/],
  ["lauf", /^(halbmarathon|marathon|jogging|traben|intervalllauf)$/],
];

// Woerter auf "-lauf", die keine Laufeinheit sind. lib/sportFamilie.ts liest jedes
// Wort, das auf "lauf" endet, als Lauf; "Rad Z2 — Verlauf nach Gefuehl" wurde in
// einer Laufpause ersetzt und ein "Kreislauf-Training" mit Kraft zur Radfahrt (Pruefer,
// 15.11.2026). Hier gestrichen statt dort, weil jene Regel ueberall sonst gilt.
const KEIN_LAUF = /^(ablauf\w*|ablaeuf\w*|abläuf\w*|verlauf\w*|kreislauf\w*|anlauf|zulauf|vorlauf|ruecklauf|rücklauf|umlauf|durchlauf|tagesablauf|wochenablauf)$/;

/** Alle Sportart-Familien, die ein Text nennt — je Wort geprueft wie in lib/sportFamilie.ts. */
function familienImText(text: string | null | undefined): Set<SportFamilie> {
  const out = new Set<SportFamilie>();
  if (!text) return out;
  for (const t of tokens(text)) {
    if (KEIN_LAUF.test(t)) continue;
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
  // Ein Ersatz, den die Sperre selbst geschrieben hat: «Locker statt «X»» ist weiter X
  // (nur locker), «Ersatz ohne …» und «Pause — …» sind keine bestimmte Sportart, und
  // «Locker aufs Rad statt …» ist eine Radfahrt (das liest der Kopf des Titels).
  const ersatz = ersatzArt(z.title);
  if (ersatz === "locker") return familienDerZeile({ ...z, title: innererTitel(z.title) }, hauptsport);
  if (ersatz === "ohne" || ersatz === "pause") return { familien: new Set(), sicher: true };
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

  const haupt = familieDerHauptsportart(hauptsport);
  if (haupt && istAusdauerTyp(z.sessionTyp)) return { familien: new Set(nurKraft ? [haupt, "kraft" as const] : [haupt]), sicher: false };
  return { familien: nurKraft ? new Set<SportFamilie>(["kraft"]) : new Set(), sicher: false };
}

const istAusdauerTyp = (typ: string | null | undefined): boolean => typ === "z1z2" || typ === "schwelle" || typ === "hit" || typ == null || typ === "";

const TEST_IM_TITEL = /(?<![\wäöüß])(feldtest|leistungstest|rampentest|stufentest|laktattest|ftp-?test|css-?test|cooper-?test|maximaltest|zeitfahren|time ?trial|testlauf|test)(?![\wäöüß])/i;

// Welche Art Ersatz eine Zeile ist, die die Sperre selbst geschrieben hat, sagt ersatzArt aus
// lib/ersatzTitel.ts: an denselben Titelanfaengen, die ersatzFuer unten schreibt (ERSATZ_PRAEFIXE).
// Dort liest auch jeder andere Leser, der eine Zeile am Titel einordnet (Test, Fahrtag, Kraft).
//
// Bis zum Pruefer vom 15.11.2026 galt jeder solche Titel als "schon ersetzt" und blieb
// stehen. Wurde aus «nur locker» wieder eine Pause, standen die «Locker statt «Long
// Run»» weiter im Plan: Laeufe in einer Laufpause. Seither liest die Sperre, was der
// Ersatz IST, und prueft ihn wie jede andere Zeile.

/** Der Titel der ersetzten Einheit in «Locker statt «…»». */
function innererTitel(title: string): string {
  const m = /^Locker statt «(.*)»$/.exec(title.trim());
  return m ? m[1] : title;
}

/** Ein Leistungstest — am Titel erkannt, nie am Text ("nach dem Test locker" steht in vielen Beschreibungen). */
export function istTestZeile(z: Pick<SperrZeile, "title">): boolean {
  return TEST_IM_TITEL.test(z.title) && ersatzArt(z.title) == null;
}

// Intensitaet im Titel einer sonst lockeren Zeile: in «nur locker» und bei einem
// Warnzeichen ist auch sie gesperrt ("Long Run Z2 — Antritte am Ende", "Lauf mit
// Steigerungen", als z1z2 getippt; Pruefer, 15.11.2026). Nur im Kopf des Titels —
// "Tag vor dem Tempolauf" ist eine lockere Einheit.
// "Tempo" nur als Teil eines Einheitennamens: "Dauerlauf im ruhigen Tempo" ist locker.
const INTENSITAET_IM_TITEL =
  /(antritt|fahrtspiel|fartlek|\bstrides?\b|steigerung|sprint|intervall|\btempo[-\s]?(?:dauer|lauf|l(?:ä|ae)uf|wechsel|block|bl(?:ö|oe)ck|run)|schwelle|vo2|bergl(?:ä|ae)uf|hill ?repeat|wettkampftempo|race ?pace|marathon-?(?:tempo|pace)|\brenntempo|\bz[345]\b|zone ?[345])/i;

/** Hart: Schwelle, HIT, ein Test, oder Intensitaet im Kopf des Titels. Ein Ersatz der Sperre ist nie hart. */
export const istHarteZeile = (z: Pick<SperrZeile, "title" | "sessionTyp">): boolean =>
  !ersatzArt(z.title) && (z.sessionTyp === "schwelle" || z.sessionTyp === "hit" || istTestZeile(z) || INTENSITAET_IM_TITEL.test(titelKopf(z.title)));

// ── Die Sperre anwenden ──────────────────────────────────────────────────────

export type SperrErsatz = {
  title: string;
  detail: string;
  sessionTyp: string;
  durationMin: number | null;
  arbeitMin: number | null;
  watchSport: string | null;
  watchEligible: boolean;
};

export type SperrAenderung<T> = {
  zeile: T;
  ersatz: SperrErsatz;
  /** Kurz fuer Protokoll und Werkzeug-Rueckmeldung: "17.11. «VO2max …» → locker aufs Rad". */
  text: string;
  /** Warum, in einem Satz fuer IHN (`anlassFuer`): fuer Aenderungsprotokoll und Nachricht. */
  anlass: string;
  /** Nur ein gesperrter Baustein fiel weg: es ist weiter dieselbe Einheit, und eine Abmachung bleibt eine. */
  nurBaustein?: true;
  /** Keine Beschwerde: ein neues Konto hat noch nicht gesagt, ob es ohne Beschwerden springen kann (lib/aufnahme.ts). */
  offeneAntwort?: true;
};

export type SperrErgebnis<T> = {
  /** Die Zeilen nach der Sperre (dieselbe Reihenfolge; geaenderte tragen den Ersatz). */
  zeilen: T[];
  geaendert: SperrAenderung<T>[];
  /** Feste Termine und Wettkampftage, die in die Sperre fallen — der Code fasst sie nicht an. */
  fest: { date: string; title: string; grund: string }[];
  /** Heutige Zeilen, die stehen bleiben, weil die Einheit heute schon aufgezeichnet ist. */
  heuteGemacht: { date: string; title: string }[];
};

export type SperrOptionen = {
  heute: string;
  hauptsport?: string | null;
  /**
   * Womit eine pausierte Laufeinheit ersetzt wird: "rad", wenn der Athlet Rad faehrt
   * (Sportart im Profil oder eine Fahrt in den letzten Wochen), sonst "offen".
   */
  ersatz?: "rad" | "offen";
  /**
   * Die Sportart-Familien, in denen HEUTE schon eine Einheit aufgezeichnet ist. Eine
   * heutige Zeile dieser Familie bleibt stehen: sie ist die Einheit, die er gemacht hat
   * (oft die, bei der es passiert ist). In der Probe mit dem echten Modell stand sonst
   * am Abend der Meldung «Locker aufs Rad» im heutigen Tag, und der Coach bot die
   * Ausfahrt noch fuer denselben Abend an.
   */
  heuteGemacht?: ReadonlyMap<SportFamilie, number>;
};

/** Ein Titel fuer «…» in Texten: hoechstens 60 Zeichen, gekuerzt an einer Wortgrenze. */
const kurzTitel = (t: string): string => {
  const s = t.replace(/\s+/g, " ").trim();
  if (s.length <= 60) return s;
  const schnitt = s.slice(0, 58);
  const leer = schnitt.lastIndexOf(" ");
  return `${(leer > 30 ? schnitt.slice(0, leer) : schnitt).replace(/[\s—–,;:(-]+$/, "")}…`;
};

/** In «nur locker» und im Wiederaufbau: ist diese Einheit der Sportart laenger als erlaubt? */
function zuLangFuerLocker(z: SperrZeile, g: SperrGrund): boolean {
  const max = hoechstensMin(g, z.date);
  return max != null && z.durationMin != null && z.durationMin > max;
}

/** Im Wiederaufbau: fuellt die Beschreibung die Einheit mit Gehen auf eine Zieldauer auf? */
function aufgefuellt(z: SperrZeile, g: SperrGrund): boolean {
  return g.aufbau != null && hoechstensMin(g, z.date) != null && mitGehenAufgefuellt(`${z.title}. ${z.detail ?? ""}`);
}

type SperrTreffer = {
  grund: SperrGrund;
  familie: SportFamilie | null;
  /** Nicht die Sportart der Zeile ist gesperrt, sondern jede harte Einheit (`Sperre.beine`). */
  beine?: true;
  /** Eine Krafteinheit, und was aus ihr wird (`Sperre.kraft`). */
  kraft?: KraftSperre["stufe"];
};

/** Ist diese Zeile von einer Sperre betroffen — und von welcher? */
function sperrGrundFuer(z: SperrZeile, sperre: Sperre, opts: SperrOptionen): SperrTreffer | null {
  const typ = z.sessionTyp ?? null;
  if (typ === "ruhe" || istSchonendeZeile(z)) return null;
  // Krafteinheiten regelt Sperre.kraft (Beine und Warnzeichen), nie die Sperre der Ausdauer.
  if (typ === "kraft") return kraftTreffer(z, sperre);
  // Ein Warnzeichen gilt fuer jede Ausdauersportart: gesperrt sind harte Einheiten und Tests.
  if (sperre.alle) {
    if (sperre.alle.stufe === "pause") return { grund: sperre.alle, familie: null };
    if (istHarteZeile(z)) return { grund: sperre.alle, familie: null };
  }
  const treffer = familienTreffer(z, sperre, opts);
  // Die Sperre der eigenen Sportart geht vor: der Lauf wird zur Radfahrt, und in «nur
  // locker» wird eine harte Einheit (oder in der ersten Woche eine zu lange) zum
  // gekuerzten lockeren Ersatz. Bis zum Pruefer vom 16.11.2026 nahm der Bein-Zweig sie
  // zuerst: die 45-Minuten-Grenze fiel weg, und der zweite Lauf aenderte noch einmal.
  if (treffer && (treffer.grund.stufe === "pause" || istHarteZeile(z) || zuLangFuerLocker(z, treffer.grund) || aufgefuellt(z, treffer.grund))) return treffer;
  // Schmerzt schon der Alltag an einer Stelle der Beine, ist auch in der Ersatzsportart
  // (und auf dem Crosstrainer oder beim Rudern) nur Lockeres erlaubt.
  if (sperre.beine && typ !== "kraft" && istHarteZeile(z)) return { grund: sperre.beine, familie: treffer?.familie ?? eigeneFamilie(z, opts), beine: true };
  return null;
}

/**
 * Eine Uebung, die die Beine belastet, im Titel oder Text einer Krafteinheit. Lieber eine zu viel:
 * eine Krafteinheit, die faelschlich ohne Beine geschrieben wird, kostet nichts; eine Kniebeuge auf
 * einer schmerzenden Wade schon.
 */
const BEIN_UEBUNG =
  /(kniebeug|squat|ausfallschritt|lunge|kreuzheb|deadlift|(?<![a-zäöüß])rdl(?![a-zäöüß])|wadenheb|calf|spr(?:u|ü|ue)ng|jump|h(?:ü|ue)pf|step-?up|aufsteig|beinpress|leg ?press|hip ?thrust|glute|br(?:ü|ue)cke|bulgarian|split|nordic|hamstring|beinbeuger|beinstrecker|good ?morning|kettlebell|swing|wall ?sit|pistol|einbeinig|(?<![a-zäöüß])bein)/i;
/** Oberkoerper und Rumpf, ausdruecklich genannt. */
const NUR_OBEN =
  /(oberk(?:ö|oe)rper|rumpf|core|(?<![a-zäöüß])arme(?![a-zäöüß])|schulter|brust|r(?:ü|ue)cken|liegest(?:ü|ue)tz|klimmz(?:u|ü|ue)g|rudern|bankdr(?:ü|ue)ck|plank|unterarmst(?:ü|ue)tz|seitst(?:ü|ue)tz|dead ?bug|pallof)/i;

/** Eine Krafteinheit, die erkennbar nur Oberkoerper und Rumpf trainiert. */
function ohneBeinuebung(z: Pick<SperrZeile, "title" | "detail">): boolean {
  const text = `${z.title} ${z.detail ?? ""}`;
  return !BEIN_UEBUNG.test(text) && NUR_OBEN.test(text);
}

/**
 * Was die Sperre mit einer Krafteinheit tut (`Sperre.kraft`). Eine eigene Krafteinheit der Sperre
 * bleibt stehen, solange sie zur Stufe passt; wird die Beschwerde strenger, weicht auch sie.
 */
function kraftTreffer(z: SperrZeile, sperre: Sperre): SperrTreffer | null {
  const k = sperre.kraft;
  if (!k) return null;
  const schon = kraftErsatzArt(z.title);
  if (k.stufe === "pause") return { grund: k.grund, familie: "kraft", kraft: "pause" };
  if (k.stufe === "ohneBeine") {
    return schon === "ohneBeine" || ohneBeinuebung(z) ? null : { grund: k.grund, familie: "kraft", kraft: "ohneBeine" };
  }
  // «nur locker» an den Beinen: nur die schwere Beinkraft weicht (lib/kraftAbstand.ts liest sie).
  return schon == null && istSchwereBeinkraft(z) ? { grund: k.grund, familie: "kraft", kraft: "leicht" } : null;
}

/** Die Krafteinheit, die die Sperre schreibt: gleiche Dauer, ohne Beine oder mit leichten Beinen. */
function kraftErsatz(z: SperrZeile, g: SperrGrund, stufe: "ohneBeine" | "leicht"): SperrErsatz {
  const dauer = z.durationMin != null && z.durationMin > 0 ? z.durationMin : null;
  const dauerText = dauer != null ? `${dauer} Min` : "Die geplante Zeit";
  const detail =
    stufe === "ohneBeine"
      ? `${dauerText} Kraft für Oberkörper und Rumpf, ohne Beinübungen: Liegestütze, Rudern mit Band oder Kurzhantel, Schulterdrücken im Sitzen, ` +
        `Unterarmstütz, Seitstütz, Dead Bug. Moderat und ohne Pressen.`
      : `${dauerText} Kraft, die Beine leicht: nur mit dem eigenen Körpergewicht oder leichter Last, langsam und kontrolliert, nichts, ` +
        `was an «${g.ort}» über 3 von 10 schmerzt. Oberkörper und Rumpf wie gewohnt.`;
  return {
    title: `${KRAFT_ERSATZ_PRAEFIXE[stufe]}${g.ort}`,
    detail,
    sessionTyp: "kraft",
    durationMin: dauer,
    arbeitMin: null,
    watchSport: null,
    watchEligible: false,
  };
}

/**
 * Die Sportart einer Zeile, wenn sie eindeutig ist — fuer den Text ("auch auf dem Rad").
 * Auch eine unsichere (aus der Beschreibung oder der Hauptsportart gelesen): der Ersatz
 * schreibt die Beschreibung neu, und nennt er die Sportart nicht, liest der naechste Lauf
 * ihn ueber die Hauptsportart und ersetzt ihn noch einmal (Pruefer, 16.11.2026). Eine
 * Ausweich-Einheit hat keine: Crosstrainer und Rudern sind kein Rad, auch wenn die
 * Hauptsportart Radsport ist.
 */
function eigeneFamilie(z: SperrZeile, opts: SperrOptionen): SportFamilie | null {
  if (istAusweichZeile(z)) return null;
  const ohneKraft = [...familienDerZeile(z, opts.hauptsport).familien].filter((f) => f !== "kraft");
  return ohneKraft.length === 1 ? ohneKraft[0] : null;
}

/** Die strengste Sperre der Sportart dieser Zeile, ohne Warnzeichen und ohne `beine`. */
function familienTreffer(z: SperrZeile, sperre: Sperre, opts: SperrOptionen): { grund: SperrGrund; familie: SportFamilie } | null {
  const typ = z.sessionTyp ?? null;
  if (sperre.familien.size === 0) return null;
  // Ein Ersatz ohne bestimmte Sportart und eine Ausweich-Einheit (Crosstrainer,
  // Aquajogging, Rudern) sperren nur ein Warnzeichen und `beine` (sperrGrundFuer).
  const ersatz = ersatzArt(z.title);
  if (ersatz === "ohne" || ersatz === "pause" || istAusweichZeile(z)) return null;
  const { familien } = familienDerZeile(z, opts.hauptsport);
  let treffer: { grund: SperrGrund; familie: SportFamilie } | null = null;
  for (const f of familien) {
    const g = sperre.familien.get(f);
    if (g && giltAm(g, z.date) && (!treffer || STRENGE[g.stufe] > STRENGE[treffer.grund.stufe])) treffer = { grund: g, familie: f };
  }
  // Unbekannte Sportart bei einer Ausdauereinheit: im Zweifel betroffen, wenn eine
  // Ausdauersportart gesperrt ist — eine lockere Ersatzeinheit zu viel ist harmlos,
  // ein Intervall-Lauf auf einer verletzten Wade nicht.
  if (!treffer && familien.size === 0 && istAusdauerTyp(typ) && typ !== "kraft") {
    for (const f of ["lauf", "rad", "schwimmen", "ski"] as const) {
      const g = sperre.familien.get(f);
      if (g && giltAm(g, z.date) && (!treffer || STRENGE[g.stufe] > STRENGE[treffer.grund.stufe])) treffer = { grund: g, familie: f };
    }
  }
  return treffer;
}

/** Die Sperre haengt an der offenen Antwort der Aufnahme, nicht an einer gemeldeten Stelle. */
const AUFNAHME_SPERRE = "aufnahme";

type BausteinTreffer = { was: Baustein[]; ort: string; id: string; bis: string | null };

/**
 * Welche gesperrten Bausteine stehen in dieser Zeile? Kraft immer, eine Ausdauereinheit nur in den
 * Sportarten, die die Stelle belastet: Sprints auf dem Rad treffen eine Wade nicht, die nur beim
 * Laufen schmerzt. Feste Termine und Wettkaempfe fasst der Code nicht an.
 */
function bausteinTreffer(z: SperrZeile, sperre: Sperre, opts: SperrOptionen): BausteinTreffer | null {
  const typ = z.sessionTyp ?? null;
  if (sperre.bausteine.length === 0 || typ === "ruhe" || typ === "fix" || typ === "wettkampf" || istSchonendeZeile(z)) return null;
  const familien = typ === "kraft" ? null : familienDerZeile(z, opts.hauptsport).familien;
  const alle: BausteinTreffer[] = [];
  for (const s of sperre.bausteine) {
    if (s.bis != null && z.date >= s.bis) continue;
    if (familien && familien.size > 0 && s.sportarten.length > 0 && !mitGekoppelten(s.sportarten).some((f) => familien.has(f))) continue;
    const was = gesperrteIn({ title: z.title, detail: z.detail, sessionTyp: typ }, s.bausteine);
    if (was.length === 0) continue;
    // Zwei Stellen: alle Bausteine zusammen, genannt wird die zuerst gefundene.
    alle.push({ was, ort: s.ort, id: s.id, bis: s.bis });
  }
  return alle.length > 0 ? { ...alle[0], was: [...new Set(alle.flatMap((t) => t.was))] } : null;
}

const bausteinNamen = (was: Iterable<Baustein>): string => {
  const n = [...was].map((b) => BAUSTEIN_NAME[b]);
  return n.length < 2 ? (n[0] ?? "") : `${n.slice(0, -1).join(", ")} und ${n[n.length - 1]}`;
};

/** Die Zeile ohne ihre gesperrten Bausteine; bleibt zu wenig uebrig, die lockere Einheit oder die leichte Kraft. */
function bausteinErsatz(z: SperrZeile, t: BausteinTreffer): { ersatz: SperrErsatz; nurBaustein: boolean } {
  const basis = { ...z, detail: z.detail ?? "" } as unknown as NormalisierbarerTag & { title: string; detail: string };
  let ganz = false;
  const neu = ohneBausteine(basis, new Set(t.was), (x) => {
    ganz = true;
    return x.sessionTyp === "kraft" ? leichteKraftStatt(x, { art: "vorReiz" }) : lockerStattHart(x);
  });
  return {
    ersatz: {
      title: neu.title,
      detail: neu.detail,
      sessionTyp: neu.sessionTyp ?? z.sessionTyp ?? "z1z2",
      durationMin: neu.durationMin ?? null,
      arbeitMin: ganz ? null : (z.arbeitMin ?? null),
      watchSport: z.watchSport ?? null,
      // Die Struktur auf der Uhr enthielte den Baustein noch.
      watchEligible: false,
    },
    nurBaustein: !ganz,
  };
}

/** "Rad, Crosstrainer oder Schwimmen" — ohne, was selbst gesperrt ist. */
function ausweichBeispiele(sperre: Sperre): string {
  const b = [...(sperre.familien.has("rad") ? [] : ["Rad"]), "Crosstrainer", ...(sperre.familien.has("schwimmen") ? [] : ["Schwimmen"])];
  return b.length === 1 ? b[0] : `${b.slice(0, -1).join(", ")} oder ${b[b.length - 1]}`;
}

/** "auch auf dem Rad keine harte Einheit" — wo die harte Einheit gewesen waere. */
const IN_DER_SPORTART: Partial<Record<SportFamilie, string>> = {
  // Ein harter Lauf erreicht den Bein-Zweig, wenn Laufen selbst nicht pausiert (z.B. Langlauf ist es):
  // ohne das Wort las der zweite Lauf den Ersatz ueber die Hauptsportart (Pruefer, 16.11.2026).
  lauf: "beim Laufen",
  rad: "auf dem Rad",
  schwimmen: "beim Schwimmen",
  ski: "im Langlauf",
  mx: "auf dem Motorrad",
  fussball: "im Fussball",
};

/**
 * Der Ersatz fuer eine harte Einheit, solange an den Beinen schon der Alltag schmerzt
 * (`Sperre.beine`): dieselbe Dauer, locker. Die Sportart bleibt, nur die Intensitaet
 * weicht; kein Datum, denn wann Gehen und Treppen schmerzfrei sind, sagt der Athlet.
 */
function beinErsatz(z: SperrZeile, g: SperrGrund, familie: SportFamilie | null): SperrErsatz {
  const dauer = z.durationMin != null && z.durationMin > 0 ? z.durationMin : null;
  const war = ersatzArt(z.title);
  const alt = war === "locker" ? kurzTitel(innererTitel(z.title)) : war ? null : kurzTitel(z.title);
  const wo = (familie && IN_DER_SPORTART[familie]) ?? "im Ersatztraining";
  return {
    title: `Locker statt «${alt ?? "harte Einheit"}»`,
    // Nur die Ausfuehrung (lib/nurAusfuehrung.ts): warum und bis wann, steht auf /plan bei
    // der Beschwerde. Die Sportart bleibt im Text ("locker beim Laufen"): ohne sie las der
    // zweite Lauf den Ersatz ueber die Hauptsportart und ersetzte ihn noch einmal.
    detail:
      `${dauer != null ? `${dauer} Min` : "Die geplante Zeit"} locker ${wo} im Grundlagenbereich, ohne Antritte und ohne Steigerungen. ` +
      `Meldet sich «${g.ort}» unterwegs, hör auf.`,
    sessionTyp: "z1z2",
    durationMin: dauer,
    arbeitMin: null,
    watchSport: z.watchSport ?? null,
    watchEligible: false,
  };
}

function ersatzFuer(z: SperrZeile, g: SperrGrund, familie: SportFamilie | null, opts: SperrOptionen, sperre: Sperre): SperrErsatz {
  const dauerGeplant = z.durationMin != null && z.durationMin > 0 ? z.durationMin : null;
  // Wird ein Ersatz noch einmal ersetzt (die Beschwerde wurde strenger), nennt der
  // Text den Ersatz nicht ineinander verschachtelt ("statt «Locker statt «…»»"):
  // die Einheit dahinter heisst dann schlicht "die geplante Einheit".
  const war = ersatzArt(z.title);
  const alt = war === "locker" ? kurzTitel(innererTitel(z.title)) : war ? null : kurzTitel(z.title);
  const stelle = g.ort;

  if (g.art === "warnzeichen") {
    const dauerText = dauerGeplant != null ? `${dauerGeplant} Min` : "Die geplante Zeit";
    if (g.stufe === "pause") {
      return {
        title: `Pause — ${stelle}`,
        detail: `Kein Training, bis «${stelle}» ärztlich abgeklärt oder eindeutig abgeklungen ist.`,
        sessionTyp: "ruhe",
        durationMin: 0,
        arbeitMin: null,
        watchSport: null,
        watchEligible: false,
      };
    }
    return {
      title: `Locker statt «${alt ?? "harte Einheit"}»`,
      detail: `${dauerText} locker im Grundlagenbereich, ohne harte Abschnitte. Kommt «${stelle}» unterwegs wieder, hör sofort auf.`,
      sessionTyp: "z1z2",
      durationMin: dauerGeplant,
      arbeitMin: null,
      watchSport: z.watchSport ?? null,
      watchEligible: false,
    };
  }

  const sport = familie ? SPORT_NAME[familie] : "Training";
  if (g.stufe === "locker") {
    // In der ersten Woche hoechstens LOCKER_ERSTE_WOCHE_MAX_MIN, im Wiederaufbau die Stufe der Woche.
    const max = hoechstensMin(g, z.date);
    const dauer = max == null ? dauerGeplant : dauerGeplant != null ? Math.min(dauerGeplant, max) : g.aufbau ? max : null;
    const dauerText = dauer != null ? `${dauer} Min` : "Die geplante Zeit";
    return {
      title: `Locker statt «${alt ?? "geplante Einheit"}»`,
      // Ab wann harte Einheiten und Tests wieder gehen, sagt /plan bei der Beschwerde
      // (beschwerdenHinweise) — in der Beschreibung waere es ein Datum, das veraltet.
      // «Durchgehend»: im Wiederaufbau wird nie mit Gehen auf eine Zieldauer aufgefuellt.
      detail: `${dauerText} ${g.aufbau ? "durchgehend " : ""}locker im Grundlagenbereich, ohne Antritte und ohne Steigerungen. Meldet sich «${stelle}», hör auf und sag es mir.`,
      sessionTyp: "z1z2",
      durationMin: dauer,
      arbeitMin: null,
      watchSport: z.watchSport ?? null,
      watchEligible: false,
    };
  }

  // Pause: Ersatz mit weniger Stossbelastung, gleiche Dauer, locker (15.4). Rad nur,
  // wenn Rad nicht selbst gesperrt ist und der Athlet eines hat.
  const dauerText = dauerGeplant != null ? `${dauerGeplant} Min` : "Die geplante Zeit";
  const dauer = dauerGeplant;
  const radFrei = !sperre.familien.has("rad") && familie !== "rad";
  if (radFrei && opts.ersatz === "rad") {
    return {
      title: `Locker aufs Rad statt ${sport} — ${stelle}`,
      detail: `${dauerText} locker auf dem Rad, gleichmässig im Grundlagenbereich, ohne Antritte und ohne Wiegetritt. Spürst du «${stelle}» dabei, hör auf und sag es mir.`,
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
      `${dauerText} locker mit etwas, das «${stelle}» nicht belastet (zum Beispiel ${ausweichBeispiele(sperre)} — was du hast). ` +
      `Geht davon nichts schmerzfrei, ist der Tag frei. Sag mir, was du gemacht hast.`,
    sessionTyp: "z1z2",
    durationMin: dauer,
    arbeitMin: null,
    watchSport: null,
    watchEligible: false,
  };
}

/** " (am 01.10. und am 25.10., danach wieder am 20.11.)" — oder "", wenn die Tage nicht mehr bekannt sind. */
export function rueckfallText(tage: readonly string[] | undefined): string {
  if (!tage?.length) return "";
  const am = tage.map((t) => `am ${tagKurz(t)}`);
  const n = STARTWERTE.beschwerde.rueckfaelleBisAbklaerung;
  return ` (${undListe(am.slice(0, n))}${am.length > n ? `, danach wieder ${undListe(am.slice(n))}` : ""})`;
}

/**
 * Warum die Sperre diese Zeile aendert, in einem Satz FUER IHN — er steht im Aenderungsprotokoll und
 * in der Nachricht zum geaenderten Plan (lib/planMeldung.ts).
 *
 * Bis zum 24.12.2026 stand ueber jeder Aenderung «Du hast eine Beschwerde gemeldet». An dem Morgen
 * las das ein Athlet, der nichts gemeldet hatte: seine Stelle war seit zwei Tagen abgeschlossen, die
 * Sperre folgte aus zwei frueheren Rueckfaellen. «Gemeldet» steht deshalb nur bei einer offenen
 * Beschwerde, sonst das, was wirklich gilt.
 */
function anlassFuer(z: SperrZeile, treffer: SperrTreffer | null, test: { ab: string; ort: string } | null): string {
  if (!treffer) return `Nach «${test!.ort}» kommt ein Test frühestens am ${tagKurz(test!.ab)} infrage.`;
  const g = treffer.grund;
  const sport = treffer.familie ? SPORT_NAME[treffer.familie] : "Training";
  const gemeldet = `Du hast «${g.ort}» gemeldet.`;
  if (g.art === "warnzeichen") return `${gemeldet} Bis das abgeklärt ist, ${g.stufe === "pause" ? "ist Pause" : "gibt es keine harten Einheiten"}.`;
  if (g.stufe === "pause" || treffer.kraft || treffer.beine || (!g.danach && !g.abklaerung)) return `${gemeldet} Was das belastet, fällt vorerst weg.`;
  if (g.aufbau && !istHarteZeile(z)) {
    return `Nach «${g.ort}» werden die Einheiten im ${sport} Woche für Woche länger, an diesem Tag sind es höchstens ${hoechstensMin(g, z.date)} Minuten, durchgehend locker.`;
  }
  if (g.abklaerung) {
    return (
      `«${g.ort}» kam innert acht Wochen zum zweiten Mal zurück${rueckfallText(g.rueckfaelle)}. ` +
      `Harte Einheiten im ${sport} gibt es darum erst wieder, wenn eine Fachperson die Stelle angesehen hat${g.danach ? ", auch wenn sie jetzt ruhig ist" : ""}.`
    );
  }
  return `Nach «${g.ort}» bist du im ${sport} noch im Aufbau, ${g.bis ? `bis und mit ${tagKurz(shift(g.bis, -1))}` : "so lange"} bleibt alles locker.`;
}

const SLOT_RANG: Record<string, number> = { am: 0, ganztags: 1, pm: 2 };

/**
 * Welche heutigen Zeilen die schon aufgezeichneten Einheiten sind: je Sportart so
 * viele, wie heute aufgezeichnet sind, in der Reihenfolge des Tages (am, ganztags, pm).
 * Ein Doppeltag mit einem gemachten Morgenlauf behaelt so nur den Morgen; der Abendlauf
 * ist weiter ein Auftrag und weicht (Pruefer, 15.11.2026).
 */
function heuteGemachteZeilen(zeilen: readonly SperrZeile[], opts: SperrOptionen): Set<number> {
  const idx = new Set<number>();
  if (!opts.heuteGemacht || opts.heuteGemacht.size === 0) return idx;
  const rest = new Map(opts.heuteGemacht);
  const heutige = zeilen
    .map((z, i) => ({ z, i }))
    .filter(({ z }) => z.date === opts.heute && !z.outcome && z.sessionTyp !== "ruhe")
    .sort((a, b) => (SLOT_RANG[a.z.slot ?? "ganztags"] ?? 1) - (SLOT_RANG[b.z.slot ?? "ganztags"] ?? 1));
  for (const { z, i } of heutige) {
    for (const f of familienDerZeile(z, opts.hauptsport).familien) {
      const n = rest.get(f) ?? 0;
      if (n > 0) {
        rest.set(f, n - 1);
        idx.add(i);
        break;
      }
    }
  }
  return idx;
}

/** Dieselben Zeilen als Tagesabschnitte, fuer Leser, die Zeile um Zeile pruefen (lib/krankheitSperre.ts). */
export function gemachteSlots(zeilen: readonly SperrZeile[], opts: SperrOptionen): ReadonlySet<string> {
  return new Set([...heuteGemachteZeilen(zeilen, opts)].map((i) => zeilen[i].slot ?? "ganztags"));
}

/**
 * Die Sperre auf eine Zeilenliste anwenden. Rein: der Aufrufer schreibt.
 *
 * Nicht angefasst werden: vergangene Tage, Zeilen mit Ergebnis (erledigt,
 * ausgefallen), Ruhetage, heute schon Gemachtes, und feste Termine oder
 * Wettkampftage — die meldet `fest`, denn einen Vereinstermin oder ein Rennen sagt
 * der Athlet ab, nicht der Code. Ein Ersatz, den die Sperre selbst geschrieben hat,
 * wird wie jede Zeile geprueft (familienDerZeile liest, was er ist): passt er zur
 * Sperre, bleibt er; wurde sie strenger, weicht auch er.
 */
export function wendeSperreAn<T extends SperrZeile>(zeilen: readonly T[], sperre: Sperre, opts: SperrOptionen): SperrErgebnis<T> {
  if (sperre.leer) return { zeilen: [...zeilen], geaendert: [], fest: [], heuteGemacht: [] };
  const out: T[] = [];
  const geaendert: SperrAenderung<T>[] = [];
  const fest: SperrErgebnis<T>["fest"] = [];
  const heuteGemacht: SperrErgebnis<T>["heuteGemacht"] = [];
  const gemacht = heuteGemachteZeilen(zeilen, opts);
  for (const [i, z] of zeilen.entries()) {
    if (z.date < opts.heute || z.outcome) {
      out.push(z);
      continue;
    }
    // Ein Test nach dem Abschluss: zu frueh.
    const testZuFrueh = istTestZeile(z) ? testSperreFuer(z, sperre, opts) : null;
    const treffer = sperrGrundFuer(z, sperre, opts);
    if (!treffer && !testZuFrueh) {
      const baustein = gemacht.has(i) ? null : bausteinTreffer(z, sperre, opts);
      if (!baustein) {
        out.push(z);
        continue;
      }
      const { ersatz, nurBaustein } = bausteinErsatz(z, baustein);
      out.push({ ...z, ...ersatz } as T);
      geaendert.push({
        zeile: z,
        ersatz,
        text: `${tagKurz(z.date)} «${kurzTitel(z.title)}» → ${nurBaustein ? `ohne ${bausteinNamen(baustein.was)}` : ersatz.title}`,
        anlass: baustein.id === AUFNAHME_SPERRE ? "Sprünge kommen erst, wenn du gesagt hast, dass du sie ohne Beschwerden machen kannst." : `Wegen «${baustein.ort}» gibt es ${baustein.bis ? `bis und mit ${tagKurz(shift(baustein.bis, -1))}` : "vorerst"} keine ${bausteinNamen(baustein.was)}.`,
        ...(nurBaustein ? { nurBaustein: true as const } : {}),
        ...(baustein.id === AUFNAHME_SPERRE ? { offeneAntwort: true as const } : {}),
      });
      continue;
    }
    // Heute schon gemacht: die Zeile ist das, was er getan hat, kein Auftrag mehr.
    if (gemacht.has(i)) {
      heuteGemacht.push({ date: z.date, title: z.title });
      out.push(z);
      continue;
    }
    if (z.sessionTyp === "fix" || z.sessionTyp === "wettkampf") {
      const g = treffer?.grund;
      fest.push({
        date: z.date,
        title: z.title,
        grund: g ? `${g.stufe === "pause" && !treffer?.beine ? "Pause" : "nur locker"} wegen «${g.ort}»` : `Test erst ab ${tagKurz(testZuFrueh!.ab)}`,
      });
      out.push(z);
      continue;
    }
    let ersatz: SperrErsatz;
    if (treffer) {
      ersatz =
        treffer.kraft === "ohneBeine" || treffer.kraft === "leicht"
          ? kraftErsatz(z, treffer.grund, treffer.kraft)
          : treffer.beine
            ? beinErsatz(z, treffer.grund, treffer.familie)
            : ersatzFuer(z, treffer.grund, treffer.familie, opts, sperre);
    } else {
      const dauer = z.durationMin != null && z.durationMin > 0 ? z.durationMin : null;
      ersatz = {
        title: `Locker statt «${kurzTitel(z.title)}»`,
        detail: `${dauer != null ? `${dauer} Min` : "Die geplante Zeit"} locker im Grundlagenbereich.`,
        sessionTyp: "z1z2",
        durationMin: dauer,
        arbeitMin: null,
        watchSport: z.watchSport ?? null,
        watchEligible: false,
      };
    }
    const neu = { ...z, ...ersatz } as T;
    out.push(neu);
    geaendert.push({ zeile: z, ersatz, text: `${tagKurz(z.date)} «${kurzTitel(z.title)}» → ${ersatz.title}`, anlass: anlassFuer(z, treffer, testZuFrueh) });
  }
  return { zeilen: out, geaendert, fest, heuteGemacht };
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
  const treffer = sperrGrundFuer(z, sperre, opts);
  if (treffer) {
    const g = treffer.grund;
    const sport = treffer.familie ? SPORT_NAME[treffer.familie] : "Training";
    if (treffer.kraft === "ohneBeine") {
      return `«${z.title}» am ${z.date}: wegen «${g.ort}» (Beschwerde ${g.id}) nur Kraft für Oberkörper und Rumpf, keine Beinübungen (Kniebeugen, Ausfallschritte, Wadenheben, Sprünge).`;
    }
    if (treffer.kraft === "leicht") {
      return `«${z.title}» am ${z.date}: wegen «${g.ort}» (Beschwerde ${g.id}) nur leichte Beinkraft (eigenes Körpergewicht oder leichte Last, Schmerz höchstens 3 von 10), schwere Beinkraft erst nach dem Abschluss.`;
    }
    if (treffer.beine) {
      return (
        `«${z.title}» am ${z.date}: solange «${g.ort}» schon im Alltag schmerzt, ist auch ${(treffer.familie && IN_DER_SPORTART[treffer.familie]) ?? "im Ersatztraining"} ` +
        `keine harte Einheit erlaubt, nur Lockeres (Beschwerde ${g.id}) — bis Gehen und Treppen als schmerzfrei gemeldet sind (manage_injury action 'update' mit alltagSchmerzfrei).`
      );
    }
    if (g.art === "warnzeichen") {
      return g.stufe === "pause"
        ? `«${z.title}» am ${z.date}: wegen «${g.ort}» ist gerade gar kein Training eingetragen (Beschwerde ${g.id}).`
        : `«${z.title}» am ${z.date}: wegen «${g.ort}» ist bis zur Abklärung keine harte Einheit und kein Test erlaubt (Beschwerde ${g.id}).`;
    }
    if (g.stufe === "pause") return `«${z.title}» am ${z.date}: ${sport} pausiert wegen «${g.ort}» (Beschwerde ${g.id}, seit ${g.seit}) — auch locker nicht.`;
    if (!istHarteZeile(z) && g.aufbau) {
      const max = hoechstensMin(g, z.date);
      const kopf = `«${z.title}» am ${z.date}: ${sport} ist nach «${g.ort}» im Wiederaufbau (Beschwerde ${g.id}), an diesem Tag höchstens ${max} Minuten durchgehend locker`;
      return zuLangFuerLocker(z, g) ? `${kopf}.` : `${kopf}, nie mit Gehen auf eine Zieldauer aufgefüllt.`;
    }
    if (!istHarteZeile(z) && zuLangFuerLocker(z, g)) {
      return `«${z.title}» am ${z.date}: ${sport} ist wegen «${g.ort}» nur locker erlaubt, in der ersten Woche (bis ${shift(g.stufeSeit, LOCKER_MINDESTENS_TAGE - 1)}) höchstens ${LOCKER_ERSTE_WOCHE_MAX_MIN} Minuten je Einheit (Beschwerde ${g.id}).`;
    }
    const ab = intensitaetAb(g);
    if (ab == null) {
      return (
        `«${z.title}» am ${z.date}: «${g.ort}» kam innert acht Wochen zum zweiten Mal zurück${rueckfallText(g.rueckfaelle)} (Beschwerde ${g.id}). In ${sport} gibt es keine harte Einheit, keine Antritte und keinen Test, ` +
        `bis eine Fachperson die Stelle angesehen hat und er das bestätigt (manage_injury action 'update' mit abgeklaert und grund). Ein schmerzfreier Belastungstest reicht dafür nicht.`
      );
    }
    if (istTestZeile(z)) {
      return `«${z.title}» am ${z.date}: ${sport} ist wegen «${g.ort}» nur locker erlaubt (Beschwerde ${g.id}) — ein Test frühestens eine Woche nach dem Abschluss, also nicht vor dem ${shift(ab, TEST_NACH_ABSCHLUSS_TAGE)}.`;
    }
    return `«${z.title}» am ${z.date}: ${sport} ist wegen «${g.ort}» nur locker erlaubt (Beschwerde ${g.id}) — keine harten Einheiten, Antritte oder Steigerungen vor dem ${ab}, Tests eine Woche nach dem Abschluss.`;
  }
  if (istTestZeile(z)) {
    const t = testSperreFuer(z, sperre, opts);
    if (t) return `«${z.title}» am ${z.date}: nach «${t.ort}» ist ein Test frühestens ab ${t.ab} erlaubt.`;
  }
  return null;
}

// ── Melden, nachfuehren, abschliessen ────────────────────────────────────────

/**
 * Enthaelt diese EINE Zeile einen Baustein, der nach einer Beschwerde gesperrt ist? Der Rest der
 * Einheit ist erlaubt, deshalb getrennt von sperrVerstoss.
 */
export function bausteinVerstoss(z: SperrZeile, sperre: Sperre, opts: SperrOptionen): string | null {
  if (z.date < opts.heute) return null;
  const t = bausteinTreffer(z, sperre, opts);
  if (!t) return null;
  if (t.id === AUFNAHME_SPERRE) {
    return (
      `«${z.title}» am ${z.date}: enthält ${bausteinNamen(t.was)}. Er hat noch nicht gesagt, ob er in den letzten sechs Monaten Beschwerden hatte und ob er schmerzfrei springen kann: ` +
      "bis dahin sind Sprünge gesperrt. Frag ihn, und trag die Antwort ein (update_athlete_settings, aufnahme). Der Rest der Einheit ist erlaubt."
    );
  }
  return (
    `«${z.title}» am ${z.date}: enthält ${bausteinNamen(t.was)}. Das ist wegen «${t.ort}» (Beschwerde ${t.id}) gesperrt, ` +
    `${t.bis ? `bis und mit ${shift(t.bis, -1)}` : "solange sie offen ist und noch sechs Wochen danach"}. Der Rest der Einheit ist erlaubt.`
  );
}

/** Der Befund des Validators (Punkte 22 und 23) zu einer Zeile: fuer den Coach und in den Worten des Athleten. */
export function sperrBefund(z: SperrZeile, sperre: Sperre, opts: SperrOptionen): { text: string; athletenText: string } | null {
  const text = sperrVerstoss(z, sperre, opts);
  if (text) {
    const g = z.sessionTyp === "kraft" ? null : sperrGrundFuer(z, sperre, opts)?.grund;
    return { text, athletenText: g?.aufbau ? `«${z.title}» ist mehr, als im Wiederaufbau nach «${g.ort}» vorgesehen ist.` : `«${z.title}» passt nicht zu dem, was du deinem Coach an Beschwerden gemeldet hast.` };
  }
  const baustein = bausteinVerstoss(z, sperre, opts);
  const t = baustein && bausteinTreffer(z, sperre, opts);
  if (t && t.id === AUFNAHME_SPERRE) return { text: baustein!, athletenText: `«${z.title}» enthält ${bausteinNamen(t.was)}. Die kommen erst, wenn du gesagt hast, dass du sie ohne Beschwerden machen kannst.` };
  return t ? { text: baustein, athletenText: `«${z.title}» enthält ${bausteinNamen(t.was)}: das ist wegen «${t.ort}» ${t.bis ? `bis ${tagKurz(shift(t.bis, -1))}` : "vorerst"} gesperrt.` } : null;
}

export type BeschwerdeEingabe = {
  action?: string;
  id?: string;
  art?: string;
  ort?: string;
  sportarten?: unknown;
  /** Bei update: Sportarten, die die Stelle doch nicht belastet — nur mit `grund`. */
  sportartenFrei?: unknown;
  stufe?: string;
  schmerzBelastung?: number;
  /** Setzt nur der Code (lib/wertBelegWerkzeuge.ts): die Zahl stammt aus seiner Nachricht. */
  urheber?: string;
  morgenDanach?: string;
  alltagSchmerzfrei?: boolean;
  belastungstestSchmerzfrei?: boolean;
  seit?: string;
  notiz?: string;
  grund?: string;
  /** Eine Fachperson hat die Stelle angesehen — braucht `grund` (bei wem, was kam heraus). */
  abgeklaert?: boolean;
};

export type MeldeOptionen = {
  /** Der laengste Lauf in den Wochen vor diesem Tag, in Minuten — der Stand, zu dem der Wiederaufbau zurueckfuehrt. */
  laengsterLaufVor?: (tag: string) => number | null;
};

/**
 * Was das Modell schickt, in die erwarteten Typen: Zahlen und Wahrheitswerte kommen bei
 * manchen Anbietern als Text ("8", "true"), obwohl das Schema sie als Zahl verlangt.
 * Vorher fiel "8" einfach weg, und eine Meldung mit Schmerz 8 galt als ohne Angabe.
 */
function bereinigeEingabe(roh: BeschwerdeEingabe): BeschwerdeEingabe {
  const e: BeschwerdeEingabe = { ...roh };
  const zahl = e.schmerzBelastung as unknown;
  if (typeof zahl === "string" && zahl.trim() !== "") {
    const n = Number(zahl.replace(",", ".").replace(/\s*\/\s*10\s*$/, ""));
    e.schmerzBelastung = Number.isFinite(n) ? n : (NaN as number);
  }
  const wahr = (w: unknown): boolean | undefined => {
    if (typeof w === "boolean") return w;
    if (typeof w !== "string") return undefined;
    const s = w.trim().toLowerCase();
    if (s === "true" || s === "ja") return true;
    if (s === "false" || s === "nein") return false;
    return undefined;
  };
  if (e.alltagSchmerzfrei != null) e.alltagSchmerzfrei = wahr(e.alltagSchmerzfrei);
  if (e.belastungstestSchmerzfrei != null) e.belastungstestSchmerzfrei = wahr(e.belastungstestSchmerzfrei);
  if (e.abgeklaert != null) e.abgeklaert = wahr(e.abgeklaert);
  // Eine Liste kommt auch als JSON-Text ('["lauf"]').
  for (const feld of ["sportarten", "sportartenFrei"] as const) {
    const v = e[feld];
    if (typeof v === "string" && v.trim().startsWith("[")) {
      try {
        e[feld] = JSON.parse(v);
      } catch {
        /* bleibt Text — sportartenAus liest ihn kommagetrennt */
      }
    }
  }
  return e;
}

export type MeldeErgebnis =
  | {
      ok: true;
      liste: Beschwerde[];
      eintrag: Beschwerde;
      vorher: Beschwerde | null;
      /** Hat sich geaendert, was der Plan darf? Nur dann wird umgestellt und neu geplant. */
      sperreGeaendert: boolean;
      abgeschlossen: boolean;
      /** Er hat gerade bestaetigt, dass eine Fachperson die Stelle angesehen hat, und das gab die Intensitaet frei. */
      abgeklaert?: true;
    }
  | { ok: false; grund: string };

/** Was fuer die Stufe noch fehlt, eine Frage aufs Mal (R-140): auf drei kommt eine Zahl zurueck. Ueber der Grenze reicht die Staerke. */
const naechsteFrage = (e: BeschwerdeEingabe): string =>
  typeof e.schmerzBelastung === "number"
    ? "Frag ihn jetzt genau eines: Ist Gehen im Alltag schmerzfrei?"
    : "Frag ihn jetzt genau eines: Wie stark ist der Schmerz bei Belastung von 0 bis 10? Alles Weitere fragst du nach seiner Antwort.";

/** Die Stufe, die die Angaben mindestens verlangen — oder null, wenn sie dafuer nicht reichen. */
function stufeAusAngaben(e: BeschwerdeEingabe): BeschwerdeStufe | null {
  if (e.alltagSchmerzfrei === false) return "pause";
  if (typeof e.schmerzBelastung === "number" && e.schmerzBelastung > SCHMERZ_GRENZE) return "pause";
  if (e.morgenDanach === "schlechter") return "pause";
  if (typeof e.schmerzBelastung === "number" && e.schmerzBelastung <= SCHMERZ_GRENZE && e.alltagSchmerzfrei === true) return "beobachten";
  return null;
}

/**
 * Den Verlauf auf VERLAUF_MAX kuerzen, ohne den zuletzt genannten Stand des Alltags zu
 * verlieren: an ihm haengt die Bein-Sperre (alltagSchmerztNoch). Faellt die juengste
 * Meldung mit `alltagSchmerzfrei` aus dem Fenster, bleibt sie vorne stehen, und die
 * naechstaeltere faellt weg. Sonst galt nach zwanzig Nachtraegen ohne Angabe zum Alltag
 * das Gehen als schmerzfrei, ohne dass es jemand gesagt hatte (Pruefer, 16.11.2026).
 */
function kuerzeVerlauf(verlauf: BeschwerdeMeldung[]): BeschwerdeMeldung[] {
  if (verlauf.length <= VERLAUF_MAX) return verlauf;
  const behalten = verlauf.slice(-VERLAUF_MAX);
  if (behalten.some((m) => typeof m.alltagSchmerzfrei === "boolean")) return behalten;
  for (let i = verlauf.length - VERLAUF_MAX - 1; i >= 0; i--) {
    if (typeof verlauf[i].alltagSchmerzfrei === "boolean") return [verlauf[i], ...behalten.slice(1)];
  }
  return behalten;
}

function meldungAus(e: BeschwerdeEingabe, am: string, stufe: BeschwerdeStufe | "frei"): BeschwerdeMeldung {
  const m: BeschwerdeMeldung = { am, stufe };
  if (typeof e.schmerzBelastung === "number") {
    m.schmerzBelastung = e.schmerzBelastung;
    if (e.urheber === "athlet") m.urheber = "athlet";
  }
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
 * schon andere offen sind. Ein Nachtrag oder Abschluss, der einen Ort nennt, den
 * keine offene traegt, ist "ortFremd": vorher nahm er still die einzige offene, und
 * ein Nachtrag zum Knie stellte die Wade auf «locker» (Pruefer, 15.11.2026). Ohne Ort
 * und ohne Kennung ist bei genau einer offenen sie gemeint.
 */
function findeEintrag(liste: Beschwerde[], e: BeschwerdeEingabe, neuMoeglich: boolean): Beschwerde | null | "mehrdeutig" | "ortFremd" {
  const offen = offeneBeschwerden(liste);
  if (e.id) return offen.find((b) => b.id === e.id) ?? null;
  if (typeof e.ort === "string" && e.ort.trim()) {
    const treffer = offen.filter((b) => gleicherOrt(e.ort!, b.ort));
    if (treffer.length === 1) return treffer[0];
    if (treffer.length > 1) return "mehrdeutig";
    if (neuMoeglich) return null;
    return offen.length > 0 ? "ortFremd" : null;
  }
  if (offen.length === 1) return offen[0];
  return offen.length > 1 ? "mehrdeutig" : null;
}

/**
 * Der Ort in seinen Worten, ohne den Vermerk, was noch fehlt. Das Modell schrieb «Knie aussen (Seite noch
 * nicht genannt)», und so stand es im Titel jeder ersetzten Einheit (Probe vom 26.12.2026).
 */
const SEITE_FEHLT =
  /\s*(?:\((?=[^()]*(?:seite|links|rechts|genannt|angegeben|bekannt))[^()]*(?:nicht|unbekannt|unklar|offen(?![a-zäöüß])|fehlt|\?)[^()]*\)|[,;–—-]\s*(?:welche )?seite[^,;()]*(?:nicht|unbekannt|unklar|offen(?![a-zäöüß])|fehlt|\?)[^,;()]*)/gi;
const ortAus = (roh: unknown): string => (typeof roh === "string" ? roh.replace(/\s+/g, " ").replace(SEITE_FEHLT, "").trim().slice(0, 80) : "");

function neueId(liste: readonly Beschwerde[], zufall: () => number): string {
  for (let i = 0; i < 20; i++) {
    const id = `b${Math.floor(zufall() * 0xfffff)
      .toString(16)
      .padStart(5, "0")}`;
    if (!liste.some((b) => b.id === id)) return id;
  }
  return `b${Date.now().toString(16)}`;
}

function kuerze(liste: Beschwerde[], heute: string): Beschwerde[] {
  const offen = liste.filter((b) => !b.ende);
  // Was fuer Rueckfall, Sperrliste oder Abklaerung noch zaehlt, bleibt auch ueber die sechs hinaus.
  const zaehltAb = shift(heute, -2 * STARTWERTE.beschwerde.rueckfallFensterTage);
  const erledigt = liste
    .filter((b) => b.ende)
    .sort((a, b) => (a.ende! < b.ende! ? 1 : -1))
    .filter((b, i) => i < ERLEDIGTE_BEHALTEN || b.ende! >= zaehltAb || abklaerungOffenSeit(b, liste) != null);
  return [...offen, ...erledigt];
}

/** Eine Abklaerung ohne Ergebnis ist keine: so lang muss der Satz dazu mindestens sein. */
const KLAERUNG_FEHLT =
  "Eine Abklärung bestätigst du nur mit `grund` in einem Satz: bei wem er war und was dabei herauskam (zum Beispiel «beim Physiotherapeuten, Laufen mit Tempo wieder erlaubt»). NICHT gespeichert.";

/**
 * Der Eintrag mit dem, was aus dem Verlauf folgt: Rueckfall-Zaehler, offene Abklaerung und der
 * laengste Lauf von vor der Verletzung. Gerechnet beim Schreiben, damit es bleibt, wenn aeltere
 * Eintraege aus der Liste fallen.
 */
function mitRueckkehr(b: Beschwerde, liste: readonly Beschwerde[], opts: MeldeOptionen): Beschwerde {
  if (b.art !== "schmerz") return b;
  const n = rueckfallTage(b, liste).length;
  const offenSeit = abklaerungOffenSeit(b, liste);
  let laengste = b.laengsteVorherMin ?? null;
  if (laengste == null && b.stufe !== "beobachten" && b.sportarten.includes("lauf")) {
    // Bei einem Rueckfall zaehlt der Stand von vor der ERSTEN Verletzung: dazwischen lief er kaum.
    const frueher = n > 0 ? liste.filter((p) => p.id !== b.id && p.laengsteVorherMin && gleicheRegion(p.ort, b.ort)).map((p) => p.laengsteVorherMin!) : [];
    laengste = Math.max(0, opts.laengsterLaufVor?.(b.seit) ?? 0, ...frueher) || null;
  }
  const { abklaerungOffenSeit: _alt, ...rest } = b;
  return {
    ...rest,
    ...(n > 0 ? { rueckfaelle: n } : {}),
    ...(offenSeit ? { abklaerungOffenSeit: offenSeit } : {}),
    ...(laengste ? { laengsteVorherMin: Math.round(laengste) } : {}),
  };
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
  eingabe: BeschwerdeEingabe,
  heute: string,
  jetzt: Date = new Date(),
  zufall: () => number = Math.random,
  opts: MeldeOptionen = {},
): MeldeErgebnis {
  const liste = normalisiereBeschwerden(roh);
  const e = bereinigeEingabe(eingabe ?? {});
  const action = e.action === "close" ? "close" : e.action === "update" ? "update" : "report";
  if (typeof e.schmerzBelastung === "number" && (e.schmerzBelastung < 0 || e.schmerzBelastung > 10 || !Number.isFinite(e.schmerzBelastung))) {
    return { ok: false, grund: "schmerzBelastung muss eine Zahl zwischen 0 und 10 sein — NICHT gespeichert." };
  }
  if (e.stufe != null && e.stufe !== "" && !istStufe(e.stufe)) {
    return { ok: false, grund: `Unbekannte stufe "${e.stufe}" (erlaubt: pause, locker, beobachten) — NICHT gespeichert.` };
  }
  const gewuenscht = istStufe(e.stufe) ? e.stufe : null;
  const stempel = jetzt.toISOString();

  // ── Eine Abklaerung bestaetigen ───────────────────────────────────────────
  const klaerungText = e.abgeklaert === true && typeof e.grund === "string" ? e.grund.replace(/\s+/g, " ").trim().slice(0, 240) : "";
  if (e.abgeklaert === true && e.art !== "warnzeichen" && klaerungText.length < WARNZEICHEN_GRUND_MIN) return { ok: false, grund: KLAERUNG_FEHLT };
  const klaerung = e.abgeklaert === true ? { abgeklaertAm: heute, abgeklaertText: klaerungText } : {};
  if (e.abgeklaert === true && action !== "report") {
    // Die Beschwerde kann laengst abgeschlossen sein: dann findet findeEintrag sie nicht.
    const warten = liste.filter((b) => b.ende && abklaerungOffenSeit(b, liste) != null);
    const ort = typeof e.ort === "string" ? e.ort.trim() : "";
    const gemeint = e.id ? warten.filter((b) => b.id === e.id) : ort ? warten.filter((b) => gleicherOrt(ort, b.ort)) : offeneBeschwerden(liste).length === 0 ? warten : [];
    if (gemeint.length === 1) {
      const { abklaerungOffenSeit: _offen, ...vorherOhne } = gemeint[0];
      const eintrag: Beschwerde = { ...vorherOhne, ...klaerung, geaendertAm: stempel };
      return { ok: true, liste: liste.map((b) => (b.id === eintrag.id ? eintrag : b)), eintrag, vorher: gemeint[0], sperreGeaendert: true, abgeschlossen: false, abgeklaert: true };
    }
  }

  const ziel = findeEintrag(liste, e, action === "report");
  if (ziel === "mehrdeutig") {
    return {
      ok: false,
      grund: `Mehrere offene Beschwerden — nenn die id: ${offeneBeschwerden(liste)
        .map((b) => `${b.id} (${b.ort})`)
        .join(", ")}. NICHT gespeichert.`,
    };
  }
  if (ziel === "ortFremd") {
    return {
      ok: false,
      grund:
        `Keine offene Beschwerde «${String(e.ort).trim()}». Offen ist: ${offeneBeschwerden(liste)
          .map((b) => `${b.id} (${b.ort})`)
          .join(", ")}. Meinst du diese, nenn ihre id. Ist es eine andere Stelle: action 'report'. NICHT gespeichert.`,
    };
  }

  // ── Neu ────────────────────────────────────────────────────────────────────
  if (action === "report" && !ziel) {
    const ort = ortAus(e.ort);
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
          return { ok: false, grund: `Für "beobachten" braucht es: Schmerz bei Belastung höchstens ${SCHMERZ_GRENZE} von 10 UND ein schmerzfreier Alltag. ${naechsteFrage(e)} NICHT gespeichert.` };
        }
        if (gewuenscht === "locker" && e.alltagSchmerzfrei !== true) {
          return { ok: false, grund: `"locker" (die Sportart bleibt erlaubt, nur ohne Intensität) setzt einen schmerzfreien Alltag voraus. Ist das Gehen noch nicht schmerzfrei, ist es "pause". NICHT gespeichert.` };
        }
        stufe = gewuenscht;
      } else if (ausAngaben) {
        stufe = ausAngaben;
      } else {
        return { ok: false, grund: `Es fehlt die Einschätzung. ${naechsteFrage(e)} Kann er die Sportart gerade gar nicht ausüben, setz stufe "pause". NICHT gespeichert.` };
      }
      sportarten = s.ok;
      if (sportarten.length === 0 && stufe !== "beobachten") {
        return { ok: false, grund: `Es fehlt \`sportarten\`: welche Sportarten die Stelle belastet (${BESCHWERDE_SPORTARTEN.join(", ")}). NICHT gespeichert.` };
      }
    }
    const roh0: Beschwerde = {
      id: neueId(liste, zufall),
      art,
      ort,
      sportarten,
      stufe,
      seit,
      stufeSeit: heute,
      verlauf: [meldungAus(e, heute, stufe)],
      // "beobachten" sperrt nichts: kein Anlass fuer die Planpflege (beschwerdenGeaendertAm).
      geaendertAm: stufe !== "beobachten" ? stempel : NIE,
      ...(art === "schmerz" ? klaerung : {}),
    };
    const eintrag = mitRueckkehr(roh0, [...liste, roh0], opts);
    // Der zweite Rueckfall sperrt die Intensitaet, auch wenn die Stelle nur leicht zwickt.
    const sperrt = stufe !== "beobachten" || eintrag.abklaerungOffenSeit != null;
    if (sperrt) eintrag.geaendertAm = stempel;
    return { ok: true, liste: kuerze([...liste, eintrag], heute), eintrag, vorher: null, sperreGeaendert: sperrt, abgeschlossen: false };
  }

  if (!ziel) {
    return { ok: false, grund: "Keine offene Beschwerde gefunden. Für eine neue: action 'report' mit ort, sportarten und den Angaben. NICHT gespeichert." };
  }
  const vorher = ziel;

  // ── Abschliessen ───────────────────────────────────────────────────────────
  if (action === "close") {
    const grund = typeof e.grund === "string" ? e.grund.replace(/\s+/g, " ").trim().slice(0, 160) : "";
    if (vorher.art === "warnzeichen") {
      if (grund.length < WARNZEICHEN_GRUND_MIN) {
        return {
          ok: false,
          grund:
            "Ein Warnzeichen schliesst du nur mit `grund` in einem Satz: ärztlich abgeklärt (bei wem, was kam heraus?) oder eindeutig abgeklungen (seit wann, auch unter Belastung?). NICHT gespeichert.",
        };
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
    const roh0: Beschwerde = {
      ...vorher,
      ...(vorher.art === "schmerz" ? klaerung : {}),
      ende: heute,
      endeGrund: grund || "schmerzfrei",
      verlauf: kuerzeVerlauf([...vorher.verlauf, meldungAus(e, heute, "frei")]),
      // Endet eine Beobachtung, aendert sich am Plan nichts.
      geaendertAm: vorher.stufe !== "beobachten" ? stempel : vorher.geaendertAm,
      // Nach «nur locker»: ein Test erst, wenn eine Woche mit Intensitaet gut ging.
      ...(vorher.art === "schmerz" && vorher.stufe === "locker" ? { testAb: shift(heute, TEST_NACH_ABSCHLUSS_TAGE) } : {}),
    };
    const eintrag = mitRueckkehr(roh0, liste.map((b) => (b.id === vorher.id ? roh0 : b)), opts);
    return {
      ok: true,
      liste: kuerze(liste.map((b) => (b.id === vorher.id ? eintrag : b)), heute),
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
    // Lockern (kein Training → nur keine harte Einheit) nur mit einem Grund: bei Atemnot
    // oder Brustschmerz reicht ein Modell, das "geht schon wieder" liest, nicht.
    const grund = typeof e.grund === "string" ? e.grund.replace(/\s+/g, " ").trim() : "";
    if (gewuenscht && STRENGE[gewuenscht] < STRENGE[vorher.stufe] && grund.length < WARNZEICHEN_GRUND_MIN) {
      return {
        ok: false,
        grund:
          "Ein Warnzeichen lockerst du nur mit `grund` in einem Satz: was sich geändert hat (ärztlich abgeklärt — mit welchem Ergebnis, oder seit wann keine Zeichen mehr, auch in Ruhe). NICHT gespeichert.",
      };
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

  // Genannte Sportarten kommen DAZU. Bis zum Pruefer vom 15.11.2026 ersetzten sie die
  // Liste: "jetzt tut es auch beim Radfahren weh" mit nur ["rad"] hob die Laufpause auf.
  // Weg faellt eine Sportart nur ausdruecklich (sportartenFrei) und mit Grund.
  let sportarten = [...(vorher.sportarten as SportFamilie[])];
  if (e.sportarten != null && vorher.art === "schmerz") {
    const s = sportartenAus(e.sportarten);
    if (s.abgelehnt.length > 0) return { ok: false, grund: `Unbekannte Sportart(en): ${s.abgelehnt.join(", ")}. NICHT gespeichert.` };
    for (const f of s.ok) if (!sportarten.includes(f)) sportarten.push(f);
  }
  if (e.sportartenFrei != null && vorher.art === "schmerz") {
    const s = sportartenAus(e.sportartenFrei);
    if (s.abgelehnt.length > 0) return { ok: false, grund: `Unbekannte Sportart(en) in sportartenFrei: ${s.abgelehnt.join(", ")}. NICHT gespeichert.` };
    const grund = typeof e.grund === "string" ? e.grund.replace(/\s+/g, " ").trim() : "";
    if (s.ok.length > 0 && grund.length < 10) {
      return {
        ok: false,
        grund: "Eine Sportart nimmst du nur mit `grund` aus der Sperre: woran er merkt, dass sie die Stelle nicht belastet (zum Beispiel «zweimal schmerzfrei gefahren»). NICHT gespeichert.",
      };
    }
    sportarten = sportarten.filter((f) => !s.ok.includes(f));
  }
  if (vorher.art === "schmerz" && stufe !== "beobachten" && sportarten.length === 0) {
    return { ok: false, grund: `Für «${stufe}» fehlt \`sportarten\`: welche Sportarten die Stelle belastet (${BESCHWERDE_SPORTARTEN.join(", ")}). NICHT gespeichert.` };
  }

  // Bei "beobachten" sperren die Sportarten nichts; ein Warnzeichen gilt fuer alle.
  const sportGeaendert = [...sportarten].sort().join() !== [...vorher.sportarten].sort().join();
  const verlauf = kuerzeVerlauf([...vorher.verlauf, meldungAus(e, heute, stufe)]);
  // Schmerzt der Alltag nicht mehr (oder wieder), aendert sich auch in derselben Stufe,
  // was an den Beinen gesperrt ist: dann kommen die harten Einheiten zurueck (`Sperre.beine`).
  const beineGeaendert = beinSperre(vorher) !== beinSperre({ ...vorher, stufe, verlauf });
  const roh0: Beschwerde = {
    ...vorher,
    ...(vorher.art === "schmerz" ? klaerung : {}),
    stufe,
    sportarten,
    stufeSeit: stufe !== vorher.stufe ? heute : vorher.stufeSeit,
    verlauf,
  };
  const eintrag = mitRueckkehr(roh0, liste.map((b) => (b.id === vorher.id ? roh0 : b)), opts);
  const wartete = abklaerungOffenSeit(vorher, liste) != null;
  const klaerungGeaendert = wartete !== (eintrag.abklaerungOffenSeit != null);
  const sperreGeaendert =
    stufe !== vorher.stufe || (sportGeaendert && stufe !== "beobachten" && vorher.art === "schmerz") || beineGeaendert || (klaerungGeaendert && stufe === "beobachten");
  // Nur eine Aenderung an der Sperre ist ein Anlass fuer die Planpflege — ein
  // Zwischenstand ("heute etwas besser") stoesst keinen Neuaufbau an.
  eintrag.geaendertAm = sperreGeaendert ? stempel : vorher.geaendertAm;
  return {
    ok: true,
    liste: kuerze(liste.map((b) => (b.id === vorher.id ? eintrag : b)), heute),
    eintrag,
    vorher,
    sperreGeaendert,
    abgeschlossen: false,
    ...(wartete && klaerungGeaendert ? { abgeklaert: true as const } : {}),
  };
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

/**
 * Solange schon der Alltag schmerzt, ist die Stelle akut gereizt: dann schont auch die
 * Ersatzsportart sie nur, wenn sie locker bleibt. Am 15.11.2026 plante die Wochenplanung
 * drei Tage nach einem Stich in der Wade, bei noch schmerzhaftem Gehen, 30/15-Intervalle
 * auf dem Rad. An den Beinen setzt der Code das seit dem 16.11. selbst durch
 * (`Sperre.beine`), denn mit diesem Satz im Auftrag plante der Neuaufbau dieselben
 * Intervalle noch einmal. Anderswo (Schulter, Rücken) weiss nur das Modell, ob die Stelle
 * in der Ersatzsportart mitarbeitet: dort bleibt es beim Auftrag.
 */
const ALLTAG_SCHMERZT =
  " Der Alltag ist noch NICHT schmerzfrei: bis er es ist, auch in der Ersatzsportart keine harte Einheit und keine Antritte, wenn die Stelle dabei mitarbeitet " +
  "(bei Fuss, Wade, Knie, Oberschenkel und Hüfte auch auf dem Rad, dem Crosstrainer und beim Rudern) — nur locker. " +
  "Und kein Belastungstest (Hüpfen, Zehenstände) in einem Plantext: der kommt erst, wenn Gehen und Treppen schmerzfrei sind.";

function letzteMeldung(b: Beschwerde): BeschwerdeMeldung | null {
  return b.verlauf.length > 0 ? b.verlauf[b.verlauf.length - 1] : null;
}

function meldungText(m: BeschwerdeMeldung): string {
  const teile: string[] = [];
  // Ohne Urheber kann die Zahl geschaetzt sein (bis 23.12.2026): dann nie als seine Angabe zitieren (R-146).
  if (m.schmerzBelastung != null) teile.push(`Schmerz bei Belastung ${m.schmerzBelastung}/10${m.urheber === "athlet" ? " laut ihm" : " (Herkunft unbekannt, nicht als seine Angabe zitieren)"}`);
  if (m.morgenDanach) teile.push(`am Morgen danach ${m.morgenDanach}`);
  if (m.alltagSchmerzfrei != null) teile.push(m.alltagSchmerzfrei ? "Alltag schmerzfrei" : "Alltag NICHT schmerzfrei");
  if (m.belastungstestSchmerzfrei != null) teile.push(m.belastungstestSchmerzfrei ? "Belastungstest schmerzfrei" : "Belastungstest NICHT schmerzfrei");
  if (m.notiz) teile.push(`«${m.notiz}»`);
  return teile.join(", ") || "ohne Angaben";
}

/**
 * Was diese Beschwerde fuer die Kraft heisst — fuer den Coach (Kontext, Auftrag, Werkzeug), in
 * denselben Stufen, die `Sperre.kraft` durchsetzt. Leer, wo der Code die Kraft nicht anfasst
 * (eine Stelle ausserhalb der Beine: das beurteilt der Coach mit dem Athleten).
 */
export function kraftSatz(b: Beschwerde): string {
  if (b.ende || b.stufe === "beobachten") return "";
  if (b.art === "warnzeichen") {
    return b.stufe === "pause"
      ? "Auch keine Krafteinheit: der Code ersetzt sie durch einen Ruhetag."
      : "Kraft nur für Oberkörper und Rumpf, moderat und ohne Pressen: der Code ersetzt Krafteinheiten mit Beinen.";
  }
  if (!istBeinOrt(b.ort)) return "Kraft bleibt, aber ohne Übungen, die die Stelle belasten.";
  return b.stufe === "pause"
    ? "Kraft nur für Oberkörper und Rumpf, keine Beinübungen (Kniebeugen, Ausfallschritte, Wadenheben, Sprünge): der Code ersetzt Krafteinheiten mit Beinen."
    : "Beinkraft nur leicht (eigenes Körpergewicht oder leichte Last, Schmerz höchstens 3 von 10), schwere Beinkraft erst nach dem Abschluss: der Code ersetzt sie.";
}

// ── Nach der Beschwerde: Wiederaufbau, Abklaerung, Sperrliste ────────────────

const undListe = (n: readonly string[]): string => (n.length < 2 ? (n[0] ?? "") : `${n.slice(0, -1).join(", ")} und ${n[n.length - 1]}`);
const sportNamen = (f: readonly SportFamilie[]): string => undListe(f.map((x) => SPORT_NAME[x]));

/** "höchstens 40 Min je Einheit bis 28.12., dann 50 bis 04.01., dann 60 bis 11.01." — ab der laufenden Woche. */
function stufenText(a: Aufbau, heute: string): string {
  return a.stufenMin
    .map((min, i) => ({ min, bis: shift(a.ab, (i + 1) * 7) }))
    .filter((s) => s.bis > heute)
    .map((s, i) => `${i === 0 ? `höchstens ${s.min} Min je Einheit` : `dann ${s.min}`} bis ${tagKurz(shift(s.bis, -1))}`)
    .join(", ");
}

/** Wiederaufbau in den Stoss-Sportarten dieser Beschwerde, solange er laeuft. */
function laufenderAufbau(b: Beschwerde, heute: string): { aufbau: Aufbau; sport: SportFamilie[] } | null {
  const aufbau = aufbauAus(b);
  const sport = (b.sportarten as SportFamilie[]).filter((f) => STOSS_FAMILIEN.has(f));
  return aufbau && aufbau.bis > heute && sport.length > 0 ? { aufbau, sport } : null;
}

/**
 * Nach dem Wiederaufbau: bis der lange Lauf wieder so lang ist wie vor der Verletzung, darf er
 * schneller wachsen als um 10 %. Die Laengengrenze (R-81) kennt nur die letzten 30 Tage, und die
 * bestehen nach einer Verletzung aus kurzen Laeufen.
 */
function laengeNachholen(b: Beschwerde, heute: string): string | null {
  const a = aufbauAus(b);
  const stufen = STARTWERTE.beschwerde.wiederaufbauStufenMin;
  const letzte = stufen[stufen.length - 1];
  if (!a || !b.sportarten.includes("lauf") || (b.laengsteVorherMin ?? 0) <= letzte || heute >= shift(a.bis, STARTWERTE.beschwerde.laengeNachholenTage)) return null;
  return (
    `Vor «${b.ort}» war der längste Lauf ${b.laengsteVorherMin} Min. Nach dem Wiederaufbau (ab ${tagKurz(a.bis)}) darf der lange Lauf bis zu diesem Stand je Woche ` +
    `${letzte - stufen[stufen.length - 2]} Min länger werden als der letzte, auch wenn das über der Längengrenze von 10 % liegt.`
  );
}

/** Was von abgeschlossenen und beobachteten Beschwerden noch gilt, und die Sperrliste jeder Beschwerde. */
function rueckkehrZeilen(liste: readonly Beschwerde[], heute: string): string[] {
  const z: string[] = [];
  for (const b of liste) {
    const danach = b.ende != null || b.stufe === "beobachten";
    const wartet = abklaerungOffenSeit(b, liste);
    const lauf = laufenderAufbau(b, heute);
    if (danach && lauf) {
      z.push(
        `- [${b.id}] «${b.ort}», WIEDERAUFBAU im ${sportNamen(lauf.sport)}: jede Einheit durchgehend locker, ${stufenText(lauf.aufbau, heute)} ` +
          `— nie mit Gehen auf eine Zieldauer auffüllen, lieber kürzer.${wartet ? "" : ` Intensität wieder ab ${tagKurz(lauf.aufbau.bis)}.`}`,
      );
    }
    if (wartet) {
      // «Nichts Neues» stimmt immer: kommt die Stelle noch einmal, traegt der juengste Eintrag die Bedingung.
      const zu = b.ende ? `. Seit dem ${tagKurz(b.ende)} ist sie abgeschlossen, seither hat er dort nichts Neues gemeldet. Trotzdem gilt` : "";
      z.push(
        `- [${b.id}] «${b.ort}» kam innert acht Wochen zum zweiten Mal zurück${rueckfallText(abklaerungTage(b, liste))}${zu}: KEINE INTENSITÄT im ${sportNamen(betroffeneSportarten(b, liste))}, bis eine Fachperson die Stelle angesehen hat. ` +
          "Der schmerzfreie Belastungstest reicht dafür nicht mehr, und verstrichene Zeit hebt es nicht auf. Frag, ob er dort war. " +
          "Bestätigt er es: manage_injury action 'update' mit dieser id, abgeklaert: true und grund (bei wem, was kam heraus). " +
          "Fragt er nach dem Grund, nenn genau das und die Tage, und behaupte keine weitere Meldung. Hast du ihm harte Einheiten schon wieder zugesagt, sag offen, dass das zu früh war.",
      );
    }
    const s = bausteinSperreAus(b, liste, heute);
    if (s) z.push(`- [${b.id}] «${b.ort}», gesperrte Bausteine: keine ${bausteinNamen(s.bausteine)}, auch nicht im Kraftblock — ${s.bis ? `wieder ab ${s.bis}` : "solange die Beschwerde offen ist und sechs Wochen danach"}.`);
    const laenge = laengeNachholen(b, heute);
    if (laenge) z.push(`- [${b.id}] ${laenge}`);
  }
  return z;
}

/** Dieselben Zeilen nur zu EINER Beschwerde — fuer die Antwort des Werkzeugs. */
export function rueckkehrSaetze(liste: readonly Beschwerde[], id: string, heute: string): string[] {
  return rueckkehrZeilen(liste, heute).filter((z) => z.startsWith(`- [${id}] `));
}

/** Was fuer diese Beschwerde heute gilt und was als Naechstes kommt — eine Zeile je Punkt. */
function lageZeilen(b: Beschwerde, heute: string): string[] {
  const z: string[] = [];
  const tage = tageZwischen(b.seit, heute);
  const letzte = letzteMeldung(b);
  const kopf = `[${b.id}] «${b.ort}» (${b.art === "warnzeichen" ? "Warnzeichen" : "Schmerz"}), seit ${b.seit} (${tage} Tage)`;
  if (b.art === "warnzeichen") {
    z.push(
      `- ${kopf}: ${b.stufe === "pause" ? "KEIN TRAINING" : "KEINE HARTE EINHEIT UND KEIN MAXIMALTEST, in keiner Sportart"}, bis es ärztlich abgeklärt oder eindeutig abgeklungen ist. ${kraftSatz(b)}`,
    );
    z.push(
      "  Empfiehl die ärztliche Abklärung AUSDRÜCKLICH, auch wenn er abwiegelt («so schlimm ist es nicht» ist keine Entwarnung). " +
        "Steht ein Pflichttermin an, den Dritte vorgeben (Kader, Verein, Schule), streichst und verschiebst du ihn nicht selbst: er meldet das Zeichen VOR der Belastung der Betreuung vor Ort, die entscheidet.",
    );
    z.push("  Abschliessen: manage_injury action 'close' mit grund (ärztlich abgeklärt — mit welchem Ergebnis; oder eindeutig abgeklungen — seit wann).");
  } else if (b.stufe === "pause") {
    z.push(
      `- ${kopf}: PAUSE für ${sportListe(b)} — keine Belastung in diesen Sportarten, auch nicht locker, kein Probelauf. Im Plan steht Ersatz ohne Stossbelastung.` +
        (alltagSchmerztNoch(b) ? ALLTAG_SCHMERZT : "") +
        ` ${kraftSatz(b)}`,
    );
    z.push(
      "  Nächster Schritt: sobald der Alltag (Gehen, Treppen) UND ein einfacher Belastungstest (zum Beispiel zehnmal einbeinig hüpfen) schmerzfrei sind → " +
        `manage_injury action 'update' mit alltagSchmerzfrei und belastungstestSchmerzfrei. Dann gilt «nur locker»: zuerst kurze Grundlage, ${wannHart(b)}, Tests danach.`,
    );
  } else if (b.stufe === "locker") {
    const ab = shift(b.stufeSeit, LOCKER_MINDESTENS_TAGE);
    const lauf = laufenderAufbau(b, heute);
    const andere = (b.sportarten as SportFamilie[]).filter((f) => !STOSS_FAMILIEN.has(f));
    z.push(
      `- ${kopf}: NUR LOCKER für ${sportListe(b)} seit ${b.stufeSeit} — Grundlage ja, keine Schwelle, kein HIT, keine Antritte oder Steigerungen, kein Test. ` +
        `Umfang in dieser Sportart bei 50–70 % von vor der Pause beginnen, höchstens +10 % je Woche. ` +
        (lauf ? `Wiederaufbau im ${sportNamen(lauf.sport)}: durchgehend locker, ${stufenText(lauf.aufbau, heute)} (der Code kürzt), nie mit Gehen auf eine Zieldauer auffüllen. ` : "") +
        (andere.length > 0 ? `${lauf ? `${sportNamen(andere)}: bis` : "Bis"} ${shift(ab, -1)} keine Einheit über ${LOCKER_ERSTE_WOCHE_MAX_MIN} Minuten (der Code kürzt sie). ` : "") +
        kraftSatz(b),
    );
    const danach = lauf ? `Der Abschluss beendet die Beschwerde, nicht den Wiederaufbau: Intensität im ${sportNamen(lauf.sport)} ab ${lauf.aufbau.bis}` : "Dann ist Intensität wieder planbar";
    z.push(
      heute >= ab
        ? `  Die schmerzfreie Woche ist um: ist er in der Sportart weiter schmerzfrei, schliess ab (manage_injury action 'close'). ${danach}, ein Test ${TEST_NACH_ABSCHLUSS_TAGE} Tage später.`
        : `  Abschliessen frühestens ab ${ab}, wenn es bis dahin schmerzfrei bleibt; vorher lehnt 'close' ab. ${danach}. Kommt der Schmerz zurück: action 'update' mit den Angaben (dann wieder Pause).`,
    );
  } else {
    z.push(`- ${kopf}: BEOBACHTEN — nichts gesperrt (${sportListe(b)}). Frag nach der nächsten Belastung nach dem Schmerz dabei (0–10), und erst am Morgen danach, ob es besser, gleich oder schlechter ist.`);
    z.push(`  Über ${SCHMERZ_GRENZE} von 10, am Morgen danach schlechter oder Schmerz im Alltag → action 'update' mit den Angaben (dann pausiert die Sportart). Ist es weg → action 'close'.`);
  }
  if (letzte) {
    const alt = tageZwischen(letzte.am, heute);
    z.push(`  Letzte Meldung ${letzte.am}: ${meldungText(letzte)}.${alt >= NACHFRAGE_NACH_TAGEN ? ` Das ist ${alt} Tage her: frag nach dem Stand, ausser <gespraechsfaden> nennt die Stelle als schon gefragt.` : ""}`);
  }
  if (ohneBesserung(b, heute)) {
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
  const danach = rueckkehrZeilen(liste, heute);
  if (offen.length === 0 && sperre.testAb.size === 0 && danach.length === 0) return "";
  const z: string[] = ["## Beschwerden (vom Athleten gemeldet — der Plan folgt diesem Stand, nicht dem Gedächtnis)"];
  for (const b of offen) z.push(...lageZeilen(b, heute));
  z.push(...danach);
  for (const [f, t] of sperre.testAb) if (!t.gekoppelt) z.push(`- Nach «${t.ort}»: ein Test im ${SPORT_NAME[f]} frühestens ab ${t.ab}.`);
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
          ? `- «${b.ort}» (Warnzeichen): KEIN TRAINING an jedem Tag dieses Plans, auch keine Kraft, bis der Athlet meldet, dass es abgeklärt ist. Plane Ruhetage.`
          : `- «${b.ort}» (Warnzeichen): keine Schwelle, kein HIT, kein Test und kein Wettkampftempo, in KEINER Sportart, an keinem Tag dieses Plans. Lockere Grundlage ist erlaubt. ${kraftSatz(b)}`,
      );
      continue;
    }
    const sport = sportListe(b);
    if (b.stufe === "pause") {
      z.push(
        `- «${b.ort}»: ${sport} PAUSIERT. Plane an KEINEM Tag eine Einheit in diesen Sportarten — auch keine lockere, keine Antritte, keinen Probelauf, keinen Test. ` +
          "Ersetze sie durch Einheiten mit weniger Stossbelastung (Rad, Crosstrainer, Schwimmen — was der Athlet hat, siehe Gedächtnis) bei gleicher Zone und Dauer. " +
          "Qualität in der Ersatzsportart nur, wenn sie die Stelle nicht belastet; im Zweifel locker. " +
          kraftSatz(b) +
          (alltagSchmerztNoch(b) ? ALLTAG_SCHMERZT : ""),
      );
    } else {
      const ab = shift(b.stufeSeit, LOCKER_MINDESTENS_TAGE);
      const lauf = laufenderAufbau(b, heute);
      const andere = (b.sportarten as SportFamilie[]).filter((f) => !STOSS_FAMILIEN.has(f));
      const testAb = shift(lauf && andere.length === 0 ? lauf.aufbau.bis : ab, TEST_NACH_ABSCHLUSS_TAGE);
      z.push(
        // Ein Test erst eine Woche nach dem Abschluss, und der kommt fruehestens am Tag `ab`
        // (Pruefer, 16.11.2026: hier stand fuer Tests der Tag `ab` selbst). Im Laufen beginnt die
        // Woche mit Intensitaet seit dem 23.12.2026 nach dem Wiederaufbau.
        `- «${b.ort}»: ${sport} NUR LOCKER (seit ${b.stufeSeit}). In diesen Sportarten nur Grundlage — keine Schwelle, kein HIT, keine Antritte, keine Steigerungen, kein Fahrtspiel, kein Test (nicht vor dem ${testAb}). ` +
          `Wiedereinstieg: der Wochenumfang in der Sportart beginnt bei 50–70 % von vor der Pause und steigt um höchstens 10 % je Woche. ` +
          (lauf ? `Im ${sportNamen(lauf.sport)} jede Einheit durchgehend locker, ${stufenText(lauf.aufbau, heute)}; nie mit Gehen auf eine Zieldauer auffüllen, und Intensität erst ab dem ${lauf.aufbau.bis}. ` : "") +
          (andere.length > 0 ? `Im ${sportNamen(andere)} ist bis zum ${shift(ab, -1)} keine Einheit länger als ${LOCKER_ERSTE_WOCHE_MAX_MIN} Minuten. ` : "") +
          "Die Qualität der Woche liegt so lange in einer Sportart, die die Stelle nicht belastet, oder entfällt. " +
          kraftSatz(b),
      );
    }
  }
  z.push(...rueckkehrZeilen(liste, heute));
  for (const [f, t] of sperre.testAb) if (!t.gekoppelt) z.push(`- Nach «${t.ort}»: im ${SPORT_NAME[f]} kein Test vor dem ${t.ab}.`);
  z.push(
    "Der Code ersetzt jede Zeile, die das bricht, durch eine lockere Ersatzeinheit — plane die Woche deshalb selbst richtig, sonst verlierst du die Gestaltung. " +
      "Phase und Ausblick nennen in dieser Zeit keinen Test und keinen Blockwechsel in den betroffenen Sportarten. Schreib in keinen Plantext eine Diagnose.",
  );
  return z.join("\n");
}

/**
 * Sperrt eine gemeldete Beschwerde heute den Test der HAUPTSPORTART? Der Grund als halber
 * Satz fuer den Kontext (Framework-Block, Ankuendigung der Testwoche), sonst null.
 *
 * Bis zum Pruefer vom 16.11.2026 galt "irgendeine Sperre" als Sperre des Tests: eine
 * Schulter beim Schwimmen nahm einem Laeufer die Ankuendigung seines Lauftests, und weil
 * nur am ersten Tag der Testwoche angekuendigt wird, fiel sie fuer die ganze Woche aus.
 * Ohne eindeutige Hauptsportart (Triathlon, Fitness, MX) sperrt nur, was jede Sportart
 * trifft: ein Warnzeichen oder schmerzendes Gehen an den Beinen.
 */
export function testSperreDerHauptsportart(roh: unknown, heute: string, hauptsport: string | null | undefined): string | null {
  const sperre = sperreAus(normalisiereBeschwerden(roh), heute);
  if (sperre.leer) return null;
  if (sperre.alle) return `wegen «${sperre.alle.ort}» kein Test, bis es ärztlich abgeklärt oder eindeutig abgeklungen ist`;
  // Ein Test ist eine harte Einheit: schmerzt an den Beinen schon das Gehen, in keiner Sportart.
  if (sperre.beine) return `wegen «${sperre.beine.ort}» schmerzt noch das Gehen, und bis es nicht mehr schmerzt, gibt es keine harte Einheit und keinen Test`;
  const familie = familieDerHauptsportart(hauptsport);
  if (!familie) return null;
  const g = sperre.familien.get(familie);
  if (g) return `${SPORT_NAME[familie]} ${g.stufe === "pause" ? "pausiert" : g.danach && !g.abklaerung ? `ist bis ${tagKurz(shift(g.bis!, -1))} im Wiederaufbau` : "ist nur locker erlaubt"} wegen «${g.ort}»`;
  const t = sperre.testAb.get(familie);
  return t ? `nach «${t.ort}» kommt ein Test im ${SPORT_NAME[familie]} erst ab ${tagKurz(t.ab)}` : null;
}

/**
 * Der Stand der Beschwerden an einem VERGANGENEN Tag, so weit er sich aus der heutigen
 * Liste lesen laesst: was erst danach gemeldet wurde, faellt weg; was erst danach
 * geschlossen wurde, ist an jenem Tag offen, mit der Stufe seiner letzten Meldung bis
 * dahin; der Verlauf endet an jenem Tag (daran haengt die Bein-Sperre). Nicht lesbar ist
 * eine spaeter freigegebene Sportart (sportartenFrei): sie gilt rueckwirkend als frei.
 */
function standAm(liste: readonly Beschwerde[], tag: string): Beschwerde[] {
  const out: Beschwerde[] = [];
  for (const b of liste) {
    if ((b.verlauf[0]?.am ?? b.seit) > tag) continue;
    const verlauf = b.verlauf.filter((m) => m.am <= tag);
    const letzte = [...verlauf].reverse().find((m) => m.stufe !== "frei");
    const nochOffen = b.ende != null && b.ende > tag;
    out.push({
      ...b,
      verlauf,
      ...(letzte ? { stufe: letzte.stufe as BeschwerdeStufe } : {}),
      ...(nochOffen ? { ende: undefined, endeGrund: undefined, testAb: undefined } : {}),
    });
  }
  return out;
}

/**
 * testSperreDerHauptsportart fuer einen vergangenen Tag, aus dem Stand dieses Tages
 * (standAm). Fuer die Ankuendigung der Testwoche: faellt die Sperre heute weg, war
 * gestern gesperrt. Mit der heutigen Liste und dem Datum von gestern sah das nur der
 * Ablauf von testAb; ein geschlossenes Warnzeichen oder wieder schmerzfreies Gehen nicht
 * (Pruefer, 16.11.2026).
 */
export function testSperreAmTag(roh: unknown, tag: string, hauptsport: string | null | undefined): string | null {
  return testSperreDerHauptsportart(standAm(normalisiereBeschwerden(roh), tag), tag, hauptsport);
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

/** Die Empfehlung zur Abklaerung — einmal je Beschwerde, aus der Planpflege: nach zwei Wochen, oder beim zweiten Rueckfall. */
export function abklaerungText(b: Beschwerde, liste: readonly Beschwerde[] = [b]): string {
  if (abklaerungOffenSeit(b, liste) != null) {
    return (
      `Deine Beschwerde («${b.ort}») ist innert acht Wochen zum zweiten Mal zurückgekommen${rueckfallText(abklaerungTage(b, liste))}. ` +
      "Lass sie bitte von einer Fachperson ansehen (Ärztin, Arzt oder Physiotherapie), auch wenn sie gerade nicht schmerzt. Ich kann von hier aus nicht beurteilen, was dahintersteckt. " +
      `Bis dahin stehen im ${sportNamen(betroffeneSportarten(b, liste))} keine harten Einheiten in deinem Plan, lockeres Training geht weiter. Sag mir, was dabei herauskommt, dann plane ich sie wieder ein.`
    );
  }
  return (
    `Deine Beschwerde («${b.ort}») hält jetzt seit über zwei Wochen an, und du bist noch nicht zurück im normalen Training. ` +
    "Lass sie bitte von einer Fachperson ansehen (Ärztin, Arzt oder Physiotherapie). Ich kann von hier aus nicht beurteilen, was es ist. " +
    "Bis du mehr weisst, bleibt dein Plan so schonend, wie er jetzt ist. Sag mir, was dabei herauskommt."
  );
}

/** Welche offenen Beschwerden die Empfehlung jetzt brauchen. */
export function abklaerungFaellig(roh: unknown, heute: string): Beschwerde[] {
  const liste = normalisiereBeschwerden(roh);
  return liste.filter((b) => !b.abklaerungEmpfohlenAm && (abklaerungOffenSeit(b, liste) != null || ohneBesserung(b, heute)));
}

/**
 * "Ueber zwei Wochen ohne Besserung" (11.3): seit 14 Tagen in der Pause, oder seit
 * 14 Tagen in «nur locker», ohne abschliessen zu koennen. Der gewoehnliche Verlauf —
 * eine Woche Pause, eine Woche locker, dann zu — erreicht Tag 14 MIT Besserung; bis
 * zum Pruefer vom 15.11.2026 bekam er genau dann "haelt seit ueber zwei Wochen an".
 */
function ohneBesserung(b: Beschwerde, heute: string): boolean {
  if (b.art !== "schmerz" || b.ende) return false;
  if (b.stufe === "pause") return tageZwischen(b.seit, heute) >= ABKLAERUNG_NACH_TAGEN;
  if (b.stufe === "locker") return tageZwischen(b.stufeSeit, heute) >= ABKLAERUNG_NACH_TAGEN;
  return false;
}

/** Ab wann nach der Pause wieder Intensitaet moeglich ist, bevor die Stufe «locker» begonnen hat — als halber Satz. */
export function wannHart(b: Beschwerde): string {
  const sport = b.sportarten as SportFamilie[];
  const stoss = sport.filter((f) => STOSS_FAMILIEN.has(f));
  const wochen = aufbauAus({ ...b, stufe: "locker" })?.stufenMin.length ?? 0;
  const andere = stoss.length < sport.length ? `Intensität frühestens ${LOCKER_MINDESTENS_TAGE} Tage später` : null;
  return [stoss.length > 0 ? `im ${sportNamen(stoss)} ${wochen} Wochen Wiederaufbau ohne Intensität` : null, andere].filter(Boolean).join(", sonst ");
}

/** Fuer /plan: was nach einer Beschwerde noch bremst, womit es endet und wann. */
function rueckkehrHinweise(b: Beschwerde, liste: readonly Beschwerde[], heute: string): string[] {
  const out: string[] = [];
  const lauf = laufenderAufbau(b, heute);
  const wartet = abklaerungOffenSeit(b, liste) != null;
  if (lauf) {
    out.push(
      `${sportNamen(lauf.sport)} nach «${b.ort}» im Aufbau: durchgehend locker, ${stufenText(lauf.aufbau, heute)}` +
        (wartet ? "" : ` Harte Einheiten frühestens ab ${tagKurz(lauf.aufbau.bis)}, Tests ab ${tagKurz(shift(lauf.aufbau.bis, TEST_NACH_ABSCHLUSS_TAGE))}, wenn es schmerzfrei bleibt.`),
    );
  }
  if (wartet) {
    out.push(
      `«${b.ort}» ist innert acht Wochen zum zweiten Mal zurückgekommen${rueckfallText(abklaerungTage(b, liste))}. Bis eine Fachperson die Stelle angesehen hat, stehen im ${sportNamen(betroffeneSportarten(b, liste))} keine harten Einheiten im Plan. ` +
        "Sag deinem Coach, was dabei herauskam.",
    );
  }
  const s = bausteinSperreAus(b, liste, heute);
  if (s?.bis) out.push(`Nach «${b.ort}» bis ${tagKurz(shift(s.bis, -1))} ohne ${bausteinNamen(s.bausteine)}.`);
  return out;
}

/** Fuer /plan: ein Satz je geltender Sperre, in den Worten des Athleten. */
export function beschwerdenHinweise(roh: unknown, heute: string): string[] {
  const out: string[] = [];
  const liste = normalisiereBeschwerden(roh);
  for (const b of liste) {
    if (b.ende) out.push(...rueckkehrHinweise(b, liste, heute));
  }
  for (const b of offeneBeschwerden(liste)) {
    if (b.art === "schmerz" && b.stufe !== "pause") out.push(...rueckkehrHinweise(b, liste, heute));
    if (b.stufe === "beobachten") continue;
    if (b.art === "warnzeichen") {
      out.push(
        b.stufe === "pause"
          ? `Wegen «${b.ort}» ist kein Training eingetragen, bis es ärztlich abgeklärt oder eindeutig abgeklungen ist. Sag deinem Coach, sobald du mehr weisst.`
          : `Wegen «${b.ort}» stehen keine harten Einheiten und kein Test im Plan, und Kraft nur für Oberkörper und Rumpf, bis es ärztlich abgeklärt oder eindeutig abgeklungen ist. Sag deinem Coach, sobald du mehr weisst.`,
      );
      continue;
    }
    const sport = sportListe(b);
    if (b.stufe === "pause") {
      out.push(
        `${sport} pausiert wegen «${b.ort}» (seit ${tagKurz(b.seit)}). Im Plan steht Ersatz, der die Stelle schont.` +
          // Sonst fragt er sich, warum die Intervalle auf dem Rad verschwunden sind (Sperre.beine).
          (beinSperre(b) ? " Solange schon das Gehen schmerzt, sind auch die anderen Einheiten locker." : "") +
          (istBeinOrt(b.ort) ? " Kraft nur für Oberkörper und Rumpf." : "") +
          " Sag deinem Coach, sobald Gehen und Hüpfen wieder schmerzfrei sind." +
          // Mit dem Tag der naechsten Pruefung: dann empfiehlt der Coach die Abklaerung (abklaerungFaellig).
          (ohneBesserung(b, heute) ? " Das dauert jetzt über zwei Wochen: Lass die Stelle von einer Fachperson ansehen." : ` Ist es bis ${tagKurz(shift(b.seit, ABKLAERUNG_NACH_TAGEN))} nicht besser, lass die Stelle von einer Fachperson ansehen.`),
      );
      if (abklaerungOffenSeit(b, liste) != null) out.push(...rueckkehrHinweise(b, liste, heute));
    } else {
      const ab = shift(b.stufeSeit, LOCKER_MINDESTENS_TAGE);
      // Was im Aufbau laeuft, steht oben: hier die Sportarten ohne Stossbelastung.
      const uebrig = laufenderAufbau(b, heute) ? (b.sportarten as SportFamilie[]).filter((f) => !STOSS_FAMILIEN.has(f)) : (b.sportarten as SportFamilie[]);
      const kraft = istBeinOrt(b.ort) ? "Beinkraft vorerst nur leicht." : "";
      if (uebrig.length > 0) {
        out.push(
          `${sportNamen(uebrig)} nach «${b.ort}» vorerst nur locker: harte Einheiten frühestens ab ${tagKurz(ab)}, Tests ab ${tagKurz(shift(ab, TEST_NACH_ABSCHLUSS_TAGE))}, wenn es schmerzfrei bleibt.` +
            (kraft ? ` ${kraft}` : ""),
        );
      } else if (kraft) out[out.length - 1] += ` ${kraft}`;
    }
  }
  return out;
}
