// R-83 — Masters-Modifier fuer die Ausdauersteuerung (Abschnitt 1.3).
//
// "Die volumenabhaengige Verteilung (1.1) bleibt unveraendert gueltig; das
// Alter kippt nicht die Verteilung, sondern zwei andere Stellgroessen."
// Erstens verfaellt die VO2max ab ~40 schneller als die Schwellenleistung —
// Intensitaet ist das Gegenmittel. Zweitens verlangsamt sich die Erholung,
// v. a. nach intensiver Belastung. Daraus drei Anpassungen:
//
//   1. VO2max-Erhalt als Pflicht-Rotation: mind. alle 2-3 Wochen ein echter
//      VO2max-Reiz (Ueber-Schwellen-Format aus 1.2 oder eine VO2max-Variante
//      aus 4.2). Nicht mehr Intensitaet, sondern Intensitaet nie verlieren.
//   2. Harte Tage mindestens 72 h auseinander, hoechstens 1-2 pro Woche.
//   3. Blockwoche ab ~50 J. oder unter 8 h: 3 Qualitaetseinheiten mit vollen
//      Erholungsabstaenden oder das verteilte Modell. Heuristik.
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

import type { Level, Sport } from "./framework";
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

/** 1.3 Punkt 1: "mind. alle 2-3 Wochen ein echter VO2max-Reiz" — die obere Grenze. */
export const VO2MAX_SPAETESTENS_TAGE = 21;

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
  /** Einsteiger haben keinen Block-Zyklus (R-03) — dann gibt es auch keine Blockwoche. */
  mitBlockwoche: boolean;
};

/** Ist R-83 fuer diesen Athleten ueberhaupt zustaendig? null = nein. */
export function mastersRahmen(a: {
  alter: number | null | undefined;
  sport: Sport | null | undefined;
  level: Level;
  wochenstunden: number | null | undefined;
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
    mitBlockwoche: a.level !== "einsteiger",
  };
}

export type PlanZeileKurz = {
  date: string;
  title: string;
  detail?: string | null;
  sessionTyp?: string | null;
  /** planned_workouts.outcome — "ausgefallen" zaehlt nicht als Reiz. */
  outcome?: string | null;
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
 */
const VO2MAX_TEXT =
  /vo2\s?max|ueber-?schwell|über-?schwell|mikrointervall|30\s*\/\s*30|30\s*\/\s*15|13\s*[x×]\s*30|r[øo]e?nnestad|bossi|surges?\b|4\s*[x×]\s*4\s*min|h(?:ü|ue)gelwiederholung/i;

export function istVo2maxReiz(z: Pick<PlanZeileKurz, "title" | "detail" | "sessionTyp">): boolean {
  if (z.sessionTyp === "hit") return true;
  if (z.sessionTyp && z.sessionTyp !== "schwelle") return false;
  return VO2MAX_TEXT.test(`${z.title} ${z.detail ?? ""}`);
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
 * Aus den VERGANGENEN Planzeilen — sie werden 21 Tage aufbewahrt
 * (lib/plan.ts, ADHERENCE_DAYS + 7), genau das Fenster der Regel. Eine Zeile
 * mit `outcome: "ausgefallen"` war kein Reiz.
 */
export function vo2maxStand(zeilen: readonly PlanZeileKurz[], heute: string): Vo2maxStand {
  const vergangen = zeilen.filter((z) => z.date < heute && z.outcome !== "ausgefallen");
  const reize = vergangen.filter(istVo2maxReiz).map((z) => z.date).sort();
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
  // groesser als 3 Wochen.
  const faellig = tageSeit != null && tageSeit + 7 > VO2MAX_SPAETESTENS_TAGE;
  return { letzter, tageSeit, faellig };
}

/**
 * Der Satz fuer den Framework-Block.
 *
 * Kurz, weil er in jeden Kontext geht. Der Stand des VO2max-Reizes steht nur
 * da, wo der Aufrufer die vergangenen Planzeilen kennt (die Planung) — im
 * Chat fehlt er, statt zu raten.
 */
export function mastersSatz(r: MastersRahmen, stand?: Vo2maxStand | null): string {
  const teile: string[] = [
    `Masters (R-83, 1.3, ${r.alter} J.): die Verteilung bleibt (R-51), das Alter aendert zwei andere Stellgroessen.`,
  ];
  if (r.vo2maxPflicht) {
    let s =
      "VO2max nie verlieren: mind. alle 2-3 Wochen ein echter VO2max-Reiz (Ueber-Schwellen-Format aus der Rotation oder VO2max-Einheit als Ronnestad-Kurzintervalle bzw. Bossi-Variation) — nicht mehr Intensitaet, aber nie monatelang nur Sub-Schwelle.";
    if (stand?.letzter) {
      s += ` Letzter laut Plan: ${stand.letzter} (vor ${stand.tageSeit} Tagen).`;
    } else if (stand?.tageSeit != null) {
      s += ` In den letzten ${stand.tageSeit} Tagen stand keiner im Plan.`;
    }
    if (stand?.faellig) s += " DIESE WOCHE FAELLIG — plane einen ein.";
    teile.push(s);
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
  vo2max: Vo2maxStand | null;
};

/**
 * Das Feld fuer PruefKontext — eine Rechnung fuer die drei Aufrufer
 * (Chat-Kontext, /plan, plan-roll), dieselbe Regel wie lib/kraftKontext.ts.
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
}): MastersPruefKontext | null {
  const rahmen = mastersRahmen(a);
  if (!rahmen || !a.memberSince) return null;
  return {
    rahmen,
    level: a.level,
    memberSince: a.memberSince,
    vo2max: a.vergangen && a.vergangen.length > 0 ? vo2maxStand(a.vergangen, a.heute) : null,
  };
}

/** Faellt dieses Datum in eine Blockwoche des Zyklus? (Dieselbe Rechnung wie das Kontingent.) */
export function blockwocheAm(k: MastersPruefKontext, datum: string): boolean {
  return istBlockwoche(k.memberSince, datum, k.level);
}
