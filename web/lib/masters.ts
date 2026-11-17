// R-83 — Masters-Modifier fuer die Ausdauersteuerung (Abschnitt 1.3).
//
// "Die volumenabhaengige Verteilung (1.1) bleibt unveraendert gueltig; das
// Alter kippt nicht die Verteilung, sondern zwei andere Stellgroessen."
// Erstens verfaellt die VO2max ab ~40 schneller als die Schwellenleistung —
// Intensitaet ist das Gegenmittel. Zweitens verlangsamt sich die Erholung,
// v. a. nach intensiver Belastung. Daraus vier Anpassungen:
//
//   1. VO2max phasenabhaengig (Update vom 11.11.2026):
//      - ERHALT (Standard): mind. alle 1-2 Wochen ein echter VO2max-Reiz —
//        hoechstens 14 Tage Abstand, und nur mit Dosis (12 Min ueber der
//        Schwelle, 4.2 Punkt 4; lib/reiz.ts). Vorher "alle 2-3 Wochen".
//      - ENTWICKLUNGSBLOCK (wenn VO2max der Limiter ist): 3-6 Wochen, in denen
//        die harten Tage VO2max-Formate sind, die Schwelle nur auf Erhalt. Er
//        ist eine Wochenregel der Art "vo2max" im Skelett (Ende Pflicht): der
//        Coach schlaegt ihn vor, wenn die Daten ihn anzeigen (fallender
//        VO2max-Trend 5.13, Vorbereitungsphase 10.1), der Athlet stimmt zu,
//        das Werkzeug prueft Dauer und Grund; gezaehlt wird im Wochenvertrag.
//        Ein Limiter-Befund fuer Ausdauer wird nicht gerechnet (es gibt nur
//        den MX-Limiter und die Renn-Diagnostik) — dort entscheidet der Coach.
//   2. Harte Tage mindestens 72 h auseinander, hoechstens 1-2 pro Woche.
//   3. Blockwoche ab ~50 J. oder unter 8 h: 3 Qualitaetseinheiten mit vollen
//      Erholungsabstaenden oder das verteilte Modell. Heuristik.
//   4. Protein fix am oberen Ende (anabole Resistenz): 0.4 g/kg nach der
//      Einheit, 2.0 g/kg am Tag, auf 3-4 Mahlzeiten verteilt — in
//      lib/nutritionRules.ts und lib/essplanGrundlage.ts, mit `masters`.
//
// ── DER WIDERSPRUCH IN DER BLOCKWOCHE, UND WIE ER ENTSCHIEDEN IST ───────────
// Punkt 2 (hoechstens 2 harte Tage) und Punkt 3 (3 Qualitaetseinheiten, fuer
// 45-49 J. mit >= 8 h gar keine Reduktion der 5-HIT-Blockwoche) widersprechen
// sich in der Blockwoche. Entscheid vom 24.10.2026 (Auslegung in 1.3 des
// Dokuments): in der BLOCKWOCHE gilt Punkt 3, in allen ANDEREN Wochen Punkt 2.
// "Unter 8 h" betrifft Masters — R-83 gilt erst ab ~45.
//
// ── WARUM NICHT FUER MX UND FUSSBALL ────────────────────────────────────────
// Der Abschnitt heisst "fuer die Ausdauersteuerung". Beim MX-Athleten SIND die
// 2-3 Moto-Tage die Qualitaetsreize (16.4.4, R-53: chronisches Grundniveau,
// kein Load-Spike) — ein Deckel von zwei harten Tagen mit 72 h Abstand haette
// genau die Reduktion erzwungen, die R-53 verbietet. Fussball wird ueber RPE
// und feste Mannschaftstermine gesteuert (9.3); die Abstaende zwischen
// Training und Spiel legt der Verein fest, nicht der Plan.
//
// IMPORTFREI bis auf Typen und die Zyklus-Rechnung: die Regel muss ohne
// Datenbank pruefbar sein.

import type { SkelettWochenregel } from "@/db/schema";
import type { Level, Sport } from "./framework";
import { istVo2maxReiz, MINDESTDOSIS_MIN } from "./reiz";
import type { SaisonPhase } from "./saison";
import { BLOCK_OPTION_SPORTARTEN, grundmodell, mitAusdauerkern, type BlockOption } from "./grundmodell";
import { istBlockwoche } from "./zyklus";

/** 1.3: "Masters-Modifier (>= ~45 Jahre)". */
export const MASTERS_AUSDAUER_AB_JAHREN = 45;

/**
 * 1.3 Punkt 3: "fuer Masters >=~50 [...] wird die Blockwoche [...] reduziert".
 * Derselbe Wert wie MASTERS_AB_JAHREN in lib/kraftphase.ts (8.6), aber eine
 * andere Regel — deshalb eine eigene Konstante.
 */
export const BLOCK_REDUZIERT_AB_JAHREN = 50;

/** 1.3 Punkt 3: "oder bei Wochenvolumen <8h". */
export const BLOCK_REDUZIERT_UNTER_STUNDEN = 8;

/** 1.3 Punkt 2: ">=72h statt der generellen 48-72h" — in ganzen Tagen. */
export const HARTE_TAGE_ABSTAND_TAGE = 3;

/** 1.3 Punkt 2: "harte-Tage-Ceiling 1-2/Woche" — ausserhalb der Blockwoche. */
export const HARTE_TAGE_MAX = 2;

/** 1.3 Punkt 3: "3 Qualitaetseinheiten mit vollen Erholungsabstaenden". */
export const BLOCK_QUALITAET_MAX = 3;

/**
 * 1.3 Punkt 3, zweite Moeglichkeit: "das verteilte Modell (1 Qualitaetsreiz
 * alle 2-3 Tage)". Die kuerzere Haelfte der Spanne ist die Untergrenze in der
 * reduzierten Blockwoche — strenger zu pruefen hiesse, das verteilte Modell zu
 * verbieten, das der Abschnitt ausdruecklich erlaubt.
 */
export const BLOCK_VERTEILT_ABSTAND_TAGE = 2;

/**
 * 1.3 Punkt 1, Erhaltungsmodus (Update vom 11.11.2026): "mind. alle 1-2 Wochen ein
 * echter VO2max-Reiz" — die obere Grenze. Vorher "alle 2-3 Wochen" (21).
 */
export const VO2MAX_SPAETESTENS_TAGE = 14;

/** 1.3 Punkt 1, Entwicklungsblock: "3-6 Wochen". */
export const ENTWICKLUNG_WOCHEN = { min: 3, max: 6 } as const;

/** Fuer welche Sportarten R-83 gilt (Ausdauersteuerung) — siehe Kopf. */
export const R83_SPORTARTEN: ReadonlySet<Sport> = new Set<Sport>([
  "laufsport",
  "radsport",
  "mtb",
  "triathlon",
  "ski",
  "hyrox",
  "fitness",
]);

export type MastersRahmen = {
  alter: number;
  /** Punkt 3: Blockwoche reduziert (ab ~50 J. oder unter 8 h). */
  blockReduziert: boolean;
  /** Warum (nicht) reduziert — fuer den Kontext. */
  blockGrund: string;
  /**
   * Punkt 1 haengt an der Schwellen-Rotation (1.2/R-52), und die greift fuer
   * Einsteiger nicht. Fuer sie bleiben die Abstaende (Punkt 2).
   */
  vo2maxPflicht: boolean;
  /**
   * Einsteiger haben keinen Block-Zyklus (R-03) — dann gibt es auch keine Blockwoche. Laufen,
   * Triathlon, Langlauf, Rad und MTB ebenso nicht: sie planen kontinuierlich (lib/grundmodell.ts),
   * ausser Rad und MTB mit einer vereinbarten Blockphase.
   */
  mitBlockwoche: boolean;
};

/** Ist R-83 fuer diesen Athleten ueberhaupt zustaendig? null = nein. */
export function mastersRahmen(a: {
  alter: number | null | undefined;
  sport: Sport | null | undefined;
  level: Level;
  wochenstunden: number | null | undefined;
  /** Die vereinbarte Blockphase von Rad/MTB (lib/grundmodell.ts): solange es eine gibt, hat er Blockwochen. */
  blockOption?: BlockOption | null;
}): MastersRahmen | null {
  if (typeof a.alter !== "number" || !Number.isFinite(a.alter) || a.alter < MASTERS_AUSDAUER_AB_JAHREN) return null;
  if (!a.sport || !R83_SPORTARTEN.has(a.sport)) return null;

  const stunden = typeof a.wochenstunden === "number" && a.wochenstunden > 0 ? a.wochenstunden : null;
  const abAlter = a.alter >= BLOCK_REDUZIERT_AB_JAHREN;
  const wenig = stunden != null && stunden < BLOCK_REDUZIERT_UNTER_STUNDEN;
  const blockReduziert = abAlter || wenig;
  const blockGrund = abAlter
    ? `ab ${BLOCK_REDUZIERT_AB_JAHREN} J.`
    : wenig
      ? `unter ${BLOCK_REDUZIERT_UNTER_STUNDEN} h/Woche`
      : stunden == null
        ? `${a.alter} J., Wochenvolumen unbekannt — unter ${BLOCK_REDUZIERT_UNTER_STUNDEN} h waere die Blockwoche reduziert`
        : `${a.alter} J. mit ${stunden} h/Woche`;

  return {
    alter: a.alter,
    blockReduziert,
    blockGrund,
    vo2maxPflicht: a.level !== "einsteiger",
    mitBlockwoche:
      a.level !== "einsteiger" && (grundmodell(a.sport) !== "kontinuierlich" || (a.blockOption != null && BLOCK_OPTION_SPORTARTEN.has(a.sport))),
  };
}

export type PlanZeileKurz = {
  date: string;
  title: string;
  detail?: string | null;
  sessionTyp?: string | null;
  /** planned_workouts.outcome — "ausgefallen" zaehlt nicht als Reiz. */
  outcome?: string | null;
  /** Echte Arbeitszeit im Zielband (lib/reiz.ts) — fuer die Dosis. */
  arbeitMin?: number | null;
};

/**
 * Ein VO2max-Reiz im Sinne von Punkt 1.
 *
 * "hit" ist im Plan-Schema ausdruecklich "Intervalle/VO2max". Die
 * Ueber-Schwellen-Mikrointervalle aus 1.2 (Variante c) traegt das Modell
 * dagegen oft als "schwelle" ein — sie zaehlen, wenn der Text sie als solche
 * ausweist. Eine gewoehnliche Schwelleneinheit zaehlt NICHT: genau das ist der
 * Fall, vor dem der Abschnitt warnt ("nie monatelang ausschliesslich
 * Sub-Schwellen-Formate").
 *
 * Die Erkennung steht in lib/reiz.ts (istVo2maxReiz), weil die Dosis (planDosis)
 * dieselbe Zeile gleich einordnen muss; hier nur weitergereicht.
 */
export { istVo2maxReiz };

/**
 * Ein VO2max-Reiz MIT Dosis (4.2 Punkt 4): ab 12 Minuten ueber der Schwelle. Darunter
 * "faerbt" das Format die Einheit, zaehlt aber weder fuer den Erhalt noch fuer den
 * Entwicklungsblock — eine Serie 13x30/15 (7 Min) ist kein Reiz. Ohne Zahl (Zeilen
 * von vor dem 11.11.2026) zaehlt die Zeile wie bisher. Eine Regel fuer den Stand,
 * die Pruefung (Check 10) und den Wochenvertrag.
 */
export function vo2maxReizMitDosis(z: Pick<PlanZeileKurz, "title" | "detail" | "sessionTyp" | "arbeitMin">): boolean {
  if (!istVo2maxReiz(z)) return false;
  return !(typeof z.arbeitMin === "number" && z.arbeitMin < MINDESTDOSIS_MIN.vo2max);
}

export type Vo2maxStand = {
  /** Datum des letzten VO2max-Reizes vor heute, laut Plan. */
  letzter: string | null;
  /**
   * Tage seit diesem Reiz. Fehlt ein Reiz, aber reicht der Rueckblick weit
   * genug, ist es die Laenge des Rueckblicks (eine Untergrenze). Sonst null:
   * dann laesst sich nichts sagen — ein neues Konto ist nicht "ueberfaellig".
   */
  tageSeit: number | null;
  /** Diese Woche faellig — sonst wird die Luecke groesser als 3 Wochen. */
  faellig: boolean;
};

const TAG_MS = 86_400_000;
const tageZwischen = (von: string, bis: string) =>
  Math.round((Date.parse(`${bis}T00:00:00Z`) - Date.parse(`${von}T00:00:00Z`)) / TAG_MS);

/**
 * Wann war der letzte VO2max-Reiz?
 *
 * Aus den VERGANGENEN Planzeilen — sie werden mindestens 21 Tage aufbewahrt
 * (lib/plan.ts, PLAN_RUECKBLICK_TAGE), mehr als das Fenster der Regel. Eine
 * Zeile mit `outcome: "ausgefallen"` war kein Reiz, eine unter der Dosis auch nicht.
 */
export function vo2maxStand(zeilen: readonly PlanZeileKurz[], heute: string): Vo2maxStand {
  const vergangen = zeilen.filter((z) => z.date < heute && z.outcome !== "ausgefallen");
  const reize = vergangen.filter(vo2maxReizMitDosis).map((z) => z.date).sort();
  const letzter = reize.length > 0 ? reize[reize.length - 1] : null;
  let tageSeit: number | null = null;
  if (letzter) {
    tageSeit = tageZwischen(letzter, heute);
  } else {
    const aeltester = vergangen.map((z) => z.date).sort()[0];
    // Zwei Wochen Rueckblick ohne Reiz reichen fuer die Aussage "faellig".
    if (aeltester && tageZwischen(aeltester, heute) >= 14) tageSeit = tageZwischen(aeltester, heute);
  }
  // Faellig heisst: ohne Reiz in den naechsten 7 Tagen waere die Luecke
  // groesser als zwei Wochen.
  const faellig = tageSeit != null && tageSeit + 7 > VO2MAX_SPAETESTENS_TAGE;
  return { letzter, tageSeit, faellig };
}

// ── Der Entwicklungsblock (1.3 Punkt 1) ────────────────────────────────────

export type Vo2maxBlock = { bis: string; min: number; max: number; grund: string | null };

/**
 * Der laufende Entwicklungsblock — die Wochenregel der Art "vo2max", solange ihr
 * Ende nicht vorbei ist. Ohne Ende ist sie keiner (das Werkzeug setzt immer eines).
 * Ob er fuer diesen Athleten gilt (Masters, VO2max-Pflicht), entscheidet der Aufrufer
 * ueber mastersRahmen — der Pruef-Kontext laesst ihn sonst fallen.
 */
export function vo2maxBlockAus(regeln: readonly SkelettWochenregel[] | null | undefined, heute: string): Vo2maxBlock | null {
  const r = [...(regeln ?? [])].reverse().find((x) => x.typ === "vo2max" && typeof x.bis === "string" && x.bis >= heute);
  if (!r || !r.bis) return null;
  const min = Math.max(1, Math.round(r.min ?? 1));
  return { bis: r.bis, min, max: Math.max(min, Math.round(r.max ?? HARTE_TAGE_MAX)), grund: r.grund?.trim() || null };
}

const SAISON_VORBEREITUNG: Partial<Record<SaisonPhase, string>> = {
  "vorbereitung-allgemein": "allgemein",
  "vorbereitung-spezifisch": "spezifisch",
};

/**
 * Was in den Daten fuer einen Entwicklungsblock spricht ("wenn VO2max der Limiter
 * ist — z. B. fallender VO2max-Trend (5.13), Limiter-Befund oder Vorbereitungsphase").
 * Nur Gerechnetes: der Trend der Geraete-VO2max (lib/execution.ts vo2Trend) und die
 * Saisonphase (lib/saison.ts). Ob VO2max wirklich der Limiter ist, entscheidet der
 * Coach mit dem Athleten — hier steht nur, was die Daten zeigen.
 */
export function entwicklungsAnzeichen(a: {
  vo2Trend: { richtung: "steigend" | "fallend" | "stabil"; pct: number } | null;
  /** "Laufen" oder "Rad" — welche Geraete-VO2max der Trend ist. */
  vo2Sport: string | null;
  saisonPhase: SaisonPhase | null | undefined;
}): string[] {
  const out: string[] = [];
  if (a.vo2Trend?.richtung === "fallend") {
    out.push(`Garmins VO2max${a.vo2Sport ? ` (${a.vo2Sport})` : ""} faellt: ${a.vo2Trend.pct.toFixed(1)} % in den letzten Wochen (5.13)`);
  }
  const vorbereitung = a.saisonPhase ? SAISON_VORBEREITUNG[a.saisonPhase] : undefined;
  if (vorbereitung) out.push(`Vorbereitungsphase (${vorbereitung}) — die Zeit fuer einen Entwicklungsblock`);
  return out;
}

// ── VO2MAX FUER ALLE (Fynns Delta vom 14.11.2026, "VO2max universell") ───────
//
// Erhalt (hoechstens 14 Tage ohne VO2max-Reiz mit Dosis) und Entwicklungsblock galten bis
// zum 16.11.2026 nur fuer Masters. Die Begruendung (Erhalt ueber Intensitaet, die
// HIIT-Literatur) gilt altersunabhaengig, und die Schwellenrotation kann den Reiz sonst
// monatelang verdraengen. Seither gilt beides fuer jeden mit Ausdauerkern (lib/grundmodell.ts),
// ausser Einsteigern und waehrend der Fundamentphase. Masters behalten ihren Satz (mastersSatz)
// mit demselben VO2max-Teil und dazu den Wochenstandard. Die Nummer der Regel kommt mit dem Register.

/** Gilt der VO2max-Erhalt? Ausdauerkern, kein Einsteiger (Level des Zyklus: in der Fundamentphase "einsteiger"). */
export function vo2maxPflichtAus(a: { sport: Sport | string | null | undefined; level: Level }): boolean {
  return mitAusdauerkern(a.sport) && a.level !== "einsteiger";
}

/** Der VO2max-Teil des Framework-Blocks — derselbe Text fuer Masters und alle anderen. */
function vo2maxTeil(stand: Vo2maxStand | null | undefined, extra: { block?: Vo2maxBlock | null; anzeichen?: readonly string[] }, masters: boolean): string {
  const b = extra.block;
  if (b) {
    const zahl = b.min === b.max ? `genau ${b.min}` : `${b.min} bis ${b.max}`;
    return (
      `VO2max-ENTWICKLUNGSBLOCK bis ${b.bis}${b.grund ? ` (${b.grund})` : ""}: in jeder Woche sind die harten Tage VO2max-Formate ` +
      `(Varianten rotierend, je mind. ${MINDESTDOSIS_MIN.vo2max} Min ueber der Schwelle), ${zahl} je Woche — die Schwelle laeuft nur auf Erhalt. ` +
      (masters ? `Der Deckel von ${HARTE_TAGE_MAX} harten Tagen und die 72 h Abstand bleiben. ` : `Der Abstand harter Tage bleibt. `) +
      `Danach wieder der Erhalt.`
    );
  }
  let s =
    `VO2max-Erhalt: mindestens alle 1-2 Wochen (hoechstens ${VO2MAX_SPAETESTENS_TAGE} Tage Abstand) ein echter VO2max-Reiz mit Dosis ` +
    `(mind. ${MINDESTDOSIS_MIN.vo2max} Min ueber der Schwelle) — Ueber-Schwellen-Format aus der Rotation, Ronnestad-Kurzintervalle oder Bossi-Variation; ` +
    `nicht mehr Intensitaet, aber nie monatelang nur Sub-Schwelle.`;
  if (stand?.letzter) {
    s += ` Letzter laut Plan: ${stand.letzter} (vor ${stand.tageSeit} Tagen).`;
  } else if (stand?.tageSeit != null) {
    s += ` In den letzten ${stand.tageSeit} Tagen stand keiner im Plan.`;
  }
  if (stand?.faellig) s += " DIESE WOCHE FAELLIG — plane einen ein.";
  if (extra.anzeichen && extra.anzeichen.length > 0) {
    s +=
      ` Ein ENTWICKLUNGSBLOCK ist angezeigt (${extra.anzeichen.join("; ")}): ${ENTWICKLUNG_WOCHEN.min}-${ENTWICKLUNG_WOCHEN.max} Wochen, ` +
      `in denen die harten Tage VO2max-Formate sind und die Schwelle nur auf Erhalt laeuft. Schlag ihn dem Athleten vor — zustimmen muss er. ` +
      `Setzen ueber update_athlete_settings: wochenregeln {typ:'vo2max', min:1, max:2, bis:<in 3-6 Wochen>, grund}.`;
  }
  return s;
}

/**
 * Der VO2max-Satz fuer den Framework-Block eines Athleten OHNE Masters-Rahmen (dort steht
 * derselbe Teil in mastersSatz). Leer, wenn der Erhalt nicht gilt.
 */
export function vo2maxSatz(stand?: Vo2maxStand | null, extra: { block?: Vo2maxBlock | null; anzeichen?: readonly string[] } = {}): string {
  return vo2maxTeil(stand, extra, false);
}

/**
 * Der Satz fuer den Framework-Block.
 *
 * Kurz, weil er in jeden Kontext geht. Der Stand des VO2max-Reizes steht nur
 * da, wo der Aufrufer die vergangenen Planzeilen kennt (die Planung) — im
 * Chat fehlt er, statt zu raten. Die Anzeichen fuer einen Entwicklungsblock nur
 * im Chat (dort schlaegt der Coach ihn vor); der laufende Block ueberall.
 */
export function mastersSatz(
  r: MastersRahmen,
  stand?: Vo2maxStand | null,
  extra: { block?: Vo2maxBlock | null; anzeichen?: readonly string[] } = {},
): string {
  const teile: string[] = [
    `Masters (R-83, 1.3, ${r.alter} J.): die Verteilung bleibt (R-51), das Alter aendert zwei andere Stellgroessen.`,
  ];
  if (r.vo2maxPflicht) {
    teile.push(vo2maxTeil(stand, extra, true));
    // Der Wochenstandard ab 45 (Fynns Delta vom 14.11.2026): nicht mehr harte Tage, aber
    // ein hoeherer VO2max-Anteil daran. Ohne Block: zwei harte Tage = je einer VO2max und Schwelle.
    if (!extra.block) {
      teile.push(
        `Bei zwei harten Tagen ist der Standard je Woche 1x VO2max und 1x Schwelle, bei nur einem harten Tag im Wechsel; ` +
          `gelenkschonende Formate bevorzugen (Huegel, Kurzintervalle, bei Beschwerden das Rad), dazu jede Woche Steigerungen oder kurze Antritte.`,
      );
    }
  }
  teile.push(
    `Harte Tage mindestens 72 h auseinander, ${r.mitBlockwoche ? "ausserhalb der Blockwoche " : ""}hoechstens ${HARTE_TAGE_MAX} pro Woche — die Erholung verlangsamt sich mit dem Alter.`,
  );
  if (r.mitBlockwoche) {
    teile.push(
      r.blockReduziert
        ? `Blockwoche (${r.blockGrund}): hoechstens ${BLOCK_QUALITAET_MAX} Qualitaetseinheiten mit 72 h Abstand, oder das verteilte Modell (1 Qualitaetsreiz alle 2-3 Tage). Heuristik — die Block-Evidenz stammt von juengeren Fahrern.`
        : `Blockwoche (${r.blockGrund}): wie im Zyklus vorgesehen; die 72 h gelten dort nicht.`,
    );
  }
  return teile.join(" ");
}

/**
 * Der Rahmen aus einem Profil — fuer Stellen, die nur das Profil kennen
 * (Phasen-Rueckfall und Makro-Ausblick in lib/plan.ts). Das Alter wie
 * ueberall im Projekt aus dem Geburtsjahr.
 */
export function mastersRahmenAusProfil(p: {
  birthYear?: number | null;
  sport?: Sport | null;
  level: Level;
  weeklyGoalHours?: number | null;
}): MastersRahmen | null {
  const alter = p.birthYear != null ? new Date().getUTCFullYear() - p.birthYear : null;
  return mastersRahmen({ alter, sport: p.sport, level: p.level, wochenstunden: p.weeklyGoalHours });
}

// ── Pruefung des Plans (lib/planSanity.ts, Check 10) ────────────────────────

export type MastersPruefKontext = {
  rahmen: MastersRahmen;
  level: Level;
  memberSince: Date;
  /** Die Hauptsportart — sie entscheidet, ob es eine Blockwoche gibt (lib/grundmodell.ts). */
  sport: Sport | null;
  /** Die vereinbarte Blockphase von Rad/MTB, sonst null — Pflicht wie die Sportart. */
  blockOption: BlockOption | null;
  vo2max: Vo2maxStand | null;
};

/**
 * Das Feld fuer PruefKontext — eine Rechnung fuer alle Aufrufer
 * (Chat-Kontext, /plan, Neuaufbau, Netz), dieselbe Regel wie lib/kraftKontext.ts.
 * `vergangen` darf leer sein (der Chat kennt keine Vergangenheit): dann
 * entfaellt nur die VO2max-Pruefung, die Abstaende werden trotzdem geprueft.
 */
export function mastersPruefKontext(a: {
  alter: number | null | undefined;
  sport: Sport | null | undefined;
  level: Level;
  wochenstunden: number | null | undefined;
  memberSince: Date | null | undefined;
  vergangen?: readonly PlanZeileKurz[];
  heute: string;
  /** Die vereinbarte Blockphase von Rad/MTB (lib/grundmodell.ts wirksameBlockOption), sonst null. */
  blockOption: BlockOption | null;
}): MastersPruefKontext | null {
  const rahmen = mastersRahmen(a);
  if (!rahmen || !a.memberSince) return null;
  return {
    rahmen,
    level: a.level,
    memberSince: a.memberSince,
    sport: a.sport ?? null,
    blockOption: a.blockOption,
    vo2max: a.vergangen && a.vergangen.length > 0 ? vo2maxStand(a.vergangen, a.heute) : null,
  };
}

/** Faellt dieses Datum in eine Blockwoche des Zyklus? (Dieselbe Rechnung wie das Kontingent.) */
export function blockwocheAm(k: MastersPruefKontext, datum: string): boolean {
  return istBlockwoche(k.memberSince, datum, k.level, k.sport, k.blockOption);
}
