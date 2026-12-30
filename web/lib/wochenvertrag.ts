// Der Wochenvertrag: was eine Kalenderwoche (Montag bis Sonntag) enthalten muss
// — und ob sie es tut.
//
// ── WARUM ES DAS GIBT ───────────────────────────────────────────────────────
// Der Plan hatte drei Autoren (vollstaendiger Neuaufbau, taeglicher Nachtlauf,
// Chat-Werkzeug), und keiner war fuer die ZUSAMMENSETZUNG der Woche zustaendig.
// (Seit dem 12.11.2026 plant die Wochenplanung jede Woche in einem Zug, und der
// Nachtlauf ist weg — die Zaehlung hier bleibt das Netz darunter.)
// Der Code kannte Wochentage (Skelett), einzelne Tage (Normalisierung, Roll)
// und Vereinbarungen (Schranken) — aber keine Kalenderwoche mit einem Soll, einem
// Ist und einer Luecke. Was das Soll ausdrueckte, war Prompt-Text; was es
// pruefte, ein Hinweis auf einer eingeklappten Seite, gerechnet ueber "die
// ersten sieben Plantage" statt ueber Montag bis Sonntag.
//
// Die Folgen standen im Audit vom 10.11.2026: Kraft fehlte in 9 von 28 Wochen
// ohne Skelett-Rolle (bei Fynn in drei von fuenf), und Erichs zwei
// Qualitaetsreize pro Woche, vom Coach zugesagt, hatte nichts im Code, das sie
// haelt. Es ist dieselbe Luecke: eine Zahl pro Woche, die nur im Prompt stand.
//
// ── WAS HIER STEHT ──────────────────────────────────────────────────────────
// Reine Rechnung, importfrei bis auf lib/time.ts: sie muss ohne Datenbank
// pruefbar sein, und alle drei Autoren sowie /plan und der Chat-Kontext lesen
// DIESELBE Antwort. Wer eine Wochenzahl pruefen will, ruft `wochenBilanzen`;
// eine zweite Zaehlung daneben prueft gegen etwas anderes, als die Planung sieht.
//
//   - zaehlen:    Kraft und Qualitaet je Mo-So-Woche (Plan UND Erledigtes)
//   - Soll:       kommt vom Aufrufer (lib/planPruefKontext.ts), weil es Sportart,
//                 Level, Wochenstunden, Zyklus und Abmachungen braucht. Hier nur
//                 die strukturierten Abmachungen (`wochenregeln`) darauf anwenden.
//   - Ausnahmen:  aus STRUKTUR gerechnet (Zyklus, Taper, Lager, Krankheit), nie
//                 aus dem Wortlaut eines Phasen-Labels. Das Label schreibt das
//                 Modell frei, und schon "Kraft-Retest" schaltete sechs Pruefungen
//                 ab (Befund P-1).
//   - Netz:       fehlt nach allen Versuchen die Kraft, waehlt `kraftNetzTag` den
//                 besten freien Tag. Eingetragen wird in lib/wochenvertragNetz.ts.
//
// Was sich damit NICHT aendert: der Coach entscheidet weiter, WO und WIE die
// Kraft liegt. Der Code zaehlt und zieht eine Untergrenze ein ("Kraft nie auf
// null", R-66/R-68, Evidenzgrad A — eine Sicherheitsgrenze, keine Abwaegung).

import type { SkelettWochenregel } from "@/db/schema";
import { QUALITAET_SESSION_TYPEN } from "./intensitaet";
import { vo2maxReizMitDosis } from "./masters";
import { ERSATZ_PRAEFIXE, ersatzArt, istErsatzTitel } from "./ersatzTitel";
import { LANGER_LAUF_RUHT, type LangerLaufSoll } from "./langerLauf";
import { istMxEinheit } from "./mx";
import { istFahrtagTitel } from "./rennserie";
import { MINDESTDOSIS_MIN, planDosis } from "./reiz";
import { shiftIsoDate, weekdayShortZurich, wochenMontag } from "./time";
import { istWortSchluessel, nenntSportart, sportSchluessel, type SportSchluessel } from "./freieSportart";
import { sportFamilie, type SportFamilie } from "./sportFamilie";
import { wochenregelSportName } from "./skeleton";

/** R-66/R-68: eine Krafteinheit pro Woche ist die Untergrenze, null fuehrt zum Verlust. Fitness hat eine eigene Zahl im Sportprofil (R-157). */
export const KRAFT_MIN_JE_WOCHE = 1;
/** Plausibilitaetsgrenze fuer eine vereinbarte Wochenzahl (lib/skeleton.ts normalisiert gegen sie). */
export const WOCHENREGEL_MAX = 5;

export type WochenZeile = {
  date: string;
  title: string;
  detail?: string | null;
  sessionTyp?: string | null;
  durationMin?: number | null;
  /** Echte Arbeitszeit einer harten Einheit im Zielband (lib/reiz.ts). */
  arbeitMin?: number | null;
  slot?: string | null;
  pinned?: boolean | null;
  /** planned_workouts.outcome — "ausgefallen" zaehlt nicht als Einheit. */
  outcome?: string | null;
};

export type AusnahmeArt = "deload" | "taper" | "wettkampf" | "lager" | "rennserie" | "krank" | "beschwerde" | "wiedereinstieg" | "regel";

/** Ein Zeitraum, in dem eine Wochenzahl absichtlich nicht gilt — aus Struktur gerechnet. */
export type WochenAusnahme = {
  art: AusnahmeArt;
  von: string;
  bis: string;
  grund: string;
  /** Was diese Ausnahme aufhebt. Der Taper hebt Kraft NICHT auf (R-66), Krankheit beides. */
  gilt: ReadonlyArray<"kraft" | "qualitaet">;
};

/**
 * Eine vereinbarte Wochenzahl, strukturiert im Wochenskelett gespeichert
 * (db/schema.ts TrainingSkeleton.wochenregeln). Ersetzt "steht im Gedaechtnis":
 * ein Gedaechtnis-Eintrag ist eine Bitte, diese Regel wird gezaehlt.
 */
export type WochenRegel = SkelettWochenregel;

export type KraftSoll = {
  /** Untergrenze: darunter ist die Woche ein Befund und das Netz greift. */
  min: number;
  /** Was die Phase vorsieht — nur zur Anzeige, nie ein Befund. */
  ziel: number;
  grund: string;
};

export type WochenSoll = {
  /** null = fuer diese Sportart/diesen Athleten gibt es keine Kraft-Untergrenze. */
  kraft: KraftSoll | null;
  /**
   * null = keine Qualitaetsgrenzen (Einsteiger ohne Fenster, kein Wochenvolumen).
   * `vereinbart`: die Zahl kommt aus einer Wochenregel des Athleten — dann ist auch
   * die UNTERGRENZE eine Abmachung und ihr Fehlen eine Warnung, kein Hinweis.
   */
  qualitaet: { min: number; max: number; vereinbart?: boolean } | null;
  ausnahmen: readonly WochenAusnahme[];
  /**
   * Der VO2max-Entwicklungsblock (Wochenregel "vo2max"; Masters und seit dem 16.11.2026 alle mit Ausdauerkern): je Woche
   * so viele VO2max-Formate mit Dosis. Immer vereinbart, immer mit Ende. Fehlt = keiner.
   * Die Ausnahmen der Qualitaet (Deload, Taper, Krankheit …) lassen ihn ruhen.
   */
  vo2max?: { min: number; max: number; bis: string; grund?: string } | null;
  /**
   * Vereinbarte Sportarten je Woche (Wochenregel "sport", Fynn 05.11.2026: "Rad bleibt
   * Erhaltung, eine Einheit pro Woche"). Eine Abmachung wie die vereinbarte
   * Qualitaetszahl: ihr Fehlen ist eine Warnung mit Zweitversuch. Krankheit, Taper,
   * Wettkampf, Lager und Rennserie lassen sie ruhen (SPORT_RUHT). `ruht`: eine feste Regel sperrt
   * die Sportart an jedem Tag, der in dieser Woche noch zu planen ist («bis 10. Januar kein Rad») —
   * dann steht hier ihr Wortlaut, und die Zahl gilt nicht.
   */
  sportarten?: { sport: string; familie: SportSchluessel; name: string; min: number; grund?: string; weich?: true; ruht?: string }[];
  /**
   * Der lange Lauf je Woche (lib/langerLauf.ts, Entscheid vom 17.11.2026): fuer Laufsport und
   * Triathlon einer ab `abMin` Minuten. Fehlt = nicht verlangt (andere Sportart, Fundamentphase,
   * zu wenige Laeufe, um "lang" zu rechnen). Weich wie eine fehlende Qualitaet. `ruht` wie oben.
   */
  langerLauf?: (LangerLaufSoll & { ruht?: string }) | null;
};

/** Das Soll einer Woche — der Aufrufer rechnet es je Montag (Blockwoche, Deload und Testwoche wechseln). */
export type SollFuerWoche = (montag: string, sonntag: string) => WochenSoll;

export type WochenBilanz = {
  montag: string;
  sonntag: string;
  /** Ein Teil der Woche liegt vor `heute`. */
  angebrochen: boolean;
  /** Tage ab `heute` bis Sonntag, an denen der Plan noch keine Zeile hat. */
  offeneTage: string[];
  /** Jeder Tag ab heute hat eine Zeile: die Woche ist ausgeplant und damit beurteilbar. */
  vollstaendig: boolean;
  /** Wissen wir, was im vergangenen Teil der Woche geschah? Nur dann zaehlt "es fehlt". */
  vergangenesBekannt: boolean;
  kraft: {
    soll: number;
    ziel: number;
    /** Tage mit geplanter ODER erledigter Kraft (je Tag einmal). */
    ist: number;
    tage: string[];
    /** Tage, an denen eine Kraft stand und ausfiel — die Nachhol-Schuld. */
    ausgefallen: string[];
    ausgenommen: string | null;
  } | null;
  qualitaet: {
    min: number;
    max: number;
    ist: number;
    tage: string[];
    ausgenommen: string | null;
    /** Min-Befund nur, wenn die ganze Woche zu sehen ist. */
    minBeurteilbar: boolean;
    /** Die Zahlen kommen aus einer Wochenregel des Athleten, nicht aus dem Standardwert. */
    vereinbart: boolean;
    /**
     * Die Tage ab heute, an denen ein weiterer Reiz mit Abstand zu den harten Tagen
     * Platz haette (lib/harteTage.ts reizPlaetze). LEER heisst: der fehlende Reiz
     * verfaellt — Abstand geht vor Anzahl, und die Woche ist kein Befund. null, wenn
     * der Aufrufer den Abstand nicht kennt (dann gilt die Zahl wie bisher).
     */
    platz: string[] | null;
    /**
     * Tage mit einer harten Einheit UNTER der Mindestdosis (lib/reiz.ts): sie
     * faerbt die Woche, zaehlt aber nicht (4.2 Punkt 4).
     */
    unterDosis: string[];
    /**
     * Nur bei MX ausserhalb einer Rennserie (mxFenster): die Fahrtage der Woche, nach denen sich
     * das Fenster richtet. Fehlt = das Fenster ist das Soll.
     */
    fahrtage?: number;
  } | null;
  /** Der VO2max-Entwicklungsblock dieser Woche (R-83) — nur, wenn einer gilt. */
  vo2max?: {
    min: number;
    max: number;
    /** Tage mit einem VO2max-Format mit Dosis, geplant und nicht ausgefallen. */
    ist: number;
    tage: string[];
    ausgenommen: string | null;
    minBeurteilbar: boolean;
    bis: string;
  } | null;
  /** Vereinbarte Sportarten dieser Woche — nur, wenn eine Wochenregel "sport" gilt. */
  sportarten?: {
    sport: string;
    name: string;
    min: number;
    /** Tage mit einer Einheit dieser Sportart, geplant und nicht ausgefallen, oder aufgezeichnet. */
    ist: number;
    tage: string[];
    ausgenommen: string | null;
    minBeurteilbar: boolean;
    /** "wenn es drin liegt": eine Luecke zaehlt nur, wenn Platz gewesen waere. */
    weich?: boolean;
    /** Bei weich: der erste Tag, an dem sie Platz gehabt haette — null, wenn keiner. */
    platz?: string | null;
    /** Bei weich: steht dort eine kurze lockere Einheit, die gleich lang auf diese Sportart wechseln koennte, ihr Titel. */
    platzStatt?: string | null;
  }[];
  /** Der lange Lauf dieser Woche — nur, wenn er verlangt ist (WochenSoll.langerLauf). */
  langerLauf?: {
    abMin: number;
    laengsteMin: number;
    /** Tage mit einem Lauf ab `abMin`, geplant und nicht ausgefallen, oder vor heute aufgezeichnet. */
    ist: number;
    tage: string[];
    ausgenommen: string | null;
    beurteilbar: boolean;
  };
  /** Tage ab heute, an die eine Krafteinheit ohne Konflikt passt (leer, wenn nichts fehlt). */
  freieTage: string[];
  /** Dieselben Plaetze mit der Art, wie die Kraft dort hineinkommt — fuer das Netz. */
  netz: NetzKandidat[];
};

/** Eindeutige Kraft-Woerter — sie zaehlen auch in einer gekoppelten Einheit. "Kraftausdauer" ist Ausdauer. */
const KRAFT_WORT = /kraft(?!ausdauer)|athletik|gym\b|strength/i;
/** Ohne Typ (Altbestand) sagt nur der Titel, was es ist: dort zaehlen auch Rumpf, Core und Nordics. */
const KRAFT_TITEL = /kraft(?!ausdauer)|athletik|gym\b|strength|rumpf|core\b|nordic|oberk(?:ö|oe)rper|ganzk(?:ö|oe)rper/i;

/**
 * Eine Krafteinheit — oder eine Einheit, die eine enthaelt.
 *
 * Der Typ "kraft" entscheidet, ein Ruhetag ist nie Kraft. Traegt die Zeile einen
 * ANDEREN Typ, zaehlt sie nur mit einem eindeutigen Kraft-Wort im Titel: das
 * Schema hat einen Typ je Zeile, und "Kraft + Ride" steht als z1z2 im Plan
 * (Befund K-5). Ohne diese Zeile meldete die Bilanz "keine Kraft", und das Netz
 * legte eine zweite daneben. Ohne Typ (Altbestand) entscheidet der Titel allein.
 *
 * Frueher galt "Typ ODER Titel" ueber eine Liste: "Kraftausdauer Rad (HIT)"
 * zaehlte als Kraft, "Rumpf + Unterarmstuetz" nicht (Befund K-7).
 */
export function istKraftZeile(z: Pick<WochenZeile, "sessionTyp" | "title">): boolean {
  if (z.sessionTyp === "kraft") return true;
  // Eine Ersatzzeile der Beschwerden-Sperre ist eine lockere Ausdauereinheit, auch wenn sie
  // «Kraft + Schwelle» zitiert (lib/ersatzTitel.ts). Sonst galt sie als Kraft der Woche und
  // fuer die Kraft-Abstands-Regel als schwere Beinkraft.
  if (z.sessionTyp === "ruhe" || istErsatzTitel(z.title)) return false;
  return (z.sessionTyp ? KRAFT_WORT : KRAFT_TITEL).test(z.title);
}

const istRuheZeile = (z: Pick<WochenZeile, "sessionTyp" | "title">) =>
  z.sessionTyp === "ruhe" || (!z.sessionTyp && /^\s*(ruhetag|ruhe|pause|frei)\b/i.test(z.title));

const istAusgefallen = (z: Pick<WochenZeile, "outcome">) => z.outcome === "ausgefallen";

/** Was eine vereinbarte Sportart ruhen laesst — Krankheit, Taper, Wettkampf, Lager, Rennserie (nicht der Deload: eine lockere Einheit passt dort). */
const SPORT_RUHT: ReadonlySet<AusnahmeArt> = new Set<AusnahmeArt>(["krank", "taper", "wettkampf", "lager", "rennserie"]);

/**
 * Welche Sportart eine Planzeile ist — am Titel. Die Ersatzzeilen der Beschwerden-Sperre
 * zuerst, an ihren genauen Anfaengen (lib/ersatzTitel.ts ersatzArt): «Locker aufs Rad statt X»
 * ist Rad, «Locker statt «X»» ist die Sportart von X (nur die Intensitaet weicht), «Ersatz
 * ohne X — …» ist offen, «Pause — …» ein Ruhetag. Sonst, auch fuer einen Titel des Modells
 * («Rad statt Lauf wegen Regen»): die Sportart vor «statt», dann die danach, sonst sportFamilie
 * ueber den Titel. Abgestimmt mit «Konten und Chats» und «Framework-Delta» (16.11.2026).
 */
export function familieDerPlanzeile(title: string | null | undefined): SportFamilie | null {
  const t = title ?? "";
  const art = ersatzArt(t);
  if (art === "ohne" || art === "pause") return null;
  if (art === "rad") return "rad";
  if (art === "locker") {
    const rest = t.slice(ERSATZ_PRAEFIXE.locker.length);
    return sportFamilie(rest.includes("»") ? rest.slice(0, rest.lastIndexOf("»")) : rest);
  }
  if (/^\s*ersatz\s+ohne\b/i.test(t)) return null;
  const m = /^(.*?)\bstatt\b(.*)$/i.exec(t);
  if (m) {
    const vor = sportFamilie(m[1]);
    if (vor && vor !== "sonst") return vor;
    return sportFamilie(m[2].replace(/[«»"„“]/g, " "));
  }
  return sportFamilie(t);
}

/**
 * Zaehlt diese Planzeile zur vereinbarten Sportart? Eine freie Sportart («Rudern», lib/freieSportart.ts)
 * steht am Wort im Titel. Bei «Rudern statt Lauf» gilt, was stattfindet; bei «Locker statt «Rudern 5x500 m»»
 * weicht nur die Intensitaet. «Rudern + Kraft» ist beides, eine Uebung im Krafttitel keine Rudereinheit.
 */
export function zeileZaehltZu(title: string | null | undefined, sportart: SportSchluessel): boolean {
  if (!istWortSchluessel(sportart)) return familieDerPlanzeile(title) === sportart;
  const t = title ?? "";
  const art = ersatzArt(t);
  if ((art && art !== "locker") || /^\s*ersatz\s+ohne\b/i.test(t)) return false;
  // Was in einem Krafttitel in Klammern oder hinter dem Doppelpunkt steht, sind Uebungen.
  const teil = (art === "locker" ? t : t.split(/\bstatt\b/i)[0])
    .replace(/\([^)]*\)/g, (klammer, stelle: number, ganz: string) => (sportFamilie(ganz.slice(0, stelle)) === "kraft" ? " " : klammer));
  if (/[:—–]/.test(teil) && sportFamilie(teil.split(/[:—–]/)[0]) === "kraft") return false;
  return teil.split(/[+&/]|(?<![a-zäöüß])und(?![a-zäöüß])/i).some((x) => nenntSportart(x, sportart));
}

/** Eine aufgezeichnete Einheit: ihre Familie, dazu in Worten, was sie war (fuer eine Sportart ohne Familie). */
type SportErledigt = { date: string; familie: SportFamilie | null; was?: string | null; durationMin?: number | null };

const erledigtZaehltZu = (e: SportErledigt, sportart: SportSchluessel): boolean =>
  istWortSchluessel(sportart) ? nenntSportart(e.was, sportart) : e.familie === sportart;

const wochenTage = (montag: string): string[] => Array.from({ length: 7 }, (_, i) => shiftIsoDate(montag, i));

/** Betrifft die Ausnahme diese Woche — und hebt sie `was` auf? */
function ausnahmeFuer(
  ausnahmen: readonly WochenAusnahme[],
  montag: string,
  sonntag: string,
  was: "kraft" | "qualitaet",
): WochenAusnahme | null {
  return ausnahmen.find((a) => a.gilt.includes(was) && a.von <= sonntag && a.bis >= montag) ?? null;
}

/**
 * Eine vereinbarte Wochenzahl auf das Soll einer Woche anwenden.
 *
 * Eine Regel mit `bis` vor dem Montag ist abgelaufen und zaehlt nicht mehr —
 * "diese Woche keine Kraft" vergisst sich damit von selbst. Eine Regel mit `ab`
 * nach dem Sonntag gilt noch nicht ("ab naechster Woche zwei harte Einheiten"):
 * ohne den Beginn galt sie sofort fuer die laufende Woche, und der fehlende Reiz
 * landete am einzigen freien Tag — dem nach einem harten. Mehrere Regeln
 * desselben Typs: die juengste im Array gewinnt (der Coach ersetzt, haengt nicht an).
 */
export function wendeRegelnAn(soll: WochenSoll, regeln: readonly WochenRegel[] | null | undefined, montag: string, sonntag: string): WochenSoll {
  if (!regeln?.length) return soll;
  const gilt = (typ: WochenRegel["typ"]) =>
    [...regeln].reverse().find((r) => r.typ === typ && (r.bis == null || r.bis >= montag) && (r.ab == null || r.ab <= sonntag));
  let { kraft, qualitaet } = soll;
  const ausnahmen = [...soll.ausnahmen];

  const rk = gilt("kraft");
  if (rk && typeof rk.min === "number") {
    if (rk.min <= 0) {
      // Ausdrueckliche Entscheidung des Athleten: fuer diesen Zeitraum keine Kraft verlangen.
      ausnahmen.push({
        art: "regel",
        von: montag,
        bis: rk.bis ?? sonntag,
        grund: rk.grund ? `vereinbart: ${rk.grund}` : "vereinbart: keine Kraft in diesem Zeitraum",
        gilt: ["kraft"],
      });
    } else {
      const min = Math.min(Math.round(rk.min), WOCHENREGEL_MAX);
      kraft = { min, ziel: Math.max(kraft?.ziel ?? min, min), grund: rk.grund ? `vereinbart: ${rk.grund}` : "vereinbart" };
    }
  }

  const rq = gilt("qualitaet");
  if (rq && (typeof rq.min === "number" || typeof rq.max === "number")) {
    const grenze = (n: number) => Math.min(Math.max(Math.round(n), 0), WOCHENREGEL_MAX);
    const hatMin = typeof rq.min === "number";
    const hatMax = typeof rq.max === "number";
    let min = hatMin ? grenze(rq.min!) : (qualitaet?.min ?? 0);
    let max = hatMax ? grenze(rq.max!) : Math.max(qualitaet?.max ?? min, min);
    // Nur eine Seite vereinbart: die andere zieht mit, damit die Woche nie zugleich
    // zu voll und zu leer ist. "Hoechstens eine" (oder "keine harte Einheit") senkt
    // auch die Untergrenze — vorher hob die Standard-Untergrenze das Maximum wieder an.
    if (hatMax && !hatMin) min = Math.min(min, max);
    else max = Math.max(max, min);
    qualitaet = { min, max, vereinbart: true };
  }

  // Der Entwicklungsblock (R-83): nur mit Ende — ein Block ohne Ende ist keiner.
  let vo2max = soll.vo2max ?? null;
  const rv = gilt("vo2max");
  if (rv?.bis) {
    const min = Math.min(Math.max(Math.round(rv.min ?? 1), 1), WOCHENREGEL_MAX);
    const max = Math.max(min, Math.min(Math.round(rv.max ?? min), WOCHENREGEL_MAX));
    vo2max = { min, max, bis: rv.bis, ...(rv.grund ? { grund: rv.grund } : {}) };
  }
  // Vereinbarte Sportarten ("Rad 1x pro Woche"): je Sportart die juengste, die in dieser Woche gilt.
  const sportJe = new Map<string, WochenRegel>();
  for (const r of regeln) {
    if (r.typ !== "sport" || !r.sport || typeof r.min !== "number" || r.min < 1) continue;
    if ((r.bis != null && r.bis < montag) || (r.ab != null && r.ab > sonntag)) continue;
    sportJe.set(r.sport, r);
  }
  const sportarten = [...sportJe.values()].flatMap((r) => {
    const familie = sportSchluessel(r.sport);
    if (!familie) return [];
    return [{ sport: r.sport!, familie, name: wochenregelSportName(r.sport), min: Math.min(Math.round(r.min!), WOCHENREGEL_MAX), ...(r.grund ? { grund: r.grund } : {}), ...(r.weich ? { weich: true as const } : {}) }];
  });
  return { kraft, qualitaet, ausnahmen, ...(vo2max ? { vo2max } : {}), ...(sportarten.length > 0 ? { sportarten } : {}) };
}

/**
 * Die Bilanz je Kalenderwoche, die der Plan beruehrt — Montag bis Sonntag.
 *
 * `zeilen`: Planzeilen (Zukunft, gern auch Vergangenes). `kraftErledigt`: Tage
 * mit aufgezeichneter Kraft (aus den Aktivitaeten).
 *
 * WAS VOR HEUTE ZAEHLT: eine Krafteinheit, die im Plan stand und nicht als
 * ausgefallen gemeldet ist, ODER eine aufgezeichnete. Die Aufzeichnung allein
 * beweist nur, DASS trainiert wurde, nie dass nicht: wer Kraft ohne Uhr macht
 * (Sabrina traegt von Hand ein), haette sonst jede Woche "keine Kraft" und eine
 * zweite Einheit vom Netz. Deshalb ist `vergangenesBekannt` nur wahr, wenn der
 * Aufrufer die vergangenen Planzeilen der Woche mitgeliefert hat (/plan,
 * Netz, Neuaufbau). Der Chat laedt sie nicht — er behauptet fuer die
 * laufende Woche nichts und zeigt die kommenden.
 */
export function wochenBilanzen(a: {
  zeilen: readonly WochenZeile[];
  heute: string;
  soll: SollFuerWoche;
  kraftErledigt?: ReadonlySet<string> | null;
  /** Hat der Aufrufer die vergangenen Planzeilen der angebrochenen Woche mitgeliefert? */
  vergangenesGeliefert?: boolean;
  /** MX-Einheiten zaehlen als Qualitaet, wie das Modell sie auch getippt hat (planSanity). */
  istQualitaet?: (z: WochenZeile) => boolean;
  /** Tage, an denen ein Wettkampf oder ein anderer fester Termin die Kraft ausschliesst. */
  gesperrteTage?: ReadonlySet<string>;
  /** Die Wettkampftage selbst (aus `races`) — fuer die Erholung danach, siehe kraftNetzKandidaten. */
  renntage?: ReadonlySet<string>;
  /** Wochentage (Mo..So), die das Skelett fuer Ruhe oder feste Termine vorsieht. */
  gesperrteWochentage?: ReadonlySet<string>;
  /** Tage mit Motocross, die nicht im Plan stehen (aufgezeichnet, Rennen) — dort nie Kraft (lib/kraftAbstand.ts). */
  fahrtage?: ReadonlySet<string>;
  /** Tage, an denen eine feste Regel des Athleten Kraft verbietet (lib/festeRegelnPruefung.ts). */
  kraftVerboten?: (datum: string) => boolean;
  /** Dasselbe fuer eine andere Sportart: «Rad nur am Wochenende», «Hallenbad bis Ende Januar zu». */
  sportVerboten?: (datum: string, familie: SportSchluessel) => boolean;
  /** Zeilen, die das Netz nicht anfassen darf (Anker, gemeinsame Termine). */
  geschuetzt?: (z: WochenZeile) => boolean;
  /** Wo in dieser Woche noch ein Reiz mit Abstand Platz hat (lib/harteTage.ts) — fuer `qualitaet.platz`. */
  reizPlaetze?: (montag: string, sonntag: string) => string[];
  /** Aufgezeichnete Einheiten mit ihrer Sportart (lib/sportreihe.ts disziplinDerEinheit) — fuer die vereinbarten Sportarten vor heute. */
  sportErledigt?: readonly SportErledigt[] | null;
  /** Die Umfang-Grenze einer Woche (lib/wochenumfang.ts grenzeFuer) — fuer den Platz einer weichen Sportart. */
  umfangGrenze?: (montag: string) => number | null;
  /** Die Minuten der vergangenen Tage (Aufzeichnung samt festem Termin) — dieselbe Zahl wie der Wochenumfang. */
  vergangenProTag?: ReadonlyMap<string, number>;
  /**
   * MX als Hauptsportart ausserhalb einer Rennserie (Fynns Delta vom 14.11.2026, "Qualitaetsreize
   * nach Anzahl MX-Tage"): das Fenster der harten Einheiten haengt an den Fahrtagen der Woche
   * (lib/planPruefKontext.ts mxFensterFuer). Fehlt = das Soll gilt, wie es ist.
   */
  mxFenster?: (fahrtage: number) => { min: number; max: number } | null;
}): WochenBilanz[] {
  const istQ = a.istQualitaet ?? ((z: WochenZeile) => QUALITAET_SESSION_TYPEN.has(z.sessionTyp ?? ""));
  const montage = [...new Set(a.zeilen.map((z) => wochenMontag(z.date)))].sort();
  const out: WochenBilanz[] = [];

  for (const montag of montage) {
    const sonntag = shiftIsoDate(montag, 6);
    const tage = wochenTage(montag);
    const zeilen = a.zeilen.filter((z) => z.date >= montag && z.date <= sonntag);
    const nachHeute = tage.filter((d) => d >= a.heute);
    const offeneTage = nachHeute.filter((d) => !zeilen.some((z) => z.date === d));
    const angebrochen = montag < a.heute;
    const vergangenesBekannt = !angebrochen || a.vergangenesGeliefert === true;
    const soll = a.soll(montag, sonntag);
    const kraftAusnahme = ausnahmeFuer(soll.ausnahmen, montag, sonntag, "kraft");
    const qualAusnahme = ausnahmeFuer(soll.ausnahmen, montag, sonntag, "qualitaet");

    const bilanz: WochenBilanz = {
      montag,
      sonntag,
      angebrochen,
      offeneTage,
      vollstaendig: offeneTage.length === 0,
      vergangenesBekannt,
      kraft: null,
      qualitaet: null,
      freieTage: [],
      netz: [],
    };

    if (soll.kraft) {
      const geplant = new Set(zeilen.filter((z) => istKraftZeile(z) && !istAusgefallen(z)).map((z) => z.date));
      for (const d of a.kraftErledigt ?? []) if (d >= montag && d <= sonntag) geplant.add(d);
      bilanz.kraft = {
        soll: soll.kraft.min,
        ziel: soll.kraft.ziel,
        ist: geplant.size,
        tage: [...geplant].sort(),
        ausgefallen: [...new Set(zeilen.filter((z) => istKraftZeile(z) && istAusgefallen(z)).map((z) => z.date))].sort(),
        ausgenommen: kraftAusnahme?.grund ?? null,
      };
      if (geplant.size < soll.kraft.min && !kraftAusnahme) {
        // ALLE Zeilen, nicht nur die der Woche: der Tag vor einer harten Einheit bleibt
        // kraftfrei, und fuer den Sonntag steht diese Einheit am Montag der Folgewoche.
        bilanz.netz = kraftNetzKandidaten(bilanz, a.zeilen, a.heute, {
          gesperrteTage: a.gesperrteTage,
          renntage: a.renntage,
          gesperrteWochentage: a.gesperrteWochentage,
          fahrtage: a.fahrtage,
          kraftVerboten: a.kraftVerboten,
          geschuetzt: a.geschuetzt,
          kraftTage: geplant,
          istQualitaet: istQ,
        });
        bilanz.freieTage = [...new Set(bilanz.netz.map((k) => k.datum))].sort();
      }
    }

    if (soll.qualitaet) {
      // Unter der Mindestdosis zaehlt eine harte Einheit nicht (4.2 Punkt 4) — die
      // MX-Moto zaehlt immer, fuer sie gibt es keine Dosis (lib/reiz.ts). Dieselbe
      // Ausnahme wie der Dosis-Befund in lib/planSanity.ts: das Edit-Werkzeug verlangt
      // die Zahl auch an einer als "hit" getippten Moto.
      const unterDosis = (z: WochenZeile) => planDosis(z)?.dosis === "darunter" && !istMxEinheit(z.title, z.detail ?? "");
      const q = zeilen.filter((z) => istQ(z) && !istAusgefallen(z) && !unterDosis(z));
      // MX ausserhalb einer Rennserie: die Fahrtage zaehlen zuerst, der Rest der Woche richtet
      // sich nach ihnen (mxFenster). Eine vereinbarte Zahl geht vor, eine Ausnahme hebt ohnehin auf.
      const fahrtage = new Set(zeilen.filter((z) => !istAusgefallen(z) && z.sessionTyp !== "ruhe" && istFahrtagTitel(z.title)).map((z) => z.date)).size;
      const mx = a.mxFenster && !soll.qualitaet.vereinbart ? a.mxFenster(fahrtage) : null;
      bilanz.qualitaet = {
        min: mx ? mx.min : soll.qualitaet.min,
        max: mx ? mx.max : soll.qualitaet.max,
        ...(mx ? { fahrtage } : {}),
        ist: q.length,
        tage: [...new Set(q.map((z) => z.date))].sort(),
        ausgenommen: qualAusnahme?.grund ?? null,
        // Das Minimum urteilt nur ueber eine Woche, die man ganz sieht.
        minBeurteilbar: bilanz.vollstaendig && vergangenesBekannt,
        vereinbart: soll.qualitaet.vereinbart === true,
        platz: a.reizPlaetze ? a.reizPlaetze(montag, sonntag) : null,
        unterDosis: [...new Set(zeilen.filter((z) => istQ(z) && !istAusgefallen(z) && unterDosis(z)).map((z) => z.date))].sort(),
      };
    }

    // Der VO2max-Entwicklungsblock (R-83): ein Format zaehlt nur mit Dosis — dieselbe
    // Regel wie der Erhalt (lib/masters.ts vo2maxReizMitDosis).
    if (soll.vo2max) {
      const v = zeilen.filter((z) => !istAusgefallen(z) && vo2maxReizMitDosis(z));
      const tage = [...new Set(v.map((z) => z.date))].sort();
      bilanz.vo2max = {
        min: soll.vo2max.min,
        max: soll.vo2max.max,
        ist: tage.length,
        tage,
        ausgenommen: qualAusnahme?.grund ?? null,
        minBeurteilbar: bilanz.vollstaendig && vergangenesBekannt,
        bis: soll.vo2max.bis,
      };
    }
    // Vereinbarte Sportarten: geplant und nicht ausgefallen, vor heute auch aufgezeichnet.
    // Die Aufzeichnung allein beweist nie, dass keine war — dieselbe Regel wie bei der Kraft.
    if (soll.sportarten?.length) {
      const ruht = soll.ausnahmen.find((x) => SPORT_RUHT.has(x.art) && x.von <= sonntag && x.bis >= montag) ?? null;
      bilanz.sportarten = soll.sportarten.map((s) => {
        const tageSet = new Set(zeilen.filter((z) => !istAusgefallen(z) && !istRuheZeile(z) && zeileZaehltZu(z.title, s.familie)).map((z) => z.date));
        for (const e of a.sportErledigt ?? []) if (e.date >= montag && e.date <= sonntag && e.date < a.heute && erledigtZaehltZu(e, s.familie)) tageSet.add(e.date);
        return {
          sport: s.sport,
          name: s.name,
          min: s.min,
          ist: tageSet.size,
          tage: [...tageSet].sort(),
          ausgenommen: ruht?.grund ?? s.ruht ?? null,
          minBeurteilbar: bilanz.vollstaendig && vergangenesBekannt,
          ...(s.weich
            ? weichPlatz(
                sportPlatz({
                  zeilen,
                  montag,
                  sonntag,
                  heute: a.heute,
                  familie: s.familie,
                  gesperrteTage: a.gesperrteTage,
                  renntage: a.renntage,
                  gesperrteWochentage: a.gesperrteWochentage,
                  verboten: a.sportVerboten && ((d) => a.sportVerboten!(d, s.familie)),
                  geschuetzt: a.geschuetzt,
                  istQualitaet: a.istQualitaet,
                  langerLaufAb: soll.langerLauf?.abMin ?? null,
                  sportErledigt: a.sportErledigt,
                  umfangGrenze: a.umfangGrenze,
                  vergangenProTag: a.vergangenProTag,
                }),
              )
            : {}),
        };
      });
    }
    // Der lange Lauf: ein Lauf ab der Schwelle, geplant und nicht ausgefallen, vor heute auch
    // aufgezeichnet — dieselbe Regel wie bei den vereinbarten Sportarten.
    if (soll.langerLauf) {
      const ll = soll.langerLauf;
      const ruht = soll.ausnahmen.find((x) => LANGER_LAUF_RUHT.has(x.art) && x.von <= sonntag && x.bis >= montag) ?? null;
      const tageSet = new Set(
        zeilen.filter((z) => !istAusgefallen(z) && !istRuheZeile(z) && familieDerPlanzeile(z.title) === "lauf" && (z.durationMin ?? 0) >= ll.abMin).map((z) => z.date),
      );
      for (const e of a.sportErledigt ?? []) {
        if (e.date >= montag && e.date <= sonntag && e.date < a.heute && e.familie === "lauf" && (e.durationMin ?? 0) >= ll.abMin) tageSet.add(e.date);
      }
      bilanz.langerLauf = {
        abMin: ll.abMin,
        laengsteMin: ll.laengsteMin,
        ist: tageSet.size,
        tage: [...tageSet].sort(),
        ausgenommen: ruht?.grund ?? ll.ruht ?? null,
        beurteilbar: bilanz.vollstaendig && vergangenesBekannt,
      };
    }
    out.push(bilanz);
  }
  return out;
}

const istHart = (z: Pick<WochenZeile, "sessionTyp">) => z.sessionTyp === "hit" || z.sessionTyp === "wettkampf";
const istSchwelle = (z: Pick<WochenZeile, "sessionTyp">) => z.sessionTyp === "schwelle";

/** Eine lange lockere Einheit (Long Run, lange Ausfahrt) wird nie fuer die Kraft hergegeben. */
const LANGE_EINHEIT_MIN = 75;

/** Wo und wie eine Krafteinheit in die Woche passt. */
export type NetzKandidat = {
  datum: string;
  /**
   * "leer"     der Plan hat dort noch keine Zeile
   * "ruhetag"  ein ungepinnter Ruhetag, von denen die Woche noch einen behaelt
   * "ersetzt"  die kuerzeste ungepinnte lockere Einheit der Woche (z1z2), wenn danach
   *            noch mindestens zwei andere Trainingseinheiten stehen
   */
  modus: "leer" | "ruhetag" | "ersetzt";
  ersetzt: WochenZeile | null;
  /**
   * Am Folgetag steht eine Schwelle: dort nur die leichte Fassung (Kraft-Abstand: schwere
   * Beinkraft nie in den 24 h davor). Der Tag bleibt erlaubt, damit die Woche ihre
   * Kraft behaelt, wo kein anderer Platz ist (Pruefer-Befund 16.11.2026). Dasselbe gilt fuer
   * eine zweite Krafteinheit direkt neben der ersten.
   */
  vorSchwelle?: boolean;
};

const MODUS_RANG: Record<NetzKandidat["modus"], number> = { leer: 0, ruhetag: 1, ersetzt: 2 };

/**
 * Die Tage dieser Woche, an die eine Krafteinheit ohne Konflikt passt — der
 * beste zuerst.
 *
 * Ohne diese Ersetzung griffe das Netz fast nie: das Modell schreibt je Woche
 * GENAU EINEN Ruhetag ("mindestens ein echter Ruhetag"), alle anderen Tage haben
 * eine Zeile. Wer Kraft vergessen hat, hat sie meist an einen Tag mit einer
 * lockeren Einheit nicht gesetzt — und dort gehoert sie hin: die Erhaltungsdosis
 * (30 Min) ist der staerkere Verletzungsschutz als die vierte lockere Einheit
 * (R-66, R-68).
 *
 * Geschuetzt bleiben: gepinnte Tage (eine Abmachung), feste Termine, jede harte
 * Einheit, lange lockere Einheiten, Doppeltage (ein Paar umzubauen hiesse, Zeilen
 * samt Uhr-Eintraegen zwischen Slots zu verschieben — daran sind schon Uhr-Doppel
 * entstanden), Tage, die das Skelett fuer Ruhe oder einen festen Termin vorsieht,
 * der Tag vor HIT oder Wettkampf ("nicht direkt vor HIT", 8.2) — und die Erholung
 * NACH einem Wettkampf: der Tag danach, und jeder Ruhetag, der ueber lauter
 * Ruhetage an den Wettkampf anschliesst. Diese Tage hat der Coach bewusst frei
 * gelassen ("Ruhetag nach dem Rennen"); das Netz weiss es nicht besser. Gefunden an
 * der Produktion am 11.11.2026: nach einem A-Wettkampf am Sonntag waere die Kraft
 * auf den Dienstag gefallen, den zweiten Ruhetag danach.
 */
export function kraftNetzKandidaten(
  b: Pick<WochenBilanz, "montag" | "sonntag">,
  zeilen: readonly WochenZeile[],
  heute: string,
  opts: {
    gesperrteTage?: ReadonlySet<string>;
    /** Die Wettkampftage (aus `races`): danach ist Erholung, kein Platz fuer das Netz. */
    renntage?: ReadonlySet<string>;
    gesperrteWochentage?: ReadonlySet<string>;
    /** Tage mit Motocross ausserhalb des Plans: dort nie Kraft. */
    fahrtage?: ReadonlySet<string>;
    /** Eine feste Regel des Athleten verbietet Kraft an diesem Tag. */
    kraftVerboten?: (datum: string) => boolean;
    /** Was der Aufrufer zusaetzlich schuetzt (Anker des Skeletts, gemeinsame Termine). */
    geschuetzt?: (z: WochenZeile) => boolean;
    /** Die Krafttage, die diese Woche schon hat (Plan und Aufzeichnung): eine weitere haelt Abstand zu ihnen. */
    kraftTage?: ReadonlySet<string>;
    /**
     * Was als Qualitaetseinheit zaehlt — dieselbe Frage wie in der Bilanz. Eine
     * MX-Einheit ist ein Qualitaetsreiz, auch wenn das Modell sie als z1z2 getippt
     * hat (16.4.4): sie wird nie fuer die Kraft hergegeben, und der Tag davor
     * bleibt kraftfrei (Pruefer-Befund 11.11.2026).
     */
    istQualitaet?: (z: WochenZeile) => boolean;
  } = {},
): NetzKandidat[] {
  const tage = wochenTage(b.montag);
  // `zeilen` darf ueber die Woche hinausreichen (der Montag danach zaehlt fuer den Sonntag).
  const zeilenAm = (d: string) => zeilen.filter((z) => z.date === d);
  const imTraining = (z: WochenZeile) => !istRuheZeile(z) && !istAusgefallen(z);
  const trainingsfrei = (d: string) => {
    const z = zeilenAm(d);
    return z.length > 0 && z.every(istRuheZeile);
  };
  const ruhetage = tage.filter(trainingsfrei).length;
  const trainingsZeilen = zeilen.filter((z) => z.date >= b.montag && z.date <= b.sonntag && imTraining(z));
  const schuetzt = (z: WochenZeile) => z.pinned === true || z.sessionTyp === "fix" || opts.geschuetzt?.(z) === true;
  // Hart fuer "nicht am Tag davor": HIT, Wettkampf — und was als Qualitaet zaehlt,
  // ohne so getippt zu sein (MX). Eine Schwelle am Folgetag ist nur der schlechtere Platz.
  const hart = (z: WochenZeile) => istHart(z) || (opts.istQualitaet?.(z) === true && !istSchwelle(z));
  // Die Erholung nach einem Wettkampf: der Tag danach (was auch immer dort steht), und
  // ein Ruhetag, zwischen dem und dem Wettkampf nur Ruhetage liegen. Bewusst ohne feste
  // Zahl von Tagen: wie lang die Erholung ist, hat der Plan entschieden.
  const nachRennen = (d: string): boolean => {
    const renntage = opts.renntage;
    if (!renntage || renntage.size === 0) return false;
    let davor = shiftIsoDate(d, -1);
    if (renntage.has(davor)) return true;
    if (!trainingsfrei(d)) return false;
    for (let i = 0; i < 6 && trainingsfrei(davor); i++) {
      davor = shiftIsoDate(davor, -1);
      if (renntage.has(davor)) return true;
    }
    return false;
  };

  // KEINE KRAFT AM FAHRTAG (Entscheid Fynn, 22.12.2026, lib/kraftAbstand.ts). Am Tag DAVOR
  // schon: Oberkoerper, Rumpf und leichte Beine. Ohne diesen Platz faende das Netz in der
  // Rennserie keinen mehr, seit die Kraft vom 2. Fahrtag auf den Rad-Tag gewandert ist.
  const istFahrt = (z: WochenZeile) => !istAusgefallen(z) && !istRuheZeile(z) && istFahrtagTitel(z.title);
  const fahrtag = (d: string) => opts.fahrtage?.has(d) === true || zeilenAm(d).some(istFahrt);

  const kandidaten: NetzKandidat[] = [];
  for (const d of tage) {
    if (d <= heute || opts.gesperrteTage?.has(d) || opts.gesperrteWochentage?.has(weekdayShortZurich(d))) continue;
    if (nachRennen(d) || fahrtag(d) || opts.kraftVerboten?.(d) === true) continue;
    // Der Tag vor HIT oder Wettkampf bleibt kraftfrei — vor einem Fahrtag nur die leichte Fassung.
    if (zeilenAm(shiftIsoDate(d, 1)).some((z) => !istAusgefallen(z) && !istFahrt(z) && hart(z))) continue;
    const z = zeilenAm(d);
    if (z.length === 0) {
      kandidaten.push({ datum: d, modus: "leer", ersetzt: null });
    } else if (z.every(istRuheZeile)) {
      if (!z.some(schuetzt) && ruhetage >= 2) kandidaten.push({ datum: d, modus: "ruhetag", ersetzt: null });
    } else if (z.length === 1) {
      const e = z[0];
      // Ohne Dauer ist nicht bekannt, ob es der lange Lauf ist: dann bleibt die Einheit.
      // Vorher galt "keine Dauer" als kurz — und "Long Run" ohne Minuten als die kuerzeste.
      const dauer = e.durationMin ?? 0;
      const kurz = dauer > 0 && dauer < LANGE_EINHEIT_MIN;
      const andere = trainingsZeilen.filter((x) => x !== e).length;
      const hergebbar = e.sessionTyp === "z1z2" && !schuetzt(e) && !istAusgefallen(e) && opts.istQualitaet?.(e) !== true;
      if (hergebbar && kurz && andere >= 2) kandidaten.push({ datum: d, modus: "ersetzt", ersetzt: e });
    }
  }

  // Nur wenn die Woche schon Kraft hat: dann zaehlen auch der Sonntag davor und der Montag danach.
  const kraftAm = (d: string) => opts.kraftTage?.has(d) === true || zeilenAm(d).some((z) => istKraftZeile(z) && !istAusgefallen(z));
  const nebenKraft = (d: string) => (opts.kraftTage?.size ?? 0) > 0 && (kraftAm(shiftIsoDate(d, -1)) || kraftAm(shiftIsoDate(d, 1)));

  // Ersetzt wird hoechstens die KUERZESTE lockere Einheit — die anderen fallen
  // heraus, damit die Reihenfolge nicht von der Eingabe haengt. Eine mit Abstand zur Kraft geht vor.
  const ersetzbar = kandidaten.filter((k) => k.modus === "ersetzt");
  const mitAbstand = ersetzbar.filter((k) => !nebenKraft(k.datum));
  const kuerzeste = (mitAbstand.length > 0 ? mitAbstand : ersetzbar).reduce<NetzKandidat | null>(
    (m, k) => (m === null || (k.ersetzt?.durationMin ?? Infinity) < (m.ersetzt?.durationMin ?? Infinity) ? k : m),
    null,
  );
  return kandidaten
    .filter((k) => k.modus !== "ersetzt" || k === kuerzeste)
    // Der Tag vor einem Fahrtag kommt ZULETZT, vor dem Rang der Art: ein lockerer Tag mit
    // Abstand zum Fahren ist der bessere Platz als ein freier Tag am Vorabend. Hat die Woche
    // schon eine Krafteinheit, kommt der Tag direkt neben ihr aus demselben Grund danach.
    .map((k) => {
      const morgen = shiftIsoDate(k.datum, 1);
      return { k, vorFahrt: fahrtag(morgen) ? 1 : 0, neben: nebenKraft(k.datum) ? 1 : 0, strafe: zeilenAm(morgen).some(istSchwelle) ? 1 : 0 };
    })
    .sort((x, y) => x.vorFahrt - y.vorFahrt || x.neben - y.neben || MODUS_RANG[x.k.modus] - MODUS_RANG[y.k.modus] || x.strafe - y.strafe || x.k.datum.localeCompare(y.k.datum))
    .map((x) => ({ ...x.k, vorSchwelle: x.strafe === 1 || x.vorFahrt === 1 || x.neben === 1 }));
}

/** Der beste Platz fuer die Erhaltungseinheit — oder null, wenn nichts fehlt oder nichts passt. */
export function kraftNetzTag(b: WochenBilanz): NetzKandidat | null {
  if (!b.kraft || b.kraft.ausgenommen || b.kraft.ist >= b.kraft.soll) return null;
  return b.netz[0] ?? null;
}

/**
 * Der Inhalt der Erhaltungseinheit. EINE Fassung fuer beide Wege, die das Netz
 * eintragen (Neuaufbau vor dem Schreiben, das naechtliche Netz danach): zwei Texte waeren
 * zwei Stellen, die auseinanderlaufen.
 */
export function kraftNetzInhalt(a: {
  sprintPivot: boolean;
  /** Wettkampfphase: die Einheit heisst Erhaltung (8.5). */
  erhalt: boolean;
  /** Einsteiger oder anatomische Anpassung (erste Wochen, Wiedereinstieg): leichte Lasten statt schwerer Saetze. */
  leicht?: boolean;
  /**
   * Am Tag danach steht eine harte Einheit: nur die leichte Fassung, und der Titel sagt es —
   * schwere Beinkraft liegt nie in den 24 h davor (lib/kraftAbstand.ts). Vorher stand die schwere Fassung
   * dort, mit dem Satz "Nicht direkt vor einer harten Einheit" daneben (Pruefer-Befund 16.11.2026).
   */
  vorHart?: boolean;
}): { title: string; detail: string; durationMin: number; sessionTyp: "kraft" } {
  // DIESER TEXT STEHT IM PLAN DES ATHLETEN: echte Umlaute, keine Regelnummern
  // (die Trainingsgrundlagen sind intern, CLAUDE.md). Die Herleitung: 8.2 (GPP
  // fuer Einsteiger), 8.5 und R-66 (Erhaltung = gleiche Intensitaet, weniger
  // Umfang), R-68 (Nordics in Sprint- und Richtungswechsel-Sportarten).
  const nordic = a.sprintPivot ? " Dazu Nordic Hamstring Curls, 2–3 Sätze." : "";
  const dosis = a.leicht || a.vorHart
    ? "2–3 Sätze zu 10–15 sauberen Wiederholungen, mit dem eigenen Körpergewicht oder leichten Gewichten."
    : "3 Sätze zu 5–8 Wiederholungen mit schwerem, sauber bewegtem Gewicht (zwei Wiederholungen bleiben übrig), volle Pausen.";
  return {
    title: a.vorHart ? (a.erhalt ? "Kraft (Erhaltung, leicht)" : "Kraft (Basis, leicht)") : a.erhalt ? "Kraft (Erhaltung)" : "Kraft (Basis)",
    detail:
      "Ganzkörper mit Grundübungen, rund 30 Min: Kniebeuge oder Ausfallschritte, Hüftbrücke oder Kreuzheben, ein Zug (Rudern, Klimmzug), ein Druck (Liegestütz, Schulterdrücken), Rumpf (Plank, Seitstütz). " +
      dosis +
      nordic,
    durationMin: 30,
    sessionTyp: "kraft",
  };
}

export type WochenBefund = {
  art: "kraft";
  stufe: "hinweis" | "warnung";
  text: string;
  datum: string;
  /** Montag der Woche — damit Aufrufer den Befund einer Woche zuordnen koennen. */
  woche: string;
  /** Die Tage, an denen ein Eintrag den Befund beheben koennte (ISO). */
  behebbar: string[];
  /**
   * Derselbe Befund fuer /plan, in den Worten des Athleten: echte Umlaute, keine
   * Regel- oder Abschnittsnummern (die Trainingsgrundlagen sind intern). `text` ist
   * fuer den Coach geschrieben und bleibt es.
   */
  athletenText: string;
};

const kurzDatum = (iso: string) => `${weekdayShortZurich(iso)} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

/** «So 22.11.» endet schon mit einem Punkt. */
const mitPunkt = (satz: string): string => (satz.endsWith(".") ? satz : `${satz}.`);

/**
 * Ein Platz fuer die Kraft, so benannt, dass niemand "frei" liest, wo eine Einheit
 * weichen muesste: "ohne Konflikt" stand hier auch ueber dem Tag, an dem das Netz
 * die lockere Einheit ERSETZT.
 */
const platzText = (k: NetzKandidat) =>
  `${kurzDatum(k.datum)}${k.modus === "ersetzt" ? " (an Stelle der lockeren Einheit)" : k.modus === "ruhetag" ? " (an einem der Ruhetage)" : ""}`;

/**
 * Der Kraft-Befund einer Woche — oder keiner.
 *
 * "warnung" nur fuer eine Woche, die ausgeplant ist: dann kann niemand mehr
 * sagen "kommt noch". Eine angeschnittene Woche, deren Ende noch nicht geplant
 * ist, bekommt einen "hinweis" — die naechste Wochenplanung holt sie ein, wenn sie
 * die Woche plant, und die Bilanz-Zeile sagt ihr das.
 */
export function kraftBefund(b: WochenBilanz, opts: { erhalt?: boolean } = {}): WochenBefund | null {
  const k = b.kraft;
  if (!k || k.ausgenommen || k.ist >= k.soll) return null;
  if (!b.vergangenesBekannt) return null;
  const ganz = b.vollstaendig;
  const stufe: WochenBefund["stufe"] = ganz ? "warnung" : "hinweis";
  // Eine Untergrenze ueber eins (Fitness, oder vereinbart): dann fehlt vielleicht nur die zweite, und
  // der Satz «eine Einheit pro Woche haelt die Kraft» saehe aus, als waere sie nicht noetig.
  const mehrere = k.soll > 1;
  const passt = k.ist > 0 ? "passt eine weitere" : mehrere ? "passen sie" : "passt sie";
  const frei =
    b.netz.length > 0
      ? mitPunkt(` Am ehesten ${passt} auf: ${b.netz.slice(0, 3).map(platzText).join(", ")}`)
      : " Kein Tag nimmt sie ohne Umbau auf — sie kann als zweite Einheit an einen lockeren Tag oder an die Stelle einer lockeren Einheit.";
  const nachholen = k.ausgefallen.length > 0 ? ` Ausgefallen: ${k.ausgefallen.map(kurzDatum).join(", ")} — das ist nachzuholen, nicht zu streichen.` : "";
  const erhalt = mehrere
    ? ` Verlangt sind in dieser Woche mindestens ${k.soll}.`
    : opts.erhalt
      ? " In der Wettkampfphase gilt die Erhaltungsdosis, 1x/Woche mit gleicher Intensitaet und reduziertem Umfang; null Einheiten fuehren nachweislich zum Verlust der Kraftgewinne (R-66, 8.5)."
      : " Kraft nie auf null: eine Einheit pro Woche haelt die Gewinne und ist der staerkste bekannte Verletzungsschutz (R-66, R-68).";
  const anzahl = k.ist === 0 ? "keine Krafteinheit" : `${k.ist} von mindestens ${k.soll} Krafteinheit${k.soll === 1 ? "" : "en"}`;
  const platzFuerAthlet = (n: NetzKandidat) =>
    `${kurzDatum(n.datum)}${n.modus === "ersetzt" ? " (an Stelle der lockeren Einheit)" : n.modus === "ruhetag" ? " (an einem der Ruhetage)" : ""}`;
  return {
    art: "kraft",
    stufe,
    datum: b.montag,
    woche: b.montag,
    behebbar: b.freieTage,
    athletenText:
      `In der Woche ab ${kurzDatum(b.montag)} ${k.ist <= 1 ? "steht" : "stehen"} ${anzahl} im Plan${ganz ? "" : " (der Rest der Woche ist noch nicht geplant)"}.` +
      (mehrere ? (k.ist === 0 ? ` Vorgesehen sind mindestens ${k.soll}.` : "") : " Eine Einheit pro Woche hält die Kraft und schützt vor Verletzungen.") +
      (b.netz.length > 0 ? mitPunkt(` Am ehesten ${passt} auf ${b.netz.slice(0, 3).map(platzFuerAthlet).join(", ")}`) : "") +
      (k.ausgefallen.length > 0 ? ` Ausgefallen ${mehrere ? "" : "ist sie "}am ${k.ausgefallen.map(kurzDatum).join(", ")}` : ""),
    text:
      `Woche ab ${kurzDatum(b.montag)}: ${k.ist === 0 ? "keine Krafteinheit" : `${k.ist} von mindestens ${k.soll} Krafteinheit${k.soll === 1 ? "" : "en"}`} ${ganz ? "geplant" : "bisher geplant (der Rest der Woche steht noch nicht im Plan)"}.` +
      erhalt +
      frei +
      nachholen,
  };
}

/**
 * Die VEREINBARTE Qualitaets-Untergrenze ist unterschritten — oder null.
 *
 * Nur fuer eine Zahl aus einer Wochenregel ("zwei Qualitaetsreize pro Woche"): der
 * Standardwert bleibt ein Hinweis (lib/planSanity.ts Check 6). Ohne diese Stufe
 * hielte die Wochenregel die Zusage nur gegen die Obergrenzen-Warnung, nicht gegen
 * ihr Fehlen: eine Woche mit einem statt zwei Reizen bliebe ein Hinweis, ohne
 * Zweitversuch (Pruefer-Befund 11.11.2026). Nur in einer ausgeplanten Woche ohne
 * Ausnahme — "weniger als vereinbart" ist eine Abwaegung, wie beim fehlenden Paar.
 */
/**
 * Die Untergrenze nach Wochenstunden (Reiz-Mindestkatalog, lib/intensitaet.ts) ist nicht
 * erreicht — als Zeile fuer den Zweitversuch des Neuaufbaus. Auf /plan bleibt sie ein Hinweis
 * (lib/planSanity.ts), denn dort ist nichts abgemacht. Seit dem 16.11.2026 zaehlt sie im
 * Neuaufbau wie die Kraft: Fynns Delta nennt die Wochen ohne Reiz (24 Tage ohne Schwellenarbeit,
 * sieben Wochen vor dem A-Wettkampf) als Hauptbefund. Der Aufrufer entscheidet, fuer wen
 * (Sportarten mit Ausdauerkern, nicht in der Fundamentphase). Wie bei der Abmachung: ohne Platz
 * mit Abstand verfaellt der Reiz.
 */
/**
 * MX ausserhalb einer Rennserie: der Woche fehlt der Reiz, den ihre Fahrtage verlangen (Fynns Delta
 * vom 14.11.2026, "Qualitaetsreize nach Anzahl MX-Tage") — oder null. Fuer den Coach (`text`) und
 * in den Worten des Athleten (`athletenText`). Nur in einer ausgeplanten Woche ohne Ausnahme und
 * ohne Abmachung, und nur mit Platz mit Abstand: Abstand geht vor Anzahl.
 */
export function mxLuecke(b: WochenBilanz): { text: string; athletenText: string } | null {
  const q = b.qualitaet;
  if (!q || q.fahrtage == null || q.vereinbart || q.ausgenommen || !q.minBeurteilbar || q.ist >= q.min) return null;
  if (q.platz != null && q.platz.length === 0) return null;
  const fehlen = q.min - q.ist;
  const reize = fehlen === 1 ? "ein Qualitaetsreiz" : `${fehlen} Qualitaetsreize`;
  if (q.fahrtage >= 1) {
    return {
      text:
        `Woche ab ${kurzDatum(b.montag)}: ${q.fahrtage} Fahrtag — dazu gehoert ${reize} im Rad oder Lauf (Schwelle und VO2max im Wechsel, mit Mindestdosis), ` +
        `mit 48 h Abstand zu den harten Tagen und nicht am Tag vor dem Fahrtag (Frische vor dem Fahren).`,
      athletenText: `In der Woche ab ${kurzDatum(b.montag)} steht nur ein Fahrtag. Dazu gehört eine harte Einheit auf dem Rad oder beim Laufen — sag es dem Coach im Chat, er plant sie ein.`,
    };
  }
  return {
    text:
      `Woche ab ${kurzDatum(b.montag)}: kein Fahrtag — Rad und Lauf uebernehmen die Reize nach Wochenstunden (es fehlen ${fehlen}), ` +
      `mit 48 h Abstand zu den harten Tagen.`,
    athletenText: `In der Woche ab ${kurzDatum(b.montag)} fährst du nicht. Dann übernehmen Rad und Laufen die harten Einheiten — sag es dem Coach im Chat, er plant sie ein.`,
  };
}

export function katalogLuecke(b: WochenBilanz): string | null {
  const q = b.qualitaet;
  if (!q || q.vereinbart || q.ausgenommen || !q.minBeurteilbar || q.ist >= q.min) return null;
  if (q.platz != null && q.platz.length === 0) return null;
  const ist = q.ist === 0 ? "keine harte Einheit" : q.ist === 1 ? "1 harte Einheit" : `${q.ist} harte Einheiten`;
  return (
    `Woche ab ${kurzDatum(b.montag)}: ${ist} (Schwelle oder HIT) geplant — die Untergrenze nach Wochenstunden ist ${q.min}. ` +
    `Leg die fehlende auf einen Tag mit mindestens 48 h Abstand zu den harten Tagen, als Schwelle oder als VO2max/Wettkampftempo, je nachdem, was die Woche noch nicht hat.`
  );
}

export function qualitaetBefund(b: WochenBilanz): { woche: string; text: string; athletenText: string } | null {
  const q = b.qualitaet;
  if (!q || !q.vereinbart || q.ausgenommen || !q.minBeurteilbar || q.ist >= q.min) return null;
  // Abstand geht vor Anzahl: hat die Woche keinen Tag mehr, an dem ein Reiz mit Abstand
  // zu den harten Tagen Platz haette, verfaellt er. Vorher meldete die Zahl weiter
  // "fehlt", und der zweite Versuch legte ihn auf den Tag nach einem harten.
  if (q.platz != null && q.platz.length === 0) return null;
  const ist = q.ist === 0 ? "keine harte Einheit" : q.ist === 1 ? "1 harte Einheit" : `${q.ist} harte Einheiten`;
  const soll = q.min === q.max ? String(q.min) : `${q.min} bis ${q.max}`;
  return {
    woche: b.montag,
    text:
      `Woche ab ${kurzDatum(b.montag)}: ${ist} (Schwelle oder HIT) geplant — VEREINBART ${q.min === 1 ? "ist" : "sind"} ${soll} je Woche. ` +
      `Das ist eine Abmachung mit dem Athleten (Wochenzahl im Skelett), keine Empfehlung: plane die fehlende Qualitaetseinheit mit dem noetigen Abstand ein, oder sag ihm, warum diese Woche davon abweicht.`,
    // Fuer /plan: dieselbe Aussage in den Worten des Athleten (Umlaute, kein Auftrag ans Modell).
    athletenText:
      `In der Woche ab ${kurzDatum(b.montag)} steht ${ist} im Plan. Abgemacht ${q.min === 1 ? "ist" : "sind"} ${soll} pro Woche. ` +
      `Sag es dem Coach im Chat: er plant die fehlende ein oder erklärt, warum diese Woche davon abweicht.`,
  };
}

/**
 * Der VEREINBARTE VO2max-Entwicklungsblock (R-83) hat in einer ausgeplanten Woche kein
 * VO2max-Format mit Dosis — oder null. Wie die vereinbarte Qualitaetszahl: eine
 * Abmachung, deshalb Warnung mit Zweitversuch, und nur ohne Ausnahme (Deload,
 * Taper, Krankheit lassen ihn ruhen).
 */
export function vo2maxBefund(b: WochenBilanz): { woche: string; text: string; athletenText: string } | null {
  const v = b.vo2max;
  if (!v || v.ausgenommen || !v.minBeurteilbar || v.ist >= v.min) return null;
  const ist = v.ist === 0 ? "keine VO2max-Einheit" : v.ist === 1 ? "1 VO2max-Einheit" : `${v.ist} VO2max-Einheiten`;
  const soll = v.min === v.max ? String(v.min) : `${v.min} bis ${v.max}`;
  return {
    woche: b.montag,
    text:
      `Woche ab ${kurzDatum(b.montag)}: ${ist} mit Dosis geplant — der VEREINBARTE Entwicklungsblock (bis ${kurzDatum(v.bis)}) verlangt ${soll} je Woche. ` +
      `Leg die harte Einheit dieser Woche als VO2max-Format an (Varianten rotierend, mind. ${MINDESTDOSIS_MIN.vo2max} Min ueber der Schwelle); die Schwelle laeuft im Block nur auf Erhalt.`,
    athletenText:
      `In der Woche ab ${kurzDatum(b.montag)} fehlt die VO2max-Einheit deines Entwicklungsblocks (abgemacht bis ${kurzDatum(v.bis)}). ` +
      `Sag es dem Coach im Chat: er plant sie ein oder erklärt, warum diese Woche davon abweicht.`,
  };
}

/**
 * Eine VEREINBARTE Sportart ("Rad 1x pro Woche") fehlt in einer ausgeplanten Woche —
 * je Sportart ein Befund. Wie die vereinbarte Qualitaetszahl eine Abmachung: Warnung
 * auf /plan, Verstoss im Zweitversuch, Rueckmeldung im Edit-Werkzeug. Ob die Einheit
 * zusaetzlich oder an Stelle einer lockeren steht, sagt der Code nicht — das sagen
 * die Anweisungen des Athleten.
 */
/**
 * Haette eine weiche Sportart ("wenn es drin liegt") in dieser Woche Platz gehabt? Gefragt wird
 * wie beim Kraft-Netz (kraftNetzKandidaten), fuer eine lockere Einheit dieser Sportart:
 *   frei   — ein Tag ohne Einheit, oder ein nicht vereinbarter Ruhetag, wenn die Woche noch einen
 *            zweiten hat (einer bleibt immer); dazu passt eine Einheit dieser Sportart (Median ihrer
 *            Dauer aus acht Wochen, sonst aller Einheiten) unter die Umfang-Grenze der Woche;
 *   tausch — eine kurze lockere Einheit einer anderen Sportart (unter 75 Min, nicht der lange Lauf),
 *            allein an ihrem Tag, nicht vereinbart, kein Anker, kein fester Termin, kein
 *            Qualitaetsreiz: gleich lang auf dieser Sportart, der Umfang bleibt.
 * Nie heute (der Tag kann schon begonnen haben), nie an einem gesperrten Tag (Ruhe- oder Fixtag
 * des Skeletts, Wettkampf und der Tag davor, Verabredung) und nie am Tag nach einem Wettkampf.
 * Ein freier Tag geht vor, sonst der erste Tausch der Woche.
 *
 * ANLASS (Probe gegen die Produktion, 17.11.2026): Mit "nur ein freier Tag" haette Fynns Rad in
 * keiner Woche Platz gehabt. Sein Plan hat sechs Einheiten und EINEN Ruhetag, und den nimmt keine
 * Regel. "Wenn es drin liegt" waere so nie eingeplant und nie gemeldet worden.
 */
export type SportPlatzTag = { datum: string; modus: "frei" | "tausch"; statt: string | null };

export function sportPlatz(a: {
  zeilen: readonly WochenZeile[];
  montag: string;
  sonntag: string;
  heute: string;
  familie: SportSchluessel;
  gesperrteTage?: ReadonlySet<string>;
  /** Die Wettkampftage: der Tag danach ist Erholung. */
  renntage?: ReadonlySet<string>;
  gesperrteWochentage?: ReadonlySet<string>;
  /** Verbietet eine feste Regel diese Sportart an dem Tag? */
  verboten?: (datum: string) => boolean;
  /** Was nicht wechselt (Anker, gemeinsame Termine) — dieselbe Frage wie beim Kraft-Netz. */
  geschuetzt?: (z: WochenZeile) => boolean;
  istQualitaet?: (z: WochenZeile) => boolean;
  /** Ab hier ist eine Einheit der lange Lauf der Woche (lib/langerLauf.ts): sie wechselt nie. */
  langerLaufAb?: number | null;
  sportErledigt?: readonly SportErledigt[] | null;
  umfangGrenze?: (montag: string) => number | null;
  vergangenProTag?: ReadonlyMap<string, number>;
}): SportPlatzTag | null {
  const median = (w: number[]) => {
    const s = w.filter((x) => x > 0).sort((x, y) => x - y);
    return s.length === 0 ? null : s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
  };
  const seit = shiftIsoDate(a.heute, -56);
  const erledigt = (a.sportErledigt ?? []).filter((e) => e.date >= seit && e.date < a.heute);
  const dauer =
    median(erledigt.filter((e) => erledigtZaehltZu(e, a.familie)).map((e) => e.durationMin ?? 0)) ?? median(erledigt.map((e) => e.durationMin ?? 0));
  // Passt eine zusaetzliche Einheit unter die Umfang-Grenze? Ohne Grenze oder ohne Dauer: ja.
  const grenze = a.umfangGrenze?.(a.montag) ?? null;
  let umfangReicht = true;
  if (grenze != null && dauer != null) {
    let woche = 0;
    for (const d of wochenTage(a.montag)) {
      const geplant = a.zeilen.filter((z) => z.date === d && !istAusgefallen(z)).reduce((s, z) => s + (z.durationMin ?? 0), 0);
      woche += d < a.heute ? (a.vergangenProTag?.get(d) ?? geplant) : geplant;
    }
    umfangReicht = woche + dauer <= grenze;
  }
  const tage = wochenTage(a.montag);
  const zeilenAm = (d: string) => a.zeilen.filter((z) => z.date === d);
  const ruhetage = tage.filter((d) => {
    const z = zeilenAm(d);
    return z.length > 0 && z.every(istRuheZeile);
  }).length;
  const schuetzt = (z: WochenZeile) => z.pinned === true || z.sessionTyp === "fix" || a.geschuetzt?.(z) === true;
  let tausch: SportPlatzTag | null = null;
  for (const d of tage) {
    if (d <= a.heute || d > a.sonntag) continue;
    if (a.gesperrteTage?.has(d) || a.gesperrteWochentage?.has(weekdayShortZurich(d))) continue;
    if (a.renntage?.has(shiftIsoDate(d, -1)) || a.verboten?.(d)) continue;
    const z = zeilenAm(d);
    if (z.length === 0 || (z.every(istRuheZeile) && !z.some(schuetzt) && ruhetage >= 2)) {
      if (umfangReicht) return { datum: d, modus: "frei", statt: null };
      continue;
    }
    if (tausch || z.length !== 1) continue;
    const e = z[0];
    const dauerE = e.durationMin ?? 0;
    // Ohne Dauer ist nicht bekannt, ob es der lange Lauf ist: dann bleibt die Einheit.
    const lang = dauerE >= LANGE_EINHEIT_MIN || (a.langerLaufAb != null && dauerE >= a.langerLaufAb);
    const hergebbar =
      e.sessionTyp === "z1z2" && dauerE > 0 && !lang && !schuetzt(e) && !istAusgefallen(e) && a.istQualitaet?.(e) !== true && !zeileZaehltZu(e.title, a.familie);
    if (hergebbar) tausch = { datum: d, modus: "tausch", statt: e.title };
  }
  return tausch;
}

/** Was die Bilanz einer weichen Sportart traegt: der Tag und, bei einem Tausch, der Titel. */
function weichPlatz(p: SportPlatzTag | null): { weich: true; platz: string | null; platzStatt: string | null } {
  return { weich: true, platz: p?.datum ?? null, platzStatt: p?.statt ?? null };
}

/** Fehlt in einer ausgeplanten Woche der lange Lauf? Weich: Warnung auf /plan und Zweitversuch, kein Netz. */
export function langerLaufBefund(b: WochenBilanz): { woche: string; text: string; athletenText: string } | null {
  const l = b.langerLauf;
  if (!l || l.ausgenommen || !l.beurteilbar || l.ist > 0) return null;
  return {
    woche: b.montag,
    text:
      `Woche ab ${kurzDatum(b.montag)}: kein langer Lauf geplant — in jeder normalen Woche steht einer, ab ${l.abMin} Min (das 1.15-Fache des Medians seiner Laeufe der letzten acht Wochen). ` +
      `Er waechst von seinem laengsten der acht Wochen (${l.laengsteMin} Min) aus hoechstens um 10 % und haelt die Laengengrenze ein; locker, nie an einem harten Tag.`,
    athletenText:
      `In der Woche ab ${kurzDatum(b.montag)} steht kein langer Lauf im Plan (ab ${l.abMin} Minuten, gemessen an deinen Läufen der letzten acht Wochen). ` +
      `Sag es dem Coach im Chat: er plant ihn ein oder erklärt, warum diese Woche ohne ihn ist.`,
  };
}

export function sportBefunde(b: WochenBilanz): { woche: string; sport: string; text: string; athletenText: string }[] {
  return (b.sportarten ?? [])
    // "wenn es drin liegt": ohne Platz in der Woche ist die Luecke kein Befund.
    .filter((s) => !s.ausgenommen && s.minBeurteilbar && s.ist < s.min && (!s.weich || !!s.platz))
    .map((s) => {
      if (s.weich && s.platz) {
        const wo = s.platzStatt ? `am ${kurzDatum(s.platz)} an Stelle von «${s.platzStatt}», gleich lang` : `am ${kurzDatum(s.platz)}`;
        return {
          woche: b.montag,
          sport: s.sport,
          text:
            `Woche ab ${kurzDatum(b.montag)}: keine ${s.name}-Einheit geplant, obwohl Platz waere (z.B. ${wo}) — VEREINBART ist ${s.min} je Woche, wenn es drin liegt (Wochenzahl im Skelett, Sportart ${s.sport}). ` +
            `Plane sie locker ein (an einem freien Tag, wenn ein Ruhetag bleibt, oder an Stelle einer kurzen lockeren Einheit, gleich lang), oder sag ihm, warum diese Woche ohne sie bleibt.`,
          athletenText:
            (s.platzStatt
              ? `In der Woche ab ${kurzDatum(b.montag)} steht keine ${s.name}-Einheit im Plan, obwohl sie am ${kurzDatum(s.platz)} Platz hätte, statt «${s.platzStatt}» und gleich lang. `
              : `In der Woche ab ${kurzDatum(b.montag)} steht keine ${s.name}-Einheit im Plan, obwohl am ${kurzDatum(s.platz)} Platz wäre. `) +
            `Abgemacht ist ${s.min} pro Woche, wenn es drin liegt. ` +
            `Sag es dem Coach im Chat: er plant sie ein oder erklärt, warum diese Woche ohne sie ist.`,
        };
      }
      const ist = s.ist === 0 ? `keine ${s.name}-Einheit` : `${s.ist} ${s.name}-Einheit${s.ist === 1 ? "" : "en"}`;
      return {
        woche: b.montag,
        sport: s.sport,
        text:
          `Woche ab ${kurzDatum(b.montag)}: ${ist} geplant — VEREINBART ${s.min === 1 ? "ist" : "sind"} ${s.min} je Woche (Wochenzahl im Skelett, Sportart ${s.sport}). ` +
          `Das ist eine Abmachung mit dem Athleten: plane sie locker ein (ob zusaetzlich oder an Stelle einer lockeren Einheit, sagen seine Anweisungen; nie an Stelle des Ankers oder einer harten Einheit), oder sag ihm, warum diese Woche davon abweicht.`,
        athletenText:
          `In der Woche ab ${kurzDatum(b.montag)} steht ${ist} im Plan. Abgemacht ${s.min === 1 ? "ist" : "sind"} ${s.min} pro Woche. ` +
          `Sag es dem Coach im Chat: er plant sie ein oder erklärt, warum diese Woche davon abweicht.`,
      };
    });
}

/**
 * Eine Zeile je Woche fuer die Kontexte des Coachs (Neuaufbau, Chat).
 * Der Coach entscheidet weiter selbst — er bekommt nur die Zahl, die ihm fehlte.
 */
export function bilanzZeile(b: WochenBilanz): string {
  const teile: string[] = [];
  if (b.kraft) {
    const k = b.kraft;
    if (k.ausgenommen) teile.push(`Kraft ${k.ist} (nicht verlangt: ${k.ausgenommen})`);
    else {
      let t = `Kraft ${k.ist} von ${k.soll}${k.ziel > k.soll ? ` (Phase sieht ${k.ziel} vor)` : ""}`;
      if (k.ist < k.soll && b.netz.length > 0) t += `, passt auf ${b.netz.slice(0, 3).map(platzText).join(" / ")}`;
      if (k.ausgefallen.length > 0) t += `, ausgefallen am ${k.ausgefallen.map(kurzDatum).join(", ")} und nachzuholen`;
      teile.push(t);
    }
  }
  if (b.qualitaet) {
    const q = b.qualitaet;
    const fenster = q.min === q.max ? `${q.min}` : `${q.min} bis ${q.max}`;
    teile.push(q.ausgenommen ? `Qualitaet ${q.ist} (Fenster gilt nicht: ${q.ausgenommen})` : `Qualitaet ${q.ist} (vorgesehen: ${fenster})`);
  }
  if (b.vo2max) {
    const v = b.vo2max;
    teile.push(v.ausgenommen ? `VO2max ${v.ist} (Block ruht: ${v.ausgenommen})` : `VO2max ${v.ist} von ${v.min} (Entwicklungsblock bis ${kurzDatum(v.bis)})`);
  }
  for (const s of b.sportarten ?? []) {
    teile.push(s.ausgenommen ? `${s.name} ${s.ist} (nicht verlangt: ${s.ausgenommen})` : `${s.name} ${s.ist} von ${s.min} (vereinbart${s.weich ? ", wenn es drin liegt" : ""})`);
  }
  if (b.langerLauf) {
    const l = b.langerLauf;
    teile.push(l.ausgenommen ? `Langer Lauf ${l.ist} (nicht verlangt: ${l.ausgenommen})` : `Langer Lauf ${l.ist} von 1 (ab ${l.abMin} Min)`);
  }
  if (!b.vollstaendig) teile.push(`${b.offeneTage.length} Tag${b.offeneTage.length === 1 ? "" : "e"} noch ungeplant`);
  return teile.length === 0 ? "" : `- ${kurzDatum(b.montag)} bis ${kurzDatum(b.sonntag)}: ${teile.join(" · ")}`;
}

/** Der Block fuer den Kontext: die Wochen von heute an, hoechstens drei. */
export function bilanzBlock(bilanzen: readonly WochenBilanz[], heute: string): string {
  const zeilen = bilanzen
    .filter((b) => b.sonntag >= heute && (b.kraft || b.qualitaet))
    .slice(0, 3)
    .map(bilanzZeile)
    .filter(Boolean);
  if (zeilen.length === 0) return "";
  return (
    "## Wochenbilanz (gerechnet, Montag bis Sonntag)\n" +
    zeilen.join("\n") +
    "\nDas ist der Zaehlstand des PLANS plus des Erledigten. Fehlt in einer Woche die Kraft, plane sie in diese Woche — eine versprochene Einheit, die nirgends im Plan steht, ist nicht versprochen."
  );
}

/**
 * Der Wochenvertrag fuer den Neuaufbau: ans ENDE des Kontexts, wie die festen
 * Vereinbarungen (lib/skeleton.ts vereinbarungenAuftrag). Mitten in einem
 * Kontext von 107'000 Tokens uebersah das Modell jede Regel, die nur dort stand —
 * deshalb eine Zeile je Kalenderwoche, mit den Zahlen, die in dieser Woche gelten.
 */
export function wochenvertragAuftrag(a: {
  soll: SollFuerWoche;
  heute: string;
  tage: number;
  /** Was in der laufenden Woche schon erledigt oder vergangen ist (Bilanz aus den vergangenen Tagen). */
  bisher?: WochenBilanz | null;
}): string {
  const montage: string[] = [];
  for (let i = 0; i < a.tage; i++) {
    const m = wochenMontag(shiftIsoDate(a.heute, i));
    if (!montage.includes(m)) montage.push(m);
  }
  const zeilen: string[] = [];
  let hatKraft = false;
  for (const montag of montage) {
    const sonntag = shiftIsoDate(montag, 6);
    const s = a.soll(montag, sonntag);
    const teile: string[] = [];
    if (s.kraft) {
      const ausn = ausnahmeFuer(s.ausnahmen, montag, sonntag, "kraft");
      if (ausn) teile.push(`Kraft nicht verlangt (${ausn.grund})`);
      else {
        hatKraft = true;
        teile.push(`Kraft mindestens ${s.kraft.min}${s.kraft.ziel > s.kraft.min ? ` (die Phase sieht ${s.kraft.ziel} vor)` : ""}`);
      }
    }
    if (s.qualitaet) {
      const ausn = ausnahmeFuer(s.ausnahmen, montag, sonntag, "qualitaet");
      const fenster = s.qualitaet.min === s.qualitaet.max ? `${s.qualitaet.min}` : `${s.qualitaet.min} bis ${s.qualitaet.max}`;
      teile.push(ausn ? `keine Qualitaetsgrenzen (${ausn.grund})` : `Qualitaetsreize (Schwelle/HIT) ${fenster}`);
    }
    if (s.vo2max) {
      const ausn = ausnahmeFuer(s.ausnahmen, montag, sonntag, "qualitaet");
      teile.push(
        ausn
          ? `VO2max-Block ruht (${ausn.grund})`
          : `VO2max-Entwicklungsblock: mindestens ${s.vo2max.min} VO2max-Format${s.vo2max.min === 1 ? "" : "e"} (mind. ${MINDESTDOSIS_MIN.vo2max} Min ueber der Schwelle), Schwelle nur auf Erhalt`,
      );
    }
    for (const sp of s.sportarten ?? []) {
      const ruht = s.ausnahmen.find((x) => SPORT_RUHT.has(x.art) && x.von <= sonntag && x.bis >= montag)?.grund ?? sp.ruht;
      // Eine freie Sportart zaehlt der Code am Titel: dann muss sie dort stehen.
      const name = istWortSchluessel(sp.familie) ? `${sp.name} (der Titel beginnt mit «${sp.name}»)` : sp.name;
      teile.push(
        ruht
          ? `${sp.name} nicht verlangt (${ruht})`
          : sp.weich
            ? `${name} mindestens ${sp.min}, WENN ES DRIN LIEGT (vereinbart${sp.grund ? `: ${sp.grund}` : ""}; locker: an einem freien Tag, wenn der Wochenumfang es zulaesst und ein Ruhetag bleibt, oder an Stelle einer kurzen lockeren Einheit, gleich lang; nie an einem festen Termin, nie an Stelle des Ankers, des langen Laufs oder einer harten Einheit; passt sie nirgends, faellt sie ohne Befund weg)`
            : `${name} mindestens ${sp.min} (vereinbart${sp.grund ? `: ${sp.grund}` : ""}; locker — ob zusaetzlich oder an Stelle einer lockeren Einheit, sagen seine Anweisungen; nie an Stelle des Ankers oder einer harten Einheit)`,
      );
    }
    if (s.langerLauf) {
      const ruht = s.ausnahmen.find((x) => LANGER_LAUF_RUHT.has(x.art) && x.von <= sonntag && x.bis >= montag)?.grund ?? s.langerLauf.ruht;
      teile.push(
        ruht
          ? `Langer Lauf nicht verlangt (${ruht})`
          : `Langer Lauf: einer ab ${s.langerLauf.abMin} Min (sein laengster der letzten acht Wochen: ${s.langerLauf.laengsteMin} Min; von dort hoechstens +10 %, Laengengrenze beachten; locker, nie an einem harten Tag)`,
      );
    }
    if (a.bisher && a.bisher.montag === montag) {
      const k = a.bisher.kraft?.ist ?? 0;
      const q = a.bisher.qualitaet?.ist ?? 0;
      // "erledigt" stand hier — gezaehlt wird aber, was bis gestern im Plan stand und
      // nicht als ausgefallen gemeldet ist, plus aufgezeichnete Kraft.
      teile.push(`bis gestern in dieser Woche (Plan und Aufzeichnung): Kraft ${k}, Qualitaet ${q}`);
    }
    if (teile.length > 0) zeilen.push(`- ${kurzDatum(montag)} bis ${kurzDatum(sonntag)}: ${teile.join(" · ")}`);
  }
  if (zeilen.length === 0) return "";
  return (
    "\n\n## Wochenvertrag fuer diesen Plan (gerechnet, Montag bis Sonntag)\n" +
    zeilen.join("\n") +
    (hatKraft
      ? "\nDie Kraft ist keine Verhandlungsmasse: sie fehlt in KEINER dieser Wochen (R-66, R-68), auch nicht, weil eine Einheit ausgefallen ist — wird es eng, weicht eine lockere Einheit. Lege sie auf einen Tag, der nicht direkt vor einer harten Einheit liegt."
      : "")
  );
}
