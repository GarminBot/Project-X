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
import { computeTaper, hatMaximalkraftSlot, istTaper, taperAnkerRennen, daysBetween } from "./framework";
import { istSprintPivotSport, type KraftLage } from "./kraftphase";
import { alterAus, kraftLageAus } from "./kraftKontext";
import { plyoRahmen } from "./plyometrie";
import { BLOCK_VERTEILT_ABSTAND_TAGE, HARTE_TAGE_ABSTAND_TAGE, HARTE_TAGE_MAX, mastersPruefKontext, mastersRahmen, type PlanZeileKurz } from "./masters";
import { faelltAus, hartBudget, normalisiereSkelett, wettkampfDaten } from "./skeleton";
import { ABSTAND_TAGE, HARTE_NEBENSPORT } from "./harteTage";
import { sportFamilie } from "./sportFamilie";
import { istMxAufzeichnung } from "./mx";
import { reizFenster } from "./intensitaet";
import { istBlockwoche, zyklusLage } from "./zyklus";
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
import { serieDerWoche, wirksameRennserien, type RennserieMarker } from "./rennserie";
import type { FundamentEintrag, TrainingSkeleton } from "@/db/schema";

/** Wieviele Wochen ab dem Montag der laufenden Woche mit Ausnahmen belegt werden (Planfenster + Reserve). */
const AUSNAHME_WOCHEN = 4;

/** Dauer der Erhaltungseinheit des Netzes (lib/wochenvertrag.ts kraftNetzInhalt) — fuer Tage mit vereinbarter Mindestdauer. */
const NETZ_EINHEIT_MIN = 30;

/** Mindestdauer, ab der eine aufgezeichnete Krafteinheit als Kraft zaehlt (kein Versehen, kein Dehnen). */
const KRAFT_MIN_DAUER = 10;

/**
 * Die Kraft-Untergrenze der Sportart — null, wo das Framework keinen Kraft-Slot
 * erwartet (Fitness: dort IST Kraft die Sportart). Dieselbe Sportmenge wie der
 * bisherige Check 7: hier aendert sich nicht WER Kraft braucht, nur dass die
 * Untergrenze auch durchgesetzt wird.
 */
export function kraftSollFuer(sport: Sport | null | undefined, phase: KraftLage["phase"] | null | undefined): KraftSoll | null {
  if (!sport) return null;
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
  /** Liegen heute Krankheitszeichen vor? (lib/krankheit.ts krankheitAus) */
  krank?: boolean;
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
    if (rennen) out.push({ art: "wettkampf", von: montag, bis: sonntag, grund: `Wettkampfwoche (${rennen.name})`, gilt: ["qualitaet"] });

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
    const fruehestens = shiftIsoDate(a.heute, 2);
    out.push({ art: "krank", von: a.heute, bis: shiftIsoDate(wochenMontag(fruehestens), 6), grund: "Krankheitszeichen", gilt: ["kraft", "qualitaet"] });
  }
  if (a.wiedereinstiegBis && a.wiedereinstiegBis >= a.heute) {
    out.push({ art: "wiedereinstieg", von: a.heute, bis: a.wiedereinstiegBis, grund: "Wiedereinstieg nach der Trainingspause", gilt: ["qualitaet"] });
  }
  return out;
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
  };
  races: Race[];
  heute: string;
  /**
   * Die vergangenen Planzeilen (bis 21 Tage), wo der Aufrufer sie hat (/plan,
   * Neuaufbau, Netz). Der Chat laedt sie nicht: dort zaehlen die Aktivitaeten.
   */
  vergangen?: (PlanZeileKurz & { durationMin?: number | null; arbeitMin?: number | null; pinned?: boolean | null })[];
  /** Die aufgezeichneten Einheiten — aus ihnen kommen die erledigten Krafttage. */
  aktivitaeten: { date: string; type: string; title?: string | null; durationMin: number }[];
  /**
   * Liegen heute Krankheitszeichen vor? PFLICHT im Typ, wie terminTage: /plan liess
   * beides weg, Neuaufbau und der damalige Nachtlauf gaben es mit — die Seite zeigte "keine Kraft
   * in dieser Woche", waehrend das Netz wegen der Krankheit bewusst nichts eintrug.
   * Ein Soll, das an einer Stelle gerechnet wird, braucht ueberall dieselben Eingaben.
   */
  krank: boolean;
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
  const alter = a.alter ?? alterAus(profile.birthYear);
  // Der Wiedereinstieg, gerechnet aus den Trainingstagen: er macht die ersten zwei
  // Wochen zur Ausnahme fuers Qualitaetsfenster und die ersten drei zur anatomischen
  // Anpassung der Kraft. Kein Aufrufer gibt ihn vor.
  const wieder = wiedereinstiegAus(
    a.aktivitaeten.map((e) => e.date),
    heute,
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
  const rahmen = mastersRahmen({ alter, sport, level, wochenstunden: profile.weeklyGoalHours });
  const ausnahmen = ausnahmenAus({
    memberSince: profile.memberSince,
    level,
    taperLevel: profile.level,
    races,
    heute,
    krank: a.krank === true,
    // Der kurze und der lange Wiedereinstieg: es gilt das Strengere, also der spaetere Tag.
    wiedereinstiegBis:
      a.wiedereinstiegBis !== undefined
        ? a.wiedereinstiegBis
        : [wieder.ohneIntensitaetBis, fundament.ohneIntensitaetBis].filter((d): d is string => d != null).sort().at(-1) ?? null,
    rennserien: serien,
  });
  const kraft = kraftSollFuer(sport, lage.phase);

  const soll: SollFuerWoche = (montag, sonntag): WochenSoll => {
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
            ? reizFenster(profile.weeklyGoalHours, level, hartBudget(istBlockwoche(profile.memberSince, montag, level)), {
                // R-83, 1.3 Punkt 2: "Ceiling 1-2/Woche" gilt ausserhalb der Blockwoche. Das
                // Zyklus-Budget (1 je LIT-Woche) ist KEIN Gegenargument — fuer einen Masters-
                // Athleten sind zwei harte Tage mit 72 h Abstand ausdruecklich erlaubt.
                hartTageMax: rahmen ? HARTE_TAGE_MAX : undefined,
              })
            : null,
      ausnahmen: ausnahmen.filter((x) => x.von <= sonntag && x.bis >= montag),
    };
    const mitRegeln = wendeRegelnAn(basis, skelett?.wochenregeln, montag, sonntag);
    // Der VO2max-Entwicklungsblock (R-83) gilt nur fuer Masters mit VO2max-Pflicht — also
    // nicht unter 45, nicht fuer MX/Fussball, nicht fuer Einsteiger und nicht waehrend der
    // Fundamentphase (dort zaehlt `level` als Einsteiger, und der Wiedereinstieg kennt
    // nichts ueber der Schwelle). Eine gespeicherte Regel ohne diese Lage ruht.
    return rahmen?.vo2maxPflicht && !fundament.ohneUeberSchwelle ? mitRegeln : { ...mitRegeln, vo2max: null };
  };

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
  const renntage = [...wettkampfDaten(races)];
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

  const aktuelleWoche = { von: wochenMontag(heute), bis: shiftIsoDate(wochenMontag(heute), 6) };
  const reihenfolge: WochenAusnahme["art"][] = ["krank", "lager", "rennserie", "taper", "wettkampf", "deload", "wiedereinstieg", "regel"];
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
  const fixEintraege = (skelett?.eintraege ?? []).filter((e) => e.rolle === "fix" && HARTE_NEBENSPORT.has(sportFamilie(e.sport, e.hinweis) ?? ""));
  const sportHart = (e: { type: string; title?: string | null }) => HARTE_NEBENSPORT.has(sportFamilie(e.type, e.title) ?? "") || istMxAufzeichnung(e.type, e.title);
  const abstand: PruefKontext["abstand"] = {
    mindestTage: rahmen ? HARTE_TAGE_ABSTAND_TAGE : ABSTAND_TAGE,
    blockwocheAm: (d) => profile.memberSince != null && istBlockwoche(profile.memberSince, wochenMontag(d), level),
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

  const vergangen = a.vergangen ?? [];
  const kontext: PruefKontext = {
    skelett,
    sport: sport ?? undefined,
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
    }),
    varianten: { level },
    // Die Doppeltage gehoeren zur Leistungsklasse, nicht zur Fundamentphase (6.2 nennt
    // Zyklus, Qualitaet und Test, keine Tagesstruktur) — wie im Neuaufbau und im Werkzeug.
    leistungsLevel: profile.level,
    // R-85: Frische-Hierarchie und Dirt-Bike-Pause nach einer Serie (lib/rennserie.ts).
    rennserien: serien,
    abstand,
    fundament: fundament.laeuft
      ? { art: fundament.art!, ohneUeberSchwelle: fundament.ohneUeberSchwelle, ohneIntensitaetBis: fundament.ohneIntensitaetBis }
      : null,
    wettkampfDaten: wettkampfDaten(races),
    // Nur noch fuer die uebrigen Wochenvergleiche (Kontinuitaet, Hyrox, Masters,
    // Varianten, Sprache) — aus Struktur, nie aus dem Label.
    wechselGrund: gerade?.grund ?? null,
    vorwoche: a.vergangen
      ? vergangen
          .filter((w) => w.date >= shiftIsoDate(heute, -7))
          .map((w) => ({ date: w.date, durationMin: w.durationMin, arbeitMin: w.arbeitMin, sessionTyp: w.sessionTyp, title: w.title, detail: w.detail, pinned: w.pinned, outcome: w.outcome }))
      : undefined,
    wochen: {
      soll,
      heute,
      kraftErledigt,
      vergangenesGeliefert: a.vergangen !== undefined,
      gesperrteTage,
      renntage: new Set(renntage),
      gesperrteWochentage,
      geschuetzt: (z) => ankerTage.has(weekdayShortZurich(z.date)),
    },
  };
  return { kontext, soll, ausnahmen, wenigerBegruendetAm, wiedereinstieg: wieder, fundament };
}
