/**
 * Abschnitt 14 als Regeln statt als Prosa.
 *
 * 14.1 (Peri-Workout), 14.2 (Hydration/Elektrolyte) und 14.3 (Supplements)
 * standen bisher nur im Referenzdokument und waren allein ueber das
 * Nachschlage-Werkzeug erreichbar — sie sind also faktisch nie passiert, ausser
 * der Athlet hat von sich aus danach gefragt.
 *
 * Dabei hat JEDE Zeile der 14.3-Tabelle eine Auslesebedingung, die aus Daten
 * berechenbar ist, die die App ohnehin hat: die Proteinluecke aus den geloggten
 * Mahlzeiten und dem Tagesziel, der Kraftanteil aus den Aktivitaeten, die lange
 * Einheit aus dem Plan, der Wettkampf aus dem Kalender. Genau das rechnet dieses
 * Modul — und liefert dem Coach nur noch, WELCHES Thema jetzt dran ist und
 * WARUM.
 *
 * ZWEI GRENZEN, die das Dokument selbst zieht und die hier durchgesetzt werden:
 *
 * 1. Nur diese VIER Themen. Das Dokument listet Protein, Kreatin, Natrium und
 *    Koffein — alle vier gut belegt und in den genannten Mengen unbedenklich bei
 *    gesunden Erwachsenen. Alles andere (Eisen, Vitamin D, Magnesium …) gehoert
 *    NICHT hierher: das braucht Blutwerte und aerztliche Einordnung. Ohne diese
 *    Liste koennte das Modell frei assoziieren — der Boden dafuer fehlte bisher.
 *
 * 2. Keine personalisierte Dosierung auf Basis individueller Gesundheitsdaten.
 *    Die genannten Mengen sind allgemeine Richtwerte aus der Literatur, keine
 *    auf den Athleten gerechnete Verordnung. Dieselbe Grenze wie in 6.2/6.3.
 */

import { sessionTypAusText } from "./gating";
import { HITZE_AB_GRAD, tagesFluessigkeit } from "./hydration";

/** 14.3: Proteinziel in intensiven Phasen, in g je kg Koerpergewicht. */
export const PROTEIN_G_PRO_KG = { min: 1.6, max: 2.0 } as const;

/**
 * Das Protein-Tagesziel ab 45 in einer Ausdauersportart (R-83 Punkt 4): FIX am oberen
 * Ende, 2.0 g/kg. Ein ERZEUGTES Ziel darunter traegt die Regel nicht — das Modell der
 * Ziele kannte nur "mindestens 1.6 g/kg", und so lagen am 11.11.2026 alle drei Konten
 * ab 45 mit Zielen darunter (1.60, 1.82, 1.89 g/kg). Ein im Chat ausdruecklich gesetztes
 * Ziel (`gesetzt`, NutritionTargets.proteinGesetzt) gilt.
 *
 * EINE Regel fuer die erzeugten Ziele (lib/nutritionStore.ts), den Wochen-Essplan
 * (lib/essplanGrundlage.ts) und den Hinweis nach der Kraft (14.3 unten).
 * null = keine Anhebung: kein Masters, kein Gewicht, gesetzt oder schon am oberen Ende.
 */
export function mastersProteinZiel(a: { ziel: number | null | undefined; gewichtKg: number | null | undefined; masters: boolean; gesetzt?: boolean }): number | null {
  if (!a.masters || a.gesetzt || !a.gewichtKg || !(a.gewichtKg > 0)) return null;
  const oben = Math.round(PROTEIN_G_PRO_KG.max * a.gewichtKg);
  return typeof a.ziel === "number" && a.ziel >= oben ? null : oben;
}

/** 14.1: Nachschub nach harter Einheit, in g je kg Koerpergewicht. */
export const PERI_G_PRO_KG = { kohlenhydrate: { min: 1.0, max: 1.2 }, protein: { min: 0.3, max: 0.4 } } as const;

/** 14.3: klassische Kreatin-Dauerdosis in g/Tag. */
export const KREATIN_G_PRO_TAG = { min: 3, max: 5 } as const;

/**
 * Ab wann die Proteinluecke nach einer Krafteinheit gemeldet wird. Bewusst
 * nicht bei jedem Fehlbetrag: wer 95 % erreicht, braucht keinen Shake.
 */
export const PROTEIN_LUECKE_ANTEIL = 0.8;

/** 14.3: "regelmaessiger Maximalkraft-/Sprintanteil" — Krafteinheiten je Woche. */
export const KREATIN_KRAFT_PRO_WOCHE = 2;

/** 14.2: ab dieser Dauer zaehlt eine Einheit als "lang" (deckungsgleich mit 13.4). */
export const NATRIUM_AB_MIN = 90;

/** 14.2: ab dieser Temperatur zaehlt eine Einheit als "heiss". */
export const HITZE_AB_C = 25;

/**
 * 14.3 Koffein: Testfenster vor dem Wettkampf. Frueher als 7 Tage vorher, damit
 * ueberhaupt noch eine Schluesseleinheit zum Ausprobieren bleibt — und nicht
 * frueher als 21 Tage, sonst ist es kein Wettkampfthema mehr.
 */
export const KOFFEIN_TESTFENSTER_TAGE = { von: 7, bis: 21 } as const;

/**
 * Die Grenze aus 14.3 im Wortlaut — geht als Regel in den System-Prompt, damit
 * sie nicht nur im Dokument steht.
 */
export const SUPPLEMENT_GRENZE =
  "Nur diese vier Themen: Protein, Kreatin, Natrium/Elektrolyte, Koffein. Zu allem anderen (Eisen, Vitamin D, Magnesium, sonstige Praeparate) empfiehlst du KEIN Praeparat und KEINE Dosis — das braucht Blutwerte und aerztliche Einordnung, verweise darauf. Eine MESSUNG zu empfehlen und zu begruenden ist etwas anderes und ist erlaubt; steht im Kontext ein Eisen-Block (RF-11), tust du genau das. Die genannten Mengen sind allgemeine Richtwerte aus der Literatur, keine auf ihn gerechnete Dosierung.";

export type ErnaehrungsRegel =
  | "14.1-doppeltag"
  | "14.2-natrium"
  | "14.3-protein"
  | "14.3-kreatin"
  | "14.3-koffein"
  | "5.9-vorausschau"
  | "14.2.1-fluessigkeit";

/**
 * Ab dieser geplanten Dauer gilt eine Einheit als "lang" im Sinne von 5.9 —
 * also als Grund, die Speicher schon HEUTE zu fuellen.
 *
 * Bewusst hoeher als NATRIUM_AB_MIN (90): dort geht es um Elektrolyte
 * WAEHREND der Einheit, hier um Glykogen, das einen Tag Vorlauf braucht.
 */
export const VORAUSSCHAU_LANG_AB_MIN = 120;

export type ErnaehrungsHinweis = {
  regel: ErnaehrungsRegel;
  /** Was in den DATEN das ausgeloest hat. Nie pauschal — sonst ist es Werbung. */
  anlass: string;
  /** Die belegte Leitplanke, nah am Wortlaut des Dokuments. */
  leitplanke: string;
};

type Einheit = { slot?: string | null; title: string; detail?: string | null; durationMin?: number | null };
type Aktivitaet = { date: string; type: string; title?: string | null; durationMin?: number | null };

export type ErnaehrungsEingabe = {
  /** Heute geplante Einheiten (8.4: morgens/abends als eigene Zeilen). */
  heutePlan: Einheit[];
  /** Morgen geplant — fuer den Natrium-Hinweis rechtzeitig VOR der Einheit. */
  morgenPlan: Einheit[];
  /** Heute bereits absolvierte Aktivitaeten. */
  heuteAktivitaeten: Aktivitaet[];
  /** Aktivitaeten der letzten 21 Tage, fuer den Kraft-Rhythmus. */
  letzte21Tage: Aktivitaet[];
  /** Heute geloggte Mahlzeiten. Leer = NICHTS ERFASST, nicht "nichts gegessen". */
  mahlzeitenHeute: { protein: number }[];
  /** Tagesziel Protein in g, falls der Coach eines abgeleitet hat. */
  proteinZielG?: number | null;
  /** Das Protein hat der Coach im Chat ausdruecklich gesetzt — dann gilt es auch ab 45 (mastersProteinZiel). */
  proteinZielGesetzt?: boolean;
  /**
   * Tagesziel Kohlenhydrate in g — seit 6.5 gegen den gerechneten Bedarf
   * geprueft (lib/tdee.ts pruefeKonsistenz).
   *
   * WARUM DAS HIER GEBRAUCHT WIRD: 6.5 sagt ausdruecklich, die g/kg-Werte aus
   * 13/14 duerften "nicht unabhaengig von dieser TDEE-Berechnung ausgegeben
   * werden". Genau das passierte hier: PERI_G_PRO_KG wurde mit dem Gewicht
   * multipliziert und als Menge ausgegeben, ohne dass irgendwo geprueft wurde,
   * ob der Tag diese Menge ueberhaupt hergibt. An einem lockeren Doppeltag
   * standen damit 1.0-1.2 g/kg Kohlenhydrate SOFORT nach der ersten Einheit im
   * Kontext — eine Menge, die fuer einen hochvolumigen Tag gedacht ist.
   */
  kohlenhydratZielG?: number | null;
  /** Koerpergewicht in kg, falls bekannt. */
  gewichtKg?: number | null;
  /**
   * Masters (R-83 Punkt 4, ab ~45 in einer Ausdauersportart): Protein FIX am oberen
   * Ende — 0.4 g/kg nach der Einheit, 2.0 g/kg am Tag, auf 3-4 Mahlzeiten verteilt
   * (anabole Resistenz). Fehlt = die Spannen wie bisher.
   */
  masters?: boolean;
  naechsterWettkampf?: { name: string; tageHin: number; priority: string } | null;
  /** Temperatur der letzten vergleichbaren Einheit in Grad Celsius, falls bekannt. */
  letzteHitzeC?: number | null;
  /** Tageshoechsttemperatur — NUR fuer den Hitzezuschlag nach 14.2.1. */
  tagesMaxTempC?: number | null;
};

function istKraft(a: { type: string; title?: string | null }): boolean {
  return sessionTypAusText(a.title ?? a.type, null) === "kraft";
}

/**
 * Geplante Dauer in Minuten aus dem Freitext einer Planzeile.
 *
 * PlanDay hat kein Dauerfeld — die Dauer steht im Prosa-Detail ("90 Min locker",
 * "2 h Grundlage"). Fuer den Natrium-Hinweis wird sie aber VOR der Einheit
 * gebraucht, nicht danach.
 *
 * Bewusst streng: ohne erkennbare Zeiteinheit wird nichts geraten (null), sonst
 * wuerde "6x800m" zu 800 Minuten. Bei einer Spanne ("90-120 Min") zaehlt der
 * groessere Wert — dafuer soll die Empfehlung ja reichen.
 */
export function dauerAusText(...teile: (string | null | undefined)[]): number | null {
  const text = teile.filter(Boolean).join(" ").toLowerCase();
  let max: number | null = null;
  const merke = (v: number) => {
    if (v > 0 && v <= 24 * 60 && (max === null || v > max)) max = v;
  };
  // Nach dem "h" auch kein Umlaut: `\b` zaehlt ihn als Grenze, und aus "8 Hügelsprints" wurden 8 Stunden.
  // "1:45 h" / "1:45 std"
  for (const m of text.matchAll(/(\d{1,2}):(\d{2})\s*(?:h|std|stunden)(?![\wäöüß])/g)) {
    merke(Number(m[1]) * 60 + Number(m[2]));
  }
  // "2 h", "1,5 h", "2.5 stunden"
  for (const m of text.matchAll(/(\d{1,2}(?:[.,]\d{1,2})?)\s*(?:h|std|stunden)(?![\wäöüß])/g)) {
    merke(Number(m[1].replace(",", ".")) * 60);
  }
  // "90 min", "90-120 min", "90 minuten"
  for (const m of text.matchAll(/(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?\s*(?:min|minuten)\b/g)) {
    merke(Number(m[2] ?? m[1]));
  }
  return max;
}

function spanne(a: number, b: number, einheit: string): string {
  return `${a}-${b} ${einheit}`;
}

/**
 * Welche Themen aus Abschnitt 14 sind JETZT dran — und warum.
 *
 * Gibt in den allermeisten Faellen eine leere Liste zurueck. Das ist Absicht:
 * ein Hinweis, der jeden Tag kommt, ist kein Hinweis mehr.
 */
/**
 * Anteil des TAGES-Kohlenhydratbudgets, den eine einzelne Peri-Workout-Portion
 * hoechstens beanspruchen darf.
 *
 * 14.1 nennt 1.0-1.2 g/kg fuer die Wiederauffuellung zwischen zwei Einheiten.
 * Das ist ein Richtwert fuer einen hochvolumigen Tag — bei 70 kg sind es 70-84
 * g. Steht der Tagesbedarf bei 250 g (lockerer Doppeltag), waeren das bereits
 * ein Drittel des Tages in EINER Portion direkt nach der ersten Einheit; bei
 * 180 g fast die Haelfte. Genau davor warnt 6.5: die g/kg-Werte aus 13/14
 * duerfen nicht unabhaengig vom gerechneten Bedarf ausgegeben werden.
 *
 * Ein Drittel ist bewusst grosszuegig — die Portion SOLL die groesste des Tages
 * sein. Sie soll ihn nur nicht sprengen.
 */
const PERI_MAX_ANTEIL_TAG = 1 / 3;

/**
 * Die Peri-Workout-Kohlenhydrate, gedeckelt am tatsaechlichen Tagesbedarf.
 *
 * Ohne Tagesziel bleibt es beim reinen g/kg-Richtwert — dann ist er das Beste,
 * was vorliegt, und wird unveraendert ausgegeben.
 */
function periKohlenhydrate(
  kg: number | null,
  tagesZielG: number | null,
): { text: string; gedeckelt: boolean; begruendung: string } {
  if (!kg) {
    return {
      text: spanne(PERI_G_PRO_KG.kohlenhydrate.min, PERI_G_PRO_KG.kohlenhydrate.max, "g/kg Kohlenhydrate"),
      gedeckelt: false,
      begruendung: "",
    };
  }
  const min = Math.round(PERI_G_PRO_KG.kohlenhydrate.min * kg);
  const max = Math.round(PERI_G_PRO_KG.kohlenhydrate.max * kg);
  if (!tagesZielG || tagesZielG <= 0) {
    return { text: spanne(min, max, "g Kohlenhydrate"), gedeckelt: false, begruendung: "" };
  }
  const deckel = Math.round(tagesZielG * PERI_MAX_ANTEIL_TAG);
  if (max <= deckel) {
    return { text: spanne(min, max, "g Kohlenhydrate"), gedeckelt: false, begruendung: "" };
  }
  // Untergrenze mitziehen, aber nie ueber den Deckel — sonst stuende dort eine
  // Spanne, deren unteres Ende ueber dem oberen liegt.
  const neuMin = Math.min(min, deckel);
  return {
    text: neuMin === deckel ? `${deckel} g Kohlenhydrate` : spanne(neuMin, deckel, "g Kohlenhydrate"),
    gedeckelt: true,
    begruendung: `Der Richtwert aus 14.1 (${min}-${max} g bei ${kg} kg) gilt fuer einen hochvolumigen Tag; gemessen am heutigen Bedarf von ${tagesZielG} g ist das zu viel fuer eine einzelne Portion (6.5).`,
  };
}

export function pruefeErnaehrungsregeln(e: ErnaehrungsEingabe): ErnaehrungsHinweis[] {
  const out: ErnaehrungsHinweis[] = [];
  const kg = e.gewichtKg && e.gewichtKg > 25 && e.gewichtKg < 250 ? e.gewichtKg : null;

  // --- 14.1: zwei Einheiten am selben Tag -----------------------------------
  // Das Dokument nennt genau diesen Fall ausdruecklich: "Das Zeitfenster
  // zwischen den Einheiten ist kurz - hier sollte die App gezielt an schnelle
  // Wiederauffuellung erinnern, nicht erst am Abend."
  const hatAm = e.heutePlan.some((p) => p.slot === "am");
  const hatPm = e.heutePlan.some((p) => p.slot === "pm");
  if (hatAm && hatPm) {
    const kh = periKohlenhydrate(kg, e.kohlenhydratZielG ?? null);
    // Ab 45 fix am oberen Ende der 14.1-Spanne (R-83 Punkt 4), sonst die Spanne.
    const protein = kg
      ? e.masters
        ? `${Math.round(PERI_G_PRO_KG.protein.max * kg)} g Protein`
        : spanne(Math.round(PERI_G_PRO_KG.protein.min * kg), Math.round(PERI_G_PRO_KG.protein.max * kg), "g Protein")
      : e.masters
        ? `${PERI_G_PRO_KG.protein.max} g/kg Protein`
        : spanne(PERI_G_PRO_KG.protein.min, PERI_G_PRO_KG.protein.max, "g/kg Protein");
    const mengen = kg
      ? `${kh.text} und ${protein}`
      : `${spanne(PERI_G_PRO_KG.kohlenhydrate.min, PERI_G_PRO_KG.kohlenhydrate.max, "g/kg Kohlenhydrate")} und ${protein}`;
    out.push({
      regel: "14.1-doppeltag",
      anlass: "Heute stehen zwei Einheiten an (morgens und abends).",
      leitplanke:
        `Zwischen den beiden Einheiten ist das Zeitfenster kurz — der Nachschub gehoert direkt nach die erste Einheit, nicht erst am Abend: ${mengen}. ` +
        `Es gibt kein 30-Minuten-Fenster, aber hier zaehlt der Abstand wirklich.` +
        (kh.gedeckelt ? ` ${kh.begruendung}` : ""),
    });
  }

  // --- 14.3: Protein --------------------------------------------------------
  // Ausgeloest nur nach einer TATSAECHLICH absolvierten Krafteinheit und nur,
  // wenn ueberhaupt Mahlzeiten erfasst sind. Ohne erfasste Mahlzeiten waere
  // "dir fehlt Protein" eine Unterstellung, kein Befund.
  const kraftHeute = e.heuteAktivitaeten.find(istKraft);
  // Ab 45 das obere Ende als Tagesziel (R-83 Punkt 4), sonst das untere. Ein Ziel des
  // Coachs geht vor — ab 45 nur, wenn er es im Chat ausdruecklich gesetzt hat; ein
  // erzeugtes darunter hebt mastersProteinZiel an.
  const proGewicht = e.masters ? PROTEIN_G_PRO_KG.max : PROTEIN_G_PRO_KG.min;
  const ziel =
    mastersProteinZiel({ ziel: e.proteinZielG, gewichtKg: kg, masters: e.masters === true, gesetzt: e.proteinZielGesetzt }) ??
    e.proteinZielG ??
    (kg ? Math.round(proGewicht * kg) : null);
  if (kraftHeute && ziel && e.mahlzeitenHeute.length > 0) {
    const bisher = Math.round(e.mahlzeitenHeute.reduce((s, m) => s + (m.protein || 0), 0));
    if (bisher < ziel * PROTEIN_LUECKE_ANTEIL) {
      const basis = kg
        ? e.masters
          ? ` (${PROTEIN_G_PRO_KG.max.toFixed(1)} g/kg bei ${kg} kg, ab 45 am oberen Ende)`
          : ` (${PROTEIN_G_PRO_KG.min}-${PROTEIN_G_PRO_KG.max} g/kg bei ${kg} kg)`
        : "";
      out.push({
        regel: "14.3-protein",
        anlass: `Krafteinheit absolviert, bisher ${bisher} g Protein erfasst gegenueber einem Tagesziel von ${ziel} g${basis}.`,
        leitplanke:
          "Falls er heute keine vollstaendige Mahlzeit mehr schafft, ist ein Protein-Shake eine sinnvolle Ergaenzung — er ersetzt aber keine ausgewogene Ernaehrung ueber den Tag." +
          (e.masters
            ? " Ab 45 auf 3-4 proteinhaltige Mahlzeiten verteilen statt einer grossen Portion (anabole Resistenz); das wirksamste Gegenmittel bleibt das Krafttraining."
            : ""),
      });
    }
  }

  // --- 14.3: Kreatin --------------------------------------------------------
  // Profil-Eigenschaft, kein Tagesereignis: nur bei regelmaessigem Kraftanteil.
  const kraftEinheiten = e.letzte21Tage.filter(istKraft).length;
  const proWoche = kraftEinheiten / 3;
  if (proWoche >= KREATIN_KRAFT_PRO_WOCHE) {
    out.push({
      regel: "14.3-kreatin",
      anlass: `Regelmaessiger Kraftanteil: ${kraftEinheiten} Krafteinheiten in 21 Tagen (${proWoche.toFixed(1)}/Woche).`,
      leitplanke: `Bei diesem Kraftfokus kann Kreatin (${KREATIN_G_PRO_TAG.min}-${KREATIN_G_PRO_TAG.max} g/Tag dauerhaft) sinnvoll sein — eines der am besten untersuchten Supplements und in dieser Menge sicher bei gesunden Erwachsenen. Kein Drangsalieren: einmal erwaehnen reicht, danach nur noch auf Nachfrage.`,
    });
  }

  // --- 14.2 / 14.3: Natrium -------------------------------------------------
  // "Immer relevant bei langen/heissen Einheiten, nicht nur optional - oft
  // unterschaetzt gegenueber Kohlenhydraten."
  const langHeute = e.heutePlan.find((p) => (p.durationMin ?? 0) >= NATRIUM_AB_MIN);
  const langMorgen = e.morgenPlan.find((p) => (p.durationMin ?? 0) >= NATRIUM_AB_MIN);
  const lang = langHeute ?? langMorgen;
  const heiss = e.letzteHitzeC != null && e.letzteHitzeC >= HITZE_AB_C;
  if (lang) {
    const wann = langHeute ? "heute" : "morgen";
    out.push({
      regel: "14.2-natrium",
      anlass:
        `${wann}: ${lang.title} ueber ${lang.durationMin} Min` +
        (heiss ? `, und die letzte vergleichbare Einheit lief bei ${Math.round(e.letzteHitzeC!)} Grad.` : "."),
      leitplanke:
        "Bei langen und heissen Einheiten gehoert Natrium aktiv dazu, nicht nur Kohlenhydrate — das wird haeufiger vernachlaessigt als das Fueling. Der Schweissnatriumverlust schwankt stark (rund 300-700 mg/l), also individuell testen statt pauschal dosieren. Und NICHT einfach 'mehr trinken' empfehlen: zu viel Trinken relativ zum tatsaechlichen Verlust ist bei langen Belastungen ein reales Risiko (Hyponatriaemie).",
    });
  }

  // --- 14.3: Koffein --------------------------------------------------------
  // Der eigentliche Regelgehalt ist ein ZEITPUNKT: "nie im Wettkampf erstmals
  // ausprobieren". Also dann melden, wenn zum Ausprobieren noch Zeit ist.
  const w = e.naechsterWettkampf;
  if (w && (w.priority === "A" || w.priority === "B") && w.tageHin >= KOFFEIN_TESTFENSTER_TAGE.von && w.tageHin <= KOFFEIN_TESTFENSTER_TAGE.bis) {
    out.push({
      regel: "14.3-koffein",
      anlass: `${w.name} in ${w.tageHin} Tagen — noch genug Zeit, um etwas auszuprobieren.`,
      leitplanke:
        "Koffein wirkt bei Wettkaempfen und Schluesseleinheiten leistungssteigernd, die Vertraeglichkeit ist aber sehr unterschiedlich. Als Option nennen, nicht als Pflicht — und Timing und Menge jetzt im Training testen lassen, NIE erstmals am Wettkampftag.",
    });
  }

  // --- 5.9: Vorausschau auf MORGEN -----------------------------------------
  //
  // Der Punkt, der bisher fehlte. Alle Regeln oben schauen auf heute; 5.9
  // verlangt ausdruecklich auch den Blick nach vorne: "Falls morgen eine
  // Blockwoche/HIT-Einheit oder ein langer Lauf/Ride ansteht: expliziter
  // Hinweis, HEUTE schon ausreichend Kohlenhydrate aufzunehmen, um die
  // Glykogenspeicher zu fuellen — nicht erst morgen frueh reagieren."
  //
  // Physiologisch ist das der Kern: Glykogen fuellt sich ueber Stunden, nicht
  // ueber ein Fruehstueck. Wer erst am Morgen der harten Einheit reagiert, ist
  // zu spaet dran — und genau das konnte die App bisher nicht sagen.
  const morgenHart = e.morgenPlan.find((p) => {
    const typ = sessionTypAusText(p.title, p.detail);
    if (typ === "hit" || typ === "schwelle" || typ === "wettkampf") return true;
    const dauer = p.durationMin ?? dauerAusText(p.detail, p.title);
    return dauer != null && dauer >= VORAUSSCHAU_LANG_AB_MIN;
  });
  if (morgenHart) {
    const typ = sessionTypAusText(morgenHart.title, morgenHart.detail);
    const dauer = morgenHart.durationMin ?? dauerAusText(morgenHart.detail, morgenHart.title);
    const warum =
      typ === "hit" || typ === "schwelle" || typ === "wettkampf"
        ? `Morgen steht eine harte Einheit an (${morgenHart.title}).`
        : `Morgen steht eine lange Einheit an (${morgenHart.title}${dauer ? `, ca. ${dauer} Min` : ""}).`;
    out.push({
      regel: "5.9-vorausschau",
      anlass: warum,
      leitplanke:
        "Die Speicher fuellen sich ueber den Tag, nicht ueber das Fruehstueck danach — deshalb HEUTE schon bewusst kohlenhydratbetont essen (Vollkorn, Reis, Kartoffeln, Obst ueber den Tag verteilt), statt morgen frueh zu reagieren. Gleichmaessig verteilt wirkt zuverlaessiger als eine grosse Mahlzeit am Abend.",
    });
  }

  // --- 14.2.1 / R-45: Tagesfluessigkeitsbedarf ------------------------------
  //
  // Bewusst NICHT jeden Tag: eine Zahl, die immer dasteht, wird nicht gelesen.
  // Ausgeloest nur, wenn heute etwas ansteht oder es heiss ist — also genau
  // dann, wenn der Bedarf ueberhaupt ueber der sedentaeren Basis liegt.
  //
  // Ohne Gewicht kommt gar nichts: Baustein 1 ist gewichtsabhaengig, und ein
  // geratenes Gewicht verschiebt den ganzen Rest. Dieselbe Regel wie beim
  // TDEE (6.5).
  const heisserTag = (e.tagesMaxTempC ?? 0) > HITZE_AB_GRAD;
  const heutigeDauer = e.heutePlan.reduce(
    (sum, p) => sum + (p.durationMin ?? dauerAusText(p.detail, p.title) ?? 0),
    0,
  );
  if (kg && (heisserTag || heutigeDauer > 0)) {
    const bedarf = tagesFluessigkeit({
      gewichtKg: kg,
      maxTempC: e.tagesMaxTempC ?? null,
      sessions:
        heutigeDauer > 0
          ? [
              {
                dauerMin: heutigeDauer,
                bedingung: {
                  // Die Temperatur der letzten vergleichbaren Einheit ist der
                  // beste Anhaltspunkt fuer eine Einheit, die noch bevorsteht
                  // — besser als die Tageshoechsttemperatur, die 14.2.1
                  // ausdruecklich verwirft.
                  tempC: e.letzteHitzeC ?? null,
                  feuchtePct: null,
                  quelle: e.letzteHitzeC != null ? "session" : "unbekannt",
                  indoor: false,
                },
              },
            ]
          : [],
    });
    if (bedarf) {
      const anlass = heisserTag
        ? `Heute ist es warm (${e.tagesMaxTempC} Grad) und der Bedarf liegt entsprechend hoeher.`
        : "Heute steht Training an, der Bedarf liegt also ueber der Basis.";
      out.push({
        regel: "14.2.1-fluessigkeit",
        anlass: `${anlass} Zusammensetzung: ${bedarf.zeilen.join(" + ")}.`,
        leitplanke:
          `Rund ${bedarf.minMl}-${bedarf.maxMl} ml ueber den Tag. Das ist eine SPANNE, keine Zielvorgabe — die ` +
          `Schweissrate unterscheidet sich zwischen zwei Menschen unter gleichen Bedingungen um den Faktor 2-3. ` +
          `Wer es genau wissen will, wiegt sich vor und nach einer Einheit; diese Messung schlaegt jeden Richtwert.`,
      });
    }
  }

  return out;
}

/** Rendert die Hinweise fuer den Coach-Kontext. Leere Liste ergibt leeren Text. */
export function renderErnaehrungsregeln(hinweise: ErnaehrungsHinweis[]): string {
  if (hinweise.length === 0) return "";
  const zeilen = hinweise.map((h) => `- [${h.regel}] ${h.anlass} ${h.leitplanke}`);
  return `## Ernaehrung: was jetzt dran ist\n${zeilen.join("\n")}\nNur ansprechen, wenn es in das Gespraech passt — nicht abarbeiten. ${SUPPLEMENT_GRENZE}`;
}
