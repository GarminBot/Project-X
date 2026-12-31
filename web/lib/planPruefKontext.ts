// EIN Pruef-Kontext fuer /plan, den Neuaufbau, das Netz und den Chat.
//
// ── WARUM ES DAS GIBT ───────────────────────────────────────────────────────
// Drei Aufrufer pruefen den Plan (app/plan/page.tsx, der damalige Nachtlauf,
// lib/coach.ts) und bauten jeder dasselbe Kontext-Objekt nach: Reizfenster,
// Kraftphase, Masters, Varianten, Wettkampftage, wechselGrund. Dieselbe
// Fehlerklasse wie ueberall in diesem Projekt: sobald eine der drei Fassungen
// anders rechnete, sagten Seite, Planung und Coach Verschiedenes — und der
// wechselGrund kam in zwei Fassungen aus dem WORTLAUT des Phasen-Labels
// (ein Regex ueber die Woerter Deload, Taper, Test, Lager, Regeneration), das das Modell frei schreibt.
//
// Hier steht es einmal. Die Ausnahmen einer Woche (Deload, Taper, Wettkampf,
// Lager, Krankheit, Wiedereinstieg) werden aus STRUKTUR gerechnet — Zyklusposition, Wettkaempfe,
// Lager, Gesundheitsdaten —, nie aus einem Text. Das Label bleibt eine Anzeige
// fuer den Athleten; es schaltet keine Pruefung mehr ab.
//
// Rechnet nichts Neues, sondern verdrahtet die vorhandenen Regeln:
//   Kraft-Untergrenze   R-66/R-68   (lib/wochenvertrag.ts)
//   Qualitaetsfenster   R-51/R-83   (lib/intensitaet.ts, lib/masters.ts)
//   Ausnahmen           Zyklus (lib/zyklus.ts), Taper (lib/framework.ts), Lager

import type { Race, Level, Sport } from "./framework";
import { langerLaufSoll } from "./langerLauf";
import { computeTaper, hatMaximalkraftSlot, istTaper, taperAnkerRennen, daysBetween } from "./framework";
import { istSprintPivotSport, type KraftLage } from "./kraftphase";
import { eigenesProfil } from "./sportProfil";
import { alterAus, kraftLageAus } from "./kraftKontext";
import { plyoRahmen } from "./plyometrie";
import { BLOCK_VERTEILT_ABSTAND_TAGE, HARTE_TAGE_ABSTAND_TAGE, HARTE_TAGE_MAX, mastersPruefKontext, mastersRahmen, vo2maxPflichtAus, vo2maxStand, type PlanZeileKurz } from "./masters";
import { betriebeneFamilien, faelltAus, hartBudget, normalisiereSkelett, wettkampfDaten } from "./skeleton";
import { ABSTAND_TAGE, HARTE_NEBENSPORT } from "./harteTage";
import { aufzeichnungsTage, bezugsMontag, imAufbau, minutenVonZeile, nenntEntlastung, vergangeneMinutenJeTag, wochenSchnitt, type UmfangEinheit, type UmfangKontext, type WegZurueck } from "./wochenumfang";
import { standDerWoche, type BestaetigteWoche } from "./bestaetigteWoche";
import { mergeDuplicateActivities, type LoggedActivity } from "./analyticsShaping";
import { sportName } from "./einheitBildDaten";
import { sportFamilie, type SportFamilie } from "./sportFamilie";
import { STARTWERTE } from "./startwerte";
import { titelDerSportart } from "./freieSportart";
import { immerGesperrt } from "./festeRegelnPruefung";
import { istMxAufzeichnung } from "./mx";
import { reizFenster } from "./intensitaet";
import { istBlockwoche, zyklusLage } from "./zyklus";
import { blockmodellAm, mitAusdauerkern, wirksameBlockOption } from "./grundmodell";
import { disziplinDerEinheit } from "./sportreihe";
import { shiftIsoDate, weekdayShortZurich, wochenMontag, zurichDayKey } from "./time";
import { kraftImWiedereinstieg, wiedereinstiegAus, type Wiedereinstieg } from "./wiedereinstieg";
import { fundamentKraftAnatomisch, fundamentSteuerungAus, type FundamentSteuerung } from "./fundament";
import {
  KRAFT_MIN_JE_WOCHE,
  wendeRegelnAn,
  type KraftSoll,
  type SollFuerWoche,
  type WochenAusnahme,
  type WochenSoll,
} from "./wochenvertrag";
import type { PruefKontext } from "./planSanity";
import { istFahrtagTitel, serieDerWoche, wirksameRennserien, type RennserieMarker } from "./rennserie";
import { familieDerHauptsportart, normalisiereBeschwerden, sperreAus } from "./beschwerden";
import { rueckwegNach } from "./beschwerdeRueckkehr";
import { lastJeSportart } from "./lastJeSportart";
import { vorgabeMinuten, wochenregelnAusMakroplan } from "./makroplan";
import { heuteGemachtAus } from "./heuteGemacht";
import type { Beschwerde, ErholungEintrag, FundamentEintrag, PerformanceSettings, TrainingSkeleton } from "@/db/schema";
import { zielbaenderAus } from "./zielBaender";
import { genannteMinuten, nurErhalten, startUmfang } from "./aufnahme";
import { sperreFuer } from "./aufnahmeSperre";
import { ohneZielwerteFuer, zweifelAnSchwelle, type MessEinheit } from "./messbar";
import { kontrollLage, type PulsEinheit } from "./kontrollwert";
import type { WiderspruchEinheit } from "./schwellenWiderspruch";
import { istPflichttermin } from "./pflichttermin";
import { durabilityFuer, familienDisziplinen, phaseAm, zweiterReizDerWoche, type FamilienWoche } from "./einheitenFamilien";
import { saisonLage } from "./saison";
import { doubleThresholdAus, steuerungAus } from "./steuergroessen";
import { erholtLangsam } from "./erholungsfaehigkeit";
import { arbeitszeitStand, STUFEN_SPORTARTEN } from "./arbeitszeit";
import { sichtbareSchwellen } from "./thresholds";
import { ausnahmeBis } from "./krankheitSperre";
import type { KrankheitsLage } from "./krankheit";

/** Wieviele Wochen ab dem Montag der laufenden Woche mit Ausnahmen belegt werden (Planfenster + Reserve). */
const AUSNAHME_WOCHEN = 4;

/** Was eine gemeldete Beschwerde am Wochenvertrag aufhebt — und warum (fuer den Auftrag an die Planung). */
/** `bis`: der letzte Tag der Ausnahme, wo er feststeht (Wiederaufbau nach einer Beschwerde). */
export type BeschwerdeAusnahme = { gilt: ReadonlyArray<"kraft" | "qualitaet">; grund: string; bis?: string };

/**
 * Eine gemeldete Beschwerde (lib/beschwerden.ts) hebt Teile des Wochenvertrags auf.
 *
 * Die Sperre ersetzt gesperrte Einheiten, aber der Vertrag verlangte weiter seine Zahl: in
 * einer Laufpause zwei bis drei Qualitaetsreize, und das Netz trug bei einem Bein, das schon
 * im Alltag schmerzt, eine Krafteinheit mit Beinarbeit ein (16.11.2026).
 *
 *   Qualitaet  entfaellt, solange die Hauptsportart gesperrt ist (Pause oder nur locker), ein
 *              Warnzeichen gilt oder ein Bein schon im Alltag schmerzt (`beine`). Ein Reiz in
 *              einer Ersatzsportart bleibt erlaubt, wo die Sperre ihn zulaesst; verlangt wird er nicht.
 *   Kraft      entfaellt nur bei einem Warnzeichen und bei `beine`. Sonst bleibt sie
 *              (Praevention, der Coach passt die Uebungen an), wie die Sperre sie stehen laesst.
 *
 * Eine Hauptsportart mit mehreren Ausdauersportarten (Triathlon, Fitness, MX) hat keine
 * Familie: dort hebt eine gesperrte Disziplin nichts auf, die Reize wandern in die anderen.
 * Ein blosser Test-Aufschub nach einem Abschluss (`testAb`) hebt nichts auf, und die Liste der
 * gesperrten Bausteine auch nicht: Kraft geht ohne Spruenge.
 */
export function beschwerdeAusnahme(roh: unknown, heute: string, hauptsport: string | null | undefined): BeschwerdeAusnahme | null {
  const sperre = sperreAus(normalisiereBeschwerden(roh), heute);
  const haupt = familieDerHauptsportart(hauptsport);
  const hauptGrund = haupt ? (sperre.familien.get(haupt) ?? null) : null;
  const gilt = new Set<"kraft" | "qualitaet">();
  const gruende: string[] = [];
  if (sperre.alle) {
    gilt.add("qualitaet").add("kraft");
    gruende.push(`Warnzeichen (${sperre.alle.ort})`);
  }
  if (sperre.beine) {
    gilt.add("qualitaet").add("kraft");
    gruende.push(`${sperre.beine.ort}: Pause, schon der Alltag schmerzt`);
  }
  if (hauptGrund) {
    gilt.add("qualitaet");
    // Dieselbe Beschwerde nennt der Grund nur einmal.
    if (hauptGrund.id !== sperre.beine?.id) {
      gruende.push(`${hauptGrund.ort}: Hauptsportart ${hauptGrund.stufe === "pause" ? "pausiert" : hauptGrund.danach ? (hauptGrund.abklaerung ? "ohne Intensität bis zur Abklärung" : "im Wiederaufbau") : "nur locker"}`);
    }
  }
  if (gilt.size === 0) return null;
  const bis = !sperre.alle && !sperre.beine && hauptGrund?.bis ? shiftIsoDate(hauptGrund.bis, -1) : undefined;
  return { gilt: (["kraft", "qualitaet"] as const).filter((x) => gilt.has(x)), grund: `Beschwerde — ${gruende.join("; ")}`, ...(bis ? { bis } : {}) };
}

/** Dauer der Erhaltungseinheit des Netzes (lib/wochenvertrag.ts kraftNetzInhalt) — fuer Tage mit vereinbarter Mindestdauer. */
const NETZ_EINHEIT_MIN = 30;

/** Mindestdauer, ab der eine aufgezeichnete Krafteinheit als Kraft zaehlt (kein Versehen, kein Dehnen). */
const KRAFT_MIN_DAUER = 10;

/**
 * Die Kraft-Untergrenze der Sportart — null, wo das Framework keinen Kraft-Slot erwartet.
 * Fuer alle ausser Fitness dieselbe Sportmenge wie der fruehere Check 7: eine je Woche.
 *
 * FITNESS hat eine eigene Zahl im Sportprofil (R-157, Entscheid Fynn 26.12.2026): zwei je Woche, in
 * jeder Phase. Bis dahin galt dort keine, mit der Begruendung «dort IST Kraft die Sportart» — und
 * genau dort plante das Modell eine Krafteinheit und zwei harte Laeufe, ohne dass jemand es merkte.
 */
export function kraftSollFuer(sport: Sport | null | undefined, phase: KraftLage["phase"] | null | undefined): KraftSoll | null {
  if (!sport) return null;
  const eigene = eigenesProfil(sport)?.bausteine.kraftJeWoche?.wert;
  if (eigene) return { min: eigene, ziel: eigene, grund: "Kraft ist die Sportart selbst (R-157)" };
  if (!(hatMaximalkraftSlot(sport) || istSprintPivotSport(sport) || sport === "mx")) return null;
  const erhalt = phase === "erhalt";
  return {
    min: KRAFT_MIN_JE_WOCHE,
    ziel: erhalt ? 1 : 2,
    grund: erhalt ? "Erhaltungsdosis in der Wettkampfphase (R-66)" : "Kraft-Slot (8.2, R-68)",
  };
}

/**
 * Die Ausnahmen der naechsten Wochen — aus Struktur, nicht aus einem Label.
 *
 * Was jede Ausnahme aufhebt, ist eine Entscheidung des Frameworks und steht
 * hier an EINER Stelle:
 *   - Deload, Taper, Wettkampf: das Qualitaetsfenster entfaellt (dort ist eine
 *     abweichende Besetzung die Absicht), die Kraft NICHT — R-66: "in der
 *     Wettkampfphase und im Taper wird der Kraft-Slot nie auf null gesetzt".
 *   - Die TESTWOCHE ist KEINE Ausnahme. Der Feldtest der Amateure und Einsteiger
 *     kommt alle vier bis fuenf Wochen und ersetzt EINE Einheit (lib/zyklus.ts
 *     testLage: "eingeschoben statt der regulaeren Einheit dieses Tages") — er
 *     ist selbst ein Qualitaetsreiz. Als Ausnahme haette er das Fenster jede
 *     fuenfte Woche abgeschaltet; genau diese Wochen ohne Pruefung nennt der
 *     Audit vom 10.11.2026 (F4). Bei Elite liegt der Test in der Entlastungswoche.
 *   - Trainingslager: beides. Die Woche hat eine eigene Struktur (+30-50 %).
 *   - Krankheit: beides, fuer die laufende Woche (R-07).
 *   - Wiedereinstieg: das Qualitaetsfenster entfaellt, bis die Intensitaet wieder
 *     dran ist (11.3: "erst nach 1-2 Wochen", lib/wiedereinstieg.ts); Kraft bleibt
 *     (sie IST Teil des Wiedereinstiegs).
 */
/**
 * Der Wiedereinstieg fuer den Wochenumfang (Abschnitt 11): ab der Woche der ersten Einheit
 * nach der Pause — in der Pause ab der Bezugswoche — hoechstens 60 % des Schnitts vor der
 * Pause, +10 % je Woche. Ohne Schnitt vor der Pause keine Grenze. `wegAb`: ab dieser Woche kommt der
 * Umfang nach einer Verletzung zurueck; eine Pause, die davor begann, gehoert zu ihr.
 */
function umfangImWiedereinstieg(w: Wiedereinstieg, bezug: string, schnittVor: (montag: string) => number | null, wegAb: string | undefined): UmfangKontext["wiedereinstieg"] {
  if (!w.seit || (w.lage !== "laeuft" && w.lage !== "pause")) return null;
  // laeuft: seit = erste Einheit danach, pauseTage = die Pause davor. pause: seit = letzte Einheit.
  const letzte = w.lage === "laeuft" ? shiftIsoDate(w.seit, -(w.pauseTage ?? 0)) : w.seit;
  const vorher = schnittVor(wochenMontag(letzte));
  if (vorher == null || vorher <= 0) return null;
  return { abMontag: w.lage === "laeuft" ? wochenMontag(w.seit) : bezug, vorher, ...(wegAb != null && letzte < wegAb ? { verletzt: true } : {}) };
}

/**
 * Der Weg zurueck nach einer Verletzung (lib/beschwerdeRueckkehr.ts rueckwegNach, R-162), gemessen am hoechsten
 * Schnitt vor einer der Beschwerden, die dazugehoeren. Der ganze Umfang beginnt damit in der ersten ganzen
 * Woche ohne offene Beschwerde, eine Sportart in der Woche, in der sie wieder erlaubt ist. Null, wenn vor
 * der Bezugswoche nichts mehr davon laeuft.
 */
function wegNachVerletzung(
  beschwerden: readonly Beschwerde[],
  familie: SportFamilie | null,
  a: { bezug: string; schnittVor: (montag: string) => number | null; entlastungAm: (montag: string) => boolean },
): WegZurueck | null {
  const weg = rueckwegNach(beschwerden, familie);
  if (!weg) return null;
  const abMontag = wochenMontag(familie == null ? shiftIsoDate(weg.ab, 6) : weg.ab);
  if (shiftIsoDate(abMontag, 7 * STARTWERTE.umfang.wegZurueckWochen) <= a.bezug) return null;
  const vorher = Math.max(0, ...weg.davor.map((tag) => a.schnittVor(wochenMontag(tag)) ?? 0));
  return vorher > 0 ? { abMontag, vorher, entlastungAm: a.entlastungAm } : null;
}

export function ausnahmenAus(a: {
  memberSince: Date | null | undefined;
  /** Das Level fuer den Zyklus (Entlastungswoche) — waehrend der Fundamentphase "einsteiger". */
  level: Level;
  /**
   * Das Level fuer den Taper — die Leistungsklasse des Profils, wie im Chat-Kontext
   * (lib/coach.ts). Die Fundamentphase steuert Zyklus, Test und Masters-Pflicht, nicht
   * den Taper: sonst saehe der Chat "Taper" und der Wochenvertrag die volle Qualitaet
   * (Pruefer-Befund 11.11.2026). Fehlt = `level`.
   */
  taperLevel?: Level;
  races: readonly Race[];
  heute: string;
  /** Ist er krank oder im Wiedereinstieg danach? (lib/krankheit.ts krankheitAus) */
  krank?: boolean;
  /** Letzter Tag ohne Intensitaet (lib/krankheitSperre.ts ausnahmeBis); null = kein Ende absehbar, fehlt = die 48 h. */
  krankBis?: string | null;
  /** Was eine gemeldete Beschwerde heute aufhebt (beschwerdeAusnahme unten). */
  beschwerde?: BeschwerdeAusnahme | null;
  /**
   * Letzter Tag OHNE Intensitaet im gerechneten Wiedereinstieg (lib/wiedereinstieg.ts
   * ohneIntensitaetBis). null = kein Wiedereinstieg oder die Intensitaet ist wieder dran.
   */
  wiedereinstiegBis?: string | null;
  /** Die Marker der MX-Rennserien (R-85, lib/rennserie.ts). */
  rennserien?: readonly RennserieMarker[];
}): WochenAusnahme[] {
  const out: WochenAusnahme[] = [];
  const ersterMontag = wochenMontag(a.heute);
  const lager = a.races.filter((r) => r.kind === "trainingslager");

  for (let i = 0; i < AUSNAHME_WOCHEN; i++) {
    const montag = shiftIsoDate(ersterMontag, i * 7);
    const sonntag = shiftIsoDate(montag, 6);
    // R-85: in einer MX-Rennserie ist der 3:1-Zyklus ausgesetzt — keine Entlastungswoche,
    // und die Woche hat ihre eigene Schablone (das Rennen ist der Spitzenreiz). Eine Woche
    // ohne eingetragenes Serienrennen ist trotzdem keine normale Aufbauwoche. Als Serienwoche
    // gilt, wer mindestens vier Tage in der Serie hat: die Woche vor einem Auftakt am Sonntag
    // ist Preseason, die nach dem letzten Rennen Uebergang — dort gilt der 3:1-Zyklus.
    const serie = serieDerWoche(a.rennserien ?? [], montag, sonntag);
    if (serie) out.push({ art: "rennserie", von: montag, bis: sonntag, grund: `MX-Rennserie (${serie.name})`, gilt: ["qualitaet"] });

    if (a.memberSince && !serie) {
      if (zyklusLage(a.memberSince, montag, a.level).testwoche) {
        out.push({ art: "deload", von: montag, bis: sonntag, grund: "Entlastungswoche (Zyklus)", gilt: ["qualitaet"] });
      }
    }

    // Taper: ein Tag der Woche liegt im Taper-Fenster des dringendsten Rennens.
    const taperLevel = a.taperLevel ?? a.level;
    for (let d = montag; d <= sonntag; d = shiftIsoDate(d, 1)) {
      const anker = taperAnkerRennen([...a.races], taperLevel, d);
      if (anker && istTaper(computeTaper(daysBetween(d, anker.date), anker.priority, taperLevel).phase)) {
        out.push({ art: "taper", von: montag, bis: sonntag, grund: `Taper vor ${anker.name}`, gilt: ["qualitaet"] });
        break;
      }
    }

    const rennen = a.races.find((r) => r.kind !== "trainingslager" && r.date >= montag && r.date <= sonntag);
    if (rennen) {
      const grund = istPflichttermin(rennen) ? `Woche mit Pflichttermin (${rennen.name})` : `Wettkampfwoche (${rennen.name})`;
      out.push({ art: "wettkampf", von: montag, bis: sonntag, grund, gilt: ["qualitaet"] });
    }

    const lagerWoche = lager.find((l) => l.date <= sonntag && (l.endDate ?? l.date) >= montag);
    if (lagerWoche) out.push({ art: "lager", von: montag, bis: sonntag, grund: `Trainingslager (${lagerWoche.name})`, gilt: ["kraft", "qualitaet"] });
    // Die Abklingwoche (18.2: "keine sofortige Rueckkehr zum alten Volumen") hat eine
    // eigene Besetzung — die Qualitaet entfaellt, die Kraft nicht.
    else if (lager.some((l) => (l.endDate ?? l.date) >= shiftIsoDate(montag, -7) && (l.endDate ?? l.date) < montag)) {
      out.push({ art: "lager", von: montag, bis: sonntag, grund: "Abklingwoche nach dem Trainingslager", gilt: ["qualitaet"] });
    }
  }

  if (a.krank) {
    // Bis zum Sonntag der Woche, in der er fruehestens wieder trainiert (48 h nach dem
    // letzten Symptomtag, 11.2). Vorher endete die Ausnahme am Sonntag der LAUFENDEN
    // Woche: wer am Freitag krank wurde, bekam fuer den Montag wieder eine Kraft
    // verlangt — und vom Netz eingetragen (Pruefer-Befund 11.11.2026).
    // Seit dem 23.12.2026 zaehlt der Wiedereinstieg mit (R-122): seine Wochen verlangen weder
    // Kraft noch Reize, sonst traegt das Netz ein, was die Sperre gerade herausnimmt.
    const letzter = a.krankBis === undefined ? shiftIsoDate(a.heute, 2) : (a.krankBis ?? shiftIsoDate(ersterMontag, AUSNAHME_WOCHEN * 7 - 1));
    out.push({ art: "krank", von: a.heute, bis: shiftIsoDate(wochenMontag(letzter), 6), grund: "Krankheit oder Wiedereinstieg danach", gilt: ["kraft", "qualitaet"] });
  }
  if (a.beschwerde && a.beschwerde.gilt.length > 0) {
    // So lange, wie der Vertrag vorausschaut: ob die Beschwerde dann noch gilt, weiss heute
    // niemand. Aendert sie sich, plant der Neuaufbau neu (lib/beschwerdenAblauf.ts), und der
    // Kontext rechnet die Ausnahme aus dem neuen Stand. Der Wiederaufbau hat ein Ende: seine
    // letzte Woche zaehlt noch ganz.
    const horizont = shiftIsoDate(ersterMontag, AUSNAHME_WOCHEN * 7 - 1);
    const ende = a.beschwerde.bis ? shiftIsoDate(wochenMontag(a.beschwerde.bis), 6) : horizont;
    out.push({ art: "beschwerde", von: a.heute, bis: ende < horizont ? ende : horizont, grund: a.beschwerde.grund, gilt: a.beschwerde.gilt });
  }
  if (a.wiedereinstiegBis && a.wiedereinstiegBis >= a.heute) {
    out.push({ art: "wiedereinstieg", von: a.heute, bis: a.wiedereinstiegBis, grund: "Wiedereinstieg nach der Trainingspause", gilt: ["qualitaet"] });
  }
  return out;
}

/**
 * MX als Hauptsportart ausserhalb einer Rennserie (Fynns Delta vom 14.11.2026, "Qualitaetsreize nach
 * Anzahl MX-Tage"): die Fahrtage zaehlen zuerst, harte Tage insgesamt hoechstens 3.
 *   2-3 Fahrtage  Rad und Lauf nur Grundlage — das Fenster ist die Zahl der Fahrtage.
 *   1 Fahrtag     dazu ein Qualitaetsreiz im Support (Schwelle und VO2max im Wechsel).
 *   0 Fahrtage    Bike-Pause, Winter, Verletzung: der Support uebernimmt den Katalog nach
 *                 Wochenstunden (lib/intensitaet.ts, wie bei Rad).
 * Ohne Rueckfrage entschieden: kein Masters-Deckel von zwei harten Tagen, wie ihn das Delta nennt —
 * Fynn hat am 24.10.2026 entschieden, dass R-83 fuer MX nicht gilt (die Fahrtage sind dort die
 * Qualitaetsreize). Einsteiger bekommen keinen zusaetzlichen Reiz zum einen Fahrtag.
 */
export function mxFensterFuer(a: { wochenstunden: number | null | undefined; level: Level }): (fahrtage: number) => { min: number; max: number } {
  const HART_MAX = 3;
  return (fahrtage) => {
    if (fahrtage >= 2) {
      const n = Math.min(fahrtage, HART_MAX);
      return { min: n, max: n };
    }
    if (fahrtage === 1) return a.level === "einsteiger" ? { min: 1, max: 1 } : { min: 2, max: 2 };
    const k = reizFenster(a.wochenstunden, a.level, hartBudget(false), { sport: "radsport" });
    return { min: k.min, max: Math.min(k.max, HART_MAX) };
  };
}

export type PruefKontextEingabe = {
  profile: {
    sport: Sport | null | undefined;
    level: Level;
    memberSince: Date | null | undefined;
    birthYear: number | null | undefined;
    weeklyGoalHours: number | null | undefined;
    trainingSkeleton?: unknown;
    /** Die Fundamentphase (lib/fundament.ts) — gespeichert im Profil. */
    fundament?: FundamentEintrag | null;
    /** Abschluss der Einrichtung — Beginn der Phase eines Einsteigers ohne Eintrag. */
    setupCompletedAt?: Date | null;
    /** Die Quellen-Reihenfolge des Athleten — fuer die Zusammenfuehrung beim Wochenumfang. */
    sourcePriority?: string[] | null;
    /**
     * Die gemeldeten Beschwerden, roh aus dem Profil (lib/beschwerden.ts). PFLICHT im Typ wie
     * krank: eine Stelle ohne sie verlangte in einer Laufpause die Qualitaetsreize, die die
     * Sperre gerade herausnimmt, und das Netz legte Kraft auf ein schmerzendes Bein.
     */
    beschwerden: unknown;
    /**
     * Das Phasen-Label des letzten Neuaufbaus und der Montag der Woche, die es meint
     * (athlete_profiles.plan_phase_woche). Nennt es eine Entlastung, pruefen /plan, das
     * Edit-Werkzeug, das Netz und der Chat diese Woche wie der Neuaufbau (lib/wochenumfang.ts).
     */
    planPhaseLabel?: string | null;
    planPhaseWoche?: string | null;
    /**
     * Die Leistungsschwellen (athlete_profiles.performance_settings): aus ihnen rechnet der Kontext
     * die Zielbaender (lib/zielBaender.ts), gegen die jede Vorgabe einer Einheit geprueft wird.
     * PFLICHT im Typ wie die Beschwerden: eine Stelle ohne sie pruefte keine Zahl.
     */
    performanceSettings: PerformanceSettings | null | undefined;
    /**
     * Jahre systematischen Trainings (lib/steuergroessen.ts): ueber 10 h gibt erst es mit sicherer
     * Steuerung den Double-Threshold-Tag frei. Fehlt das Feld (undefined), bleibt es beim Katalog
     * wie bisher; null heisst «nicht bekannt» und gibt ihn nicht frei.
     */
    trainingAgeYears?: number | null;
    /**
     * Die gelernte Erholungsfaehigkeit (lib/erholungsfaehigkeit.ts, von der Planpflege
     * gespeichert): langsam heisst dieselben Grenzen wie ab 45 — hoechstens 2 harte Tage,
     * 72 h Abstand. Fehlt oder zu alt = nicht bekannt.
     */
    erholung?: ErholungEintrag | null;
    /** Die Verfuegbarkeit je Fahrtag (lib/verfuegbarkeit.ts), wie gespeichert. */
    verfuegbarkeit?: unknown;
  };
  races: Race[];
  heute: string;
  /**
   * Die vergangenen Planzeilen (bis 21 Tage), wo der Aufrufer sie hat (/plan,
   * Neuaufbau, Netz). Der Chat laedt sie nicht: dort zaehlen die Aktivitaeten.
   */
  vergangen?: (PlanZeileKurz & {
    durationMin?: number | null;
    arbeitMin?: number | null;
    pinned?: boolean | null;
    slot?: string | null;
    startTime?: string | null;
    watchPlan?: { sport?: string | null } | null;
  })[];
  /** Die aufgezeichneten Einheiten — aus ihnen kommen die erledigten Krafttage. */
  aktivitaeten: UmfangEinheit[];
  /**
   * Die Krankheitslage von heute (lib/krankheit.ts, samt Wiedereinstieg), null = nicht ladbar.
   * PFLICHT im Typ, wie terminTage: /plan liess
   * beides weg, Neuaufbau und der damalige Nachtlauf gaben es mit — die Seite zeigte "keine Kraft
   * in dieser Woche", waehrend das Netz wegen der Krankheit bewusst nichts eintrug.
   * Ein Soll, das an einer Stelle gerechnet wird, braucht ueberall dieselben Eingaben.
   */
  krankheit: KrankheitsLage | null;
  /** Nur fuer Tests: krank ohne gerechnete Lage. Im Betrieb entscheidet `krankheit`. */
  krank?: boolean;
  /**
   * Nur fuer Tests: der letzte Tag ohne Intensitaet. Im Betrieb rechnet ihn der
   * Kontext selbst aus den Aktivitaeten (lib/wiedereinstieg.ts) — damit /plan,
   * Neuaufbau, Netz und Chat denselben Stand haben.
   */
  wiedereinstiegBis?: string | null;
  /**
   * Tage mit einem Termin mit anderen Menschen (Verabredung, Runclub-Lauf —
   * lib/partnerRepo.ts ladeGemeinsameTermine). Die Einheit dort gehoert zum Termin:
   * das Netz ersetzt sie nicht und legt keine Kraft daneben. PFLICHT (siehe krank).
   */
  terminTage: readonly string[];
  /**
   * Die Marker der MX-Rennserien (R-85, lib/rennserie.ts; getRennserien). PFLICHT wie
   * krank und terminTage: in der Serie ist der 3:1-Zyklus ausgesetzt, und eine Stelle
   * ohne sie verlangte die Entlastungswoche, die Planung und Kontext nicht vorsehen.
   */
  rennserien: readonly RennserieMarker[];
  /**
   * Die Wochen, die er nach der Rueckfrage mit mehr Minuten wollte (lib/planProtokoll.ts
   * ladeBestaetigteWochen). PFLICHT wie terminTage: eine Stelle ohne sie kuerzte, wozu er Ja sagte.
   * Ohne `vergangen` prueft niemand den Umfang, dann genuegt eine leere Liste.
   */
  bestaetigteWochen: readonly BestaetigteWoche[];
  /** Hat der Aufrufer die Kraftlage schon gerechnet (buildAthleteContext)? Sonst wird sie hier gerechnet. */
  kraftLage?: KraftLage;
  alter?: number | null;
};

export type PruefKontextErgebnis = {
  kontext: PruefKontext;
  /** Das Soll je Woche, fuer die Bilanz-Zeile und das Netz (lib/wochenvertragNetz.ts). */
  soll: SollFuerWoche;
  ausnahmen: WochenAusnahme[];
  /** Begruendet dieser Tag, dass ein vereinbartes Paar nur eine Einheit traegt (Taper, Deload, Lager)? */
  wenigerBegruendetAm: (datum: string) => boolean;
  /** Der gerechnete Wiedereinstieg (lib/wiedereinstieg.ts) — fuer Aufrufer, die ihn brauchen, ohne ihn ein zweites Mal zu rechnen. */
  wiedereinstieg: Wiedereinstieg;
  /** Was eine laufende Fundamentphase fuer die Planung bedeutet (lib/fundament.ts). */
  fundament: FundamentSteuerung;
};

/**
 * Jede reale Einheit einmal (lib/analyticsShaping.ts) — die Aufrufer geben teils rohe
 * Zeilen (Garmin und Strava), teils schon zusammengefuehrte. Nur, wenn jede Zeile eine
 * Kennung und eine Quelle traegt: ohne sie liefe die Zusammenfuehrung ins Leere.
 */
function zusammengefuehrt(aktivitaeten: PruefKontextEingabe["aktivitaeten"], reihenfolge: string[] | null | undefined): UmfangEinheit[] {
  const vollstaendig = aktivitaeten.every((e) => typeof (e as Partial<LoggedActivity>).id === "string" && typeof (e as Partial<LoggedActivity>).source === "string");
  if (!vollstaendig) return [...aktivitaeten];
  return mergeDuplicateActivities(aktivitaeten as unknown as (LoggedActivity & UmfangEinheit)[], reihenfolge ?? undefined);
}

/** Fahrtage, die nicht im Plan stehen muessen: aufgezeichnetes Motocross der letzten sieben Tage und MX-Rennen. */
export function fahrtageAusserPlan(
  aktivitaeten: readonly { date: string; durationMin: number; type: string; title?: string | null }[],
  races: readonly { date: string; sport?: string | null; kind?: string | null }[],
  heute: string,
): Set<string> {
  return new Set([
    ...aktivitaeten
      .filter((e) => e.date <= heute && e.date >= shiftIsoDate(heute, -7) && e.durationMin >= KRAFT_MIN_DAUER && istMxAufzeichnung(e.type, e.title))
      .map((e) => e.date),
    ...races.filter((r) => (r.kind ?? "wettkampf") === "wettkampf" && r.sport === "mx").map((r) => r.date),
  ]);
}

export function baueWochenKontext(a: PruefKontextEingabe): PruefKontextErgebnis {
  const { profile, races, heute } = a;
  // ── DIE FUNDAMENTPHASE (lib/fundament.ts, R-86) ─────────────────────────
  //
  // Waehrend sie laeuft, gelten Zyklus, Test und Masters-Pflicht wie fuer einen
  // Einsteiger (kein Blockzyklus, lineare Steigerung, kein VO2max-Pflichtreiz), beim
  // Wiedereinstieg dazu genau eine Schwelleneinheit je Woche. Dieselbe Funktion lesen
  // Neuaufbau, Netz, /plan und Chat — die Leistungsklasse bleibt das Level des
  // Profils (ein Wiedereinsteiger ist Amateur).
  const fundament = fundamentSteuerungAus({
    eintrag: profile.fundament ?? null,
    level: profile.level,
    setupAm: profile.setupCompletedAt ? zurichDayKey(profile.setupCompletedAt) : null,
    heute,
  });
  const level = fundament.zyklusLevel;
  const skelett: TrainingSkeleton | null = normalisiereSkelett(profile.trainingSkeleton);
  // Die vereinbarte Blockphase von Rad/MTB (lib/grundmodell.ts): in ihren Wochen gelten
  // Blockwoche, Zyklus-Budget und die Ausnahme beim Abstand wie bei Hyrox.
  // Gilt nur mit Rad/MTB als Hauptsportart und nie, solange der Zyklus wie fuer Einsteiger zaehlt.
  const blockOption = wirksameBlockOption(skelett?.wochenregeln, heute, { sport: profile.sport, level });
  const alter = a.alter ?? alterAus(profile.birthYear);
  // Der Wiedereinstieg, gerechnet aus den Trainingstagen: er macht die ersten zwei
  // Wochen zur Ausnahme fuers Qualitaetsfenster und die ersten drei zur anatomischen
  // Anpassung der Kraft. Kein Aufrufer gibt ihn vor.
  const wieder = wiedereinstiegAus(
    a.aktivitaeten.map((e) => e.date),
    heute,
    profile.fundament?.ohnePauseBis ?? null,
  );
  const lage =
    a.kraftLage ??
    kraftLageAus({
      // Die Kraft richtet sich nach der Leistungsklasse; die ersten Wochen eines langen
      // Wiedereinstiegs sind wie beim kurzen die anatomische Anpassung (leichte Lasten).
      level: profile.level,
      memberSince: profile.memberSince,
      races,
      today: heute,
      wiedereinstieg: kraftImWiedereinstieg(wieder) || fundamentKraftAnatomisch(fundament, heute),
    });
  const sport = profile.sport ?? null;
  // R-85 gilt nur fuer MX (lib/rennserie.ts wirksameRennserien). Zur Laufzeit nachsichtig
  // (Tests ohne TypeScript), im Typ Pflicht.
  const serien = wirksameRennserien(sport, a.rennserien);
  const rahmen = mastersRahmen({ alter, sport, level, wochenstunden: profile.weeklyGoalHours, blockOption });
  // Die gelernte Erholungsfaehigkeit (lib/erholungsfaehigkeit.ts): wer langsam erholt, bekommt
  // dieselben Grenzen wie ab 45 — hoechstens 2 harte Tage je Woche und 72 h Abstand.
  const langsam = erholtLangsam(profile.erholung, heute, sport);
  // Der Double-Threshold-Tag (lib/steuergroessen.ts): nur, wenn der Aufrufer das Trainingsalter
  // mitgibt — ohne das Feld bleibt der Katalog wie bisher.
  const doubleThreshold =
    profile.trainingAgeYears === undefined
      ? undefined
      : doubleThresholdAus({ trainingAgeYears: profile.trainingAgeYears, wochenstunden: profile.weeklyGoalHours, steuerung: steuerungAus(profile.performanceSettings) }).frei;
  // VO2max-Erhalt und Entwicklungsblock: Masters ueber ihren Rahmen, alle anderen mit Ausdauerkern
  // seit dem 16.11.2026 (lib/masters.ts vo2maxPflichtAus). Nie in der Fundamentphase.
  const vo2maxPflicht = (rahmen ? rahmen.vo2maxPflicht : vo2maxPflichtAus({ sport, level })) && !fundament.ohneUeberSchwelle;
  const krankBis = a.krankheit ? ausnahmeBis(a.krankheit, heute) : undefined;
  const ausnahmen = ausnahmenAus({
    memberSince: profile.memberSince,
    level,
    taperLevel: profile.level,
    races,
    heute,
    krank: a.krankheit ? krankBis !== undefined : a.krank === true,
    krankBis,
    beschwerde: beschwerdeAusnahme(profile.beschwerden, heute, sport),
    // Der kurze und der lange Wiedereinstieg: es gilt das Strengere, also der spaetere Tag.
    wiedereinstiegBis:
      a.wiedereinstiegBis !== undefined
        ? a.wiedereinstiegBis
        : [wieder.ohneIntensitaetBis, fundament.ohneIntensitaetBis].filter((d): d is string => d != null).sort().at(-1) ?? null,
    rennserien: serien,
  });
  const kraft = kraftSollFuer(sport, lage.phase);

  // Der lange Lauf je Woche (Entscheid vom 17.11.2026): fuer Laufsport und Triathlon, nicht in der
  // Fundamentphase (dort gelten ihre Regeln). Die Schwelle kommt aus den aufgezeichneten Laeufen.
  const langerLauf = fundament.laeuft ? null : langerLaufSoll(sport, zusammengefuehrt(a.aktivitaeten, profile.sourcePriority), heute);

  // Was eine feste Regel an jedem Tag sperrt, der in dieser Woche noch kommt, verlangt der Vertrag
  // nicht. Vorher stand «Rad mindestens 1» neben «bis 10. Januar kein Rad», und jede der
  // beiden Pruefungen schickte die Planung zur anderen.
  const regeln = skelett?.festeRegeln ?? [];
  // Endet die Sperre am Samstag, bleibt der Sonntag, und der ist oft sein Ruhetag oder der Tag des langen
  // Laufs. Dort verlangt es auch niemand. Ein Zeitfenster («Rad nur am Wochenende») ist keine Sperre: so hat er es gewollt.
  const sperren = regeln.filter((r) => r.art === "fenster" && r.wann.length === 0);
  const hatPlatz = (d: string, familie?: string) =>
    !(skelett?.eintraege ?? []).some((e) => {
      if (e.tag !== weekdayShortZurich(d)) return false;
      if (e.rolle === "ruhe" || e.rolle === "fix") return true;
      return familie != null && e.anker === true && ![...betriebeneFamilien([e.sport ?? sport ?? ""])].some((f) => f === familie);
    });
  const ohneGesperrtes = (s: WochenSoll, montag: string, sonntag: string): WochenSoll => {
    if (regeln.length === 0) return s;
    const tage = Array.from({ length: 7 }, (_, i) => shiftIsoDate(montag, i)).filter((d) => d >= heute);
    const ruht = (title: string, sessionTyp: string, durationMin?: number, familie?: string) => {
      const probe = { title, detail: "", sessionTyp, durationMin };
      return immerGesperrt(probe, tage, regeln) ?? immerGesperrt(probe, tage.filter((d) => hatPlatz(d, familie)), sperren);
    };
    const ausnahme = (gilt: "kraft" | "qualitaet", grund: string | null) => (grund ? [{ art: "regel" as const, von: montag, bis: sonntag, grund, gilt: [gilt] }] : []);
    const lauf = s.langerLauf ? ruht("Langer Lauf", "z1z2", s.langerLauf.abMin) : null;
    return {
      ...s,
      ausnahmen: [...s.ausnahmen, ...ausnahme("kraft", s.kraft && ruht("Kraft (Erhaltung)", "kraft")), ...ausnahme("qualitaet", s.qualitaet && ruht("Harte Einheit", "hit"))],
      ...(s.sportarten
        ? {
            sportarten: s.sportarten.map((x) => {
              const grund = ruht(titelDerSportart(x.familie, x.name), "z1z2", undefined, x.familie);
              return grund ? { ...x, ruht: grund } : x;
            }),
          }
        : {}),
      ...(s.langerLauf && lauf ? { langerLauf: { ...s.langerLauf, ruht: lauf } } : {}),
    };
  };
  const sollNachRegeln = (montag: string, sonntag: string): WochenSoll => {
    // Vor dem Beitritt gibt es nichts zu verlangen.
    const vorBeitritt = profile.memberSince != null && sonntag < profile.memberSince.toISOString().slice(0, 10);
    const basis: WochenSoll = {
      kraft: vorBeitritt ? null : kraft,
      qualitaet:
        // Wiedereinstieg nach langer Pause: GENAU eine Schwelleneinheit je Woche (11.4) —
        // nicht weniger (sonst endet die Phase nie: Kriterium 3), nicht mehr.
        fundament.schwelleJeWoche != null
          ? { min: fundament.schwelleJeWoche, max: fundament.schwelleJeWoche }
          : profile.memberSince
            ? reizFenster(profile.weeklyGoalHours, level, hartBudget(istBlockwoche(profile.memberSince, montag, level, sport, blockOption)), {
                // R-83, 1.3 Punkt 2: "Ceiling 1-2/Woche" gilt ausserhalb der Blockwoche. Das
                // Zyklus-Budget (1 je LIT-Woche) ist KEIN Gegenargument — fuer einen Masters-
                // Athleten sind zwei harte Tage mit 72 h Abstand ausdruecklich erlaubt.
                hartTageMax: rahmen || langsam ? HARTE_TAGE_MAX : undefined,
                sport,
                // In einer Woche der Blockphase gilt das Zyklus-Budget, nicht der Katalog.
                blockmodell: blockmodellAm(sport, montag, blockOption),
                // Ueber 10 h: der vierte Reiz nur als Double-Threshold-Tag (lib/steuergroessen.ts).
                doubleThreshold,
              })
            : null,
      ausnahmen: ausnahmen.filter((x) => x.von <= sonntag && x.bis >= montag),
    };
    // Der lange Lauf (lib/langerLauf.ts) haengt nicht an einer Wochenregel — er steht neben ihnen.
    // Nennt der Makroplan fuer diese Woche eine Zahl je Art, geht sie der allgemeinen Wochenzahl vor.
    const wochenzahlen = [...(skelett?.wochenregeln ?? []), ...wochenregelnAusMakroplan(skelett?.makroplan, montag)];
    const mitRegeln = { ...wendeRegelnAn(basis, wochenzahlen, montag, sonntag), ...(langerLauf ? { langerLauf } : {}) };
    // Der VO2max-Entwicklungsblock gilt, wo der VO2max-Erhalt gilt (vo2maxPflicht unten): fuer
    // Masters mit VO2max-Pflicht und seit dem 16.11.2026 fuer alle mit Ausdauerkern — nicht fuer
    // Einsteiger und nicht waehrend der Fundamentphase (dort zaehlt `level` als Einsteiger, und der
    // Wiedereinstieg kennt nichts ueber der Schwelle). Eine gespeicherte Regel ohne diese Lage ruht.
    return vo2maxPflicht ? mitRegeln : { ...mitRegeln, vo2max: null };
  };
  const soll: SollFuerWoche = (montag, sonntag) => ohneGesperrtes(sollNachRegeln(montag, sonntag), montag, sonntag);

  // Ein Tag, den das Skelett fuer Ruhe oder einen festen Termin vorsieht, nimmt keine Kraft auf.
  const gesperrteWochentage = new Set<string>();
  for (const e of skelett?.eintraege ?? []) if (e.rolle === "ruhe" || e.rolle === "fix") gesperrteWochentage.add(e.tag);
  // Ebenso ein Tag mit vereinbarter Mindestdauer ueber der Erhaltungseinheit ("Samstag
  // immer 60 Min"): 30 Min Kraft an Stelle der Einheit braeche die Abmachung.
  for (const x of skelett?.ausschluesse ?? []) if (x.was === "kuerzer" && (x.minuten ?? 0) > NETZ_EINHEIT_MIN) gesperrteWochentage.add(x.tag);
  // Wettkampftage, Tage mit einem gemeinsamen Termin — und der TAG VOR einem Wettkampf.
  // Wettkaempfe stehen in `races`, nicht als Planzeile vom Typ "wettkampf": die Regel
  // "nie am Tag vor HIT oder Wettkampf" sah sie deshalb nicht, und das Netz haette den
  // Shakeout am Freitag vor dem Rennen durch Kraft ersetzt (Pruefer-Befund 11.11.2026).
  // Ein Pflichttermin von Dritten (lib/pflichttermin.ts) zaehlt hier wie ein Wettkampftag: harter
  // Tag beim Abstand, kein Kraft-Netz am Tag davor, Erholung danach.
  const pflichttermine = races.filter(istPflichttermin).map((r) => ({ date: r.date, name: r.name }));
  const renntage = [...wettkampfDaten(races), ...pflichttermine.map((t) => t.date)];
  // Zur Laufzeit nachsichtig (ein Aufrufer ohne TypeScript darf den Kontext nicht
  // kippen), im Typ Pflicht.
  const gesperrteTage = new Set<string>([...renntage, ...renntage.map((d) => shiftIsoDate(d, -1)), ...(a.terminTage ?? [])]);
  // Ein Anker des Skeletts (R-61) wird nie gestrichen — auch nicht fuer die Kraft.
  const ankerTage = new Set((skelett?.eintraege ?? []).filter((e) => e.anker).map((e) => e.tag as string));

  const kraftErledigt = new Set(
    a.aktivitaeten
      .filter((e) => e.durationMin >= KRAFT_MIN_DAUER && disziplinDerEinheit({ type: e.type, title: e.title }) === "kraft")
      .map((e) => e.date),
  );

  // Die Sportart jeder aufgezeichneten Einheit — fuer vereinbarte Sportarten vor heute (Wochenregel "sport").
  const sportErledigt = a.aktivitaeten
    .filter((e) => e.durationMin >= KRAFT_MIN_DAUER)
    // `was` in Worten: die Uhr schreibt "indoor_rowing", abgemacht ist «Rudern» (lib/freieSportart.ts).
    .map((e) => ({ date: e.date, familie: disziplinDerEinheit({ type: e.type, title: e.title }), was: `${e.title ?? ""} ${e.type} ${sportName(e.type)}`, durationMin: e.durationMin }));

  const aktuelleWoche = { von: wochenMontag(heute), bis: shiftIsoDate(wochenMontag(heute), 6) };
  const reihenfolge: WochenAusnahme["art"][] = ["krank", "beschwerde", "lager", "rennserie", "taper", "wettkampf", "deload", "wiedereinstieg", "regel"];
  const gerade = ausnahmen
    .filter((x) => x.gilt.includes("qualitaet") && x.von <= aktuelleWoche.bis && x.bis >= aktuelleWoche.von)
    .sort((x, y) => reihenfolge.indexOf(x.art) - reihenfolge.indexOf(y.art))[0];
  // Im Taper, Deload, Lager oder in der Rennserie (Frische vor Umfang, R-85) ist ein
  // fehlendes Paar die Absicht, kein Vergessen — je TAG gefragt, denn ein Plan ueber zwei
  // bis drei Wochen hat mehrere Lagen. Frueher entschied das Phasen-Label des Vorschlags
  // selbst: das Modell konnte sich so freisprechen.
  const wenigerBegruendetAm = (datum: string) =>
    ausnahmen.some((x) => ["deload", "taper", "lager", "rennserie"].includes(x.art) && x.von <= datum && x.bis >= datum);

  // ── DER ABSTAND HARTER TAGE (lib/harteTage.ts) ──────────────────────────
  //
  // 48 Stunden, ab 45 Jahren 72 (R-83). In der Blockwoche stehen harte Tage
  // absichtlich dicht; dort gilt nur fuer Masters mit reduziertem Block der
  // verteilte Abstand. Lager und Rennserie haben ihre eigene Struktur.
  // Ein FREIWILLIGER Termin zaehlt nur, wenn er im Plan steht — dann ueber seine Zeile
  // (lib/harteTage.ts, Titel -> Fussball). Ueber den Wochentag des Skeletts machte er
  // sonst jede Woche einen harten Tag, auch eine ohne Matchli.
  const fixEintraege = (skelett?.eintraege ?? []).filter(
    (e) => e.rolle === "fix" && !e.freiwillig && HARTE_NEBENSPORT.has(sportFamilie(e.sport, e.hinweis) ?? ""),
  );
  const sportHart = (e: { type: string; title?: string | null }) => HARTE_NEBENSPORT.has(sportFamilie(e.type, e.title) ?? "") || istMxAufzeichnung(e.type, e.title);
  const abstand: PruefKontext["abstand"] = {
    pflichttage: new Set(pflichttermine.map((t) => t.date)),
    mindestTage: rahmen || langsam ? HARTE_TAGE_ABSTAND_TAGE : ABSTAND_TAGE,
    blockwocheAm: (d) => profile.memberSince != null && istBlockwoche(profile.memberSince, wochenMontag(d), level, sport, blockOption),
    blockMindestTage: rahmen?.blockReduziert ? BLOCK_VERTEILT_ABSTAND_TAGE : null,
    // Die TAGE des Lagers, nicht seine Kalenderwochen und nicht die Abklingwoche danach
    // (beides fuehrt die Ausnahmen-Liste als "lager"): dort gilt der Abstand wie immer.
    ausgenommenAm: (d) =>
      a.races.some((r) => r.kind === "trainingslager" && r.date <= d && (r.endDate ?? r.date) >= d) ||
      ausnahmen.some((x) => x.art === "rennserie" && x.von <= d && x.bis >= d),
    // Der feste Termin einer intensiven Nebensportart (Match, Vereinstraining, Fahrtag),
    // ausser er faellt an diesem Datum aus.
    harterFixTag: (d) => fixEintraege.some((e) => e.tag === weekdayShortZurich(d) && !faelltAus(skelett, d, e)),
    // Was in den letzten Tagen aufgezeichnet wurde und hart war, ohne im Plan zu stehen.
    aufgezeichnetHart: new Set(
      a.aktivitaeten.filter((e) => e.date < heute && e.date >= shiftIsoDate(heute, -7) && e.durationMin >= KRAFT_MIN_DAUER && sportHart(e)).map((e) => e.date),
    ),
  };

  // ── SCHWERE BEINKRAFT UND DIE HARTE EINHEIT (lib/kraftAbstand.ts) ────────
  //
  // Wo Kraft der Sport selbst ist (Fitness, Hyrox), gehoert die Verteilung der Hebetage
  // dem Athleten: dort gilt nur "nie in den 24 h vor einem Reiz". Eine Krafteinheit an
  // einem Tag mit festem Termin ist meist der Termin selbst (Crossfit am Samstag) und
  // weicht nie von selbst.
  // Ein FREIWILLIGER Termin ist es nur, wenn er im Plan steht — dann als eigene fix-Zeile.
  // Steht er diese Woche nicht drin, ist die Kraft an seinem Wochentag die eigene Einheit
  // der Planung und darf wie jede andere leichter werden (abgestimmt mit der Delta-Sitzung).
  const alleFix = (skelett?.eintraege ?? []).filter((e) => e.rolle === "fix" && !e.freiwillig);
  const kraftAbstand: PruefKontext["kraftAbstand"] = {
    ohneHaeufigkeit: sport === "fitness" || sport === "hyrox",
    fixTag: (d) => alleFix.some((e) => e.tag === weekdayShortZurich(d) && !faelltAus(skelett, d, e)),
    // Der feste MX-Tag schuetzt eine Krafteinheit daneben nicht: er ist der Grund, warum sie weicht.
    fixTagOhneMx: (d) =>
      alleFix.some((e) => e.tag === weekdayShortZurich(d) && !faelltAus(skelett, d, e) && sportFamilie(e.sport, e.hinweis) !== "mx" && !istFahrtagTitel(e.hinweis ?? "")),
    // Gefahren ist gefahren, auch wenn es nicht im Plan stand (auch heute) — und ein MX-Rennen ist ein Fahrtag.
    fahrtage: fahrtageAusserPlan(a.aktivitaeten, races, heute),
  };

  // ── DER WOCHENUMFANG AUS DEM IST (lib/wochenumfang.ts) ──────────────────
  //
  // Nur mit den vergangenen Planzeilen: ein fester Termin ohne Aufzeichnung zaehlt
  // mit seiner geplanten Dauer, und ohne sie laege der Schnitt bei jedem Athleten mit
  // Vereinstraining zu tief. Der Chat laedt sie nicht und prueft den Umfang deshalb
  // nicht; das Edit-Werkzeug, /plan, Neuaufbau und Netz schon.
  const krankAm = (tag: string) => (a.krankheit?.krankZeiten ?? []).some((z) => z.von <= tag && z.bis >= tag);
  const umfang: PruefKontext["umfang"] =
    a.vergangen === undefined
      ? null
      : (() => {
          const einheiten = zusammengefuehrt(a.aktivitaeten, profile.sourcePriority);
          const proTag = vergangeneMinutenJeTag(einheiten, a.vergangen ?? [], heute);
          const aufgezeichnet = aufzeichnungsTage(einheiten);
          const lagerWoche = (montag: string) => races.some((r) => r.kind === "trainingslager" && r.date <= shiftIsoDate(montag, 6) && (r.endDate ?? r.date) >= montag);
          // Eine Woche im Trainingslager und eine Entlastungswoche des Zyklus sind nicht, was der
          // Athlet sonst verkraftet: sie zaehlen nicht zum Schnitt. Mit der Entlastungswoche darin
          // laege jede dritte Aufbauwoche des 3:1 ueber der Grenze (Pruefer-Befund 16.11.2026).
          const zyklusEntlastung = (montag: string) =>
            profile.memberSince != null && serieDerWoche(serien, montag, shiftIsoDate(montag, 6)) == null && zyklusLage(profile.memberSince, montag, level).testwoche;
          const ausserhalb = (montag: string) => lagerWoche(montag) || zyklusEntlastung(montag);
          // Eine Krankheitswoche ist keine normale, und danach kommt der Umfang in Stufen zurueck (Fynn 28.12.2026).
          const ohnePauseBis = profile.fundament?.ohnePauseBis ?? null;
          const ausDaten = (montag: string) => wochenSchnitt(proTag, montag, { ausserhalb, aufgezeichnet, krank: krankAm, ohnePauseBis });
          const rueckkehr = a.krankheit?.rueckkehr ?? [];
          // Ein neues Konto ohne Aufzeichnungen beginnt mit dem Umfang, den er nennt, sonst am unteren
          // Ende seiner Stufe (lib/aufnahme.ts). Darauf gilt dieselbe Rampe wie fuer alle.
          const start = startUmfang(profile);
          const schnittVor = (montag: string) => {
            const s = ausDaten(montag);
            return s.minuten == null && start ? { ...s, minuten: start.minuten, quelle: start.quelle } : s;
          };
          const bezug = bezugsMontag(heute);
          const ausgenommenAm = (montag: string) =>
            lagerWoche(montag) || ausnahmen.some((x) => (x.art === "rennserie" || x.art === "krank") && x.von <= shiftIsoDate(montag, 6) && x.bis >= montag);
          const entlastungAm = (montag: string) => ausnahmen.some((x) => x.art === "deload" && x.von <= montag && x.bis >= montag);
          const beschwerden = normalisiereBeschwerden(profile.beschwerden);
          const nachVerletzung = wegNachVerletzung(beschwerden, null, { bezug, schnittVor: (m) => ausDaten(m).minuten, entlastungAm });
          // Im Aufbau nach einer Krankheit hebt auch sein Ja die Stufe nicht auf.
          const bestaetigteWoche = (montag: string) =>
            imAufbau(montag, rueckkehr).length > 0 ? null : ((a.bestaetigteWochen ?? []).find((w) => w.montag === montag) ?? null);
          return {
            schnitt: schnittVor(bezug),
            schnittVor,
            vergangenProTag: proTag,
            bestaetigt: (montag: string) => {
              const w = bestaetigteWoche(montag);
              return w ? standDerWoche(w, w.minuten, proTag, heute, minutenVonZeile) : null;
            },
            entlastungAm,
            ausgenommenAm,
            rueckkehr,
            nachVerletzung,
            // Laufen und Fussball je fuer sich: nie mit Radstunden verrechnet (lib/lastJeSportart.ts).
            jeSportart: lastJeSportart({
              einheiten,
              vergangen: a.vergangen ?? [],
              heute,
              hauptsport: sport ?? null,
              ausserhalb,
              krank: krankAm,
              ohnePauseBis,
              rueckkehr,
              genannt: (familie) => genannteMinuten(profile, familie),
              bestaetigteWoche,
              ausgenommenAm: (montag) => ausgenommenAm(montag) && imAufbau(montag, rueckkehr).length === 0,
              nachVerletzung: (familie, vorWoche) => wegNachVerletzung(beschwerden, familie, { bezug, schnittVor: vorWoche, entlastungAm }),
            }),
            // Das Wochenziel ist die Zielgroesse: die Rampe endet dort. Ohne ein Ziel haelt ein neues
            // Konto die Form: die Rampe endet, wo er steht, nach einer Verletzung, wo er davor stand.
            wochenzielMin: nurErhalten(profile, races.length > 0) ? Math.max(schnittVor(bezug).minuten ?? 0, nachVerletzung?.vorher ?? 0) || null : profile.weeklyGoalHours != null && profile.weeklyGoalHours > 0 ? Math.round(profile.weeklyGoalHours * 60) : null,
            wiedereinstieg: umfangImWiedereinstieg(wieder, bezug, (m) => ausDaten(m).minuten, nachVerletzung?.abMontag),
            // Die Woche, die der gespeicherte Plan selbst Entlastung nennt — vorher pruefte
            // das nur der Neuaufbau an seinem eigenen Vorschlag (Pruefer-Befund zu Etappe 2).
            benanntEntlastung: nenntEntlastung(profile.planPhaseLabel) && profile.planPhaseWoche ? profile.planPhaseWoche : null,
            vorgabeMin: (montag: string) => vorgabeMinuten(skelett?.makroplan, montag),
          };
        })();

  const vergangen = a.vergangen ?? [];
  // Die Arbeitszeit je Reizart (lib/arbeitszeit.ts): aus den vergangenen Planzeilen, nur mit
  // Ausdauerkern, nicht fuer Einsteiger und nicht in der Fundamentphase (dort gilt ihr Auftrag).
  // Die Ausnahmen-Liste beginnt mit der laufenden Woche; fuer vergangene Wochen zaehlen die
  // Entlastungswoche des Zyklus und eine Wettkampfwoche.
  const qualitaetAusgenommen = (montag: string): boolean => {
    const sonntag = shiftIsoDate(montag, 6);
    if (profile.memberSince && zyklusLage(profile.memberSince, montag, level).testwoche) return true;
    if (a.races.some((r) => r.kind !== "trainingslager" && r.date >= montag && r.date <= sonntag)) return true;
    return soll(montag, sonntag).ausnahmen.some((x) => x.gilt.includes("qualitaet"));
  };
  // Nach einer Krankheits- oder Ausfallwoche geht es bei den harten Einheiten eine Stufe zurueck (Fynn 28.12.2026).
  const ausfallAm = (montag: string) => umfang?.schnitt.wochen.some((w) => w.montag === montag && (w.grund === "krank" || w.grund === "ausfall")) === true;
  const arbeitszeit =
    a.vergangen && mitAusdauerkern(sport) && level !== "einsteiger" && !fundament.laeuft
      ? { stand: arbeitszeitStand(a.vergangen, heute, qualitaetAusgenommen, ausfallAm), stufen: STUFEN_SPORTARTEN.has(sport ?? ""), ausnahmeAm: qualitaetAusgenommen }
      : null;
  // ── DIE EINHEITENFAMILIEN (lib/einheitenFamilien.ts) ─────────────────────
  //
  // Nur Laufen und Rad. Die Saisonphase entscheidet, wann der Reiz neben der Schwelle zwischen
  // VO2max und Wettkampfspezifischem wechselt; die Woche entscheidet, ob die lange Einheit ihren
  // Block traegt. Ohne Intensitaet (krank, gesperrte Hauptsportart, die ersten zwei Wochen des
  // Wiedereinstiegs) entfallen auch die Steigerungen; Entlastung, Taper und Test lassen sie stehen.
  const familienDisz = familienDisziplinen(sport);
  const familien: PruefKontext["familien"] =
    familienDisz.length === 0
      ? null
      : (() => {
          const saison = profile.memberSince
            ? saisonLage({
                races: races.map((r) => ({
                  id: r.id,
                  name: r.name,
                  date: r.date,
                  endDate: r.endDate ?? null,
                  priority: r.priority as "A" | "B" | "C",
                  kind: r.kind ?? null,
                  sport: (r.sport as Sport | undefined) ?? null,
                })),
                sport: sport as Sport,
                level: profile.level,
                memberSince: profile.memberSince,
                today: heute,
              })
            : null;
          const antrittAusgenommen = (montag: string): boolean =>
            (fundament.ohneIntensitaetBis != null && montag <= fundament.ohneIntensitaetBis) ||
            soll(montag, shiftIsoDate(montag, 6)).ausnahmen.some((x) => x.art === "krank" || x.art === "beschwerde" || x.art === "wiedereinstieg");
          const wochen = (von: string, bis: string): FamilienWoche[] => {
            const out: FamilienWoche[] = [];
            for (let montag = wochenMontag(von); montag <= bis; montag = shiftIsoDate(montag, 7)) {
              const s = soll(montag, shiftIsoDate(montag, 6));
              const ausgenommen = qualitaetAusgenommen(montag) || (abstand.blockwocheAm?.(montag) ?? false);
              const reize = s.qualitaet?.max ?? null;
              out.push({
                montag,
                zweiter: ausgenommen || fundament.laeuft || level === "einsteiger" || (reize != null && reize < 2) ? null : zweiterReizDerWoche(montag, phaseAm(saison, montag)),
                durability: durabilityFuer({
                  disziplinen: familienDisz,
                  wochenstunden: profile.weeklyGoalHours,
                  level,
                  fundamentLaeuft: fundament.laeuft,
                  montag,
                  ausgenommen,
                  masters: rahmen != null,
                  qualitaetMax: reize,
                }),
                antritt: !antrittAusgenommen(montag),
              });
            }
            return out;
          };
          return {
            disziplinen: familienDisz,
            vergangen: vergangen
              .filter((w) => w.date >= shiftIsoDate(heute, -21))
              .map((w) => ({ date: w.date, title: w.title, detail: w.detail, sessionTyp: w.sessionTyp, outcome: w.outcome })),
            antrittAusgenommen,
            wochen,
          };
        })();
  // Welche Einheiten von heute schon gemacht sind — nur ihre Planzeile ist kein Auftrag mehr.
  const heuteGemacht = heuteGemachtAus(a.aktivitaeten, heute);
  const schwellen = sichtbareSchwellen(profile.performanceSettings);
  const gemessen = zusammengefuehrt(a.aktivitaeten, profile.sourcePriority) as unknown as (WiderspruchEinheit & MessEinheit & PulsEinheit)[];
  const kontext: PruefKontext = {
    skelett,
    sport: sport ?? undefined,
    blockOption,
    familien,
    // Die Zielbaender aus dem letzten Test (lib/zielBaender.ts) — nur sichtbare, plausible Schwellen.
    // Ohne Zahl bleibt, was er nicht sieht oder was in Klaerung ist (lib/messbar.ts).
    zielbaender: zielbaenderAus(schwellen, ohneZielwerteFuer(schwellen, gemessen, heute, profile)),
    // Der Puls, der zu einem Tempo gehoert (lib/kontrollwert.ts, R-149).
    kontrolle: kontrollLage(schwellen, gemessen, zweifelAnSchwelle(schwellen, gemessen, heute), heute),
    arbeitszeit,
    kraftphase: lage.phase,
    plyo: plyoRahmen({ level: profile.level, alter }),
    masters: mastersPruefKontext({
      alter,
      sport,
      level,
      wochenstunden: profile.weeklyGoalHours,
      memberSince: profile.memberSince,
      vergangen,
      heute,
      blockOption,
    }),
    // Fuer alle anderen mit Ausdauerkern dieselbe Rechnung (pruefeVo2maxErhalt); der Chat kennt keine
    // vergangenen Planzeilen, dort entfaellt sie wie bei Masters.
    vo2maxErhalt: !rahmen && vo2maxPflicht && vergangen.length > 0 ? { stand: vo2maxStand(vergangen, heute) } : null,
    varianten: { level },
    // Die Doppeltage gehoeren zur Leistungsklasse, nicht zur Fundamentphase (6.2 nennt
    // Zyklus, Qualitaet und Test, keine Tagesstruktur) — wie im Neuaufbau und im Werkzeug.
    leistungsLevel: profile.level,
    // R-85: Frische-Hierarchie und Dirt-Bike-Pause nach einer Serie (lib/rennserie.ts).
    rennserien: serien,
    abstand,
    kraftAbstand,
    umfang,
    fundament: fundament.laeuft
      ? { art: fundament.art!, ohneUeberSchwelle: fundament.ohneUeberSchwelle, ohneIntensitaetBis: fundament.ohneIntensitaetBis }
      : null,
    wettkampfDaten: wettkampfDaten(races),
    pflichttermine,
    // Validator 21: nichts ueber der Stufe, die Krankheit oder Wiedereinstieg erlauben.
    krankheit: a.krankheit ? { lage: a.krankheit, hauptsport: sport ?? null, heuteGemacht } : null,
    beschwerden: { sperre: sperreFuer(profile, heute), hauptsport: sport ?? null, heuteGemacht },
    // Die Verfuegbarkeit je Fahrtag (lib/verfuegbarkeit.ts): an einem abgesagten Tag kein Fahrtag.
    verfuegbarkeit: profile.verfuegbarkeit ?? null,
    // Nur noch fuer die uebrigen Wochenvergleiche (Kontinuitaet, Hyrox, Masters,
    // Varianten, Sprache) — aus Struktur, nie aus dem Label.
    wechselGrund: gerade?.grund ?? null,
    vorwoche: a.vergangen
      ? vergangen
          .filter((w) => w.date >= shiftIsoDate(heute, -7))
          .map((w) => ({ date: w.date, durationMin: w.durationMin, arbeitMin: w.arbeitMin, sessionTyp: w.sessionTyp, title: w.title, detail: w.detail, pinned: w.pinned, outcome: w.outcome, slot: w.slot, startTime: w.startTime, watchSport: w.watchPlan?.sport ?? null }))
      : undefined,
    wochen: {
      soll,
      heute,
      kraftErledigt,
      sportErledigt,
      vergangenesGeliefert: a.vergangen !== undefined,
      gesperrteTage,
      renntage: new Set(renntage),
      gesperrteWochentage,
      fahrtage: kraftAbstand.fahrtage,
      geschuetzt: (z) => ankerTage.has(weekdayShortZurich(z.date)),
      // MX ausserhalb einer Rennserie: das Fenster haengt an den Fahrtagen der Woche (mxFensterFuer).
      // In einer Serienwoche hebt die Ausnahme "rennserie" die Qualitaet ohnehin auf.
      mxFenster: sport === "mx" ? mxFensterFuer({ wochenstunden: profile.weeklyGoalHours, level }) : undefined,
    },
  };
  return { kontext, soll, ausnahmen, wenigerBegruendetAm, wiedereinstieg: wieder, fundament };
}
